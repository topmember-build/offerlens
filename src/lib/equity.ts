import type { VestingFrequency } from "./types";

export interface VestingTerms {
  optionCount: number;
  cliffMonths: number;
  vestingYears: number;
  /** Cadence after the cliff. Defaults to monthly when omitted or "other". */
  vestingFrequency?: VestingFrequency | null;
}

export interface EquityScenarioInputs extends VestingTerms {
  strikePrice: number;
  fullyDilutedShares: number;
  exitEquityValue: number;
  /** Percent of ownership assumed lost to future dilution, 0-100. */
  futureDilutionPct: number;
  monthsStayed: number;
  baseSalary?: number | null;
}

export interface EquityScenario {
  optionCount: number;
  vestedOptions: number;
  unvestedOptions: number;
  vestedFraction: number;
  ownershipTodayPct: number;
  ownershipAtExitPct: number;
  exitPricePerShare: number;
  grossValue: number;
  exerciseCost: number;
  netPreTax: number;
  netPerVestedOption: number;
  underwater: boolean;
  forfeitedNetPotential: number;
  netAtFullVest: number;
  netAsBaseMultiple: number | null;
  monthsStayed: number;
  totalVestingMonths: number;
}

export const DEFAULT_VESTING_YEARS = 4;
export const DEFAULT_CLIFF_MONTHS = 12;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Months between vesting dates after the cliff. Unknown or "other" prorates monthly. */
export function cadenceStepMonths(frequency: VestingFrequency | null | undefined): number {
  switch (frequency) {
    case "quarterly":
      return 3;
    case "annual":
      return 12;
    case "monthly":
    case "other":
    default:
      return 1;
  }
}

/**
 * Vested unit count at a whole number of months after the vesting
 * commencement date. At the cliff the cliff fraction vests; afterward the
 * remainder vests evenly on each cadence date (monthly by default, or
 * quarterly/annual). Months between cadence dates show the last completed
 * vesting date.
 *
 * Example: 18,000 options, 4-year term, 12-month cliff, monthly:
 *   month 11 -> 0; month 12 -> 4,500; month 13 -> 4,875; month 48 -> 18,000.
 * With quarterly vesting after the cliff, nothing vests at months 13 or 14
 * and the next change is at month 15.
 */
export function computeVestedOptions(
  optionCount: number,
  months: number,
  cliffMonths: number = DEFAULT_CLIFF_MONTHS,
  vestingYears: number = DEFAULT_VESTING_YEARS,
  vestingFrequency?: VestingFrequency | null,
): number {
  if (!Number.isFinite(optionCount) || optionCount <= 0) return 0;
  if (!Number.isFinite(months) || months <= 0) return 0;
  const years = Number.isFinite(vestingYears) && vestingYears > 0 ? vestingYears : DEFAULT_VESTING_YEARS;
  const totalMonths = Math.max(1, Math.round(years * 12));
  const cliff = clamp(Math.round(Number.isFinite(cliffMonths) ? cliffMonths : DEFAULT_CLIFF_MONTHS), 0, totalMonths);
  const m = Math.floor(months + 1e-9);
  if (m >= totalMonths) return Math.floor(optionCount);
  const step = cadenceStepMonths(vestingFrequency);
  if (cliff > 0) {
    if (m < cliff) return 0;
    if (cliff >= totalMonths) return 0;
    if (step === 1) {
      const cliffFraction = cliff / totalMonths;
      const fraction = cliffFraction + (1 - cliffFraction) * ((m - cliff) / (totalMonths - cliff));
      return Math.min(Math.floor(optionCount), Math.floor(optionCount * fraction + 1e-9));
    }
    const remaining = totalMonths - cliff;
    const totalPeriods = Math.max(1, Math.ceil(remaining / step));
    const completed = Math.min(totalPeriods, Math.floor((m - cliff) / step));
    const cliffFraction = cliff / totalMonths;
    const fraction = cliffFraction + (1 - cliffFraction) * (completed / totalPeriods);
    return Math.min(Math.floor(optionCount), Math.floor(optionCount * fraction + 1e-9));
  }
  const totalPeriods = Math.max(1, Math.ceil(totalMonths / step));
  const completed = Math.min(totalPeriods, Math.floor(m / step));
  return Math.min(Math.floor(optionCount), Math.floor(optionCount * (completed / totalPeriods) + 1e-9));
}

export function computeUnvestedOptions(
  optionCount: number,
  months: number,
  cliffMonths: number = DEFAULT_CLIFF_MONTHS,
  vestingYears: number = DEFAULT_VESTING_YEARS,
  vestingFrequency?: VestingFrequency | null,
): number {
  return Math.max(
    0,
    Math.floor(optionCount) - computeVestedOptions(optionCount, months, cliffMonths, vestingYears, vestingFrequency),
  );
}

