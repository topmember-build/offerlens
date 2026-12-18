import { describe, expect, it } from "vitest";
import { emptyFacts } from "../extract";
import type { QuoteDocument } from "../quotes";
import { buildFallbackQuestions, buildFallbackSummary, buildRuleHints } from "../rules";
import type { FactKey, OfferFacts, VerifiedField } from "../types";

const docs: QuoteDocument[] = [
  {
    id: "doc-1",
    name: "offer-letter.pdf",
    pages: [
      "On behalf of Kestrel Works, Inc., we are delighted to offer you the position of Senior Software Engineer. Your anticipated start date will be January 5, 2027. You will receive an annual base salary of $185,000, payable in accordance with the Company’s standard payroll schedule. You will be eligible for an annual target bonus of 10% of your base salary, based on Company and individual performance. Bonuses are discretionary and are not earned until paid.",
      "You will receive a one-time sign-on bonus of $15,000, payable with your first paycheck. If you resign your employment for any reason within 12 months of your start date, you must repay the full sign-on bonus within 30 days. Subject to approval by the Company’s Board of Directors, the Company will grant you an option to purchase 18,000 shares of the Company’s Common Stock under the Company’s 2024 Equity Incentive Plan (the “Plan”). The exercise price will be $4.25 per share, which the Board has determined equals the fair market value of the Common Stock on the grant date. Your employment is at-will. Either you or the Company may terminate your employment at any time, with or without cause or notice.",
    ],
  },
  {
    id: "doc-2",
    name: "option-grant.pdf",
    pages: [
      "No portion of the Option will vest before the first anniversary of the Vesting Commencement Date (the “Cliff”). On the first anniversary of the Vesting Commencement Date, 25% of the Option Shares (4,500 shares) will vest. The Option may not be exercised before it vests. Unless the Administrator determines otherwise, you may exercise the vested portion of the Option only during your Service and for 90 days after your Service terminates for any reason other than death or disability.",
      "In the event of a Corporate Transaction, the Administrator may, in its sole discretion, cause all or a portion of the unvested Option to vest and become exercisable. Acceleration is not automatic and requires action by the Administrator.",
    ],
  },
];

function verified<T>(value: T, quote: string, documentId: "doc-1" | "doc-2" = "doc-1", page = 1): VerifiedField<T> {
  return {
    value,
    status: "verified",
    quote,
    source: { documentId, documentName: documentId === "doc-1" ? "offer-letter.pdf" : "option-grant.pdf", page },
  };
}

function sampleFacts(): OfferFacts {
  const facts = emptyFacts();
  const fields = facts as unknown as Record<FactKey, VerifiedField<unknown>>;
  fields.company = verified("Kestrel Works, Inc.", "On behalf of Kestrel Works, Inc. (the “Company”), I am delighted to offer you the position of Senior Software Engineer");
  fields.baseSalary = verified(185_000, "You will receive an annual base salary of $185,000, payable in accordance with the Company’s standard payroll schedule.");
  fields.targetBonusPercent = verified(10, "You will be eligible for an annual target bonus of 10% of your base salary, based on Company and individual performance.");
  fields.bonusGuaranteed = verified(false, "Bonuses are discretionary and are not earned until paid.");
  fields.signOnBonus = verified(15_000, "You will receive a one-time sign-on bonus of $15,000, payable with your first paycheck.");
  fields.signOnRepaymentMonths = verified(12, "If you resign your employment for any reason within 12 months of your start date, you must repay the full sign-on bonus within 30 days.");
  fields.optionCount = verified(18_000, "the Company will grant you an option to purchase 18,000 shares of the Company’s Common Stock", "doc-1", 2);
  fields.strikePrice = verified(4.25, "The exercise price will be $4.25 per share", "doc-1", 2);
  fields.vestingYears = verified(4, "will vest in 36 equal monthly installments of 375 shares", "doc-2", 2);
  fields.cliffMonths = verified(12, "No portion of the Option will vest before the first anniversary of the Vesting Commencement Date (the “Cliff”).", "doc-2", 1);
  fields.postTerminationExerciseDays = verified(90, "you may exercise the vested portion of the Option only during your Service and for 90 days after your Service terminates for any reason other than death or disability.", "doc-2", 1);
  fields.earlyExerciseAllowed = verified(false, "The Option may not be exercised before it vests.", "doc-2", 1);
  fields.acceleration = verified("discretionary", "In the event of a Corporate Transaction, the Administrator may, in its sole discretion, cause all or a portion of the unvested Option to vest and become exercisable.", "doc-2", 2);
  return facts;
}

