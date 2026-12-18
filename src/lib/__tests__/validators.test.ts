import { describe, expect, it } from "vitest";
import { buildDealContext } from "../context";
import { emptyFacts, FACT_KEYS } from "../extract";
import { askRequestSchema, draftRequestSchema, firstIssue } from "../validators";
import type { ParsedDocument } from "../types";

const docs: ParsedDocument[] = [
  { id: "doc-1", name: "offer.pdf", pages: ["Base salary is $185,000.", "Options: 18,000."], pageCount: 2, charCount: 42 },
];

function validAsk() {
  const ctx = buildDealContext(emptyFacts());
  return {
    question: "What happens to my options if I leave after 18 months?",
    history: [{ role: "user", content: "Hello" }],
    dealContext: ctx,
    documents: docs.map((doc) => ({ id: doc.id, name: doc.name, pages: doc.pages })),
    analysisToken: "a".repeat(30),
  };
}

describe("askRequestSchema", () => {
  it("accepts a valid ask request", () => {
    expect(askRequestSchema.safeParse(validAsk()).success).toBe(true);
  });

  it("requires the analysis token", () => {
    const withoutToken: Record<string, unknown> = validAsk();
    delete withoutToken.analysisToken;
    const parsed = askRequestSchema.safeParse(withoutToken);
    expect(parsed.success).toBe(false);
    if (!parsed.success) expect(firstIssue(parsed.error)).toContain("analysisToken");
    expect(askRequestSchema.safeParse({ ...validAsk(), analysisToken: "short" }).success).toBe(false);
  });

  it("enforces question, history, and document caps", () => {
    expect(askRequestSchema.safeParse({ ...validAsk(), question: "x".repeat(601) }).success).toBe(false);
    expect(askRequestSchema.safeParse({ ...validAsk(), question: "x".repeat(600) }).success).toBe(true);
    expect(askRequestSchema.safeParse({ ...validAsk(), question: "  " }).success).toBe(false);
    expect(
      askRequestSchema.safeParse({
        ...validAsk(),
        history: Array.from({ length: 9 }, () => ({ role: "user", content: "hello" })),
      }).success,
    ).toBe(false);
    expect(
      askRequestSchema.safeParse({
        ...validAsk(),
        history: [{ role: "user", content: "x".repeat(2401) }],
      }).success,
    ).toBe(false);
    expect(
      askRequestSchema.safeParse({
        ...validAsk(),
        documents: Array.from({ length: 5 }, (_, i) => ({ id: `doc-${i}`, name: "x.pdf", pages: ["text"] })),
      }).success,
    ).toBe(false);
    expect(
      askRequestSchema.safeParse({
        ...validAsk(),
        documents: [{ id: "doc-1", name: "x.pdf", pages: Array.from({ length: 31 }, () => "page") }],
      }).success,
    ).toBe(false);
  });

  it("rejects documents whose combined text exceeds the char cap", () => {
    const bigPage = "x".repeat(80_000);
    expect(
      askRequestSchema.safeParse({
        ...validAsk(),
        documents: [
          { id: "doc-1", name: "a.pdf", pages: [bigPage, bigPage] },
          { id: "doc-2", name: "b.pdf", pages: [bigPage] },
        ],
      }).success,
    ).toBe(false);
  });

  it("rejects unknown roles and invalid enum values", () => {
    expect(
      askRequestSchema.safeParse({ ...validAsk(), history: [{ role: "system", content: "hello" }] }).success,
    ).toBe(false);
    expect(
      askRequestSchema.safeParse({
        ...validAsk(),
        dealContext: { ...buildDealContext(emptyFacts()), equityType: "stock" },
      }).success,
    ).toBe(false);
  });

  it("ensures the deal context covers every deal field", () => {
    const ctx = buildDealContext(emptyFacts()) as unknown as Record<string, unknown>;
    expect(Object.keys(ctx)).toHaveLength(23);
    expect(askRequestSchema.safeParse({ ...validAsk(), dealContext: { ...ctx, optionCount: -1 } }).success).toBe(false);
  });
});

describe("draftRequestSchema", () => {
  const valid = {
    candidateName: "Jordan Rivera",
    company: "Kestrel Works, Inc.",
    roleTitle: "Senior Software Engineer",
    tone: "friendly",
    asks: [{ id: "cliff", title: "Clarify the cliff", ask: "Ask for the vesting schedule in writing." }],
    facts: { baseSalary: 185_000, optionCount: 18_000, strikePrice: 4.25, targetBonusPercent: 10 },
  };

  it("accepts a valid draft request", () => {
    expect(draftRequestSchema.safeParse(valid).success).toBe(true);
  });

  it("caps asks at 16 and requires at least one", () => {
    expect(draftRequestSchema.safeParse({ ...valid, asks: [] }).success).toBe(false);
    expect(
      draftRequestSchema.safeParse({
        ...valid,
        asks: Array.from({ length: 17 }, (_, i) => ({ id: `a-${i}`, title: "Ask", ask: "Ask for something." })),
      }).success,
    ).toBe(false);
    expect(
      draftRequestSchema.safeParse({
        ...valid,
        asks: Array.from({ length: 16 }, (_, i) => ({ id: `a-${i}`, title: "Ask", ask: "Ask for something." })),
      }).success,
    ).toBe(true);
  });

  it("rejects invalid tones, oversized fields, and ask bodies", () => {
    expect(draftRequestSchema.safeParse({ ...valid, tone: "aggressive" }).success).toBe(false);
    expect(draftRequestSchema.safeParse({ ...valid, candidateName: "x".repeat(500) }).success).toBe(false);
    expect(
      draftRequestSchema.safeParse({ ...valid, asks: [{ id: "a", title: "Ask", ask: "x".repeat(421) }] }).success,
    ).toBe(false);
    expect(draftRequestSchema.safeParse({ ...valid, facts: { baseSalary: -5 } }).success).toBe(false);
  });
});

describe("extract key list", () => {
  it("requests all 24 fact keys", () => {
    expect(FACT_KEYS).toHaveLength(24);
    expect(new Set(FACT_KEYS).size).toBe(24);
  });
});
