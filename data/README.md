# data/ — The quote table

## quotes.json

The single source of truth for every quote the séance can render. 5 philosophers × 7 quotes = 35 entries. The serverless function reads this file, offers the model only the `id` + `text` of each philosopher's entries, and the page renders the text from this table, never from model output. The model can only pick an id; it can never introduce a quote.

## Provenance rule (hard rule, per product steering)

1. **Public domain only.** Every entry comes from a public-domain English translation, cited by translator and `source_url` (Project Gutenberg or Wikisource page for that exact edition):
   - Seneca — *Letters to Lucilius*, tr. Richard Mott Gummere (Loeb 1917–1925).
   - Marcus Aurelius — *Meditations*, tr. George Long.
   - Epictetus — *Enchiridion*, tr. Thomas Wentworth Higginson.
   - Schopenhauer — *Essays*, tr. T. Bailey Saunders.
   - Buddha — *The Dhammapada*, tr. F. Max Müller.
2. **Never invented, never paraphrased.** If a line cannot be confirmed verbatim in the cited edition, it either carries `"verify": true` (do not render until cleared) or it is dropped. No modern-English retellings, no quote-site wordings, no lines "in the style of" the author.
3. **Verbatim check before ship.** An entry may ship only after its exact `text` (including punctuation) is found in the plain-text edition at its `source_url`.

## Current verification status (IMPORTANT)

Live fetching of the Gutenberg texts was blocked in the session that built this file, so most entries are marked `"verify": true`: believed verbatim, not yet re-checked character-by-character. Only entries without that flag were previously vetted. **Finish verification before the first deploy** with:

```sh
mkdir -p /tmp/seance-src && cd /tmp/seance-src
for id in 8517 25894 2680 4510 10715 2018; do
  curl -sL "https://www.gutenberg.org/cache/epub/$id/pg$id.txt" -o "pg$id.txt"
done
# e.g. check a Seneca line:
grep -n "suffer more often in imagination" pg8517.txt
# then for every entry in quotes.json, grep a distinctive phrase from its text
```

Also confirm each ebook id actually holds the claimed translation/contents (e.g. that 25894 is the Gummere volume containing Letters 98 and 101, and that 10715 contains the Saunders essays cited). If a quote is not found verbatim, replace or delete it — never "fix" it by rewording.

Notes on specific entries to double-check while verifying:

- Gutenberg ebook ids for Gummere volumes II/III and the exact Saunders collection contents need confirmation.
- Epictetus chapters 2, 8, 9, 43: Higginson's wording varies between printings; match the 4510 text exactly.
- Marcus Aurelius Book/chapter numbers follow Long's section numbering; re-check II.11, IV.3, VI.6, VII.16, X.16.
- Dhammapada verse numbers follow Müller's numbering in ebook 2018.

## Schema

Matches design.md: top-level `version`, `philosophers[]` with `id`/`name`/`translator` and `quotes[]`. Each quote: `id` (`{philosopher}-01`…), `philosopher`, `text`, `work`, `locator` (letter/book/chapter/verse), `translator`, `source_url`, and optional `"verify": true`. Ids are unique across the file; the server function must reject any `quote_id` not present here.
