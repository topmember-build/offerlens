import { ExtractionFailedError, runAnalysis } from "@/lib/analyze";
import {
  budgetExhausted,
  checkRateLimit,
  clientKey,
  consumeModelBudget,
  jsonError,
  readJsonBody,
  tooManyAttempts,
} from "@/lib/http";
import { nexusConfigured, NexusError } from "@/lib/nexus";
import {
  buildTextDocument,
  DocumentError,
  extractPdfDocument,
  loadSampleDocuments,
  MAX_FILES,
  MAX_TOTAL_CHARS,
  totalChars,
} from "@/lib/pdf";
import type { ParsedDocument } from "@/lib/types";

export const maxDuration = 120;

const NO_STORE = { "Cache-Control": "no-store" };

function nexusFailure(error: NexusError): Response {
  if (error.code === "no_api_key" || error.code === "auth_error") {
    return jsonError(503, "NEXUS_NOT_CONFIGURED", error.message);
  }
  if (error.code === "rate_limited") {
    return jsonError(429, "UPSTREAM_RATE_LIMITED", error.message);
  }
  if (error.code === "timeout") {
    return jsonError(504, "UPSTREAM_TIMEOUT", error.message);
  }
  return jsonError(502, "UPSTREAM_ERROR", error.message);
}

async function readFormDocuments(request: Request): Promise<ParsedDocument[]> {
  let form: FormData;
  try {
    form = await request.formData();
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
  const docs: ParsedDocument[] = [];
  for (let index = 0; index < entries.length; index += 1) {
    const file = entries[index];
    const rawName = (file.name || `document-${index + 1}.pdf`).replace(/[\\/:*?"<>|]/g, "_").slice(0, 100);
    const looksLikePdf = file.type === "application/pdf" || /\.pdf$/i.test(rawName);
    if (!looksLikePdf) {
      throw new DocumentError("NOT_A_PDF", 415, `${rawName} is not a PDF. Export the offer packet as PDF, or paste the text instead.`);
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const id = `doc-${index + 1}`;
    const name = /\.pdf$/i.test(rawName) ? rawName : `${rawName}.pdf`;
    docs.push(await extractPdfDocument(id, name, bytes));
  }
  if (totalChars(docs) > MAX_TOTAL_CHARS) {
    throw new DocumentError("TOO_MUCH_TEXT", 413, "The PDFs contain more text than OfferLens can analyze at once. Trim to the offer letter and equity documents.");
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
  const body = await readJsonBody(request, 160_000);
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
  throw new DocumentError("BAD_REQUEST", 400, 'Unknown mode. Use multipart upload, {"mode":"sample"}, or {"mode":"text","text":"..."}.');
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
    throw error;
  }

  // Worst case: extraction (initial + repair) and analysis (initial + repair).
  const budget = consumeModelBudget(4);
  if (!budget.ok) return budgetExhausted();

  try {
    const result = await runAnalysis({ documents: payload.documents, isSample: payload.isSample });
    return Response.json(result, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof ExtractionFailedError) {
      return jsonError(
        422,
        "EXTRACTION_FAILED",
        `OfferLens could not extract a consistent set of quoted terms from these documents. ${error.message}`,
        { calls: error.calls },
      );
    }
    if (error instanceof NexusError) return nexusFailure(error);
    console.error("analyze failed", error);
    return jsonError(500, "INTERNAL_ERROR", "Something went wrong while analyzing the documents. Please try again.");
  }
}
