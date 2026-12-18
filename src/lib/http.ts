import type { ReceiptCall } from "./types";

interface GuardState {
  buckets: Map<string, number[]>;
  budgetDate: string;
  budgetUsed: number;
}

const globalStore = globalThis as unknown as { __offerlensGuard?: GuardState };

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

export function clientKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp.slice(0, 64);
  return "local";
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
    state.buckets.set(composite, hits);
    return { ok: false, retryAfterSec };
  }
  hits.push(now);
  state.buckets.set(composite, hits);
  if (state.buckets.size > 4000) {
    for (const [k, v] of state.buckets) {
      if (v.every((t) => now - t >= windowMs)) state.buckets.delete(k);
    }
  }
  return { ok: true };
}

export function dailyModelCallBudget(): number {
  const raw = Number(process.env.DAILY_MODEL_CALL_BUDGET);
  if (Number.isFinite(raw) && raw >= 0) return Math.floor(raw);
  return 400;
}

/**
 * Server-wide daily ceiling on Nexus Auto calls (including schema repairs).
 * It is a spend guard for a public demo, not a billing guarantee.
 */
export function consumeModelBudget(calls = 1): { ok: true; remaining: number } | { ok: false; remaining: number } {
  const state = guard();
  const budget = dailyModelCallBudget();
  if (state.budgetUsed + calls > budget) return { ok: false, remaining: Math.max(0, budget - state.budgetUsed) };
  state.budgetUsed += calls;
  return { ok: true, remaining: budget - state.budgetUsed };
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

export async function readJsonBody(request: Request, maxBytes = 260_000): Promise<{ ok: true; data: unknown } | { ok: false; response: Response }> {
  const lengthHeader = request.headers.get("content-length");
  if (lengthHeader && Number(lengthHeader) > maxBytes) {
    return { ok: false, response: jsonError(413, "BODY_TOO_LARGE", "Request body is too large.") };
  }
  let text: string;
  try {
    text = await request.text();
  } catch {
    return { ok: false, response: jsonError(400, "BAD_REQUEST", "Could not read the request body.") };
  }
  if (text.length > maxBytes) {
    return { ok: false, response: jsonError(413, "BODY_TOO_LARGE", "Request body is too large.") };
  }
  try {
    return { ok: true, data: JSON.parse(text) };
  } catch {
    return { ok: false, response: jsonError(400, "INVALID_JSON", "Request body must be valid JSON.") };
  }
}
