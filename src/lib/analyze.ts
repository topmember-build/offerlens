import { normalizeExtraction, validateRawExtraction } from "./extract";
import { callJsonWithRepair } from "./llm-json";
import { NexusError } from "./nexus";
import { summarizeReceipt } from "./pricing";
import {
  ANALYSIS_SYSTEM_PROMPT,
  buildAnalysisPrompt,
  buildExtractionPrompt,
  EXTRACTION_SYSTEM_PROMPT,
} from "./prompts";
import { verifyQuote, sourceFromVerification, normalizeForMatch, type QuoteDocument } from "./quotes";
import { buildFallbackQuestions, buildFallbackSummary, buildRuleHints } from "./rules";
import type {
  AnalysisResult,
  ExtractionIssue,
  FactKey,
  Flag,
  OfferFacts,
  ParsedDocument,
  ReceiptCall,
  RuleHint,
  Severity,
} from "./types";

export class ExtractionFailedError extends Error {
  calls: ReceiptCall[];
  constructor(message: string, calls: ReceiptCall[]) {
    super(message);
    this.name = "ExtractionFailedError";
    this.calls = calls;
  }
}

interface RawAnalysisFlag {
  ruleId?: unknown;
  title?: unknown;
  severity?: unknown;
  quote?: unknown;
  whatItMeans?: unknown;
  ask?: unknown;
}

interface RawAnalysis {
  summary: string;
  flags: RawAnalysisFlag[];
  questions: string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function validateAnalysis(raw: unknown): { ok: true; data: RawAnalysis } | { ok: false; error: string } {
  if (!isRecord(raw)) return { ok: false, error: "response must be a JSON object" };
  if (typeof raw.summary !== "string" || raw.summary.trim().length < 10) {
    return { ok: false, error: '"summary" must be a non-empty string' };
  }
  if (!Array.isArray(raw.flags)) return { ok: false, error: '"flags" must be an array' };
  if (!Array.isArray(raw.questions)) return { ok: false, error: '"questions" must be an array of strings' };
  const questions = raw.questions.filter((q): q is string => typeof q === "string" && q.trim().length > 0);
  if (questions.length < 3) {
    return { ok: false, error: '"questions" must contain at least 5 specific questions as strings' };
  }
  return {
    ok: true,
    data: {
      summary: raw.summary.trim(),
      flags: raw.flags.filter(isRecord) as RawAnalysisFlag[],
      questions,
    },
  };
}

const SEVERITY_RANK: Record<Severity, number> = { high: 0, medium: 1, low: 2, info: 3 };
const SEVERITIES = new Set<Severity>(["high", "medium", "low", "info"]);

function cleanText(value: unknown, maxLength: number): string {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, maxLength);
}

function cleanSeverity(value: unknown): Severity {
  if (typeof value === "string" && SEVERITIES.has(value.trim().toLowerCase() as Severity)) {
    return value.trim().toLowerCase() as Severity;
  }
  return "info";
}

interface ProcessedAnalysis {
  flags: Flag[];
  questions: string[];
  summary: string;
  droppedExtraFlags: number;
}

