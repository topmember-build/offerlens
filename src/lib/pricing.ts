import type { Receipt, ReceiptCall, ReceiptTotals } from "./types";

/**
 * USD per 1M tokens: uncached input / cached input / output.
 *
 * Open-model rates come from the Fireworks serverless pricing page
 * (https://docs.fireworks.ai/serverless/pricing, checked 2026-12-18).
 * "Ultra-fast" preview variants are priced at their published preview rate.
 * Claude Opus 5.5 is the Savings dashboard baseline from Fireworks' public
 * list-price cache (input $4, cached input $0.20, cache write $5, output $20).
 */
export interface ModelRate {
  label: string;
  input: number;
  cachedInput: number;
  output: number;
}

export const OPUS_55_BASELINE: ModelRate = {
  label: "Claude Opus 5.5",
  input: 4.0,
  cachedInput: 0.2,
  output: 20.0,
};

type PriceTable = Record<string, ModelRate>;

function rate(label: string, input: number, cachedInput: number, output: number): ModelRate {
  return { label, input, cachedInput, output };
}

const OPEN_MODEL_RATES: PriceTable = {
  // DeepSeek
  "deepseek-v4p1-flash": rate("DeepSeek V4.1 Flash", 0.3, 0.006, 1.2),
  "deepseek-v4p1-flash-1017": rate("DeepSeek V4.1 Flash 1017", 0.3, 0.006, 1.2),
  "deepseek-v4p1-flash-1017-ultrafast": rate("DeepSeek V4.1 Flash 1017 Ultra-fast (Preview)", 1.2, 0.024, 4.8),
  "deepseek-v4p1-flash-1214": rate("DeepSeek V4.1 Flash 1214", 0.15, 0.003, 0.6),
  "deepseek-v4p1-flash-1214-ultrafast": rate("DeepSeek V4.1 Flash 1214 Ultra-fast (Preview)", 0.375, 0.0075, 1.5),
  // GLM
  "glm-5p3-flash": rate("GLM 5.3 Flash", 0.15, 0.03, 0.5),
  "glm-5p3": rate("GLM 5.3", 1.4, 0.26, 4.4),
  // Kimi
  "kimi-k3": rate("Kimi K3", 3.0, 0.3, 15.0),
  "kimi-k3p1-pro": rate("Kimi K3.1 Pro", 2.0, 0.2, 10.0),
  "kimi-k3p1-pro-ultrafast": rate("Kimi K3.1 Pro Ultra-fast (Preview)", 5.0, 0.5, 25.0),
  // Others Auto may route to on Fireworks serverless
  "ember-1": rate("Ember-1", 3.0, 0.3, 15.0),
  "muse-spark-open": rate("Muse Spark Open", 1.25, 0.15, 4.25),
  "inkling-2-small": rate("Inkling 2 Small", 0.3, 0.03, 1.0),
  "inkling-2-mini": rate("Inkling 2 Mini", 0.15, 0.015, 0.5),
  "hy4-flash": rate("HY4 Flash", 0.07, 0.003, 0.281),
  "qwen4-max": rate("Qwen 4 Max", 1.5, 0.075, 4.5),
  "qwen3p8-max": rate("Qwen 3.8 Max", 2.0, 0.25, 6.0),
  "minimax-m4": rate("MiniMax M4", 0.8, 0.05, 3.1),
  "minimax-m3": rate("MiniMax M3", 0.3, 0.06, 1.2),
  "minimax-m3p1-flash": rate("MiniMax M3.1 Flash", 0.15, 0.015, 0.6),
  "nemotron-lightning-3p5-30b-a3b": rate("NVIDIA Nemotron 3.5 Lightning 30B A3B", 0.05, 0.01, 0.2),
  "nemotron-3-ultra-nvfp4": rate("NVIDIA Nemotron 3 Ultra (Preview)", 0.6, 0.12, 2.4),
};

