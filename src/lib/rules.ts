import { computeVestedOptions } from "./equity";
import { fmtMonthCount, fmtMonths, fmtNumber, fmtUSD, trimFixed } from "./format";
import { MAX_QUESTION_COUNT, MIN_QUESTION_COUNT } from "./limits";
import { findPatternQuote, type QuoteDocument } from "./quotes";
import type { OfferFacts, RuleHint, Severity, SourceRef, VerifiedField } from "./types";

function isVerified<T>(field: VerifiedField<T>): field is VerifiedField<T> & {
  value: T;
  quote: string;
  source: SourceRef;
} {
  return field.status === "verified" && field.value !== null && !!field.quote && !!field.source;
}

function fromField(field: VerifiedField<unknown>): { quote: string; source: SourceRef } | null {
  return isVerified(field) ? { quote: field.quote, source: field.source } : null;
}

function sameGrounded(
  patternMatch: { quote: string; source: SourceRef } | null,
  field: VerifiedField<unknown>,
): { quote: string; source: SourceRef } | null {
  return patternMatch ?? fromField(field);
}

interface HintDraft {
  ruleId: string;
  title: string;
  severity: Severity;
  quote: string;
  source: SourceRef;
  fallbackMeaning: string;
  fallbackAsk: string;
}

/**
 * Deterministic rule pack. Each rule first looks for its clause pattern in the
 * document text on its own, so a trap is still surfaced if the extraction
 * model missed the field. If no pattern matches, a verified extracted field
 * with a verified quote may ground it. Every hint carries a quote confirmed in
 * the source text; patterns and quotes both go through the same verifier.
 */
