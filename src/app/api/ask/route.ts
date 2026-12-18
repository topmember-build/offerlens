import { AskFailedError, runAsk, toAskRequest } from "@/lib/ask";
import {
  budgetExhausted,
  checkRateLimit,
  clientKey,
  consumeModelBudget,
  jsonError,
  readJsonBody,
  tooManyAttempts,
} from "@/lib/http";
import { nexusConfigured, NexusError } from "@/lib/nexus";
import { askRequestSchema, firstIssue } from "@/lib/validators";

export const maxDuration = 90;
const NO_STORE = { "Cache-Control": "no-store" };

function nexusFailure(error: NexusError): Response {
  if (error.code === "no_api_key" || error.code === "auth_error") return jsonError(503, "NEXUS_NOT_CONFIGURED", error.message);
  if (error.code === "rate_limited") return jsonError(429, "UPSTREAM_RATE_LIMITED", error.message);
  if (error.code === "timeout") return jsonError(504, "UPSTREAM_TIMEOUT", error.message);
  return jsonError(502, "UPSTREAM_ERROR", error.message);
}

export async function POST(request: Request) {
  const limit = checkRateLimit("ask", clientKey(request), 40, 10 * 60_000);
  if (!limit.ok) return tooManyAttempts(limit.retryAfterSec);
  if (!nexusConfigured()) {
    return jsonError(503, "NOT_CONFIGURED", "Live follow-up answers are not configured on this server. Set FIREWORKS_API_KEY and restart.");
  }

  const body = await readJsonBody(request, 280_000);
  if (!body.ok) return body.response;
  const parsed = askRequestSchema.safeParse(body.data);
  if (!parsed.success) {
    return jsonError(400, "INVALID_REQUEST", firstIssue(parsed.error));
  }

  const budget = consumeModelBudget(2);
  if (!budget.ok) return budgetExhausted();

  try {
    const result = await runAsk(toAskRequest(parsed.data));
    return Response.json(result, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof AskFailedError) {
      return jsonError(422, "ASK_FAILED", error.message, { calls: error.calls });
    }
    if (error instanceof NexusError) return nexusFailure(error);
    console.error("ask failed", error);
    return jsonError(500, "INTERNAL_ERROR", "Something went wrong while answering the question. Please try again.");
  }
}
