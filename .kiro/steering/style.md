# Style steering

## Palette (candlelit dark)

- Background: near-black warm brown/charcoal (e.g. `#0d0b09`).
- Primary text: warm off-white (e.g. `#e8dfd0`); keep contrast ≥ 4.5:1 on the background.
- Accents: candle-gold (`#c9a227`) for flames, hairlines, and highlights; deep amber glow for the planchette.
- Muted text (labels, footer): desaturated parchment, still meeting 4.5:1 for body-size text.

## Typography

- Serif display font for the title and philosopher names (e.g. a public-domain or system serif: Georgia, "Iowan Old Style", or a self-hosted open-licensed font).
- Comfortable serif or system serif for answer text; generous line height on the cards.
- No more than two font families.

## Motion rules

- Planchette glides smoothly along the ouija letter ring, tracing each philosopher's name; ease-in-out, slow, séance-paced.
- Candles flicker with CSS keyframes (opacity/scale/slight offset); no images, no video, no sound.
- Candles light one per philosopher and all extinguish at the end of the séance.
- Under `prefers-reduced-motion: reduce`, every animation becomes an instant state change.
- All animation is decorative; no information is conveyed by motion alone.

## Layout

- Single centered séance table: ouija ring and candles on top, input row, three stacked answer cards.
- One viewport, no scrolling for core flow, at 390px and 1440px wide.
- Cards appear with a gentle fade; second and third cards carry a small "replies to {name}" tag.

## Voice in the UI

- Sparse, atmospheric microcopy ("Ask the dead", "Summon", "Ask again", "The spirits rest.").
- Eerie but kind, per product steering. No horror imagery, no emoji in the séance area beyond candle glyphs.