export function computeEquityScenario(inputs: EquityScenarioInputs): EquityScenario | null {
  const {
    optionCount,
    cliffMonths,
    vestingYears,
    vestingFrequency,
    strikePrice,
    fullyDilutedShares,
    exitEquityValue,
    futureDilutionPct,
    monthsStayed,
    baseSalary,
  } = inputs;
  if (
    !Number.isFinite(optionCount) ||
    optionCount <= 0 ||
    !Number.isFinite(strikePrice) ||
    strikePrice < 0 ||
    !Number.isFinite(fullyDilutedShares) ||
    fullyDilutedShares <= 0 ||
    !Number.isFinite(exitEquityValue) ||
    exitEquityValue < 0 ||
    !Number.isFinite(monthsStayed) ||
    monthsStayed < 0 ||
    !Number.isFinite(vestingYears) ||
    vestingYears <= 0 ||
    !Number.isFinite(cliffMonths) ||
    cliffMonths < 0
  ) {
    return null;
  }
  const wholeGrant = Math.floor(optionCount);
  // A grant larger than the whole company is not a meaningful scenario.
  if (wholeGrant > fullyDilutedShares) return null;
  const dilutionFraction = clamp(Number.isFinite(futureDilutionPct) ? futureDilutionPct : 0, 0, 100) / 100;
  const totalVestingMonths = Math.max(1, Math.round(vestingYears * 12));
  const vestedOptions = computeVestedOptions(wholeGrant, monthsStayed, cliffMonths, vestingYears, vestingFrequency);
  const unvestedOptions = Math.max(0, wholeGrant - vestedOptions);
  const ownershipTodayPct = (wholeGrant / fullyDilutedShares) * 100;
  const ownershipAtExitPct = ownershipTodayPct * (1 - dilutionFraction);
  const exitPricePerShare = (exitEquityValue / fullyDilutedShares) * (1 - dilutionFraction);
  const grossValue = vestedOptions * exitPricePerShare;
  const exerciseCost = vestedOptions * strikePrice;
  const underwater = exitPricePerShare <= strikePrice;
  const netPreTax = underwater ? 0 : Math.max(0, grossValue - exerciseCost);
  const netPerVestedOption = Math.max(0, exitPricePerShare - strikePrice);
  const forfeitedNetPotential = underwater ? 0 : Math.max(0, unvestedOptions * netPerVestedOption);
  const netAtFullVest = underwater ? 0 : Math.max(0, wholeGrant * netPerVestedOption);
  const netAsBaseMultiple =
    baseSalary !== null && baseSalary !== undefined && Number.isFinite(baseSalary) && baseSalary > 0
      ? netPreTax / baseSalary
      : null;

  return {
    optionCount: wholeGrant,
    vestedOptions,
    unvestedOptions,
    vestedFraction: wholeGrant > 0 ? vestedOptions / wholeGrant : 0,
    ownershipTodayPct,
    ownershipAtExitPct,
    exitPricePerShare,
    grossValue,
    exerciseCost,
    netPreTax,
    netPerVestedOption,
    underwater,
    forfeitedNetPotential,
    netAtFullVest,
    netAsBaseMultiple,
    monthsStayed: Math.floor(monthsStayed + 1e-9),
    totalVestingMonths,
  };
}

export interface VestingMilestone {
  month: number;
  vestedOptions: number;
}

/** Useful deterministic milestones for prompts and cliff callouts. */
export function buildVestingMilestones(terms: VestingTerms): VestingMilestone[] {
  const { optionCount, cliffMonths, vestingYears, vestingFrequency } = terms;
  if (!Number.isFinite(vestingYears) || vestingYears <= 0) return [];
  if (!Number.isFinite(optionCount) || optionCount <= 0) return [];
  const totalMonths = Math.max(1, Math.round(vestingYears * 12));
  const safeCliff = Number.isFinite(cliffMonths) ? cliffMonths : 0;
  const cliff = clamp(Math.round(safeCliff), 0, totalMonths);
  const months = new Set<number>();
  months.add(0);
  if (cliff > 0) {
    months.add(Math.max(0, cliff - 1));
    months.add(cliff);
    if (cliff + 1 <= totalMonths) months.add(cliff + 1);
  } else {
    months.add(1);
  }
  [2, 3].forEach((y) => {
    const m = y * 12;
    if (m > 0 && m <= totalMonths) months.add(m);
  });
  months.add(totalMonths);
  const step = cadenceStepMonths(vestingFrequency);
  if (step > 1) {
    const nextAfterCliff = cliff > 0 ? cliff + step : step;
    if (nextAfterCliff <= totalMonths) months.add(nextAfterCliff);
  }
  return [...months]
    .filter((m) => m >= 0 && m <= totalMonths)
    .sort((a, b) => a - b)
    .map((month) => ({
      month,
      vestedOptions: computeVestedOptions(optionCount, month, cliff, vestingYears, vestingFrequency),
    }));
}