describe("buildRuleHints", () => {
  it("surfaces every deterministic rule hinted by the sample facts, each with a verified source", () => {
    const hints = buildRuleHints(sampleFacts(), docs);
    const ids = hints.map((hint) => hint.ruleId);
    expect(ids).toEqual([
      "post_term_window",
      "discretionary_acceleration",
      "discretionary_bonus",
      "sign_on_clawback",
      "early_exercise",
      "cliff",
      "board_approval",
      "at_will",
    ]);
    for (const hint of hints) {
      expect(hint.quote.length).toBeGreaterThan(10);
      expect(hint.source.documentId).toMatch(/^doc-[12]$/);
      expect(hint.source.page).toBeGreaterThanOrEqual(1);
      expect(["high", "medium", "low"]).toContain(hint.severity);
      expect(hint.fallbackMeaning.length).toBeGreaterThan(40);
      expect(hint.fallbackAsk.length).toBeGreaterThan(20);
    }

    const byId = Object.fromEntries(hints.map((hint) => [hint.ruleId, hint]));
    expect(byId.post_term_window.title).toBe("Only 90 days to exercise after you leave");
    expect(byId.post_term_window.severity).toBe("high");
    expect(byId.post_term_window.fallbackMeaning).toContain("$76,500");
    expect(byId.post_term_window.fallbackMeaning).toContain("$4.25 strike × 18,000 options");
    expect(byId.post_term_window.source).toMatchObject({ documentId: "doc-2", page: 1 });

    expect(byId.discretionary_acceleration.title).toBe("Acceleration is discretionary, not automatic");
    expect(byId.discretionary_acceleration.severity).toBe("high");
    expect(byId.discretionary_acceleration.source).toMatchObject({ documentId: "doc-2", page: 2 });

    expect(byId.discretionary_bonus.fallbackMeaning).toContain("$18,500");
    expect(byId.sign_on_clawback.title).toBe("Sign-on bonus must be repaid if you leave within 12 months");
    expect(byId.early_exercise.title).toBe("No early exercise — so no 83(b) election up front");
    expect(byId.cliff.fallbackMeaning).toContain("0 vested options one month before the cliff and 4,500 on the cliff date");
    expect(byId.board_approval.quote).toContain("Subject to approval by the Company");
    expect(byId.board_approval.quote).toContain("the “Plan”).");
    expect(byId.at_will.quote).toContain("Your employment is at-will.");
  });

  it("omits a rule when neither a pattern nor a verified field can ground it", () => {
    const facts = emptyFacts();
    const fields = facts as unknown as Record<FactKey, VerifiedField<unknown>>;
    // Value present in the field but no verified quote/source: must not be used.
    fields.acceleration = { value: "discretionary", status: "not_stated", quote: null, source: null };
    const plainDocs: QuoteDocument[] = [{ id: "doc-1", name: "plain.pdf", pages: ["You will receive a base salary of $100,000. The Company may change its policies at any time."] }];
    const hints = buildRuleHints(facts, plainDocs);
    expect(hints.map((hint) => hint.ruleId)).not.toContain("discretionary_acceleration");
    expect(hints).toHaveLength(0);
  });

  it("does not treat a guaranteed bonus as a discretionary bonus flag", () => {
    const facts = sampleFacts();
    (facts as unknown as Record<FactKey, VerifiedField<unknown>>).bonusGuaranteed = verified(true, "Bonuses are discretionary and are not earned until paid.");
    const hints = buildRuleHints(facts, docs);
    expect(hints.map((hint) => hint.ruleId)).not.toContain("discretionary_bonus");
  });

  it("returns no hints for an empty packet and no documents", () => {
    expect(buildRuleHints(emptyFacts(), [])).toEqual([]);
  });
});

describe("deterministic fallback copy", () => {
  it("summarises verified facts without inventing anything", () => {
    const summary = buildFallbackSummary(sampleFacts());
    expect(summary).toContain("Kestrel Works, Inc.");
    expect(summary).toContain("$185,000 base salary");
    expect(summary).toContain("18,000 stock options");
    expect(summary).toContain("$4.25 strike");
    expect(summary).toContain("10% discretionary bonus target");
  });

  it("builds specific recruiter questions tied to the packet's terms", () => {
    const questions = buildFallbackQuestions(sampleFacts());
    expect(questions.length).toBeGreaterThanOrEqual(8);
    expect(questions.length).toBeLessThanOrEqual(10);
    const joined = questions.join("\n");
    expect(joined).toContain("fully diluted share count");
    expect(joined).toContain("90-day post-termination exercise window");
    expect(joined).toContain("double-trigger acceleration");
    expect(joined).toContain("early exercise");
    expect(joined).toContain("sign-on bonus repayment");
    expect(joined).toContain("bonus percentage was actually paid out");
  });
});
