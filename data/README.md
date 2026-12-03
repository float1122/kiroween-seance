# data/ — The quote table

## quotes.json

The single source of truth for every quote the séance can render. 5 philosophers, 6–8 quotes each (34 entries). The serverless function reads this file, offers the model only the `id` + `text` of each philosopher's entries, and the page renders the text from this table, never from model output. The model can only pick an id; it can never introduce a quote.

## Provenance rule (hard rule, per product steering)

1. **Public domain only.** Every entry comes from a public-domain English translation, cited by translator and `source_url` (Project Gutenberg or Wikisource page for that exact edition):
   - Seneca — *Letters to Lucilius*, tr. Richard Mott Gummere (Loeb 1917–1925).
   - Marcus Aurelius — *Meditations*, tr. George Long.
   - Epictetus — *Enchiridion*, tr. Thomas Wentworth Higginson.
   - Schopenhauer — *Essays*, tr. T. Bailey Saunders.
   - Buddha — *The Dhammapada*, tr. F. Max Müller.
2. **Never invented, never paraphrased.** If a line cannot be confirmed verbatim in the cited edition, it is dropped or replaced with the edition's own wording. No modern-English retellings, no quote-site wordings, no lines "in the style of" the author.
3. **Verbatim check before ship.** An entry may ship only after its exact `text` (including punctuation) is found in the plain-text edition at its `source_url`.

## Verification status

All 34 entries were checked word for word against the edition each `source_url` points to (12/04). The first draft (written without web access) cited six wrong Gutenberg ids and had paraphrased wordings; those lines were replaced with the edition's exact sentence, three Schopenhauer lines that appear in no checked edition were dropped, and one line attributed to Epictetus turned out to be Marcus Aurelius V.16 and moved there.

Editions used:

- Seneca: Gummere, Wikisource `Moral_letters_to_Lucilius/Letter_N`
- Marcus Aurelius: Long, Gutenberg 15877
- Epictetus: Higginson, Gutenberg 45109
- Schopenhauer: Saunders, Gutenberg 10732 (*Studies in Pessimism*) and 10715 (*Counsels and Maxims*)
- Buddha: Max Müller, Gutenberg 2017

Re-run after any edit:

```sh
mkdir -p /tmp/seance-src   # put pg<ID>.txt and seneca-ws-<N>.txt (letter plain text) here
python3 scripts/verify_quotes.py /tmp/seance-src   # exits 1 on any miss
```

The check ignores case, punctuation and footnote markers like `[A]`; every word must match in order. If a quote is not found, replace or delete it — never "fix" it by rewording.

## Schema

Matches design.md: top-level `version`, `philosophers[]` with `id`/`name`/`translator` and `quotes[]`. Each quote: `id` (`{philosopher}-01`…), `philosopher`, `text`, `work`, `locator` (letter/book/chapter/verse), `translator`, `source_url`. Ids are unique across the file; the server function must reject any `quote_id` not present here.
