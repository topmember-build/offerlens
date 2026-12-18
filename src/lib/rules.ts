import { computeVestedOptions, DEFAULT_CLIFF_MONTHS, DEFAULT_VESTING_YEARS } from "./equity";
import { fmtMonthCount, fmtMonths, fmtNumber, fmtUSD, trimFixed } from "./format";
import { findPatternQuote, type QuoteDocument } from "./quotes";
import type { OfferFacts, RuleHint, Severity, SourceRef, VerifiedField } from "./types";

function isVerified<T>(field: VerifiedField<T>): field is VerifiedField<T> & {
  value: T;
  quote: string;
  source: SourceRef;
} {
  return field.status === "verified" && field.value !== null && !!field.quote && !!field.source;
}

interface RuleSpec {
  ruleId: string;
  title: string;
  severity: Severity;
  patterns: RegExp[];
  field?: VerifiedField<unknown>;
  fallbackMeaning: string;
  fallbackAsk: string;
}

function groundedHint(spec: RuleSpec, docs: QuoteDocument[]): RuleHint | null {
  const patternMatch = spec.patterns.length > 0 ? findPatternQuote(docs, spec.patterns) : null;
  if (patternMatch) {
    return {
      ruleId: spec.ruleId,
      title: spec.title,
      severity: spec.severity,
      quote: patternMatch.quote,
      source: patternMatch.source,
      fallbackMeaning: spec.fallbackMeaning,
      fallbackAsk: spec.fallbackAsk,
    };
  }
  if (spec.field && isVerified(spec.field)) {
    return {
      ruleId: spec.ruleId,
      title: spec.title,
      severity: spec.severity,
      quote: spec.field.quote,
      source: spec.field.source,
      fallbackMeaning: spec.fallbackMeaning,
      fallbackAsk: spec.fallbackAsk,
    };
  }
  return null;
}

/**
 * Deterministic rule pack. These hits guarantee that high-value traps are
 * surfaced even if the analysis model fails or omits them. Every hit carries a
 * quote that is found in the source text (and, when it came from a model
 * extraction, already passed quote verification).
 */
