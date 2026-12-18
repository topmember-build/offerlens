import { describe, expect, it } from "vitest";
import {
  emptyFacts,
  FACT_KEYS,
  normalizeExtraction,
  parseDateValue,
  validateRawExtraction,
} from "../extract";
import type { QuoteDocument } from "../quotes";

const docs: QuoteDocument[] = [
  {
    id: "doc-1",
    name: "offer-letter.pdf",
    pages: [
      "On behalf of Kestrel Works, Inc., we are delighted to offer you the position of Senior Software Engineer. Your anticipated start date will be January 5, 2027. You will receive an annual base salary of $185,000, payable in accordance with the Company’s standard payroll schedule. You will be eligible for an annual target bonus of 10% of your base salary, based on Company and individual performance. Bonuses are discretionary and are not earned until paid.",
      "Subject to approval by the Company’s Board of Directors, the Company will grant you an option to purchase 18,000 shares of the Company’s Common Stock under the Company’s 2024 Equity Incentive Plan (the “Plan”). The exercise price will be $4.25 per share.",
    ],
  },
  {
    id: "doc-2",
    name: "option-grant.pdf",
    pages: [
      "Unless the Administrator determines otherwise, you may exercise the vested portion of the Option only during your Service and for 90 days after your Service terminates for any reason other than death or disability.",
      "The remaining 75% of the Option Shares (13,500 shares) will vest in 36 equal monthly installments of 375 shares. The Option may not be exercised before it vests.",
    ],
  },
];

describe("validateRawExtraction", () => {
  const fields: Record<string, { value: unknown; quote: unknown }> = Object.fromEntries(
    FACT_KEYS.map((key) => [key, { value: null, quote: null }]),
  );
  fields.baseSalary = { value: 185000, quote: "annual base salary of $185,000" };

  it("accepts a complete fields object with at least one value", () => {
    const result = validateRawExtraction({ fields });
    expect(result.ok).toBe(true);
  });

  it("rejects missing, empty, or truncated fields objects", () => {
    expect(validateRawExtraction(null).ok).toBe(false);
    expect(validateRawExtraction({}).ok).toBe(false);
    expect(validateRawExtraction({ fields: [] }).ok).toBe(false);
    const partial = Object.fromEntries(FACT_KEYS.slice(0, 4).map((key) => [key, { value: null, quote: null }]));
    expect(validateRawExtraction({ fields: partial }).ok).toBe(false);
    const allNull = Object.fromEntries(FACT_KEYS.map((key) => [key, { value: null, quote: null }]));
    expect(validateRawExtraction({ fields: allNull }).ok).toBe(false);
  });

  it("ignores extra keys and returns the fields object", () => {
    const result = validateRawExtraction({ fields: { ...fields, unexpected: { value: "x", quote: "y" } } });
    expect(result.ok).toBe(true);
    if (result.ok) expect(Object.keys(result.fields)).toContain("unexpected");
  });
});

describe("parseDateValue", () => {
  it("parses ISO dates and common US date spellings", () => {
    expect(parseDateValue("2027-01-05")).toBe("2027-01-05");
    expect(parseDateValue("January 5, 2027")).toBe("2027-01-05");
    expect(parseDateValue("Jan. 5, 2027")).toBe("2027-01-05");
    expect(parseDateValue("1/5/2027")).toBe("2027-01-05");
  });

  it("rejects impossible dates and non-dates", () => {
    expect(parseDateValue("2027-02-30")).toBeNull();
    expect(parseDateValue("January 32, 2027")).toBeNull();
    expect(parseDateValue("soon")).toBeNull();
    expect(parseDateValue(null)).toBeNull();
  });
});

