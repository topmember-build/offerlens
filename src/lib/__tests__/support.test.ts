import { describe, expect, it } from "vitest";
import { normalizeExtraction, quoteSupportsValue } from "../extract";
import type { QuoteDocument } from "../quotes";

const docs: QuoteDocument[] = [
  {
    id: "doc-1",
    name: "offer-letter.pdf",
    pages: [
      "Kestrel Works, Inc. is delighted to offer Jordan Rivera the position of Senior Software Engineer. Your anticipated start date will be January 5, 2027. Your annual base salary will be $185,000. You are eligible for an annual target bonus of 10% of base salary. Bonuses are discretionary and not guaranteed.",
      "The Option may not be exercised before it vests. The exercise price will be $4.25 per share. Unless the Administrator determines otherwise, unvested shares may accelerate in the Administrator's sole discretion upon a change of control. All unvested options automatically vest upon a change of control without a termination. If a qualifying termination occurs within 12 months after a change of control, all unvested options will accelerate. There is no acceleration of unvested equity under a separate plan. This grant is for 18,000 shares of restricted stock under the 2024 Equity Incentive Plan. Vesting is quarterly over a four-year vesting schedule with a one-year cliff.",
    ],
  },
];

describe("quoteSupportsValue", () => {
  it("accepts numbers the quote actually states and rejects lookalikes", () => {
    const salaryQuote = "Your annual base salary will be $185,000.";
    expect(quoteSupportsValue("baseSalary", 185_000, salaryQuote)).toBe(true);
    expect(quoteSupportsValue("baseSalary", 185, salaryQuote)).toBe(false);
    expect(quoteSupportsValue("baseSalary", 200_000, salaryQuote)).toBe(false);
    expect(quoteSupportsValue("baseSalary", 185_000, "Your annual base salary is competitive.")).toBe(false);
    expect(quoteSupportsValue("targetBonusPercent", 10, "annual target bonus of 10% of base salary")).toBe(true);
    expect(quoteSupportsValue("optionCount", 18_000, "grant for 18,000 shares of restricted stock")).toBe(true);
    expect(quoteSupportsValue("optionCount", 1_800, "grant for 18,000 shares")).toBe(false);
    expect(quoteSupportsValue("vestingYears", 4, "over a four-year vesting schedule")).toBe(true);
    expect(quoteSupportsValue("vestingYears", 4, "over a three-year schedule")).toBe(false);
    expect(quoteSupportsValue("postTerminationExerciseDays", 90, "for 90 days after termination")).toBe(true);
    expect(quoteSupportsValue("signOnRepaymentMonths", 12, "repay within twelve months")).toBe(true);
    expect(quoteSupportsValue("optionExpirationYears", 10, "expires on the tenth anniversary")).toBe(false);
    expect(quoteSupportsValue("optionExpirationYears", 10, "expires ten years after grant")).toBe(true);
  });

  it("recognizes cliff variants including zero cliff and one-year cliff", () => {
    expect(quoteSupportsValue("cliffMonths", 12, "with a one-year cliff")).toBe(true);
    expect(quoteSupportsValue("cliffMonths", 12, "a 12-month cliff")).toBe(true);
    expect(quoteSupportsValue("cliffMonths", 12, "vests on the first anniversary of the Vesting Commencement Date")).toBe(true);
    expect(quoteSupportsValue("cliffMonths", 12, "with a four-year vesting schedule")).toBe(false);
    expect(quoteSupportsValue("cliffMonths", 0, "there is no vesting cliff")).toBe(true);
    expect(quoteSupportsValue("cliffMonths", 0, "a one-year cliff")).toBe(false);
  });

  it("requires dates, names, and titles to appear in the quote", () => {
    expect(quoteSupportsValue("startDate", "2027-01-05", "anticipated start date will be January 5, 2027.")).toBe(true);
    expect(quoteSupportsValue("startDate", "2027-01-05", "will be January 6, 2027.")).toBe(false);
    expect(quoteSupportsValue("grantDate", "2027-01-05", "dated 2027-01-05.")).toBe(true);
    expect(quoteSupportsValue("company", "Kestrel Works, Inc.", "On behalf of Kestrel Works, Inc., we are delighted")).toBe(true);
    expect(quoteSupportsValue("company", "Kestrel Works, Inc.", "On behalf of another company")).toBe(false);
    expect(quoteSupportsValue("title", "Senior Software Engineer", "the position of Senior Software Engineer")).toBe(true);
  });

  it("ties boolean and enum values to wording that states them", () => {
    expect(quoteSupportsValue("bonusGuaranteed", true, "The annual bonus is guaranteed.")).toBe(true);
    expect(quoteSupportsValue("bonusGuaranteed", true, "Bonuses are discretionary and not guaranteed.")).toBe(false);
    expect(quoteSupportsValue("bonusGuaranteed", false, "Bonuses are discretionary and not guaranteed.")).toBe(true);
    expect(quoteSupportsValue("earlyExerciseAllowed", false, "The Option may not be exercised before it vests.")).toBe(true);
    expect(quoteSupportsValue("earlyExerciseAllowed", true, "The Option may not be exercised before it vests.")).toBe(false);
    expect(quoteSupportsValue("earlyExerciseAllowed", true, "You may exercise your options before they vest.")).toBe(true);
    expect(quoteSupportsValue("equityType", "restricted_stock", "shares of restricted stock")).toBe(true);
    expect(quoteSupportsValue("equityType", "rsu", "shares of restricted stock")).toBe(false);
    expect(quoteSupportsValue("equityType", "rsu", "Restricted Stock Units under the Plan")).toBe(true);
    expect(quoteSupportsValue("equityType", "restricted_stock", "Restricted Stock Units under the Plan")).toBe(false);
    expect(quoteSupportsValue("equityType", "options", "an option to purchase shares")).toBe(true);
    expect(quoteSupportsValue("vestingFrequency", "quarterly", "Vesting is quarterly")).toBe(true);
    expect(quoteSupportsValue("vestingFrequency", "monthly", "Vesting is quarterly")).toBe(false);
    expect(quoteSupportsValue("accelerator" as never, "x", "x")).toBe(false);
  });

  it("distinguishes do-nothing, discretionary, single-trigger, and double-trigger acceleration", () => {
    const discretionary =
      "unvested shares may accelerate in the Administrator's sole discretion upon a change of control";
    expect(quoteSupportsValue("acceleration", "discretionary", discretionary)).toBe(true);
    expect(quoteSupportsValue("acceleration", "none", discretionary)).toBe(false);
    expect(quoteSupportsValue("acceleration", "single_trigger", discretionary)).toBe(false);

    const none = "There is no acceleration of unvested equity under a separate plan.";
    expect(quoteSupportsValue("acceleration", "none", none)).toBe(true);
    expect(quoteSupportsValue("acceleration", "discretionary", none)).toBe(false);

    const single = "All unvested options automatically vest upon a change of control without a termination.";
    expect(quoteSupportsValue("acceleration", "single_trigger", single)).toBe(true);
    expect(quoteSupportsValue("acceleration", "double_trigger", single)).toBe(false);

    const double = "If a qualifying termination occurs within 12 months after a change of control, all unvested options will accelerate.";
    expect(quoteSupportsValue("acceleration", "double_trigger", double)).toBe(true);
    expect(quoteSupportsValue("acceleration", "single_trigger", double)).toBe(false);
  });
});

