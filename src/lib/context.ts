import { computeVestedOptions, DEFAULT_CLIFF_MONTHS, DEFAULT_VESTING_YEARS } from "./equity";
import { fmtDateISO, fmtMonths, fmtNumber, fmtUSD, fmtYearsMonths, trimFixed } from "./format";
import type { DealContext, EquityType, OfferFacts, VestingFrequency } from "./types";

export function equityUnitLabel(type: EquityType | null | undefined, count?: number | null): string {
  const plural = count === undefined || count === null || count !== 1;
  switch (type) {
    case "options":
      return plural ? "options" : "option";
    case "rsu":
      return "RSUs";
    case "restricted_stock":
      return "restricted shares";
    case "other":
      return "equity units";
    default:
      return plural ? "units" : "unit";
  }
}

export function equityTypeLabel(type: EquityType | null | undefined): string | null {
  switch (type) {
    case "options":
      return "Stock options";
    case "rsu":
      return "Restricted stock units (RSUs)";
    case "restricted_stock":
      return "Restricted stock";
    case "other":
      return "Other equity";
    default:
      return null;
  }
}

export function strikeAppliesTo(type: EquityType | null | undefined): boolean {
  return type === "options" || type === null;
}

function frequencyLabel(frequency: VestingFrequency | null | undefined): string | null {
  switch (frequency) {
    case "monthly":
      return "monthly";
    case "quarterly":
      return "quarterly";
    case "annual":
      return "annual";
    case "other":
      return "other cadence";
    default:
      return null;
  }
}

export function buildDealContext(facts: OfferFacts): DealContext {
  return {
    company: facts.company.value,
    candidateName: facts.candidateName.value,
    title: facts.title.value,
    startDate: facts.startDate.value,
    offerDate: facts.offerDate.value,
    grantDate: facts.grantDate.value,
    vestingCommencementDate: facts.vestingCommencementDate.value,
    equityType: facts.equityType.value,
    optionCount: facts.optionCount.value,
    strikePrice: facts.strikePrice.value,
    cliffMonths: facts.cliffMonths.value,
    vestingYears: facts.vestingYears.value,
    vestingFrequency: facts.vestingFrequency.value,
    postTerminationExerciseDays: facts.postTerminationExerciseDays.value,
    earlyExerciseAllowed: facts.earlyExerciseAllowed.value,
    acceleration: facts.acceleration.value,
    optionExpirationYears: facts.optionExpirationYears.value,
    baseSalary: facts.baseSalary.value,
    targetBonusPercent: facts.targetBonusPercent.value,
    bonusGuaranteed: facts.bonusGuaranteed.value,
    signOnBonus: facts.signOnBonus.value,
    signOnRepaymentMonths: facts.signOnRepaymentMonths.value,
    fullyDilutedShares: facts.fullyDilutedShares.value,
  };
}

