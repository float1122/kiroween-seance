/* /s/<id> — server-rendered page for a shared séance (only séances promoted by /api/share).
 * Card markup mirrors renderCard() in public/app.js: same classes, same style.css.
 */
import { BY_ID, NAMES_KO, SHARE_ID_RE, hasKV, readRecord } from "../_lib/seance-core.js";

const SITE = "https://kiroween-seance.pages.dev";
const SITE_TITLE = "Philosophers’ Séance";
// Same favicon as public/index.html.
const FAVICON =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Crect x='6' y='7' width='4' height='8' rx='1' fill='%23e8dfd0'/%3E%3Cpath d='M8 1c1.2 1.5 2 2.6 2 3.8A2 2 0 0 1 6 4.8C6 3.6 6.8 2.5 8 1z' fill='%23c9a227'/%3E%3C/svg%3E";

const STRINGS = {
  en: {
    back: "Ask your own",
    repliesTo: (name) => "replies to " + name,
    source: "(source)",
    cards: "Answers from the dead",
  },
  ko: {
    back: "나도 물어보기",
    repliesTo: (name) => name + "에게 보내는 답",
    source: "(출처)",
    cards: "망자들의 대답",
    title: "철학자들의 강령회",
    translationCredit: "영역본을 바탕으로 FLOAT가 옮김",
  },
};

export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[c]);
}

/* Trim by code points so an emoji or other astral character is never split in half. */
const trim = (text, max) => {
  const chars = Array.from(text);
  return chars.length > max ? chars.slice(0, max).join("") + "…" : text;
};
const str = (v) => (typeof v === "string" ? v : "");
const safeUrl = (u) => (/^https?:\/\//i.test(str(u)) ? u : "#");

function displayName(id, lang) {
  const p = BY_ID.get(id);
  if (!p) return str(id);
  return lang === "ko" ? NAMES_KO[id] || p.name : p.name;
}

export function renderCardHtml(a, lang) {
  const s = STRINGS[lang];
  const reply = str(a.replies_to)
    ? `<span class="card-reply-tag">${escapeHtml(s.repliesTo(a.replies_to))}</span>`
    : "";
  let quote = "";
  if (str(a.quote_text)) {
    const ko = lang === "ko" && str(a.quote_text_ko);
    const translation = ko ? `<p class="quote-translation">${escapeHtml(a.quote_text_ko)}</p>` : "";
    const original = lang === "ko"
      ? `<p lang="en" class="quote-original">“${escapeHtml(a.quote_text)}”</p>`
      : `<p>“${escapeHtml(a.quote_text)}”</p>`;
    const work = lang === "ko" ? str(a.work_ko) || str(a.work) : str(a.work);
    const label = [work, str(a.translator)].filter(Boolean).join(" · ");
    const credit = ko ? `<span class="translation-credit">${escapeHtml(s.translationCredit)}</span>` : "";
    quote = `${translation}${original}<cite><a href="${escapeHtml(safeUrl(a.source_url))}" target="_blank" rel="noopener">${escapeHtml(label)}</a> ${escapeHtml(s.source)}${credit}</cite>`;
  }
  return `<article class="card arrived" tabindex="0"><div class="card-head"><h2 class="card-name">${escapeHtml(displayName(a.philosopher, lang))}</h2>${reply}</div><p class="card-answer">${escapeHtml(a.answer)}</p><blockquote class="card-quote">${quote}</blockquote></article>`;
}

export function renderSharePage(id, record) {
  const lang = record.lang === "ko" ? "ko" : "en";
  const s = STRINGS[lang];
  const worry = str(record.worry);
  const answers = record.answers.filter((a) => a && typeof a === "object");
  const title = `${trim(worry, 60)} — Philosophers' Séance`;
  const description = trim(str(answers[0]?.answer), 150);
  const url = `${SITE}/s/${id}`;
  const titleKo = lang === "ko" ? `<p class="title-ko">${escapeHtml(s.title)}</p>` : "";
  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
  <meta name="robots" content="noindex" />
  <meta name="description" content="${escapeHtml(description)}" />
  <link rel="icon" href="${FAVICON}" />
  <meta property="og:type" content="article" />
  <meta property="og:url" content="${escapeHtml(url)}" />
  <meta property="og:title" content="${escapeHtml(title)}" />
  <meta property="og:description" content="${escapeHtml(description)}" />
  <meta property="og:image" content="${SITE}/og.png" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta name="twitter:card" content="summary_large_image" />
  <link rel="stylesheet" href="/style.css" />
</head>
<body>
  <div class="seance share-page">
    <header class="masthead">
      <div class="masthead-flame" aria-hidden="true"></div>
      <h1 class="title"${lang === "ko" ? ' lang="en"' : ""}>${SITE_TITLE}</h1>
      ${titleKo}
    </header>
    <blockquote class="share-worry"><p>“${escapeHtml(worry)}”</p></blockquote>
    <section class="cards" aria-label="${escapeHtml(s.cards)}">
      ${answers.map((a) => renderCardHtml(a, lang)).join("\n      ")}
    </section>
    <p class="share-back"><a class="ask-button" href="/">${escapeHtml(s.back)}</a></p>
  </div>
</body>
</html>`;
}

function notFound() {
  return new Response(
    `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Not found — Philosophers' Séance</title>
  <link rel="icon" href="${FAVICON}" />
  <link rel="stylesheet" href="/style.css" />
</head>
<body>
  <div class="seance share-page">
    <header class="masthead"><h1 class="title">${SITE_TITLE}</h1></header>
    <p class="status">This séance has faded.</p>
    <p class="share-back"><a class="ask-button" href="/">Ask your own</a></p>
  </div>
</body>
</html>`,
    { status: 404, headers: { "content-type": "text/html; charset=utf-8" } }
  );
}

export async function onRequestGet({ params, env }) {
  const id = typeof params?.id === "string" ? params.id : "";
  if (!SHARE_ID_RE.test(id) || !hasKV(env)) return notFound();
  let record = null;
  try {
    record = await readRecord(env.SEANCE_KV, "share:" + id);
  } catch {
    record = null;
  }
  if (!record) return notFound();
  return new Response(renderSharePage(id, record), {
    status: 200,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "public, max-age=300",
    },
  });
}
