import { createHash } from "node:crypto";
import type { ReceiptCall } from "./types";

interface GuardState {
  buckets: Map<string, number[]>;
  budgetDate: string;
  budgetUsed: number;
}

const globalStore = globalThis as unknown as { __offerlensGuard?: GuardState };
const MAX_BUCKETS = 2000;
const DEFAULT_DAILY_MODEL_CALL_BUDGET = 400;

function todayUTC(): string {
  return new Date().toISOString().slice(0, 10);
}

function guard(): GuardState {
  if (!globalStore.__offerlensGuard) {
    globalStore.__offerlensGuard = { buckets: new Map(), budgetDate: todayUTC(), budgetUsed: 0 };
  }
  const state = globalStore.__offerlensGuard;
  if (state.budgetDate !== todayUTC()) {
    state.budgetDate = todayUTC();
    state.budgetUsed = 0;
  }
  return state;
}

/**
 * Rate-limit key. Only proxy headers set by the hosting platform are trusted;
 * a generic x-forwarded-for header can be spoofed by the caller. Without a
 * platform IP, fall back to a stable anonymous fingerprint instead of one
 * shared bucket for every visitor.
 */
export function clientKey(request: Request): string {
  const vercelForwarded = request.headers.get("x-vercel-forwarded-for");
  if (vercelForwarded) {
    const first = vercelForwarded.split(",")[0]?.trim();
    if (first) return `ip:${first.slice(0, 64)}`;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return `ip:${realIp.slice(0, 64)}`;
  const fingerprint = `${request.headers.get("user-agent") ?? "no-agent"}|${request.headers.get("accept-language") ?? ""}`;
  return `anon:${createHash("sha256").update(fingerprint).digest("hex").slice(0, 20)}`;
}

export type LimitResult = { ok: true } | { ok: false; retryAfterSec: number };

/** In-memory sliding-window limiter. Each server instance keeps its own window. */
export function checkRateLimit(bucket: string, key: string, limit: number, windowMs: number): LimitResult {
  const state = guard();
  const now = Date.now();
  const composite = `${bucket}:${key}`;
  const hits = (state.buckets.get(composite) ?? []).filter((t) => now - t < windowMs);
  if (hits.length >= limit) {
    const oldest = hits[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    state.buckets.delete(composite);
    state.buckets.set(composite, hits);
    return { ok: false, retryAfterSec };
  }
  hits.push(now);
  // Re-insert so Map iteration order approximates least-recently-used.
  state.buckets.delete(composite);
  state.buckets.set(composite, hits);
  if (state.buckets.size > MAX_BUCKETS) {
    for (const [k, v] of state.buckets) {
      if (v.every((t) => now - t >= windowMs)) state.buckets.delete(k);
    }
    while (state.buckets.size > MAX_BUCKETS) {
      const oldest = state.buckets.keys().next();
      if (oldest.done) break;
      state.buckets.delete(oldest.value);
    }
  }
  return { ok: true };
}

export function dailyModelCallBudget(): number {
  const raw = process.env.DAILY_MODEL_CALL_BUDGET?.trim();
  if (!raw) return DEFAULT_DAILY_MODEL_CALL_BUDGET;
  const parsed = Number(raw);
  if (Number.isFinite(parsed) && parsed >= 0) return Math.floor(parsed);
  return DEFAULT_DAILY_MODEL_CALL_BUDGET;
}

/**
 * Server-wide daily ceiling on Nexus Auto calls (including schema repairs).
 * It is a spend guard for a public demo, not a billing guarantee. Routes
 * reserve the worst-case number of calls, then refund whatever was not used.
 */
export function consumeModelBudget(calls = 1): { ok: true; remaining: number } | { ok: false; remaining: number } {
  const state = guard();
  const budget = dailyModelCallBudget();
  if (state.budgetUsed + calls > budget) return { ok: false, remaining: Math.max(0, budget - state.budgetUsed) };
  state.budgetUsed += calls;
  return { ok: true, remaining: budget - state.budgetUsed };
}

/** Returns unused reserved calls to the daily budget. */
export function refundModelBudget(calls: number): void {
  if (!Number.isFinite(calls) || calls <= 0) return;
  const state = guard();
  state.budgetUsed = Math.max(0, state.budgetUsed - Math.floor(calls));
}

/** Number of billed calls attached to an error, or null when unknown. */
export function callsOnError(error: unknown): ReceiptCall[] | null {
  if (error && typeof error === "object" && "calls" in error) {
    const calls = (error as { calls?: unknown }).calls;
    if (Array.isArray(calls)) return calls as ReceiptCall[];
  }
  return null;
}

export function jsonError(
  status: number,
  code: string,
  message: string,
  extra: { calls?: ReceiptCall[]; retryAfterSec?: number } = {},
): Response {
  const headers: Record<string, string> = { "Cache-Control": "no-store" };
  if (extra.retryAfterSec) headers["Retry-After"] = String(extra.retryAfterSec);
  const body: Record<string, unknown> = { error: { code, message } };
  if (extra.calls && extra.calls.length > 0) body.calls = extra.calls;
  return Response.json(body, { status, headers });
}

export function tooManyAttempts(retryAfterSec: number): Response {
  const minutes = Math.max(1, Math.ceil(retryAfterSec / 60));
  return jsonError(
    429,
    "RATE_LIMITED",
    `Too many requests from this connection. Try again in about ${minutes} minute${minutes === 1 ? "" : "s"}.`,
    { retryAfterSec },
  );
}

export function budgetExhausted(): Response {
  return jsonError(
    429,
    "BUDGET_EXHAUSTED",
    "This demo has reached its daily limit of live Nexus Auto calls. Try again after 00:00 UTC or run OfferLens locally with your own Fireworks API key.",
  );
}

/**
 * Reads a request body into memory with a hard byte cap, rejecting oversized
 * payloads before buffering the whole body. Returns null when the cap is hit.
 */
export async function readBytesCapped(request: Request, maxBytes: number): Promise<Uint8Array | null> {
  const lengthHeader = request.headers.get("content-length");
  if (lengthHeader) {
    const declared = Number(lengthHeader);
    if (Number.isFinite(declared) && declared > maxBytes) return null;
  }
  if (!request.body) {
    let buffer: ArrayBuffer;
    try {
      buffer = await request.arrayBuffer();
    } catch {
      throw new Error("body_read_failed");
    }
    return buffer.byteLength > maxBytes ? null : new Uint8Array(buffer);
  }
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        total += value.byteLength;
        if (total > maxBytes) {
          try {
            await reader.cancel();
          } catch {
            // ignore cancel errors
          }
          return null;
        }
        chunks.push(value);
      }
    }
  } catch {
    throw new Error("body_read_failed");
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

export async function readJsonBody(
  request: Request,
  maxBytes = 260_000,
): Promise<{ ok: true; data: unknown } | { ok: false; response: Response }> {
  let bytes: Uint8Array | null;
  try {
    bytes = await readBytesCapped(request, maxBytes);
  } catch {
    return { ok: false, response: jsonError(400, "BAD_REQUEST", "Could not read the request body.") };
  }
  if (bytes === null) {
    return { ok: false, response: jsonError(413, "BODY_TOO_LARGE", "Request body is too large.") };
  }
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return { ok: false, response: jsonError(400, "INVALID_JSON", "Request body must be UTF-8 JSON.") };
  }
  try {
    return { ok: true, data: JSON.parse(text) };
  } catch {
    return { ok: false, response: jsonError(400, "INVALID_JSON", "Request body must be valid JSON.") };
  }
}
