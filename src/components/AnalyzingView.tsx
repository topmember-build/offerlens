"use client";

import { useEffect, useState } from "react";
import { CircleAlert, X } from "lucide-react";
import { LensMark } from "./ui";

const STAGES: Array<{ label: string; detail: string }> = [
  {
    label: "Read text from your documents",
    detail: "Extract page text so every fact can point to a real line.",
  },
  {
    label: "Extract terms and exact quotes",
    detail: "Nexus Auto returns strict JSON with a supporting quote for each fact.",
  },
  {
    label: "Check every quote against the source",
    detail: "Code confirms each excerpt appears verbatim in your pages. Failures are dropped, not shown.",
  },
  {
    label: "Screen clauses with the rule pack",
    detail: "Deterministic rules flag clauses using only verified facts.",
  },
  {
    label: "Explain clauses and write questions",
    detail: "Nexus Auto writes plain-English flags and recruiter questions; if that call fails, rule-pack copy is used.",
  },
];

export function AnalyzingView({ startedAt, onCancel }: { startedAt: number; onCancel: () => void }) {
  const [elapsed, setElapsed] = useState(() => Math.max(0, Date.now() - startedAt));

  useEffect(() => {
    const timer = setInterval(() => setElapsed(Math.max(0, Date.now() - startedAt)), 250);
    return () => clearInterval(timer);
  }, [startedAt]);

  // Coarse time tiers only. The server does not stream per-stage progress, so
  // the UI never marks a stage complete or guesses a percentage.
  const tier: "starting" | "working" | "long" = elapsed >= 30_000 ? "long" : elapsed >= 8_000 ? "working" : "starting";
  const seconds = Math.floor(elapsed / 1000);
  const statusLine =
    tier === "long"
      ? "This packet is taking longer than usual. The run is still live; you can wait or cancel."
      : tier === "working"
        ? "Nexus Auto is still working through your documents. Results appear only when the full response returns."
        : "Sending your packet to Nexus Auto. Results appear only when the full response returns.";

  const announcement =
    tier === "long"
      ? "Analysis is still running after 30 seconds. You can wait or cancel."
      : tier === "working"
        ? "Analysis is still running."
        : "Analysis started.";

  return (
    <div className="mx-auto w-full max-w-2xl">
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
      <div className="rounded-3xl border border-line bg-card p-6 shadow-[0_24px_60px_-30px_rgba(21,32,28,0.35)] sm:p-8">
        <div className="flex items-center gap-4">
          <span className="relative flex shrink-0">
            <span aria-hidden="true" className="absolute -inset-1.5 -z-10 rounded-2xl bg-verify/20 blur-md" />
            <LensMark size={48} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-ink-faint">Live analysis in progress</p>
            <h2 id="phase-heading" tabIndex={-1} className="mt-0.5 font-serif text-2xl leading-tight text-ink outline-none sm:text-3xl">
              Reading your offer packet…
            </h2>
          </div>
          <span
            className="shrink-0 rounded-full border border-line bg-paper px-3 py-1 text-xs font-semibold text-ink-soft tabular"
            aria-hidden="true"
          >
            {seconds}s
          </span>
        </div>

        <div
          role="progressbar"
          aria-label="Analysis running"
          aria-valuetext={`Running for ${seconds} seconds`}
          className="indeterminate-track mt-6 h-1.5 w-full overflow-hidden rounded-full"
        >
          <div className="indeterminate-bar h-full rounded-full bg-gradient-to-r from-forest to-verify" />
        </div>

        <p className="mt-4 text-sm leading-relaxed text-ink-soft">{statusLine}</p>
        <p className="mt-1.5 text-xs leading-relaxed text-ink-faint tabular" aria-hidden="true">
          Elapsed: {seconds} second{seconds === 1 ? "" : "s"}. The server finishes all stages before sending its response.
        </p>

        <div className="mt-6 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-faint">What this run does, in order</p>
          <p className="text-[11px] text-ink-faint">Stages complete together when the full response returns</p>
        </div>
        <ol className="mt-3 space-y-2.5">
          {STAGES.map((stage, index) => (
            <li key={stage.label} className="flex items-start gap-3">
              <span
                className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-line bg-paper/60 text-[11px] font-semibold text-ink-soft"
                aria-hidden="true"
              >
                {index + 1}
              </span>
              <span className="min-w-0 text-sm leading-snug text-ink-soft">
                <span className="font-medium text-ink">{stage.label}</span>
                <span className="block text-xs leading-relaxed text-ink-faint">{stage.detail}</span>
              </span>
            </li>
          ))}
        </ol>

        <div className="mt-6 flex flex-col gap-3 rounded-xl bg-paper/70 px-3.5 py-3 text-xs leading-relaxed text-ink-soft sm:flex-row sm:items-center sm:justify-between">
          <span className="flex items-start gap-2.5">
            <CircleAlert size={14} aria-hidden="true" className="mt-0.5 shrink-0 text-ink-faint" />
            <span>
              {tier === "long"
                ? "Most packets finish sooner. The server allows up to about four minutes for this run; canceling stops waiting in this browser."
                : "Every model call is real and its cost will appear in your receipt when the run finishes."}
            </span>
          </span>
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border border-line bg-card px-3.5 py-1.5 text-xs font-semibold text-ink transition hover:border-brick/30 hover:bg-brick-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
          >
            <X size={13} aria-hidden="true" />
            Cancel analysis
          </button>
        </div>
      </div>
    </div>
  );
}
