import fs from "node:fs/promises";
import path from "node:path";
import { extractText, getDocumentProxy } from "unpdf";
import {
  MAX_FILE_BYTES,
  MAX_FILES,
  MAX_PAGE_CHARS,
  MAX_PAGES_PER_DOC,
  MAX_TEXT_CHARS,
  MAX_TOTAL_CHARS,
} from "./limits";
import type { ParsedDocument } from "./types";

export { MAX_FILE_BYTES, MAX_FILES, MAX_PAGES_PER_DOC, MAX_TEXT_CHARS, MAX_TOTAL_CHARS };

export class DocumentError extends Error {
  code: string;
  status: number;
  constructor(code: string, status: number, message: string) {
    super(message);
    this.name = "DocumentError";
    this.code = code;
    this.status = status;
  }
}

export function cleanPageText(raw: string): string {
  return raw
    .replace(/\r\n?/g, "\n")
    .replace(/\u0000/g, "")
    .replace(/[\u2010\u2011]/g, "-")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export async function extractPdfDocument(id: string, name: string, bytes: Uint8Array): Promise<ParsedDocument> {
  if (bytes.byteLength === 0) {
    throw new DocumentError("EMPTY_FILE", 422, `${name} is empty.`);
  }
  if (bytes.byteLength > MAX_FILE_BYTES) {
    throw new DocumentError("FILE_TOO_LARGE", 413, `${name} is larger than ${Math.round(MAX_FILE_BYTES / 1024 / 1024)} MB.`);
  }
  let pages: string[];
  let pdf: Awaited<ReturnType<typeof getDocumentProxy>> | null = null;
  try {
    pdf = await getDocumentProxy(new Uint8Array(bytes));
    const pageCount = pdf.numPages;
    if (Number.isFinite(pageCount) && pageCount > MAX_PAGES_PER_DOC) {
      throw new DocumentError(
        "TOO_MANY_PAGES",
        413,
        `${name} has ${pageCount} pages; the limit is ${MAX_PAGES_PER_DOC} pages per document.`,
      );
    }
    const result = await extractText(pdf, { mergePages: false });
    const rawPages = Array.isArray(result.text) ? result.text : [String(result.text ?? "")];
    if (rawPages.length > MAX_PAGES_PER_DOC) {
      throw new DocumentError(
        "TOO_MANY_PAGES",
        413,
        `${name} has ${rawPages.length} pages; the limit is ${MAX_PAGES_PER_DOC} pages per document.`,
      );
    }
    pages = rawPages.map((page) => cleanPageText(page).slice(0, MAX_PAGE_CHARS));
  } catch (error) {
    if (error instanceof DocumentError) throw error;
    // Parser details stay server-side; clients receive a stable message.
    console.error("pdf extraction failed", { name, error: error instanceof Error ? error.message.slice(0, 200) : "unknown" });
    throw new DocumentError(
      "INVALID_PDF",
      422,
      `${name} could not be read as a PDF. The file may be corrupted, password-protected, or not a PDF.`,
    );
  } finally {
    if (pdf) {
      try {
        await pdf.loadingTask.destroy();
      } catch {
        // cleanup is best-effort
      }
    }
  }
  const charCount = pages.reduce((total, page) => total + page.length, 0);
  if (charCount > MAX_TEXT_CHARS) {
    throw new DocumentError(
      "TOO_MUCH_TEXT",
      413,
      `${name} contains more text than OfferLens can analyze at once (limit ${MAX_TEXT_CHARS.toLocaleString("en-US")} characters per document).`,
    );
  }
  if (charCount < 40) {
    throw new DocumentError(
      "NO_TEXT",
      422,
      `No selectable text was found in ${name}. Scanned or image-only PDFs are not supported; paste the text instead.`,
    );
  }
  return { id, name, pages, pageCount: pages.length, charCount };
}

/** Splits a long paragraph at the last whitespace inside the page budget. */
function splitLongParagraph(paragraph: string, targetChars: number): string[] {
  const parts: string[] = [];
  let rest = paragraph.trim();
  while (rest.length > targetChars) {
    const window = rest.slice(0, targetChars);
    let cut = Math.max(window.lastIndexOf(" "), window.lastIndexOf("\n"), window.lastIndexOf("\t"));
    if (cut < Math.floor(targetChars * 0.5)) cut = targetChars;
    const piece = rest.slice(0, cut).trim();
    if (piece) parts.push(piece);
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

/** Splits long plain text into virtual pages at paragraph boundaries. */
export function splitTextIntoPages(text: string, targetChars = 3200): string[] {
  const normalized = text.replace(/\r\n?/g, "\n").replace(/\u0000/g, "").replace(/\n{3,}/g, "\n\n").trim();
  if (!normalized) return [];
  const explicit = normalized.split("\f").map((part) => part.trim()).filter(Boolean);
  const rawPages = explicit.length > 1 ? explicit : [normalized];
  const pages: string[] = [];
  for (const rawPage of rawPages) {
    if (rawPage.length <= targetChars) {
      pages.push(rawPage);
      continue;
    }
    const paragraphs = rawPage.split(/\n{2,}/);
    let buffer = "";
    const flush = () => {
      if (buffer.trim()) pages.push(buffer.trim());
      buffer = "";
    };
    for (const paragraph of paragraphs) {
      if (paragraph.length > targetChars) {
        flush();
        pages.push(...splitLongParagraph(paragraph, targetChars));
        continue;
      }
      if (buffer.length + paragraph.length + 2 > targetChars) flush();
      buffer += (buffer ? "\n\n" : "") + paragraph;
    }
    flush();
  }
  return pages;
}

export function buildTextDocument(name: string, rawText: string): ParsedDocument {
  const text = rawText.replace(/\r\n?/g, "\n").replace(/\u0000/g, "").trim();
  if (text.length < 60) {
    throw new DocumentError("TEXT_TOO_SHORT", 422, "Paste at least a few sentences from the offer letter (at least 60 characters) so there is something to verify.");
  }
  if (text.length > MAX_TEXT_CHARS) {
    throw new DocumentError("TEXT_TOO_LONG", 413, `Pasted text is limited to ${MAX_TEXT_CHARS.toLocaleString("en-US")} characters.`);
  }
  const pages = splitTextIntoPages(text);
  const safeName = (name.trim() || "Pasted offer text").slice(0, 120);
  const charCount = pages.reduce((total, page) => total + page.length, 0);
  return { id: "pasted", name: safeName, pages, pageCount: pages.length, charCount };
}

export async function loadSampleDocuments(): Promise<ParsedDocument[]> {
  const dir = path.join(process.cwd(), "public", "samples");
  const files: Array<{ id: string; name: string; file: string }> = [
    { id: "offer-letter", name: "offer-letter.pdf", file: "offer-letter.pdf" },
    { id: "option-grant", name: "option-grant.pdf", file: "option-grant.pdf" },
  ];
  const docs: ParsedDocument[] = [];
  for (const entry of files) {
    let bytes: Buffer;
    try {
      bytes = await fs.readFile(path.join(dir, entry.file));
    } catch {
      throw new DocumentError("SAMPLE_MISSING", 500, "The sample PDFs are missing from this deployment.");
    }
    const doc = await extractPdfDocument(entry.id, entry.name, new Uint8Array(bytes));
    docs.push(doc);
  }
  return docs;
}

export function totalChars(docs: Array<{ pages: string[] }>): number {
  return docs.reduce((total, doc) => total + doc.pages.reduce((sum, page) => sum + page.length, 0), 0);
}
