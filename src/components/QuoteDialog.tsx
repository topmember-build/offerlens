"use client";

import { useEffect, useRef } from "react";
import { CircleCheck, FileText, Quote, TriangleAlert, X } from "lucide-react";

export type QuoteTarget =
  | {
      kind: "verified";
      label: string;
      quote: string;
      documentName: string;
      page: number;
      pageEnd?: number;
    }
  | {
      kind: "dropped";
      label: string;
      quote: string | null;
      message: string;
    };

export function pageLabel(page: number, pageEnd?: number): string {
  if (pageEnd && pageEnd !== page) return `pp. ${page}–${pageEnd}`;
  return `p. ${page}`;
}

export function QuoteDialog({ target, onClose }: { target: QuoteTarget | null; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!target) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [target, onClose]);

  if (!target) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-6"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={target.kind === "verified" ? "Verified source quote" : "Dropped model value"}
        className="relative max-h-[88vh] w-full max-w-xl overflow-y-auto rounded-t-3xl border border-line bg-card p-6 shadow-2xl sm:rounded-3xl sm:p-8"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-ink-faint">
              {target.kind === "verified" ? "Verified against your document" : "Rejected by the quote verifier"}
            </p>
            <h3 className="mt-1 font-serif text-2xl leading-tight text-ink">{target.label}</h3>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close quote"
            className="rounded-full border border-line p-2 text-ink-soft transition hover:bg-paper-deep hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        {target.kind === "verified" ? (
          <>
            <div className="relative mt-6 rounded-2xl border border-verify/20 bg-mint/50 p-5 pl-12">
              <Quote aria-hidden="true" size={22} className="absolute left-4 top-5 text-verify" />
              <blockquote className="font-serif text-[1.12rem] leading-relaxed text-ink">“{target.quote}”</blockquote>
            </div>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm">
              <span className="inline-flex items-center gap-2 text-ink-soft">
                <FileText size={15} aria-hidden="true" />
                {target.documentName}
                <span className="text-ink-faint">·</span>
                <span className="font-medium text-ink">{pageLabel(target.page, target.pageEnd)}</span>
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-verify/25 bg-mint px-2.5 py-1 text-xs font-semibold text-verify">
                <CircleCheck size={14} aria-hidden="true" />
                Found verbatim in the PDF text
              </span>
            </div>
            <p className="mt-4 text-xs leading-relaxed text-ink-faint">
              OfferLens checked this excerpt character-for-character against the extracted PDF text (ignoring line wraps and
              typographic quote marks). A paraphrase or invented quote would have been dropped.
            </p>
          </>
        ) : (
          <>
            <div className="mt-6 rounded-2xl border border-amber/25 bg-amber-soft p-5">
              <div className="flex items-start gap-2.5">
                <TriangleAlert size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-amber" />
                <div>
                  <p className="text-sm font-medium leading-relaxed text-ink">{target.message}</p>
                  {target.quote ? (
                    <p className="mt-3 border-t border-amber/20 pt-3 font-mono text-[13px] leading-relaxed text-ink-soft">
                      Model-supplied quote: “{target.quote}”
                    </p>
                  ) : null}
                </div>
              </div>
            </div>
            <p className="mt-4 text-xs leading-relaxed text-ink-faint">
              The extracted value was thrown away rather than shown, because OfferLens only displays facts it can point to in
              your documents.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
