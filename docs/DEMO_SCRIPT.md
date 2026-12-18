# OfferLens demo video plan (human speaker)

The Fireworks Ultra-fast Buildathon requires a demo video with a **human speaker** explaining the project. AI-generated voiceovers, synthetic voice, or AI-generated video are strictly prohibited and make the submission ineligible. Record yourself speaking naturally; the script below is a guide, not a teleprompter read.

Target length: **3-4 minutes**. Have camera + microphone on; share your entire screen.

## Before you hit record

- [ ] Open the live app (or `npm run start` locally on `http://localhost:3100`) in a clean browser window at 100% zoom, no other OfferLens tabs.
- [ ] Have the Nexus dashboard tabs ready in a second window: **Analytics** (`https://nexus.fireworks.ai/routing`) and **Savings** (`https://nexus.fireworks.ai/savings`) with the Dec 14-18 UTC build-window range selected. Redact account/billing details before showing or uploading any screenshot.
- [ ] Do **not** show `.env.local`, terminal output with keys, or browser devtools.
- [ ] Quit or hide chat apps and notifications.
- [ ] Test microphone levels with a 10-second clip.

## 1. The problem (≈ 30 seconds)

> Hi, I'm [name], and this is OfferLens. I built it for people negotiating their first or second startup offer, especially engineers and new grads who get a two-page offer letter and a twenty-page equity grant notice, and have no idea which parts actually matter.
>
> Today the workflow is: skim the letter, Google what a "cliff" or a "90-day post-termination exercise window" means, maybe paste fragments into a chatbot, and try to work out what 18,000 options are even worth. Generic chatbots make it worse: they invent numbers, paraphrase clauses that aren't in your document, and give you confident legal-sounding advice. And the equity math (vesting, dilution, spread, exercise cost) is exactly the part an LLM should not be doing by hand.

## 2. The walkthrough + how Nexus was used (≈ 60-75 seconds)

> OfferLens takes an offer letter and option grant and produces a quote-verified report.
>
> Here's the design. I split the work into two buckets. **Code owns anything that must be exact**: extracting text per PDF page, verifying every quote against the source, a deterministic rule pack covering the common startup-offer traps, vesting and exit math, and all the cost accounting. **Nexus Auto owns language**: pulling structured terms out of messy legal prose, explaining what each clause means in plain English, drafting recruiter questions and a negotiation email, and answering follow-up questions about the packet.
>
> Every AI call goes through **Fireworks Nexus Auto** with model `auto`. I picked the **Indie track with the open-weight models-only option**: I ran `nexus auto --providers fireworks`, so Auto only routes to open-weight models hosted on Fireworks. OfferLens also checks the served model against an open-weight allowlist on every call, so a misrouted request fails loudly instead of slipping into the report. During the build I used the Nexus CLI to route my coding agent through Auto as well.
>
> Every AI request (extraction, clause analysis, follow-up answers, email drafts, even repair calls when a model returns bad JSON) is recorded on an on-screen receipt with the served model, tokens, latency, provider-reported cost, and savings against Claude Opus 5.5 list price.

## 3. Live working demo (≈ 90-120 seconds)

Do this on the live app, not a mockup.

1. **Landing page.** Point at the `NEXUS AUTO`, `Open-weight only`, and buildathon badges. Mention the sample packet is fictional and the same pipeline runs on your own PDFs.
2. **Click "Analyze sample packet".** While the progress view runs (~20-45 s), narrate:
   > First Nexus Auto extracts fields with a verbatim supporting quote for each one. Then code checks two things: that every quote appears in the PDF, and that the quote actually states the value. If either check fails, the value is dropped and listed as a dropped model value. Then the rule pack runs, and Nexus Auto explains the flagged clauses and writes recruiter questions. The progress screen is honest: those stages complete together when the response comes back, so it shows elapsed time and a Cancel button instead of a fake percentage.
