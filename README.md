# OfferLens

**Read the startup offer before you sign it.**

OfferLens turns a startup offer letter and option grant into a quote-verified term sheet, clause flags, recruiter questions, deterministic equity math, grounded follow-up answers, and a negotiation email, with every AI call shown on an on-screen Nexus receipt.

Built for the **Fireworks Ultra-fast Buildathon** (Indie track, **open-weight models only**). Every model call goes to **Fireworks Nexus Auto** (`model: "auto"`), and every displayed term, citation, and number is either verified against the source text or computed in code.

**Live demo:** <https://offerlens-online.vercel.app> · **Repo:** <https://github.com/topmember-build/offerlens> · **Demo video:** <https://youtu.be/Dm0Wt2nIGWY>

![OfferLens landing page](docs/screenshots/01-landing.png)

## Why OfferLens exists

Startup offer packets are written by companies, for companies. A candidate usually gets a congratulatory email, a six-to-ten page offer letter, an equity grant notice, and a plan document at the same time, with a short deadline to decide. The first page is easy to read because it lists the role and base salary. The terms that decide whether the offer is actually good are scattered through the rest: a 12-month cliff, a 90-day post-termination exercise window, acceleration that is "discretionary," a sign-on bonus that claws back if you leave within a year, and a bonus that is "target" but not guaranteed. Many candidates negotiate salary and never ask about the clauses that can be worth more.

OfferLens was built during the **Fireworks Ultra-fast Buildathon** to make that first read faster, clearer, and more honest. Two ideas shaped it:

1. **Open-weight models are good enough to read the whole packet.** Nexus Auto can pull structured terms out of dense documents, explain clauses in plain English, answer follow-up questions, and draft a negotiation email. Routing through Fireworks-hosted open-weight models keeps the system affordable and avoids locking the product to a single proprietary model.
2. **High-stakes AI has to be checkable.** An offer tool that invents a number, misquotes a clause, or quietly drops a term is worse than no tool. OfferLens treats the model as one component in a larger system: deterministic code verifies quotes, checks values, runs the rule pack, does the equity math, and records every model call and cost.

The result is a private first pass that helps a candidate understand what they are being offered before they talk to a recruiter, a lawyer, or a tax adviser.

## Problems it solves

- **Information asymmetry.** The company writes the packet and understands every clause. The candidate sees a salary number and a share count. OfferLens surfaces the rest of the deal in one place: cash, bonus certainty, sign-on clawbacks, equity type, vesting, exercise window, early exercise, acceleration, expiration, and plan details.
- **Fragmented paperwork.** Salary and bonus usually live in the offer letter, vesting and exercise terms in the grant notice, and acceleration or plan rules in the equity plan. OfferLens reads up to four PDFs together, a built-in sample packet, or pasted offer text, and attaches every verified term to a document and page.
- **Standard-looking terms that are easy to miss.** OfferLens ships with a deterministic rule pack for common startup-offer traps: long post-termination exercise windows, discretionary or missing acceleration, discretionary bonus language, sign-on clawbacks, early-exercise bans, cliffs, Board approval, at-will employment, and no guaranteed refresh. Nexus Auto explains each triggered rule and can add material extra flags only when their quotes are verified in the documents.
- **Equity math that is easy to get wrong.** A four-year grant with a 12-month cliff does not vest smoothly from month one. Spread, exercise cost, dilution, ownership, and gross versus net value all interact. OfferLens computes vesting at any month, respects the packet's cliff and cadence, and labels every missing input as an assumption the user controls. No model touches that arithmetic.
- **Generic AI answers are not enough for high-stakes documents.** OfferLens accepts a term only when Nexus Auto supplies a quote, the quote appears verbatim in the extracted text, and the quote actually states the value. Every citation in follow-up answers is verified the same way, and unverifiable ones are dropped and counted. Questions the packet does not answer are marked **Not covered** instead of being filled in with general knowledge.
- **Understanding is not the same as acting.** A verified flag list is more useful when it turns into a short list of recruiter questions and a plain-text negotiation email focused on the asks the candidate chose, not a generic template.
- **AI cost and routing are usually invisible.** Every model call is listed on an on-screen Nexus receipt with the served model, tokens, latency, actual cost, an Opus 5.5 baseline, and estimated savings. The same receipt stays on screen for degraded or failed runs so billed calls do not disappear.
- **Documents are sensitive.** OfferLens processes uploads in memory for the request and does not store them on disk or in a database. The API key stays server-side, and pasted or uploaded text is treated as untrusted data.

