"use client";

import { CircleAlert, CircleCheck, FileText, MessageSquare, Quote, Send, Sparkles, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { buildDealContext, equityUnitLabel, strikeAppliesTo } from "@/lib/context";
import type { AnalysisResult, ApiErrorBody, AskResult, ReceiptCall, VerifiedCitation } from "@/lib/types";
import { QuoteDialog, pageLabel, type QuoteTarget } from "./QuoteDialog";
import { Eyebrow, Spinner } from "./ui";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations?: VerifiedCitation[];
  omitted?: number;
  notCovered?: boolean;
  dropped?: number;
  isError?: boolean;
}

const ASK_TIMEOUT_MS = 100_000;

function newId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function trimmed(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function buildSuggestions(result: AnalysisResult): string[] {
  const facts = result.facts;
  const suggestions: string[] = [];
  const optionLike = strikeAppliesTo(facts.equityType.value);
  const units = equityUnitLabel(facts.equityType.value, facts.optionCount.value ?? undefined);
  const verified = {
    postTerm: facts.postTerminationExerciseDays.status === "verified" && facts.postTerminationExerciseDays.value !== null,
    acceleration: facts.acceleration.status === "verified" && facts.acceleration.value !== null,
    bonus: facts.targetBonusPercent.status === "verified" && facts.targetBonusPercent.value !== null,
    earlyExercise: facts.earlyExerciseAllowed.status === "verified" && facts.earlyExerciseAllowed.value !== null,
    signOn:
      facts.signOnRepaymentMonths.status === "verified" && facts.signOnRepaymentMonths.value !== null,
    grant: facts.optionCount.status === "verified" && facts.optionCount.value !== null,
    vesting: facts.vestingYears.status === "verified" && facts.vestingYears.value !== null && facts.vestingYears.value > 0,
    fds: facts.fullyDilutedShares.status === "verified" && facts.fullyDilutedShares.value !== null,
  };

  if (verified.postTerm && optionLike) {
    suggestions.push("What is the last day I can exercise my options after leaving?");
  }
  if (verified.acceleration) {
    const acceleration = facts.acceleration.value;
    if (acceleration === "discretionary" || acceleration === "none") {
      suggestions.push(`What happens to my unvested ${units} if the company is acquired?`);
    } else if (acceleration === "double_trigger" || acceleration === "single_trigger") {
      suggestions.push("What triggers acceleration of my unvested equity?");
    }
  }
  if (verified.bonus) {
    suggestions.push("Is my target bonus guaranteed?");
  }
  if (verified.earlyExercise && optionLike && facts.earlyExerciseAllowed.value === false) {
    suggestions.push("Can I exercise my options before they vest?");
  }
  if (verified.signOn) {
    suggestions.push("When would I have to repay my sign-on bonus?");
  }
  if (verified.grant && verified.vesting) {
    const totalMonths = Math.max(1, Math.round((facts.vestingYears.value ?? 0) * 12));
    const month = totalMonths >= 18 ? 18 : Math.max(1, Math.floor(totalMonths / 2));
    suggestions.push(`How many ${units} are vested after ${month} months?`);
  }
  if (verified.grant && verified.fds) {
    suggestions.push(`What percentage of the company do my ${units} represent?`);
  }
  // General, packet-grounded questions when the packet has fewer verified terms.
  const fallbacks = [
    "Which terms are not stated in the offer packet?",
    "What does the packet say about severance or notice?",
    "What are the biggest risks in this offer packet?",
  ];
  for (const fallback of fallbacks) {
    if (suggestions.length >= 4) break;
    if (!suggestions.includes(fallback)) suggestions.push(fallback);
  }
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const suggestion of suggestions) {
    const key = suggestion.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(suggestion);
    if (unique.length >= 5) break;
  }
  return unique;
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
  const [quote, setQuote] = useState<QuoteTarget | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suggestions = useMemo(() => buildSuggestions(result), [result]);
  const closeQuote = useCallback(() => setQuote(null), []);

  useEffect(() => {
    if (messages.length === 0) return;
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages, busy]);

  useEffect(() => {
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
      abortRef.current?.abort();
    };
  }, []);

  const cancelAsk = () => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    abortRef.current?.abort();
  };

  const ask = async (rawQuestion: string) => {
    const question = trimmed(rawQuestion);
    if (!question || busy) return;
    // Keep the caret in the composer while the answer is pending so the next
    // question can be typed immediately. Focus is restored there in `finally`.
    inputRef.current?.focus();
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

    const controller = new AbortController();
    abortRef.current = controller;
    let timedOut = false;
    timeoutRef.current = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, ASK_TIMEOUT_MS);

    try {
      const response = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question,
          history,
          dealContext: buildDealContext(result.facts),
          documents: result.documents.map((doc) => ({ id: doc.id, name: doc.name, pages: doc.pages })),
          analysisToken: result.analysisToken,
        }),
        signal: controller.signal,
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
        citations: Array.isArray(body.citations) ? body.citations : [],
        notCovered: body.notCovered,
        dropped: body.droppedCitations ?? 0,
        omitted: body.omittedCitations ?? 0,
      });
    } catch (caught) {
      const aborted = caught instanceof DOMException && caught.name === "AbortError";
      pushAssistant({
        content: aborted
          ? timedOut
            ? "The answer timed out before the server replied. Please try asking again."
            : "The question was canceled. Your conversation is still here."
          : "Could not reach OfferLens. Check your connection and try again.",
        isError: true,
      });
    } finally {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
      if (abortRef.current === controller) abortRef.current = null;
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
            Answers are grounded in your verified terms and PDFs. Vesting math comes from a code-generated table, and every
            citation is checked verbatim before it is shown.
          </p>
        </div>
        {messages.length > 0 ? (
          <button
            type="button"
            onClick={() => {
              if (busy) return;
              setMessages([]);
              setQuote(null);
            }}
            disabled={busy}
            className="shrink-0 self-start rounded-full border border-line bg-card px-4 py-2 text-sm font-medium text-ink-soft transition hover:bg-paper-deep hover:text-ink disabled:opacity-50 md:self-auto"
          >
            New conversation
          </button>
        ) : null}
      </div>

      <div className="mt-7 overflow-hidden rounded-2xl border border-line bg-card shadow-[0_1px_0_rgba(21,32,28,0.04)]">
        <div
          role="log"
          aria-label="Follow-up conversation"
          aria-live="polite"
          aria-relevant="additions text"
          className="max-h-[560px] min-h-[240px] space-y-4 overflow-y-auto p-5 sm:p-6"
        >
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
                <div className="max-w-[88%] whitespace-pre-line break-words rounded-2xl rounded-br-md bg-forest px-4 py-3 text-[15px] leading-relaxed text-paper">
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
                <div className="min-w-0 max-w-[92%] space-y-3">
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
                    <p className="whitespace-pre-line break-words text-[15px] leading-relaxed text-ink">{message.content}</p>
                  </div>

                  {message.citations?.map((citation, index) => (
                    <button
                      key={`${citation.documentId}-${index}`}
                      type="button"
                      onClick={() =>
                        setQuote({
                          kind: "verified",
                          label: "Follow-up answer citation",
                          quote: citation.quote,
                          documentName: citation.documentName,
                          page: citation.page,
                        })
                      }
                      aria-label={`View verified quote from ${citation.documentName}, ${pageLabel(citation.page)}`}
                      className="group block w-full rounded-xl border border-verify/20 bg-mint/40 p-3.5 text-left transition hover:border-verify/45 hover:bg-mint/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
                    >
                      <span className="flex items-start gap-2.5">
                        <Quote size={14} aria-hidden="true" className="mt-0.5 shrink-0 text-verify" />
                        <span className="min-w-0">
                          <span className="block break-words font-serif text-[14.5px] leading-relaxed text-ink">“{citation.quote}”</span>
                          <span className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-ink-faint">
                            <CircleCheck size={12} aria-hidden="true" className="text-verify" />
                            <FileText size={12} aria-hidden="true" />
                            <span className="break-all">{citation.documentName}</span> · {pageLabel(citation.page)}
                            <span className="ml-1 text-verify opacity-0 transition group-hover:opacity-100">· click to inspect</span>
                          </span>
                        </span>
                      </span>
                    </button>
                  ))}

                  {message.dropped && message.dropped > 0 ? (
                    <p className="text-xs leading-relaxed text-amber">
                      {message.dropped} model citation{message.dropped === 1 ? " was" : "s were"} removed because the quote could
                      not be verified in your documents.
                    </p>
                  ) : null}
                  {!message.notCovered && message.omitted && message.omitted > 0 ? (
                    <p className="text-xs leading-relaxed text-ink-faint">
                      {message.omitted} additional verified citation{message.omitted === 1 ? "" : "s"} not shown (limit of three
                      per answer).
                    </p>
                  ) : null}
                </div>
              </div>
            ),
          )}

          {busy ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex items-center gap-2.5 rounded-2xl rounded-bl-md border border-line bg-paper/60 px-4 py-3 text-sm text-ink-soft">
                <Spinner size={15} className="text-verify" />
                Reading your documents…
              </div>
              <button
                type="button"
                onClick={cancelAsk}
                className="inline-flex items-center gap-1.5 rounded-full border border-line bg-card px-3 py-1.5 text-xs font-medium text-ink-soft transition hover:border-brick/30 hover:bg-brick-soft hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
              >
                <X size={12} aria-hidden="true" />
                Cancel question
              </button>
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
            className="min-w-0 flex-1 rounded-xl border border-line bg-card px-4 py-3 text-base text-ink outline-none transition placeholder:text-ink-faint focus:border-verify focus:ring-2 focus:ring-verify/20 sm:text-[15px]"
          />
          <button
            type="submit"
            disabled={busy || input.trim().length < 3}
            aria-label="Send question"
            className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-forest px-4 py-3 text-sm font-semibold text-paper transition hover:bg-forest-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest disabled:cursor-not-allowed disabled:opacity-45"
          >
            {busy ? <Spinner size={15} /> : <Send size={15} aria-hidden="true" />}
            <span className="hidden sm:inline">Ask</span>
          </button>
        </form>
      </div>
      <p className="mt-3 text-xs leading-relaxed text-ink-faint">
        Answers come from Nexus Auto and citations are kept only when their quote appears verbatim in the named document.
        General information, not legal, tax, or investment advice.
      </p>
      <QuoteDialog target={quote} onClose={closeQuote} />
    </section>
  );
}
