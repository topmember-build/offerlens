"use client";

import { CircleAlert, CircleCheck, FileText, MessageSquare, Quote, Send, Sparkles } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { buildDealContext } from "@/lib/context";
import type { AnalysisResult, ApiErrorBody, AskResult, ReceiptCall, VerifiedCitation } from "@/lib/types";
import { Eyebrow, Spinner } from "./ui";
import { pageLabel } from "./QuoteDialog";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations?: VerifiedCitation[];
  notCovered?: boolean;
  dropped?: number;
  isError?: boolean;
}

function newId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function buildSuggestions(result: AnalysisResult): string[] {
  const facts = result.facts;
  const suggestions: string[] = [];
  if (facts.postTerminationExerciseDays.value !== null) {
    suggestions.push(`What is the last day I can exercise my options after leaving?`);
  }
  if (facts.acceleration.value === "discretionary" || facts.acceleration.value === "none") {
    suggestions.push("What happens to my unvested options if the company is acquired?");
  }
  if (facts.targetBonusPercent.value !== null) {
    suggestions.push("Is my target bonus guaranteed?");
  }
  if (facts.earlyExerciseAllowed.value === false) {
    suggestions.push("Can I exercise my options before they vest?");
  }
  if (facts.signOnRepaymentMonths.value !== null) {
    suggestions.push("When would I have to repay my sign-on bonus?");
  }
  if (facts.optionCount.value !== null) {
    suggestions.push("How many options are vested after 18 months?");
  }
  if (suggestions.length < 4) {
    suggestions.push("What happens to my options if my employment ends for cause?");
  }
  if (suggestions.length < 4) {
    suggestions.push("Does the offer packet state how many fully diluted shares exist?");
  }
  return suggestions.slice(0, 5);
}

