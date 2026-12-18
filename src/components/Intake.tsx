"use client";

import { useRef, useState } from "react";
import { ArrowRight, CircleAlert, FileText, Upload, X } from "lucide-react";
import { cx } from "./ui";

type TabId = "sample" | "upload" | "paste";

const TABS: Array<{ id: TabId; label: string }> = [
  { id: "sample", label: "Sample packet" },
  { id: "upload", label: "Upload PDFs" },
  { id: "paste", label: "Paste text" },
];

const MAX_FILES = 4;
const MAX_BYTES = 6 * 1024 * 1024;
const MAX_TEXT = 80_000;

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export interface IntakeProps {
  error: string | null;
  onSample: () => void;
  onFiles: (files: File[]) => void;
  onText: (text: string) => void;
}

export function Intake({ error, onSample, onFiles, onText }: IntakeProps) {
  const [tab, setTab] = useState<TabId>("sample");
  const [files, setFiles] = useState<File[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [text, setText] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const addFiles = (incoming: FileList | File[] | null) => {
    if (!incoming) return;
    const list = Array.from(incoming);
    if (list.length === 0) return;
    const pdfs = list.filter((file) => file.type === "application/pdf" || /\.pdf$/i.test(file.name));
    const notPdf = list.length - pdfs.length;
    const smallEnough = pdfs.filter((file) => file.size <= MAX_BYTES);
    const tooBig = pdfs.length - smallEnough.length;
    const next = [...files];
    let skippedForLimit = 0;
    for (const file of smallEnough) {
      const duplicate = next.some((existing) => existing.name === file.name && existing.size === file.size);
      if (duplicate) continue;
      if (next.length >= MAX_FILES) {
        skippedForLimit += 1;
        continue;
      }
      next.push(file);
    }
    setFiles(next);
    const messages: string[] = [];
    if (notPdf > 0) messages.push(`${notPdf} non-PDF file${notPdf === 1 ? " was" : "s were"} skipped.`);
    if (tooBig > 0) messages.push(`${tooBig} PDF${tooBig === 1 ? " is" : "s are"} over 6 MB and ${tooBig === 1 ? "was" : "were"} skipped.`);
    if (skippedForLimit > 0) messages.push(`Up to ${MAX_FILES} PDFs at a time — ${skippedForLimit} extra file${skippedForLimit === 1 ? " was" : "s were"} skipped.`);
    setFileError(messages.length > 0 ? messages.join(" ") : null);
  };

  const removeFile = (index: number) => {
    setFiles((previous) => previous.filter((_, i) => i !== index));
    setFileError(null);
  };

  const trimmedText = text.trim();

  return (
    <div className="relative min-w-0">
      <div aria-hidden="true" className="absolute -inset-3 -z-10 rounded-[2rem] bg-gradient-to-br from-forest/10 via-transparent to-amber/10 blur-xl" />
      <div className="overflow-hidden rounded-3xl border border-line bg-card shadow-[0_24px_60px_-28px_rgba(21,32,28,0.35)]">
        <div className="flex items-center justify-between gap-3 border-b border-line bg-paper/50 px-3 pt-4 sm:px-6">
          <div role="tablist" aria-label="How to add your offer packet" className="flex gap-1">
            {TABS.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  id={`intake-tab-${item.id}`}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-controls={`intake-panel-${item.id}`}
                  onClick={() => setTab(item.id)}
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
            <div
              id="intake-panel-sample"
              role="tabpanel"
              aria-labelledby="intake-tab-sample"
              className="rise-in"
            >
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
                Fictional documents · real pipeline · 2–4 Nexus Auto calls with the full receipt on screen
              </p>
            </div>
          ) : null}

          {tab === "upload" ? (
            <div
              id="intake-panel-upload"
              role="tabpanel"
              aria-labelledby="intake-tab-upload"
              className="rise-in"
            >
              <div
                onDragOver={(event) => {
                  event.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(event) => {
                  event.preventDefault();
                  setDragging(false);
                  addFiles(event.dataTransfer.files);
                }}
                className={cx(
                  "rounded-2xl border-2 border-dashed px-4 py-6 text-center transition",
                  dragging ? "border-verify bg-mint/50" : "border-line bg-paper/40",
                )}
              >
                <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-mint text-verify">
                  <Upload size={19} aria-hidden="true" />
                </span>
                <p className="mt-3 text-sm font-semibold text-ink">Drop your offer PDFs here</p>
                <p className="mt-1 text-xs leading-relaxed text-ink-faint">Offer letter, grant notice, or plan summary · up to 4 PDFs, 6 MB each</p>
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className="mt-3 rounded-full border border-line bg-card px-4 py-1.5 text-xs font-semibold text-ink transition hover:border-forest/30 hover:bg-mint/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
                >
                  Choose PDFs
                </button>
                <input
                  ref={inputRef}
                  id="pdf-input"
                  type="file"
                  accept="application/pdf,.pdf"
                  multiple
                  className="sr-only"
                  onChange={(event) => {
                    addFiles(event.target.files);
                    event.target.value = "";
                  }}
                />
              </div>

              {files.length > 0 ? (
                <ul className="mt-3 max-h-44 space-y-2 overflow-y-auto pr-1">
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

              {fileError ? (
                <p className="mt-3 flex items-start gap-2 rounded-xl border border-amber/25 bg-amber-soft px-3 py-2.5 text-xs leading-relaxed text-ink" role="status">
                  <CircleAlert size={14} aria-hidden="true" className="mt-0.5 shrink-0 text-amber" />
                  {fileError}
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
                Text-selectable PDFs only — scanned images can&apos;t be quote-verified. Paste the text instead.
              </p>
            </div>
          ) : null}

          {tab === "paste" ? (
            <div
              id="intake-panel-paste"
              role="tabpanel"
              aria-labelledby="intake-tab-paste"
              className="rise-in"
            >
              <label htmlFor="paste-input" className="block text-sm font-medium text-ink">
                Paste the offer letter and grant terms
              </label>
              <textarea
                id="paste-input"
                value={text}
                onChange={(event) => setText(event.target.value.slice(0, MAX_TEXT))}
                rows={8}
                spellCheck={false}
                placeholder={
                  "Paste everything: base salary, bonus, sign-on terms, option count, exercise price, vesting schedule, exercise window after leaving, acceleration…"
                }
                className="mt-2 w-full resize-y rounded-2xl border border-line bg-paper/50 px-3.5 py-3 text-sm leading-relaxed text-ink outline-none transition placeholder:text-ink-faint focus:border-verify focus:bg-card focus:ring-2 focus:ring-verify/20"
              />
              <div className="mt-1.5 flex items-center justify-between text-[11px] text-ink-faint tabular">
                <span>Pasted text becomes one document with virtual pages.</span>
                <span>
                  {trimmedText.length.toLocaleString("en-US")} / {MAX_TEXT.toLocaleString("en-US")}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onText(trimmedText)}
                disabled={trimmedText.length < 60}
                className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-forest px-4 py-3.5 text-[15px] font-semibold text-paper shadow-sm transition hover:bg-forest-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest disabled:cursor-not-allowed disabled:opacity-40"
              >
                Analyze pasted text
                <ArrowRight size={17} aria-hidden="true" />
              </button>
              <p className="mt-2.5 text-center text-xs leading-relaxed text-ink-faint">
                Quotes are still verified verbatim and cited by virtual page.
              </p>
            </div>
          ) : null}

          {error ? (
            <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-brick/25 bg-brick-soft px-3.5 py-3 text-sm leading-relaxed text-ink" role="alert">
              <CircleAlert size={17} aria-hidden="true" className="mt-0.5 shrink-0 text-brick" />
              <span>{error}</span>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
