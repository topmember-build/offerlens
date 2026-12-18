"use client";

import { ExternalLink, ReceiptText, ShieldCheck } from "lucide-react";
import { useMemo } from "react";
import { fmtCostUSD, fmtLatency, fmtNumber, fmtTokens } from "@/lib/format";
import { OPUS_55_BASELINE, summarizeReceipt } from "@/lib/pricing";
import type { ReceiptCall } from "@/lib/types";
import { Eyebrow } from "./ui";

function CostStat({
  label,
  value,
  sub,
  highlight,
}: {
  label: string;
  value: string;
  sub?: string;
  highlight?: boolean;
}) {
  return (
    <div
      className={
        highlight
          ? "rounded-2xl border border-verify/25 bg-mint/60 px-4 py-3.5"
          : "rounded-2xl border border-line bg-card px-4 py-3.5"
      }
    >
      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-faint">{label}</p>
      <p className={highlight ? "mt-1 text-2xl font-semibold tracking-tight text-verify tabular" : "mt-1 text-2xl font-semibold tracking-tight text-ink tabular"}>
        {value}
      </p>
      {sub ? <p className="mt-1 text-xs leading-snug text-ink-faint">{sub}</p> : null}
    </div>
  );
}

export function ReceiptSection({ calls }: { calls: ReceiptCall[] }) {
  const receipt = useMemo(() => summarizeReceipt(calls), [calls]);
  const totals = receipt.totals;
  const hasPricedCalls = totals.pricedCalls > 0;
  const actualDisplay = hasPricedCalls ? fmtCostUSD(totals.actualCostUsd) : "n/a";
  const savedDisplay = hasPricedCalls ? fmtCostUSD(totals.savedUsd) : "n/a";
  const savedPctDisplay = hasPricedCalls && totals.savingsPct !== null ? `${totals.savingsPct.toFixed(1)}%` : null;
  const unpricedNote =
    totals.unpricedCalls > 0
      ? `${totals.unpricedCalls} call${totals.unpricedCalls === 1 ? "" : "s"} had no price and ${totals.unpricedCalls === 1 ? "is" : "are"} excluded from actual cost and savings`
      : null;

  return (
    <section id="receipt" className="scroll-mt-28">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <Eyebrow>07 · Nexus receipt</Eyebrow>
          <h2 className="mt-2 font-serif text-3xl leading-tight text-ink sm:text-4xl">Every model call, on the record.</h2>
          <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-ink-soft">
            Every AI request goes to Fireworks Nexus with <code className="rounded bg-paper-deep px-1.5 py-0.5 text-[13px]">model: auto</code>{" "}
            and open-weight providers only. The response names the model that actually served the turn; here is what this
            session used, and what it saved against Claude Opus 5.5 list pricing.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <a
            href="https://nexus.fireworks.ai/routing"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-full border border-line bg-card px-3.5 py-2 text-xs font-semibold text-ink transition hover:border-forest/30 hover:bg-mint/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
          >
            Nexus Analytics
            <ExternalLink size={13} aria-hidden="true" />
          </a>
          <a
            href="https://nexus.fireworks.ai/savings"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-full border border-line bg-card px-3.5 py-2 text-xs font-semibold text-ink transition hover:border-forest/30 hover:bg-mint/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
          >
            Nexus Savings
            <ExternalLink size={13} aria-hidden="true" />
          </a>
        </div>
      </div>

      {calls.length === 0 ? (
        <div className="mt-7 flex items-center gap-3 rounded-2xl border border-dashed border-line bg-card/60 px-5 py-6 text-sm text-ink-soft">
          <ReceiptText size={18} aria-hidden="true" className="text-ink-faint" />
          No live model calls have been made in this session yet.
        </div>
      ) : (
        <>
          <div className="mt-7 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
            <CostStat
              label="Model calls"
              value={fmtNumber(totals.callCount, 0)}
              sub={`${totals.pricedCalls} priced · ${totals.unpricedCalls} unpriced`}
            />
            <CostStat
              label="Total tokens"
              value={fmtTokens(totals.totalTokens)}
              sub={`${fmtNumber(totals.inputTokens, 0)} in (${fmtNumber(totals.cachedInputTokens, 0)} cached) · ${fmtNumber(totals.outputTokens, 0)} out`}
            />
            <CostStat
              label="Actual cost (est.)"
              value={actualDisplay}
              sub={
                totals.unpricedCalls > 0
                  ? `${totals.pricedCalls} priced call${totals.pricedCalls === 1 ? "" : "s"} included; ${totals.unpricedCalls} unpriced`
                  : "provider usage cost / list price"
              }
            />
            <CostStat
              label={`${OPUS_55_BASELINE.label} baseline`}
              value={fmtCostUSD(totals.baselineCostUsd)}
              sub="All calls · $4 in · $0.20 cached · $20 out / 1M"
            />
            <CostStat
              label="Saved vs. Opus 5.5"
              value={savedDisplay}
              sub={
                savedPctDisplay
                  ? `${savedPctDisplay} lower over ${totals.pricedCalls} priced call${totals.pricedCalls === 1 ? "" : "s"}`
                  : "no priced calls to compare"
              }
              highlight
            />
          </div>

          <div className="mt-5 overflow-hidden rounded-2xl border border-line bg-card shadow-[0_1px_0_rgba(21,32,28,0.04)]">
            <div
              role="region"
              aria-label="Nexus model call table, scroll horizontally to see all columns"
              tabIndex={0}
              className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-forest"
            >
              <table className="w-full min-w-[860px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-line bg-paper/60 text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-faint">
                    <th scope="col" className="px-4 py-3 font-semibold">Stage</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Served model</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Tokens (in · cached · out)</th>
                    <th scope="col" className="px-4 py-3 text-right font-semibold">Latency</th>
                    <th scope="col" className="px-4 py-3 text-right font-semibold">Actual</th>
                    <th scope="col" className="px-4 py-3 text-right font-semibold">Opus 5.5 est.</th>
                    <th scope="col" className="px-4 py-3 text-right font-semibold">Saved</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/80">
                  {calls.map((call) => (
                    <tr key={call.id} className="align-top transition hover:bg-paper/40">
                      <td className="px-4 py-3.5">
                        <p className="font-medium text-ink">{call.stage}</p>
                        <p className="mt-0.5 text-[11px] text-ink-faint">
                          requested <span className="font-mono">auto</span>
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="break-all font-mono text-[12px] leading-relaxed text-ink">{call.servedModel}</p>
                        <p className="mt-0.5 text-[11px] text-ink-faint">open-weight model via Nexus</p>
                      </td>
                      <td className="px-4 py-3.5 tabular">
                        <p className="text-ink">
                          {fmtNumber(call.inputTokens, 0)} · {fmtNumber(call.cachedInputTokens, 0)} · {fmtNumber(call.outputTokens, 0)}
                        </p>
                        <p className="mt-0.5 text-[11px] text-ink-faint">
                          {fmtTokens(call.totalTokens)} total
                          {call.reasoningTokens > 0 ? ` · ${fmtNumber(call.reasoningTokens, 0)} reasoning` : ""}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 text-right tabular text-ink-soft">{fmtLatency(call.latencyMs)}</td>
                      <td className="px-4 py-3.5 text-right tabular">
                        <p className="font-medium text-ink">
                          {call.actualCostUsd === null ? "n/a" : fmtCostUSD(call.actualCostUsd)}
                        </p>
                        <p className="mt-0.5 text-[11px] text-ink-faint">
                          {call.costSource === "provider" ? "provider-reported" : call.costSource === "list-price" ? "list price" : "unpriced"}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 text-right tabular text-ink-soft">{fmtCostUSD(call.baselineCostUsd)}</td>
                      <td className="px-4 py-3.5 text-right font-semibold tabular text-verify">
                        {call.savedUsd === null ? "n/a" : fmtCostUSD(call.savedUsd)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-t border-line bg-paper/50 px-4 py-3 text-sm">
              <span className="inline-flex flex-wrap items-center gap-2 font-medium text-ink">
                <ShieldCheck size={16} aria-hidden="true" className="text-verify" />
                <span>
                  Session total: {fmtNumber(totals.callCount, 0)} calls · {fmtTokens(totals.totalTokens)} tokens ·{" "}
                  {actualDisplay} actual vs. {fmtCostUSD(totals.pricedBaselineUsd)} Opus 5.5 on priced calls
                  {unpricedNote ? ` (${unpricedNote})` : ""}
                </span>
              </span>
              <span className="font-semibold text-verify tabular">
                Saved {savedDisplay}
                {savedPctDisplay ? ` (${savedPctDisplay})` : ""}
              </span>
            </div>
          </div>
        </>
      )}

      <div className="mt-4 space-y-1.5 text-xs leading-relaxed text-ink-faint">
        <p>
          <span className="font-medium text-ink-soft">How costs are computed:</span> actual cost uses the{" "}
          <code className="rounded bg-paper-deep px-1 py-0.5">usage.cost</code> returned by Fireworks when present, otherwise the
          served model&apos;s published Fireworks serverless list price. The Claude Opus 5.5 baseline applies $4.00 input, $0.20
          cached input, and $20.00 output per 1M tokens. Both are estimates, not invoices. Savings compare only calls that have
          an actual cost; calls with no available price show n/a and are excluded from savings totals.
        </p>
        <p>
          <span className="font-medium text-ink-soft">Where the model names come from:</span> the{" "}
          <code className="rounded bg-paper-deep px-1 py-0.5">x-firerouter-served-model</code> response header (falling back to
          the response&apos;s <code className="rounded bg-paper-deep px-1 py-0.5">model</code> field). Nexus can route each turn
          to a different open-weight model, so names can change call to call.
        </p>
        <p>
          Build-window usage, served models, and cost savings for the deployment account appear in the Nexus Analytics and
          Savings dashboards. OfferLens never sends your API key to the browser and does not store your documents.
        </p>
      </div>
    </section>
  );
}
