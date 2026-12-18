import { fmtDateISO, fmtMonthCount, fmtMonths, fmtNumber, fmtUSD, trimFixed } from "./format";
import type { FactKey, OfferFacts } from "./types";

export type TermGroup = "cash" | "equity" | "parties";

export const TERM_GROUPS: Array<{ id: TermGroup; title: string; blurb: string }> = [
  { id: "cash", title: "Cash & bonus", blurb: "What lands in your paycheck — and what is discretionary." },
  { id: "equity", title: "Equity & vesting", blurb: "The grant, its price, and the strings attached." },
  { id: "parties", title: "Offer & parties", blurb: "Who is offering what, to whom, and when." },
];

export const TERM_DEFS: Array<{ key: FactKey; label: string; group: TermGroup }> = [
  { key: "baseSalary", label: "Annual base salary", group: "cash" },
  { key: "targetBonusPercent", label: "Target bonus", group: "cash" },
  { key: "bonusGuaranteed", label: "Bonus guarantee", group: "cash" },
  { key: "signOnBonus", label: "Sign-on bonus", group: "cash" },
  { key: "signOnRepaymentMonths", label: "Sign-on repayment", group: "cash" },

  { key: "equityType", label: "Equity type", group: "equity" },
  { key: "optionCount", label: "Number of options", group: "equity" },
  { key: "strikePrice", label: "Exercise (strike) price", group: "equity" },
  { key: "planName", label: "Equity plan", group: "equity" },
  { key: "grantDate", label: "Grant date", group: "equity" },
  { key: "vestingCommencementDate", label: "Vesting commencement", group: "equity" },
  { key: "vestingYears", label: "Vesting term", group: "equity" },
  { key: "cliffMonths", label: "Cliff", group: "equity" },
  { key: "vestingFrequency", label: "Vesting cadence", group: "equity" },
  { key: "postTerminationExerciseDays", label: "Post-termination exercise window", group: "equity" },
  { key: "earlyExerciseAllowed", label: "Early exercise", group: "equity" },
  { key: "acceleration", label: "Change-of-control acceleration", group: "equity" },
  { key: "optionExpirationYears", label: "Option expiration", group: "equity" },
  { key: "fullyDilutedShares", label: "Fully diluted shares", group: "equity" },

  { key: "company", label: "Company", group: "parties" },
  { key: "candidateName", label: "Candidate", group: "parties" },
  { key: "title", label: "Role", group: "parties" },
  { key: "startDate", label: "Start date", group: "parties" },
  { key: "offerDate", label: "Offer date", group: "parties" },
];

export function formatTermValue(key: FactKey, value: unknown): string {
  if (value === null || value === undefined) return "";
  switch (key) {
    case "baseSalary":
    case "signOnBonus":
      return typeof value === "number" ? fmtUSD(value) : String(value);
    case "targetBonusPercent":
      return typeof value === "number" ? `${trimFixed(value, 2)}% of base salary` : String(value);
    case "bonusGuaranteed":
      return value === true ? "Guaranteed" : "Discretionary — not guaranteed";
    case "signOnRepaymentMonths":
      return typeof value === "number" ? `Full repayment if you leave within ${fmtMonthCount(value)}` : String(value);
    case "equityType": {
      const map: Record<string, string> = {
        options: "Stock options",
        rsu: "Restricted stock units (RSUs)",
        restricted_stock: "Restricted stock",
        other: "Other equity",
      };
      return map[String(value)] ?? String(value);
    }
    case "optionCount":
      return typeof value === "number" ? `${fmtNumber(value, 0)} options` : String(value);
    case "strikePrice":
      return typeof value === "number" ? `${fmtUSD(value, { cents: true })} per share` : String(value);
    case "grantDate":
    case "vestingCommencementDate":
    case "startDate":
    case "offerDate":
      return fmtDateISO(String(value));
    case "vestingYears":
      return typeof value === "number" ? `${trimFixed(value, 2)} years` : String(value);
    case "cliffMonths":
      return typeof value === "number" ? fmtMonths(value) : String(value);
    case "vestingFrequency": {
      const map: Record<string, string> = { monthly: "Monthly", quarterly: "Quarterly", annual: "Annual", other: "Other (see documents)" };
      return map[String(value)] ?? String(value);
    }
    case "postTerminationExerciseDays":
      return typeof value === "number" ? `${fmtNumber(value, 0)} days after termination` : String(value);
    case "earlyExerciseAllowed":
      return value === true ? "Allowed" : "Not allowed before vesting";
    case "acceleration": {
      const map: Record<string, string> = {
        none: "Not promised in the packet",
        discretionary: "Discretionary only — not automatic",
        single_trigger: "Single trigger (automatic on a change of control)",
        double_trigger: "Double trigger (change of control + qualifying termination)",
        other: "Other — see grant documents",
      };
      return map[String(value)] ?? String(value);
    }
    case "optionExpirationYears":
      return typeof value === "number" ? `${trimFixed(value, 2)} years after grant` : String(value);
    case "fullyDilutedShares":
      return typeof value === "number" ? `${fmtNumber(value, 0)} shares` : String(value);
    default:
      return String(value);
  }
}

export function factValue(facts: OfferFacts, key: FactKey): unknown {
  return facts[key].value;
}

export function verifiedTermCount(facts: OfferFacts): { verified: number; notStated: number; unverified: number } {
  let verified = 0;
  let notStated = 0;
  let unverified = 0;
  for (const def of TERM_DEFS) {
    const status = facts[def.key].status;
    if (status === "verified" && facts[def.key].value !== null) verified += 1;
    else if (status === "unverified") unverified += 1;
    else notStated += 1;
  }
  return { verified, notStated, unverified };
}