describe("normalizeExtraction", () => {
  const raw = {
    company: { value: "Kestrel Works, Inc.", quote: "On behalf of Kestrel Works, Inc., we are delighted to offer" },
    startDate: { value: "January 5, 2027", quote: "Your anticipated start date will be January 5, 2027." },
    baseSalary: { value: "$185,000", quote: "annual base salary of $185,000, payable in accordance with the Company’s standard payroll schedule" },
    targetBonusPercent: { value: "10%", quote: "annual target bonus of 10% of your base salary" },
    bonusGuaranteed: { value: "discretionary", quote: "Bonuses are discretionary and are not earned until paid." },
    optionCount: { value: "18,000", quote: "option to purchase 18,000 shares of the Company’s Common Stock" },
    strikePrice: { value: 5.25, quote: "The exercise price will be $5.25 per share." },
    vestingYears: { value: "four", quote: "will vest in 36 equal monthly installments of 375 shares" },
    postTerminationExerciseDays: { value: "90 days", quote: "for 90 days after your Service terminates for any reason other than death or disability" },
    earlyExerciseAllowed: { value: "no", quote: "The Option may not be exercised before it vests." },
    planName: { value: "2024 Equity Incentive Plan", quote: "" },
  };

  const normalized = normalizeExtraction(raw, docs);

  it("keeps values whose quotes exist verbatim in the PDFs", () => {
    expect(normalized.facts.company.value).toBe("Kestrel Works, Inc.");
    expect(normalized.facts.startDate.value).toBe("2027-01-05");
    expect(normalized.facts.baseSalary.value).toBe(185_000);
    expect(normalized.facts.targetBonusPercent.value).toBe(10);
    expect(normalized.facts.bonusGuaranteed.value).toBe(false);
    expect(normalized.facts.optionCount.value).toBe(18_000);
    expect(normalized.facts.postTerminationExerciseDays.value).toBe(90);
    expect(normalized.facts.earlyExerciseAllowed.value).toBe(false);

    const salary = normalized.facts.baseSalary;
    expect(salary.status).toBe("verified");
    expect(salary.source).toMatchObject({ documentId: "doc-1", documentName: "offer-letter.pdf", page: 1 });
    expect(salary.quote).toContain("$185,000");

    const optionCount = normalized.facts.optionCount;
    expect(optionCount.source).toMatchObject({ documentId: "doc-1", page: 2 });
  });

  it("drops a planted fabricated quote rather than showing the value", () => {
    expect(normalized.facts.strikePrice.value).toBeNull();
    expect(normalized.facts.strikePrice.status).toBe("unverified");
    expect(normalized.issues.some((issue) => issue.field === "strikePrice" && issue.quote === "The exercise price will be $5.25 per share.")).toBe(true);
  });

  it("drops a value with no quote at all", () => {
    expect(normalized.facts.planName.value).toBeNull();
    expect(normalized.facts.planName.status).toBe("unverified");
    expect(normalized.issues.some((issue) => issue.field === "planName")).toBe(true);
  });

  it("drops a value whose verified quote does not parse to a valid value", () => {
    expect(normalized.facts.vestingYears.value).toBeNull();
    expect(normalized.facts.vestingYears.status).toBe("unverified");
    expect(normalized.facts.vestingYears.source).not.toBeNull();
    expect(normalized.issues.some((issue) => issue.field === "vestingYears" && issue.message.includes("invalid"))).toBe(true);
  });

  it("reports accurate checked and dropped counts", () => {
    // 11 fields carry a value: 10 include a quote (checked) and planName has none.
    // Dropped = planName (no quote) + strikePrice (quote not found) +
    // vestingYears (quote found but value unparseable) = 3.
    expect(normalized.quotesChecked).toBe(10);
    expect(normalized.quotesDropped).toBe(3);
    expect(normalized.issues).toHaveLength(3);
  });

  it("returns emptyFacts with every key not stated when the model supplies nothing", () => {
    const result = normalizeExtraction({}, docs);
    const expected = emptyFacts();
    expect(result.facts).toEqual(expected);
    expect(result.quotesChecked).toBe(0);
    expect(result.quotesDropped).toBe(0);
    expect(result.issues).toHaveLength(0);
  });
});
