import { randomUUID } from "node:crypto";
import { buildReceiptCall } from "./pricing";
import type { ReceiptCall } from "./types";

export type NexusMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

export interface NexusErrorCode {
  code:
    | "no_api_key"
    | "auth_error"
    | "rate_limited"
    | "timeout"
    | "upstream_error"
    | "empty_response";
}

export class NexusError extends Error {
  code: NexusErrorCode["code"];
  status: number;
  retryable: boolean;

  constructor(code: NexusErrorCode["code"], status: number, message: string, retryable = false) {
    super(message);
    this.name = "NexusError";
    this.code = code;
    this.status = status;
    this.retryable = retryable;
  }
}

export interface NexusCallOptions {
  stage: string;
  messages: NexusMessage[];
  maxTokens: number;
  temperature?: number;
  json?: boolean;
  timeoutMs?: number;
}

export interface NexusCallOutcome {
  content: string;
  finishReason: string;
  servedModel: string;
  call: ReceiptCall;
}

interface FireworksUsage {
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
  cost?: number;
  prompt_tokens_details?: { cached_tokens?: number };
  completion_tokens_details?: { reasoning_tokens?: number };
}

interface FireworksResponse {
  model?: string;
  choices?: Array<{
    finish_reason?: string;
    message?: { content?: string | null };
  }>;
  usage?: FireworksUsage;
  error?: { message?: string };
}

const DEFAULT_BASE_URL = "https://api.fireworks.ai/inference/v1";
const DEFAULT_TIMEOUT_MS = 45_000;

export function nexusConfigured(): boolean {
  return Boolean(process.env.FIREWORKS_API_KEY && process.env.FIREWORKS_API_KEY.trim().length > 0);
}

/**
 * Calls Fireworks Nexus Auto (model `auto`) through the OpenAI-compatible Chat
 * Completions endpoint. The response's `model` (or served-model header) names
 * the model that actually served the turn; it is recorded in the receipt.
 */
export async function callNexus(options: NexusCallOptions): Promise<NexusCallOutcome> {
  const apiKey = process.env.FIREWORKS_API_KEY?.trim();
  if (!apiKey) {
    throw new NexusError(
      "no_api_key",
      503,
      "Nexus Auto is not configured on this server. Set FIREWORKS_API_KEY and restart.",
    );
  }

  const baseUrl = (process.env.NEXUS_API_BASE_URL?.trim() || DEFAULT_BASE_URL).replace(/\/+$/, "");
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const startedAt = Date.now();

  const requestBody: Record<string, unknown> = {
    model: "auto",
    messages: options.messages,
    max_tokens: options.maxTokens,
    temperature: options.temperature ?? 0,
    stream: false,
  };
  if (options.json) requestBody.response_format = { type: "json_object" };

  let response: Response;
  try {
    response = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(requestBody),
      signal: controller.signal,
    });
  } catch (error) {
    const aborted = error instanceof Error && (error.name === "AbortError" || controller.signal.aborted);
    if (aborted) {
      throw new NexusError("timeout", 504, "The model took too long to respond. Please try again.", true);
    }
    throw new NexusError("upstream_error", 502, "Could not reach Nexus Auto. Please try again.", true);
  } finally {
    clearTimeout(timer);
  }

  const rawText = await response.text();
  let data: FireworksResponse | null = null;
  try {
    data = JSON.parse(rawText) as FireworksResponse;
  } catch {
    data = null;
  }

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new NexusError(
        "auth_error",
        502,
        "Nexus rejected the server's API key. Re-check FIREWORKS_API_KEY on the server.",
      );
    }
    if (response.status === 429) {
      throw new NexusError("rate_limited", 429, "Nexus Auto is rate-limited right now. Please try again in a moment.", true);
    }
    const upstreamMessage = data?.error?.message;
    const safeSuffix =
      typeof upstreamMessage === "string" && upstreamMessage.length > 0 && upstreamMessage.length <= 200
        ? ` (${upstreamMessage})`
        : "";
    throw new NexusError("upstream_error", 502, `Nexus Auto returned an error${safeSuffix}. Please try again.`, true);
  }

  if (!data || !Array.isArray(data.choices) || data.choices.length === 0) {
    throw new NexusError("empty_response", 502, "Nexus Auto returned an empty response. Please try again.", true);
  }

  const latencyMs = Date.now() - startedAt;
  const servedModel =
    response.headers.get("x-firerouter-served-model")?.trim() ||
    (typeof data.model === "string" && data.model.trim()) ||
    "unknown";
  const usage = data.usage ?? {};
  const inputTokens = Number(usage.prompt_tokens) || 0;
  const outputTokens = Number(usage.completion_tokens) || 0;
  const cachedInputTokens = Number(usage.prompt_tokens_details?.cached_tokens) || 0;
  const reasoningTokens = Number(usage.completion_tokens_details?.reasoning_tokens) || 0;
  const providerReportedCostUsd = typeof usage.cost === "number" && Number.isFinite(usage.cost) ? usage.cost : null;

  const call = buildReceiptCall({
    id: `call-${randomUUID().slice(0, 8)}`,
    stage: options.stage,
    servedModel,
    latencyMs,
    inputTokens,
    cachedInputTokens,
    outputTokens,
    reasoningTokens,
    providerReportedCostUsd,
    timestamp: new Date(startedAt).toISOString(),
  });

  const content = data.choices[0]?.message?.content;
  const text = typeof content === "string" ? content : "";

  return {
    content: text,
    finishReason: data.choices[0]?.finish_reason ?? "unknown",
    servedModel,
    call,
  };
}
