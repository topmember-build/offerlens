import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { buildDealContext } from "../context";
import { emptyFacts } from "../extract";
import { createAnalysisToken, verifyAnalysisToken } from "../token";
import type { DealContext } from "../types";

const docs = [{ id: "doc-1", name: "offer.pdf", pages: ["Page one text about the offer.", "Page two text about vesting."] }];

function context(): DealContext {
  const facts = emptyFacts();
  facts.company.value = "Kestrel Works, Inc.";
  facts.optionCount.value = 18_000;
  facts.strikePrice.value = 4.25;
  facts.vestingYears.value = 4;
  facts.vestingFrequency.value = "monthly";
  return buildDealContext(facts);
}

const originalSecret = process.env.OFFERLENS_TOKEN_SECRET;

describe("analysis token", () => {
  beforeEach(() => {
    process.env.OFFERLENS_TOKEN_SECRET = "offerlens-unit-test-secret";
  });

  afterAll(() => {
    if (originalSecret === undefined) delete process.env.OFFERLENS_TOKEN_SECRET;
    else process.env.OFFERLENS_TOKEN_SECRET = originalSecret;
  });

  it("verifies a token against the same documents and deal context", () => {
    const ctx = context();
    const token = createAnalysisToken(docs, ctx, 1_000);
    expect(verifyAnalysisToken(token, docs, ctx, 1_000)).toBe(true);
    expect(verifyAnalysisToken(token, docs, ctx, 1_000 + 6 * 60 * 60 * 1000)).toBe(true);
  });

  it("does not depend on object key order", () => {
    const ctx = context();
    const reversed = Object.fromEntries(Object.entries(ctx).reverse()) as unknown as DealContext;
    const token = createAnalysisToken(docs, ctx, 5_000);
    expect(verifyAnalysisToken(token, docs, reversed, 5_000)).toBe(true);
  });

  it("rejects altered page text, document names, or deal values", () => {
    const ctx = context();
    const token = createAnalysisToken(docs, ctx, 5_000);
    const alteredPages = [{ ...docs[0], pages: [docs[0].pages[0], `${docs[0].pages[1]} extra`] }];
    expect(verifyAnalysisToken(token, alteredPages, ctx, 5_000)).toBe(false);
    expect(verifyAnalysisToken(token, [{ ...docs[0], name: "other.pdf" }], ctx, 5_000)).toBe(false);
    expect(verifyAnalysisToken(token, docs, { ...ctx, optionCount: 36_000 }, 5_000)).toBe(false);
    expect(verifyAnalysisToken(token, docs, { ...ctx, strikePrice: 0.01 }, 5_000)).toBe(false);
    expect(verifyAnalysisToken(token, docs, { ...ctx, vestingFrequency: "annual" }, 5_000)).toBe(false);
  });

  it("rejects tampered payloads and signatures", () => {
    const ctx = context();
    const token = createAnalysisToken(docs, ctx, 5_000);
    const [encoded, signature] = token.split(".");
    const flipped = `${encoded.slice(0, -1)}${encoded.endsWith("A") ? "B" : "A"}.${signature}`;
    expect(verifyAnalysisToken(flipped, docs, ctx, 5_000)).toBe(false);
    expect(verifyAnalysisToken(`${encoded}.${signature.slice(0, -2)}xx`, docs, ctx, 5_000)).toBe(false);
    expect(verifyAnalysisToken(`${encoded}.`, docs, ctx, 5_000)).toBe(false);
    expect(verifyAnalysisToken("only-one-part", docs, ctx, 5_000)).toBe(false);
    expect(verifyAnalysisToken("", docs, ctx, 5_000)).toBe(false);
  });

  it("rejects expired tokens", () => {
    const ctx = context();
    const token = createAnalysisToken(docs, ctx, 1_000);
    expect(verifyAnalysisToken(token, docs, ctx, 1_000 + 6 * 60 * 60 * 1000 + 1)).toBe(false);
  });

  it("signs with a different key when the secret changes", () => {
    const ctx = context();
    const token = createAnalysisToken(docs, ctx, 1_000);
    process.env.OFFERLENS_TOKEN_SECRET = "a-different-secret";
    expect(verifyAnalysisToken(token, docs, ctx, 1_000)).toBe(false);
  });
});
