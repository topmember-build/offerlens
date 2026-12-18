import { describe, expect, it } from "vitest";
import {
  buildVestingMilestones,
  cadenceStepMonths,
  computeEquityScenario,
  computeUnvestedOptions,
  computeVestedOptions,
} from "../equity";

describe("computeVestedOptions", () => {
  it("vests nothing before a 12-month cliff", () => {
    expect(computeVestedOptions(18_000, 0, 12, 4)).toBe(0);
    expect(computeVestedOptions(18_000, 11, 12, 4)).toBe(0);
    expect(computeVestedOptions(18_000, 11.99, 12, 4)).toBe(0);
  });

  it("vests 25% at the cliff and then monthly on the remaining 75%", () => {
    expect(computeVestedOptions(18_000, 12, 12, 4)).toBe(4_500);
    expect(computeVestedOptions(18_000, 13, 12, 4)).toBe(4_875);
    expect(computeVestedOptions(18_000, 24, 12, 4)).toBe(9_000);
    expect(computeVestedOptions(18_000, 36, 12, 4)).toBe(13_500);
    expect(computeVestedOptions(18_000, 47, 12, 4)).toBe(17_625);
    expect(computeVestedOptions(18_000, 48, 12, 4)).toBe(18_000);
    expect(computeVestedOptions(18_000, 200, 12, 4)).toBe(18_000);
  });

  it("handles grants with no cliff and fractional share counts", () => {
    expect(computeVestedOptions(4_800, 6, 0, 4)).toBe(600);
    expect(computeVestedOptions(4_800, 48, 0, 4)).toBe(4_800);
    expect(computeVestedOptions(10_001, 24, 12, 4)).toBe(5_000);
  });

  it("never returns more than the grant", () => {
    for (let month = 0; month <= 60; month += 1) {
      const vested = computeVestedOptions(18_000, month, 12, 4);
      expect(vested).toBeGreaterThanOrEqual(0);
      expect(vested).toBeLessThanOrEqual(18_000);
      expect(vested + computeUnvestedOptions(18_000, month, 12, 4)).toBe(18_000);
    }
  });
});

describe("vesting cadence", () => {
  it("maps unknown and other cadences to a monthly step", () => {
    expect(cadenceStepMonths(null)).toBe(1);
    expect(cadenceStepMonths(undefined)).toBe(1);
    expect(cadenceStepMonths("monthly")).toBe(1);
    expect(cadenceStepMonths("other")).toBe(1);
    expect(cadenceStepMonths("quarterly")).toBe(3);
    expect(cadenceStepMonths("annual")).toBe(12);
  });

  it("vests only on quarterly dates after the cliff", () => {
    expect(computeVestedOptions(18_000, 11, 12, 4, "quarterly")).toBe(0);
    expect(computeVestedOptions(18_000, 12, 12, 4, "quarterly")).toBe(4_500);
    expect(computeVestedOptions(18_000, 13, 12, 4, "quarterly")).toBe(4_500);
    expect(computeVestedOptions(18_000, 14, 12, 4, "quarterly")).toBe(4_500);
    expect(computeVestedOptions(18_000, 15, 12, 4, "quarterly")).toBe(5_625);
    expect(computeVestedOptions(18_000, 24, 12, 4, "quarterly")).toBe(9_000);
    expect(computeVestedOptions(18_000, 47, 12, 4, "quarterly")).toBe(16_875);
    expect(computeVestedOptions(18_000, 48, 12, 4, "quarterly")).toBe(18_000);
  });

  it("vests only on annual dates after the cliff", () => {
    expect(computeVestedOptions(18_000, 12, 12, 4, "annual")).toBe(4_500);
    expect(computeVestedOptions(18_000, 23, 12, 4, "annual")).toBe(4_500);
    expect(computeVestedOptions(18_000, 24, 12, 4, "annual")).toBe(9_000);
    expect(computeVestedOptions(18_000, 36, 12, 4, "annual")).toBe(13_500);
    expect(computeVestedOptions(18_000, 48, 12, 4, "annual")).toBe(18_000);
  });

  it("handles quarterly vesting with no cliff", () => {
    expect(computeVestedOptions(16_000, 2, 0, 4, "quarterly")).toBe(0);
    expect(computeVestedOptions(16_000, 3, 0, 4, "quarterly")).toBe(1_000);
    expect(computeVestedOptions(16_000, 5, 0, 4, "quarterly")).toBe(1_000);
    expect(computeVestedOptions(16_000, 6, 0, 4, "quarterly")).toBe(2_000);
    expect(computeVestedOptions(16_000, 48, 0, 4, "quarterly")).toBe(16_000);
  });

  it("carries cadence into equity scenarios", () => {
    const base = {
      optionCount: 18_000,
      cliffMonths: 12,
      vestingYears: 4,
      strikePrice: 4.25,
      fullyDilutedShares: 24_000_000,
      exitEquityValue: 500_000_000,
      futureDilutionPct: 20,
      monthsStayed: 14,
      baseSalary: 185_000,
    };
    expect(computeEquityScenario({ ...base, vestingFrequency: "quarterly" })?.vestedOptions).toBe(4_500);
    expect(computeEquityScenario({ ...base, vestingFrequency: "monthly" })?.vestedOptions).toBe(5_250);
    expect(computeEquityScenario({ ...base, vestingFrequency: null })?.vestedOptions).toBe(5_250);
  });

  it("adds the first post-cliff cadence date to milestones", () => {
    const milestones = buildVestingMilestones({
      optionCount: 18_000,
      cliffMonths: 12,
      vestingYears: 4,
      vestingFrequency: "quarterly",
    });
    expect(milestones).toContainEqual({ month: 15, vestedOptions: 5_625 });
    expect(milestones.find((m) => m.month === 13)?.vestedOptions).toBe(4_500);
  });
});