function processAnalysis(
  raw: RawAnalysis,
  facts: OfferFacts,
  hints: RuleHint[],
  docs: QuoteDocument[],
): ProcessedAnalysis {
  const hintIds = new Set(hints.map((h) => h.ruleId));
  const llmTextByRule = new Map<string, { whatItMeans: string; ask: string }>();
  const extraCandidates: Array<{
    title: string;
    severity: Severity;
    quote: string;
    whatItMeans: string;
    ask: string;
  }> = [];

  for (const flag of raw.flags) {
    const ruleId = typeof flag.ruleId === "string" ? flag.ruleId.trim() : "";
    const whatItMeans = cleanText(flag.whatItMeans, 520);
    const ask = cleanText(flag.ask, 320);
    if (ruleId && hintIds.has(ruleId)) {
      if (whatItMeans.length >= 20 && ask.length >= 10 && !llmTextByRule.has(ruleId)) {
        llmTextByRule.set(ruleId, { whatItMeans, ask });
      }
      continue;
    }
    const quote = typeof flag.quote === "string" ? flag.quote : "";
    const title = cleanText(flag.title, 120);
    if (!quote || !title || whatItMeans.length < 20 || ask.length < 10) continue;
    extraCandidates.push({
      title,
      severity: cleanSeverity(flag.severity),
      quote,
      whatItMeans,
      ask,
    });
  }

  // Deterministic rule-pack flags are always present; the model supplies the
  // plain-English copy when its response is usable, otherwise fallback copy.
  const flags: Flag[] = hints.map((hint) => {
    const llmText = llmTextByRule.get(hint.ruleId);
    return {
      id: hint.ruleId,
      ruleId: hint.ruleId,
      title: hint.title,
      severity: hint.severity,
      quote: hint.quote,
      source: hint.source,
      whatItMeans: llmText?.whatItMeans ?? hint.fallbackMeaning,
      ask: llmText?.ask ?? hint.fallbackAsk,
      origin: "rule",
    };
  });

  const usedQuotes = new Set(flags.map((f) => normalizeForMatch(f.quote)));
  const usedTitles = new Set(flags.map((f) => normalizeForMatch(f.title)));
  let droppedExtraFlags = 0;
  let extraIndex = 0;

  for (const candidate of extraCandidates) {
    if (extraIndex >= 3) break;
    const verification = verifyQuote(candidate.quote, docs);
    if (verification.status !== "verified") {
      droppedExtraFlags += 1;
      continue;
    }
    const normalizedQuote = normalizeForMatch(verification.quote);
    const normalizedTitle = normalizeForMatch(candidate.title);
    if (usedQuotes.has(normalizedQuote) || usedTitles.has(normalizedTitle)) continue;
    usedQuotes.add(normalizedQuote);
    usedTitles.add(normalizedTitle);
    extraIndex += 1;
    flags.push({
      id: `extra-${extraIndex}`,
      ruleId: "other",
      title: candidate.title,
      severity: candidate.severity,
      quote: verification.quote,
      source: sourceFromVerification(verification),
      whatItMeans: candidate.whatItMeans,
      ask: candidate.ask,
      origin: "model",
    });
  }

  flags.sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]);

  const seen = new Set<string>();
  const questions: string[] = [];
  for (const rawQuestion of raw.questions) {
    const q = cleanText(rawQuestion, 400);
    const key = normalizeForMatch(q);
    if (q.length < 10 || seen.has(key)) continue;
    seen.add(key);
    questions.push(q);
    if (questions.length >= 10) break;
  }
  const finalQuestions = questions.length >= 5 ? questions : buildFallbackQuestions(facts);

  const summary = cleanText(raw.summary, 800);
  const finalSummary = summary.length >= 30 ? summary : buildFallbackSummary(facts);

  return { flags, questions: finalQuestions, summary: finalSummary, droppedExtraFlags };
}

function describeIssues(issues: ExtractionIssue[]): string {
  const count = issues.length;
  return `${count} model-extracted value${count === 1 ? " was" : "s were"} dropped because the supporting quote could not be verified in the documents.`;
}

export interface RunAnalysisOptions {
  documents: ParsedDocument[];
  isSample?: boolean;
}

/**
 * End-to-end analysis pipeline:
 * 1. Nexus Auto extracts fields with verbatim quotes (strict JSON).
 * 2. Code verifies every quote against the source pages and drops failures.
 * 3. Deterministic rules find known traps using verified fields/pattern hits.
 * 4. Nexus Auto explains clauses and writes recruiter questions.
 * 5. Code verifies any extra quotes and merges flags with fallbacks.
 */
