"use client";

import { useRef } from "react";
import { ArrowRight, CircleAlert, FileText, Upload, X } from "lucide-react";
import { MAX_FILES, MAX_FILE_BYTES, MAX_TEXT_CHARS, MAX_TOTAL_UPLOAD_BYTES } from "@/lib/limits";
import { cx } from "./ui";

export type IntakeTab = "sample" | "upload" | "paste";

export interface IntakeState {
  tab: IntakeTab;
  files: File[];
  text: string;
  validationError: string | null;
}

export const EMPTY_INTAKE: IntakeState = {
  tab: "sample",
  files: [],
  text: "",
  validationError: null,
};

const TABS: Array<{ id: IntakeTab; label: string }> = [
  { id: "sample", label: "Sample packet" },
  { id: "upload", label: "Upload PDFs" },
  { id: "paste", label: "Paste text" },
];

const MIN_PASTE_CHARS = 60;

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export interface IntakeProps {
  state: IntakeState;
  onChange: (patch: Partial<IntakeState>) => void;
  error: string | null;
  onDismissError: () => void;
  onSample: () => void;
  onFiles: (files: File[]) => void;
  onText: (text: string) => void;
}

export function Intake({ state, onChange, error, onDismissError, onSample, onFiles, onText }: IntakeProps) {
  const { tab, files, text, validationError } = state;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const selectTab = (id: IntakeTab) => {
    onChange({ tab: id, validationError: null });
    onDismissError();
  };

  const onTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % TABS.length;
    else if (event.key === "ArrowLeft") nextIndex = (index - 1 + TABS.length) % TABS.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = TABS.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    const next = TABS[nextIndex];
    selectTab(next.id);
    tabRefs.current[next.id]?.focus();
  };

  const addFiles = (incoming: FileList | File[] | null) => {
    if (!incoming) return;
    const list = Array.from(incoming);
    if (list.length === 0) return;
    const pdfs = list.filter((file) => file.type === "application/pdf" || /\.pdf$/i.test(file.name));
    const notPdf = list.length - pdfs.length;
    const smallEnough = pdfs.filter((file) => file.size <= MAX_FILE_BYTES);
    const tooBig = pdfs.length - smallEnough.length;

    const next = [...files];
    let overTotal = 0;
    let skippedForLimit = 0;
    let totalBytes = next.reduce((total, file) => total + file.size, 0);
    for (const file of smallEnough) {
      const duplicate = next.some((existing) => existing.name === file.name && existing.size === file.size);
      if (duplicate) continue;
      if (next.length >= MAX_FILES) {
        skippedForLimit += 1;
        continue;
      }
      if (totalBytes + file.size > MAX_TOTAL_UPLOAD_BYTES) {
        overTotal += 1;
        continue;
      }
      next.push(file);
      totalBytes += file.size;
    }

    const messages: string[] = [];
    const limitMb = Math.round(MAX_FILE_BYTES / 1024 / 1024);
    if (notPdf > 0) messages.push(`${notPdf} non-PDF file${notPdf === 1 ? " was" : "s were"} skipped.`);
    if (tooBig > 0) messages.push(`${tooBig} PDF${tooBig === 1 ? " is" : "s are"} over ${limitMb} MB and ${tooBig === 1 ? "was" : "were"} skipped.`);
    if (skippedForLimit > 0) {
      messages.push(`Up to ${MAX_FILES} PDFs at a time; ${skippedForLimit} extra file${skippedForLimit === 1 ? " was" : "s were"} skipped.`);
    }
    if (overTotal > 0) {
      messages.push(
        `Uploads are limited to ${Math.round(MAX_TOTAL_UPLOAD_BYTES / 1024 / 1024)} MB in total; ${overTotal} file${overTotal === 1 ? " would" : "s would"} go over that cap and ${overTotal === 1 ? "was" : "were"} skipped.`,
      );
    }
    onChange({ files: next, validationError: messages.length > 0 ? messages.join(" ") : null });
    onDismissError();
  };

  const removeFile = (index: number) => {
    onChange({
      files: files.filter((_, i) => i !== index),
      validationError: null,
    });
    onDismissError();
  };

  const trimmedText = text.trim();
  const remainingToMin = Math.max(0, MIN_PASTE_CHARS - trimmedText.length);
  const limitMb = Math.round(MAX_FILE_BYTES / 1024 / 1024);
  const totalMb = Math.round(MAX_TOTAL_UPLOAD_BYTES / 1024 / 1024);

  return (
    <div className="relative min-w-0">
      <div aria-hidden="true" className="absolute -inset-3 -z-10 rounded-[2rem] bg-gradient-to-br from-forest/10 via-transparent to-amber/10 blur-xl" />
      <div className="overflow-hidden rounded-3xl border border-line bg-card shadow-[0_24px_60px_-28px_rgba(21,32,28,0.35)]">
        <div className="flex items-center justify-between gap-3 border-b border-line bg-paper/50 px-3 pt-4 sm:px-6">
          <div role="tablist" aria-label="How to add your offer packet" aria-orientation="horizontal" className="flex gap-1">
            {TABS.map((item, index) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  ref={(node) => {
                    tabRefs.current[item.id] = node;
                  }}
                  id={`intake-tab-${item.id}`}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-controls={`intake-panel-${item.id}`}
                  tabIndex={active ? 0 : -1}
                  onClick={() => selectTab(item.id)}
                  onKeyDown={(event) => onTabKeyDown(event, index)}
                  className={cx(
                    "relative rounded-t-xl px-2.5 py-2.5 text-[13px] font-medium transition focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-forest sm:px-4 sm:text-sm",
                    active ? "text-ink after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:rounded-full after:bg-verify" : "text-ink-faint hover:text-ink",
                  )}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
          <span className="hidden shrink-0 items-center gap-1.5 pb-2.5 text-[11px] font-medium text-ink-faint sm:inline-flex">
            <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-verify" />
            Live Nexus Auto
          </span>
        </div>

        <div className="p-5 sm:p-6">
          {tab === "sample" ? (
            <div id="intake-panel-sample" role="tabpanel" aria-labelledby="intake-tab-sample" className="rise-in">
              <p className="text-[15px] leading-relaxed text-ink-soft">
                Start with a fictional offer packet built to contain the clauses startup candidates miss most.
              </p>
              <ul className="mt-4 space-y-2.5">
                <li className="flex items-center gap-3 rounded-xl border border-line bg-paper/50 px-3.5 py-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-forest text-paper">
                    <FileText size={17} aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-ink">offer-letter.pdf</span>
                    <span className="block truncate text-xs text-ink-faint">Offer letter · Kestrel Works, Inc. → Jordan Rivera</span>
                  </span>
                  <span className="shrink-0 text-[11px] font-medium text-ink-faint">2 pages</span>
                </li>
                <li className="flex items-center gap-3 rounded-xl border border-line bg-paper/50 px-3.5 py-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-forest text-paper">
                    <FileText size={17} aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-ink">option-grant.pdf</span>
                    <span className="block truncate text-xs text-ink-faint">Notice of Stock Option Award · 2024 Equity Incentive Plan</span>
                  </span>
                  <span className="shrink-0 text-[11px] font-medium text-ink-faint">2 pages</span>
                </li>
              </ul>
              <div className="mt-4 flex flex-wrap gap-1.5">
                {["$185,000 base", "18,000 options @ $4.25", "4-year vest · 1-year cliff"].map((chip) => (
                  <span key={chip} className="rounded-full border border-line bg-card px-2.5 py-1 text-xs font-medium text-ink-soft">
                    {chip}
                  </span>
                ))}
              </div>
              <button
                type="button"
                onClick={onSample}
                className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-forest px-4 py-3.5 text-[15px] font-semibold text-paper shadow-sm transition hover:bg-forest-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
              >
                Analyze sample packet
                <ArrowRight size={17} aria-hidden="true" />
              </button>
              <p className="mt-2.5 text-center text-xs text-ink-faint">
                Fictional documents · real pipeline · 2-4 Nexus Auto calls with the full receipt on screen
              </p>
            </div>
          ) : null}

          {tab === "upload" ? (
            <div id="intake-panel-upload" role="tabpanel" aria-labelledby="intake-tab-upload" className="rise-in">
              <div
                onDragOver={(event) => {
                  event.preventDefault();
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  addFiles(event.dataTransfer.files);
                }}
                className="rounded-2xl border-2 border-dashed border-line bg-paper/40 px-4 py-6 text-center transition focus-within:border-verify"
              >
                <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-mint text-verify">
                  <Upload size={19} aria-hidden="true" />
                </span>
                <p className="mt-3 text-sm font-semibold text-ink">Drop your offer PDFs here</p>
                <p id="upload-hint" className="mt-1 text-xs leading-relaxed text-ink-faint">
                  Offer letter, grant notice, or plan summary · up to {MAX_FILES} PDFs, {limitMb} MB each and {totalMb} MB in total
                </p>
                <label htmlFor="pdf-input" className="sr-only">
                  Choose PDF files
                </label>
                <input
                  ref={fileInputRef}
                  id="pdf-input"
                  type="file"
                  accept="application/pdf,.pdf"
                  multiple
                  tabIndex={-1}
                  className="sr-only"
                  onChange={(event) => {
                    addFiles(event.target.files);
                    event.target.value = "";
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  aria-describedby="upload-hint"
                  className="mt-3 rounded-full border border-line bg-card px-4 py-1.5 text-xs font-semibold text-ink transition hover:border-forest/30 hover:bg-mint/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
                >
                  Choose PDFs
                </button>
              </div>

              {files.length > 0 ? (
                <ul className="mt-3 max-h-44 space-y-2 overflow-y-auto pr-1" aria-label="Selected PDF files">
                  {files.map((file, index) => (
                    <li key={`${file.name}-${file.size}`} className="flex items-center gap-2.5 rounded-xl border border-line bg-card px-3 py-2.5">
                      <FileText size={16} aria-hidden="true" className="shrink-0 text-verify" />
                      <span className="min-w-0 flex-1 truncate text-sm text-ink">{file.name}</span>
                      <span className="shrink-0 text-[11px] text-ink-faint tabular">{formatBytes(file.size)}</span>
                      <button
                        type="button"
                        onClick={() => removeFile(index)}
                        aria-label={`Remove ${file.name}`}
                        className="shrink-0 rounded-full p-1 text-ink-faint transition hover:bg-paper-deep hover:text-ink focus-visible:outline-2 focus-visible:outline-forest"
                      >
                        <X size={14} aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}

              {validationError ? (
                <p className="mt-3 flex items-start gap-2 rounded-xl border border-amber/25 bg-amber-soft px-3 py-2.5 text-xs leading-relaxed text-ink" role="status">
                  <CircleAlert size={14} aria-hidden="true" className="mt-0.5 shrink-0 text-amber" />
                  <span>{validationError}</span>
                </p>
              ) : null}

              <button
                type="button"
                onClick={() => onFiles(files)}
                disabled={files.length === 0}
                className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-forest px-4 py-3.5 text-[15px] font-semibold text-paper shadow-sm transition hover:bg-forest-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest disabled:cursor-not-allowed disabled:opacity-40"
              >
                {files.length === 0 ? "Add PDFs to analyze" : `Analyze ${files.length} PDF${files.length === 1 ? "" : "s"}`}
                {files.length > 0 ? <ArrowRight size={17} aria-hidden="true" /> : null}
              </button>
              <p className="mt-2.5 text-center text-xs leading-relaxed text-ink-faint">
                Text-selectable PDFs only. Scanned images can&apos;t be quote-verified; paste the text instead.
              </p>
            </div>
          ) : null}

          {tab === "paste" ? (
            <div id="intake-panel-paste" role="tabpanel" aria-labelledby="intake-tab-paste" className="rise-in">
              <label htmlFor="paste-input" className="block text-sm font-medium text-ink">
                Paste the offer letter and grant terms
              </label>
              <textarea
                id="paste-input"
                value={text}
                onChange={(event) => {
                  onChange({ text: event.target.value.slice(0, MAX_TEXT_CHARS) });
                  onDismissError();
                }}
                rows={8}
                spellCheck={false}
                aria-describedby="paste-help"
                placeholder={
                  "Paste everything: base salary, bonus, sign-on terms, option count, exercise price, vesting schedule, exercise window after leaving, acceleration…"
                }
                className="mt-2 w-full resize-y rounded-2xl border border-line bg-paper/50 px-3.5 py-3 text-base leading-relaxed text-ink outline-none transition placeholder:text-ink-faint focus:border-verify focus:bg-card focus:ring-2 focus:ring-verify/20 sm:text-sm"
              />
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-ink-faint tabular">
                <span id="paste-help">Requires at least {MIN_PASTE_CHARS} characters. Your text stays one document with virtual pages.</span>
                <span>
                  {trimmedText.length.toLocaleString("en-US")} / {MAX_TEXT_CHARS.toLocaleString("en-US")}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onText(trimmedText)}
                disabled={trimmedText.length < MIN_PASTE_CHARS}
                className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-forest px-4 py-3.5 text-[15px] font-semibold text-paper shadow-sm transition hover:bg-forest-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest disabled:cursor-not-allowed disabled:opacity-40"
              >
                Analyze pasted text
                <ArrowRight size={17} aria-hidden="true" />
              </button>
              <p className="mt-2.5 text-center text-xs leading-relaxed text-ink-faint" aria-live="polite">
                {remainingToMin > 0
                  ? `Add ${remainingToMin} more character${remainingToMin === 1 ? "" : "s"} to enable analysis.`
                  : "Quotes are still verified verbatim and cited by virtual page."}
              </p>
            </div>
          ) : null}

          {error ? (
            <div
              id="intake-error"
              tabIndex={-1}
              className="mt-4 flex items-start gap-2.5 rounded-xl border border-brick/25 bg-brick-soft px-3.5 py-3 text-sm leading-relaxed text-ink outline-none"
              role="alert"
            >
              <CircleAlert size={17} aria-hidden="true" className="mt-0.5 shrink-0 text-brick" />
              <span>{error}</span>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