export function AskSection({
  result,
  onAddCalls,
}: {
  result: AnalysisResult;
  onAddCalls: (calls: ReceiptCall[]) => void;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const suggestions = useMemo(() => buildSuggestions(result), [result]);

  useEffect(() => {
    if (messages.length === 0) return;
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages, busy]);

  const ask = async (rawQuestion: string) => {
    const question = rawQuestion.replace(/\s+/g, " ").trim();
    if (!question || busy) return;
    const history = messages
      .filter((message) => !message.isError)
      .slice(-6)
      .map((message) => ({ role: message.role, content: message.content }));

    setMessages((previous) => [...previous, { id: newId(), role: "user", content: question }]);
    setInput("");
    setBusy(true);

    const pushAssistant = (message: Omit<ChatMessage, "id" | "role">) => {
      setMessages((previous) => [...previous, { id: newId(), role: "assistant", ...message }]);
    };

    try {
      const response = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question,
          history,
          dealContext: buildDealContext(result.facts),
          documents: result.documents.map((doc) => ({ id: doc.id, name: doc.name, pages: doc.pages })),
        }),
      });
      const body = (await response.json().catch(() => null)) as (AskResult & Partial<ApiErrorBody>) | null;
      if (body && Array.isArray(body.calls)) onAddCalls(body.calls);
      if (!response.ok || !body || typeof body.answer !== "string") {
        const message =
          body && typeof body.error?.message === "string"
            ? body.error.message
            : "The follow-up service did not return an answer. Please try again.";
        pushAssistant({ content: message, isError: true });
        return;
      }
      onAddCalls(body.receipt.calls);
      pushAssistant({
        content: body.answer,
        citations: body.citations,
        notCovered: body.notCovered,
        dropped: body.droppedCitations,
      });
    } catch {
      pushAssistant({
        content: "Could not reach OfferLens. Check your connection and try again.",
        isError: true,
      });
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  };

  return (
    <section id="ask" className="scroll-mt-28">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <Eyebrow>05 · Follow-up Q&amp;A</Eyebrow>
          <h2 className="mt-2 font-serif text-3xl leading-tight text-ink sm:text-4xl">Ask your offer packet a question.</h2>
          <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-ink-soft">
            Answers are grounded in your verified terms and PDFs — vesting math comes from a code-generated table, and every
            citation is checked verbatim before it is shown.
          </p>
        </div>
        {messages.length > 0 ? (
          <button
            type="button"
            onClick={() => {
              if (busy) return;
              setMessages([]);
            }}
            disabled={busy}
            className="shrink-0 self-start rounded-full border border-line bg-card px-4 py-2 text-sm font-medium text-ink-soft transition hover:bg-paper-deep hover:text-ink disabled:opacity-50 md:self-auto"
          >
            New conversation
          </button>
        ) : null}
      </div>

      <div className="mt-7 overflow-hidden rounded-2xl border border-line bg-card shadow-[0_1px_0_rgba(21,32,28,0.04)]">
        <div className="max-h-[560px] min-h-[240px] space-y-4 overflow-y-auto p-5 sm:p-6">
          {messages.length === 0 ? (
            <div className="flex flex-col items-start gap-4">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-mint text-verify">
                  <Sparkles size={18} aria-hidden="true" />
                </span>
                <div>
                  <p className="font-medium text-ink">Try one of these about your packet</p>
                  <p className="text-xs text-ink-faint">Follow-ups use Nexus Auto · usually 2–4 seconds</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {suggestions.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => ask(suggestion)}
                    disabled={busy}
                    className="rounded-full border border-line bg-paper/60 px-3.5 py-2 text-left text-sm text-ink-soft transition hover:border-verify/40 hover:bg-mint/50 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest disabled:opacity-50"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {messages.map((message) =>
            message.role === "user" ? (
              <div key={message.id} className="flex justify-end">
                <div className="max-w-[88%] rounded-2xl rounded-br-md bg-forest px-4 py-3 text-[15px] leading-relaxed text-paper">
                  {message.content}
                </div>
              </div>
            ) : message.isError ? (
              <div key={message.id} className="flex justify-start">
                <div className="flex max-w-[92%] items-start gap-2.5 rounded-2xl rounded-bl-md border border-brick/25 bg-brick-soft px-4 py-3 text-sm leading-relaxed text-ink">
                  <CircleAlert size={17} aria-hidden="true" className="mt-0.5 shrink-0 text-brick" />
                  <span>{message.content}</span>
                </div>
              </div>
            ) : (
              <div key={message.id} className="flex justify-start">
                <div className="max-w-[92%] space-y-3">
                  <div className="rounded-2xl rounded-bl-md border border-line bg-paper/60 px-4 py-3.5">
                    <p className="mb-1.5 flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-faint">
                      <MessageSquare size={12} aria-hidden="true" />
                      Nexus Auto
                      {message.notCovered ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber/25 bg-amber-soft px-2 py-0.5 text-[10px] font-semibold normal-case tracking-normal text-amber">
                          <CircleAlert size={11} aria-hidden="true" />
                          Not covered in your documents
                        </span>
                      ) : message.citations && message.citations.length > 0 ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-verify/25 bg-mint px-2 py-0.5 text-[10px] font-semibold normal-case tracking-normal text-verify">
                          <CircleCheck size={11} aria-hidden="true" />
                          Grounded in your documents
                        </span>
                      ) : null}
                    </p>
                    <p className="whitespace-pre-line text-[15px] leading-relaxed text-ink">{message.content}</p>
                  </div>

                  {message.citations?.map((citation, index) => (
                    <div key={`${citation.documentId}-${index}`} className="rounded-xl border border-verify/20 bg-mint/40 p-3.5">
                      <div className="flex items-start gap-2.5">
                        <Quote size={14} aria-hidden="true" className="mt-0.5 shrink-0 text-verify" />
                        <div className="min-w-0">
                          <p className="font-serif text-[14.5px] leading-relaxed text-ink">“{citation.quote}”</p>
                          <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-ink-faint">
                            <CircleCheck size={12} aria-hidden="true" className="text-verify" />
                            <FileText size={12} aria-hidden="true" />
                            {citation.documentName} · {pageLabel(citation.page)}
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}

                  {message.dropped && message.dropped > 0 ? (
                    <p className="text-xs leading-relaxed text-amber">
                      {message.dropped} model citation{message.dropped === 1 ? " was" : "s were"} removed because the quote could
                      not be verified in your documents.
                    </p>
                  ) : null}
                </div>
              </div>
            ),
          )}

          {busy ? (
            <div className="flex justify-start">
              <div className="inline-flex items-center gap-2.5 rounded-2xl rounded-bl-md border border-line bg-paper/60 px-4 py-3 text-sm text-ink-soft">
                <Spinner size={15} className="text-verify" />
                Reading your documents…
              </div>
            </div>
          ) : null}
          <div ref={bottomRef} />
        </div>

        <form
          className="flex items-center gap-2.5 border-t border-line bg-paper/50 p-3.5 sm:p-4"
          onSubmit={(event) => {
            event.preventDefault();
            void ask(input);
          }}
        >
          <label htmlFor="ask-input" className="sr-only">
            Ask a question about your offer packet
          </label>
          <input
            ref={inputRef}
            id="ask-input"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder="e.g. What happens to my options if I leave after 18 months?"
            maxLength={600}
            autoComplete="off"
            disabled={busy}
            className="min-w-0 flex-1 rounded-xl border border-line bg-card px-4 py-3 text-[15px] text-ink outline-none transition placeholder:text-ink-faint focus:border-verify focus:ring-2 focus:ring-verify/20 disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={busy || input.trim().length < 3}
            className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-forest px-4 py-3 text-sm font-semibold text-paper transition hover:bg-forest-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest disabled:cursor-not-allowed disabled:opacity-45"
          >
            {busy ? <Spinner size={15} /> : <Send size={15} aria-hidden="true" />}
            <span className="hidden sm:inline">Ask</span>
          </button>
        </form>
      </div>
      <p className="mt-3 text-xs leading-relaxed text-ink-faint">
        Answers come from Nexus Auto and are checked against your uploaded text. They are general information, not legal, tax, or
        investment advice.
      </p>
    </section>
  );
}