describe("normalizeExtraction value support", () => {
  const raw = {
    company: { value: "Kestrel Works, Inc.", quote: "Kestrel Works, Inc. is delighted" },
    candidateName: { value: "Jordan Rivera", quote: "offer Jordan Rivera the position" },
    title: { value: "Senior Software Engineer", quote: "the position of Senior Software Engineer" },
    startDate: { value: "2027-01-05", quote: "anticipated start date will be January 5, 2027" },
    baseSalary: { value: 185_000, quote: "annual base salary will be $185,000" },
    targetBonusPercent: { value: 10, quote: "annual target bonus of 10% of base salary" },
    bonusGuaranteed: { value: "discretionary", quote: "Bonuses are discretionary and not guaranteed." },
    optionCount: { value: 18_000, quote: "grant is for 18,000 shares of restricted stock" },
    strikePrice: { value: 4.25, quote: "The exercise price will be $4.25 per share." },
    vestingYears: { value: 4, quote: "over a four-year vesting schedule with a one-year cliff" },
    cliffMonths: { value: 12, quote: "over a four-year vesting schedule with a one-year cliff" },
    vestingFrequency: { value: "quarterly", quote: "Vesting is quarterly" },
    earlyExerciseAllowed: { value: false, quote: "The Option may not be exercised before it vests." },
    acceleration: { value: "discretionary", quote: "unvested shares may accelerate in the Administrator's sole discretion" },
    equityType: { value: "restricted_stock", quote: "18,000 shares of restricted stock" },
    planName: { value: "2024 Equity Incentive Plan", quote: "under the 2024 Equity Incentive Plan" },
    // The quote is real and verified, but it does not state $200,000.
    signOnBonus: { value: 200_000, quote: "annual base salary will be $185,000" },
    // Quote is real, but it is a start-date sentence, not an offer date.
    offerDate: { value: "2027-01-05", quote: "anticipated start date will be January 5, 2027" },
  };

  it("keeps only values whose verified quote states them", () => {
    const normalized = normalizeExtraction(raw, docs);
    const facts = normalized.facts;
    expect(facts.company.status).toBe("verified");
    expect(facts.baseSalary.value).toBe(185_000);
    expect(facts.bonusGuaranteed.value).toBe(false);
    expect(facts.optionCount.value).toBe(18_000);
    expect(facts.vestingYears.value).toBe(4);
    expect(facts.cliffMonths.value).toBe(12);
    expect(facts.vestingFrequency.value).toBe("quarterly");
    expect(facts.earlyExerciseAllowed.value).toBe(false);
    expect(facts.acceleration.value).toBe("discretionary");
    expect(facts.equityType.value).toBe("restricted_stock");
    expect(facts.planName.value).toBe("2024 Equity Incentive Plan");

    expect(facts.signOnBonus.value).toBeNull();
    expect(facts.signOnBonus.status).toBe("unverified");
    expect(normalized.issues.find((issue) => issue.field === "signOnBonus")?.code).toBe("value_unsupported");

    expect(facts.strikePrice.value).toBe(4.25);
    expect(normalized.issues.find((issue) => issue.field === "strikePrice")).toBeUndefined();

    // A real quote must also state the value it is attached to.
    expect(facts.offerDate.value).toBeNull();
    expect(normalized.issues.find((issue) => issue.field === "offerDate")?.code).toBe("value_unsupported");
  });

  it("reports checked, verified, and dropped counts without hiding value failures", () => {
    const normalized = normalizeExtraction(raw, docs);
    // 18 raw values carry a quote; every quote is verified verbatim in the documents.
    expect(normalized.quotesChecked).toBe(18);
    expect(normalized.quotesVerified).toBe(18);
    // Dropped: signOnBonus and offerDate (verified quotes that do not state those values).
    expect(normalized.quotesDropped).toBe(2);
    expect(normalized.issues).toHaveLength(2);
  });

  it("records malformed field entries instead of throwing", () => {
    const normalized = normalizeExtraction({ baseSalary: "185000", bonusGuaranteed: ["x"] }, docs);
    expect(normalized.issues.map((issue) => issue.code)).toEqual(["malformed_field", "malformed_field"]);
    expect(normalized.quotesChecked).toBe(0);
    expect(normalized.quotesDropped).toBe(2);
    expect(normalized.facts.baseSalary.status).toBe("unverified");
  });

  it("handles null and omitted fields as not stated", () => {
    const normalized = normalizeExtraction({ baseSalary: { value: null, quote: null }, company: { value: "  ", quote: "" } }, docs);
    expect(normalized.quotesChecked).toBe(0);
    expect(normalized.quotesDropped).toBe(0);
    expect(normalized.issues).toHaveLength(0);
    expect(normalized.facts.baseSalary.status).toBe("not_stated");
    expect(normalized.facts.company.status).toBe("not_stated");
  });
});