export function normalizeServedModel(servedModel: string): string {
  return servedModel
    .trim()
    .toLowerCase()
    .replace(/^accounts\/fireworks\/(models|routers)\//, "")
    .replace(/^fireworks\//, "")
    .replace(/^models\//, "")
    .replace(/-preview$/, "");
}

export function lookupRate(servedModel: string): ModelRate | null {
  const id = normalizeServedModel(servedModel);
  if (OPEN_MODEL_RATES[id]) return OPEN_MODEL_RATES[id];
  // Tolerate spellings like "deepseek-v4p1-flash-1214-ultra-fast".
  const compact = id.replace(/[-_]/g, "");
  for (const [key, value] of Object.entries(OPEN_MODEL_RATES)) {
    if (key.replace(/[-_]/g, "") === compact) return value;
  }
  // Some responses may report a dated or routed variant; match a known prefix
  // only if it is unambiguous (longest key first).
  const keys = Object.keys(OPEN_MODEL_RATES).sort((a, b) => b.length - a.length);
  for (const key of keys) {
    if (id === key || (id.includes("ultrafast") && id.startsWith(key))) return OPEN_MODEL_RATES[key];
  }
  return null;
}

/**
 * Open-weight served-model families permitted on OfferLens's lane. Proprietary
 * families are never accepted, and a served model that cannot be identified
 * as open-weight fails closed so the receipt and lane claim stay honest.
 */
const OPEN_WEIGHT_FAMILY =
  /^(?:deepseek|glm|chatglm|kimi|moonshot|qwen|minimax|nemotron|llama|meta-llama|codellama|mistral|mixtral|codestral|gemma|medgemma|phi-|phi\d|inkling|ember|muse-spark|hy4|hunyuan|hermes|dolphin|yi-|granite|olmo|smollm|solar|aya|falcon|internlm|baichuan|openchat|zephyr|wizardlm|vicuna|starling|lfm|seed-oss|gpt-oss)(?:[-_.\d/]|$)/;

const PROPRIETARY_FAMILY = /^(?:claude|gpt-|chatgpt|o[1-9](?:-|$)|gemini|command-|grok|sonnet|opus|haiku|gpt\d)/;

export function isOpenWeightServedModel(servedModel: string): boolean {
  const raw = servedModel.trim().toLowerCase();
  if (!raw || raw === "unknown") return false;
  const id = normalizeServedModel(servedModel);
  if (PROPRIETARY_FAMILY.test(id)) return false;
  return OPEN_WEIGHT_FAMILY.test(id);
}

export interface TokenBuckets {
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
}

export function costAtRate(usage: TokenBuckets, modelRate: ModelRate): number {
  const uncachedInput = Math.max(0, usage.inputTokens - usage.cachedInputTokens);
  return (
    (uncachedInput * modelRate.input +
      usage.cachedInputTokens * modelRate.cachedInput +
      usage.outputTokens * modelRate.output) /
    1_000_000
  );
}

export interface BuildReceiptCallInput {
  id: string;
  stage: string;
  servedModel: string;
  latencyMs: number;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  reasoningTokens?: number;
  providerReportedCostUsd?: number | null;
  timestamp?: string;
}

export function buildReceiptCall(input: BuildReceiptCallInput): ReceiptCall {
  const buckets: TokenBuckets = {
    inputTokens: Math.max(0, input.inputTokens),
    cachedInputTokens: Math.min(Math.max(0, input.cachedInputTokens), Math.max(0, input.inputTokens)),
    outputTokens: Math.max(0, input.outputTokens),
  };
  const modelRate = lookupRate(input.servedModel);
  const providerCost =
    typeof input.providerReportedCostUsd === "number" && Number.isFinite(input.providerReportedCostUsd)
      ? input.providerReportedCostUsd
      : null;
  let actualCostUsd: number | null = null;
  let costSource: ReceiptCall["costSource"] = "unknown";
  if (providerCost !== null) {
    actualCostUsd = providerCost;
    costSource = "provider";
  } else if (modelRate) {
    actualCostUsd = costAtRate(buckets, modelRate);
    costSource = "list-price";
  }
  const baselineCostUsd = costAtRate(buckets, OPUS_55_BASELINE);
  const savedUsd = actualCostUsd === null ? null : baselineCostUsd - actualCostUsd;
  return {
    id: input.id,
    stage: input.stage,
    requestedModel: "auto",
    servedModel: input.servedModel,
    latencyMs: Math.round(input.latencyMs),
    inputTokens: buckets.inputTokens,
    cachedInputTokens: buckets.cachedInputTokens,
    outputTokens: buckets.outputTokens,
    totalTokens: buckets.inputTokens + buckets.outputTokens,
    reasoningTokens: input.reasoningTokens ?? 0,
    actualCostUsd,
    baselineCostUsd,
    savedUsd,
    costSource,
    timestamp: input.timestamp ?? new Date().toISOString(),
  };
}

export function summarizeReceipt(calls: ReceiptCall[]): Receipt {
  const totals: ReceiptTotals = {
    callCount: calls.length,
    inputTokens: 0,
    cachedInputTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
    actualCostUsd: 0,
    baselineCostUsd: 0,
    pricedBaselineUsd: 0,
    pricedCalls: 0,
    savedUsd: 0,
    savingsPct: null,
    unpricedCalls: 0,
  };
  // Savings are only computed over calls that have an actual cost; an
  // unpriced call must not make savings look better than they are.
  for (const call of calls) {
    totals.inputTokens += call.inputTokens;
    totals.cachedInputTokens += call.cachedInputTokens;
    totals.outputTokens += call.outputTokens;
    totals.totalTokens += call.totalTokens;
    totals.baselineCostUsd += call.baselineCostUsd;
    if (call.actualCostUsd === null) {
      totals.unpricedCalls += 1;
    } else {
      totals.actualCostUsd += call.actualCostUsd;
      totals.pricedBaselineUsd += call.baselineCostUsd;
      totals.pricedCalls += 1;
    }
  }
  totals.savedUsd = totals.pricedBaselineUsd - totals.actualCostUsd;
  totals.savingsPct = totals.pricedBaselineUsd > 0 ? (totals.savedUsd / totals.pricedBaselineUsd) * 100 : null;
  return { calls, totals };
}
