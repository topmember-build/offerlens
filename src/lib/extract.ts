import { verifyQuote, sourceFromVerification, type QuoteDocument } from "./quotes";
import type {
  Acceleration,
  EquityType,
  ExtractionIssue,
  FactKey,
  OfferFacts,
  VerifiedField,
  VestingFrequency,
} from "./types";

export const FACT_KEYS: FactKey[] = [
  "company",
  "candidateName",
  "title",
  "startDate",
  "offerDate",
  "baseSalary",
  "targetBonusPercent",
  "bonusGuaranteed",
  "signOnBonus",
  "signOnRepaymentMonths",
  "equityType",
  "optionCount",
  "strikePrice",
  "grantDate",
  "vestingCommencementDate",
  "vestingYears",
  "cliffMonths",
  "vestingFrequency",
  "postTerminationExerciseDays",
  "earlyExerciseAllowed",
  "acceleration",
  "optionExpirationYears",
  "planName",
  "fullyDilutedShares",
];

export const FIELD_SPECS: Array<{ key: FactKey; type: string; description: string }> = [
  { key: "company", type: "string", description: 'Legal name of the hiring company, e.g. "Acme, Inc."' },
  { key: "candidateName", type: "string", description: "Full name of the candidate receiving the offer." },
  { key: "title", type: "string", description: "Job title offered." },
  { key: "startDate", type: "date", description: "Anticipated start date (ISO YYYY-MM-DD)." },
  { key: "offerDate", type: "date", description: "Date the offer letter was issued (ISO YYYY-MM-DD)." },
  { key: "baseSalary", type: "number", description: "Annual gross base salary in USD, as a plain number (e.g. 185000)." },
  { key: "targetBonusPercent", type: "number", description: "Annual target bonus as a percent of base salary, as a plain number (e.g. 10 for 10%). Null if no bonus is mentioned." },
  { key: "bonusGuaranteed", type: "boolean", description: "True ONLY if the bonus is expressly guaranteed; false if a bonus is offered but discretionary; null if there is no bonus or it is not addressed." },
  { key: "signOnBonus", type: "number", description: "One-time sign-on bonus in USD, plain number; null if none mentioned." },
  { key: "signOnRepaymentMonths", type: "number", description: "If the sign-on bonus must be repaid when the candidate resigns within some number of months, give that number in months (e.g. 12). Null if no repayment/clawback is stated." },
  { key: "equityType", type: "enum options|rsu|restricted_stock|other", description: "Form of equity offered." },
  { key: "optionCount", type: "number", description: "Number of options (or RSUs/shares if that is the equity type) granted, plain number." },
  { key: "strikePrice", type: "number", description: "Exercise price per share in USD, plain number (e.g. 4.25)." },
  { key: "grantDate", type: "date", description: "Date of Grant from the grant notice (ISO YYYY-MM-DD)." },
  { key: "vestingCommencementDate", type: "date", description: "Vesting Commencement Date from the grant notice (ISO YYYY-MM-DD)." },
  { key: "vestingYears", type: "number", description: "Total vesting period in years (e.g. 4 for a four-year schedule)." },
  { key: "cliffMonths", type: "number", description: "Cliff length in months (e.g. 12 for a one-year cliff or first anniversary)." },
  { key: "vestingFrequency", type: "enum monthly|quarterly|annual|other", description: "How the remainder vests after the cliff." },
  { key: "postTerminationExerciseDays", type: "number", description: "Number of DAYS after termination that a departing employee may exercise vested options (e.g. 90 for 90 days; convert 3 months to 90). Use the general post-termination window for a voluntary resignation, not the death/disability period. Null if not stated." },
  { key: "earlyExerciseAllowed", type: "boolean", description: "True ONLY if the documents expressly allow exercising unvested options; false if they expressly prohibit it or say the option may not be exercised before it vests; null if not addressed." },
  { key: "acceleration", type: "enum none|discretionary|single_trigger|double_trigger|other", description: 'Use "discretionary" if the Administrator/Board may accelerate in its discretion; "single_trigger" only if automatic on a change of control alone; "double_trigger" only if automatic on both a change of control and a qualifying termination; "none" if acceleration is not mentioned; "other" for anything else.' },
  { key: "optionExpirationYears", type: "number", description: "Years from the grant date until the option expires (e.g. 10 for a 10-year term)." },
  { key: "planName", type: "string", description: "Name of the equity plan (e.g. 2024 Equity Incentive Plan)." },
  { key: "fullyDilutedShares", type: "number", description: "Total fully diluted shares outstanding, ONLY if explicitly stated in the documents. Usually null." },
];

export function emptyFacts(): OfferFacts {
  const facts = {} as Record<FactKey, VerifiedField<unknown>>;
  for (const key of FACT_KEYS) {
    facts[key] = { value: null, status: "not_stated", quote: null, source: null };
  }
  return facts as unknown as OfferFacts;
}

const RAW_EXTRACTION_KEYS = new Set<string>(FACT_KEYS);

