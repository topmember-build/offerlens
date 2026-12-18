import { MIN_QUOTE_ALNUM } from "./limits";
import type { SourceRef } from "./types";

export interface QuoteDocument {
  id: string;
  name: string;
  pages: string[];
}

export type QuoteVerification =
  | {
      status: "verified";
      quote: string;
      documentId: string;
      documentName: string;
      page: number;
      pageEnd: number;
    }
  | {
      status: "unverified";
      quote: string;
      reason: string;
    };

export function collapseWhitespace(input: string): string {
  return input.replace(/\s+/g, " ").trim();
}

/**
 * Normalization used only for matching. It removes formatting differences that
 * PDF extraction introduces (line wraps, typographic quotes, ligatures,
 * soft hyphens, invisible joiners) while preserving every letter and digit.
 * A fabricated quote still fails to match.
 */
export function normalizeForMatch(input: string): string {
  return input
    .normalize("NFKC")
    .replace(/[\u00AD\u200B-\u200D\uFEFF]/g, "")
    .replace(/[\u2018\u2019\u201A\u201B\u2032\u00B4`]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F\u2033]/g, '"')
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/\u00A0/g, " ")
    .replace(/\uFB01/g, "fi")
    .replace(/\uFB02/g, "fl")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function cleanQuote(input: string): string {
  let q = collapseWhitespace(input);
  // Strip a single pair of wrapping quotes the model may have added.
  for (const [open, close] of [
    ['"', '"'],
    ["'", "'"],
    ["“", "”"],
    ["‘", "’"],
  ] as const) {
    if (q.length > 2 && q.startsWith(open) && q.endsWith(close)) {
      q = q.slice(1, -1).trim();
    }
  }
  q = q.replace(/^[-\u2013\u2014•]\s+/, "").trim();
  return q;
}

export function countWords(input: string): number {
  const trimmed = input.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function countAlnum(input: string): number {
  const matches = input.match(/[a-z0-9]/g);
  return matches ? matches.length : 0;
}

const ALNUM = /[a-z0-9]/;
const DIGIT = /[0-9]/;

/**
 * True when a normalized match sits on token boundaries, so "$185" cannot
 * match inside "$185,000" and "base" cannot match inside "database".
 */
function boundaryOk(source: string, start: number, needle: string): boolean {
  const end = start + needle.length;
  const first = needle[0];
  const last = needle[needle.length - 1];
  if (first && ALNUM.test(first)) {
    if (start > 0 && ALNUM.test(source[start - 1] ?? "")) return false;
    if (DIGIT.test(first) && start > 1 && /[.,]/.test(source[start - 1] ?? "") && DIGIT.test(source[start - 2] ?? "")) {
      return false;
    }
  }
  if (last && ALNUM.test(last)) {
    if (end < source.length && ALNUM.test(source[end] ?? "")) return false;
    if (DIGIT.test(last) && end + 1 < source.length && /[.,]/.test(source[end] ?? "") && DIGIT.test(source[end + 1] ?? "")) {
      return false;
    }
  }
  return true;
}

/** Finds needle in haystack at a token-boundary position. */
function findBoundaryMatch(haystack: string, needle: string, fromIndex = 0): number {
  let pos = haystack.indexOf(needle, fromIndex);
  while (pos >= 0) {
    if (boundaryOk(haystack, pos, needle)) return pos;
    pos = haystack.indexOf(needle, pos + 1);
  }
  return -1;
}

interface PreparedDocument {
  doc: QuoteDocument;
  normalizedPages: string[];
  normalizedFull: string;
  pageStarts: number[];
}

export function prepareDocuments(documents: QuoteDocument[]): PreparedDocument[] {
  return documents.map((doc) => {
    const normalizedPages = doc.pages.map((p) => normalizeForMatch(p));
    const pageStarts: number[] = [];
    let offset = 0;
    normalizedPages.forEach((page) => {
      pageStarts.push(offset);
      offset += page.length + 1; // one joining space
    });
    return {
      doc,
      normalizedPages,
      normalizedFull: normalizedPages.join(" "),
      pageStarts,
    };
  });
}

function pageForOffset(prepared: PreparedDocument, offset: number): number {
  let page = 0;
  for (let i = 0; i < prepared.pageStarts.length; i += 1) {
    if (prepared.pageStarts[i] <= offset) page = i;
    else break;
  }
  return page + 1;
}

/**
 * Confirms that a quote exists verbatim (after safe normalization) in one of
 * the source documents and reports which document and page(s) it came from.
 *
 * Matches must sit on token boundaries, meet a minimum alphanumeric length,
 * and may only cross a single page break when both fragments are at least two
 * words long.
 */
export function verifyQuote(rawQuote: string, documents: QuoteDocument[]): QuoteVerification {
  const quote = cleanQuote(rawQuote);
  if (!quote) return { status: "unverified", quote, reason: "empty quote" };
  if (/(\.\.\.|…)/.test(quote)) {
    return { status: "unverified", quote, reason: "quote contains an ellipsis" };
  }
  const normalized = normalizeForMatch(quote);
  if (countAlnum(normalized) < MIN_QUOTE_ALNUM) {
    return { status: "unverified", quote, reason: "quote is too short to verify" };
  }

  for (const prepared of prepareDocuments(documents)) {
    // Fast path: a single page contains the quote at token boundaries.
    for (let i = 0; i < prepared.normalizedPages.length; i += 1) {
      if (findBoundaryMatch(prepared.normalizedPages[i], normalized) >= 0) {
        return {
          status: "verified",
          quote,
          documentId: prepared.doc.id,
          documentName: prepared.doc.name,
          page: i + 1,
          pageEnd: i + 1,
        };
      }
    }
    // Slow path: a quote crosses exactly one adjacent page break.
    const idx = findBoundaryMatch(prepared.normalizedFull, normalized);
    if (idx >= 0) {
      const end = idx + normalized.length;
      const startPage = pageForOffset(prepared, idx);
      const endPage = pageForOffset(prepared, end - 1);
      if (endPage === startPage + 1) {
        const boundary = prepared.pageStarts[endPage - 1];
        const joinIndex = boundary - 1;
        const prefix = prepared.normalizedFull.slice(idx, joinIndex).trim();
        const suffix = prepared.normalizedFull.slice(boundary, end).trim();
        if (countWords(prefix) >= 2 && countWords(suffix) >= 2) {
          return {
            status: "verified",
            quote,
            documentId: prepared.doc.id,
            documentName: prepared.doc.name,
            page: startPage,
            pageEnd: endPage,
          };
        }
      }
    }
  }
  return { status: "unverified", quote, reason: "not found verbatim in the source documents" };
}

export function sourceFromVerification(v: Extract<QuoteVerification, { status: "verified" }>): SourceRef {
  return {
    documentId: v.documentId,
    documentName: v.documentName,
    page: v.page,
    ...(v.pageEnd !== v.page ? { pageEnd: v.pageEnd } : {}),
  };
}

/**
 * Finds a sentence-like match by pattern on whitespace-collapsed page text and
 * re-verifies it with the same verifier used for model quotes. The returned
 * source is the location the verifier confirmed, so page ranges cannot invert.
 */
export function findPatternQuote(
  documents: QuoteDocument[],
  patterns: RegExp[],
): { quote: string; source: SourceRef } | null {
  for (const doc of documents) {
    for (let i = 0; i < doc.pages.length; i += 1) {
      const collapsed = collapseWhitespace(doc.pages[i]);
      for (const pattern of patterns) {
        const flags = pattern.flags.includes("g") ? pattern.flags.replace(/g/g, "") : pattern.flags;
        const match = collapsed.match(new RegExp(pattern.source, flags));
        if (!match) continue;
        const result = verifyQuote(match[0], documents);
        if (result.status === "verified") {
          return {
            quote: result.quote,
            source: sourceFromVerification(result),
          };
        }
      }
    }
  }
  return null;
}