export function buildRuleHints(facts: OfferFacts, docs: QuoteDocument[]): RuleHint[] {
  const hints: HintDraft[] = [];
  const add = (hint: HintDraft) => {
    if (hint.quote.length === 0 || hint.source.documentId.length === 0) return;
    if (hints.some((existing) => existing.ruleId === hint.ruleId)) return;
    hints.push(hint);
  };

  const equityType = facts.equityType.value;
  const optionLike = equityType === null || equityType === "options";
  const units = optionLike
    ? "options"
    : equityType === "rsu"
      ? "RSUs"
      : equityType === "restricted_stock"
        ? "restricted shares"
        : "equity units";

  const optionCount = facts.optionCount.value;
  const strike = facts.strikePrice.value;
  const postTermDays = facts.postTerminationExerciseDays.value;
  const vestingYears = facts.vestingYears.value;
  const cliffMonths = facts.cliffMonths.value;
  const accel = facts.acceleration.value;
  const bonusPct = facts.targetBonusPercent.value;
  const repaymentMonths = facts.signOnRepaymentMonths.value;
  const signOnBonus = facts.signOnBonus.value;

  // 1. Short post-termination exercise window (option grants only).
  if (optionLike) {
    const postMatch = findPatternQuote(docs, [
      /you may exercise the vested portion of the Option only during your Service and for \d+ days after your Service terminates for any reason other than death or disability\./i,
      /you may exercise the vested portion of the Option only during your Service and for [^.]*after your Service terminates[^.]*\./i,
    ]);
    let days = postTermDays;
    if (days === null && postMatch) {
      const parsed = /(\d+)\s*days?/i.exec(postMatch.quote);
      if (parsed) days = Number(parsed[1]);
    }
    const grounded = postMatch ?? fromField(facts.postTerminationExerciseDays);
    if (days !== null && days > 0 && days <= 180 && grounded) {
      const costPart =
        optionCount !== null && strike !== null
          ? ` Exercising the full grant would cost ${fmtUSD(optionCount * strike)} (${fmtUSD(strike, { cents: true })} strike × ${fmtNumber(optionCount, 0)} options).`
          : "";
      add({
        ruleId: "post_term_window",
        title:
          days === 90
            ? "Only 90 days to exercise after you leave"
            : `Only ${fmtNumber(days, 0)} days to exercise after you leave`,
        severity: "high",
        quote: grounded.quote,
        source: grounded.source,
        fallbackMeaning: `After you leave, any vested ${units} you do not exercise within ${fmtNumber(days, 0)} days expire.${costPart} You may not have the cash or time to exercise on that schedule.`,
        fallbackAsk:
          "Ask for a longer post-termination exercise window (12 months or more) or a cashless exercise option.",
      });
    }
  }

  // 2. Acceleration is discretionary or absent.
  const accelMatch = findPatternQuote(docs, [
    /In the event of a Corporate Transaction, the Administrator may, in its sole discretion, cause all or a portion of the unvested Option to vest and become exercisable\./i,
    /[^.]*(?:Corporate Transaction|change of control|acquisition|merger)[^.]*Administrator may[^.]*accelerat[^.]*\./i,
    /[^.]*Administrator may[^.]*accelerat[^.]*(?:Corporate Transaction|change of control|acquisition|merger)[^.]*\./i,
  ]);
  let accelValue = accel;
  if (accelValue === null && accelMatch) accelValue = "discretionary";
  if (accelValue === "discretionary" || accelValue === "none") {
    const grounded = sameGrounded(accelMatch, facts.acceleration);
    if (grounded) {
      add({
        ruleId: "discretionary_acceleration",
        title:
          accelValue === "none"
            ? "No acceleration promised if the company is acquired"
            : "Acceleration is discretionary, not automatic",
        severity: "high",
        quote: grounded.quote,
        source: grounded.source,
        fallbackMeaning:
          accelValue === "none"
            ? `The documents do not promise any vesting acceleration if the company is acquired. Unvested ${units} could expire in the deal unless the Board acts.`
            : `If the company is acquired, the Administrator may choose whether to accelerate your unvested ${units}. Nothing requires it to, so an acquisition could leave you with only the vested portion.`,
        fallbackAsk:
          "Ask for double-trigger acceleration: 100% vesting if the company is acquired and your role is terminated or materially changed within 12 months.",
      });
    }
  }
  // Fallback when a grant is verified but acceleration is never addressed.
  if (
    accel === null &&
    !hints.some((hint) => hint.ruleId === "discretionary_acceleration") &&
    optionCount !== null &&
    optionCount > 0
  ) {
    const grounded = fromField(facts.optionCount);
    if (grounded) {
      add({
        ruleId: "no_acceleration",
        title: "No change-of-control acceleration promised",
        severity: "medium",
        quote: grounded.quote,
        source: grounded.source,
        fallbackMeaning: `The offer packet grants ${fmtNumber(optionCount, 0)} ${units} but does not mention any vesting acceleration if the company is acquired or your role ends. Unvested ${units} could be lost in a sale unless the plan or a separate agreement says otherwise.`,
        fallbackAsk:
          "Ask whether the grant includes double-trigger acceleration, and request it in writing if the plan is silent.",
      });
    }
  }

  // 3. Discretionary target bonus.
  const bonusMatch = findPatternQuote(docs, [
    /Bonuses are discretionary and are not earned until paid\./i,
    /[^.]*bonus[^.]*discretionary[^.]*\./i,
  ]);
  let bonusValue = bonusPct;
  if (bonusValue === null && bonusMatch) {
    const parsed = /(\d+(?:\.\d+)?)\s*%/.exec(bonusMatch.quote);
    if (parsed) bonusValue = Number(parsed[1]);
  }
  if (facts.bonusGuaranteed.value !== true && (bonusValue !== null || bonusMatch)) {
    const grounded =
      bonusMatch ?? fromField(facts.bonusGuaranteed) ?? fromField(facts.targetBonusPercent);
    if (grounded) {
      const pctText = bonusValue !== null ? `${trimFixed(bonusValue, 2)}% ` : "";
      const bonusExample =
        bonusValue !== null && facts.baseSalary.value !== null
          ? ` At your ${fmtUSD(facts.baseSalary.value)} base, the ${trimFixed(bonusValue, 2)}% target is ${fmtUSD((facts.baseSalary.value * bonusValue) / 100)}, but it is not guaranteed.`
          : "";
      add({
        ruleId: "discretionary_bonus",
        title: "Target bonus is discretionary, not guaranteed",
        severity: "medium",
        quote: grounded.quote,
        source: grounded.source,
        fallbackMeaning: `Your ${pctText}target bonus depends on Company and individual performance and is not earned until it is paid.${bonusExample}`,
        fallbackAsk:
          "Ask what bonus percentage was actually paid out over the last two years, and whether a minimum first-year bonus can be guaranteed.",
      });
    }
  }

  // 4. Sign-on bonus clawback.
  const clawMatch = findPatternQuote(docs, [
    /If you resign your employment for any reason within \d+ months of your start date, you must repay the full sign-on bonus within \d+ days\./i,
    /[^.]*If you resign[^.]*repay[^.]*sign-on bonus[^.]*\./i,
  ]);
  let clawMonths = repaymentMonths;
  if (clawMonths === null && clawMatch) {
    const parsed = /within\s+(\d+)\s+months/i.exec(clawMatch.quote);
    if (parsed) clawMonths = Number(parsed[1]);
  }
  if (clawMonths !== null && clawMonths > 0) {
    const grounded = clawMatch ?? fromField(facts.signOnRepaymentMonths);
    if (grounded) {
      const full = /full/i.test(grounded.quote);
      const bonusText = signOnBonus !== null ? fmtUSD(signOnBonus) : "sign-on bonus";
      add({
        ruleId: "sign_on_clawback",
        title: `Sign-on bonus must be repaid if you leave within ${fmtMonthCount(clawMonths)}`,
        severity: "medium",
        quote: grounded.quote,
        source: grounded.source,
        fallbackMeaning: `If you resign within ${fmtMonthCount(clawMonths)} of your start date, you must repay ${full ? "the full " : "the "}${bonusText}${full ? "" : " sign-on bonus"}. That can make the bonus feel like a loan if the role is not what you expected.`,
        fallbackAsk: full
          ? "Ask for the sign-on bonus to be forgiven monthly over 12 months (pro-rata repayment) instead of a full clawback."
          : "Ask whether the repayment obligation is waived if the company ends your employment without cause.",
      });
    }
  }

  // 5. No early exercise (option grants only).
  if (optionLike && facts.earlyExerciseAllowed.value !== true) {
    const earlyMatch = findPatternQuote(docs, [/The Option may not be exercised before it vests\./i]);
    const grounded = earlyMatch ?? fromField(facts.earlyExerciseAllowed);
    if (grounded) {
      add({
        ruleId: "early_exercise",
        title: "No early exercise, so no 83(b) election up front",
        severity: "medium",
        quote: grounded.quote,
        source: grounded.source,
        fallbackMeaning:
          "You cannot exercise unvested options early, which rules out the usual 83(b) strategy. If the shares are worth much more by the time they vest, more of the gain may be taxed as ordinary income.",
        fallbackAsk:
          "Ask whether early exercise and an 83(b) election are allowed, or how the company helps employees cover the tax on vesting or exercise.",
      });
    }
  }

  // 6. Cliff.
  const cliffMatch = findPatternQuote(docs, [
    /No portion of the Option will vest before the first anniversary of the Vesting Commencement Date \(the [^)]*\)\./i,
    /[^.]*(?<!no )(?<!without )(?<!no vesting )\bcliff\b[^.]*\./i,
  ]);
  let cliffValue = cliffMonths;
  if (cliffValue === null && cliffMatch) {
    if (/first anniversary|one[- ]year|12[- ]month/i.test(cliffMatch.quote)) cliffValue = 12;
    else {
      const parsed = /(\d+)[- ]month/i.exec(cliffMatch.quote);
      if (parsed) cliffValue = Number(parsed[1]);
    }
  }
  if (cliffValue !== null && cliffValue >= 6) {
    const grounded = cliffMatch ?? fromField(facts.cliffMonths);
    if (grounded) {
      const cliffVested =
        optionCount !== null && vestingYears !== null
          ? computeVestedOptions(optionCount, cliffValue, cliffValue, vestingYears, facts.vestingFrequency.value)
          : null;
      const cliffLine =
        cliffVested !== null && optionCount !== null
          ? ` With ${fmtNumber(optionCount, 0)} ${units}, you have 0 vested ${units} one month before the cliff and ${fmtNumber(cliffVested, 0)} on the cliff date.`
          : "";
      add({
        ruleId: "cliff",
        title: `${fmtMonths(cliffValue)} cliff: leave early and you keep zero ${units}`,
        severity: "medium",
        quote: grounded.quote,
        source: grounded.source,
        fallbackMeaning: `No ${units} vest until the ${fmtMonths(cliffValue)} Cliff.${cliffLine} If you leave or are let go before then, the equity portion of your offer is worth $0.`,
        fallbackAsk:
          "Ask whether the company will waive or shorten the cliff given your start date, or grant a signing award to replace equity you are forfeiting.",
      });
    }
  }

  // 7. Grant still subject to Board approval.
  const boardMatch = findPatternQuote(docs, [
    /Subject to approval by the Company.s Board of Directors,[^.]*\./i,
    /Subject to (?:the )?(?:approval|consent) of the (?:Company.s )?Board of Directors[^.]*\./i,
  ]);
  if (boardMatch || (optionCount !== null && optionCount > 0)) {
    const grounded = boardMatch ?? fromField(facts.optionCount);
    if (grounded) {
      const grantText = optionCount !== null ? `the ${fmtNumber(optionCount, 0)} ${units}` : "the equity grant";
      const strikeText =
        optionLike && strike !== null ? ` and the ${fmtUSD(strike, { cents: true })} exercise price` : "";
      add({
        ruleId: "board_approval",
        title: "Grant is not final until the Board approves it",
        severity: "low",
        quote: grounded.quote,
        source: grounded.source,
        fallbackMeaning: `The offer says the grant is subject to Board approval. Until the Board approves it, ${grantText}${strikeText} are not locked in.`,
        fallbackAsk:
          "Ask for the expected Board approval date and confirm in writing that the grant will be on the next agenda.",
      });
    }
  }

  // 8. At-will employment.
  const atWillMatch = findPatternQuote(docs, [
    /Your employment is at-will\. Either you or the Company may terminate your employment at any time, with or without cause or notice\./i,
    /[^.]*at-will[^.]*\.[^.]*terminate[^.]*\./i,
  ]);
  if (atWillMatch) {
    add({
      ruleId: "at_will",
      title: "At-will employment: either side can walk away",
      severity: "low",
      quote: atWillMatch.quote,
      source: atWillMatch.source,
      fallbackMeaning:
        "Either you or the company can end employment at any time, with or without cause. The offer does not promise severance or notice.",
      fallbackAsk: "Ask whether the company offers severance or notice if it ends your employment without cause.",
    });
  }

  // 9. Refresh grants are not guaranteed.
  const refreshMatch = findPatternQuote(docs, [
    /The Company expects to recommend that you receive additional equity awards in the future, but such awards are not guaranteed[^.]*\./i,
    /[^.]*(?:future|additional|refresh)[^.]*equity[^.]*not guaranteed[^.]*\./i,
  ]);
  if (refreshMatch) {
    add({
      ruleId: "refresh_not_guaranteed",
      title: "Future equity refreshes are not guaranteed",
      severity: "low",
      quote: refreshMatch.quote,
      source: refreshMatch.source,
      fallbackMeaning:
        "The company may recommend future equity awards, but they are discretionary and not guaranteed. Your only committed equity is this initial grant.",
      fallbackAsk:
        "Ask how refresh grants are typically sized, when you would first be eligible, and what triggers them.",
    });
  }

  return hints.map((hint) => ({ ...hint }));
}

