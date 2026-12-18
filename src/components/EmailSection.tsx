"use client";

import { Check, CircleAlert, Copy, Mail, Sparkles } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { AnalysisResult, ApiErrorBody, DraftAskInput, DraftResult, ReceiptCall } from "@/lib/types";
import { Eyebrow, Spinner } from "./ui";

async function copyPlainText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(area);
      return ok;
    } catch {
      return false;
    }
  }
}

export function EmailSection({
  result,
  onAddCalls,
}: {
  result: AnalysisResult;
  onAddCalls: (calls: ReceiptCall[]) => void;
}) {
  const { facts, flags } = result;

  const asks = useMemo<DraftAskInput[]>(() => {
    const fromFlags: DraftAskInput[] = flags.map((flag) => ({ id: flag.id, title: flag.title, ask: flag.ask }));
    if (fromFlags.length > 0) return fromFlags;
    return [
      {
        id: "clarity-call",
        title: "Walk through the open terms together",
        ask: "Ask for a brief call to confirm the open terms in the offer packet and share the full equity plan documents.",
      },
    ];
  }, [flags]);

  const defaultSelected = useMemo(() => {
    // Start with only the high-priority asks so the first draft stays short;
    // everything else is one click away.
    const high = flags.filter((flag) => flag.severity === "high").map((flag) => flag.id);
    if (high.length > 0) return high;
    const medium = flags.filter((flag) => flag.severity === "medium").map((flag) => flag.id);
    if (medium.length > 0) return medium;
    return asks.map((ask) => ask.id);
  }, [flags, asks]);

  const [selected, setSelected] = useState<string[]>(defaultSelected);
  const [tone, setTone] = useState<"friendly" | "direct">("friendly");
  const [candidateName, setCandidateName] = useState(facts.candidateName.value ?? "");
  const [company, setCompany] = useState(facts.company.value ?? "");
  const [roleTitle, setRoleTitle] = useState(facts.title.value ?? "");
  const [draft, setDraft] = useState<DraftResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimer.current) clearTimeout(copyTimer.current);
    };
  }, []);

  const selectedAsks = useMemo(() => asks.filter((ask) => selected.includes(ask.id)), [asks, selected]);

  const toggle = (id: string) => {
    setSelected((previous) => (previous.includes(id) ? previous.filter((item) => item !== id) : [...previous, id]));
  };

  const generate = async () => {
    if (busy || selectedAsks.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          candidateName: candidateName.trim() || null,
          company: company.trim() || null,
          roleTitle: roleTitle.trim() || null,
          tone,
          asks: selectedAsks.map((ask) => ({ id: ask.id, title: ask.title, ask: ask.ask })),
          facts: {
            baseSalary: facts.baseSalary.value,
            optionCount: facts.optionCount.value,
            strikePrice: facts.strikePrice.value,
            targetBonusPercent: facts.targetBonusPercent.value,
          },
        }),
      });
      const body = (await response.json().catch(() => null)) as (DraftResult & Partial<ApiErrorBody>) | null;
      if (!response.ok || !body || typeof body.subject !== "string" || typeof body.body !== "string") {
        if (body && Array.isArray(body.calls)) onAddCalls(body.calls);
        setError(body?.error?.message ?? "The draft did not come back as expected. Please try again.");
        return;
      }
      onAddCalls(body.receipt.calls);
      setDraft({ subject: body.subject, body: body.body, includedAskIds: body.includedAskIds ?? [], receipt: body.receipt });
      setCopied(false);
    } catch {
      setError("Could not reach OfferLens. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const copyDraft = async () => {
    if (!draft) return;
    const text = `Subject: ${draft.subject}\n\n${draft.body}`;
    if (await copyPlainText(text)) {
      setCopied(true);
      if (copyTimer.current) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopied(false), 1800);
    }
  };

  const includedTitles = draft ? selectedAsks.filter((ask) => draft.includedAskIds.includes(ask.id)).map((ask) => ask.title) : [];

  return (
    <section id="email" className="scroll-mt-28">
      <div>
        <Eyebrow>06 · Negotiation email</Eyebrow>
        <h2 className="mt-2 font-serif text-3xl leading-tight text-ink sm:text-4xl">Turn the flags into a polite, specific ask.</h2>
        <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-ink-soft">
          Pick what you want to negotiate. Nexus Auto drafts the email using only the checked asks and your verified numbers — no
          invented deadlines or promises.
        </p>
      </div>

      <div className="mt-7 grid gap-5 lg:grid-cols-[minmax(0,430px)_minmax(0,1fr)]">
        <div className="rounded-2xl border border-line bg-card p-5 sm:p-6">
          <h3 className="flex items-center gap-2 font-serif text-xl text-ink">
            <Mail size={18} aria-hidden="true" className="text-verify" />
            Build your ask
          </h3>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="draft-candidate" className="block text-xs font-medium text-ink-soft">
                Your name
              </label>
              <input
                id="draft-candidate"
                value={candidateName}
                onChange={(event) => setCandidateName(event.target.value.slice(0, 120))}
                placeholder="[Your name]"
                autoComplete="off"
                className="mt-1 w-full rounded-lg border border-line bg-paper/60 px-3 py-2 text-sm text-ink outline-none transition focus:border-verify focus:bg-card focus:ring-2 focus:ring-verify/20"
              />
            </div>
            <div>
              <label htmlFor="draft-company" className="block text-xs font-medium text-ink-soft">
                Company
              </label>
              <input
                id="draft-company"
                value={company}
                onChange={(event) => setCompany(event.target.value.slice(0, 160))}
                placeholder="the company"
                autoComplete="off"
                className="mt-1 w-full rounded-lg border border-line bg-paper/60 px-3 py-2 text-sm text-ink outline-none transition focus:border-verify focus:bg-card focus:ring-2 focus:ring-verify/20"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="draft-role" className="block text-xs font-medium text-ink-soft">
                Role
              </label>
              <input
                id="draft-role"
                value={roleTitle}
                onChange={(event) => setRoleTitle(event.target.value.slice(0, 160))}
                placeholder="the role"
                autoComplete="off"
                className="mt-1 w-full rounded-lg border border-line bg-paper/60 px-3 py-2 text-sm text-ink outline-none transition focus:border-verify focus:bg-card focus:ring-2 focus:ring-verify/20"
              />
            </div>
          </div>

          <div className="mt-5">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-faint">Tone</p>
            <div className="mt-1.5 inline-flex rounded-full border border-line bg-paper/60 p-1" role="group" aria-label="Email tone">
              {(["friendly", "direct"] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setTone(option)}
                  aria-pressed={tone === option}
                  className={
                    tone === option
                      ? "rounded-full bg-forest px-4 py-1.5 text-sm font-semibold text-paper transition"
                      : "rounded-full px-4 py-1.5 text-sm font-medium text-ink-soft transition hover:text-ink"
                  }
                >
                  {option === "friendly" ? "Warm & friendly" : "Direct"}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-5">
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-faint">Asks to include</p>
              <span className="text-xs text-ink-faint tabular">
                {selectedAsks.length} of {asks.length} selected
              </span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSelected(flags.filter((flag) => flag.severity === "high").map((flag) => flag.id))}
                className="rounded-full border border-line bg-paper/60 px-2.5 py-1 text-[11px] font-medium text-ink-soft transition hover:border-forest/30 hover:bg-mint/50 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
              >
                High priority only
              </button>
              <button
                type="button"
                onClick={() =>
                  setSelected(
                    flags.filter((flag) => flag.severity === "high" || flag.severity === "medium").map((flag) => flag.id),
                  )
                }
                className="rounded-full border border-line bg-paper/60 px-2.5 py-1 text-[11px] font-medium text-ink-soft transition hover:border-forest/30 hover:bg-mint/50 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
              >
                High + medium
              </button>
              <button
                type="button"
                onClick={() => setSelected([])}
                className="rounded-full border border-line bg-paper/60 px-2.5 py-1 text-[11px] font-medium text-ink-soft transition hover:border-forest/30 hover:bg-mint/50 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
              >
                Clear
              </button>
            </div>
            <ul className="mt-2.5 space-y-2">
              {asks.map((ask) => {
                const checked = selected.includes(ask.id);
                const flag = flags.find((item) => item.id === ask.id);
                return (
                  <li key={ask.id}>
                    <label
                      className={
                        checked
                          ? "flex cursor-pointer items-start gap-3 rounded-xl border border-verify/30 bg-mint/40 px-3.5 py-3 transition"
                          : "flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-paper/40 px-3.5 py-3 transition hover:border-forest/25"
                      }
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggle(ask.id)}
                        className="mt-1 h-4 w-4 shrink-0 accent-[#0e7c66]"
                      />
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold text-ink">
                          {flag?.title ?? ask.title}
                          {flag ? (
                            <span className="ml-2 rounded-full border border-line bg-card px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-ink-faint">
                              {flag.severity}
                            </span>
                          ) : null}
                        </span>
                        <span className="mt-0.5 block text-xs leading-relaxed text-ink-soft">{ask.ask}</span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </div>

          <button
            type="button"
            onClick={generate}
            disabled={busy || selectedAsks.length === 0}
            className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-forest px-4 py-3 text-sm font-semibold text-paper transition hover:bg-forest-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest disabled:cursor-not-allowed disabled:opacity-45"
          >
            {busy ? <Spinner size={16} /> : draft ? <Sparkles size={16} aria-hidden="true" /> : <Mail size={16} aria-hidden="true" />}
            {busy ? "Drafting with Nexus Auto…" : draft ? "Redraft email" : "Draft negotiation email"}
          </button>
          <p className="mt-2 text-center text-xs text-ink-faint">
            {selectedAsks.length === 0
              ? "Check at least one ask to draft an email."
              : "Only the checked asks are sent to the model. Nothing is emailed automatically."}
          </p>

          {error ? (
            <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-brick/25 bg-brick-soft px-3.5 py-3 text-sm leading-relaxed text-ink" role="alert">
              <CircleAlert size={17} aria-hidden="true" className="mt-0.5 shrink-0 text-brick" />
              <span>{error}</span>
            </div>
          ) : null}
        </div>

        <div className="min-w-0">
          {draft ? (
            <div className="overflow-hidden rounded-2xl border border-line bg-card shadow-[0_1px_0_rgba(21,32,28,0.04)]">
              <div className="flex items-center justify-between gap-3 border-b border-line bg-paper/50 px-5 py-3.5 sm:px-6">
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-faint">Draft preview</p>
                <button
                  type="button"
                  onClick={copyDraft}
                  className="inline-flex items-center gap-1.5 rounded-full border border-line bg-card px-3 py-1.5 text-xs font-semibold text-ink transition hover:border-forest/30 hover:bg-mint/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
                >
                  {copied ? <Check size={13} aria-hidden="true" className="text-verify" /> : <Copy size={13} aria-hidden="true" />}
                  {copied ? "Copied" : "Copy email"}
                </button>
              </div>
              <div className="px-5 py-5 sm:px-7 sm:py-6">
                <p className="text-xs text-ink-faint">Subject</p>
                <p className="mt-0.5 text-[17px] font-semibold leading-snug text-ink">{draft.subject}</p>
                <div className="my-4 border-t border-line" />
                <div className="whitespace-pre-wrap text-[15px] leading-[1.75] text-ink">{draft.body}</div>
              </div>
              <div className="border-t border-line bg-paper/40 px-5 py-4 sm:px-7">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-faint">
                  Included asks ({includedTitles.length})
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {includedTitles.map((title) => (
                    <span key={title} className="rounded-full border border-line bg-card px-2.5 py-1 text-xs text-ink-soft">
                      {title}
                    </span>
                  ))}
                </div>
                <p className="mt-3 text-xs leading-relaxed text-ink-faint">
                  Drafted by Nexus Auto. Check the wording and numbers before you send; the call and its cost are recorded in
                  the receipt below.
                </p>
              </div>
            </div>
          ) : (
            <div className="flex h-full min-h-[260px] flex-col items-center justify-center rounded-2xl border border-dashed border-line bg-card/60 px-6 py-10 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-mint text-verify">
                <Mail size={20} aria-hidden="true" />
              </span>
              <p className="mt-4 font-serif text-2xl text-ink">Your draft will appear here.</p>
              <p className="mt-2 max-w-md text-sm leading-relaxed text-ink-soft">
                It will mention only the asks you check — nothing else — and stay short enough that a hiring manager actually
                reads it.
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