describe("computeEquityScenario", () => {
  const base = {
    optionCount: 18_000,
    cliffMonths: 12,
    vestingYears: 4,
    strikePrice: 4.25,
    fullyDilutedShares: 24_000_000,
    exitEquityValue: 500_000_000,
    futureDilutionPct: 20,
    monthsStayed: 24,
    baseSalary: 185_000,
  };

  it("computes vested options, ownership, exit price, and net value deterministically", () => {
    const scenario = computeEquityScenario(base);
    expect(scenario).not.toBeNull();
    if (!scenario) return;
    expect(scenario.vestedOptions).toBe(9_000);
    expect(scenario.unvestedOptions).toBe(9_000);
    expect(scenario.vestedFraction).toBeCloseTo(0.5, 12);
    expect(scenario.ownershipTodayPct).toBeCloseTo(0.075, 12);
    expect(scenario.ownershipAtExitPct).toBeCloseTo(0.06, 12);
    expect(scenario.exitPricePerShare).toBeCloseTo((500_000_000 / 24_000_000) * 0.8, 10);
    expect(scenario.grossValue).toBeCloseTo(9_000 * (500_000_000 / 24_000_000) * 0.8, 8);
    expect(scenario.exerciseCost).toBeCloseTo(9_000 * 4.25, 8);
    expect(scenario.netPreTax).toBeCloseTo(9_000 * ((500_000_000 / 24_000_000) * 0.8 - 4.25), 8);
    expect(scenario.netPerVestedOption).toBeCloseTo((500_000_000 / 24_000_000) * 0.8 - 4.25, 10);
    expect(scenario.forfeitedNetPotential).toBeCloseTo(scenario.unvestedOptions * scenario.netPerVestedOption, 8);
    expect(scenario.netAtFullVest).toBeCloseTo(scenario.optionCount * scenario.netPerVestedOption, 8);
    expect(scenario.netAsBaseMultiple).toBeCloseTo(scenario.netPreTax / 185_000, 10);
    expect(scenario.underwater).toBe(false);
  });

  it("returns zero value when the diluted share price is below strike", () => {
    const scenario = computeEquityScenario({ ...base, exitEquityValue: 50_000_000, futureDilutionPct: 0 });
    expect(scenario).not.toBeNull();
    if (!scenario) return;
    expect(scenario.exitPricePerShare).toBeCloseTo(50_000_000 / 24_000_000, 10);
    expect(scenario.underwater).toBe(true);
    expect(scenario.netPreTax).toBe(0);
    expect(scenario.netAtFullVest).toBe(0);
    expect(scenario.forfeitedNetPotential).toBe(0);
    expect(scenario.grossValue).toBeGreaterThan(0);
  });

  it("returns no vesting before the cliff and full vest after four years", () => {
    const before = computeEquityScenario({ ...base, monthsStayed: 11 });
    const after = computeEquityScenario({ ...base, monthsStayed: 48 });
    expect(before?.vestedOptions).toBe(0);
    expect(before?.netPreTax).toBe(0);
    expect(after?.vestedOptions).toBe(18_000);
    expect(after?.unvestedOptions).toBe(0);
    expect(after?.forfeitedNetPotential).toBe(0);
  });

  it("rejects unusable inputs instead of returning NaN", () => {
    expect(computeEquityScenario({ ...base, optionCount: 0 })).toBeNull();
    expect(computeEquityScenario({ ...base, strikePrice: Number.NaN })).toBeNull();
    expect(computeEquityScenario({ ...base, fullyDilutedShares: 0 })).toBeNull();
    expect(computeEquityScenario({ ...base, exitEquityValue: -1 })).toBeNull();
    expect(computeEquityScenario({ ...base, monthsStayed: -1 })).toBeNull();
  });
});

describe("buildVestingMilestones", () => {
  it("includes the month before the cliff and the cliff itself", () => {
    const milestones = buildVestingMilestones({ optionCount: 18_000, cliffMonths: 12, vestingYears: 4 });
    expect(milestones).toEqual([
      { month: 0, vestedOptions: 0 },
      { month: 11, vestedOptions: 0 },
      { month: 12, vestedOptions: 4_500 },
      { month: 13, vestedOptions: 4_875 },
      { month: 24, vestedOptions: 9_000 },
      { month: 36, vestedOptions: 13_500 },
      { month: 48, vestedOptions: 18_000 },
    ]);
  });
});
