"use client";

import { CircleCheck, FileText, Quote, ShieldAlert } from "lucide-react";
import { useMemo } from "react";
import { pageLabel, type QuoteTarget } from "./QuoteDialog";
import { Eyebrow } from "./ui";
import { formatTermValue, TERM_DEFS, TERM_GROUPS, verifiedTermCount } from "@/lib/terms";
import type { AnalysisResult, FactKey, IssueCode } from "@/lib/types";

const ISSUE_LABELS: Record<IssueCode, string> = {
  quote_missing: "Quote missing",
  quote_unverified: "Quote not found verbatim",
  value_invalid: "Value could not be parsed",
  value_unsupported: "Quote does not state this value",
  malformed_field: "Malformed field entry",
};

export function TermSheet({
  result,
  onOpenQuote,
}: {
  result: AnalysisResult;
  onOpenQuote: (target: QuoteTarget) => void;
}) {
  const { facts, issues } = result;
  const counts = useMemo(() => verifiedTermCount(facts), [facts]);
  const missing = TERM_DEFS.filter((def) => !(facts[def.key].status === "verified" && facts[def.key].value !== null));
  const droppedIssues = issues;

  const titleFor = (key: FactKey): string => TERM_DEFS.find((def) => def.key === key)?.label ?? key;

  return (
    <section id="term-sheet" className="scroll-mt-28">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <Eyebrow>01 · Verified term sheet</Eyebrow>
          <h2 className="mt-2 font-serif text-3xl leading-tight text-ink sm:text-4xl">Every term, tied to the line it came from.</h2>
          <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-ink-soft">
            A fact is shown only when Nexus Auto supplied a quote, OfferLens found that quote verbatim in your PDF, and the
            quote states that value. Click any verified row to read the source.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2 rounded-2xl border border-verify/20 bg-mint/60 px-4 py-3 text-sm">
          <CircleCheck size={18} aria-hidden="true" className="text-verify" />
          <span className="font-semibold text-ink">
            {counts.verified} of {TERM_DEFS.length} terms verified
          </span>
        </div>
      </div>

      <div className="mt-7 grid gap-5 lg:grid-cols-3">
        {TERM_GROUPS.map((group) => {
          const defs = TERM_DEFS.filter((def) => def.group === group.id);
          const verifiedDefs = defs.filter((def) => facts[def.key].status === "verified" && facts[def.key].value !== null);
          return (
            <div key={group.id} className="flex flex-col rounded-2xl border border-line bg-card shadow-[0_1px_0_rgba(21,32,28,0.04)]">
              <div className="border-b border-line px-5 py-4">
                <h3 className="font-serif text-xl text-ink">{group.title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-ink-faint">{group.blurb}</p>
              </div>
              {verifiedDefs.length === 0 ? (
                <p className="px-5 py-6 text-sm leading-relaxed text-ink-faint">
                  No verified terms in this group. {group.id === "equity" ? "This packet may not include an equity grant." : ""}
                </p>
              ) : (
                <ul className="divide-y divide-line/80">
                  {verifiedDefs.map((def) => {
                    const field = facts[def.key];
                    const value = field.value;
                    const source = field.source;
                    const quote = field.quote;
                    if (value === null || !source || !quote) return null;
                    return (
                      <li key={def.key}>
                        <button
                          type="button"
                          onClick={() =>
                            onOpenQuote({
                              kind: "verified",
                              label: titleFor(def.key),
                              quote,
                              documentName: source.documentName,
                              page: source.page,
                              ...(source.pageEnd ? { pageEnd: source.pageEnd } : {}),
                            })
                          }
                          className="group flex w-full items-start justify-between gap-3 px-5 py-3.5 text-left transition hover:bg-mint/40 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-forest"
                          aria-label={`${titleFor(def.key)}: ${formatTermValue(def.key, value)}. View verified quote from ${source.documentName}, ${pageLabel(source.page, source.pageEnd)}`}
                        >
                          <span className="min-w-0">
                            <span className="block text-[12px] font-medium text-ink-faint">{titleFor(def.key)}</span>
                            <span className="mt-0.5 block text-[15px] font-semibold leading-snug text-ink">
                              {formatTermValue(def.key, value)}
                            </span>
                            <span className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] text-ink-faint">
                              <CircleCheck size={12} aria-hidden="true" className="text-verify" />
                              <FileText size={12} aria-hidden="true" />
                              <span className="max-w-[150px] truncate">{source.documentName}</span>
                              <span>· {pageLabel(source.page, source.pageEnd)}</span>
                            </span>
                          </span>
                          <span className="mt-1 shrink-0 rounded-full border border-line bg-paper/70 p-1.5 text-ink-faint transition group-hover:border-verify/30 group-hover:bg-mint group-hover:text-verify">
                            <Quote size={13} aria-hidden="true" />
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-5 flex flex-col gap-3">
        {missing.length > 0 ? (
          <details className="group rounded-2xl border border-dashed border-line bg-paper/50 px-5 py-4">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-medium text-ink-soft [&::-webkit-details-marker]:hidden">
              <span>
                Not stated in this packet <span className="text-ink-faint">({missing.length})</span>
              </span>
              <span className="text-xs text-ink-faint transition group-open:rotate-180">▾</span>
            </summary>
            <p className="mt-2 text-xs leading-relaxed text-ink-faint">
              OfferLens never fills gaps with typical startup terms. If a term matters, ask the recruiter for it in writing.
            </p>
            <ul className="mt-3 flex flex-wrap gap-2">
              {missing.map((def) => (
                <li
                  key={def.key}
                  className="rounded-full border border-line bg-card px-3 py-1 text-xs text-ink-soft"
                  title={
                    facts[def.key].status === "unverified"
                      ? "The model's value was dropped because its quote or value did not pass verification"
                      : "Not found in the documents"
                  }
                >
                  {def.label}
                  {facts[def.key].status === "unverified" ? " · dropped" : ""}
                </li>
              ))}
            </ul>
          </details>
        ) : null}

        {droppedIssues.length > 0 ? (
          <details className="group rounded-2xl border border-amber/25 bg-amber-soft/50 px-5 py-4">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-medium text-ink [&::-webkit-details-marker]:hidden">
              <span className="inline-flex items-center gap-2">
                <ShieldAlert size={16} aria-hidden="true" className="text-amber" />
                Dropped model value{droppedIssues.length === 1 ? "" : "s"} ({droppedIssues.length})
              </span>
              <span className="text-xs text-ink-faint transition group-open:rotate-180">▾</span>
            </summary>
            <ul className="mt-3 space-y-2">
              {droppedIssues.map((issue, index) => (
                <li key={`${issue.field}-${index}`}>
                  <button
                    type="button"
                    onClick={() =>
                      onOpenQuote({
                        kind: "dropped",
                        label: titleFor(issue.field as FactKey),
                        quote: issue.quote ?? null,
                        message: issue.message,
                      })
                    }
                    className="w-full rounded-xl border border-amber/20 bg-card px-3.5 py-2.5 text-left text-xs leading-relaxed text-ink-soft transition hover:border-amber/40 hover:bg-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
                  >
                    <span className="font-semibold text-ink">{titleFor(issue.field as FactKey)}</span>
                    <span className="mt-0.5 block text-[11px] font-semibold uppercase tracking-[0.08em] text-amber">
                      {ISSUE_LABELS[issue.code]}
                    </span>
                    <span className="mt-1 block">{issue.message}</span>
                    {issue.quote ? (
                      <span className="mt-1 block truncate font-mono text-[11px] text-ink-faint">“{issue.quote}”</span>
                    ) : null}
                  </button>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs leading-relaxed text-ink-faint">
              This is the safety net working: a value the model got wrong or could not source never reaches your term sheet.
            </p>
          </details>
        ) : null}
      </div>
    </section>
  );
}
