import { AskFailedError, runAsk, toAskRequest } from "@/lib/ask";
import {
  budgetExhausted,
  checkRateLimit,
  clientKey,
  consumeModelBudget,
  jsonError,
  readJsonBody,
  refundModelBudget,
  tooManyAttempts,
} from "@/lib/http";
import { nexusConfigured, NexusError } from "@/lib/nexus";
import { verifyAnalysisToken } from "@/lib/token";
import { askRequestSchema, firstIssue } from "@/lib/validators";

// At most two 45-second calls (initial answer + one schema repair).
export const maxDuration = 90;
const NO_STORE = { "Cache-Control": "no-store" };
const RESERVED_CALLS = 2;

function nexusFailure(error: NexusError): Response {
  if (error.code === "no_api_key" || error.code === "auth_error") {
    return jsonError(503, "NEXUS_NOT_CONFIGURED", error.message, { calls: error.calls });
  }
  if (error.code === "rate_limited") {
    return jsonError(429, "UPSTREAM_RATE_LIMITED", error.message, { calls: error.calls });
  }
  if (error.code === "timeout") {
    return jsonError(504, "UPSTREAM_TIMEOUT", error.message, { calls: error.calls });
  }
  return jsonError(502, "UPSTREAM_ERROR", error.message, { calls: error.calls });
}

export async function POST(request: Request) {
  const limit = checkRateLimit("ask", clientKey(request), 40, 10 * 60_000);
  if (!limit.ok) return tooManyAttempts(limit.retryAfterSec);
  if (!nexusConfigured()) {
    return jsonError(503, "NOT_CONFIGURED", "Live follow-up answers are not configured on this server. Set FIREWORKS_API_KEY and restart.");
  }

  const body = await readJsonBody(request, 340_000);
  if (!body.ok) return body.response;
  const parsed = askRequestSchema.safeParse(body.data);
  if (!parsed.success) {
    return jsonError(400, "INVALID_REQUEST", firstIssue(parsed.error));
  }

  const askRequest = toAskRequest(parsed.data);
  // The deals context and documents are re-sent by the client for stateless
  // serverless calls. Only treat them as verified when the HMAC token from a
  // completed analysis matches them exactly.
  if (!verifyAnalysisToken(askRequest.analysisToken, askRequest.documents, askRequest.dealContext)) {
    return jsonError(
      400,
      "CONTEXT_UNVERIFIED",
      "The analysis for this packet could not be verified. Run Analyze again, then ask your question.",
    );
  }

  const budget = consumeModelBudget(RESERVED_CALLS);
  if (!budget.ok) return budgetExhausted();
  let settled = false;
  const settle = (calls: number | null) => {
    if (settled) return;
    settled = true;
    if (calls !== null) refundModelBudget(RESERVED_CALLS - Math.min(RESERVED_CALLS, Math.max(0, calls)));
  };

  try {
    const result = await runAsk(askRequest);
    settle(result.receipt.calls.length);
    return Response.json(result, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof AskFailedError) {
      settle(error.calls.length);
      return jsonError(422, "ASK_FAILED", error.message, { calls: error.calls });
    }
    if (error instanceof NexusError) {
      settle(error.calls.length > 0 ? error.calls.length : null);
      return nexusFailure(error);
    }
    console.error("ask failed", error);
    settle(null);
    return jsonError(500, "INTERNAL_ERROR", "Something went wrong while answering the question. Please try again.");
  }
}
