"use client";

import { useEffect, useState } from "react";
import { Check, CircleAlert } from "lucide-react";
import { cx, LensMark, Spinner } from "./ui";

const STEPS: Array<{ at: number; label: string; detail: string }> = [
  { at: 0, label: "Reading text from your documents", detail: "Extracting page-by-page text so every quote can be traced." },
  { at: 1600, label: "Extracting terms and exact quotes", detail: "Nexus Auto reads the packet and returns strict JSON with a supporting quote per fact." },
  { at: 5200, label: "Checking every quote against the source", detail: "Code confirms each excerpt appears verbatim in your pages; failures are dropped." },
  { at: 6800, label: "Screening clauses with the rule pack", detail: "Deterministic rules find known traps from the verified facts." },
  { at: 7600, label: "Explaining clauses and writing questions", detail: "Nexus Auto turns the verified hits into plain-English flags and recruiter questions." },
];

export function AnalyzingView({ startedAt }: { startedAt: number }) {
  const [elapsed, setElapsed] = useState(() => Date.now() - startedAt);

  useEffect(() => {
    const timer = setInterval(() => setElapsed(Date.now() - startedAt), 150);
    return () => clearInterval(timer);
  }, [startedAt]);

  let currentIndex = 0;
  for (let i = 0; i < STEPS.length; i += 1) {
    if (elapsed >= STEPS[i].at) currentIndex = i;
  }
  // Before the response returns, the last step stays "in progress".
  const progress = Math.min(92, (elapsed / 11_000) * 100);
  const seconds = (elapsed / 1000).toFixed(elapsed < 10_000 ? 1 : 0);

  return (
    <div className="mx-auto w-full max-w-2xl">
      <div className="rounded-3xl border border-line bg-card p-6 shadow-[0_24px_60px_-30px_rgba(21,32,28,0.35)] sm:p-8">
        <div className="flex items-center gap-4">
          <div className="relative">
            <LensMark size={48} />
            <span className="absolute -inset-1.5 -z-10 rounded-2xl bg-verify/20 blur-md" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-ink-faint">Live analysis in progress</p>
            <h2 className="mt-0.5 font-serif text-2xl leading-tight text-ink sm:text-3xl">Reading your offer packet…</h2>
          </div>
          <span className="shrink-0 rounded-full border border-line bg-paper px-3 py-1 text-xs font-semibold text-ink-soft tabular">{seconds}s</span>
        </div>

        <div className="mt-6 h-1.5 w-full overflow-hidden rounded-full bg-paper-deep" aria-hidden="true">
          <div className="h-full rounded-full bg-gradient-to-r from-forest to-verify transition-[width] duration-200 ease-linear" style={{ width: `${Math.max(4, progress)}%` }} />
        </div>

        <ol className="mt-6 space-y-3.5" aria-live="polite">
          {STEPS.map((step, index) => {
            const done = index < currentIndex;
            const active = index === currentIndex;
            return (
              <li key={step.label} className="flex items-start gap-3.5">
                <span
                  className={cx(
                    "mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition",
                    done
                      ? "border-verify/30 bg-mint text-verify"
                      : active
                        ? "border-forest bg-forest text-paper"
                        : "border-line bg-paper/50 text-ink-faint",
                  )}
                  aria-hidden="true"
                >
                  {done ? <Check size={15} strokeWidth={2.6} /> : active ? <Spinner size={14} /> : <span className="text-[11px] font-semibold">{index + 1}</span>}
                </span>
                <div className="min-w-0">
                  <p className={cx("text-[15px] font-medium leading-snug", done || active ? "text-ink" : "text-ink-faint")}>
                    {step.label}
                    {done ? <span className="ml-2 text-xs font-normal text-verify">done</span> : null}
                    {active ? <span className="ml-2 text-xs font-normal text-ink-faint">in progress</span> : null}
                  </p>
                  <p className={cx("mt-0.5 text-xs leading-relaxed", active ? "text-ink-soft" : "text-ink-faint")}>{step.detail}</p>
                </div>
              </li>
            );
          })}
        </ol>

        <div className="mt-6 flex items-start gap-2.5 rounded-xl bg-paper/70 px-3.5 py-3 text-xs leading-relaxed text-ink-soft">
          <CircleAlert size={14} aria-hidden="true" className="mt-0.5 shrink-0 text-ink-faint" />
          <span>
            {elapsed > 30_000
              ? "Complex packets can take up to a minute. The run is still live — hang tight."
              : "Steps complete when the full run returns. Nothing is skipped: every model call and its cost will appear in your receipt."}
          </span>
        </div>
      </div>
    </div>
  );
}
