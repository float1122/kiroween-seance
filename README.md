# Philosophers' Séance

Ask the dead. A candlelit one-page séance: you type one worry, and three of five long-gone philosophers (Seneca, Marcus Aurelius, Epictetus, Schopenhauer, Buddha) answer in turn. Each answer is 2-4 sentences, and each philosopher closes with a real line from their own public-domain work.

Built with Kiro for Kiroween 2026, **Costume Contest** category (as stated in `.kiro/steering/product.md`).

**Live:** https://kiroween-seance.pages.dev

![Philosophers' Séance](public/og.png)

## How to use it

1. Type one worry (up to 200 characters) and press **Summon**.
2. Three philosophers are picked at random from the five. A candle lights for each one, and the planchette traces their name on the letter ring.
3. The second and third philosophers open by reacting to the one before them (the card is tagged "replies to {name}").
4. Each card ends with a quote shown with its work and a link to the source edition. Press **Ask again** to start over.

No login, no analytics. A séance is kept for one hour so it can be shared, and it only becomes a permanent page if you press **Share**.

## How Kiro was used

The project was built spec-first. Everything below is in the repo.

**Specs (`.kiro/specs/seance/`)**
- `requirements.md`: seven requirements (REQ-1 ... REQ-7) in user-story form, each with EARS-style acceptance criteria that carry ids, for example AC-4.2 ("when the model returns a quote id that is not in the table ... never render an unverified quote") and AC-6.1 (daily cap returns 429).
- `design.md`: page layout, the `quotes.json` schema, the exact `/api/seance` request/response contract, the prompt strategy (one sequential call per philosopher), cap handling, error handling, accessibility, security.
- `tasks.md`: an implementation checklist where every task cites the requirement or AC ids it satisfies. Tasks were ticked off as work landed; notes under each task record what was actually done.

**Steering (`.kiro/steering/`)**
- `product.md`: fixed roster of five, tone (eerie but kind), and the hard rules. The key one: never invent quotes, the model only picks an id, no quote means no séance. Also zero personal data and the warm "The spirits rest" cap message.
- `tech.md`: one static page plus exactly one serverless function, no framework, no bundler, no analytics, key only in the server environment, sequential per-philosopher calls, KST daily counter.
- `style.md`: candlelit palette with a 4.5:1 contrast floor, at most two font families, CSS-only motion, and `prefers-reduced-motion` turning every animation into an instant state change.

**Spec to code.** The static page (`public/`), the quote table (`data/quotes.json`) and the Pages Function (`functions/api/seance.js`) were produced from those specs and steering files using kiro-cli, one task group at a time (task groups 1-5 in `tasks.md`; the git history follows the same order: specs, then page, then quote table, then function).

**Where the provenance rule caught a mistake.** The first quote table (commit `data: quote table (unverified lines flagged)`) was written without web access. It cited six wrong Project Gutenberg ids and contained paraphrases rather than the editions' wording. The steering rule "never invent, never paraphrase; verify verbatim before ship" is what made that visible: every entry was then checked word for word against the real editions with `scripts/verify_quotes.py` and fixed (commit `fix(data): verify all quotes word for word`). Wrong ids were corrected, paraphrases replaced with the edition's sentence, three Schopenhauer lines that appear in no checked edition were dropped, and one line attributed to Epictetus turned out to be Marcus Aurelius V.16 and was moved. Result: 34/34 verbatim. Details are in `data/README.md`.

## Architecture

```
Browser --POST /api/seance {worry}--> Pages Function --> Gemini API
                                         | imports data/quotes.json
                                         | KV counter (daily cap)
                                         '--> {answers: [3]}
```

- **Static page:** vanilla HTML/CSS/JS in `public/`. No dependencies.
- **One Pages Function:** `functions/api/seance.js` (`POST /api/seance`; anything else gets 405).
- **Model:** Gemini, default `gemini-3.5-flash-lite`, overridable with the `GEMINI_MODEL` env var. One call per philosopher, in order, so later ones see earlier answers. Output is requested as strict JSON `{"answer", "quote_id"}`.
- **Quotes resolved server-side:** the prompt lists only that philosopher's quote ids and texts. The model can only pick an id. The function checks it against the table (one retry, then a fallback line plus the philosopher's first quote), and quote text, work, translator and source URL are filled in from `data/quotes.json`, never from model output.
- **Daily cap:** a KV counter `cap:YYYY-MM-DD` (KST day), incremented by 6 per séance before the model is called (3 philosophers × at most 2 model calls; an unreadable counter refuses the request). Over `DAILY_CAP` (default 120, about 20 séances) the function returns 429 `{"reason":"cap"}` and the page shows "The spirits rest. Come back tomorrow."
- **Crisis worries:** worries that match a self-harm pattern are answered with a gentle pointer to local emergency help and a crisis line. The model is not called and no cap slots are used.
- **Demo fallback:** if the API is unreachable, the page falls back to a clearly marked local demo using quotes copied from the table.

## Run locally

```sh
# unit tests for the function (Node built-in test runner)
node --test tests/seance.test.mjs

# run the page and function locally
cp .dev.vars.example .dev.vars     # then put your own key in GEMINI_API_KEY
npx wrangler pages dev public
```

`.dev.vars` is gitignored. Never commit a real key.

## Deploy (Cloudflare Pages)

```sh
npx wrangler kv namespace create SEANCE_KV     # put the id in wrangler.toml
npx wrangler pages secret put GEMINI_API_KEY   # paste the key when prompted
npx wrangler pages deploy public --project-name kiroween-seance
```

`DAILY_CAP` is set under `[vars]` in `wrangler.toml`. Without a configured key the function returns 503; without a KV binding it runs without a cap (useful for local dev).

## Sources and license

Code: MIT (see `LICENSE`). Quotes are public domain, from these editions (full provenance rules in `data/README.md`):

- Seneca: *Letters to Lucilius*, tr. Richard Mott Gummere (Wikisource, `Moral_letters_to_Lucilius/Letter_N`)
- Marcus Aurelius: *Meditations*, tr. George Long (Project Gutenberg 15877)
- Epictetus: *Enchiridion*, tr. Thomas Wentworth Higginson (Project Gutenberg 45109)
- Schopenhauer: *Studies in Pessimism* (Gutenberg 10732) and *Counsels and Maxims* (Gutenberg 10715), tr. T. Bailey Saunders
- Buddha: *The Dhammapada*, tr. F. Max Müller (Project Gutenberg 2017)