export async function runAnalysis({ documents, isSample = false }: RunAnalysisOptions): Promise<AnalysisResult> {
  const startedAt = Date.now();
  const docs: QuoteDocument[] = documents.map((d) => ({ id: d.id, name: d.name, pages: d.pages }));
  const notices: string[] = [];

  const extractionSystem = EXTRACTION_SYSTEM_PROMPT;
  const extractionUser = buildExtractionPrompt(docs);
  const extractionOutcome = await callJsonWithRepair<Record<string, unknown>>({
    stage: "Extract terms",
    system: extractionSystem,
    user: extractionUser,
    maxTokens: 8000,
    timeoutMs: 60_000,
    validate: (raw) => {
      const check = validateRawExtraction(raw);
      return check.ok ? { ok: true, data: check.fields } : { ok: false, error: check.error };
    },
  });

  if (!extractionOutcome.ok || !extractionOutcome.data) {
    throw new ExtractionFailedError(
      `The model's extraction could not be validated after one repair attempt (${extractionOutcome.error ?? "invalid output"}).`,
      extractionOutcome.calls,
    );
  }

  const extractionCalls = extractionOutcome.calls;
  const normalized = normalizeExtraction(extractionOutcome.data, docs);
  const facts = normalized.facts;
  const hints = buildRuleHints(facts, docs);
  if (normalized.issues.length > 0) notices.push(describeIssues(normalized.issues));

  // Stage 2: clause analysis. If it fails, the report degrades to the
  // deterministic rule pack + fallback questions instead of failing the run.
  let degradedAnalysis = false;
  let analysisCalls: ReceiptCall[] = [];
  let processed: ProcessedAnalysis | null = null;
  let analysisError: string | null = null;

  try {
    const analysisOutcome = await callJsonWithRepair<RawAnalysis>({
      stage: "Analyze clauses",
      system: ANALYSIS_SYSTEM_PROMPT,
      user: buildAnalysisPrompt(facts, hints, docs),
      maxTokens: 8000,
      timeoutMs: 60_000,
      validate: validateAnalysis,
    });
    analysisCalls = analysisOutcome.calls;
    if (analysisOutcome.ok && analysisOutcome.data) {
      processed = processAnalysis(analysisOutcome.data, facts, hints, docs);
    } else {
      degradedAnalysis = true;
      analysisError = analysisOutcome.error;
    }
  } catch (error) {
    degradedAnalysis = true;
    analysisCalls = [];
    if (error instanceof NexusError) {
      analysisError = error.message;
    } else {
      analysisError = "Clause analysis failed.";
    }
  }

  let flags: Flag[];
  let questions: string[];
  let summary: string;

  if (processed) {
    flags = processed.flags;
    questions = processed.questions;
    summary = processed.summary;
    if (processed.droppedExtraFlags > 0) {
      notices.push(
        `${processed.droppedExtraFlags} extra clause flag${processed.droppedExtraFlags === 1 ? "" : "s"} from the model ${processed.droppedExtraFlags === 1 ? "was" : "were"} dropped because the quote was not found in the documents.`,
      );
    }
  } else {
    flags = hints.map((hint) => ({
      id: hint.ruleId,
      ruleId: hint.ruleId,
      title: hint.title,
      severity: hint.severity,
      quote: hint.quote,
      source: hint.source,
      whatItMeans: hint.fallbackMeaning,
      ask: hint.fallbackAsk,
      origin: "rule",
    }));
    flags.sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]);
    questions = buildFallbackQuestions(facts);
    summary = buildFallbackSummary(facts);
    notices.push(
      `Clause analysis was unavailable for this run${analysisError ? ` (${analysisError})` : ""}. Showing deterministic rule-pack flags and standard recruiter questions; click Analyze again to retry.`,
    );
  }

  const calls = [...extractionCalls, ...analysisCalls];
  const receipt = summarizeReceipt(calls);

  return {
    live: true,
    analyzedAt: new Date().toISOString(),
    elapsedMs: Date.now() - startedAt,
    documents,
    facts,
    issues: normalized.issues,
    quotesChecked: normalized.quotesChecked,
    quotesDropped: normalized.quotesDropped,
    flags,
    questions,
    summary,
    notices,
    degraded: { analysis: degradedAnalysis },
    receipt,
    ...(isSample
      ? {
          sampleAssumptions: {
            fullyDilutedShares: 24_000_000,
            note: "The offer packet does not state a share count, so OfferLens starts from a sample assumption of 24,000,000 fully diluted shares. Replace it with the company's number when you have it.",
          },
        }
      : {}),
  };
}

export type { FactKey, QuoteDocument };
