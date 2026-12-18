"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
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
  if (pageEnd && pageEnd !== page) return `pp. ${page}-${pageEnd}`;
  return `p. ${page}`;
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function QuoteDialog({ target, onClose }: { target: QuoteTarget | null; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const open = target !== null;

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const backgrounds = Array.from(document.querySelectorAll<HTMLElement>("main, header, footer"));
    const previousInert = backgrounds.map((element) => element.hasAttribute("inert"));
    for (const element of backgrounds) element.setAttribute("inert", "");

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab") return;
      const dialog = dialogRef.current;
      if (!dialog) return;
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter((element) => {
        return element.offsetParent !== null || element === document.activeElement;
      });
      if (focusable.length === 0) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (event.shiftKey) {
        if (active === first || !dialog.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || !dialog.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const frame = requestAnimationFrame(() => closeRef.current?.focus());
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      backgrounds.forEach((element, index) => {
        if (!previousInert[index]) element.removeAttribute("inert");
      });
      if (opener && document.contains(opener)) opener.focus();
    };
  }, [open, onClose]);

  if (!target) return null;
  // The dialog is portaled to <body> so setting `inert` on main, header, and
  // footer never blocks focus or clicks inside the dialog itself.
  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-6"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="quote-dialog-title"
        aria-describedby="quote-dialog-desc"
        tabIndex={-1}
        className="relative max-h-[88vh] w-full max-w-xl overflow-y-auto rounded-t-3xl border border-line bg-card p-6 shadow-2xl outline-none sm:rounded-3xl sm:p-8"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-ink-faint">
              {target.kind === "verified" ? "Verified against your document" : "Dropped model value"}
            </p>
            <h3 id="quote-dialog-title" className="mt-1 break-words font-serif text-2xl leading-tight text-ink">
              {target.label}
            </h3>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close quote"
            className="shrink-0 rounded-full border border-line p-2 text-ink-soft transition hover:bg-paper-deep hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        {target.kind === "verified" ? (
          <>
            <div className="relative mt-6 rounded-2xl border border-verify/20 bg-mint/50 p-5 pl-12">
              <Quote aria-hidden="true" size={22} className="absolute left-4 top-5 text-verify" />
              <blockquote className="break-words font-serif text-[1.12rem] leading-relaxed text-ink">“{target.quote}”</blockquote>
            </div>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm">
              <span className="inline-flex min-w-0 flex-wrap items-center gap-2 text-ink-soft">
                <FileText size={15} aria-hidden="true" className="shrink-0" />
                <span className="break-all">{target.documentName}</span>
                <span className="text-ink-faint">·</span>
                <span className="font-medium text-ink">{pageLabel(target.page, target.pageEnd)}</span>
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-verify/25 bg-mint px-2.5 py-1 text-xs font-semibold text-verify">
                <CircleCheck size={14} aria-hidden="true" />
                Found verbatim in the PDF text
              </span>
            </div>
            <p id="quote-dialog-desc" className="mt-4 text-xs leading-relaxed text-ink-faint">
              OfferLens checked this excerpt character-for-character against the extracted PDF text (ignoring line wraps and
              typographic quote marks). A paraphrase or invented quote would have been dropped.
            </p>
          </>
        ) : (
          <>
            <div className="mt-6 rounded-2xl border border-amber/25 bg-amber-soft p-5">
              <div className="flex items-start gap-2.5">
                <TriangleAlert size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-amber" />
                <div className="min-w-0">
                  <p id="quote-dialog-desc" className="break-words text-sm font-medium leading-relaxed text-ink">
                    {target.message}
                  </p>
                  {target.quote ? (
                    <p className="mt-3 break-all border-t border-amber/20 pt-3 font-mono text-[13px] leading-relaxed text-ink-soft">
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
    </div>,
    document.body,
  );
}
