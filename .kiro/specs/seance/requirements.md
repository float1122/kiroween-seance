# Requirements — Philosophers' Séance

## Overview

A single-page web app for the Kiroween 2026 Costume Contest. The user types one worry, and three long-gone philosophers answer in turn, each grounding their answer in one line from a bundled public-domain quote table. Everything is in English. No accounts, no storage, no sharing.

## Stakeholders

- **Visitor:** wants an eerie but kind answer to one worry.
- **Judges (Kiroween):** evaluate a working demo, code, and a short video.
- **Maintainer (FLOAT):** wants a cheap, safe, single-page deployment.

## Assumptions

- Fixed philosopher roster: Seneca, Marcus Aurelius, Epictetus, Schopenhauer, Buddha.
- Every quote comes only from a static JSON table of public-domain English translations.
- A daily call cap is enforced server-side; the limit value is set by the maintainer.
- All visible text, docs, and video content are English.

## User Stories and Acceptance Criteria

### REQ-1: Ask one worry

**US-1.1** As a visitor, I want to type my worry in one line and summon the séance, so that the dead may answer it.

- **AC-1.1** WHEN the visitor submits a non-empty worry of 200 characters or fewer, THE SYSTEM SHALL begin the séance.
- **AC-1.2** WHEN the input is empty or longer than 200 characters, THE SYSTEM SHALL show an inline error and not call the server.
- **AC-1.3** WHEN the séance is running, THE SYSTEM SHALL disable the input and Summon button until all three answers are rendered.

### REQ-2: Three of five philosophers answer in turn

**US-2.1** As a visitor, I want three philosophers to be chosen at random from the fixed roster of five, so that each séance feels different.

- **AC-2.1** WHEN a séance starts, THE SYSTEM SHALL select 3 distinct philosophers uniformly at random from the fixed roster of 5 and summon them in order.
- **AC-2.2** WHEN a philosopher is summoned, THE SYSTEM SHALL light one more of the three candles and reveal that philosopher's card.
- **AC-2.3** WHEN all three cards are revealed, THE SYSTEM SHALL extinguish the candles, end the séance, and offer "Ask again".

### REQ-3: Later philosophers react to earlier answers

**US-3.1** As a visitor, I want the second and third philosophers to acknowledge what was said before them, so that it feels like a real conversation.

- **AC-3.1** WHEN the first philosopher answers, THE SYSTEM SHALL address only the visitor's worry.
- **AC-3.2** WHEN the second or third philosopher answers, THE SYSTEM SHALL receive the worry plus the prior answers (or a summary) and begin with at least one sentence that reacts to the previous philosopher.
- **AC-3.3** WHEN an answer is rendered, THE SYSTEM SHALL label the philosopher it reacts to (e.g. "replies to Seneca") on second and third cards.

### REQ-4: Each answer cites one bundled quote

**US-4.1** As a visitor, I want each answer to end with one real line from the philosopher's actual work, so that nothing is invented.

- **AC-4.1** WHEN an answer is generated, THE SYSTEM SHALL require the model to choose exactly one quote id from the bundled public-domain quote table for that philosopher.
- **AC-4.2** WHEN the model returns a quote id that is not in the table for that philosopher, THE SYSTEM SHALL fail the answer and retry or fall back, never render an unverified quote.
- **AC-4.3** WHEN a quote is rendered, THE SYSTEM SHALL display the quote text, the work's title, and the source URL as a link.
- **AC-4.4** WHEN the quote table is built, THE SYSTEM SHALL only contain quotes verified against public-domain English translations, with translator and source URL filled in for every entry.

### REQ-5: Planchette and candle animation

**US-5.1** As a visitor, I want the planchette to glide toward letters and candles to flicker and extinguish, so that the séance feels alive.

- **AC-5.1** WHEN a philosopher is being summoned, THE SYSTEM SHALL animate the planchette tracing the letters of that philosopher's name on the ouija ring.
- **AC-5.2** WHEN a candle is lit or extinguished, THE SYSTEM SHALL animate the flame flickering in CSS, with no image or video assets and no sound.
- **AC-5.3** WHEN the user's device prefers reduced motion (prefers-reduced-motion), THE SYSTEM SHALL replace all animations with instant state changes.
- **AC-5.4** WHEN the page loads, THE SYSTEM SHALL render the full séance layout inside one viewport on 390px and 1440px wide screens without scrolling to reach the input.

### REQ-6: Daily call cap

**US-6.1** As the maintainer, I want a daily cap on LLM calls, so that the free deployment cannot drain the budget.

- **AC-6.1** WHEN the daily call count reaches the configured cap, THE SYSTEM SHALL return an HTTP 429 to the page and stop calling the LLM until the next day (KST).
- **AC-6.2** WHEN the page receives the 429, THE SYSTEM SHALL display "The spirits rest. Come back tomorrow." together with a link to the recorded demo video.
- **AC-6.3** WHEN a séance needs 3 answers, THE SYSTEM SHALL count it as 3 calls toward the cap.
- **AC-6.4** WHEN the cap is configured, THE SYSTEM SHALL store the limit and the counter server-side only, with no visitor identifier stored.

### REQ-7: No login, no storage, no sharing

**US-7.1** As a visitor, I want zero personal data collected, so that I can ask a private worry freely.

- **AC-7.1** WHEN the séance runs, THE SYSTEM SHALL require no login or account of any kind.
- **AC-7.2** WHEN a worry is submitted, THE SYSTEM SHALL not persist it anywhere; it lives only in memory for the duration of the séance request.
- **AC-7.3** WHEN the séance ends, THE SYSTEM SHALL provide no share link, share button, or per-séance URL.
- **AC-7.4** WHEN the network is inspected, THE SYSTEM SHALL send only the worry text to the single server function; no analytics or tracking requests are made.

## Out of scope

Accounts, saved history, multi-language UI, voice/audio, payments, and any sharing feature.

## Constraints

- Quote table is static JSON; the model can only pick from it, never generate quotes.
- All user-visible strings are English.
- MIT license; no company code, prompts, or personas from any employer.
