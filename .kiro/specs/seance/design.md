# Design — Philosophers' Séance

## Architecture

- **Frontend:** one static page (`index.html` + inline or adjacent CSS/JS). Ouija ring, planchette, three candles, input row, three answer cards, footer.
- **Backend:** exactly one serverless function (`/api/seance`) that calls the LLM. The LLM key lives only in the server environment; it is never present in the static bundle.
- **Data:** `quotes.json`, a static table of public-domain quotes shipped with the app and loaded by the function at cold start.

```
Browser ──POST /api/seance {worry}──► serverless function ──► LLM API
                                          │ reads quotes.json
                                          └─► returns 3 sequenced answers
```

Target host: Cloudflare Pages + Pages Functions (free tier) or an equivalent single-function host. Must stay up through January 29.

## Page layout

- Header: candle glyph, "PHILOSOPHERS' SÉANCE" title, flickering candle accents (CSS only, no images, no sound).
- Ouija ring: circular A–Z letter ring with a planchette in the center. Three candles beside it, one per summoned philosopher.
- Input row: "Ask the dead:" label, one-line text input, "Summon" button.
- Cards: three stacked cards, each with philosopher name, 2–4 sentence answer, quote line (text + work + source link). Second and third cards show a "replies to {name}" tag.
- Footer: "made by FLOAT" and one link to more entries.
- Responsive: fully usable in one viewport at 390px (phone) and 1440px (desktop).

## Quote table schema (`quotes.json`)

```json
{
  "version": 1,
  "philosophers": [
    {
      "id": "seneca",
      "name": "Seneca",
      "quotes": [
        {
          "id": "seneca-01",
          "text": "We suffer more often in imagination than in reality.",
          "work": "Letters from a Stoic, Letter 13",
          "translator": "verified name of the public-domain translation",
          "source_url": "https://www.gutenberg.org/…"
        }
      ]
    }
  ]
}
```

Rules: 6–8 quotes per philosopher, 5 philosophers (30–40 total). Every entry must have a non-empty `translator` and `source_url` pointing to a Project Gutenberg (or equivalent) public-domain edition. The translator note above is a placeholder reminder: use only confirmed PD translations, and each quote must be verified verbatim against the cited edition.

## Server function contract

**Request** `POST /api/seance`, body `{"worry": "…"}` (≤200 chars). No cookies, no visitor id.

**Prompt strategy:** the function makes one LLM call per philosopher, sequentially, so each later philosopher can see earlier answers.

1. Select 3 of 5 philosophers at random (server-side, so order is authoritative).
2. For philosopher 1, prompt with: worry, philosopher persona, the id list and full text of that philosopher's quotes, and these output rules:
   - Answer in 2–4 sentences, eerie but kind.
   - End by choosing exactly one `quote_id` from the provided list.
   - Output strict JSON: `{"answer": "…", "quote_id": "seneca-04"}`.
3. For philosophers 2 and 3, add the previous answers to the prompt with an instruction to open with at least one sentence reacting to the previous philosopher.
4. On each response, validate `quote_id` against the table; reject and retry (max 1 retry) if the id is missing, then fail soft.
5. Return `{"answers": [{"philosopher": "seneca", "answer": "…", "quote_id": "seneca-04", "quote_text": "…", "work": "…", "source_url": "…"}, …]}`.

The quote text rendered in the page comes from `quotes.json` by id, never from the model's output. Personas are written fresh for this project; no company prompt text is reused.

## Cap handling

- `DAILY_CAP` environment variable (integer, default conservative).
- A server-side counter keyed by calendar day (KST) with a fixed reset time; on Cloudflare, a Workers KV or Durable Object entry `count:{YYYY-MM-DD}`; reserve 6 per séance (3 philosophers × up to 2 model calls) before calling the LLM; if the counter cannot be read, refuse.
- If `count + 3 > DAILY_CAP`, return 429 immediately with `{"reason": "cap"}`. The page then shows "The spirits rest. Come back tomorrow." plus the demo-video link.
- No per-visitor rate limiting, to keep zero personal data; the cap is global.

## Error handling

- Empty/oversized worry: client-side rejection, no request (AC-1.2).
- LLM timeout or malformed JSON after retry: render a gentle fallback line ("The spirits are silent…") for that philosopher and continue the séance so the page never dead-ends.
- 429: cap message per AC-6.2.

## Accessibility

- Text contrast ≥ 4.5:1 against the dark background (off-white/near-gold on near-black; verify with a contrast checker).
- Planchette and candle animations are decorative; all information is also conveyed in text (cards, labels).
- `@media (prefers-reduced-motion: reduce)` disables flicker, glide, and fade transitions (AC-5.3).
- Input, button, and cards are keyboard reachable; cards are announced via `aria-live="polite"` as they appear.

## Security

- LLM key only in server env (`GEMINI_API_KEY`), never in client code or logs.
- Worry text is passed to the LLM as data; the prompt template is fixed server-side.
- Only one route (`/api/seance`) is exposed; static assets are read-only.
