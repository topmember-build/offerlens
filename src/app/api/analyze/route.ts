import { ExtractionFailedError, runAnalysis } from "@/lib/analyze";
import {
  budgetExhausted,
  checkRateLimit,
  clientKey,
  consumeModelBudget,
  jsonError,
  readBytesCapped,
  readJsonBody,
  refundModelBudget,
  tooManyAttempts,
} from "@/lib/http";
import {
  MAX_FILES,
  MAX_MULTIPART_REQUEST_BYTES,
  MAX_TOTAL_CHARS,
  MAX_TOTAL_UPLOAD_BYTES,
  MAX_FILE_BYTES,
} from "@/lib/limits";
import { nexusConfigured, NexusError } from "@/lib/nexus";
import { buildTextDocument, DocumentError, extractPdfDocument, loadSampleDocuments, totalChars } from "@/lib/pdf";
import type { ParsedDocument } from "@/lib/types";

// Worst case: extraction (initial + repair) and clause analysis (initial + repair),
// four calls at up to 60 seconds each.
export const maxDuration = 240;

const NO_STORE = { "Cache-Control": "no-store" };
const RESERVED_CALLS = 4;

function nexusFailure(error: NexusError): Response {
  if (error.code === "no_api_key" || error.code === "auth_error") {
    return jsonError(503, "NEXUS_NOT_CONFIGURED", error.message, { calls: error.calls });
  }
  if (error.code === "rate_limited") {
    return jsonError(429, "UPSTREAM_RATE_LIMITED", error.message, { calls: error.calls });
  }
  if (error.code === "timeout") {
    return jsonError(504, "UPSTREAM_TIMEOUT", error.message, { calls: error.calls });
  }
  return jsonError(502, "UPSTREAM_ERROR", error.message, { calls: error.calls });
}