export function buildRuleHints(facts: OfferFacts, docs: QuoteDocument[]): RuleHint[] {
  const hints: RuleHint[] = [];
  const add = (spec: RuleSpec) => {
    const hint = groundedHint(spec, docs);
    if (hint && hint.quote.length > 0 && hint.source.documentId.length > 0) hints.push(hint);
  };

  const optionCount = facts.optionCount.value;
  const strike = facts.strikePrice.value;
  const postTermDays = facts.postTerminationExerciseDays.value;
  const vestingYears = facts.vestingYears.value ?? DEFAULT_VESTING_YEARS;
  const cliffMonths = facts.cliffMonths.value ?? DEFAULT_CLIFF_MONTHS;
  const accel = facts.acceleration.value;
  const bonusPct = facts.targetBonusPercent.value;
  const repaymentMonths = facts.signOnRepaymentMonths.value;
  const signOnBonus = facts.signOnBonus.value;

  // 1. Short post-termination exercise window.
  if (postTermDays !== null && postTermDays > 0 && postTermDays <= 180) {
    const costPart =
      optionCount !== null && strike !== null
        ? ` Exercising the full grant would cost ${fmtUSD(optionCount * strike)} (${fmtUSD(strike, { cents: true })} strike × ${fmtNumber(optionCount, 0)} options).`
        : "";
    add({
      ruleId: "post_term_window",
      title:
        postTermDays === 90
          ? "Only 90 days to exercise after you leave"
          : `Only ${fmtNumber(postTermDays, 0)} days to exercise after you leave`,
      severity: "high",
      patterns: [
        /you may exercise the vested portion of the Option only during your Service and for \d+ days after your Service terminates for any reason other than death or disability\./i,
        /you may exercise the vested portion of the Option only during your Service and for [^.]*after your Service terminates[^.]*\./i,
      ],
      field: facts.postTerminationExerciseDays,
      fallbackMeaning: `After you leave, any vested options you do not exercise within ${fmtNumber(postTermDays, 0)} days expire.${costPart} You may not have the cash or time to exercise on that schedule.`,
      fallbackAsk:
        "Ask for a longer post-termination exercise window (12 months or more) or a cashless exercise option.",
    });
  }

  // 2. Acceleration is discretionary or absent.
  if (accel === "discretionary" || accel === "none") {
    add({
      ruleId: "discretionary_acceleration",
      title:
        accel === "none"
          ? "No acceleration promised if the company is acquired"
          : "Acceleration is discretionary, not automatic",
      severity: "high",
      patterns: [
        /In the event of a Corporate Transaction, the Administrator may, in its sole discretion, cause all or a portion of the unvested Option to vest and become exercisable\./i,
        /[^.]*Administrator may[^.]*accelerate[^.]*\./i,
      ],
      field: facts.acceleration,
      fallbackMeaning:
        accel === "none"
          ? "The documents do not promise any vesting acceleration if the company is acquired. Unvested options could expire in the deal unless the Board acts."
          : "If the company is acquired, the Administrator may choose whether to accelerate your unvested options. Nothing requires it to, so an acquisition could leave you with only the vested portion.",
      fallbackAsk:
        "Ask for double-trigger acceleration: 100% vesting if the company is acquired and your role is terminated or materially changed within 12 months.",
    });
  }

  // 3. Discretionary target bonus.
  if (bonusPct !== null && bonusPct > 0 && facts.bonusGuaranteed.value !== true) {
    const bonusExample =
      facts.baseSalary.value !== null
        ? ` At your ${fmtUSD(facts.baseSalary.value)} base, the ${trimFixed(bonusPct, 2)}% target is ${fmtUSD((facts.baseSalary.value * bonusPct) / 100)} — but it is not guaranteed.`
        : "";
    add({
      ruleId: "discretionary_bonus",
      title: "Target bonus is discretionary, not guaranteed",
      severity: "medium",
      patterns: [
        /Bonuses are discretionary and are not earned until paid\./i,
        /[^.]*bonus[^.]*discretionary[^.]*\./i,
      ],
      field: facts.bonusGuaranteed,
      fallbackMeaning: `Your ${trimFixed(bonusPct, 2)}% target bonus depends on Company and individual performance and is not earned until it is paid.${bonusExample}`,
      fallbackAsk:
        "Ask what bonus percentage was actually paid out over the last two years, and whether a minimum first-year bonus can be guaranteed.",
    });
  }

  // 4. Sign-on bonus clawback.
  if (repaymentMonths !== null && repaymentMonths > 0 && signOnBonus !== null) {
    add({
      ruleId: "sign_on_clawback",
      title: `Sign-on bonus must be repaid if you leave within ${fmtMonthCount(repaymentMonths)}`,
      severity: "medium",
      patterns: [
        /If you resign your employment for any reason within \d+ months of your start date, you must repay the full sign-on bonus within \d+ days\./i,
        /[^.]*If you resign[^.]*repay[^.]*sign-on bonus[^.]*\./i,
      ],
      field: facts.signOnRepaymentMonths,
      fallbackMeaning: `If you resign within ${fmtMonthCount(repaymentMonths)} of your start date, you must repay the full ${fmtUSD(signOnBonus)} sign-on bonus. That can make a ${fmtUSD(signOnBonus)} bonus feel like a loan if the role is not what you expected.`,
      fallbackAsk:
        "Ask for the sign-on bonus to be forgiven monthly over 12 months (pro-rata repayment) instead of a full clawback.",
    });
  }

  // 5. No early exercise.
  if (facts.earlyExerciseAllowed.value === false) {
    add({
      ruleId: "early_exercise",
      title: "No early exercise — so no 83(b) election up front",
      severity: "medium",
      patterns: [/The Option may not be exercised before it vests\./i],
      field: facts.earlyExerciseAllowed,
      fallbackMeaning:
        "You cannot exercise unvested options early, which rules out the usual 83(b) strategy. If the shares are worth much more by the time they vest, more of the gain may be taxed as ordinary income.",
      fallbackAsk:
        "Ask whether early exercise and an 83(b) election are allowed, or how the company helps employees cover the tax on vesting or exercise.",
    });
  }

  // 6. Cliff.
  if (cliffMonths > 0 && cliffMonths >= 6) {
    const vestedAtCliff =
      optionCount !== null ? computeVestedOptions(optionCount, cliffMonths, cliffMonths, vestingYears) : null;
    const cliffLine =
      vestedAtCliff !== null && optionCount !== null
        ? ` With ${fmtNumber(optionCount, 0)} options, you have 0 vested options one month before the cliff and ${fmtNumber(vestedAtCliff, 0)} on the cliff date.`
        : "";
    add({
      ruleId: "cliff",
      title: `${fmtMonths(cliffMonths)} cliff: leave early and you keep zero options`,
      severity: "medium",
      patterns: [
        /No portion of the Option will vest before the first anniversary of the Vesting Commencement Date \(the [^)]*\)\./i,
        /[^.]*cliff[^.]*vest[^.]*\./i,
      ],
      field: facts.cliffMonths,
      fallbackMeaning: `No options vest until the ${fmtMonths(cliffMonths)} Cliff.${cliffLine} If you leave or are let go before then, the equity portion of your offer is worth $0.`,
      fallbackAsk:
        "Ask whether the company will waive or shorten the cliff given your start date, or grant a signing award to replace equity you are forfeiting.",
    });
  }

  // 7. Grant still subject to Board approval.
  if (optionCount !== null) {
    const strikeText =
      strike !== null ? `the ${fmtUSD(strike, { cents: true })} exercise price` : "the exercise price";
    add({
      ruleId: "board_approval",
      title: "Grant is not final until the Board approves it",
      severity: "low",
      patterns: [
        /Subject to approval by the Company.s Board of Directors,[^.]*\./i,
        /Subject to (?:the )?(?:approval|consent) of the (?:Company.s )?Board of Directors[^.]*\./i,
      ],
      fallbackMeaning: `The offer says the option grant is subject to Board approval. Until the Board approves it, the ${fmtNumber(optionCount, 0)} options and ${strikeText} are not locked in.`,
      fallbackAsk:
        "Ask for the expected Board approval date and confirm in writing that the grant will be on the next agenda.",
    });
  }

  // 8. At-will employment.
  add({
    ruleId: "at_will",
    title: "At-will employment: either side can walk away",
    severity: "low",
    patterns: [
      /Your employment is at-will\. Either you or the Company may terminate your employment at any time, with or without cause or notice\./i,
      /[^.]*at-will[^.]*\.[^.]*terminate[^.]*\./i,
    ],
    fallbackMeaning:
      "Either you or the company can end employment at any time, with or without cause. The offer does not promise severance or notice.",
    fallbackAsk: "Ask whether the company offers severance or notice if it ends your employment without cause.",
  });

  // 9. Refresh grants are not guaranteed.
  add({
    ruleId: "refresh_not_guaranteed",
    title: "Future equity refreshes are not guaranteed",
    severity: "low",
    patterns: [
      /The Company expects to recommend that you receive additional equity awards in the future, but such awards are not guaranteed[^.]*\./i,
      /[^.]*(?:future|additional|refresh)[^.]*equity[^.]*not guaranteed[^.]*\./i,
    ],
    fallbackMeaning:
      "The company may recommend future equity awards, but they are discretionary and not guaranteed. Your only committed equity is this initial grant.",
    fallbackAsk:
      "Ask how refresh grants are typically sized, when you would first be eligible, and what triggers them.",
  });

  return hints;
}

