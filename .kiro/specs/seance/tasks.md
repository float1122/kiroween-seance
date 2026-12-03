# Tasks — Philosophers' Séance

Checklist for implementing the spec. Requirement ids refer to
`.kiro/specs/seance/requirements.md` (REQ-1 … REQ-7).

## 1. Scaffold

- [x] 1.1 Create `index.html` with page skeleton: header, ouija ring, three candles, input row, three card slots, footer. (REQ-5)
- [x] 1.2 Add responsive layout that fits one viewport at 390px and 1440px. (REQ-5, AC-5.4)

## 2. Quote table

- [x] 2.1 Create `quotes.json` with the 5 fixed philosophers, 6–8 quotes each, schema per design.md (id, text, work, translator, source_url). (REQ-4, AC-4.4)
- [x] 2.2 Verify every quote verbatim against a public-domain English translation on Project Gutenberg; fill translator and source_url for all entries. (AC-4.4)
      — 34/34 verbatim against the cited editions (`scripts/verify_quotes.py`). Wrong ebook ids fixed, paraphrases replaced with the edition's wording, 3 unfound lines dropped, 2 Schopenhauer lines added from Saunders. See `data/README.md`.
- [x] 2.3 Validate the JSON parses and every `quote_id` is unique. (AC-4.1)
      — 34 unique ids after verification (6–8 per philosopher); `scripts/verify_quotes.py` also parses the file.

## 3. Serverless function

- [x] 3.1 Implement `POST /api/seance`: input validation (≤200 chars, non-empty). (AC-1.2)
      — `functions/api/seance.js` (Pages Function, `onRequestPost`); non-string/empty/oversized/`bad_body` all 400; `onRequest` returns 405 for other methods. Covered in `tests/seance.test.mjs`.
- [x] 3.2 Server-side random selection of 3 of 5 philosophers. (REQ-2, AC-2.1)
      — Fisher–Yates shuffle of the fixed roster in `pickThree()`, so order is authoritative server-side.
- [x] 3.3 Sequential LLM calls: philosopher 1 gets the worry; philosophers 2–3 also get prior answers and must open by reacting to the previous philosopher. (REQ-3, AC-3.1, AC-3.2)
      — One `askPhilosopher()` per pick in order; prompts for slots 2–3 embed all prior answers plus a rule to open reacting to the previous speaker; `replies_to` set to the previous philosopher's name.
- [x] 3.4 Prompt contract per design.md: strict JSON output, `quote_id` restricted to the philosopher's table entries. (REQ-4, AC-4.1)
      — Prompt lists only that philosopher's `id — "text"` entries, demands strict JSON `{"answer","quote_id"}`; Gemini called with `responseMimeType: "application/json"`.
- [x] 3.5 Validate returned `quote_id`; retry once, then fail soft with a fallback line. (AC-4.2)
      — `allowed` set per philosopher; one retry on invalid id/malformed JSON; else fallback answer "The spirits are silent for now; the candle burns on." + the philosopher's first quote. Self-harm worries bypass the LLM for gentle crisis answers.
- [x] 3.6 Assemble response with quote text/work/source_url resolved from `quotes.json` server-side. (AC-4.3)
      — `toAnswerCard()` resolves every quote field from the imported table; model output never reaches the browser as quote text.
- [x] 3.7 LLM key read from server env only; no key in client bundle or logs. (design/Security)
      — Key from `env.GEMINI_API_KEY` (falls back to `SEANCE_LLM_KEY`); missing key → 503 `{"reason":"unconfigured"}`; key only ever sent as the `x-goog-api-key` header, never logged or echoed (tested).
- [x] 3.8 Daily cap: day-keyed (KST) counter, +6 per séance (worst-case model calls; was +3, changed after security review so retries are counted), `DAILY_CAP` env var, 429 with `{"reason":"cap"}` when exceeded. (REQ-6, AC-6.1, AC-6.3)
      — `SEANCE_KV` key `cap:YYYY-MM-DD` (UTC+9), `+6` before the LLM calls, unreadable counter fails closed (429), `expirationTtl` 2 days; missing binding treated as no counter. `wrangler.toml` + `.dev.vars.example` added; 429/accumulation tested.

## 4. Frontend séance flow

- [x] 4.1 Submit handler: disable input and Summon while running. (AC-1.3)
- [x] 4.2 Render philosopher cards as answers arrive; light one candle per philosopher; label "replies to {name}" on cards 2–3. (AC-2.2, AC-3.3)
- [x] 4.3 Render quote block: text, work, source link. (AC-4.3)
- [x] 4.4 Séance end: extinguish candles, show "Ask again" that resets the flow. (AC-2.3)
- [x] 4.5 Handle 429: "The spirits rest. Come back tomorrow." plus demo-video link. (AC-6.2)
- [x] 4.6 Gentle fallback when a philosopher's answer fails. (design/Error handling)

## 5. Animation and a11y

- [x] 5.1 Planchette glides along the letter ring tracing each philosopher's name on summon. (AC-5.1)
- [x] 5.2 CSS-only candle flicker; no images, no sound. (AC-5.2)
- [x] 5.3 `prefers-reduced-motion` support: animations replaced with instant state changes. (AC-5.3)
- [x] 5.4 Contrast check: body and quote text ≥ 4.5:1 on the dark background. (design/Accessibility)
- [x] 5.5 Keyboard-reachable input/button/cards; `aria-live="polite"` on the answer region. (design/Accessibility)

## 6. Verification and ship

- [x] 6.1 Local end-to-end: submit a worry, confirm 3 sequenced answers with valid quotes. (REQ-1…REQ-4)
  - Note: run against the live deployment instead of local dev; 3 sequenced answers, each quote_id resolved from the table.
- [ ] 6.2 Cap test: set `DAILY_CAP` low, confirm 429 and the rest message. (AC-6.1, AC-6.2)
- [ ] 6.3 Confirm no login, no persisted worry, no share link, no analytics. (REQ-7, AC-7.1–7.4)
- [ ] 6.4 Screenshots at 390px and 1440px. (AC-5.4)
- [x] 6.5 Deploy to Cloudflare Pages + Functions; verify the live URL through 1/29. (design/Architecture)
  - Note: live at https://kiroween-seance.pages.dev with the KV cap binding and the key set as a Pages secret.
- [x] 6.6 Write README section: install, Kiro workflow (spec → steering → build), MIT, no company code.
  - Note: README.md covers usage, how Kiro was used, architecture, local run, deploy, sources and license.
- [x] 6.7 Record ≤2:30 demo with English captions, no music; publish; submit to Devpost.
  - Note: 1:17 screen recording of a live séance with English captions, no music: https://youtu.be/4xaR3sn6nXA (linked from the cap message). Devpost entry links this repo, the live URL and the video.
