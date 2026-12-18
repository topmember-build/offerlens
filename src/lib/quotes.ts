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
 * PDF extraction introduces (line wraps, typographic quotes, ligatures) while
 * preserving every letter and digit. A fabricated quote still fails to match.
 */
export function normalizeForMatch(input: string): string {
  return input
    .normalize("NFKC")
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
  q = q.replace(/^[-–—•]\s+/, "").trim();
  return q;
}

export function countWords(input: string): number {
  const trimmed = input.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

interface PreparedDocument {
  doc: QuoteDocument;
  normalizedPages: string[];
  normalizedFull: string;
  pageStarts: number[];
}

function prepareDocuments(documents: QuoteDocument[]): PreparedDocument[] {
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
 */
export function verifyQuote(rawQuote: string, documents: QuoteDocument[]): QuoteVerification {
  const quote = cleanQuote(rawQuote);
  if (!quote) return { status: "unverified", quote, reason: "empty quote" };
  if (/(\.\.\.|…)/.test(quote)) {
    return { status: "unverified", quote, reason: "quote contains an ellipsis" };
  }
  const normalized = normalizeForMatch(quote);
  if (normalized.length < 4 || !/[a-z0-9]/.test(normalized)) {
    return { status: "unverified", quote, reason: "quote is too short to verify" };
  }

  // Fast path: a single page contains the quote.
  for (const prepared of prepareDocuments(documents)) {
    for (let i = 0; i < prepared.normalizedPages.length; i += 1) {
      if (prepared.normalizedPages[i].includes(normalized)) {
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
    // Slow path: quote crosses a page break.
    const idx = prepared.normalizedFull.indexOf(normalized);
    if (idx >= 0) {
      const startPage = pageForOffset(prepared, idx);
      const endPage = pageForOffset(prepared, idx + normalized.length - 1);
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
 * re-verifies it with the same verifier used for model quotes.
 */
export function findPatternQuote(
  documents: QuoteDocument[],
  patterns: RegExp[],
): { quote: string; source: SourceRef } | null {
  for (const doc of documents) {
    for (let i = 0; i < doc.pages.length; i += 1) {
      const collapsed = collapseWhitespace(doc.pages[i]);
      for (const pattern of patterns) {
        const match = collapsed.match(pattern);
        if (!match) continue;
        const result = verifyQuote(match[0], documents);
        if (result.status === "verified") {
          return {
            quote: result.quote,
            source: {
              documentId: doc.id,
              documentName: doc.name,
              page: i + 1,
              ...(result.pageEnd !== i + 1 ? { pageEnd: result.pageEnd } : {}),
            },
          };
        }
      }
    }
  }
  return null;
}
