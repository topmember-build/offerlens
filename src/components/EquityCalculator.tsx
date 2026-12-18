"use client";

import { Calculator, RotateCcw, TrendingUp } from "lucide-react";
import { useMemo, useState } from "react";
import { computeEquityScenario, computeVestedOptions, DEFAULT_CLIFF_MONTHS, DEFAULT_VESTING_YEARS } from "@/lib/equity";
import { fmtNumber, fmtUSD, trimFixed } from "@/lib/format";
import type { AnalysisResult } from "@/lib/types";
import { Eyebrow } from "./ui";

const EXIT_PRESETS = [100_000_000, 250_000_000, 500_000_000, 1_000_000_000, 2_000_000_000];

function fmtPct(pct: number): string {
  if (!Number.isFinite(pct) || pct <= 0) return "0%";
  if (pct >= 1) return `${trimFixed(pct, 2)}%`;
  if (pct >= 0.001) return `${trimFixed(pct, 4)}%`;
  return `${pct.toPrecision(2)}%`;
}

function parseShareCount(text: string): number {
  const cleaned = text.replace(/[^0-9.]/g, "");
  if (!cleaned) return 0;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : 0;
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
  const strike = facts.strikePrice.value;
  const baseSalary = facts.baseSalary.value;

  const yearsDefaulted = facts.vestingYears.value === null;
  const cliffDefaulted = facts.cliffMonths.value === null;
  const vestingYears = facts.vestingYears.value ?? DEFAULT_VESTING_YEARS;
  const cliffMonths = facts.cliffMonths.value ?? DEFAULT_CLIFF_MONTHS;
  const totalMonths = Math.max(1, Math.round((Number.isFinite(vestingYears) && vestingYears > 0 ? vestingYears : DEFAULT_VESTING_YEARS) * 12));
  const frequency = facts.vestingFrequency.value;
  const cliffLabel = cliffMonths === 12 ? "1-year cliff" : `${trimFixed(cliffMonths, 1)}-month cliff`;

  const fdsFromDocs = facts.fullyDilutedShares.value;
  const defaultFds = fdsFromDocs ?? sampleAssumptions?.fullyDilutedShares ?? 10_000_000;
  const [fdsText, setFdsText] = useState<string>(fmtNumber(defaultFds, 0));
  const [exitValue, setExitValue] = useState<number>(500_000_000);
  const [dilutionPct, setDilutionPct] = useState<number>(20);
  const [monthsStayed, setMonthsStayed] = useState<number>(Math.min(24, totalMonths));
  const [resetTick, setResetTick] = useState(0);

  const fds = parseShareCount(fdsText);
  const fdsSource: "documents" | "sample" | "assumed" = fdsFromDocs !== null ? "documents" : sampleAssumptions ? "sample" : "assumed";
  const fdsEdited = fds !== defaultFds;
  const strikeValue = strike ?? 0;
  const effectiveOptionCount = optionCount ?? 0;

  const scenario = useMemo(() => {
    if (effectiveOptionCount <= 0 || fds <= 0) return null;
    return computeEquityScenario({
      optionCount: effectiveOptionCount,
      cliffMonths,
      vestingYears,
      strikePrice: strikeValue,
      fullyDilutedShares: fds,
      exitEquityValue: exitValue,
      futureDilutionPct: dilutionPct,
      monthsStayed,
      baseSalary,
    });
  }, [effectiveOptionCount, cliffMonths, vestingYears, strikeValue, fds, exitValue, dilutionPct, monthsStayed, baseSalary]);

  const vestingForBar = useMemo(() => {
    if (effectiveOptionCount <= 0) return { vested: 0, atCliff: 0, beforeCliff: 0 };
    return {
      vested: computeVestedOptions(effectiveOptionCount, monthsStayed, cliffMonths, vestingYears),
      atCliff: computeVestedOptions(effectiveOptionCount, cliffMonths, cliffMonths, vestingYears),
      beforeCliff: computeVestedOptions(effectiveOptionCount, Math.max(0, cliffMonths - 1), cliffMonths, vestingYears),
    };
  }, [effectiveOptionCount, monthsStayed, cliffMonths, vestingYears]);

  const reset = () => {
    setFdsText(fmtNumber(defaultFds, 0));
    setExitValue(500_000_000);
    setDilutionPct(20);
    setMonthsStayed(Math.min(24, totalMonths));
    setResetTick((tick) => tick + 1);
  };

  const heading = (
    <div>
      <Eyebrow>04 · Equity math</Eyebrow>
      <h2 className="mt-2 font-serif text-3xl leading-tight text-ink sm:text-4xl">What the options could be worth — computed, not guessed.</h2>
      <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-ink-soft">
        No model touches this arithmetic. Change the assumptions and every figure recalculates instantly in your browser from
        the verified grant terms.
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
            <p className="font-medium text-ink">No option grant was verified from this packet.</p>
            <p className="mt-1 text-sm leading-relaxed text-ink-soft">
              The calculator needs a verified option count and exercise price. If your grant notice is a separate document, add it
              and analyze again.
            </p>
          </div>
        </div>
      </section>
    );
  }

  const monthPresets = Array.from(
    new Set(
      [
        { label: "Cliff − 1 mo", value: Math.max(0, cliffMonths - 1) },
        { label: "Cliff", value: cliffMonths },
        ...(totalMonths >= 24 ? [{ label: "24 mo", value: 24 }] : []),
        { label: "Full vest", value: totalMonths },
      ].filter((preset) => preset.value >= 0 && preset.value <= totalMonths),
    ),
  );

  const fillPct = Math.min(100, Math.max(0, (monthsStayed / totalMonths) * 100));
  const cliffPct = Math.min(100, Math.max(0, (cliffMonths / totalMonths) * 100));
  const vestingStatus =
    monthsStayed < cliffMonths
      ? `Before the cliff: 0 of ${fmtNumber(optionCount, 0)} options have vested.`
      : monthsStayed >= totalMonths
        ? `Fully vested: all ${fmtNumber(optionCount, 0)} options have vested.`
        : `${fmtNumber(vestingForBar.vested, 0)} of ${fmtNumber(optionCount, 0)} options vested after ${fmtNumber(monthsStayed, 0)} months.`;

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
                onChange={(event) => setFdsText(event.target.value.replace(/[^\d,]/g, "").slice(0, 18))}
                inputMode="numeric"
                autoComplete="off"
                aria-describedby="fds-help"
                className="mt-1.5 w-full rounded-xl border border-line bg-paper/60 px-3.5 py-2.5 text-[15px] font-semibold text-ink tabular outline-none transition focus:border-verify focus:bg-card focus:ring-2 focus:ring-verify/20"
              />
              <p id="fds-help" className="mt-1.5 text-xs leading-relaxed text-ink-faint">
                {fdsSource === "documents" ? (
                  <>
                    <span className="font-semibold text-verify">From your documents.</span> Taken from a verified term.
                  </>
                ) : fdsEdited ? (
                  <>
                    <span className="font-semibold text-amber">Your assumption — not in the packet.</span> OfferLens is using the{" "}
                    {fds > 0 ? `${fmtNumber(fds, 0)} shares` : "share count"} you entered.
                  </>
                ) : fdsSource === "sample" ? (
                  <>
                    <span className="font-semibold text-amber">Sample assumption — not in the packet.</span>{" "}
                    {sampleAssumptions?.note ??
                      "The offer packet does not state a share count, so OfferLens starts from a sample share count. Replace it with the company's number when you have it."}
                  </>
                ) : (
                  <>
                    <span className="font-semibold text-amber">Assumed — not in your documents.</span> The packet does not state a
                    share count, so OfferLens starts from {fmtNumber(defaultFds, 0)} shares. Replace it with the company&apos;s
                    fully diluted share count when you have it.
                  </>
                )}
              </p>
              {fds <= 0 ? <p className="mt-1.5 text-xs font-medium text-brick">Enter a positive share count to see results.</p> : null}
            </div>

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
            </div>
          </div>

          <p className="mt-6 border-t border-line pt-4 text-xs leading-relaxed text-ink-faint">
            Grant terms in use: {fmtNumber(optionCount, 0)} options · {trimFixed(strike ?? 0, 2) === "0" && strike === null ? "strike not verified (treated as $0)" : `${fmtUSD(strike ?? 0, { cents: true })} strike`} ·{" "}
            {trimFixed(vestingYears, 2)}-year vest · {cliffLabel}
            {frequency ? ` · ${frequency} vesting` : ""}.
            {yearsDefaulted || cliffDefaulted ? (
              <span className="mt-1 block font-medium text-amber">
                Vesting length or cliff was not verified, so a standard {DEFAULT_VESTING_YEARS}-year / {DEFAULT_CLIFF_MONTHS}-month schedule is assumed.
              </span>
            ) : null}
          </p>
        </div>

        <div className="min-w-0 space-y-4">
          <div className="relative overflow-hidden rounded-2xl bg-forest p-6 text-paper sm:p-7">
            <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-verify/25 blur-3xl" />
            <div className="relative">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-mint/75">
                Net pre-tax value of your vested options at this exit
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
                        {fmtUSD(strikeValue, { cents: true })} strike. These options would be worth $0 pre-tax.
                      </>
                    ) : (
                      <>
                        {fmtNumber(scenario.vestedOptions, 0)} vested options × ({fmtUSD(scenario.exitPricePerShare, { cents: true })}{" "}
                        diluted exit price − {fmtUSD(strikeValue, { cents: true })} strike) = {fmtUSD(scenario.grossValue)} gross −{" "}
                        {fmtUSD(scenario.exerciseCost)} exercise cost.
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
                <p className="mt-3 text-sm leading-relaxed text-mint/80">Enter a positive fully diluted share count to see this scenario.</p>
              )}
            </div>
          </div>

          {scenario ? (
            <>
              <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                <Tile
                  label="Vested now"
                  value={fmtNumber(scenario.vestedOptions, 0)}
                  sub={`of ${fmtNumber(optionCount, 0)} options granted`}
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
                  sub="vested options × diluted share price"
                />
                <Tile
                  label="Exercise cost"
                  value={fmtUSD(scenario.exerciseCost)}
                  sub={`${fmtUSD(strikeValue, { cents: true })} × ${fmtNumber(scenario.vestedOptions, 0)} vested options`}
                />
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
                  sub={`${fmtUSD(exitValue, { compact: true })} exit ÷ ${fmtNumber(fds, 0)} shares`}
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
                    <div
                      className="absolute -top-1 bottom-[-4px] w-0.5 bg-amber"
                      style={{ left: `calc(${cliffPct}% - 1px)` }}
                      title={`Cliff at month ${cliffMonths}`}
                    />
                  </div>
                  <div className="mt-2.5 flex items-center justify-between text-[11px] text-ink-faint tabular">
                    <span>Month 0</span>
                    <span className="font-medium text-amber">
                      Cliff at month {cliffMonths}: {fmtNumber(vestingForBar.atCliff, 0)} options
                    </span>
                    <span>Month {totalMonths}</span>
                  </div>
                </div>
                <p className="mt-4 text-sm leading-relaxed text-ink-soft">
                  {monthsStayed < cliffMonths ? (
                    <>
                      At month {monthsStayed}, you are before the cliff. One month earlier than the cliff, you would hold{" "}
                      {fmtNumber(vestingForBar.beforeCliff, 0)} vested options; at the cliff you would hold{" "}
                      {fmtNumber(vestingForBar.atCliff, 0)}. If you leave before month {cliffMonths}, the equity portion of this offer
                      is worth $0.
                    </>
                  ) : (
                    <>
                      {vestingStatus} The remaining {fmtNumber(Math.max(0, Math.floor(optionCount) - vestingForBar.vested), 0)} options
                      vest over the rest of the {trimFixed(vestingYears, 2)}-year schedule.
                    </>
                  )}
                </p>
              </div>
            </>
          ) : null}
        </div>
      </div>

      <p className="mt-4 text-xs leading-relaxed text-ink-faint">
        Illustrative only — pre-tax, before fees, and not a valuation or prediction. Assumes a cash sale of vested options at the
        exit equity value, that future dilution reduces your percentage uniformly, and no liquidation preferences or option pool
        carve-outs. Real outcomes depend on the company&apos;s cap table, financing terms, your vesting start date, and tax
        treatment. Talk to a qualified tax advisor.
      </p>
    </section>
  );
}