export function buildFallbackSummary(facts: OfferFacts): string {
  const parts: string[] = [];
  const company = facts.company.value ?? "The company";
  const title = facts.title.value;
  if (title) parts.push(`${company} is offering you the ${title} role`);
  else parts.push(`${company} has made you an offer`);
  if (facts.baseSalary.value !== null) parts.push(`with a ${fmtUSD(facts.baseSalary.value)} base salary`);
  const dealBits: string[] = [];
  if (facts.optionCount.value !== null) {
    dealBits.push(`${fmtNumber(facts.optionCount.value, 0)} stock options`);
    if (facts.strikePrice.value !== null) {
      dealBits.push(`at a ${fmtUSD(facts.strikePrice.value, { cents: true })} strike`);
    }
  }
  if (facts.targetBonusPercent.value !== null && facts.bonusGuaranteed.value !== true) {
    dealBits.push(`a ${trimFixed(facts.targetBonusPercent.value, 2)}% discretionary bonus target`);
  }
  if (dealBits.length > 0) parts.push(`plus ${dealBits.join(", ")}`);
  const first = `${parts.join(" ")}.`;
  const second =
    "The verified term sheet, quoted clauses, and equity math below show what is actually in the documents and what is worth clarifying before you sign.";
  return `${first} ${second}`;
}

export function buildFallbackQuestions(facts: OfferFacts): string[] {
  const questions: string[] = [];
  if (facts.fullyDilutedShares.value === null) {
    questions.push(
      "Can you share the current fully diluted share count and the most recent 409A valuation so I can understand what percentage of the company my options represent?",
    );
  } else {
    questions.push("Can you confirm the current fully diluted share count and the most recent 409A valuation?");
  }
  if (facts.targetBonusPercent.value !== null && facts.bonusGuaranteed.value !== true) {
    questions.push(
      `What bonus percentage was actually paid out over the last two years, and what would I need to achieve to earn the full ${trimFixed(facts.targetBonusPercent.value, 2)}% target?`,
    );
  }
  if (facts.signOnRepaymentMonths.value !== null) {
    questions.push(
      "If the company ends my employment without cause during the first year, would the sign-on bonus repayment obligation be waived?",
    );
  }
  if (facts.postTerminationExerciseDays.value !== null && facts.postTerminationExerciseDays.value <= 180) {
    questions.push(
      `Can the ${fmtNumber(facts.postTerminationExerciseDays.value, 0)}-day post-termination exercise window be extended to 12 months, or is a cashless exercise option available?`,
    );
  }
  if (facts.acceleration.value === "discretionary" || facts.acceleration.value === "none") {
    questions.push(
      "Will you add double-trigger acceleration so that 100% of my unvested options vest if the company is acquired and my role is terminated or materially changed within 12 months?",
    );
  }
  if (facts.earlyExerciseAllowed.value === false) {
    questions.push(
      "Is early exercise unavailable to all employees, and does the company offer any tax assistance or a path to an 83(b) election?",
    );
  }
  if (facts.optionCount.value !== null) {
    questions.push("What was the preferred share price and liquidation preference in the most recent financing round?");
  }
  questions.push(
    "How are future equity refresh grants sized and timed, and what did typical refreshes look like for engineers at my level last year?",
  );
  questions.push(
    "What severance or notice, if any, does the company provide if it ends employment without cause, given the at-will arrangement?",
  );
  if (facts.optionCount.value !== null && facts.optionExpirationYears.value !== null) {
    questions.push(
      `Does the ${fmtNumber(facts.optionCount.value, 0)}-option grant qualify as an incentive stock option, and what portion might be treated as a nonstatutory option?`,
    );
  }
  return questions.slice(0, 10);
}