3. **Term sheet.** Scroll through. Point out the verified terms (23 of 24 on our clean local run) and the missing fully diluted share count. Open the "Dropped model values" section if present. Click a verified row on the salary or strike price:
   > Every term opens its proof: the exact quote and the page it came from. The term sheet, flags, and questions are all still there even if the explanation call fails, thanks to the rule-pack fallback.
4. **Clause flags.** Show the high-severity flags, such as the 90-day post-termination exercise window and discretionary acceleration. If the model added an extra verified flag (for example forfeiture on termination for Cause), point it out; otherwise note that the rule pack already covers the core traps. Every flag carries a verified quote and a concrete "ask".
5. **Recruiter questions.** Show the generated questions tied to the packet's actual numbers.
6. **Equity math.** Change fully diluted shares to `30000000` and drag the exit slider:
   > This panel is pure code. No model touches it. It shows vested options, spread, exercise cost, ownership and dilution, and it labels the share count as an assumption because the packet doesn't state one.
7. **Follow-up Q&A.** Ask: *"If I leave after 18 months, how many options are vested and what is the last day I can exercise them?"* Show the answer and its citation chip; open the citation proof.
   > The vesting table is computed in code and handed to the model as a lookup table. Citations are verified verbatim. The browser also sends a signed token from the analysis, so the server only trusts deal context that matches a real run.
8. **Negotiation email.** Draft the email with the default selected asks. Show subject + body, the included-asks panel, and note that changing a checkbox afterwards marks the preview as stale until you redraft.
   > Only the asks I check are sent to the model, and nothing is emailed automatically. Copy, download as text, or print a clean draft-only view all work locally in the browser.
9. **Receipt.** Scroll to the bottom. Point out the per-call rows and totals (in my run: four calls across the sample analysis, one follow-up, and one draft, under two cents against the Claude Opus 5.5 list-price baseline and about eighty percent saved).
   > This is the entire session: every call, the model that actually served it, the tokens including reasoning tokens, the latency, the actual cost, and what it saved. Calls from a failed or degraded attempt stay on the receipt too.

If a call takes longer than ~45 s on camera, keep talking through the elapsed-time view; do not cut to a pre-baked report.

## 4. Favorite Nexus feature (≈ 30-40 seconds)

Say the required sentence clearly and finish with a concrete example from this build:

> **My favorite feature about Fireworks Nexus is** the automatic model routing combined with the real per-call receipt. I send one request with model `auto`, and Nexus picks an open-weight model that's fast and cheap enough for the job. For example, in one of my runs it routed extraction and clause analysis to a GLM model and the follow-up and draft to DeepSeek V4.1 Flash 1214, and both show right there on the receipt. The response tells me which model actually served each turn, and the cost is right there in the usage data. That let OfferLens show the user, and me, the real cost of every call: a full report plus a follow-up and an email draft came to under two cents, saving about eighty percent against the Claude Opus 5.5 list-price baseline. OfferLens also rejects any served model that is not on its open-weight allowlist. Routing different turns to different open models is exactly what makes an open-weight-only build viable at this price.

Optional for the walkthrough section (if you have Nexus dashboards open): briefly show Analytics for the Dec 14-18 build window (the served models and token counts) and Savings showing the build-window savings versus the Opus baseline. Make sure no account email, billing details, or API keys are visible.

## 5. Close (≈ 15 seconds)

> OfferLens is open source under the MIT license at github.com/topmember-build/offerlens, and it's live at offerlens-online.vercel.app. The README covers setup, the verification pipeline, and the receipt methodology. Thanks for watching.

## After recording

- [ ] Watch the whole recording once with sound. Confirm: human voice, no synthetic speech, live demo visible, the exact "My favorite feature about Fireworks Nexus is…" line is audible, no keys or account/billing details on screen.
- [ ] Save the file and upload it through the HackerSquad Builder Portal submission flow.
- [ ] Save redacted screenshots of Nexus **Analytics** and **Savings** (Dec 14-18 UTC, build window) alongside the submission.