export function validateRawExtraction(raw: unknown): { ok: true; fields: Record<string, unknown> } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "Response must be a JSON object with a top-level fields object." };
  }
  const record = raw as Record<string, unknown>;
  const fields = record.fields;
  if (!fields || typeof fields !== "object" || Array.isArray(fields)) {
    return { ok: false, error: 'Response must contain a top-level "fields" object.' };
  }
  const fieldRecord = fields as Record<string, unknown>;
  const presentKnown = Object.keys(fieldRecord).filter((k) => RAW_EXTRACTION_KEYS.has(k));
  if (presentKnown.length < 10) {
    return {
      ok: false,
      error: `The fields object must include the requested fact keys. Received only ${presentKnown.length} of ${FACT_KEYS.length}.`,
    };
  }
  return { ok: true, fields: fieldRecord };
}

function parseLooseNumber(value: unknown): { ok: true; value: number } | { ok: false; reason: string } {
  if (typeof value === "number") {
    return Number.isFinite(value) ? { ok: true, value } : { ok: false, reason: "number is not finite" };
  }
  if (typeof value === "string") {
    const cleaned = value.replace(/[,$£€\s]/g, "").replace(/%$/, "");
    const match = cleaned.match(/-?\d+(?:\.\d+)?/);
    if (match) {
      const n = Number(match[0]);
      if (Number.isFinite(n)) return { ok: true, value: n };
    }
  }
  return { ok: false, reason: "expected a number" };
}

function parseLooseBoolean(value: unknown): { ok: true; value: boolean } | { ok: false; reason: string } {
  if (typeof value === "boolean") return { ok: true, value };
  if (typeof value === "string") {
    const lower = value.trim().toLowerCase();
    if (["true", "yes", "y", "guaranteed"].includes(lower)) return { ok: true, value: true };
    if (["false", "no", "n", "not guaranteed", "discretionary"].includes(lower)) return { ok: true, value: false };
  }
  if (value === 1 || value === 0) return { ok: true, value: value === 1 };
  return { ok: false, reason: "expected true or false" };
}

