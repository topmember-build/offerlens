import { describe, expect, it } from "vitest";
import {
  buildReceiptCall,
  costAtRate,
  lookupRate,
  normalizeServedModel,
  OPUS_55_BASELINE,
  summarizeReceipt,
} from "../pricing";

describe("lookupRate", () => {
  it("normalizes Fireworks model prefixes", () => {
    expect(normalizeServedModel("accounts/fireworks/models/deepseek-v4p1-flash-1214-ultrafast")).toBe("deepseek-v4p1-flash-1214-ultrafast");
    expect(normalizeServedModel("fireworks/glm-5p3-flash-preview")).toBe("glm-5p3-flash");
    expect(lookupRate("accounts/fireworks/models/deepseek-v4p1-flash-1214-ultrafast")).toMatchObject({ input: 0.375, output: 1.5 });
    expect(lookupRate("glm-5p3-flash")).toMatchObject({ input: 0.15, cachedInput: 0.03, output: 0.5 });
  });

  it("tolerates ultra-fast spelling variants", () => {
    expect(lookupRate("deepseek-v4p1-flash-1214-ultra-fast")).toMatchObject({ input: 0.375 });
  });

  it("returns null for an unknown model instead of guessing a price", () => {
    expect(lookupRate("some-future-model")).toBeNull();
  });
});

describe("costAtRate", () => {
  it("bills cached input at the cached rate and the rest at the input rate", () => {
    const rate = { label: "test", input: 4, cachedInput: 0.2, output: 20 };
    const cost = costAtRate({ inputTokens: 1_000_000, cachedInputTokens: 250_000, outputTokens: 100_000 }, rate);
    // 750k uncached * $4 + 250k cached * $0.20 + 100k output * $20 = 3 + 0.05 + 2
    expect(cost).toBeCloseTo(5.05, 10);
  });

  it("never lets cached tokens exceed input tokens into negative cost", () => {
    const cost = costAtRate({ inputTokens: 1_000, cachedInputTokens: 5_000, outputTokens: 0 }, { label: "t", input: 10, cachedInput: 1, output: 10 });
    expect(cost).toBeCloseTo((5_000 * 1) / 1_000_000, 12);
  });
});

describe("buildReceiptCall", () => {
  const usage = { inputTokens: 10_000, cachedInputTokens: 4_000, outputTokens: 5_000 };

  it("computes actual cost from the open-model table when the provider does not report one", () => {
    const call = buildReceiptCall({
      id: "c1",
      stage: "Extract terms",
      servedModel: "deepseek-v4p1-flash-1214-ultrafast",
      latencyMs: 2120.4,
      ...usage,
      reasoningTokens: 120,
    });
    expect(call.requestedModel).toBe("auto");
    expect(call.costSource).toBe("list-price");
    expect(call.actualCostUsd).toBeCloseTo(0.00978, 10);
    expect(call.baselineCostUsd).toBeCloseTo(0.1248, 10);
    expect(call.savedUsd).toBeCloseTo(0.1248 - 0.00978, 10);
    expect(call.totalTokens).toBe(15_000);
    expect(call.latencyMs).toBe(2120);
    expect(call.reasoningTokens).toBe(120);
  });

  it("prefers a provider-reported usage cost and recomputes savings", () => {
    const call = buildReceiptCall({
      id: "c2",
      stage: "Draft email",
      servedModel: "glm-5p3-flash",
      latencyMs: 800,
      ...usage,
      providerReportedCostUsd: 0.5,
    });
    expect(call.costSource).toBe("provider");
    expect(call.actualCostUsd).toBe(0.5);
    expect(call.savedUsd).toBeCloseTo(call.baselineCostUsd - 0.5, 10);
    expect(call.savedUsd).toBeLessThan(0);
  });

  it("marks an unknown model without a provider cost as unpriced", () => {
    const call = buildReceiptCall({
      id: "c3",
      stage: "Follow-up answer",
      servedModel: "mystery-model",
      latencyMs: 500,
      ...usage,
    });
    expect(call.actualCostUsd).toBeNull();
    expect(call.costSource).toBe("unknown");
    expect(call.savedUsd).toBeNull();
    expect(call.baselineCostUsd).toBeCloseTo(0.1248, 10);
  });
});

describe("summarizeReceipt", () => {
  it("sums tokens, cost, baseline, and savings across calls", () => {
    const first = buildReceiptCall({
      id: "a",
      stage: "Extract terms",
      servedModel: "deepseek-v4p1-flash-1214-ultrafast",
      latencyMs: 2000,
      inputTokens: 10_000,
      cachedInputTokens: 4_000,
      outputTokens: 5_000,
    });
    const second = buildReceiptCall({
      id: "b",
      stage: "Draft email",
      servedModel: "glm-5p3-flash",
      latencyMs: 900,
      inputTokens: 2_000,
      cachedInputTokens: 0,
      outputTokens: 1_000,
      providerReportedCostUsd: 0.0005,
    });
    const receipt = summarizeReceipt([first, second]);
    expect(receipt.calls).toHaveLength(2);
    expect(receipt.totals.callCount).toBe(2);
    expect(receipt.totals.inputTokens).toBe(12_000);
    expect(receipt.totals.cachedInputTokens).toBe(4_000);
    expect(receipt.totals.outputTokens).toBe(6_000);
    expect(receipt.totals.totalTokens).toBe(18_000);
    expect(receipt.totals.actualCostUsd).toBeCloseTo(0.00978 + 0.0005, 10);
    expect(receipt.totals.baselineCostUsd).toBeCloseTo(0.1248 + 0.028, 10);
    expect(receipt.totals.savedUsd).toBeCloseTo(0.1248 + 0.028 - 0.00978 - 0.0005, 10);
    expect(receipt.totals.savedUsd).toBeCloseTo(receipt.totals.baselineCostUsd - receipt.totals.actualCostUsd, 10);
    expect(receipt.totals.savingsPct).toBeCloseTo((receipt.totals.savedUsd / receipt.totals.baselineCostUsd) * 100, 10);
    expect(receipt.totals.unpricedCalls).toBe(0);
  });

  it("does not count unpriced calls as savings", () => {
    const priced = buildReceiptCall({
      id: "p",
      stage: "Extract terms",
      servedModel: "glm-5p3-flash",
      latencyMs: 1000,
      inputTokens: 10_000,
      cachedInputTokens: 0,
      outputTokens: 5_000,
      providerReportedCostUsd: 0.005,
    });
    const unpriced = buildReceiptCall({
      id: "u",
      stage: "Mystery",
      servedModel: "mystery-model",
      latencyMs: 1000,
      inputTokens: 1_000_000,
      cachedInputTokens: 0,
      outputTokens: 100_000,
    });
    const receipt = summarizeReceipt([priced, unpriced]);
    expect(receipt.totals.unpricedCalls).toBe(1);
    expect(receipt.totals.actualCostUsd).toBeCloseTo(0.005, 10);
    expect(receipt.totals.savedUsd).toBeCloseTo(priced.baselineCostUsd! - 0.005, 10);
    expect(receipt.totals.baselineCostUsd).toBeGreaterThan(6);
  });

  it("handles an empty receipt", () => {
    const receipt = summarizeReceipt([]);
    expect(receipt.totals).toMatchObject({ callCount: 0, totalTokens: 0, actualCostUsd: 0, baselineCostUsd: 0, savedUsd: 0, savingsPct: null });
  });

  it("uses the published Opus 5.5 baseline rates", () => {
    expect(OPUS_55_BASELINE).toMatchObject({ input: 4, cachedInput: 0.2, output: 20 });
  });
});
