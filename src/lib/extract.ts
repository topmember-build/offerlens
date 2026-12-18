import { FIELD_NUMBER_BOUNDS, FIELD_TEXT_MAX } from "./limits";
import { normalizeForMatch, sourceFromVerification, verifyQuote, type QuoteDocument } from "./quotes";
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
  { key: "candidateName", type: "string", description: 'Full name of the candidate receiving the offer, first and last name. Quote the full name as printed (not a first-name-only greeting such as "Dear Jordan,").' },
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
  { key: "acceleration", type: "enum none|discretionary|single_trigger|double_trigger|other", description: 'Use "discretionary" if the Administrator/Board may accelerate in its discretion; "single_trigger" only if automatic on a change of control alone; "double_trigger" only if automatic on both a change of control and a qualifying termination; "none" only if the documents expressly say there is no acceleration; "other" for anything else.' },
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

function hasPresentValue(entry: unknown): boolean {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return false;
  const value = (entry as { value?: unknown }).value;
  if (value === null || value === undefined) return false;
  if (typeof value === "string" && value.trim() === "") return false;
  return true;
}

/**
 * Requires the complete requested field set and at least one non-null value.
 * Missing keys or an all-null response trigger the single schema-repair call.
 */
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
  const missing = FACT_KEYS.filter((key) => !Object.prototype.hasOwnProperty.call(fieldRecord, key));
  if (missing.length > 0) {
    const shown = missing.slice(0, 5).join(", ");
    return {
      ok: false,
      error: `The fields object is missing ${missing.length} of ${FACT_KEYS.length} requested keys (${shown}${missing.length > 5 ? ", ..." : ""}). Include every key, using null for facts that are not stated.`,
    };
  }
  const withValues = FACT_KEYS.filter((key) => hasPresentValue(fieldRecord[key]));
  if (withValues.length === 0) {
    return {
      ok: false,
      error: "Every field is null. Extract at least one fact with a verbatim quote from the documents.",
    };
  }
  return { ok: true, fields: fieldRecord };
}

