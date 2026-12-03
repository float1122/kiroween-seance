# Tech steering

## Shape

- One static page (HTML + CSS + vanilla JS) and exactly one serverless function (`/api/seance`).
- Host: Cloudflare Pages + Pages Functions, free tier (no Pro). Must stay up through January 29.

## Dependencies

- Minimal: no frontend framework, no bundler, no npm runtime deps if avoidable. Vanilla HTML/CSS/JS.
- Backend deps limited to the host's built-in runtime (fetch, KV/DO for the counter).
- Zero analytics and third-party client-side scripts.

## LLM

- Model and key are chosen by the maintainer; the key lives only in the server environment (`SEANCE_LLM_KEY`), never in client code or logs.
- One call per philosopher, sequential, so later philosophers can see earlier answers.
- The function validates the returned `quote_id` against `quotes.json`; the page renders the quote from the table, not from model output.

## Cap and state

- Global daily counter keyed by calendar day (KST) in KV or a Durable Object; `DAILY_CAP` env var; 429 when exceeded.
- The only state outside the counter is the in-flight request body. Nothing is written per-visitor.

## Compatibility

- Works in current mobile and desktop browsers; one viewport at 390px and 1440px.
- No audio anywhere (the demo video also has no music, per contest rules).
