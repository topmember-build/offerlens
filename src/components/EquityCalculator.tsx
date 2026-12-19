"use client";

import { Calculator, RotateCcw, TrendingUp } from "lucide-react";
import { useMemo, useState } from "react";
import { equityTypeLabel, equityUnitLabel, strikeAppliesTo } from "@/lib/context";
import { computeEquityScenario, computeVestedOptions, DEFAULT_CLIFF_MONTHS, DEFAULT_VESTING_YEARS } from "@/lib/equity";
import { fmtDateISO, fmtNumber, fmtUSD, trimFixed } from "@/lib/format";
import type { AnalysisResult } from "@/lib/types";
import { Eyebrow } from "./ui";

const EXIT_PRESETS = [100_000_000, 250_000_000, 500_000_000, 1_000_000_000, 2_000_000_000];

function fmtPct(pct: number): string {
  if (!Number.isFinite(pct) || pct <= 0) return "0%";
  if (pct >= 1) return `${trimFixed(pct, 2)}%`;
  if (pct >= 0.001) return `${trimFixed(pct, 4)}%`;
  return `${pct.toPrecision(2)}%`;
}

function parseWholeNumber(text: string): number {
  const digits = text.replace(/\D/g, "");
  if (!digits) return 0;
  const value = Number(digits);
  return Number.isFinite(value) ? value : 0;
}

function monthsSinceDate(iso: string | null): number | null {
  if (!iso) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return null;
  const start = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (Number.isNaN(start.getTime())) return null;
  const now = new Date();
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  if (start > today) return 0;
  let months = (today.getUTCFullYear() - start.getUTCFullYear()) * 12 + (today.getUTCMonth() - start.getUTCMonth());
  if (today.getUTCDate() < start.getUTCDate()) months -= 1;
  return Math.max(0, months);
}

function Tile({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "default" | "good" | "muted" }) {
  return (
    <div className="rounded-xl border border-line bg-card px-4 py-3.5">
      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-faint">{label}</p>
      <p
        className={
          tone === "good"
            ? "mt-1 text-[1.35rem] font-semibold leading-tight tracking-tight text-verify tabular"
            : tone === "muted"
              ? "mt-1 text-[1.35rem] font-semibold leading-tight tracking-tight text-ink-faint tabular"
              : "mt-1 text-[1.35rem] font-semibold leading-tight tracking-tight text-ink tabular"
        }
      >
        {value}
      </p>
      {sub ? <p className="mt-1 text-xs leading-snug text-ink-faint">{sub}</p> : null}
    </div>
  );
}