export function buildFallbackSummary(facts: OfferFacts): string {
  const parts: string[] = [];
  const company = facts.company.value ?? "The company";
  const title = facts.title.value;
  if (title) parts.push(`${company} is offering you the ${title} role`);
  else parts.push(`${company} has made you an offer`);
  if (facts.baseSalary.value !== null) parts.push(`with a ${fmtUSD(facts.baseSalary.value)} base salary`);

  const equityType = facts.equityType.value;
  const optionLike = equityType === null || equityType === "options";
  const units = optionLike
    ? "stock options"
    : equityType === "rsu"
      ? "RSUs"
      : equityType === "restricted_stock"
        ? "restricted shares"
        : "equity units";

  const dealBits: string[] = [];
  if (facts.optionCount.value !== null) {
    dealBits.push(`${fmtNumber(facts.optionCount.value, 0)} ${units}`);
    if (optionLike && facts.strikePrice.value !== null) {
      dealBits.push(`at a ${fmtUSD(facts.strikePrice.value, { cents: true })} strike`);
    }
  }
  if (facts.targetBonusPercent.value !== null) {
    const pct = trimFixed(facts.targetBonusPercent.value, 2);
    if (facts.bonusGuaranteed.value === true) dealBits.push(`a ${pct}% guaranteed bonus target`);
    else dealBits.push(`a ${pct}% discretionary bonus target`);
  }
  if (dealBits.length > 0) parts.push(`plus ${dealBits.join(", ")}`);
  const first = `${parts.join(" ")}.`;
  const second =
    "The verified term sheet, quoted clauses, and equity math below show what is actually in the documents and what is worth clarifying before you sign.";
  return `${first} ${second}`;
}

