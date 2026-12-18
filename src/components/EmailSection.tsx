"use client";

import { Check, CircleAlert, Copy, Download, Mail, Printer, Sparkles, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { AnalysisResult, ApiErrorBody, DraftAskInput, DraftResult, ReceiptCall } from "@/lib/types";
import { Eyebrow, Spinner } from "./ui";

const DRAFT_TIMEOUT_MS = 100_000;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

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

interface StoredDraft extends DraftResult {
  signature: string;
  sentCount: number;
  detectedTitles: string[];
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
  const [draft, setDraft] = useState<StoredDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const [announcement, setAnnouncement] = useState("");
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const generateRef = useRef<HTMLButtonElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const focusPreviewRef = useRef(false);

  useEffect(() => {
    if (!focusPreviewRef.current || !draft) return;
    focusPreviewRef.current = false;
    previewRef.current?.focus();
  }, [draft]);

  useEffect(() => {
    return () => {
      if (copyTimer.current) clearTimeout(copyTimer.current);
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
      abortRef.current?.abort();
    };
  }, []);

  const selectedAsks = useMemo(() => asks.filter((ask) => selected.includes(ask.id)), [asks, selected]);

  const signature = useMemo(
    () =>
      JSON.stringify({
        ids: [...selected].sort(),
        tone,
        candidateName: candidateName.trim(),
        company: company.trim(),
        roleTitle: roleTitle.trim(),
      }),
    [selected, tone, candidateName, company, roleTitle],
  );

  const toggle = (id: string) => {
    setSelected((previous) => (previous.includes(id) ? previous.filter((item) => item !== id) : [...previous, id]));
  };

  const cancelDraft = () => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    abortRef.current?.abort();
  };

  const generate = async () => {
    if (busy || selectedAsks.length === 0) return;
    // Snapshot the selection so the "included asks" panel describes the draft
    // that was requested even if the user edits checkboxes afterward.
    const snapshot = selectedAsks;
    const requestSignature = signature;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    let timedOut = false;
    timeoutRef.current = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, DRAFT_TIMEOUT_MS);
    setBusy(true);
    setError(null);
    setCopyState("idle");
    try {
      const response = await fetch("/api/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          candidateName: candidateName.trim() || null,
          company: company.trim() || null,
          roleTitle: roleTitle.trim() || null,
          tone,
          asks: snapshot.map((ask) => ({ id: ask.id, title: ask.title, ask: ask.ask })),
          facts: {
            baseSalary: facts.baseSalary.value,
            optionCount: facts.optionCount.value,
            strikePrice: facts.strikePrice.value,
            targetBonusPercent: facts.targetBonusPercent.value,
          },
        }),
        signal: controller.signal,
      });
      const body = (await response.json().catch(() => null)) as (DraftResult & Partial<ApiErrorBody>) | null;
      if (!response.ok || !body || typeof body.subject !== "string" || typeof body.body !== "string") {
        if (body && Array.isArray(body.calls)) onAddCalls(body.calls);
        setError(body?.error?.message ?? "The draft did not come back as expected. Please try again.");
        window.setTimeout(() => generateRef.current?.focus(), 0);
        return;
      }
      onAddCalls(body.receipt.calls);
      const includedIds = Array.isArray(body.includedAskIds) ? body.includedAskIds : [];
      const detectedTitles = snapshot.filter((ask) => includedIds.includes(ask.id)).map((ask) => ask.title);
      focusPreviewRef.current = true;
      setDraft({
        subject: body.subject,
        body: body.body,
        includedAskIds: includedIds,
        receipt: body.receipt,
        signature: requestSignature,
        sentCount: snapshot.length,
        detectedTitles,
      });
      setCopyState("idle");
      setAnnouncement(`Draft ready. ${detectedTitles.length} of ${snapshot.length} sent asks detected in the wording.`);
    } catch (caught) {
      const aborted = caught instanceof DOMException && caught.name === "AbortError";
      if (aborted) {
        setError(
          timedOut
            ? "The draft timed out before the server replied. Please try again."
            : "Drafting was canceled. Your selections are unchanged.",
        );
      } else {
        setError("Could not reach OfferLens. Check your connection and try again.");
      }
      window.setTimeout(() => generateRef.current?.focus(), 0);
    } finally {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
      if (abortRef.current === controller) abortRef.current = null;
      setBusy(false);
    }
  };

  const draftText = draft ? `Subject: ${draft.subject}\n\n${draft.body}` : "";

  const copyDraft = async () => {
    if (!draft) return;
    if (await copyPlainText(draftText)) {
      setCopyState("copied");
      setAnnouncement("Draft email copied to the clipboard.");
      if (copyTimer.current) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopyState("idle"), 1800);
    } else {
      setCopyState("failed");
      setError("Could not copy automatically. Select the draft text and copy it manually.");
      setAnnouncement("Copy failed. Select the draft text and copy it manually.");
    }
  };

  const downloadDraft = () => {
    if (!draft) return;
    try {
      const blob = new Blob([draftText], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      const base = draft.subject.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || "negotiation-email";
      link.href = url;
      link.download = `${base}.txt`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setAnnouncement("Draft email downloaded as a text file.");
    } catch {
      setError("Could not download the draft in this browser. Use Copy email instead.");
    }
  };

  const printDraft = () => {
    if (!draft) return;
    // Print only the email in a clean same-origin window so the app chrome,
    // buttons, and other report sections never end up on paper.
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      const message = "Could not open a print view. Allow pop-ups for this site, or use Download instead.";
      setError(message);
      setAnnouncement(message);
      return;
    }
    const title = escapeHtml(draft.subject);
    const body = escapeHtml(draft.body);
    printWindow.document.open();
    printWindow.document.write(
      `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title><style>@page{margin:20mm}html{color:#15201c;background:#fff}body{margin:0;font-family:Georgia,"Times New Roman",serif;font-size:12pt;line-height:1.65}h1{font-family:"Segoe UI",Arial,sans-serif;font-size:11pt;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:#56615b;margin:0 0 4pt}p.subject{font-family:"Segoe UI",Arial,sans-serif;font-size:13pt;font-weight:600;margin:0 0 18pt;padding-bottom:12pt;border-bottom:1px solid #ddd}.body{white-space:pre-wrap;overflow-wrap:anywhere}</style></head><body><h1>Subject</h1><p class="subject">${title}</p><div class="body">${body}</div></body></html>`,
    );
    printWindow.document.close();
    printWindow.focus();
    printWindow.setTimeout(() => printWindow.print(), 100);
    setAnnouncement("Opened a print view of the draft email.");
  };

  const stale = draft !== null && draft.signature !== signature;

  return (
    <section id="email" className="scroll-mt-28">
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
      <div>
        <Eyebrow>06 · Negotiation email</Eyebrow>
        <h2 className="mt-2 font-serif text-3xl leading-tight text-ink sm:text-4xl">Turn the flags into a polite, specific ask.</h2>
        <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-ink-soft">
          Pick what you want to negotiate. Nexus Auto drafts the email using only the checked asks and your verified numbers, with no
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
                className="mt-1 w-full rounded-lg border border-line bg-paper/60 px-3 py-2 text-base text-ink outline-none transition focus:border-verify focus:bg-card focus:ring-2 focus:ring-verify/20 sm:text-sm"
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
                className="mt-1 w-full rounded-lg border border-line bg-paper/60 px-3 py-2 text-base text-ink outline-none transition focus:border-verify focus:bg-card focus:ring-2 focus:ring-verify/20 sm:text-sm"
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
                className="mt-1 w-full rounded-lg border border-line bg-paper/60 px-3 py-2 text-base text-ink outline-none transition focus:border-verify focus:bg-card focus:ring-2 focus:ring-verify/20 sm:text-sm"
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

          <div className="mt-5 flex items-stretch gap-2">
            <button
              ref={generateRef}
              type="button"
              onClick={generate}
              disabled={busy || selectedAsks.length === 0}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-forest px-4 py-3 text-sm font-semibold text-paper transition hover:bg-forest-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest disabled:cursor-not-allowed disabled:opacity-45"
            >
              {busy ? <Spinner size={16} /> : draft ? <Sparkles size={16} aria-hidden="true" /> : <Mail size={16} aria-hidden="true" />}
              {busy ? "Drafting with Nexus Auto…" : draft ? "Redraft email" : "Draft negotiation email"}
            </button>
            {busy ? (
              <button
                type="button"
                onClick={cancelDraft}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-line bg-card px-3.5 py-3 text-xs font-semibold text-ink-soft transition hover:border-brick/30 hover:bg-brick-soft hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
              >
                <X size={13} aria-hidden="true" />
                Cancel
              </button>
            ) : null}
          </div>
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
            <div
              id="draft-preview"
              ref={previewRef}
              tabIndex={-1}
              aria-label="Draft email preview"
              className="overflow-hidden rounded-2xl border border-line bg-card shadow-[0_1px_0_rgba(21,32,28,0.04)] outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
              aria-busy={busy}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-paper/50 px-5 py-3.5 sm:px-6">
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
                  Draft preview{stale ? " · from earlier settings" : ""}
                </p>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={copyDraft}
                    className="inline-flex items-center gap-1.5 rounded-full border border-line bg-card px-3 py-1.5 text-xs font-semibold text-ink transition hover:border-forest/30 hover:bg-mint/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
                  >
                    {copyState === "copied" ? <Check size={13} aria-hidden="true" className="text-verify" /> : <Copy size={13} aria-hidden="true" />}
                    {copyState === "copied" ? "Copied" : copyState === "failed" ? "Copy failed" : "Copy email"}
                  </button>
                  <button
                    type="button"
                    onClick={downloadDraft}
                    aria-label="Download draft email as a text file"
                    className="inline-flex items-center gap-1.5 rounded-full border border-line bg-card px-3 py-1.5 text-xs font-semibold text-ink transition hover:border-forest/30 hover:bg-mint/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
                  >
                    <Download size={13} aria-hidden="true" />
                    <span className="hidden sm:inline">Download</span>
                  </button>
                  <button
                    type="button"
                    onClick={printDraft}
                    aria-label="Print draft email"
                    className="inline-flex items-center gap-1.5 rounded-full border border-line bg-card px-3 py-1.5 text-xs font-semibold text-ink transition hover:border-forest/30 hover:bg-mint/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
                  >
                    <Printer size={13} aria-hidden="true" />
                    <span className="hidden sm:inline">Print</span>
                  </button>
                </div>
              </div>
              {stale ? (
                <p className="flex items-start gap-2 border-b border-amber/25 bg-amber-soft px-5 py-3 text-xs leading-relaxed text-ink sm:px-6">
                  <CircleAlert size={14} aria-hidden="true" className="mt-0.5 shrink-0 text-amber" />
                  <span>
                    You changed the asks, tone, or recipient details after this draft was generated. Select Redraft email to
                    match your current choices before sending.
                  </span>
                </p>
              ) : null}
              <div className="px-5 py-5 sm:px-7 sm:py-6">
                <p className="text-xs text-ink-faint">Subject</p>
                <p className="mt-0.5 break-words text-[17px] font-semibold leading-snug text-ink">{draft.subject}</p>
                <div className="my-4 border-t border-line" />
                <div className="whitespace-pre-wrap break-words text-[15px] leading-[1.75] text-ink">{draft.body}</div>
              </div>
              <div className="border-t border-line bg-paper/40 px-5 py-4 sm:px-7">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-faint">
                  Asks detected in this draft ({draft.detectedTitles.length} of {draft.sentCount} sent)
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {draft.detectedTitles.map((title) => (
                    <span key={title} className="rounded-full border border-line bg-card px-2.5 py-1 text-xs text-ink-soft">
                      {title}
                    </span>
                  ))}
                </div>
                <p className="mt-3 text-xs leading-relaxed text-ink-faint">
                  {draft.detectedTitles.length < draft.sentCount
                    ? `${draft.sentCount - draft.detectedTitles.length} sent ask${draft.sentCount - draft.detectedTitles.length === 1 ? " was" : "s were"} not detected by a keyword check, which paraphrasing can miss. Every sent ask went to the model; read the draft to confirm wording. `
                    : "Detection is a keyword check, not proof of intent; read the draft to confirm wording. "}
                  Drafted by Nexus Auto. Check the wording and numbers before you send; the call and its cost are recorded in the
                  receipt below.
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
                It will mention only the asks you check, nothing else, and stay short enough that a hiring manager actually
                reads it.
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
