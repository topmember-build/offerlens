"use client";

import { Check, Copy, ListChecks } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Eyebrow } from "./ui";

async function copyText(text: string): Promise<boolean> {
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

export function QuestionsSection({ questions }: { questions: string[] }) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [copyFailed, setCopyFailed] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const markCopied = (key: string, message: string) => {
    setCopiedKey(key);
    setCopyFailed(false);
    setAnnouncement(message);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopiedKey(null), 1800);
  };

  const markFailed = () => {
    setCopiedKey(null);
    setCopyFailed(true);
    setAnnouncement("Copy failed. Select the question text and copy it manually.");
  };

  const copyAll = async () => {
    const text = questions.map((question, index) => `${index + 1}. ${question}`).join("\n");
    if (await copyText(text)) markCopied("all", `All ${questions.length} questions copied.`);
    else markFailed();
  };

  const copyOne = async (question: string, index: number) => {
    if (await copyText(question)) markCopied(`q-${index}`, `Question ${index + 1} copied.`);
    else markFailed();
  };

  return (
    <section id="questions" className="scroll-mt-28">
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <Eyebrow>03 · Recruiter questions</Eyebrow>
          <h2 className="mt-2 font-serif text-3xl leading-tight text-ink sm:text-4xl">The questions this packet leaves open.</h2>
          <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-ink-soft">
            Specific to the terms in front of you, not a generic checklist. Ask them in writing so the answers become part of
            the record.
          </p>
        </div>
        <button
          type="button"
          onClick={copyAll}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full border border-line bg-card px-4 py-2 text-sm font-medium text-ink transition hover:border-forest/30 hover:bg-mint/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
        >
          {copiedKey === "all" ? <Check size={15} aria-hidden="true" className="text-verify" /> : <Copy size={15} aria-hidden="true" />}
          {copiedKey === "all" ? "Copied all" : "Copy all"}
        </button>
      </div>

      {copyFailed ? (
        <p role="alert" className="mt-4 rounded-xl border border-brick/25 bg-brick-soft px-3.5 py-2.5 text-sm leading-relaxed text-ink">
          Could not copy automatically. Select the question text and copy it manually.
        </p>
      ) : null}

      <ol className="mt-7 grid gap-3 lg:grid-cols-2">
        {questions.map((question, index) => (
          <li
            key={`${index}-${question.slice(0, 24)}`}
            className="group flex items-start gap-3.5 rounded-2xl border border-line bg-card p-4 pr-3 shadow-[0_1px_0_rgba(21,32,28,0.04)] sm:p-5 sm:pr-3"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-forest font-serif text-sm font-semibold text-paper">
              {index + 1}
            </span>
            <p className="min-w-0 flex-1 text-[15px] leading-relaxed text-ink">{question}</p>
            <button
              type="button"
              onClick={() => copyOne(question, index)}
              aria-label={copiedKey === `q-${index}` ? "Question copied" : `Copy question ${index + 1}`}
              className="shrink-0 rounded-full p-2 text-ink-faint transition hover:bg-paper-deep hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
            >
              {copiedKey === `q-${index}` ? (
                <Check size={15} aria-hidden="true" className="text-verify" />
              ) : (
                <Copy size={15} aria-hidden="true" />
              )}
            </button>
          </li>
        ))}
      </ol>
      <p className="mt-3 flex items-center gap-1.5 text-xs text-ink-faint">
        <ListChecks size={13} aria-hidden="true" />
        {questions.length} question{questions.length === 1 ? "" : "s"} written for this packet by Nexus Auto or, when that call
        fails, the rule pack. Verify anything material with the company in writing.
      </p>
    </section>
  );
}
