# OfferLens — demo video plan (human speaker)

The Fireworks Ultra-fast Buildathon requires a demo video with a **human speaker** explaining the project. AI-generated voiceovers, synthetic voice, or AI-generated video are strictly prohibited and make the submission ineligible. Record yourself speaking naturally — the script below is a guide, not a teleprompter read.

Target length: **3–4 minutes**. Have camera + microphone on; share your entire screen.

## Before you hit record

- [ ] Open the live app (or `npm run start` locally on `http://localhost:3100`) in a clean browser window at 100% zoom, no other OfferLens tabs.
- [ ] Have the Nexus dashboard tabs ready in a second window: **Analytics** (`https://nexus.fireworks.ai/routing`) and **Savings** (`https://nexus.fireworks.ai/savings`) with the Dec 14–18 UTC build-window range selected. Redact account/billing details before showing or uploading any screenshot.
- [ ] Do **not** show `.env.local`, terminal output with keys, or browser devtools.
- [ ] Quit or hide chat apps and notifications.
- [ ] Test microphone levels with a 10-second clip.

## 1. The problem (≈ 30 seconds)

> Hi, I'm [name], and this is OfferLens. I built it for people negotiating their first or second startup offer — especially engineers and new grads who get a two-page offer letter and a twenty-page equity grant notice, and have no idea which parts actually matter.
>
> Today the workflow is: skim the letter, Google what a "cliff" or a "90-day post-termination exercise window" means, maybe paste fragments into a chatbot, and try to work out what 18,000 options are even worth. Generic chatbots make it worse: they invent numbers, paraphrase clauses that aren't in your document, and give you confident legal-sounding advice. And the equity math — vesting, dilution, spread, exercise cost — is exactly the part an LLM should not be doing by hand.

## 2. The walkthrough + how Nexus was used (≈ 60–75 seconds)

> OfferLens takes an offer letter and option grant and produces a quote-verified report.
>
> Here's the design. I split the work into two buckets. **Code owns anything that must be exact**: extracting text per PDF page, verifying every quote against the source, a rule pack of nine common startup-offer traps, vesting and exit math, and all the cost accounting. **Nexus Auto owns language**: pulling structured terms out of messy legal prose, explaining what each clause means in plain English, drafting recruiter questions and a negotiation email, and answering follow-up questions about the packet.
>
> Every AI call goes through **Fireworks Nexus Auto** with model `auto`. I picked the **Indie track with the open-weight models-only option**: I ran `nexus auto --providers fireworks`, so Auto only routes to open-weight models hosted on Fireworks. During the build I used the Nexus CLI to route my coding agent through Auto as well.
>
> Every AI request — extraction, clause analysis, follow-up answers, email drafts, even repair calls when a model returns bad JSON — is recorded on an on-screen receipt with the served model, tokens, latency, provider-reported cost, and savings against Claude Opus 5.5 list price.

## 3. Live working demo (≈ 90–120 seconds)

Do this on the live app, not a mockup.

1. **Landing page.** Point at the `NEXUS AUTO`, `Open-weight only`, and buildathon badges. Mention the sample packet is fictional and the same pipeline runs on your own PDFs.
2. **Click "Analyze sample packet".** While the progress view runs (~15–25 s), narrate:
   > First Nexus Auto extracts fields with a verbatim supporting quote for each one. Then code checks every quote against the PDF pages — if a quote isn't really in the document, the value is dropped. Then the rule pack runs, and Nexus Auto explains the flagged clauses and writes recruiter questions.
3. **Term sheet.** Scroll through. Point out 23 verified terms + the missing fully diluted share count. Click a verified badge on the salary or strike price:
   > Every term opens its proof: the exact quote and the page it came from.
4. **Clause flags.** Show the high-severity flags: 90-day post-termination exercise window, discretionary acceleration, the extra model-found flag about forfeiture on termination for Cause. Note that every flag also carries a verified quote and a concrete "ask".
5. **Recruiter questions.** Show the generated questions tied to the packet's actual numbers.
6. **Equity math.** Change fully diluted shares to `30000000` and drag the exit slider:
   > This panel is pure code. No model touches it. It shows vested options, spread, exercise cost, ownership and dilution — and it labels the share count as an assumption because the packet doesn't state one.
7. **Follow-up Q&A.** Ask: *"If I leave after 18 months, how many options are vested and what is the last day I can exercise them?"* Show the answer and its citation chip; open the citation proof.
   > The vesting table is computed in code and handed to the model as a lookup table. Citations are verified verbatim.
8. **Negotiation email.** Draft the email with the default selected asks. Show subject + body + included asks.
   > Only the asks I check are sent to the model, and nothing is emailed automatically.
9. **Receipt.** Scroll to the bottom. Point out the per-call rows and totals (4 calls, served model, ~$0.02 vs ~$0.28 Opus baseline).
   > This is the entire session: every call, the model that actually served it, the tokens including reasoning tokens, the latency, the actual cost, and what it saved.

If a call takes longer than ~30 s on camera, keep talking through the progress steps; do not cut to a pre-baked report.

## 4. Favorite Nexus feature (≈ 30–40 seconds)

Say the required sentence clearly and finish with a concrete example from this build:

> **My favorite feature about Fireworks Nexus is** the automatic model routing combined with the real per-call receipt. I send one request with model `auto`, and Nexus picks an open-weight model that's fast and cheap enough for the job — in this session it was DeepSeek V4.1 Flash 1214 Ultra-fast. The response tells me which model actually served the turn, and the cost is right there in the usage data. That let OfferLens show the user — and me — the real cost of every call: four calls for the whole report cost about two cents, and saved over ninety percent against the Claude Opus 5.5 baseline. Routing different turns to different open models is exactly what makes an open-weight-only build viable at this price.

Optional for the walkthrough section (if you have Nexus dashboards open): briefly show Analytics for the Dec 14–18 build window — the served models and token counts — and Savings showing the build-window savings versus the Opus baseline. Make sure no account email, billing details, or API keys are visible.

## 5. Close (≈ 15 seconds)

> OfferLens is open source under the MIT license at github.com/topmember-build/offerlens, and it's live at offerlens-lemon.vercel.app. The README covers setup, the verification pipeline, and the receipt methodology. Thanks for watching.

## After recording

- [ ] Watch the whole recording once with sound. Confirm: human voice, no synthetic speech, live demo visible, the exact "My favorite feature about Fireworks Nexus is…" line is audible, no keys or account/billing details on screen.
- [ ] Save the file and upload it through the HackerSquad Builder Portal submission flow.
- [ ] Save redacted screenshots of Nexus **Analytics** and **Savings** (Dec 14–18 UTC, build window) alongside the submission.