function parseLooseNumber(value: unknown): { ok: true; value: number } | { ok: false; reason: string } {
  if (typeof value === "number") {
    return Number.isFinite(value) ? { ok: true, value } : { ok: false, reason: "number is not finite" };
  }
  if (typeof value === "string") {
    let trimmed = value.trim();
    if (!trimmed) return { ok: false, reason: "expected a number" };
    // Accept a Unicode minus as a negative sign so it is rejected by the
    // non-negative bounds instead of silently turning positive.
    if (/^[\u2212\u2013\u2014]/.test(trimmed)) trimmed = `-${trimmed.slice(1).trim()}`;
    const match = /^(-?)(?:\$|£|€)?\s*(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?\s*(?:%|percent|usd|dollars?|days?|months?|years?|shares?|options?)?$/i.exec(
      trimmed,
    );
    if (!match) return { ok: false, reason: "expected a plain number" };
    const sign = match[1] === "-" ? -1 : 1;
    const whole = match[2].replace(/,/g, "");
    const fraction = match[3] ?? "";
    const n = Number(`${whole}${fraction}`) * sign;
    if (Number.isFinite(n)) return { ok: true, value: n };
  }
  return { ok: false, reason: "expected a number" };
}

function parseLooseBoolean(
  key: "bonusGuaranteed" | "earlyExerciseAllowed",
  value: unknown,
): { ok: true; value: boolean } | { ok: false; reason: string } {
  if (typeof value === "boolean") return { ok: true, value };
  if (typeof value === "string") {
    const lower = value.trim().toLowerCase().replace(/\s+/g, " ");
    if (key === "bonusGuaranteed") {
      if (["true", "yes", "y", "guaranteed"].includes(lower)) return { ok: true, value: true };
      if (["false", "no", "n", "not guaranteed", "discretionary", "unguaranteed"].includes(lower)) {
        return { ok: true, value: false };
      }
    } else {
      if (["true", "yes", "y", "allowed", "permitted"].includes(lower)) return { ok: true, value: true };
      if (["false", "no", "n", "not allowed", "prohibited", "disallowed"].includes(lower)) {
        return { ok: true, value: false };
      }
    }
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

const MONTH_LABELS: Array<[number, string]> = [
  [1, "January"],
  [2, "February"],
  [3, "March"],
  [4, "April"],
  [5, "May"],
  [6, "June"],
  [7, "July"],
  [8, "August"],
  [9, "September"],
  [10, "October"],
  [11, "November"],
  [12, "December"],
];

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
  if (!trimmed) return null;
  let m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/.exec(trimmed);
  if (m) return validateYmd(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(trimmed);
  if (m) return validateYmd(Number(m[3]), Number(m[1]), Number(m[2]));
  m = /^([A-Za-z]+)\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/.exec(trimmed);
  if (m) {
    const month = MONTH_NAMES[m[1].toLowerCase()];
    if (month) return validateYmd(Number(m[3]), month, Number(m[2]));
  }
  m = /^(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]+)\.?,?\s+(\d{4})$/.exec(trimmed);
  if (m) {
    const month = MONTH_NAMES[m[2].toLowerCase()];
    if (month) return validateYmd(Number(m[3]), month, Number(m[1]));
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
    no_acceleration: "none",
    discretionary: "discretionary",
    discretion: "discretionary",
    board_discretion: "discretionary",
    administrator_discretion: "discretionary",
    single_trigger: "single_trigger",
    single: "single_trigger",
    single_trigger_acceleration: "single_trigger",
    double_trigger: "double_trigger",
    double: "double_trigger",
    double_trigger_acceleration: "double_trigger",
    other: "other",
  };
  return map[token] ?? null;
}

function parseEquityType(value: unknown): EquityType | null {
  const token = normalizeEnumToken(value);
  const map: Record<string, EquityType> = {
    options: "options",
    option: "options",
    stock_option: "options",
    stock_options: "options",
    incentive_stock_option: "options",
    incentive_stock_options: "options",
    iso: "options",
    iso_option: "options",
    nso: "options",
    nso_option: "options",
    nonstatutory_stock_option: "options",
    nonqualified_stock_option: "options",
    rsu: "rsu",
    rsus: "rsu",
    rsu_award: "rsu",
    restricted_stock_unit: "rsu",
    restricted_stock_units: "rsu",
    restricted_stock: "restricted_stock",
    restricted_stock_award: "restricted_stock",
    restricted_shares: "restricted_stock",
    other: "other",
  };
  return map[token] ?? null;
}

function parseVestingFrequency(value: unknown): VestingFrequency | null {
  const token = normalizeEnumToken(value);
  const map: Record<string, VestingFrequency> = {
    monthly: "monthly",
    month: "monthly",
    monthly_installments: "monthly",
    quarterly: "quarterly",
    quarter: "quarterly",
    quarterly_installments: "quarterly",
    annual: "annual",
    annually: "annual",
    yearly: "annual",
    year: "annual",
    annual_installments: "annual",
    other: "other",
  };
  return map[token] ?? null;
}

function parseString(key: FactKey, value: unknown): string | null {
  const max = FIELD_TEXT_MAX[key] ?? 160;
  if (typeof value === "string") {
    const s = value.replace(/\s+/g, " ").trim();
    return s.length > 0 ? s.slice(0, max) : null;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    const s = String(value).trim().slice(0, max);
    return s.length > 0 ? s : null;
  }
  return null;
}

type ParsedFieldValue = string | number | boolean;

function parseFieldValue(
  key: FactKey,
  rawValue: unknown,
): { ok: true; value: ParsedFieldValue } | { ok: false; reason: string } {
  switch (key) {
    case "company":
    case "candidateName":
    case "title":
    case "planName": {
      const s = parseString(key, rawValue);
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
      const bounds = FIELD_NUMBER_BOUNDS[key] ?? { min: 0, max: 1e12 };
      if (n.value < bounds.min) return { ok: false, reason: "number must not be negative" };
      if (n.value > bounds.max) return { ok: false, reason: `number is above the allowed maximum (${bounds.max})` };
      return { ok: true, value: n.value };
    }
    case "bonusGuaranteed":
    case "earlyExerciseAllowed":
      return parseLooseBoolean(key, rawValue);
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

const WORD_NUMBERS: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  ninety: 90,
};

/** Numeric values a quote states, including common spelled-out values. */
function numbersInQuote(quote: string): Set<number> {
  const q = normalizeForMatch(quote);
  const values = new Set<number>();
  const tokenRe = /(\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?/g;
  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(q)) !== null) {
    const n = Number(match[0].replace(/,/g, ""));
    if (Number.isFinite(n)) values.add(n);
  }
  const words = q.match(/[a-z]+/g) ?? [];
  for (let i = 0; i < words.length; i += 1) {
    const first = WORD_NUMBERS[words[i]];
    if (first === undefined) continue;
    const next = words[i + 1];
    // Combine hyphenated tens like "twenty-four" (normalization keeps the hyphen).
    if (first >= 20 && first % 10 === 0 && q.includes(`${words[i]}-`)) {
      const afterDash = /^[a-z]+/.exec(q.slice(q.indexOf(`${words[i]}-`) + words[i].length + 1))?.[0];
      const unit = afterDash ? WORD_NUMBERS[afterDash] : undefined;
      if (unit !== undefined && unit < 10) values.add(first + unit);
    }
    values.add(first);
    if (first >= 20 && first % 10 === 0 && next) {
      const unit = WORD_NUMBERS[next];
      if (unit !== undefined && unit < 10) values.add(first + unit);
    }
  }
  // "twenty-four" normalization splits on hyphen but token regex above sees words.
  const hyphenated = q.match(/\b(twenty|thirty|forty|fifty|sixty|ninety)-(one|two|three|four|five|six|seven|eight|nine)\b/g) ?? [];
  for (const pair of hyphenated) {
    const [tens, unit] = pair.split("-");
    values.add((WORD_NUMBERS[tens] ?? 0) + (WORD_NUMBERS[unit] ?? 0));
  }
  return values;
}

function quoteMentionsDate(quote: string, iso: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const q = normalizeForMatch(quote);
  const label = MONTH_LABELS.find(([num]) => num === month)?.[1];
  const short = label?.slice(0, 3);
  const candidates = [
    iso,
    `${month}/${day}/${year}`,
    `${pad2(month)}/${pad2(day)}/${year}`,
  ];
  if (label && short) {
    const months = [label.toLowerCase(), short.toLowerCase(), `${short.toLowerCase()}.`];
    for (const mo of months) {
      candidates.push(`${mo} ${day}, ${year}`);
      candidates.push(`${mo} ${day} ${year}`);
      candidates.push(`${mo} ${day}th, ${year}`);
      candidates.push(`${day} ${mo} ${year}`);
      candidates.push(`${day} ${mo}, ${year}`);
      candidates.push(`${day}th ${mo} ${year}`);
    }
  }
  return candidates.some((candidate) => q.includes(candidate));
}

function stripNegatedTermination(q: string): string {
  return q.replace(
    /\b(?:without|no|not\s+(?:requiring|conditioned\s+on)|regardless\s+of)\s+(?:an?\s+|any\s+|such\s+|a\s+)?terminat\w*/g,
    " ",
  );
}

/**
 * A date is only entailed when the quote names that date and is not plainly
 * talking about a different date event (for example a start-date quote
 * attached to offerDate, or a grant-date quote attached to startDate).
 */
function quoteSupportsDate(key: FactKey, iso: string, quote: string, q: string): boolean {
  if (!quoteMentionsDate(quote, iso)) return false;
  switch (key) {
    case "startDate":
      if (
        /date of grant|grant date|offer date|letter date|vesting commencement/.test(q) &&
        !/start|commence|begin|first day|join|anticipated/.test(q)
      ) {
        return false;
      }
      return true;
    case "offerDate":
      if (
        /start date|vesting commencement|date of grant|grant date/.test(q) &&
        !/offer|dated|date of this|letter date/.test(q)
      ) {
        return false;
      }
      return true;
    case "grantDate":
      if (
        /start date|vesting commencement|offer date/.test(q) &&
        !/grant|award/.test(q)
      ) {
        return false;
      }
      return true;
    case "vestingCommencementDate":
      if (
        /start date|offer date|date of grant|grant date/.test(q) &&
        !/vesting|commence/.test(q)
      ) {
        return false;
      }
      return true;
    default:
      return true;
  }
}

function quoteSupportsBoolean(key: "bonusGuaranteed" | "earlyExerciseAllowed", value: boolean, q: string): boolean {
  if (key === "bonusGuaranteed") {
    if (value) {
      return /\bguarantee(?:d)?\b/.test(q) && !/(?:not guaranteed|discretionary|not earned until paid)/.test(q);
    }
    return /(?:discretionary|not guaranteed|not earned until paid|discretion of)/.test(q);
  }
  if (value) {
    return (
      /(?:(?:may|can|allowed|permitted)[^.]*exercis[^.]*(?:before|prior to|unvested)|early exercise)/.test(q) &&
      !/(?:may not|cannot|can't|shall not|not permitted|prohibited)/.test(q)
    );
  }
  return /(?:may not|cannot|can ?not|shall not|not permitted|prohibited|no early exercise)[^.]*exercis|exercis[^.]*(?:may not|cannot|shall not)[^.]*before/.test(
    q,
  );
}

function quoteSupportsEnum(
  key: "equityType" | "acceleration" | "vestingFrequency",
  value: string,
  q: string,
): boolean {
  if (key === "equityType") {
    if (value === "options") {
      return /\boptions?\b/.test(q) || /(?:incentive|nonstatutory|nonqualified|iso|nso)[^.]*option/.test(q);
    }
    if (value === "rsu") return /\brsus?\b|restricted stock units?/.test(q);
    if (value === "restricted_stock") {
      return /restricted stock/.test(q) && !/restricted stock units?/.test(q);
    }
    return /equity|shares?|units?|award|option|stock|rsu/.test(q);
  }
  if (key === "vestingFrequency") {
    if (value === "monthly") return /month/.test(q);
    if (value === "quarterly") return /quarter/.test(q);
    if (value === "annual") return /annual|yearly|each year|per year/.test(q);
    return /vest/.test(q);
  }
  // acceleration
  if (value === "discretionary") {
    const talksAcceleration = /accelerat|unvested[^.]*vest|vest[^.]*unvested|vest and become exercisable/.test(q);
    const discretionary = /discretion|administrator may|board may|may[^.]*(?:accelerat|vest)/.test(q);
    return talksAcceleration && discretionary;
  }
  if (value === "none") {
    const explicitNone = /no (?:change[- ]of[- ]control |corporate transaction )?acceleration|no provision[^.]*accelerat|does not (?:provide|include|offer)[^.]*accelerat|without[^.]*acceleration|acceleration[^.]*(?:not (?:provided|available)|will not)/.test(
      q,
    );
    return explicitNone && !/automatic|discretion|administrator may|board may/.test(q);
  }
  const cleaned = stripNegatedTermination(q);
  if (value === "single_trigger") {
    const automatic =
      /(?:automatically|immediate(?:ly)?|automatic)[^.]*(?:vest|accelerat)|(?:vest|accelerat)[^.]*(?:automatically|immediate(?:ly)?|automatic)/.test(
        cleaned,
      );
    return (
      (/single[- ]trigger/.test(cleaned) || automatic) &&
      /change of control|corporate transaction|acquisition|merger/.test(cleaned) &&
      /vest|accelerat/.test(cleaned) &&
      !/terminat/.test(cleaned)
    );
  }
  if (value === "double_trigger") {
    return (
      /double[- ]trigger/.test(cleaned) ||
      (/terminat|involuntary|qualifying termination/.test(cleaned) &&
        /change of control|corporate transaction|acquisition|merger/.test(cleaned) &&
        /vest|accelerat/.test(cleaned))
    );
  }
  return /accelerat|vest/.test(q);
}

/**
 * Checks that a verified quote actually entails the extracted value. Quote
 * existence alone is not enough: a model can attach a real but unrelated
 * sentence to a fabricated salary, date, enum, or boolean.
 */
export function quoteSupportsValue(key: FactKey, value: ParsedFieldValue, quote: string): boolean {
  const q = normalizeForMatch(quote);
  switch (key) {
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
      if (typeof value !== "number") return false;
      if (key === "cliffMonths" && value === 0) {
        return /(?:no|without)[^.]*cliff|no vesting cliff/.test(q);
      }
      if (key === "cliffMonths" && value === 12) {
        if (/first anniversary|1st anniversary/.test(q)) return true;
        if (
          /cliff[^.]{0,24}(?:one|1|twelve|12)[\s-]*(?:year|month)s?|(?:one|1|twelve|12)[\s-]*(?:year|month)s?[\s-]*(?:cliff|vesting)/.test(
            q,
          )
        ) {
          return true;
        }
      }
      const numbers = numbersInQuote(quote);
      for (const n of numbers) {
        if (Math.abs(n - value) < 1e-9) return true;
      }
      return false;
    }
    case "company":
    case "candidateName":
    case "title":
    case "planName": {
      const needle = normalizeForMatch(String(value));
      return needle.length > 0 && q.includes(needle);
    }
    case "startDate":
    case "offerDate":
    case "grantDate":
    case "vestingCommencementDate":
      return quoteSupportsDate(key, String(value), quote, q);
    case "bonusGuaranteed":
    case "earlyExerciseAllowed":
      return typeof value === "boolean" && quoteSupportsBoolean(key, value, q);
    case "equityType":
    case "acceleration":
    case "vestingFrequency":
      return typeof value === "string" && quoteSupportsEnum(key, value as never, q);
    default:
      return false;
  }
}

export interface NormalizedExtraction {
  facts: OfferFacts;
  issues: ExtractionIssue[];
  /** Values that carried a quote and were checked against the documents. */
  quotesChecked: number;
  /** Quotes confirmed verbatim in the documents (even if the value later failed parsing). */
  quotesVerified: number;
  /** Values dropped for any reason: missing quote, unverified quote, invalid or unsupported value. */
  quotesDropped: number;
}

/**
 * Turns the model's loose extraction into VerifiedFields. A value is kept only
 * if (1) its quote exists verbatim in the source documents at token boundaries
 * and (2) the quote actually supports the parsed value. Everything else is
 * dropped and reported with a machine-readable issue code.
 */
export function normalizeExtraction(rawFields: Record<string, unknown>, docs: QuoteDocument[]): NormalizedExtraction {
  const facts = emptyFacts();
  const mutable = facts as unknown as Record<FactKey, VerifiedField<unknown>>;
  const issues: ExtractionIssue[] = [];
  let quotesChecked = 0;
  let quotesVerified = 0;
  let quotesDropped = 0;

  for (const key of FACT_KEYS) {
    const entry = rawFields[key];
    if (entry === undefined || entry === null) continue;
    if (typeof entry !== "object" || Array.isArray(entry)) {
      quotesDropped += 1;
      issues.push({ field: key, code: "malformed_field", message: "Malformed field from model; treated as not stated." });
      mutable[key] = { value: null, status: "unverified", quote: null, source: null };
      continue;
    }
    const { value: rawValue, quote: rawQuote } = entry as { value?: unknown; quote?: unknown };
    const valuePresent = rawValue !== null && rawValue !== undefined && !(typeof rawValue === "string" && rawValue.trim() === "");
    if (!valuePresent) continue;

    if (typeof rawQuote !== "string" || rawQuote.trim() === "") {
      quotesDropped += 1;
      issues.push({
        field: key,
        code: "quote_missing",
        message: "Model supplied a value without a supporting quote; dropped.",
        quote: null,
      });
      mutable[key] = { value: null, status: "unverified", quote: null, source: null };
      continue;
    }

    quotesChecked += 1;
    const verification = verifyQuote(rawQuote, docs);
    if (verification.status !== "verified") {
      quotesDropped += 1;
      issues.push({
        field: key,
        code: "quote_unverified",
        message: `Quote could not be verified (${verification.reason}); value dropped.`,
        quote: verification.quote,
      });
      mutable[key] = { value: null, status: "unverified", quote: verification.quote, source: null };
      continue;
    }
    quotesVerified += 1;

    const parsed = parseFieldValue(key, rawValue);
    if (!parsed.ok) {
      quotesDropped += 1;
      issues.push({
        field: key,
        code: "value_invalid",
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

    if (!quoteSupportsValue(key, parsed.value, verification.quote)) {
      quotesDropped += 1;
      issues.push({
        field: key,
        code: "value_unsupported",
        message: "Quote verified, but it does not state this value; value dropped.",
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

  return { facts, issues, quotesChecked, quotesVerified, quotesDropped };
}
