import { callNexus, type NexusCallOptions, type NexusMessage } from "./nexus";
import type { ReceiptCall } from "./types";

export interface JsonCallSpec<T> {
  stage: string;
  system: string;
  user: string;
  maxTokens: number;
  temperature?: number;
  timeoutMs?: number;
  /** Optional prior turns placed between the system prompt and the user turn. */
  history?: NexusMessage[];
  validate: (raw: unknown) => { ok: true; data: T } | { ok: false; error: string };
}

export interface JsonCallOutcome<T> {
  ok: boolean;
  data: T | null;
  error: string | null;
  calls: ReceiptCall[];
}

/** Extracts a JSON object from a model response, tolerating code fences and stray preamble. */
export function extractJsonObject(text: string): { ok: true; value: unknown } | { ok: false; error: string } {
  const trimmed = text.trim();
  if (!trimmed) return { ok: false, error: "empty response" };
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  const candidates: string[] = [unfenced, trimmed];
  const firstBrace = unfenced.indexOf("{");
  const lastBrace = unfenced.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    candidates.push(unfenced.slice(firstBrace, lastBrace + 1));
  }
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === "object") return { ok: true, value: parsed };
    } catch {
      // try the next candidate
    }
  }
  return { ok: false, error: "response was not valid JSON" };
}

/**
 * Calls Nexus Auto expecting a strict JSON object, validates it, and makes at
 * most one schema-repair call. Every call (including a repair) is returned in
 * the receipt. Transport errors are thrown as NexusError.
 */
export async function callJsonWithRepair<T>(spec: JsonCallSpec<T>): Promise<JsonCallOutcome<T>> {
  const baseOptions: Omit<NexusCallOptions, "messages" | "maxTokens"> = {
    stage: spec.stage,
    temperature: spec.temperature ?? 0,
    json: true,
    timeoutMs: spec.timeoutMs,
  };
  const messages: NexusMessage[] = [
    { role: "system", content: spec.system },
    ...(spec.history ?? []),
    { role: "user", content: spec.user },
  ];
  const calls: ReceiptCall[] = [];

  const first = await callNexus({
    ...baseOptions,
    messages,
    maxTokens: spec.maxTokens,
  });
  calls.push(first.call);

  const firstParse = extractJsonObject(first.content);
  let firstError = firstParse.ok ? null : firstParse.error;
  if (firstParse.ok) {
    const validation = spec.validate(firstParse.value);
    if (validation.ok) return { ok: true, data: validation.data, error: null, calls };
    firstError = validation.error;
  }

  // One schema-repair attempt, feeding back the bad output and the reason.
  const repairMessages: NexusMessage[] = [
    ...messages,
    { role: "assistant", content: first.content || "(empty response)" },
    {
      role: "user",
      content: `Your previous response could not be used: ${firstError ?? "invalid format"}. Return only a corrected JSON object that satisfies every rule in the original instructions. Do not add commentary or markdown fences.`,
    },
  ];
  const second = await callNexus({
    ...baseOptions,
    stage: `${spec.stage} · repair`,
    messages: repairMessages,
    maxTokens: Math.ceil(spec.maxTokens * 1.35),
  });
  calls.push(second.call);

  const secondParse = extractJsonObject(second.content);
  if (!secondParse.ok) {
    return { ok: false, data: null, error: secondParse.error, calls };
  }
  const secondValidation = spec.validate(secondParse.value);
  if (secondValidation.ok) {
    return { ok: true, data: secondValidation.data, error: null, calls };
  }
  return { ok: false, data: null, error: secondValidation.error, calls };
}
