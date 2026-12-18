import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { DealContext, ParsedDocument } from "./types";

const TOKEN_TTL_MS = 6 * 60 * 60 * 1000;

interface TokenPayload {
  v: 1;
  exp: number;
  h: string;
}

function secret(): string {
  const dedicated = process.env.OFFERLENS_TOKEN_SECRET?.trim();
  if (dedicated) return dedicated;
  const fireworks = process.env.FIREWORKS_API_KEY?.trim();
  if (fireworks) return `offerlens-context:${fireworks}`;
  return "offerlens-local-development-secret";
}

/** Deterministic JSON with sorted object keys so client/server key order cannot break the binding. */
function canonical(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map((item) => canonical(item)).join(",")}]`;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonical(record[key])}`).join(",")}}`;
}

function contextHash(documents: Array<Pick<ParsedDocument, "id" | "name" | "pages">>, dealContext: DealContext): string {
  const payload = {
    documents: documents.map((doc) => ({ id: doc.id, name: doc.name, pages: doc.pages })),
    dealContext,
  };
  return createHash("sha256").update(canonical(payload)).digest("base64url");
}

function sign(encodedPayload: string): string {
  return createHmac("sha256", secret()).update(encodedPayload).digest("base64url");
}

/**
 * Binds the documents and extracted facts sent to /api/ask to a completed
 * server analysis. The Ask model labels that context as verified only because
 * the server checks this token before running the question.
 */
export function createAnalysisToken(
  documents: Array<Pick<ParsedDocument, "id" | "name" | "pages">>,
  dealContext: DealContext,
  now = Date.now(),
): string {
  const payload: TokenPayload = { v: 1, exp: now + TOKEN_TTL_MS, h: contextHash(documents, dealContext) };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  return `${encoded}.${sign(encoded)}`;
}

export function verifyAnalysisToken(
  token: string,
  documents: Array<Pick<ParsedDocument, "id" | "name" | "pages">>,
  dealContext: DealContext,
  now = Date.now(),
): boolean {
  if (typeof token !== "string") return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [encoded, signature] = parts;
  if (!encoded || !signature) return false;
  let expected: string;
  try {
    expected = sign(encoded);
  } catch {
    return false;
  }
  const got = Buffer.from(signature);
  const want = Buffer.from(expected);
  if (got.length !== want.length || !timingSafeEqual(got, want)) return false;
  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as Partial<TokenPayload>;
    if (payload.v !== 1 || typeof payload.exp !== "number" || typeof payload.h !== "string") return false;
    if (payload.exp < now) return false;
    return payload.h === contextHash(documents, dealContext);
  } catch {
    return false;
  }
}
