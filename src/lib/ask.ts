import { normalizeProseDashes } from "./format";
import { callJsonWithRepair } from "./llm-json";
import {
  MAX_ANSWER_CHARS,
  MAX_DISPLAY_CITATIONS,
  MAX_HISTORY_MESSAGE_CHARS,
  MAX_QUESTION_CHARS,
  MAX_RAW_CITATIONS,
} from "./limits";
import type { NexusMessage } from "./nexus";
import { buildAskSystemPrompt } from "./prompts";
import { summarizeReceipt } from "./pricing";
import { normalizeForMatch, verifyQuote, type QuoteDocument } from "./quotes";
import type { AskRequest, AskResult, ReceiptCall, VerifiedCitation } from "./types";
import type { AskRequestInput } from "./validators";

export class AskFailedError extends Error {
  calls: ReceiptCall[];
  constructor(message: string, calls: ReceiptCall[]) {
    super(message);
    this.name = "AskFailedError";
    this.calls = calls;
  }
}

interface RawAskAnswer {
  answer: string;
  citations: Array<{ documentId: string; quote: string }>;
  notCovered: boolean;
}

function cleanAnswerText(raw: string): string {
  return normalizeProseDashes(
    raw
      .replace(/\r\n?/g, "\n")
      .replace(/^#{1,6}\s+/gm, "")
      .replace(/\*\*(.+?)\*\*/g, "$1")
      .replace(/__(.+?)__/g, "$1")
      .replace(/^[-*•]\s+/gm, "")
      .replace(/\n{3,}/g, "\n\n")
      .trim(),
  ).slice(0, MAX_ANSWER_CHARS);
}

function validateAskAnswer(raw: unknown): { ok: true; data: RawAskAnswer } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "response must be a JSON object" };
  }
  const record = raw as Record<string, unknown>;
  if (typeof record.answer !== "string" || cleanAnswerText(record.answer).length < 2) {
    return { ok: false, error: '"answer" must be a non-empty string' };
  }
  if (typeof record.notCovered !== "boolean") {
    return { ok: false, error: '"notCovered" must be true or false' };
  }
  if (!Array.isArray(record.citations)) {
    return { ok: false, error: '"citations" must be an array (possibly empty)' };
  }
  const citations: Array<{ documentId: string; quote: string }> = [];
  for (const item of record.citations) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const entry = item as Record<string, unknown>;
    if (typeof entry.documentId !== "string" || typeof entry.quote !== "string") continue;
    if (!entry.documentId.trim() || !entry.quote.trim()) continue;
    citations.push({ documentId: entry.documentId.trim().slice(0, 40), quote: entry.quote.slice(0, 1200) });
  }
  if (citations.length !== record.citations.length) {
    return { ok: false, error: 'every citation must be {"documentId": string, "quote": string}' };
  }
  return {
    ok: true,
    data: {
      answer: cleanAnswerText(record.answer),
      citations: citations.slice(0, MAX_RAW_CITATIONS),
      notCovered: record.notCovered,
    },
  };
}

export function toAskRequest(input: AskRequestInput): AskRequest {
  return {
    question: input.question.trim().slice(0, MAX_QUESTION_CHARS),
    history: input.history
      .slice(-6)
      .map((message) => ({ role: message.role, content: message.content.trim().slice(0, MAX_HISTORY_MESSAGE_CHARS) })),
    dealContext: input.dealContext,
    documents: input.documents.map((doc) => ({ id: doc.id, name: doc.name, pages: doc.pages })),
    analysisToken: input.analysisToken,
  };
}

export interface VerifiedCitations {
  citations: VerifiedCitation[];
  /** Citations removed because they were not found in the named document. */
  dropped: number;
  /** Verified citations beyond the display cap (or repeats already shown). */
  omitted: number;
}

/**
 * Verifies every raw citation before any display cap is applied. A citation is
 * kept only when its quote is found verbatim in the document it names.
 */
export function verifyCitations(
  rawCitations: Array<{ documentId: string; quote: string }>,
  documents: QuoteDocument[],
): VerifiedCitations {
  const citations: VerifiedCitation[] = [];
  const seen = new Set<string>();
  let dropped = 0;
  let omitted = 0;
  for (const citation of rawCitations.slice(0, MAX_RAW_CITATIONS)) {
    const doc = documents.find((candidate) => candidate.id === citation.documentId);
    if (!doc) {
      dropped += 1;
      continue;
    }
    const verification = verifyQuote(citation.quote, [doc]);
    if (verification.status !== "verified") {
      dropped += 1;
      continue;
    }
    const key = normalizeForMatch(verification.quote);
    if (seen.has(key)) {
      omitted += 1;
      continue;
    }
    seen.add(key);
    if (citations.length >= MAX_DISPLAY_CITATIONS) {
      omitted += 1;
      continue;
    }
    citations.push({
      quote: verification.quote,
      documentId: doc.id,
      documentName: doc.name,
      page: verification.page,
    });
  }
  return { citations, dropped, omitted };
}

export async function runAsk(request: AskRequest): Promise<AskResult> {
  const docs: QuoteDocument[] = request.documents.map((doc) => ({ id: doc.id, name: doc.name, pages: doc.pages }));
  const system = buildAskSystemPrompt(request.dealContext, docs);
  const history: NexusMessage[] = request.history
    .map((message) => ({ role: message.role, content: message.content.trim().slice(0, MAX_HISTORY_MESSAGE_CHARS) }))
    .slice(-6);

  const outcome = await callJsonWithRepair<RawAskAnswer>({
    stage: "Follow-up answer",
    system,
    user: request.question,
    history,
    maxTokens: 5000,
    temperature: 0.1,
    timeoutMs: 45_000,
    validate: validateAskAnswer,
  });
  if (!outcome.ok || !outcome.data) {
    throw new AskFailedError(
      `The follow-up answer could not be validated after one repair attempt (${outcome.error ?? "invalid output"}).`,
      outcome.calls,
    );
  }

  const verified = verifyCitations(outcome.data.citations, docs);
  const notCovered = outcome.data.notCovered;
  const citations = notCovered ? [] : verified.citations;
  const omitted = verified.omitted + (notCovered ? verified.citations.length : 0);
  return {
    answer: outcome.data.answer,
    citations,
    notCovered,
    droppedCitations: verified.dropped,
    omittedCitations: omitted,
    receipt: summarizeReceipt(outcome.calls),
  };
}