## Who it is for

- **Candidates evaluating a startup offer**, especially people who have never negotiated equity, vesting, or acceleration terms before.
- **Career changers and early-career engineers** who need a plain-English explanation and a concrete question list before a call with a recruiter or founder.
- **Mentors, coaches, and small career teams** who want a fast first pass before giving advice, without pretending the tool replaces professional review.
- **Builders interested in verifiable AI** who want to see a practical pattern: model for extraction and prose, code for checks, math, and receipts.

OfferLens is an informational tool, not legal, tax, or investment advice. It does not tell you whether to accept an offer.

## What it does

1. **Bring the packet.** Try the fictional sample packet (`Kestrel Works, Inc.` offer letter + 2024 Equity Incentive Plan grant notice), upload your own PDFs, or paste offer text.
2. **Get a quote-verified term sheet.** 24 terms: company, candidate, role, dates, salary, bonus and whether it is guaranteed, sign-on and clawback, equity type, unit count, strike, vesting term/cliff/cadence, exercise window, early exercise, acceleration, expiration, plan name, and fully diluted shares. A value is shown only when Nexus Auto supplied a quote, OfferLens found that quote verbatim in the extracted document text, and the quote actually states that value. Every verified term opens a proof dialog with the quote, document, and page.
3. **See what the terms actually mean.** A deterministic rule pack (10 rules covering common startup-offer traps: long post-termination exercise windows, discretionary or missing acceleration, discretionary bonus language, sign-on clawbacks, early-exercise bans, cliffs, Board approval, at-will employment, and no guaranteed refresh) runs on the verified facts. Nexus Auto explains each triggered rule in plain English, adds up to 3 material extra flags of its own (only if their quotes are verified verbatim in the documents), and writes 7-10 recruiter questions tied to the actual packet. If the explanation call fails, the report still arrives with rule-pack copy and fallback questions plus a visible notice and an **Analyze again** action.
4. **Run the equity math.** A deterministic calculator computes vested units at any month (respecting the packet's cliff and vesting cadence), spread at exit, ownership today and after dilution, exercise cost, and gross/net value for options, RSUs, or restricted stock. Nothing in this panel is generated by a model. Where the packet is silent (for example, fully diluted shares or strike), the panel labels the input as an assumption you control.
5. **Ask follow-ups.** Grounded Q&A about the packet. Vesting tables are built in code, every displayed citation is verified verbatim, and questions the packet does not answer are marked **Not covered** instead of being filled in with general knowledge. The server only accepts Q&A context that matches the HMAC-signed token returned with the analysis.
6. **Draft the negotiation email.** Pick only the flags you want to raise, choose a tone, and Nexus Auto drafts a short email using only the checked asks and verified numbers. The preview reports which asks were detected by a keyword check and can be copied, downloaded as `.txt`, or printed in a clean draft-only window.
7. **Check the receipt.** Every model call (extraction, clause analysis, follow-ups, email drafts, and any repair calls) is listed with the served model, tokens, reasoning tokens, latency, actual cost, Claude Opus 5.5 list-price baseline, and savings. Calls billed by a failed or degraded run stay on the receipt so nothing disappears.

### Screenshots

| Quote-verified term sheet | Proof dialog (quote → page) |
| --- | --- |
| ![Term sheet](docs/screenshots/02-term-sheet.png) | ![Quote proof dialog](docs/screenshots/03-quote-proof.png) |

| Clause flags & what they mean | Equity math (computed in code) |
| --- | --- |
| ![Clause flags](docs/screenshots/04-clause-flags.png) | ![Equity calculator](docs/screenshots/05-equity-math.png) |

| Grounded follow-up Q&A | Negotiation email |
| --- | --- |
| ![Follow-up Q&A](docs/screenshots/06-follow-up-qa.png) | ![Negotiation email](docs/screenshots/07-negotiation-email.png) |

![Nexus receipt](docs/screenshots/08-nexus-receipt.png)

## How it works

```text
Browser (Next.js App Router, React 19)
  │
  ├─ POST /api/analyze   multipart PDFs | { mode: "sample" } | { mode: "text", text }
  │    1. Extract text per page from PDFs (unpdf), enforcing size/page/character caps
  │    2. Nexus Auto → structured extraction with a supporting quote for every field
  │    3. Code verifies each quote verbatim and checks that the quote states the value;
  │       failures are dropped and reported with an issue code
  │    4. Code runs the deterministic rule pack on the verified facts
  │    5. Nexus Auto → plain-English explanations, extra flags, recruiter questions
  │    6. Code verifies extra-flag quotes and question text, merges flags, sorts by severity
  │    7. Returns facts + quotes + issues + flags + questions + receipt + signed analysisToken
  │
  ├─ POST /api/ask       question + history + deal context + documents + analysisToken
  │    1. Code verifies the HMAC token binds the documents and deal context to a real analysis
  │    2. Code builds a deterministic vesting schedule table from the deal context
  │    3. Nexus Auto answers using only facts, the table, and the documents
  │    4. Code verifies every citation verbatim; unverifiable ones are dropped and counted
  │
  └─ POST /api/draft     selected asks + tone + verified facts
       1. Nexus Auto drafts subject + body using only the selected asks
       2. Code checks which sent asks are detectable in the wording and returns the receipt
```

### Trust boundaries: what code owns vs. what the model does

| Concern | Owner | Guarantee |
| --- | --- | --- |
| Extracted fact values | Nexus Auto | Accepted only when the quote matches a source page after whitespace/typography normalization (no letters or digits removed) **and** the quote states that value (numbers, dates, names, booleans, enums, and acceleration type are checked). Failing values are dropped with an issue code and reported. |
| Clause flag text & extra flags | Nexus Auto | Every quote is verified against the documents. Extra flags with unverifiable quotes are discarded. Rule-pack flags always exist as a fallback. |
| Vesting, ownership, spread, exercise cost, exit value | **Code** | Pure functions in `src/lib/equity.ts`; covered by unit tests. The model never calculates these. |
| Follow-up citations | Nexus Auto | Verified verbatim; dropped citations are counted and any verified citations beyond the 3-chip display limit are noted. |
| Vesting table and deal context in Q&A | **Code** | Built from verified grant terms and given to the model as a lookup table. Client-supplied deal context is accepted only with a valid HMAC token from the analysis. |
| Draft ask detection | **Code** | Keyword detection over the returned draft; the UI says plainly that detection is not proof of intent. |
| Cost, tokens, savings | **Code** | Computed from the Fireworks response and published rates (`src/lib/pricing.ts`). Savings are computed only over calls that have an actual cost; unpriced calls are counted separately. |

### Prompt-injection and input handling

- Uploaded or pasted text is treated as untrusted document data. Prompts wrap documents and derived values in delimiter tags and instruct the model to ignore instructions inside them. Delimiter-like tags inside page text are neutralized before framing.
- `/api/ask` does not trust the browser's copy of the deal context or documents. It verifies an HMAC-SHA256 `analysisToken` (6-hour TTL) that binds the exact documents and deal context to a prior `/api/analyze` response. Tampered or stale context returns `400 CONTEXT_UNVERIFIED`.
- The draft prompt does not interpolate user-supplied names, role, company, or ask text into its instructions; they arrive as labeled data in the user turn.
- Model output is validated with zod schemas, normalized, and verified in code before display. HTML is never rendered from model output. In model-written prose (analysis text, follow-up answers, draft subject and body), typographic dashes such as em dashes, en dashes, and Unicode minus signs are normalized to commas or plain ASCII hyphens; verified quotes and extracted values stay verbatim.

### Staged degradation and error handling

- **Strict JSON with one repair attempt.** If a model response fails schema validation or cannot be parsed, the call is retried once with a repair instruction. Repair calls are recorded in the receipt too.
- **One safe upstream retry.** If the network path to Nexus Auto fails before a response arrives, or Fireworks returns `429`, `502`, `503`, or `504`, the client waits 600 ms and retries once, with a shorter 30-second timeout on that retry. Timeouts, auth failures, other HTTP errors, unreadable or oversized responses, empty responses, and rejected served models are not retried automatically, so a billed or accepted call is never hidden by a second attempt.
- **Clause-analysis fallback.** If the explanation stage fails, the report still returns with deterministic rule-pack explanations, fallback recruiter questions, and a visible notice plus an **Analyze again** action.
- **Extraction failure.** If extraction cannot produce at least one quote-verified fact after repair, the API returns `422 EXTRACTION_FAILED` with the receipt calls attached. The UI keeps those calls on the receipt.
- **Open-weight served-model guard.** The served model reported by the response or `x-firerouter-served-model` header must belong to an open-weight family (DeepSeek, GLM, Kimi, Qwen, Llama, Mistral, etc.). If Nexus routes to a proprietary or unrecognized served model, the call is rejected with a logged server error and a `502` rather than silently accepting it.
- **Limits.** Per-IP rate limits (analyze 8, draft 20, ask 40 per 10 minutes), a server-side daily model-call budget (`DAILY_MODEL_CALL_BUDGET`, default 400; reservations are refunded for unused calls), streaming request-size caps, and upstream timeouts. Shared caps live in `src/lib/limits.ts`.
- **No silent fallbacks.** If `FIREWORKS_API_KEY` is not configured, live routes return a clear `503 NOT_CONFIGURED` message. AI output is never faked.

### Shared limits

| Limit | Value |
| --- | --- |
| Files per analysis | 4 PDFs |
| Per-file / total upload | 4 MB each, 4 MB total (4.6 MB multipart request cap, under Vercel's request limit) |
| Pages / characters | 30 pages per document, 160,000 characters total across documents, 80,000 per pasted text |
| Pasted text minimum | 60 characters |
| Follow-up question / history message | 600 / 2,400 characters, 16 messages per request, 3 verified citations displayed (up to 12 verified in code) |
| Email draft | Up to 16 asks; body capped at 4,000 characters |
| Model output budgets (`max_tokens`) | Extraction 8,000; clause analysis 8,000; draft 5,000; Q&A 5,000 (repair calls allow roughly 1.35×) |

## Fireworks Nexus Auto usage

OfferLens is built to use Nexus Auto at runtime, not just during development:

- **Model routing.** All server calls use `model: "auto"` against the Fireworks inference endpoint (`NEXUS_API_BASE_URL`, default `https://api.fireworks.ai/inference/v1`). The build environment was configured with `nexus auto --providers fireworks`, which restricts Auto routing to **open-weight models hosted on Fireworks**.
- **Served model disclosure.** Each response's served model is read from the `x-firerouter-served-model` header (falling back to `response.model`) and displayed in the receipt. Nexus can route different turns to different open models; the receipt shows what actually served each call.
- **Open-weight enforcement.** The served model is checked against an open-weight allowlist in `src/lib/pricing.ts` on every call. Unknown or proprietary served models fail the call with a server-side log entry rather than appearing as an accepted result.
- **Receipt math.** Actual cost uses the provider-reported `usage.cost` when present; otherwise it applies the served model's published Fireworks serverless list price (uncached input, cached input, output per 1M tokens). The baseline is **Claude Opus 5.5** list price (input $4.00, cached input $0.20, output $20.00 per 1M tokens, the same baseline Fireworks Nexus uses on its Savings dashboard). Savings are computed only over priced calls; unpriced calls show as `n/a` in the UI and are excluded from actual cost and savings.
- **Server-side only.** `FIREWORKS_API_KEY` is read from the server environment and never sent to the browser. The browser only receives the normalized receipt fields.
- **Graceful reasoning budgets.** One served open model (`deepseek-v4p1-flash-1214-ultrafast`) is a reasoning model whose reasoning tokens count against `max_tokens`. Output budgets are sized (8,000 tokens for extraction/analysis, 5,000 for draft/Q&A) so the first call normally succeeds without a repair round-trip. If a response is empty or invalid, the single repair call still covers it.

Example live receipt from one local sample run (4 calls: extraction, clause analysis, one follow-up answer, one email draft):

| Stage | Served model | Input (cached) | Output (reasoning) | Latency | Actual | Opus 5.5 est. |
| --- | --- | --- | --- | --- | --- | --- |
| Extract terms | `glm-5p3` | 2,799 (560) | 757 | 7.44 s | $0.0066 | $0.0242 |
| Analyze clauses | `glm-5p3` | 3,324 (768) | 1,575 | 9.12 s | $0.0107 | $0.0419 |
| Follow-up answer | `deepseek-v4p1-flash-1214` | 3,380 | 413 (236) | 7.43 s | $0.0008 | $0.0218 |
| Draft email | `deepseek-v4p1-flash-1214` | 517 | 192 (40) | 3.18 s | $0.0002 | $0.0059 |
| **Total** | | **10,020 (1,328)** | **2,937** | | **$0.0183** | **$0.0938 (saved 80.5%)** |

Nexus Auto routed the first two calls to a GLM model and the next two to DeepSeek, which is exactly the per-turn routing the receipt is meant to expose. Costs, token counts, served models, and latencies vary by run and by routing.

## The sample packet

The fictional packet in `public/samples/offer-letter.pdf` and `public/samples/option-grant.pdf` (2 pages each) is for **Jordan Rivera**, Senior Software Engineer at **Kestrel Works, Inc.**, dated November 18, 2026. It was written to contain the clauses startup candidates miss most:

- Base salary **$185,000**; target bonus **10%**, discretionary and not earned until paid
- Sign-on bonus **$15,000** with full repayment if you leave within **12 months**
- **18,000** options at a **$4.25** strike price under the 2024 Equity Incentive Plan
- Start, grant, and vesting commencement date **January 5, 2027**; **4-year** vesting with a **12-month cliff**, then monthly (4,500 at month 12, then 375/month)
- **90-day** post-termination exercise window, no early exercise, discretionary acceleration only
- Grant subject to Board approval; future equity refresh purely discretionary; at-will employment
- **Fully diluted share count is not stated**, so the sample calculator starts from an explicit **24,000,000** sample assumption (custom uploads start from 10,000,000 assumed). The field labels the assumption and recalculates live when you change it.

In our final local sample run, 23 of the 24 tracked terms were verified, with fully diluted shares correctly marked as not stated and no values dropped. Model routing varies between runs: a term can be dropped (and listed under **Dropped model values** with a reason code) when that run's model output for it does not include a verbatim quote that states the value. The term sheet never shows a value that failed those checks.

The sample documents live as editable HTML in `scripts/sample-html/` and were rendered to PDF with headless Chrome (`--print-to-pdf --no-pdf-header-footer`).

## Tech stack

- **Next.js 16.5.3** (App Router, `cacheComponents`, `partialPrefetching`, Turbopack) + **React 19.3.1** + **TypeScript**
- **Tailwind CSS 4.3.3** via `@tailwindcss/turbopack` (no PostCSS config); custom editorial "paper & ink" theme with Georgia serif headings, Segoe UI system sans, Cascadia Code mono, custom range sliders, and reduced-motion support
- **unpdf** for PDF text extraction per page, **zod v4** for API validation
- **Vitest** for unit tests (138 tests across 12 files)
- No database: documents are processed per request in memory and not stored

## Project structure

```text
offerlens/
├─ src/
│  ├─ app/
│  │  ├─ api/analyze/route.ts     # PDF upload | sample | pasted text → verified report
│  │  ├─ api/ask/route.ts         # token-bound, citation-verified follow-up Q&A
│  │  ├─ api/draft/route.ts       # negotiation email draft
│  │  ├─ globals.css              # Tailwind v4 theme, slider, motion, print rules
│  │  ├─ layout.tsx
│  │  └─ page.tsx
│  ├─ components/                 # Intake, AnalyzingView, Report, TermSheet, QuoteDialog,
│  │                              # FlagsSection, QuestionsSection, EquityCalculator,
│  │                              # AskSection, EmailSection, ReceiptSection, ui
│  └─ lib/
│     ├─ nexus.ts                 # Nexus Auto client (model: "auto"), safe retry, served-model + usage capture
│     ├─ llm-json.ts              # strict JSON call + one repair attempt per stage
│     ├─ prompts.ts               # system/user prompts, delimiters, output budgets
│     ├─ extract.ts               # field specs, extraction validation, quote/value entailment
│     ├─ quotes.ts                # verbatim quote verification (whitespace/typography-safe)
│     ├─ token.ts                 # HMAC binding for Q&A context (documents + deal context)
│     ├─ rules.ts                 # deterministic clause rule pack + fallbacks
│     ├─ analyze.ts               # analysis pipeline orchestration
│     ├─ equity.ts                # deterministic vesting + exit math, cadence-aware
│     ├─ context.ts               # deal context + code-built vesting schedule text
│     ├─ draft.ts / ask.ts        # draft and Q&A pipelines, citation verification
│     ├─ pricing.ts               # model price table, open-weight allowlist, receipt/savings math
│     ├─ pdf.ts                   # PDF extraction, text docs, sample loader
│     ├─ http.ts                  # capped body reads, rate limits, daily model budget
│     ├─ validators.ts            # zod schemas for API payloads
│     ├─ limits.ts                # shared caps for API routes and UI
│     ├─ terms.ts / format.ts / types.ts
│     └─ __tests__/               # 12 files: equity, quotes, extract, support, pricing, rules,
│                                 # format, pdf, token, llm-json, validators, http
├─ public/samples/                # fictional sample offer packet (PDF)
├─ scripts/sample-html/           # HTML sources for the sample PDFs
└─ docs/screenshots/              # UI screenshots (no account or key material)
```

## Getting started

### Prerequisites

- Node.js 20.9+ (developed on Node 26)
- A Fireworks API key for Nexus Auto with open-weight routing (see below)

### 1. Install and configure

```bash
npm install
cp .env.example .env.local
```

Edit `.env.local`:

```dotenv
FIREWORKS_API_KEY=fw_...            # server-side only
# NEXUS_API_BASE_URL=https://api.fireworks.ai/inference/v1
# OFFERLENS_TOKEN_SECRET=...        # optional dedicated HMAC secret for Q&A context tokens
DAILY_MODEL_CALL_BUDGET=400          # max live model calls per UTC day per server process
```

If `OFFERLENS_TOKEN_SECRET` is not set, the token HMAC key is derived from `FIREWORKS_API_KEY`, so rotating the API key invalidates outstanding Q&A tokens (the UI simply asks you to analyze again).

To restrict Auto routing to open-weight providers with the Nexus CLI (as done for this build):

```bash
nexus login
nexus auto --providers fireworks    # Auto only routes to open-weight models on Fireworks
nexus status
```

For a deployed environment, create a dedicated **Nexus service account API key** in Nexus settings and use it as `FIREWORKS_API_KEY` there, so the deployment's spend is separated and capped. Never commit `.env.local` or paste a key into the browser.

### 2. Run

```bash
npm run dev          # http://localhost:3000
# or
npm run build && npm run start
```

### 3. Verify

```bash
npm run test         # 138 Vitest unit tests across 12 files
npm run typecheck    # tsc --noEmit
npm run lint         # ESLint
npm run verify       # all of the above + production build
```

The unit tests cover:

- quote verification (fabricated quotes, PDF line-wrap and typography normalization)
- extraction validation, quote-to-value entailment (numbers, dates, names, booleans, enums, acceleration), normalization, and drop counters
- deterministic rule-pack hints, fallbacks, and question padding
- cadence-aware vesting math and equity scenarios (monthly, quarterly, annual, cliffs)
- receipt pricing, open-weight served-model allowlist, unpriced-call handling, and savings math
- HMAC analysis tokens (tamper, mismatch, expiry, secret change)
- strict JSON parsing, Nexus client error mapping, one safe upstream retry, and served-model capture
- API schema validation and shared caps
- streamed capped request reads, client-key derivation, rate limits, and daily budget accounting
- formatting (including dash normalization in model prose) and PDF page extraction from the real sample packet

## API

| Route | Method | Body | Returns |
| --- | --- | --- | --- |
| `/api/analyze` | `POST` | `multipart/form-data` with `files` (1-4 PDFs), or JSON `{"mode":"sample"}`, or JSON `{"mode":"text","text":"..."}` | `AnalysisResult`: documents, 24 tracked facts with quotes/pages/status, issues with codes, quote counters (`quotesChecked`, `quotesVerified`, `quotesDropped`), flags, questions, summary, notices, degraded state, receipt, and `analysisToken` |
| `/api/ask` | `POST` | `{ question, history, dealContext, documents, analysisToken }` | `{ answer, citations, notCovered, droppedCitations, omittedCitations, receipt }` |
| `/api/draft` | `POST` | `{ tone, asks, candidateName?, company?, roleTitle?, facts? }` | `{ subject, body, includedAskIds, receipt }` |

Routes return `Cache-Control: no-store`. Error responses use `{ "error": { "code", "message" }, "calls"?: [...] }` with status codes `400`, `413`, `415`, `422`, `429`, `502`, `503`, and `504`. When a failure happened after one or more model calls, those calls are returned in `calls` so the client receipt stays complete.

## Deploy

The app deploys as a standard Next.js app with server route handlers (for example on Vercel). This repo is connected to a Vercel project whose production deployment runs at <https://offerlens-online.vercel.app> with `FIREWORKS_API_KEY` (server-side, encrypted) and `DAILY_MODEL_CALL_BUDGET=400`. To deploy your own copy:

1. Import the repository into Vercel (framework preset: Next.js).
2. Set environment variables: `FIREWORKS_API_KEY` (Nexus service-account key recommended), optionally `OFFERLENS_TOKEN_SECRET`, `DAILY_MODEL_CALL_BUDGET`, and `NEXUS_API_BASE_URL`.
3. Deploy. `outputFileTracingIncludes` in `next.config.ts` ensures the sample PDFs ship with the `/api/analyze` function.
4. `/api/analyze` sets `maxDuration = 240`; `/api/ask` and `/api/draft` set `maxDuration = 90`. Typical analysis takes roughly 20-45 seconds. Uploads are capped at 4 MB total so a multipart request fits under Vercel's 4.5 MB function request limit.

Vercel does not expose a per-deployment model-spend cap; the in-process `DAILY_MODEL_CALL_BUDGET` is the app-level brake (note it resets if the serverless instance is recycled). Use a dedicated, rate-limited Nexus service-account key for public deployments.

## What's next

OfferLens today is deliberately focused: analyze one offer packet, verify every shown term against its source, compute the equity math in code, answer grounded follow-ups, draft a negotiation email, and show the Nexus receipt. The ideas below are **planned directions, not shipped features**, ordered roughly by expected user value.

### Near-term improvements

- **Scanned PDFs with OCR.** Text-based PDFs work today, and scanned or image-only PDFs return an explicit error asking for pasted text. Adding local OCR (with a clear review step for low-confidence pages) would cover photographed or scanned offer letters.
- **Side-by-side offer comparison.** Compare two or more offers on one normalized screen: guaranteed cash, expected equity, vesting shape, exercise window, acceleration quality, and key risks. The deterministic fact model already gives this a clean foundation.
- **Shareable, redacted reports.** Export a clean PDF or private link with verified terms, proof quotes, and equity assumptions, with automatic redaction of names, addresses, and other personal details before sharing.
- **Broader rule packs and localization.** Add region- and role-specific clause libraries beyond US-style startup packets (for example UK, EU, and contractor agreements), and expand the equity plan coverage for refresh grants, tender offers, and secondary sales.
- **Clearer negotiation tracking.** Turn the draft into a lightweight negotiation log: what was asked, what the company answered, revised terms, and a re-analysis of the updated packet.
- **Richer deterministic calculators.** Add more code-computed scenarios such as multiple exit outcomes, preferred-stack dilution inputs, early-exercise and 83(b) deadline calendars, and side-by-side exercise timing. These stay illustrative and clearly separated from advice.

### Integrations

- **Email and calendar (Gmail, Outlook, Google Calendar).** Pull offer documents from an email thread after explicit consent, set decision and exercise deadlines, and hand a reviewed draft to the user's own email client.
- **Document storage (Google Drive, Dropbox, Notion).** Opt-in import from a user-selected folder and export of the verified report, negotiation notes, and assumptions.
- **A documented API and MCP server.** Expose the verified extraction pipeline, rule pack, and equity engine to other tools and assistants so they do not reimplement quote checking or vesting math.
- **Career-coach and small-team workspaces.** Shared review queues, templates, and comments for coaches or university career centers, with per-workspace usage limits and audit logs.
- **Recruiter-side explainability mode.** A complementary view for recruiters to see exactly which clause produced a flag and why, without exposing candidate notes.
- **Nexus usage links and org budgets.** Deep links from each on-screen receipt to the corresponding Nexus Analytics and Savings views, plus workspace-level budgets and alerts through Nexus service accounts.
- **Browser extension.** Analyze an offer PDF already open in the browser, with an explicit preview before any document text leaves the page.

### Platform and quality

- **Opt-in accounts with durable, encrypted storage.** Today there is no database and uploads are processed in memory per request. Accounts would let users come back to a packet, keep a negotiation history, and delete their data at will.
- **Streaming stage progress.** The current interface reports elapsed time honestly while the server runs the pipeline and returns once at the end. Server-sent events could show per-stage progress as each verified step completes.
- **Stronger spend controls.** Move from the in-process daily call budget to per-user quotas, dedicated capped service-account keys, and provider-side budget alerts so public deployments are protected even when serverless instances recycle.
- **Open-weight model benchmarks.** Track verification pass rate, latency, and cost across the open-weight models Nexus Auto routes to, so routing and receipt baselines can be tuned with evidence rather than guesses.
- **Localization and broader accessibility.** Translate the interface and rule explanations, add keyboard and screen-reader audits beyond the current focus and dialog checks, and test more device classes and browsers.

## Privacy, limitations, and disclaimer

- **Your documents:** Uploaded PDFs and pasted text are processed in memory for the request. OfferLens does not store documents on disk or in a database. The extracted text is sent to Fireworks via Nexus Auto to produce the report, answers, and draft, so do not upload documents you are not permitted to share with that provider.
- **Your API key:** `FIREWORKS_API_KEY` never leaves the server; the browser only receives the receipt metadata and an HMAC token for Q&A context.
- **English and US-style documents:** Extraction, rule hints, and formatting are tuned for English-language US startup offer letters and equity grant notices; amounts are treated as USD. Other formats may parse partially.
- **AI can be wrong.** OfferLens verifies that quotes exist in the documents and state the shown values, and computes numbers in code, but it can still miss clauses, drop a term whose model quote was imperfect, misread ambiguous language, or produce imperfect prose. Always read the original documents and the included proof quotes.
- **Not legal, tax, or investment advice.** OfferLens is an informational tool. It does not tell you whether to accept or reject an offer, does not value your equity, and does not provide legal, tax, or investment advice. Equity projections are illustrative pre-tax scenarios based on your own assumptions. Talk to a qualified professional before signing or making tax elections.
- **Sample packet is fictional.** Kestrel Works, Inc., Jordan Rivera, and all names, amounts, and addresses in the sample documents are invented for demonstration.

## Buildathon notes

- **Event:** Fireworks Ultra-fast Buildathon, December 14-20, 2026.
- **Track:** Indie.
- **Model option:** Open-weight models only. Nexus Auto was restricted to Fireworks-hosted open-weight providers during the build and is used at runtime for all AI calls in the deployed app. Served models are checked against an open-weight allowlist on every call.
- **Built during the event window:** OfferLens was created from an empty Next.js scaffold during the buildathon; the fictional sample packet, prompts, rule pack, calculator, UI, tests, and this README were all written in the window.
- **Demo video:** [Watch the 3:55.6 demo on YouTube](https://youtu.be/Dm0Wt2nIGWY). Recorded with a human speaker (no synthetic voice or AI-generated video) covering the problem, a walkthrough including Nexus Auto usage, a live run on the sample packet, and the favorite Nexus feature with an example.

## License

[MIT](LICENSE)