export function buildFallbackQuestions(facts: OfferFacts): string[] {
  const questions: string[] = [];
  const equityType = facts.equityType.value;
  const optionLike = equityType === null || equityType === "options";

  if (facts.fullyDilutedShares.value === null) {
    questions.push(
      "Can you share the current fully diluted share count and the most recent 409A valuation so I can understand what percentage of the company my equity represents?",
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
  if (
    optionLike &&
    facts.postTerminationExerciseDays.value !== null &&
    facts.postTerminationExerciseDays.value <= 180
  ) {
    questions.push(
      `Can the ${fmtNumber(facts.postTerminationExerciseDays.value, 0)}-day post-termination exercise window be extended to 12 months, or is a cashless exercise option available?`,
    );
  }
  if (facts.acceleration.value === "discretionary" || facts.acceleration.value === "none") {
    questions.push(
      "Will you add double-trigger acceleration so that 100% of my unvested equity vests if the company is acquired and my role is terminated or materially changed within 12 months?",
    );
  }
  if (optionLike && facts.earlyExerciseAllowed.value === false) {
    questions.push(
      "Is early exercise unavailable to all employees, and does the company offer any tax assistance or a path to an 83(b) election?",
    );
  }
  if (optionLike && facts.optionCount.value !== null) {
    questions.push("What was the preferred share price and liquidation preference in the most recent financing round?");
  }
  questions.push(
    "How are future equity refresh grants sized and timed, and what did typical refreshes look like for engineers at my level last year?",
  );
  questions.push(
    "What severance or notice, if any, does the company provide if it ends employment without cause, given the at-will arrangement?",
  );
  if (optionLike && facts.optionCount.value !== null && facts.optionExpirationYears.value !== null) {
    questions.push(
      `Does the ${fmtNumber(facts.optionCount.value, 0)}-option grant qualify as an incentive stock option, and what portion might be treated as a nonstatutory option?`,
    );
  }
  if (!optionLike && facts.optionCount.value !== null) {
    questions.push(
      `How are the ${fmtNumber(facts.optionCount.value, 0)} ${equityType === "rsu" ? "RSUs" : "restricted shares"} taxed at vesting, and can shares be withheld to cover withholding taxes?`,
    );
  }

  // Guarantee a useful minimum while keeping every question packet-specific.
  const padding = [
    "When is the next Board meeting expected to approve this grant, and will I receive a signed grant notice afterward?",
    "What documents should I review before signing, such as the equity plan and any change-of-control or severance policy?",
    "Who is my main contact for equity questions after I sign, and where can I see my grant in the equity portal?",
    "Are there any other material terms in the offer packet that are not summarized in the offer letter?",
  ];
  for (const question of padding) {
    if (questions.length >= MIN_QUESTION_COUNT) break;
    if (!questions.includes(question)) questions.push(question);
  }
  return questions.slice(0, MAX_QUESTION_COUNT);
}