async function readFormDocuments(request: Request): Promise<ParsedDocument[]> {
  const contentType = request.headers.get("content-type") ?? "";
  let bytes: Uint8Array | null;
  try {
    bytes = await readBytesCapped(request, MAX_MULTIPART_REQUEST_BYTES);
  } catch {
    throw new DocumentError("BAD_REQUEST", 400, "Could not read the uploaded files.");
  }
  if (bytes === null) {
    throw new DocumentError(
      "BODY_TOO_LARGE",
      413,
      `Upload is too large. Attach up to ${Math.round(MAX_TOTAL_UPLOAD_BYTES / 1024 / 1024)} MB of PDFs at a time.`,
    );
  }
  let form: FormData;
  try {
    form = await new Response(bytes as unknown as BodyInit, { headers: { "content-type": contentType } }).formData();
  } catch {
    throw new DocumentError("BAD_FORM", 400, "Could not read the uploaded files.");
  }
  const entries = form.getAll("files").filter((entry): entry is File => typeof entry !== "string");
  if (entries.length === 0) {
    throw new DocumentError("NO_FILES", 400, "Attach at least one PDF offer letter or grant notice.");
  }
  if (entries.length > MAX_FILES) {
    throw new DocumentError("TOO_MANY_FILES", 413, `Attach at most ${MAX_FILES} PDFs at a time.`);
  }
  let totalBytes = 0;
  for (const file of entries) {
    if (file.size === 0) {
      throw new DocumentError("EMPTY_FILE", 422, `${(file.name || "One file").slice(0, 80)} is empty.`);
    }
    if (file.size > MAX_FILE_BYTES) {
      throw new DocumentError(
        "FILE_TOO_LARGE",
        413,
        `${(file.name || "A file").slice(0, 80)} is larger than ${Math.round(MAX_FILE_BYTES / 1024 / 1024)} MB.`,
      );
    }
    totalBytes += file.size;
  }
  if (totalBytes > MAX_TOTAL_UPLOAD_BYTES) {
    throw new DocumentError(
      "UPLOAD_TOO_LARGE",
      413,
      `The upload is larger than ${Math.round(MAX_TOTAL_UPLOAD_BYTES / 1024 / 1024)} MB in total. Attach fewer or smaller PDFs.`,
    );
  }
  const docs: ParsedDocument[] = [];
  for (let index = 0; index < entries.length; index += 1) {
    const file = entries[index];
    const rawName = (file.name || `document-${index + 1}.pdf`).replace(/[\\/:*?"<>|]/g, "_").slice(0, 100);
    const looksLikePdf = file.type === "application/pdf" || /\.pdf$/i.test(rawName);
    if (!looksLikePdf) {
      throw new DocumentError(
        "NOT_A_PDF",
        415,
        `${rawName} is not a PDF. Export the offer packet as PDF, or paste the text instead.`,
      );
    }
    const id = `doc-${index + 1}`;
    const name = /\.pdf$/i.test(rawName) ? rawName : `${rawName}.pdf`;
    const fileBytes = new Uint8Array(await file.arrayBuffer());
    docs.push(await extractPdfDocument(id, name, fileBytes));
  }
  if (totalChars(docs) > MAX_TOTAL_CHARS) {
    throw new DocumentError(
      "TOO_MUCH_TEXT",
      413,
      "The PDFs contain more text than OfferLens can analyze at once. Trim to the offer letter and equity documents.",
    );
  }
  return docs;
}

interface AnalyzePayload {
  documents: ParsedDocument[];
  isSample: boolean;
}

async function readAnalyzeRequest(request: Request): Promise<AnalyzePayload | { response: Response }> {
  const contentType = (request.headers.get("content-type") ?? "").toLowerCase();
  if (contentType.includes("multipart/form-data")) {
    return { documents: await readFormDocuments(request), isSample: false };
  }
  const body = await readJsonBody(request, 170_000);
  if (!body.ok) return { response: body.response };
  if (!body.data || typeof body.data !== "object" || Array.isArray(body.data)) {
    throw new DocumentError("BAD_REQUEST", 400, "Request body must be a JSON object.");
  }
  const data = body.data as Record<string, unknown>;
  if (data.mode === "sample") {
    return { documents: await loadSampleDocuments(), isSample: true };
  }
  if (data.mode === "text") {
    if (typeof data.text !== "string") {
      throw new DocumentError("BAD_REQUEST", 400, "Pasted text is missing.");
    }
    const name = typeof data.name === "string" ? data.name : "Pasted offer text";
    return { documents: [buildTextDocument(name, data.text)], isSample: false };
  }
  throw new DocumentError(
    "BAD_REQUEST",
    400,
    'Unknown mode. Use multipart upload, {"mode":"sample"}, or {"mode":"text","text":"..."}.',
  );
}

export async function POST(request: Request) {
  const limit = checkRateLimit("analyze", clientKey(request), 8, 10 * 60_000);
  if (!limit.ok) return tooManyAttempts(limit.retryAfterSec);
  if (!nexusConfigured()) {
    return jsonError(503, "NOT_CONFIGURED", "Live analysis is not configured on this server. Set FIREWORKS_API_KEY and restart.");
  }

  let payload: AnalyzePayload;
  try {
    const parsed = await readAnalyzeRequest(request);
    if ("response" in parsed) return parsed.response;
    payload = parsed;
  } catch (error) {
    if (error instanceof DocumentError) return jsonError(error.status, error.code, error.message);
    console.error("analyze request failed", error);
    return jsonError(500, "INTERNAL_ERROR", "Could not read the request. Please try again.");
  }

  // Reserve the worst case: extraction (initial + repair) and analysis (initial + repair).
  const budget = consumeModelBudget(RESERVED_CALLS);
  if (!budget.ok) return budgetExhausted();
  let settled = false;
  const settle = (calls: number | null) => {
    if (settled) return;
    settled = true;
    // Unknown call counts keep the full reservation so the budget fails closed.
    if (calls !== null) refundModelBudget(RESERVED_CALLS - Math.min(RESERVED_CALLS, Math.max(0, calls)));
  };

  try {
    const result = await runAnalysis({ documents: payload.documents, isSample: payload.isSample });
    settle(result.receipt.calls.length);
    return Response.json(result, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof ExtractionFailedError) {
      settle(error.calls.length);
      return jsonError(
        422,
        "EXTRACTION_FAILED",
        `OfferLens could not verify quoted terms from these documents. ${error.message}`,
        { calls: error.calls },
      );
    }
    if (error instanceof NexusError) {
      settle(error.calls.length > 0 ? error.calls.length : null);
      return nexusFailure(error);
    }
    console.error("analyze failed", error);
    settle(null);
    return jsonError(500, "INTERNAL_ERROR", "Something went wrong while analyzing the documents. Please try again.");
  }
}
