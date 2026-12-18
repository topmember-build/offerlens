export interface VestingTerms {
  optionCount: number;
  cliffMonths: number;
  vestingYears: number;
}

export interface EquityScenarioInputs extends VestingTerms {
  strikePrice: number;
  fullyDilutedShares: number;
  exitEquityValue: number;
  /** Percent of ownership assumed lost to future dilution, 0–100. */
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

/**
 * Vested option count at a whole number of months after the vesting
 * commencement date. Assumes the standard time-based schedule: cliff fraction
 * vests at the cliff, and the remainder vests evenly each month afterward.
 *
 * Example: 18,000 options, 4-year term, 1-year cliff:
 *   month 11 -> 0; month 12 -> 4,500; month 13 -> 4,875; month 48 -> 18,000.
 */
export function computeVestedOptions(
  optionCount: number,
  months: number,
  cliffMonths: number = DEFAULT_CLIFF_MONTHS,
  vestingYears: number = DEFAULT_VESTING_YEARS,
): number {
  if (!Number.isFinite(optionCount) || optionCount <= 0) return 0;
  if (!Number.isFinite(months) || months <= 0) return 0;
  const totalMonths = Math.max(1, Math.round((Number.isFinite(vestingYears) && vestingYears > 0 ? vestingYears : DEFAULT_VESTING_YEARS) * 12));
  const cliff = clamp(Math.round(Number.isFinite(cliffMonths) ? cliffMonths : DEFAULT_CLIFF_MONTHS), 0, totalMonths);
  const m = Math.floor(months + 1e-9);
  if (m < cliff) return 0;
  if (m >= totalMonths) return Math.floor(optionCount);
  if (cliff >= totalMonths) return 0;
  const cliffFraction = cliff / totalMonths;
  const fraction =
    cliff === 0
      ? m / totalMonths
      : cliffFraction + (1 - cliffFraction) * ((m - cliff) / (totalMonths - cliff));
  return Math.min(Math.floor(optionCount), Math.floor(optionCount * fraction + 1e-9));
}

export function computeUnvestedOptions(
  optionCount: number,
  months: number,
  cliffMonths: number = DEFAULT_CLIFF_MONTHS,
  vestingYears: number = DEFAULT_VESTING_YEARS,
): number {
  return Math.max(0, Math.floor(optionCount) - computeVestedOptions(optionCount, months, cliffMonths, vestingYears));
}

export function computeEquityScenario(inputs: EquityScenarioInputs): EquityScenario | null {
  const {
    optionCount,
    cliffMonths,
    vestingYears,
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
    monthsStayed < 0
  ) {
    return null;
  }
  const dilutionFraction = clamp(Number.isFinite(futureDilutionPct) ? futureDilutionPct : 0, 0, 100) / 100;
  const totalVestingMonths = Math.max(
    1,
    Math.round((Number.isFinite(vestingYears) && vestingYears > 0 ? vestingYears : DEFAULT_VESTING_YEARS) * 12),
  );
  const vestedOptions = computeVestedOptions(optionCount, monthsStayed, cliffMonths, vestingYears);
  const unvestedOptions = Math.max(0, Math.floor(optionCount) - vestedOptions);
  const ownershipTodayPct = (optionCount / fullyDilutedShares) * 100;
  const ownershipAtExitPct = ownershipTodayPct * (1 - dilutionFraction);
  const exitPricePerShare = (exitEquityValue / fullyDilutedShares) * (1 - dilutionFraction);
  const grossValue = vestedOptions * exitPricePerShare;
  const exerciseCost = vestedOptions * strikePrice;
  const underwater = exitPricePerShare <= strikePrice;
  const netPreTax = underwater ? 0 : Math.max(0, grossValue - exerciseCost);
  const netPerVestedOption = Math.max(0, exitPricePerShare - strikePrice);
  const forfeitedNetPotential = underwater ? 0 : Math.max(0, unvestedOptions * netPerVestedOption);
  const netAtFullVest = underwater ? 0 : Math.max(0, Math.floor(optionCount) * netPerVestedOption);
  const netAsBaseMultiple =
    baseSalary !== null && baseSalary !== undefined && Number.isFinite(baseSalary) && baseSalary > 0
      ? netPreTax / baseSalary
      : null;

  return {
    optionCount: Math.floor(optionCount),
    vestedOptions,
    unvestedOptions,
    vestedFraction: optionCount > 0 ? vestedOptions / optionCount : 0,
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
  const { optionCount, cliffMonths, vestingYears } = terms;
  const totalMonths = Math.max(1, Math.round(vestingYears * 12));
  const cliff = clamp(Math.round(cliffMonths), 0, totalMonths);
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
  return [...months]
    .filter((m) => m >= 0 && m <= totalMonths)
    .sort((a, b) => a - b)
    .map((month) => ({
      month,
      vestedOptions: computeVestedOptions(optionCount, month, cliff, vestingYears),
    }));
}