export function describeDealContext(ctx: DealContext): string {
  const lines: string[] = [];
  const add = (label: string, value: string | null) => {
    if (value !== null && value !== "") lines.push(`- ${label}: ${value}`);
  };
  const units = equityUnitLabel(ctx.equityType, ctx.optionCount);
  add("Company", ctx.company);
  add("Candidate", ctx.candidateName);
  add("Role", ctx.title);
  add("Start date", ctx.startDate ? fmtDateISO(ctx.startDate) : null);
  add("Offer date", ctx.offerDate ? fmtDateISO(ctx.offerDate) : null);
  add("Annual base salary", ctx.baseSalary !== null ? fmtUSD(ctx.baseSalary) : null);
  add(
    "Target bonus",
    ctx.targetBonusPercent !== null
      ? `${trimFixed(ctx.targetBonusPercent, 2)}% of base (${ctx.bonusGuaranteed === true ? "guaranteed" : ctx.bonusGuaranteed === false ? "discretionary, not guaranteed" : "guarantee status not stated"})`
      : null,
  );
  add("Sign-on bonus", ctx.signOnBonus !== null ? fmtUSD(ctx.signOnBonus) : null);
  add(
    "Sign-on repayment period",
    ctx.signOnRepaymentMonths !== null ? `${fmtMonths(ctx.signOnRepaymentMonths)} if the candidate resigns` : null,
  );
  add("Equity type", equityTypeLabel(ctx.equityType));
  add("Equity grant", ctx.optionCount !== null ? `${fmtNumber(ctx.optionCount, 0)} ${units}` : null);
  add(
    "Exercise (strike) price",
    ctx.strikePrice !== null && strikeAppliesTo(ctx.equityType)
      ? `${fmtUSD(ctx.strikePrice, { cents: true })} per share`
      : null,
  );
  add("Grant date", ctx.grantDate ? fmtDateISO(ctx.grantDate) : null);
  add("Vesting commencement date", ctx.vestingCommencementDate ? fmtDateISO(ctx.vestingCommencementDate) : null);
  const frequency = frequencyLabel(ctx.vestingFrequency);
  add(
    "Vesting schedule",
    ctx.vestingYears !== null
      ? `${ctx.vestingYears}-year total, ${ctx.cliffMonths !== null ? `${fmtMonths(ctx.cliffMonths)} cliff` : "cliff not stated"}, ${frequency ?? "frequency not stated"} thereafter`
      : ctx.cliffMonths !== null
        ? `${fmtMonths(ctx.cliffMonths)} cliff (total term not stated)`
        : null,
  );
  add(
    "Post-termination exercise window",
    ctx.postTerminationExerciseDays !== null && strikeAppliesTo(ctx.equityType)
      ? `${fmtNumber(ctx.postTerminationExerciseDays, 0)} days after termination (general resignation window)`
      : null,
  );
  add(
    "Early exercise",
    strikeAppliesTo(ctx.equityType)
      ? ctx.earlyExerciseAllowed === true
        ? "Allowed"
        : ctx.earlyExerciseAllowed === false
          ? "Not allowed; options may not be exercised before vesting"
          : null
      : null,
  );
  add(
    "Change-of-control acceleration",
    ctx.acceleration === "discretionary"
      ? "Discretionary only; Administrator may accelerate, not automatic"
      : ctx.acceleration === "none"
        ? "None promised in the packet"
        : ctx.acceleration === "single_trigger"
          ? "Single trigger"
          : ctx.acceleration === "double_trigger"
            ? "Double trigger"
            : ctx.acceleration === "other"
              ? "Other; see documents"
              : null,
  );
  add(
    "Equity expiration",
    ctx.optionExpirationYears !== null ? `${trimFixed(ctx.optionExpirationYears, 2)} years after grant` : null,
  );
  add(
    "Fully diluted shares",
    ctx.fullyDilutedShares !== null
      ? `${fmtNumber(ctx.fullyDilutedShares, 0)} (stated in documents)`
      : "Not stated in the offer packet; the user may enter an assumption in the Equity math panel",
  );
  return lines.join("\n");
}

/**
 * Deterministic vesting + exercise-cost table. Generated by code so the Q&A
 * model never has to multiply units by strike price or work out a cliff. It
 * refuses to assume a vesting term or cliff that was not verified.
 */
