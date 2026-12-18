import { describe, expect, it } from "vitest";
import {
  fmtCostUSD,
  fmtDateISO,
  fmtLatency,
  fmtModelName,
  fmtMonths,
  fmtNumber,
  fmtOwnershipPct,
  fmtTokens,
  fmtUSD,
  normalizeProseDashes,
} from "../format";
import { emptyFacts } from "../extract";
import { formatTermValue, TERM_DEFS, verifiedTermCount } from "../terms";
import type { FactKey, OfferFacts, VerifiedField } from "../types";

describe("money formatting", () => {
  it("formats whole-dollar and cent amounts", () => {
    expect(fmtUSD(185_000)).toBe("$185,000");
    expect(fmtUSD(4.25, { cents: true })).toBe("$4.25");
    expect(fmtUSD(111_750)).toBe("$111,750");
    expect(fmtUSD(-1_234.5, { cents: true })).toBe("-$1,234.50");
    expect(fmtUSD(Number.NaN)).toBe("n/a");
  });

  it("formats compact exit values", () => {
    expect(fmtUSD(100_000_000, { compact: true })).toBe("$100M");
    expect(fmtUSD(500_000_000, { compact: true })).toBe("$500M");
    expect(fmtUSD(2_000_000_000, { compact: true })).toBe("$2B");
    expect(fmtUSD(1_500_000, { compact: true })).toBe("$1.5M");
    expect(fmtUSD(250_000, { compact: true })).toBe("$250K");
  });

  it("formats sub-cent model costs without rounding them to zero", () => {
    expect(fmtCostUSD(0.000057375)).toBe("<$0.0001");
    expect(fmtCostUSD(0.00023775)).toBe("$0.0002");
    expect(fmtCostUSD(0.00978)).toBe("$0.0098");
    expect(fmtCostUSD(0)).toBe("$0.0000");
    expect(fmtCostUSD(-0.3752)).toBe("-$0.3752");
    expect(fmtCostUSD(null)).toBe("n/a");
  });
});

describe("unit formatting", () => {
  it("formats token counts", () => {
    expect(fmtTokens(51_640)).toBe("51.6K");
    expect(fmtTokens(950)).toBe("950");
    expect(fmtTokens(2_500_000)).toBe("2.50M");
  });

  it("formats months and dates", () => {
    expect(fmtMonths(1)).toBe("1 month");
    expect(fmtMonths(12)).toBe("1 year");
    expect(fmtMonths(18)).toBe("1 yr 6 mo");
    expect(fmtMonths(24)).toBe("2 years");
    expect(fmtMonths(90)).toBe("7 yr 6 mo");
    expect(fmtMonths(null)).toBe("n/a");
    expect(fmtDateISO("2027-01-05")).toBe("Jan 5, 2027");
    expect(fmtDateISO("not-a-date")).toBe("not-a-date");
  });

  it("formats latency and model names", () => {
    expect(fmtLatency(420)).toBe("420 ms");
    expect(fmtLatency(2120)).toBe("2.12 s");
    expect(fmtModelName("accounts/fireworks/models/deepseek-v4p1-flash-1214-ultrafast")).toBe("deepseek-v4p1-flash-1214-ultrafast");
  });

  it("formats small ownership percentages", () => {
    expect(fmtOwnershipPct(0.075)).toBe("0.075%");
    expect(fmtOwnershipPct(2.5)).toBe("2.5%");
    expect(fmtNumber(18_000, 0)).toBe("18,000");
  });

  it("replaces em dashes and other dash-like characters in model prose with commas or ASCII hyphens", () => {
    expect(normalizeProseDashes("A long window \u2014 90 days \u2014 is risky.")).toBe("A long window, 90 days, is risky.");
    expect(normalizeProseDashes("well\u2014known rule")).toBe("well-known rule");
    expect(normalizeProseDashes("one \u2014two")).toBe("one, two");
    expect(normalizeProseDashes("three\u2014 four")).toBe("three, four");
    expect(normalizeProseDashes("keep en \u2013 ranges as hyphens")).toBe("keep en - ranges as hyphens");
    expect(normalizeProseDashes("2\u20134 seconds")).toBe("2-4 seconds");
    expect(normalizeProseDashes("use \u2015 spaced bar")).toBe("use, spaced bar");
    expect(normalizeProseDashes("bar\u2015joined")).toBe("bar-joined");
    expect(normalizeProseDashes("minus \u2212 sign")).toBe("minus - sign");
    expect(normalizeProseDashes("no dashes here")).toBe("no dashes here");
  });

  it("keeps every dash-like character out of formatted display strings", () => {
    const samples = [
      fmtUSD(-1_234.5, { cents: true }),
      fmtCostUSD(-0.00001),
      fmtCostUSD(-0.3752),
      normalizeProseDashes("a \u2014 b \u2013 c \u2212 d \u2015 e"),
    ].join(" ");
    expect(/[\u2013\u2014\u2015\u2212]/.test(samples)).toBe(false);
  });
});

describe("term sheet formatting", () => {
  it("defines all 24 fields across three groups", () => {
    expect(TERM_DEFS).toHaveLength(24);
    expect(new Set(TERM_DEFS.map((def) => def.key)).size).toBe(24);
    expect(new Set(TERM_DEFS.map((def) => def.group))).toEqual(new Set(["cash", "equity", "parties"]));
  });

  it("formats verified values for display", () => {
    expect(formatTermValue("baseSalary", 185_000)).toBe("$185,000");
    expect(formatTermValue("targetBonusPercent", 10)).toBe("10% of base salary");
    expect(formatTermValue("bonusGuaranteed", false)).toBe("Discretionary, not guaranteed");
    expect(formatTermValue("bonusGuaranteed", true)).toBe("Guaranteed");
    expect(formatTermValue("signOnRepaymentMonths", 12)).toBe("Full repayment if you leave within 12 months");
    expect(formatTermValue("equityType", "options")).toBe("Stock options");
    expect(formatTermValue("optionCount", 18_000)).toBe("18,000 options");
    expect(formatTermValue("strikePrice", 4.25)).toBe("$4.25 per share");
    expect(formatTermValue("grantDate", "2027-01-05")).toBe("Jan 5, 2027");
    expect(formatTermValue("vestingYears", 4)).toBe("4 years");
    expect(formatTermValue("cliffMonths", 12)).toBe("1 year");
    expect(formatTermValue("postTerminationExerciseDays", 90)).toBe("90 days after termination");
    expect(formatTermValue("earlyExerciseAllowed", false)).toBe("Not allowed before vesting");
    expect(formatTermValue("acceleration", "discretionary")).toBe("Discretionary only, not automatic");
    expect(formatTermValue("acceleration", "double_trigger")).toBe("Double trigger (change of control + qualifying termination)");
    expect(formatTermValue("optionExpirationYears", 10)).toBe("10 years after grant");
    expect(formatTermValue("fullyDilutedShares", 24_000_000)).toBe("24,000,000 shares");
  });

  it("counts verified, not stated, and unverified fields", () => {
    const facts = emptyFacts();
    const fields = facts as unknown as Record<FactKey, VerifiedField<unknown>>;
    expect(verifiedTermCount(facts)).toEqual({ verified: 0, notStated: 24, unverified: 0 });
    fields.baseSalary = { value: 185_000, status: "verified", quote: "q", source: { documentId: "d", documentName: "d.pdf", page: 1 } };
    fields.strikePrice = { value: null, status: "unverified", quote: "bad", source: null };
    expect(verifiedTermCount(facts as OfferFacts)).toEqual({ verified: 1, notStated: 22, unverified: 1 });
  });
});
