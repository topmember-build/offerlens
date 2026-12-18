"use client";

import { ArrowRight, CircleCheck, FileText, Quote, RotateCcw } from "lucide-react";
import { pageLabel, type QuoteTarget } from "./QuoteDialog";
import { Eyebrow, SeverityBadge } from "./ui";
import type { AnalysisResult } from "@/lib/types";

export function FlagsSection({
  result,
  onOpenQuote,
  onRetry,
}: {
  result: AnalysisResult;
  onOpenQuote: (target: QuoteTarget) => void;
  onRetry: () => void;
}) {
  const { flags } = result;
  const highCount = flags.filter((flag) => flag.severity === "high").length;
  const extraCount = flags.filter((flag) => flag.origin === "model").length;

  return (
    <section id="flags" className="scroll-mt-28">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <Eyebrow>02 · Clause flags &amp; leverage</Eyebrow>
          <h2 className="mt-2 font-serif text-3xl leading-tight text-ink sm:text-4xl">What deserves a question before you sign.</h2>
          <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-ink-soft">
            A deterministic rule pack screens the verified terms every time, even if the model has a bad day. Nexus Auto then
            explains each hit in plain English and can add up to three extra quoted observations.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2 text-xs">
          <span className="rounded-full border border-brick/25 bg-brick-soft px-3 py-1.5 font-semibold text-brick">
            {highCount} high priority
          </span>
          <span className="rounded-full border border-line bg-card px-3 py-1.5 font-medium text-ink-soft">
            {flags.length} flag{flags.length === 1 ? "" : "s"} total
          </span>
          <span className="rounded-full border border-line bg-card px-3 py-1.5 font-medium text-ink-soft">
            {extraCount} added by model
          </span>
        </div>
      </div>

      {flags.length === 0 ? (
        <div className="mt-7 rounded-2xl border border-line bg-card p-6 text-[15px] leading-relaxed text-ink-soft">
          The rule pack found no standard traps in the verified terms. Read the quoted clauses in the term sheet and the
          recruiter questions below before signing.
        </div>
      ) : (
        <div className="mt-7 space-y-4">
          {flags.map((flag, index) => {
            const hasSource = flag.quote.length > 0 && flag.source.documentId.length > 0;
            return (
              <article
                key={flag.id}
                className="relative overflow-hidden rounded-2xl border border-line bg-card p-5 shadow-[0_1px_0_rgba(21,32,28,0.04)] sm:p-6"
              >
                <span
                  aria-hidden="true"
                  className={
                    flag.severity === "high"
                      ? "absolute inset-y-0 left-0 w-1 bg-brick"
                      : flag.severity === "medium"
                        ? "absolute inset-y-0 left-0 w-1 bg-amber"
                        : "absolute inset-y-0 left-0 w-1 bg-line"
                  }
                />
                <div className="flex flex-wrap items-center gap-2.5 pl-1">
                  <SeverityBadge severity={flag.severity} />
                  <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-faint">Flag {index + 1}</span>
                  <span
                    className={
                      flag.origin === "rule"
                        ? "rounded-full border border-line bg-paper px-2.5 py-1 text-[11px] font-medium text-ink-soft"
                        : "rounded-full border border-forest/20 bg-mint px-2.5 py-1 text-[11px] font-medium text-forest"
                    }
                    title={
                      flag.origin === "rule"
                        ? "Surfaced by OfferLens's deterministic rule pack"
                        : "Additional observation from Nexus Auto whose quote passed verification"
                    }
                  >
                    {flag.origin === "rule" ? "Rule pack" : "Nexus Auto extra"}
                  </span>
                </div>

                <h3 className="mt-3 pl-1 font-serif text-[1.45rem] leading-snug text-ink">{flag.title}</h3>

                {hasSource ? (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenQuote({
                        kind: "verified",
                        label: flag.title,
                        quote: flag.quote,
                        documentName: flag.source.documentName,
                        page: flag.source.page,
                        ...(flag.source.pageEnd ? { pageEnd: flag.source.pageEnd } : {}),
                      })
                    }
                    className="group mt-3 flex w-full flex-col gap-2 rounded-xl border border-line bg-paper/70 px-4 py-3 text-left transition hover:border-verify/30 hover:bg-mint/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest sm:flex-row sm:items-start sm:gap-3"
                    aria-label={`View verified quote for: ${flag.title}`}
                  >
                    <Quote size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-verify" />
                    <span className="min-w-0 flex-1">
                      <span className="block font-serif text-[15px] leading-relaxed text-ink">“{flag.quote}”</span>
                      <span className="mt-2 inline-flex flex-wrap items-center gap-1.5 text-[11px] text-ink-faint">
                        <CircleCheck size={12} aria-hidden="true" className="text-verify" />
                        <FileText size={12} aria-hidden="true" />
                        {flag.source.documentName} · {pageLabel(flag.source.page, flag.source.pageEnd)}
                        <span className="ml-1 text-verify opacity-0 transition group-hover:opacity-100">· click to inspect</span>
                      </span>
                    </span>
                  </button>
                ) : null}

                <div className="mt-4 grid gap-4 pl-1 md:grid-cols-2">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-faint">What it means</p>
                    <p className="mt-1.5 text-[15px] leading-relaxed text-ink-soft">{flag.whatItMeans}</p>
                  </div>
                  <div className="rounded-xl bg-forest px-4 py-3.5 text-paper">
                    <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-mint/80">
                      <ArrowRight size={13} aria-hidden="true" />
                      What to ask for
                    </p>
                    <p className="mt-1.5 text-[15px] leading-relaxed text-paper">{flag.ask}</p>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {result.degraded.analysis ? (
        <div className="mt-4 flex flex-col gap-3 rounded-xl border border-amber/25 bg-amber-soft px-4 py-3 text-sm leading-relaxed text-ink sm:flex-row sm:items-center sm:justify-between">
          <p>
            Clause analysis did not complete on this run, so the explanations above come from the deterministic rule pack and the
            standard question set.
          </p>
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 self-start rounded-full border border-forest/25 bg-card px-3.5 py-1.5 text-xs font-semibold text-ink transition hover:bg-mint/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest sm:self-auto"
          >
            <RotateCcw size={12} aria-hidden="true" />
            Analyze again
          </button>
        </div>
      ) : null}
    </section>
  );
}