export function buildVestingScheduleText(ctx: DealContext): string {
  if (ctx.optionCount === null || ctx.optionCount <= 0) {
    return "No equity grant was verified from the documents, so there is no vesting schedule to compute.";
  }
  const units = equityUnitLabel(ctx.equityType, ctx.optionCount);
  const isOptionLike = strikeAppliesTo(ctx.equityType);
  const years = ctx.vestingYears;
  const cliff = ctx.cliffMonths;

  if (years === null || !Number.isFinite(years) || years <= 0 || cliff === null || !Number.isFinite(cliff)) {
    const missing: string[] = [];
    if (years === null || !Number.isFinite(years) || years <= 0) missing.push("the total vesting term");
    if (cliff === null || !Number.isFinite(cliff)) missing.push("the cliff length");
    return [
      `Grant: ${fmtNumber(ctx.optionCount, 0)} ${units}.`,
      `Vesting term: ${years !== null && years > 0 ? `${trimFixed(years, 2)} years` : "not verified"}; cliff: ${cliff !== null ? fmtMonths(cliff) : "not verified"}; cadence: ${frequencyLabel(ctx.vestingFrequency) ?? "not verified"}.`,
      `A month-by-month table was not computed because ${missing.join(" and ")} could not be verified from the documents. Do not assume a standard 4-year or 1-year schedule.`,
    ].join("\n");
  }

  const totalMonths = Math.max(1, Math.round(years * 12));
  const cliffMonths = Math.min(totalMonths, Math.max(0, Math.round(cliff)));
  const effectiveFrequency: VestingFrequency = ctx.vestingFrequency ?? "monthly";
  const costApplies = isOptionLike && ctx.strikePrice !== null;
  const parts: string[] = [];
  for (let m = 0; m <= totalMonths; m += 1) {
    const vested = computeVestedOptions(ctx.optionCount, m, cliffMonths, years, effectiveFrequency);
    if (m === 0) {
      parts.push(`month 0: 0 vested`);
      continue;
    }
    const cost = costApplies ? `, exercise cost ${fmtUSD(vested * (ctx.strikePrice ?? 0), { cents: true })}` : "";
    parts.push(`month ${m}: ${fmtNumber(vested, 0)} vested${cost}`);
  }
  const cliffVested = computeVestedOptions(ctx.optionCount, cliffMonths, cliffMonths, years, effectiveFrequency);
  const beforeCliff = computeVestedOptions(ctx.optionCount, Math.max(0, cliffMonths - 1), cliffMonths, years, effectiveFrequency);
  const cadenceNote = ctx.vestingFrequency === null
    ? " Vesting cadence was not verified, so the monthly table assumes monthly vesting."
    : ctx.vestingFrequency === "other"
      ? " The stated cadence is other, so the table prorates evenly by month."
      : ctx.vestingFrequency === "monthly"
        ? ""
        : ` Vesting changes only on ${frequencyLabel(ctx.vestingFrequency)} vesting dates; months between dates show the last completed period.`;
  return [
    `Grant: ${fmtNumber(ctx.optionCount, 0)} ${units}, ${trimFixed(years, 2)}-year schedule (${totalMonths} months), ${fmtMonths(cliffMonths)} cliff, ${frequencyLabel(ctx.vestingFrequency) ?? "cadence not verified (table assumes monthly)"}.`,
    `Cliff effect: month ${Math.max(0, cliffMonths - 1)} (one month before cliff) = ${fmtNumber(beforeCliff, 0)} vested; month ${cliffMonths} = ${fmtNumber(cliffVested, 0)} vested.`,
    `Vesting month 0 is the vesting commencement date${ctx.vestingCommencementDate ? ` (${fmtDateISO(ctx.vestingCommencementDate)})` : ""}.${cadenceNote}`,
    `Month-by-month table (computed in code, whole units): ${parts.join("; ")}.`,
  ].join("\n");
}

export function describeVestingShort(ctx: DealContext): string {
  if (ctx.optionCount === null) return "Equity grant not verified";
  const units = equityUnitLabel(ctx.equityType, ctx.optionCount);
  const bits: string[] = [`${fmtNumber(ctx.optionCount, 0)} ${units}`];
  if (ctx.vestingYears !== null) bits.push(`${trimFixed(ctx.vestingYears, 2)}-year vest`);
  if (ctx.cliffMonths !== null) bits.push(`${fmtMonths(ctx.cliffMonths)} cliff`);
  if (ctx.vestingFrequency !== null) bits.push(`${frequencyLabel(ctx.vestingFrequency)} vesting`);
  return bits.join(" · ");
}

export function fmtContextDates(ctx: DealContext): string {
  const bits: string[] = [];
  if (ctx.startDate) bits.push(`Start ${fmtDateISO(ctx.startDate)}`);
  if (ctx.vestingCommencementDate) bits.push(`Vesting start ${fmtDateISO(ctx.vestingCommencementDate)}`);
  return bits.join(" · ");
}

export function describeMonths(months: number): string {
  return fmtYearsMonths(months);
}

export { DEFAULT_CLIFF_MONTHS, DEFAULT_VESTING_YEARS };
