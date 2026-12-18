import { callJsonWithRepair } from "./llm-json";
import { buildDraftMessages } from "./prompts";
import { summarizeReceipt } from "./pricing";
import type { DraftAskInput, DraftRequest, DraftResult, ReceiptCall } from "./types";
import type { DraftRequestInput } from "./validators";

export class DraftFailedError extends Error {
  calls: ReceiptCall[];
  constructor(message: string, calls: ReceiptCall[]) {
    super(message);
    this.name = "DraftFailedError";
    this.calls = calls;
  }
}

function normalizeSubject(raw: string): string {
  return raw
    .replace(/[\r\n]+/g, " ")
    .replace(/^subject\s*:\s*/i, "")
    .replace(/[*_#`]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);
}

/** Keeps plain-text paragraphs while stripping accidental markdown. */
export function normalizeEmailBody(raw: string): string {
  return raw
    .replace(/\r\n?/g, "\n")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/__(.+?)__/g, "$1")
    .replace(/^[-*•]\s+/gm, "")
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, 4000);
}

interface CleanDraft {
  subject: string;
  body: string;
}

function validateDraft(raw: unknown): { ok: true; data: CleanDraft } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "response must be a JSON object" };
  }
  const record = raw as Record<string, unknown>;
  if (typeof record.subject !== "string" || typeof record.body !== "string") {
    return { ok: false, error: 'response must contain string "subject" and "body" fields' };
  }
  const subject = normalizeSubject(record.subject);
  const body = normalizeEmailBody(record.body);
  if (subject.length < 3) return { ok: false, error: '"subject" is too short' };
  if (body.length < 60) return { ok: false, error: '"body" must be a complete email of at least 60 characters' };
  if (body.length > 4000) return { ok: false, error: '"body" must be under 4000 characters' };
  return { ok: true, data: { subject, body } };
}

export function toDraftRequest(input: DraftRequestInput): DraftRequest {
  const asks: DraftAskInput[] = input.asks.map((ask) => ({
    id: ask.id.trim().slice(0, 64),
    title: ask.title.replace(/\s+/g, " ").trim().slice(0, 160),
    ask: ask.ask.replace(/\s+/g, " ").trim().slice(0, 420),
  }));
  return {
    candidateName: input.candidateName,
    company: input.company,
    roleTitle: input.roleTitle,
    tone: input.tone,
    asks,
    facts: {
      baseSalary: input.facts?.baseSalary ?? null,
      optionCount: input.facts?.optionCount ?? null,
      strikePrice: input.facts?.strikePrice ?? null,
      targetBonusPercent: input.facts?.targetBonusPercent ?? null,
    },
  };
}

export async function runDraft(request: DraftRequest): Promise<DraftResult> {
  const { system, user } = buildDraftMessages(request, request.facts ?? {
    baseSalary: null,
    optionCount: null,
    strikePrice: null,
    targetBonusPercent: null,
  });
  const outcome = await callJsonWithRepair<CleanDraft>({
    stage: "Draft email",
    system,
    user,
    maxTokens: 5000,
    temperature: 0.2,
    timeoutMs: 45_000,
    validate: validateDraft,
  });
  if (!outcome.ok || !outcome.data) {
    throw new DraftFailedError(
      `The email draft could not be validated after one repair attempt (${outcome.error ?? "invalid output"}).`,
      outcome.calls,
    );
  }
  return {
    subject: outcome.data.subject,
    body: outcome.data.body,
    includedAskIds: request.asks.map((ask) => ask.id),
    receipt: summarizeReceipt(outcome.calls),
  };
}