export function EquityCalculator({ result }: { result: AnalysisResult }) {
  const { facts, sampleAssumptions } = result;
  const optionCount = facts.optionCount.value;
  const baseSalary = facts.baseSalary.value;
  const equityType = facts.equityType.value;
  const optionLike = strikeAppliesTo(equityType);
  const units =
    equityType === null
      ? optionCount === 1
        ? "option"
        : "options"
      : equityUnitLabel(equityType, optionCount ?? undefined);
  const typeLabel = equityTypeLabel(equityType);

  const rawYears = facts.vestingYears.value;
  const rawCliff = facts.cliffMonths.value;
  const yearsDefaulted = rawYears === null || !Number.isFinite(rawYears) || rawYears <= 0;
  const cliffDefaulted = rawCliff === null || !Number.isFinite(rawCliff);
  const vestingYears = yearsDefaulted ? DEFAULT_VESTING_YEARS : (rawYears as number);
  const totalMonths = Math.max(1, Math.round(vestingYears * 12));
  const cliffMonths = Math.min(
    totalMonths,
    Math.max(0, Math.round(cliffDefaulted ? DEFAULT_CLIFF_MONTHS : (rawCliff as number))),
  );
  const frequency = facts.vestingFrequency.value;
  const cliffLabel = cliffMonths === 0 ? "no cliff" : cliffMonths === 12 ? "1-year cliff" : `${trimFixed(cliffMonths, 1)}-month cliff`;

  const verifiedStrike = facts.strikePrice.value;
  const fdsFromDocs = facts.fullyDilutedShares.value;
  const defaultFds = fdsFromDocs ?? sampleAssumptions?.fullyDilutedShares ?? 10_000_000;
  const fdsSource: "documents" | "sample" | "assumed" = fdsFromDocs !== null ? "documents" : sampleAssumptions ? "sample" : "assumed";
  const vestingStart = facts.vestingCommencementDate.value;
  const elapsedFromStart = monthsSinceDate(vestingStart);
  const initialMonths = Math.min(totalMonths, Math.max(0, elapsedFromStart ?? 0));

  const [fdsText, setFdsText] = useState<string>(() => Math.round(defaultFds).toLocaleString("en-US"));
  const [strikeText, setStrikeText] = useState<string>(() =>
    verifiedStrike !== null ? String(verifiedStrike) : "",
  );
  const [exitValue, setExitValue] = useState<number>(500_000_000);
  const [dilutionPct, setDilutionPct] = useState<number>(20);
  const [monthsStayed, setMonthsStayed] = useState<number>(initialMonths);
  const [resetTick, setResetTick] = useState(0);

  const fds = parseWholeNumber(fdsText);
  const fdsEdited = fds !== defaultFds;
  const parsedStrike = strikeText.trim() === "" ? null : Number(strikeText);
  const strikeValue: number | null = optionLike
    ? parsedStrike !== null && Number.isFinite(parsedStrike) && parsedStrike >= 0
      ? parsedStrike
      : null
    : 0;
  const strikeReady = strikeValue !== null;
  const effectiveStrike = strikeValue ?? 0;
  const strikeMatchesVerified =
    optionLike && verifiedStrike !== null && strikeReady && Math.abs(effectiveStrike - verifiedStrike) < 1e-9;
  const effectiveOptionCount = optionCount ?? 0;

  const scenario = useMemo(() => {
    if (effectiveOptionCount <= 0 || fds <= 0 || strikeValue === null) return null;
    return computeEquityScenario({
      optionCount: effectiveOptionCount,
      cliffMonths,
      vestingYears,
      vestingFrequency: frequency,
      strikePrice: strikeValue,
      fullyDilutedShares: fds,
      exitEquityValue: exitValue,
      futureDilutionPct: dilutionPct,
      monthsStayed,
      baseSalary,
    });
  }, [
    effectiveOptionCount,
    cliffMonths,
    vestingYears,
    frequency,
    strikeValue,
    fds,
    exitValue,
    dilutionPct,
    monthsStayed,
    baseSalary,
  ]);

  const vestingForBar = useMemo(() => {
    if (effectiveOptionCount <= 0) return { vested: 0, atCliff: 0, beforeCliff: 0 };
    return {
      vested: computeVestedOptions(effectiveOptionCount, monthsStayed, cliffMonths, vestingYears, frequency),
      atCliff: computeVestedOptions(effectiveOptionCount, cliffMonths, cliffMonths, vestingYears, frequency),
      beforeCliff: computeVestedOptions(effectiveOptionCount, Math.max(0, cliffMonths - 1), cliffMonths, vestingYears, frequency),
    };
  }, [effectiveOptionCount, monthsStayed, cliffMonths, vestingYears, frequency]);

  const reset = () => {
    setFdsText(Math.round(defaultFds).toLocaleString("en-US"));
    setStrikeText(verifiedStrike !== null ? String(verifiedStrike) : "");
    setExitValue(500_000_000);
    setDilutionPct(20);
    setMonthsStayed(initialMonths);
    setResetTick((tick) => tick + 1);
  };

  const computedWord = optionLike ? "options" : equityType === "rsu" ? "RSUs" : "equity";
  const heading = (
    <div>
      <Eyebrow>04 · Equity math</Eyebrow>
      <h2 className="mt-2 font-serif text-3xl leading-tight text-ink sm:text-4xl">What the {computedWord} could be worth, computed, not guessed.</h2>
      <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-ink-soft">
        No model touches this arithmetic. Change the assumptions and every figure recalculates instantly in your browser from
        the verified grant terms and any values you enter yourself.
      </p>
    </div>
  );

  if (optionCount === null || optionCount <= 0) {
    return (
      <section id="equity-math" className="scroll-mt-28">
        {heading}
        <div className="mt-7 flex items-start gap-3 rounded-2xl border border-dashed border-line bg-card p-6">
          <Calculator size={20} aria-hidden="true" className="mt-0.5 shrink-0 text-ink-faint" />
          <div>
            <p className="font-medium text-ink">No equity grant was verified from this packet.</p>
            <p className="mt-1 text-sm leading-relaxed text-ink-soft">
              The calculator needs a verified grant count{optionLike ? " and exercise price" : ""}. If your grant notice is a
              separate document, add it and analyze again.
            </p>
          </div>
        </div>
      </section>
    );
  }

  const rawPresets: Array<{ label: string; value: number }> = [
    ...(cliffMonths > 0 ? [{ label: "Cliff - 1 mo", value: Math.max(0, cliffMonths - 1) }] : []),
    { label: cliffMonths === 0 ? "No cliff" : "Cliff", value: cliffMonths },
    ...(totalMonths >= 24 ? [{ label: "24 mo", value: 24 }] : []),
    { label: "Full vest", value: totalMonths },
  ];
  const seenPresetValues = new Set<number>();
  const monthPresets = rawPresets.filter((preset) => {
    if (preset.value < 0 || preset.value > totalMonths || seenPresetValues.has(preset.value)) return false;
    seenPresetValues.add(preset.value);
    return true;
  });

  const fillPct = Math.min(100, Math.max(0, (monthsStayed / totalMonths) * 100));
  const cliffPct = Math.min(100, Math.max(0, (cliffMonths / totalMonths) * 100));
  const vestingStatus =
    monthsStayed < cliffMonths
      ? `Before the cliff: 0 of ${fmtNumber(optionCount, 0)} ${units} have vested.`
      : monthsStayed >= totalMonths
        ? `Fully vested: all ${fmtNumber(optionCount, 0)} ${units} have vested.`
        : `${fmtNumber(vestingForBar.vested, 0)} of ${fmtNumber(optionCount, 0)} ${units} vested after ${fmtNumber(monthsStayed, 0)} months.`;
  const missingScenarioReason =
    fds <= 0
      ? "Enter a positive fully diluted share count to see this scenario."
      : strikeValue === null
        ? "Enter the exercise price to see this scenario."
        : "Enter a grant larger than zero to see this scenario.";
  const assumptionNotes: string[] = [];
  if (yearsDefaulted || cliffDefaulted) {
    assumptionNotes.push(`A standard ${DEFAULT_VESTING_YEARS}-year term with a ${DEFAULT_CLIFF_MONTHS}-month cliff is assumed where the packet did not state it.`);
  }
  if (frequency === null) assumptionNotes.push("Vesting cadence was not verified, so monthly vesting is assumed.");

  return (
    <section id="equity-math" className="scroll-mt-28">
      {heading}

      <div className="mt-7 grid gap-5 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
        <div className="rounded-2xl border border-line bg-card p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <h3 className="flex items-center gap-2 font-serif text-xl text-ink">
              <Calculator size={18} aria-hidden="true" className="text-verify" />
              Your assumptions
            </h3>
            <button
              type="button"
              onClick={reset}
              className="inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-xs font-medium text-ink-soft transition hover:border-forest/30 hover:bg-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
            >
              <RotateCcw size={12} aria-hidden="true" />
              Reset
            </button>
          </div>

          <div className="mt-5 space-y-6" key={resetTick}>
            <div>
              <label htmlFor="fds-input" className="block text-sm font-medium text-ink">
                Fully diluted shares
              </label>
              <input
                id="fds-input"
                value={fdsText}
                onChange={(event) => {
                  const digits = event.target.value.replace(/\D/g, "").slice(0, 13);
                  setFdsText(digits ? Number(digits).toLocaleString("en-US") : "");
                }}
                inputMode="numeric"
                autoComplete="off"
                aria-describedby="fds-help"
                className="mt-1.5 w-full rounded-xl border border-line bg-paper/60 px-3.5 py-2.5 text-base font-semibold text-ink tabular outline-none transition focus:border-verify focus:bg-card focus:ring-2 focus:ring-verify/20 sm:text-[15px]"
              />
              <p id="fds-help" className="mt-1.5 text-xs leading-relaxed text-ink-faint">
                {fdsSource === "documents" ? (
                  <>
                    <span className="font-semibold text-verify">From your documents.</span> Taken from a verified term.
                  </>
                ) : fdsEdited ? (
                  <>
                    <span className="font-semibold text-amber">Your assumption, not in the packet.</span> OfferLens is using the{" "}
                    {fds > 0 ? `${fmtNumber(fds, 0)} shares` : "share count"} you entered.
                  </>
                ) : fdsSource === "sample" ? (
                  <>
                    <span className="font-semibold text-amber">Sample assumption, not in the packet.</span>{" "}
                    {sampleAssumptions?.note ??
                      "The offer packet does not state a share count, so OfferLens starts from a sample share count. Replace it with the company's number when you have it."}
                  </>
                ) : (
                  <>
                    <span className="font-semibold text-amber">Assumed, not in your documents.</span> The packet does not state a
                    share count, so OfferLens starts from {fmtNumber(defaultFds, 0)} shares. Replace it with the company&apos;s
                    fully diluted share count when you have it.
                  </>
                )}
              </p>
              {fds <= 0 ? <p className="mt-1.5 text-xs font-medium text-brick">Enter a positive share count to see results.</p> : null}
            </div>

            {optionLike ? (
              <div>
                <label htmlFor="strike-input" className="block text-sm font-medium text-ink">
                  Exercise price (strike)
                </label>
                <div className="relative mt-1.5">
                  <span aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-base font-semibold text-ink-faint">
                    $
                  </span>
                  <input
                    id="strike-input"
                    value={strikeText}
                    onChange={(event) => {
                      let next = event.target.value.replace(/[^\d.]/g, "");
                      const firstDot = next.indexOf(".");
                      if (firstDot !== -1) {
                        next = `${next.slice(0, firstDot + 1)}${next.slice(firstDot + 1).replace(/\./g, "")}`;
                      }
                      setStrikeText(next.slice(0, 12));
                    }}
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="0.00"
                    aria-describedby="strike-help"
                    aria-invalid={!strikeReady}
                    className="w-full rounded-xl border border-line bg-paper/60 py-2.5 pl-7 pr-3.5 text-base font-semibold text-ink tabular outline-none transition focus:border-verify focus:bg-card focus:ring-2 focus:ring-verify/20 sm:text-[15px]"
                  />
                </div>
                <p id="strike-help" className="mt-1.5 text-xs leading-relaxed text-ink-faint">
                  {strikeMatchesVerified ? (
                    <>
                      <span className="font-semibold text-verify">From your documents.</span> Taken from a verified term.
                    </>
                  ) : strikeReady ? (
                    <>
                      <span className="font-semibold text-amber">Your assumption, not a verified term.</span> Change it to the
                      exercise price on your grant notice when you have it.
                    </>
                  ) : (
                    <>
                      <span className="font-semibold text-amber">Required, not verified in the packet.</span> Enter the exercise
                      price from your grant notice or an assumed price. Without a strike, the exercise cost cannot be computed.
                    </>
                  )}
                </p>
                {!strikeReady ? (
                  <p className="mt-1.5 text-xs font-medium text-brick" role="alert">
                    Enter a strike price of 0 or more to compute the scenario.
                  </p>
                ) : null}
              </div>
            ) : (
              <p className="rounded-xl border border-line bg-paper/50 px-3.5 py-2.5 text-xs leading-relaxed text-ink-soft">
                {typeLabel ?? "This equity type"} does not have an exercise price in this model, so no strike is needed.
              </p>
            )}

            <div>
              <div className="flex items-baseline justify-between gap-3">
                <label htmlFor="exit-slider" className="text-sm font-medium text-ink">
                  Exit equity value
                </label>
                <span className="text-[15px] font-semibold text-ink tabular">{fmtUSD(exitValue, { compact: true })}</span>
              </div>
              <input
                id="exit-slider"
                type="range"
                min={10_000_000}
                max={2_000_000_000}
                step={10_000_000}
                value={Math.min(2_000_000_000, Math.max(10_000_000, exitValue))}
                onChange={(event) => setExitValue(Number(event.target.value))}
                className="range mt-2.5 w-full"
                aria-valuetext={`${fmtUSD(exitValue, { compact: true })} exit equity value`}
              />
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {EXIT_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setExitValue(preset)}
                    aria-pressed={exitValue === preset}
                    className={
                      exitValue === preset
                        ? "rounded-full border border-forest bg-forest px-2.5 py-1 text-xs font-semibold text-paper transition"
                        : "rounded-full border border-line bg-paper/60 px-2.5 py-1 text-xs font-medium text-ink-soft transition hover:border-forest/30 hover:bg-mint/50"
                    }
                  >
                    {fmtUSD(preset, { compact: true })}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex items-baseline justify-between gap-3">
                <label htmlFor="dilution-slider" className="text-sm font-medium text-ink">
                  Future dilution
                </label>
                <span className="text-[15px] font-semibold text-ink tabular">{dilutionPct}%</span>
              </div>
              <input
                id="dilution-slider"
                type="range"
                min={0}
                max={50}
                step={1}
                value={dilutionPct}
                onChange={(event) => setDilutionPct(Number(event.target.value))}
                className="range mt-2.5 w-full"
                aria-valuetext={`${dilutionPct}% future dilution`}
              />
              <p className="mt-1.5 text-xs leading-relaxed text-ink-faint">
                How much you expect the share count to grow before you sell (new hires, funding, acquisitions).
              </p>
            </div>

            <div>
              <div className="flex items-baseline justify-between gap-3">
                <label htmlFor="months-slider" className="text-sm font-medium text-ink">
                  Months after vesting starts
                </label>
                <span className="text-[15px] font-semibold text-ink tabular">
                  {fmtNumber(monthsStayed, 0)} of {totalMonths}
                </span>
              </div>
              <input
                id="months-slider"
                type="range"
                min={0}
                max={totalMonths}
                step={1}
                value={Math.min(totalMonths, Math.max(0, monthsStayed))}
                onChange={(event) => setMonthsStayed(Number(event.target.value))}
                className="range mt-2.5 w-full"
                aria-valuetext={`${monthsStayed} months after vesting commencement`}
              />
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {monthPresets.map((preset) => (
                  <button
                    key={preset.value}
                    type="button"
                    onClick={() => setMonthsStayed(preset.value)}
                    aria-pressed={monthsStayed === preset.value}
                    className={
                      monthsStayed === preset.value
                        ? "rounded-full border border-forest bg-forest px-2.5 py-1 text-xs font-semibold text-paper transition"
                        : "rounded-full border border-line bg-paper/60 px-2.5 py-1 text-xs font-medium text-ink-soft transition hover:border-forest/30 hover:bg-mint/50"
                    }
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-ink-faint">
                {vestingStart && elapsedFromStart !== null
                  ? elapsedFromStart > 0
                    ? `Vesting commencement verified at ${fmtDateISO(vestingStart)}. The slider starts at ${elapsedFromStart} month${elapsedFromStart === 1 ? "" : "s"} elapsed through today.`
                    : `Vesting commencement verified at ${fmtDateISO(vestingStart)}. No vesting time has elapsed yet, so the slider starts at month 0.`
                  : "Vesting commencement date was not verified, so the slider starts at month 0 as your assumption."}
              </p>
            </div>
          </div>

          <div className="mt-6 border-t border-line pt-4 text-xs leading-relaxed text-ink-faint">
            <p>
              Grant terms in use: {fmtNumber(optionCount, 0)} {units}
              {optionLike
                ? strikeMatchesVerified
                  ? ` · ${fmtUSD(effectiveStrike, { cents: true })} strike (verified)`
                  : strikeReady
                    ? ` · ${fmtUSD(effectiveStrike, { cents: true })} strike (your assumption)`
                    : " · strike price needed"
                : " · no exercise price"}
              {` · ${trimFixed(vestingYears, 2)}-year vest · ${cliffLabel}`}
              {frequency ? ` · ${frequency} vesting` : " · cadence not verified"}.
            </p>
            {assumptionNotes.length > 0 ? (
              <ul className="mt-1.5 space-y-1 font-medium text-amber">
                {assumptionNotes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            ) : null}
          </div>
        </div>

        <div className="min-w-0 space-y-4">
          <div className="relative overflow-hidden rounded-2xl bg-forest p-6 text-paper sm:p-7">
            <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-verify/25 blur-3xl" />
            <div className="relative">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-mint/75">
                Net pre-tax value of your vested {optionLike ? "options" : units} at this exit
              </p>
              {scenario ? (
                <>
                  <p className="mt-2 font-serif text-5xl leading-none tracking-tight text-paper sm:text-6xl tabular">
                    {fmtUSD(scenario.netPreTax)}
                  </p>
                  <p className="mt-3 max-w-xl text-sm leading-relaxed text-mint/80">
                    {scenario.underwater ? (
                      <>
                        Underwater: at a {fmtUSD(exitValue, { compact: true })} exit, the diluted share price is{" "}
                        {fmtUSD(scenario.exitPricePerShare, { cents: true })}, at or below your{" "}
                        {fmtUSD(effectiveStrike, { cents: true })} strike. These {optionLike ? "options" : units} would be worth $0
                        pre-tax.
                      </>
                    ) : optionLike ? (
                      <>
                        {fmtNumber(scenario.vestedOptions, 0)} vested options × ({fmtUSD(scenario.exitPricePerShare, { cents: true })}{" "}
                        diluted exit price - {fmtUSD(effectiveStrike, { cents: true })} strike) = {fmtUSD(scenario.grossValue)} gross
                        - {fmtUSD(scenario.exerciseCost)} exercise cost.
                      </>
                    ) : (
                      <>
                        {fmtNumber(scenario.vestedOptions, 0)} vested {units} × {fmtUSD(scenario.exitPricePerShare, { cents: true })}{" "}
                        diluted exit price = {fmtUSD(scenario.grossValue)} gross, with no exercise cost.
                      </>
                    )}
                  </p>
                  <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 border-t border-paper/15 pt-4 text-sm">
                    <span className="text-mint/75">
                      At full vest:{" "}
                      <strong className="font-semibold text-paper tabular">{fmtUSD(scenario.netAtFullVest)}</strong>
                    </span>
                    {scenario.netAsBaseMultiple !== null ? (
                      <span className="text-mint/75">
                        vs. base salary:{" "}
                        <strong className="font-semibold text-paper tabular">{scenario.netAsBaseMultiple.toFixed(2)}×</strong>
                      </span>
                    ) : null}
                    <span className="text-mint/75">
                      Vested fraction:{" "}
                      <strong className="font-semibold text-paper tabular">{(scenario.vestedFraction * 100).toFixed(1)}%</strong>
                    </span>
                  </div>
                </>
              ) : (
                <p className="mt-3 text-sm leading-relaxed text-mint/80">{missingScenarioReason}</p>
              )}
            </div>
          </div>

          {scenario ? (
            <>
              <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                <Tile
                  label="Vested now"
                  value={fmtNumber(scenario.vestedOptions, 0)}
                  sub={`of ${fmtNumber(optionCount, 0)} ${units} granted`}
                  tone="good"
                />
                <Tile
                  label="Unvested"
                  value={fmtNumber(scenario.unvestedOptions, 0)}
                  sub="forfeited if you leave now"
                />
                <Tile
                  label="Gross exit value"
                  value={fmtUSD(scenario.grossValue)}
                  sub={`vested ${units} × diluted share price`}
                />
                {optionLike ? (
                  <Tile
                    label="Exercise cost"
                    value={fmtUSD(scenario.exerciseCost)}
                    sub={`${fmtUSD(effectiveStrike, { cents: true })} × ${fmtNumber(scenario.vestedOptions, 0)} vested options`}
                  />
                ) : (
                  <Tile
                    label="Value per vested unit"
                    value={fmtUSD(scenario.netPerVestedOption, { cents: true })}
                    sub="diluted share price, with no strike"
                  />
                )}
                <Tile
                  label="Ownership today"
                  value={fmtPct(scenario.ownershipTodayPct)}
                  sub={`${fmtNumber(optionCount, 0)} ÷ ${fmtNumber(fds, 0)} fully diluted shares`}
                />
                <Tile
                  label="Ownership at exit"
                  value={fmtPct(scenario.ownershipAtExitPct)}
                  sub={`after ${dilutionPct}% future dilution`}
                />
                <Tile
                  label="Diluted share price"
                  value={fmtUSD(scenario.exitPricePerShare, { cents: true })}
                  sub={
                    dilutionPct > 0
                      ? `${fmtUSD(exitValue, { compact: true })} exit, after ${dilutionPct}% dilution`
                      : `${fmtUSD(exitValue, { compact: true })} exit ÷ ${fmtNumber(fds, 0)} shares`
                  }
                />
                <Tile
                  label="Unvested value at this exit"
                  value={fmtUSD(scenario.forfeitedNetPotential)}
                  sub="on the table if you leave now"
                  tone={scenario.forfeitedNetPotential > 0 ? "muted" : "default"}
                />
              </div>

              <div className="rounded-2xl border border-line bg-card p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="flex items-center gap-2 font-serif text-xl text-ink">
                    <TrendingUp size={18} aria-hidden="true" className="text-verify" />
                    Vesting timeline
                  </h3>
                  <span className="text-xs font-medium text-ink-faint tabular">
                    {fmtNumber(vestingForBar.vested, 0)} vested · {cliffLabel}
                  </span>
                </div>
                <div className="mt-5">
                  <div
                    className="relative h-3.5 w-full rounded-full bg-paper-deep"
                    role="img"
                    aria-label={`${vestingStatus} ${cliffLabel} at month ${cliffMonths}.`}
                  >
                    <div
                      className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-forest to-verify transition-[width] duration-300"
                      style={{ width: `${fillPct}%` }}
                    />
                    {cliffMonths > 0 ? (
                      <div
                        className="absolute -top-1 bottom-[-4px] w-0.5 bg-amber"
                        style={{ left: `calc(${cliffPct}% - 1px)` }}
                        title={`Cliff at month ${cliffMonths}`}
                      />
                    ) : null}
                  </div>
                  <div className="mt-2.5 flex items-center justify-between gap-3 text-[11px] text-ink-faint tabular">
                    <span>Month 0</span>
                    <span className="font-medium text-amber">
                      {cliffMonths > 0
                        ? `Cliff at month ${cliffMonths}: ${fmtNumber(vestingForBar.atCliff, 0)} vested`
                        : "No cliff"}
                    </span>
                    <span>Month {totalMonths}</span>
                  </div>
                </div>
                <p className="mt-4 text-sm leading-relaxed text-ink-soft">
                  {monthsStayed < cliffMonths ? (
                    <>
                      At month {monthsStayed}, you are before the cliff. One month earlier than the cliff, you would hold{" "}
                      {fmtNumber(vestingForBar.beforeCliff, 0)} vested {units}; at the cliff you would hold{" "}
                      {fmtNumber(vestingForBar.atCliff, 0)}. If you leave before month {cliffMonths}, the equity portion of this
                      offer is worth $0.
                    </>
                  ) : (
                    <>
                      {vestingStatus} The remaining{" "}
                      {fmtNumber(Math.max(0, Math.floor(optionCount) - vestingForBar.vested), 0)} {units} vest over the rest of the{" "}
                      {trimFixed(vestingYears, 2)}-year schedule.
                    </>
                  )}
                </p>
              </div>
            </>
          ) : null}
        </div>
      </div>

      <p className="mt-4 text-xs leading-relaxed text-ink-faint">
        Illustrative only: pre-tax, before fees, and not a valuation or prediction. Assumes a cash sale of vested{" "}
        {optionLike ? "options" : units} at the exit equity value, that future dilution reduces your percentage uniformly, and
        no liquidation preferences or option pool carve-outs. Real outcomes depend on the company&apos;s cap table, financing
        terms, your vesting start date, and tax treatment. Talk to a qualified tax advisor.
      </p>
    </section>
  );
}
