"use client";

import { useCallback, useMemo, useState } from "react";
import { CircleAlert, Info, RotateCcw } from "lucide-react";
import { fmtCostUSD, fmtDateISO } from "@/lib/format";
import { summarizeReceipt } from "@/lib/pricing";
import { TERM_DEFS, verifiedTermCount } from "@/lib/terms";
import type { AnalysisResult, ReceiptCall } from "@/lib/types";
import { AskSection } from "./AskSection";
import { EmailSection } from "./EmailSection";
import { EquityCalculator } from "./EquityCalculator";
import { FlagsSection } from "./FlagsSection";
import { QuestionsSection } from "./QuestionsSection";
import { QuoteDialog, type QuoteTarget } from "./QuoteDialog";
import { ReceiptSection } from "./ReceiptSection";
import { TermSheet } from "./TermSheet";
import { Eyebrow } from "./ui";

function StatCard({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-2xl border border-line bg-card/90 px-4 py-3.5">
      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-faint">{label}</p>
      <p className="mt-1 text-[1.6rem] font-semibold leading-tight tracking-tight text-ink tabular">{value}</p>
      <p className="mt-1 text-xs leading-snug text-ink-faint">{sub}</p>
    </div>
  );
}

export function Report({
  result,
  calls,
  onAddCalls,
  onRetry,
}: {
  result: AnalysisResult;
  calls: ReceiptCall[];
  onAddCalls: (calls: ReceiptCall[]) => void;
  onRetry: () => void;
}) {
  const [quote, setQuote] = useState<QuoteTarget | null>(null);
  const closeQuote = useCallback(() => setQuote(null), []);

  const counts = useMemo(() => verifiedTermCount(result.facts), [result.facts]);
  const totals = useMemo(() => summarizeReceipt(calls).totals, [calls]);
  const highCount = result.flags.filter((flag) => flag.severity === "high").length;
  const extraCount = result.flags.filter((flag) => flag.origin === "model").length;
  const quotesChecked = result.quotesChecked;
  const quotesVerified = result.quotesVerified;

  const company = result.facts.company.value;
  const title = result.facts.title.value;
  const candidate = result.facts.candidateName.value;
  const startDate = result.facts.startDate.value;
  const heading = [company, title].filter(Boolean).join(": ") || "Offer analysis";

  const meta = [
    candidate ? `Prepared for ${candidate}` : null,
    startDate ? `Start date ${fmtDateISO(startDate)}` : null,
    `${result.documents.length} document${result.documents.length === 1 ? "" : "s"}`,
    `Analyzed ${new Date(result.analyzedAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}`,
    `${(result.elapsedMs / 1000).toFixed(1)}s run`,
  ].filter((item): item is string => Boolean(item));

  const navItems: Array<{ href: string; label: string }> = [
    { href: "#term-sheet", label: "Term sheet" },
    { href: "#flags", label: `Flags · ${result.flags.length}` },
    { href: "#questions", label: `Questions · ${result.questions.length}` },
    { href: "#equity-math", label: "Equity math" },
    { href: "#ask", label: "Follow-up Q&A" },
    { href: "#email", label: "Negotiation email" },
    { href: "#receipt", label: `Nexus receipt · ${calls.length} call${calls.length === 1 ? "" : "s"}` },
  ];

  return (
    <>
      <p className="sr-only" role="status" aria-live="polite">
        Analysis ready: {counts.verified} of {TERM_DEFS.length} terms verified, {result.flags.length} clause flags,{" "}
        {result.questions.length} recruiter questions.
      </p>
      <div className="rise-in">
        <div className="relative overflow-hidden rounded-3xl border border-line bg-card p-6 shadow-[0_24px_60px_-34px_rgba(21,32,28,0.35)] sm:p-8 lg:p-10">
          <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-mint/70 blur-2xl" />
          <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 right-24 h-48 w-48 rounded-full bg-amber-soft/70 blur-2xl" />

          <div className="relative">
            <Eyebrow>Offer analysis · {result.live ? "Nexus Auto live run" : "Sample"}</Eyebrow>

            <h1
              id="phase-heading"
              tabIndex={-1}
              className="mt-3 max-w-4xl font-serif text-[2rem] leading-[1.08] tracking-tight text-ink outline-none sm:text-[2.75rem]"
            >
              {heading}
            </h1>
            <p className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-ink-faint">
              {meta.map((item, index) => (
                <span key={item} className="inline-flex items-center gap-2">
                  {index > 0 ? <span aria-hidden="true" className="h-1 w-1 rounded-full bg-line" /> : null}
                  {item}
                </span>
              ))}
            </p>

            <p className="mt-5 max-w-3xl font-serif text-[1.2rem] leading-relaxed text-ink-soft sm:text-[1.3rem]">{result.summary}</p>

            {result.notices.length > 0 ? (
              <ul className="mt-5 space-y-2">
                {result.notices.map((notice, index) => (
                  <li key={index} className="flex items-start gap-2.5 rounded-xl border border-amber/25 bg-amber-soft px-3.5 py-3 text-sm leading-relaxed text-ink">
                    <CircleAlert size={17} aria-hidden="true" className="mt-0.5 shrink-0 text-amber" />
                    <span>{notice}</span>
                  </li>
                ))}
              </ul>
            ) : null}

            <div className="mt-7 grid grid-cols-2 gap-3 xl:grid-cols-4">
              <StatCard
                label="Terms verified"
                value={`${counts.verified} / ${TERM_DEFS.length}`}
                sub={`${counts.notStated} not stated · ${counts.unverified} value${counts.unverified === 1 ? "" : "s"} dropped`}
              />
              <StatCard
                label="Clause flags"
                value={String(result.flags.length)}
                sub={`${highCount} high priority · ${extraCount} added by model`}
              />
              <StatCard
                label="Quotes verified"
                value={`${quotesVerified} / ${quotesChecked}`}
                sub={
                  result.quotesDropped === 0
                    ? quotesChecked > 0
                      ? "every checked quote matched verbatim"
                      : "no quotes were checked"
                    : `${result.quotesDropped} value${result.quotesDropped === 1 ? "" : "s"} dropped · ${quotesVerified} quote${quotesVerified === 1 ? "" : "s"} matched`
                }
              />
              <StatCard
                label="Nexus receipt"
                value={calls.length > 0 && totals.pricedCalls > 0 ? fmtCostUSD(totals.actualCostUsd) : calls.length > 0 ? "n/a" : "$0"}
                sub={`${calls.length} call${calls.length === 1 ? "" : "s"}${
                  totals.pricedCalls > 0 && totals.savingsPct !== null ? ` · ${totals.savingsPct.toFixed(0)}% below Opus 5.5` : ""
                }${totals.unpricedCalls > 0 ? ` · ${totals.unpricedCalls} unpriced` : ""}`}
              />
            </div>

            {result.degraded.analysis ? (
              <div className="mt-4 flex flex-col gap-3 rounded-xl border border-amber/25 bg-amber-soft px-3.5 py-3 text-xs leading-relaxed text-ink sm:flex-row sm:items-center sm:justify-between">
                <p className="flex items-start gap-2">
                  <Info size={14} aria-hidden="true" className="mt-0.5 shrink-0 text-amber" />
                  <span>
                    Clause explanations and questions came from OfferLens&apos;s deterministic fallback on this run. Everything
                    shown is still grounded in verified quotes and code.
                  </span>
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
          </div>
        </div>
      </div>

      <nav
        aria-label="Report sections"
        className="sticky top-16 z-30 -mx-4 mt-6 border-y border-line/80 bg-paper/90 px-4 backdrop-blur-md sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8"
      >
        <div className="mx-auto flex max-w-7xl items-center gap-1 overflow-x-auto py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {navItems.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="whitespace-nowrap rounded-full px-3 py-1.5 text-[13px] font-medium text-ink-soft transition hover:bg-card hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
            >
              {item.label}
            </a>
          ))}
        </div>
      </nav>

      <div className="mt-12 space-y-20 sm:mt-14 sm:space-y-24">
        <TermSheet result={result} onOpenQuote={setQuote} />
        <FlagsSection result={result} onOpenQuote={setQuote} onRetry={onRetry} />
        <QuestionsSection questions={result.questions} />
        <EquityCalculator result={result} />
        <AskSection result={result} onAddCalls={onAddCalls} />
        <EmailSection result={result} onAddCalls={onAddCalls} />
        <ReceiptSection calls={calls} />
      </div>

      <QuoteDialog target={quote} onClose={closeQuote} />
    </>
  );
}