const MONTH_NAMES: Record<string, number> = {
  january: 1,
  jan: 1,
  february: 2,
  feb: 2,
  march: 3,
  mar: 3,
  april: 4,
  apr: 4,
  may: 5,
  june: 6,
  jun: 6,
  july: 7,
  jul: 7,
  august: 8,
  aug: 8,
  september: 9,
  sep: 9,
  sept: 9,
  october: 10,
  oct: 10,
  november: 11,
  nov: 11,
  december: 12,
  dec: 12,
};

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function validateYmd(year: number, month: number, day: number): string | null {
  if (!Number.isInteger(year) || year < 1900 || year > 2200) return null;
  if (!Number.isInteger(month) || month < 1 || month > 12) return null;
  if (!Number.isInteger(day) || day < 1 || day > 31) return null;
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

export function parseDateValue(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (m) return validateYmd(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(trimmed);
  if (m) return validateYmd(Number(m[3]), Number(m[1]), Number(m[2]));
  m = /^([A-Za-z]+)\.?\s+(\d{1,2}),?\s+(\d{4})$/.exec(trimmed);
  if (m) {
    const month = MONTH_NAMES[m[1].toLowerCase()];
    if (month) return validateYmd(Number(m[3]), month, Number(m[2]));
  }
  return null;
}

function normalizeEnumToken(value: unknown): string {
  return String(value).trim().toLowerCase().replace(/[\s-]+/g, "_");
}

function parseAcceleration(value: unknown): Acceleration | null {
  const token = normalizeEnumToken(value);
  const map: Record<string, Acceleration> = {
    none: "none",
    no: "none",
    discretionary: "discretionary",
    discretion: "discretionary",
    board_discretion: "discretionary",
    single_trigger: "single_trigger",
    single: "single_trigger",
    double_trigger: "double_trigger",
    double: "double_trigger",
    other: "other",
  };
  return map[token] ?? null;
}

function parseEquityType(value: unknown): EquityType | null {
  const token = normalizeEnumToken(value);
  const map: Record<string, EquityType> = {
    options: "options",
    option: "options",
    stock_options: "options",
    iso: "options",
    nso: "options",
    rsu: "rsu",
    rsus: "rsu",
    restricted_stock_units: "rsu",
    restricted_stock: "restricted_stock",
    restricted_stock_award: "restricted_stock",
    other: "other",
  };
  return map[token] ?? null;
}

function parseVestingFrequency(value: unknown): VestingFrequency | null {
  const token = normalizeEnumToken(value);
  const map: Record<string, VestingFrequency> = {
    monthly: "monthly",
    month: "monthly",
    quarterly: "quarterly",
    quarter: "quarterly",
    annual: "annual",
    annually: "annual",
    yearly: "annual",
    year: "annual",
    other: "other",
  };
  return map[token] ?? null;
}

function parseString(value: unknown): string | null {
  if (typeof value === "string") {
    const s = value.replace(/\s+/g, " ").trim();
    return s.length > 0 ? s.slice(0, 300) : null;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    const s = String(value).trim();
    return s.length > 0 ? s : null;
  }
  return null;
}

function parseFieldValue(
  key: FactKey,
  rawValue: unknown,
): { ok: true; value: string | number | boolean } | { ok: false; reason: string } {
  switch (key) {
    case "company":
    case "candidateName":
    case "title":
    case "planName": {
      const s = parseString(rawValue);
      return s === null ? { ok: false, reason: "expected a non-empty string" } : { ok: true, value: s };
    }
    case "startDate":
    case "offerDate":
    case "grantDate":
    case "vestingCommencementDate": {
      const iso = parseDateValue(rawValue);
      return iso === null ? { ok: false, reason: "expected an ISO date (YYYY-MM-DD)" } : { ok: true, value: iso };
    }
    case "baseSalary":
    case "targetBonusPercent":
    case "signOnBonus":
    case "signOnRepaymentMonths":
    case "optionCount":
    case "strikePrice":
    case "vestingYears":
    case "cliffMonths":
    case "postTerminationExerciseDays":
    case "optionExpirationYears":
    case "fullyDilutedShares": {
      const n = parseLooseNumber(rawValue);
      if (!n.ok) return n;
      return n.value < 0 ? { ok: false, reason: "number must not be negative" } : { ok: true, value: n.value };
    }
    case "bonusGuaranteed":
    case "earlyExerciseAllowed":
      return parseLooseBoolean(rawValue);
    case "equityType": {
      const v = parseEquityType(rawValue);
      return v === null ? { ok: false, reason: "expected options, rsu, restricted_stock, or other" } : { ok: true, value: v };
    }
    case "acceleration": {
      const v = parseAcceleration(rawValue);
      return v === null ? { ok: false, reason: "expected none, discretionary, single_trigger, double_trigger, or other" } : { ok: true, value: v };
    }
    case "vestingFrequency": {
      const v = parseVestingFrequency(rawValue);
      return v === null ? { ok: false, reason: "expected monthly, quarterly, annual, or other" } : { ok: true, value: v };
    }
    default: {
      const exhaustive: never = key;
      return { ok: false, reason: `unhandled field ${String(exhaustive)}` };
    }
  }
}

export interface NormalizedExtraction {
  facts: OfferFacts;
  issues: ExtractionIssue[];
  quotesChecked: number;
  quotesDropped: number;
}

/**
 * Turns the model's loose extraction into VerifiedFields. A value is kept only
 * if its quote exists verbatim in the source PDFs; everything else is dropped
 * and reported as an issue. No number from the model is trusted without a
 * verified quote.
 */
export function normalizeExtraction(rawFields: Record<string, unknown>, docs: QuoteDocument[]): NormalizedExtraction {
  const facts = emptyFacts();
  const mutable = facts as unknown as Record<FactKey, VerifiedField<unknown>>;
  const issues: ExtractionIssue[] = [];
  let quotesChecked = 0;
  let quotesDropped = 0;

  for (const key of FACT_KEYS) {
    const entry = rawFields[key];
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      if (entry !== undefined && entry !== null) {
        issues.push({ field: key, message: "Malformed field from model; treated as not stated." });
      }
      continue;
    }
    const { value: rawValue, quote: rawQuote } = entry as { value?: unknown; quote?: unknown };
    const valuePresent = rawValue !== null && rawValue !== undefined && !(typeof rawValue === "string" && rawValue.trim() === "");
    if (!valuePresent) continue;

    if (typeof rawQuote !== "string" || rawQuote.trim() === "") {
      quotesDropped += 1;
      issues.push({ field: key, message: "Model supplied a value without a supporting quote; dropped.", quote: null });
      mutable[key] = { value: null, status: "unverified", quote: null, source: null };
      continue;
    }

    quotesChecked += 1;
    const verification = verifyQuote(rawQuote, docs);
    if (verification.status !== "verified") {
      quotesDropped += 1;
      issues.push({
        field: key,
        message: `Quote could not be verified (${verification.reason}); value dropped.`,
        quote: verification.quote,
      });
      mutable[key] = { value: null, status: "unverified", quote: verification.quote, source: null };
      continue;
    }

    const parsed = parseFieldValue(key, rawValue);
    if (!parsed.ok) {
      quotesDropped += 1;
      issues.push({
        field: key,
        message: `Quote verified, but the value was invalid (${parsed.reason}); value dropped.`,
        quote: verification.quote,
      });
      mutable[key] = {
        value: null,
        status: "unverified",
        quote: verification.quote,
        source: sourceFromVerification(verification),
      };
      continue;
    }

    mutable[key] = {
      value: parsed.value,
      status: "verified",
      quote: verification.quote,
      source: sourceFromVerification(verification),
    };
  }

  return { facts, issues, quotesChecked, quotesDropped };
}
