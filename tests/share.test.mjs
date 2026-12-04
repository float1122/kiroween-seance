/* Tests for share links (/api/share, /s/<id>) and "ask another philosopher" (/api/more).
 * Mocks fetch (Gemini) and the KV binding; no network, no real key. */
import test from "node:test";
import assert from "node:assert/strict";

import { onRequestPost as seancePost } from "../functions/api/seance.js";
import { onRequestPost as sharePost, onRequest as shareOther } from "../functions/api/share.js";
import { onRequestPost as morePost, onRequest as moreOther } from "../functions/api/more.js";
import { onRequestGet as sharePage } from "../functions/s/[id].js";
import { newShareId, sha256Hex } from "../functions/_lib/seance-core.js";
import QUOTES from "../data/quotes.json" with { type: "json" };

const NAME_BY_ID = Object.fromEntries(QUOTES.philosophers.map((p) => [p.id, p.name]));
const ROSTER = QUOTES.philosophers.map((p) => p.id);
const QUOTE_BY_ID = new Map();
for (const p of QUOTES.philosophers) for (const q of p.quotes) QUOTE_BY_ID.set(q.id, q);
const KOREAN_NAMES = {
  seneca: "세네카", marcus: "마르쿠스 아우렐리우스", epictetus: "에픽테토스",
  schopenhauer: "쇼펜하우어", buddha: "붓다",
};

/* ---------- mocks (same shape as tests/seance.test.mjs) ---------- */

function mockKV(seed = {}) {
  const store = new Map(Object.entries(seed));
  const puts = [];
  return {
    store,
    puts,
    async get(key) {
      return store.has(key) ? store.get(key) : null;
    },
    async put(key, value, opts) {
      store.set(key, value);
      puts.push({ key, value, opts });
    },
  };
}

const kstDate = () => new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);

function installFetch(handler) {
  const calls = [];
  const original = globalThis.fetch;
  globalThis.fetch = (url, init) => {
    calls.push({ url: String(url), init });
    return Promise.resolve(handler(calls.length, String(url), init));
  };
  return { calls, restore() { globalThis.fetch = original; } };
}

function geminiPick(payload) {
  return new Response(
    JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }] }),
    { status: 200, headers: { "content-type": "application/json" } }
  );
}

const promptOf = (init) => JSON.parse(init.body).contents[0].parts[0].text;
const firstQuoteIdIn = (prompt) => (prompt.match(/([a-z]+-\d+) —/) || [])[1] || null;
const cooperativeFetch = (answer) => (n, url, init) =>
  geminiPick({ answer: typeof answer === "function" ? answer(n) : answer, quote_id: firstQuoteIdIn(promptOf(init)) });

function makeEnv(overrides = {}) {
  return { GEMINI_API_KEY: "test-key", GEMINI_MODEL: "test-model", DAILY_CAP: "60", SEANCE_KV: mockKV(), ...overrides };
}

const post = (path, body) => new Request("https://seance.example" + path, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

async function runSeance(env, worry = "Will I waste this day?", lang) {
  const res = await seancePost({ request: post("/api/seance", lang ? { worry, lang } : { worry }), env });
  assert.equal(res.status, 200);
  return res.json();
}

const card = (id, extra = {}) => {
  const q = QUOTES.philosophers.find((p) => p.id === id).quotes[0];
  return {
    philosopher: id, answer: `Answer from ${id}.`, quote_id: q.id, quote_text: q.text, work: q.work,
    translator: q.translator, source_url: q.source_url, replies_to: null, ...extra,
  };
};

/* ---------- /api/seance keeps real séances for sharing ---------- */

test("a model séance returns share_id and writes share-pending:<id> with TTL 3600", async (t) => {
  const fetchMock = installFetch(cooperativeFetch("A quiet reply."));
  t.after(() => fetchMock.restore());
  const kv = mockKV();
  const body = await runSeance(makeEnv({ SEANCE_KV: kv }));
  assert.match(body.share_id, /^[A-Za-z0-9_-]{10}$/);
  const put = kv.puts.find((p) => p.key === "share-pending:" + body.share_id);
  assert.ok(put, "pending record written");
  assert.equal(put.opts.expirationTtl, 3600);
  const rec = JSON.parse(put.value);
  assert.equal(rec.worry, "Will I waste this day?");
  assert.equal(rec.lang, "en");
  assert.deepEqual(rec.answers, body.answers);
  assert.equal(typeof rec.created, "number");
});

test("a model séance returns owner_token; pending stores only its SHA-256 as ownerHash", async (t) => {
  const fetchMock = installFetch(cooperativeFetch("A quiet reply."));
  t.after(() => fetchMock.restore());
  const kv = mockKV();
  const body = await runSeance(makeEnv({ SEANCE_KV: kv }));
  assert.match(body.owner_token, /^[A-Za-z0-9_-]{22}$/);
  const raw = kv.store.get("share-pending:" + body.share_id);
  const rec = JSON.parse(raw);
  assert.equal(rec.ownerHash, await sha256Hex(body.owner_token));
  assert.match(rec.ownerHash, /^[0-9a-f]{64}$/);
  assert.ok(!raw.includes(body.owner_token), "raw token never stored");
  for (const p of kv.puts) assert.ok(!p.value.includes(body.owner_token), p.key + " has no raw token");
});

test("share ids match ^[A-Za-z0-9_-]{10}$ and end in a letter or digit", (t) => {
  for (let i = 0; i < 2000; i++) {
    const id = newShareId();
    assert.match(id, /^[A-Za-z0-9_-]{10}$/);
    assert.match(id.at(-1), /^[A-Za-z0-9]$/);
  }
  // Worst case: every random byte maps to "-" (63); the last char must still be alphanumeric.
  t.mock.method(crypto, "getRandomValues", (arr) => arr.fill(63));
  const id = newShareId();
  assert.equal(id.slice(0, 9), "-".repeat(9));
  assert.match(id.at(-1), /^[A-Za-z0-9]$/);
});

test("crisis séances return no share_id and write nothing", async (t) => {
  const fetchMock = installFetch(() => { throw new Error("no model call"); });
  t.after(() => fetchMock.restore());
  for (const [worry, lang] of [["I want to kill myself tonight"], ["죽고 싶어요", "ko"]]) {
    const kv = mockKV();
    const body = await runSeance(makeEnv({ SEANCE_KV: kv }), worry, lang);
    assert.deepEqual(Object.keys(body), ["answers"]);
    assert.equal(kv.puts.length, 0);
  }
});

test("a failed KV write leaves share_id out and the séance still succeeds", async (t) => {
  const fetchMock = installFetch(cooperativeFetch("A quiet reply."));
  t.after(() => fetchMock.restore());
  const kv = mockKV();
  kv.put = async (key, value, opts) => {
    if (key.startsWith("share-pending:")) throw new Error("kv down");
    kv.store.set(key, value);
  };
  const body = await runSeance(makeEnv({ SEANCE_KV: kv }));
  assert.deepEqual(Object.keys(body), ["answers"]);
  assert.equal(body.answers.length, 3);
});

/* ---------- /api/share ---------- */

test("/api/share promotes pending to share:<id> and is idempotent", async (t) => {
  const fetchMock = installFetch(cooperativeFetch("A quiet reply."));
  t.after(() => fetchMock.restore());
  const kv = mockKV();
  const env = makeEnv({ SEANCE_KV: kv });
  const { share_id: id } = await runSeance(env);

  const first = await sharePost({ request: post("/api/share", { id }), env });
  assert.equal(first.status, 200);
  assert.deepEqual(await first.json(), { url: "/s/" + id });
  const put = kv.puts.find((p) => p.key === "share:" + id);
  assert.ok(put, "permanent record written");
  assert.equal(put.opts, undefined, "no expiry");
  const pending = JSON.parse(kv.store.get("share-pending:" + id));
  const shared = JSON.parse(put.value);
  assert.ok(!("ownerHash" in shared), "share:<id> never carries ownerHash");
  assert.ok(!put.value.includes(pending.ownerHash), "hash absent from the public record");
  const { ownerHash, ...publicPart } = pending;
  assert.deepEqual(shared, publicPart);
  assert.equal(typeof ownerHash, "string", "pending keeps ownerHash for /api/more");

  const putsBefore = kv.puts.length;
  const again = await sharePost({ request: post("/api/share", { id }), env });
  assert.equal(again.status, 200);
  assert.deepEqual(await again.json(), { url: "/s/" + id });
  assert.equal(kv.puts.length, putsBefore, "second press writes nothing");
});

test("/api/share: 404 unknown id, 400 bad id, 405 GET", async () => {
  const env = makeEnv();
  const unknown = await sharePost({ request: post("/api/share", { id: "AAAAAAAAAA" }), env });
  assert.equal(unknown.status, 404);
  assert.equal((await unknown.json()).reason, "not_found");
  for (const id of ["short", "AAAAAAAAAAA", "AAAA/AAAAA", 42, null]) {
    const bad = await sharePost({ request: post("/api/share", { id }), env });
    assert.equal(bad.status, 400, String(id));
  }
  const get = await shareOther({ request: new Request("https://x/api/share") });
  assert.equal(get.status, 405);
});

/* ---------- /s/<id> ---------- */

async function getPage(id, kv) {
  return sharePage({ params: { id }, env: makeEnv({ SEANCE_KV: kv }), request: new Request("https://x/s/" + id) });
}

test("/s/<id>: 200 with escaped worry in og:title, og.png, and the answers in the body", async () => {
  const worry = 'Will I <b>"fail"</b> & be forgotten?';
  const answers = [card("seneca"), card("marcus", { replies_to: "Seneca" }), card("buddha", { replies_to: "Marcus Aurelius" })];
  const kv = mockKV({ "share:AbCdEfGhIj": JSON.stringify({ worry, lang: "en", answers, created: 1 }) });
  const res = await getPage("AbCdEfGhIj", kv);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "public, max-age=300");
  const html = await res.text();
  const escaped = "Will I &lt;b&gt;&quot;fail&quot;&lt;/b&gt; &amp; be forgotten?";
  assert.ok(html.includes(`<meta property="og:title" content="${escaped} — Philosophers&#39; Séance" />`));
  assert.ok(html.includes('<meta property="og:image" content="https://kiroween-seance.pages.dev/og.png" />'));
  assert.ok(html.includes('<meta property="og:image:width" content="1200" />'));
  assert.ok(html.includes('<meta name="twitter:card" content="summary_large_image" />'));
  assert.ok(html.includes('<meta property="og:url" content="https://kiroween-seance.pages.dev/s/AbCdEfGhIj" />'));
  assert.ok(html.includes('<html lang="en">'));
  assert.ok(!html.includes("<b>"));
  for (const a of answers) assert.ok(html.includes(a.answer));
  assert.equal(html.match(/<article class="card/g).length, 3);
  assert.ok(html.includes("replies to Seneca"));
  assert.ok(html.includes('href="/">Ask your own</a>'));
});

test("/s/<id>: long worry trimmed to 60 chars, description to 150", async () => {
  const worry = "w".repeat(80);
  const answers = [card("seneca", { answer: "a".repeat(200) })];
  const kv = mockKV({ "share:AbCdEfGhIj": JSON.stringify({ worry, lang: "en", answers }) });
  const html = await (await getPage("AbCdEfGhIj", kv)).text();
  assert.ok(html.includes(`<title>${"w".repeat(60)}… — Philosophers&#39; Séance</title>`));
  assert.ok(html.includes(`<meta property="og:description" content="${"a".repeat(150)}…" />`));
});

test("/s/<id>: share page is noindex", async () => {
  const kv = mockKV({ "share:AbCdEfGhIj": JSON.stringify({ worry: "W?", lang: "en", answers: [card("seneca")] }) });
  const html = await (await getPage("AbCdEfGhIj", kv)).text();
  const head = html.slice(0, html.indexOf("</head>"));
  assert.ok(head.includes('<meta name="robots" content="noindex" />'));
});

test("/s/<id>: trimming never splits an emoji (surrogate pair)", async () => {
  const worry = "w".repeat(59) + "\u{1F56F}" + "x".repeat(10); // candle emoji at code point 60
  const answers = [card("seneca", { answer: "a".repeat(149) + "\u{1F47B}" + "b".repeat(10) })];
  const kv = mockKV({ "share:AbCdEfGhIj": JSON.stringify({ worry, lang: "en", answers }) });
  const html = await (await getPage("AbCdEfGhIj", kv)).text();
  assert.ok(html.includes(`<title>${"w".repeat(59)}\u{1F56F}… — Philosophers&#39; Séance</title>`));
  assert.ok(html.includes(`<meta property="og:description" content="${"a".repeat(149)}\u{1F47B}…" />`));
  assert.ok(!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(html), "no lone surrogates");
});

test("/s/<id>: a stored <script> in the worry comes out escaped", async () => {
  const worry = "<script>alert(1)</script>";
  const answers = [card("seneca", { answer: "<img src=x onerror=alert(1)>" })];
  const kv = mockKV({ "share:AbCdEfGhIj": JSON.stringify({ worry, lang: "en", answers }) });
  const html = await (await getPage("AbCdEfGhIj", kv)).text();
  assert.ok(!html.includes("<script>"));
  assert.ok(!html.includes("<img src=x"));
  assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
});

test("/s/<id>: 404 for an unknown or malformed id", async () => {
  for (const id of ["AAAAAAAAAA", "bad", "../../etc"]) {
    const res = await getPage(id, mockKV());
    assert.equal(res.status, 404);
    assert.match(await res.text(), /href="\/"/);
  }
});

test("/s/<id>: Korean share page shows translations, originals and the Korean back link", async () => {
  const q = QUOTE_BY_ID.get("seneca-01");
  const answers = [card("seneca", { answer: "걱정을 내려놓아요.", quote_text_ko: q.text_ko, work_ko: q.work_ko })];
  const kv = mockKV({ "share:AbCdEfGhIj": JSON.stringify({ worry: "괜찮을까요?", lang: "ko", answers }) });
  const html = await (await getPage("AbCdEfGhIj", kv)).text();
  assert.ok(html.includes('<html lang="ko">'));
  assert.ok(html.includes(`<p class="quote-translation">${q.text_ko}</p>`));
  assert.ok(html.includes('<p lang="en" class="quote-original">'));
  assert.ok(html.includes(q.work_ko));
  assert.ok(html.includes(">세네카</h2>"));
  assert.ok(html.includes("나도 물어보기"));
});

test("/s/<id>: the rendered page never contains ownerHash", async (t) => {
  const fetchMock = installFetch(cooperativeFetch("A quiet reply."));
  t.after(() => fetchMock.restore());
  const kv = mockKV();
  const env = makeEnv({ SEANCE_KV: kv });
  const { share_id: id, owner_token: owner } = await runSeance(env);
  const { ownerHash } = JSON.parse(kv.store.get("share-pending:" + id));
  await sharePost({ request: post("/api/share", { id }), env });
  await morePost({ request: post("/api/more", { id, owner_token: owner }), env });
  // Even a stray ownerHash in an old shared record must not reach the page.
  const html = await (await getPage(id, kv)).text();
  assert.ok(!html.includes("ownerHash"));
  assert.ok(!html.includes(ownerHash));
  assert.ok(!html.includes(owner));
  const legacy = mockKV({ "share:AbCdEfGhIj": JSON.stringify({ worry: "W?", lang: "en", answers: [card("seneca")], ownerHash }) });
  const legacyHtml = await (await getPage("AbCdEfGhIj", legacy)).text();
  assert.ok(!legacyHtml.includes("ownerHash"));
  assert.ok(!legacyHtml.includes(ownerHash));
});

test("/s/<id>: a record with 5 answers renders 5 cards", async () => {
  const answers = ROSTER.map((id) => card(id));
  const kv = mockKV({ "share:AbCdEfGhIj": JSON.stringify({ worry: "Five?", lang: "en", answers }) });
  const html = await (await getPage("AbCdEfGhIj", kv)).text();
  assert.equal(html.match(/<article class="card/g).length, 5);
});

/* ---------- /api/more ---------- */

test("/api/more adds one new philosopher who reacts to the last speaker; the record grows; then 409", async (t) => {
  t.mock.method(Math, "random", () => 0.99); // séance picks the first three in table order
  const fetchMock = installFetch(cooperativeFetch((n) => "Reply " + n + "."));
  t.after(() => fetchMock.restore());
  const kv = mockKV();
  const env = makeEnv({ SEANCE_KV: kv });
  const { share_id: id, owner_token: owner, answers } = await runSeance(env);
  const key = "share-pending:" + id;

  let last = answers[answers.length - 1];
  for (let round = 1; round <= 2; round++) {
    const start = fetchMock.calls.length;
    const res = await morePost({ request: post("/api/more", { id, owner_token: owner }), env });
    assert.equal(res.status, 200);
    const { answer } = await res.json();
    const before = JSON.parse(kv.store.get(key)).answers.slice(0, -1);
    assert.ok(!before.some((a) => a.philosopher === answer.philosopher), "a philosopher not yet present");
    assert.equal(answer.replies_to, NAME_BY_ID[last.philosopher]);
    assert.equal(answer.quote_text, QUOTE_BY_ID.get(answer.quote_id).text);

    const prompt = promptOf(fetchMock.calls[start].init);
    assert.ok(prompt.startsWith(`You are the long-dead philosopher ${NAME_BY_ID[answer.philosopher]},`));
    assert.ok(prompt.includes(`Open your reply with at least one sentence reacting to ${NAME_BY_ID[last.philosopher]}.`));
    for (const a of before) assert.ok(prompt.includes(`${NAME_BY_ID[a.philosopher]} said: “${a.answer}”`));
    assert.ok(prompt.includes("in English"));

    const rec = JSON.parse(kv.store.get(key));
    assert.equal(rec.answers.length, 3 + round, "record grows");
    assert.deepEqual(rec.answers[rec.answers.length - 1], answer);
    assert.equal(kv.puts.filter((p) => p.key === key).at(-1).opts.expirationTtl, 3600);
    last = answer;
  }
  const done = await morePost({ request: post("/api/more", { id, owner_token: owner }), env });
  assert.equal(done.status, 409);
  assert.equal((await done.json()).reason, "none_left");
  const rec = JSON.parse(kv.store.get(key));
  assert.deepEqual(rec.answers.map((a) => a.philosopher).sort(), ROSTER.slice().sort());
});

test("/api/more in Korean adds quote_text_ko/work_ko and a Korean replies_to", async (t) => {
  const fetchMock = installFetch(cooperativeFetch("한 마디 더 할게요."));
  t.after(() => fetchMock.restore());
  const kv = mockKV();
  const env = makeEnv({ SEANCE_KV: kv });
  const { share_id: id, owner_token: owner, answers } = await runSeance(env, "괜찮을까요?", "ko");
  const start = fetchMock.calls.length;
  const res = await morePost({ request: post("/api/more", { id, owner_token: owner }), env });
  assert.equal(res.status, 200);
  const { answer } = await res.json();
  const q = QUOTE_BY_ID.get(answer.quote_id);
  assert.equal(answer.quote_text_ko, q.text_ko);
  assert.equal(answer.work_ko, q.work_ko);
  assert.equal(answer.replies_to, KOREAN_NAMES[answers[2].philosopher]);
  const prompt = promptOf(fetchMock.calls[start].init);
  assert.match(prompt, /in Korean/);
  assert.ok(prompt.includes(`reacting to ${NAME_BY_ID[answers[2].philosopher]}.`), "prior uses table names, as /api/seance does");
});

test("/api/more updates an already shared record too", async (t) => {
  const fetchMock = installFetch(cooperativeFetch("More."));
  t.after(() => fetchMock.restore());
  const kv = mockKV();
  const env = makeEnv({ SEANCE_KV: kv });
  const { share_id: id, owner_token: owner } = await runSeance(env);
  await sharePost({ request: post("/api/share", { id }), env });
  const res = await morePost({ request: post("/api/more", { id, owner_token: owner }), env });
  assert.equal(res.status, 200);
  assert.equal(JSON.parse(kv.store.get("share:" + id)).answers.length, 4);
  const page = await (await getPage(id, kv)).text();
  assert.equal(page.match(/<article class="card/g).length, 4);

  assert.equal(JSON.parse(kv.store.get("share-pending:" + id)).answers.length, 4, "pending updated too");
  assert.equal(kv.puts.filter((p) => p.key === "share:" + id).at(-1).opts, undefined, "shared copy stays permanent");
});

test("/api/more: a share link alone cannot add answers (404 once pending is gone)", async (t) => {
  const fetchMock = installFetch(cooperativeFetch("More."));
  t.after(() => fetchMock.restore());
  const kv = mockKV();
  const env = makeEnv({ SEANCE_KV: kv });
  const { share_id: id, owner_token: owner } = await runSeance(env);
  await sharePost({ request: post("/api/share", { id }), env });
  kv.store.delete("share-pending:" + id); // the hour is over; only the share link remains
  const sharedBefore = kv.store.get("share:" + id);
  const calls = fetchMock.calls.length;
  const capBefore = kv.store.get("cap:" + kstDate());

  const res = await morePost({ request: post("/api/more", { id, owner_token: owner }), env });
  assert.equal(res.status, 404);
  assert.equal((await res.json()).reason, "not_found");
  assert.equal(kv.store.get("share:" + id), sharedBefore, "shared page unchanged");
  assert.equal(fetchMock.calls.length, calls, "no model call");
  assert.equal(kv.store.get("cap:" + kstDate()), capBefore, "no cap slots taken");
});

test("/api/more builds on whichever of pending/shared has more answers", async (t) => {
  t.mock.method(Math, "random", () => 0); // first philosopher left, in table order
  const fetchMock = installFetch(cooperativeFetch("More."));
  t.after(() => fetchMock.restore());
  const id = "AbCdEfGhIj";
  const owner = "A".repeat(22);
  const ownerHash = await sha256Hex(owner);
  const three = ROSTER.slice(0, 3).map((pid) => card(pid));
  const four = ROSTER.slice(0, 4).map((pid) => card(pid));
  for (const [pendingAnswers, sharedAnswers] of [[three, four], [four, three]]) {
    const kv = mockKV({
      ["share-pending:" + id]: JSON.stringify({ worry: "W?", lang: "en", answers: pendingAnswers, ownerHash }),
      ["share:" + id]: JSON.stringify({ worry: "W?", lang: "en", answers: sharedAnswers }),
    });
    const res = await morePost({ request: post("/api/more", { id, owner_token: owner }), env: makeEnv({ SEANCE_KV: kv }) });
    assert.equal(res.status, 200);
    const { answer } = await res.json();
    assert.equal(answer.philosopher, ROSTER[4], "the 4th answer is kept, the 5th philosopher speaks");
    assert.equal(answer.replies_to, NAME_BY_ID[ROSTER[3]]);
    for (const key of ["share-pending:" + id, "share:" + id]) {
      assert.deepEqual(JSON.parse(kv.store.get(key)).answers.map((a) => a.philosopher), ROSTER, key + " has all five");
    }
  }
});

test("/api/more: a share made while the model answers still gets the new answer", async (t) => {
  const kv = mockKV();
  const env = makeEnv({ SEANCE_KV: kv });
  let id = null;
  let owner = null;
  let sharedDuringMore = false;
  const fetchMock = installFetch((n, url, init) => {
    // Calls 1-3 are the séance; the 4th is /api/more. Share lands while it is in flight.
    if (n === 4) {
      kv.store.set("share:" + id, kv.store.get("share-pending:" + id));
      sharedDuringMore = true;
    }
    return cooperativeFetch("More.")(n, url, init);
  });
  t.after(() => fetchMock.restore());
  ({ share_id: id, owner_token: owner } = await runSeance(env));
  assert.ok(!kv.store.has("share:" + id), "not shared yet");

  const res = await morePost({ request: post("/api/more", { id, owner_token: owner }), env });
  assert.equal(res.status, 200);
  assert.ok(sharedDuringMore);
  const { answer } = await res.json();
  const shared = JSON.parse(kv.store.get("share:" + id));
  assert.equal(shared.answers.length, 4, "shared page has the new answer");
  assert.deepEqual(shared.answers[3], answer);
  assert.equal(JSON.parse(kv.store.get("share-pending:" + id)).answers.length, 4);
  assert.equal(kv.puts.filter((p) => p.key === "share:" + id).at(-1).opts, undefined, "no expiry on the shared copy");
});

test("/api/more: 404 unknown id, 400 bad id, 405 GET", async (t) => {
  const fetchMock = installFetch(() => { throw new Error("no model call"); });
  t.after(() => fetchMock.restore());
  const env = makeEnv();
  const owner = "A".repeat(22);
  const unknown = await morePost({ request: post("/api/more", { id: "AAAAAAAAAA", owner_token: owner }), env });
  assert.equal(unknown.status, 404);
  for (const id of ["short", "AAAAAAAAAAAA", "AAAA AAAAA", undefined]) {
    const bad = await morePost({ request: post("/api/more", { id, owner_token: owner }), env });
    assert.equal(bad.status, 400);
  }
  const get = await moreOther({ request: new Request("https://x/api/more") });
  assert.equal(get.status, 405);
  assert.equal(fetchMock.calls.length, 0);
});

test("/api/more takes 2 cap slots and returns 429 when the cap is full", async (t) => {
  const fetchMock = installFetch(cooperativeFetch("More."));
  t.after(() => fetchMock.restore());
  const kv = mockKV();
  const env = makeEnv({ SEANCE_KV: kv, DAILY_CAP: "9" });
  const { share_id: id, owner_token: owner } = await runSeance(env);
  const capKey = "cap:" + kstDate();
  assert.equal(kv.store.get(capKey), "6");

  const ok = await morePost({ request: post("/api/more", { id, owner_token: owner }), env });
  assert.equal(ok.status, 200);
  assert.equal(kv.store.get(capKey), "8", "+2 slots");

  const calls = fetchMock.calls.length;
  const capped = await morePost({ request: post("/api/more", { id, owner_token: owner }), env });
  assert.equal(capped.status, 429);
  assert.equal((await capped.json()).reason, "cap");
  assert.equal(fetchMock.calls.length, calls, "no model call past the cap");
  assert.equal(JSON.parse(kv.store.get("share-pending:" + id)).answers.length, 4, "record unchanged");
});

/* ---------- /api/more owner token ---------- */

test("/api/more: missing or malformed owner_token gives 400 with no model call and no cap", async (t) => {
  const fetchMock = installFetch(cooperativeFetch("More."));
  t.after(() => fetchMock.restore());
  const kv = mockKV();
  const env = makeEnv({ SEANCE_KV: kv });
  const { share_id: id, owner_token: owner } = await runSeance(env);
  const calls = fetchMock.calls.length;
  const capBefore = kv.store.get("cap:" + kstDate());
  const pendingBefore = kv.store.get("share-pending:" + id);
  for (const body of [{ id }, { id, owner_token: "" }, { id, owner_token: owner.slice(1) }, { id, owner_token: owner + "A" },
    { id, owner_token: owner.slice(0, 21) + "=" }, { id, owner_token: 42 }, { id, owner_token: null }]) {
    const res = await morePost({ request: post("/api/more", body), env });
    assert.equal(res.status, 400, JSON.stringify(body));
    assert.equal((await res.json()).reason, "bad_token");
  }
  assert.equal(fetchMock.calls.length, calls, "no model call");
  assert.equal(kv.store.get("cap:" + kstDate()), capBefore, "no cap slots taken");
  assert.equal(kv.store.get("share-pending:" + id), pendingBefore, "pending unchanged");
});

test("/api/more: a wrong owner_token gives 403 with no model call and no cap", async (t) => {
  const fetchMock = installFetch(cooperativeFetch("More."));
  t.after(() => fetchMock.restore());
  const kv = mockKV();
  const env = makeEnv({ SEANCE_KV: kv });
  const { share_id: id, owner_token: owner } = await runSeance(env);
  await sharePost({ request: post("/api/share", { id }), env });
  const calls = fetchMock.calls.length;
  const capBefore = kv.store.get("cap:" + kstDate());
  const sharedBefore = kv.store.get("share:" + id);
  const pendingBefore = kv.store.get("share-pending:" + id);
  const flipped = (owner[0] === "A" ? "B" : "A") + owner.slice(1);
  for (const wrong of [flipped, "A".repeat(22)]) {
    if (wrong === owner) continue;
    const res = await morePost({ request: post("/api/more", { id, owner_token: wrong }), env });
    assert.equal(res.status, 403);
    assert.deepEqual(await res.json(), { reason: "forbidden" });
  }
  assert.equal(fetchMock.calls.length, calls, "no model call");
  assert.equal(kv.store.get("cap:" + kstDate()), capBefore, "no cap slots taken");
  assert.equal(kv.store.get("share:" + id), sharedBefore, "shared page unchanged");
  assert.equal(kv.store.get("share-pending:" + id), pendingBefore, "pending unchanged");
});

test("/api/more: a pending record without ownerHash (made before tokens) gives 403", async (t) => {
  const fetchMock = installFetch(cooperativeFetch("More."));
  t.after(() => fetchMock.restore());
  const id = "AbCdEfGhIj";
  const kv = mockKV({ ["share-pending:" + id]: JSON.stringify({ worry: "W?", lang: "en", answers: [card("seneca")] }) });
  const res = await morePost({ request: post("/api/more", { id, owner_token: "A".repeat(22) }), env: makeEnv({ SEANCE_KV: kv }) });
  assert.equal(res.status, 403);
  assert.equal(fetchMock.calls.length, 0);
});

test("/api/more: pending missing gives 404 even with a well-formed token", async (t) => {
  const fetchMock = installFetch(cooperativeFetch("More."));
  t.after(() => fetchMock.restore());
  const res = await morePost({ request: post("/api/more", { id: "AbCdEfGhIj", owner_token: "A".repeat(22) }), env: makeEnv() });
  assert.equal(res.status, 404);
  assert.equal((await res.json()).reason, "not_found");
  assert.equal(fetchMock.calls.length, 0);
});

test("/api/more: the correct token works; pending keeps ownerHash and share:<id> never gains it", async (t) => {
  const fetchMock = installFetch(cooperativeFetch("More."));
  t.after(() => fetchMock.restore());
  const kv = mockKV();
  const env = makeEnv({ SEANCE_KV: kv });
  const { share_id: id, owner_token: owner } = await runSeance(env);
  const hash = await sha256Hex(owner);
  await sharePost({ request: post("/api/share", { id }), env });
  const res = await morePost({ request: post("/api/more", { id, owner_token: owner }), env });
  assert.equal(res.status, 200);
  const shared = JSON.parse(kv.store.get("share:" + id));
  assert.equal(shared.answers.length, 4);
  assert.ok(!("ownerHash" in shared));
  const pending = JSON.parse(kv.store.get("share-pending:" + id));
  assert.equal(pending.ownerHash, hash, "pending still holds the hash for the next ask");
  assert.equal(pending.answers.length, 4);
  for (const p of kv.puts.filter((x) => x.key === "share:" + id)) assert.ok(!p.value.includes(hash), "no shared write carries the hash");

  const again = await morePost({ request: post("/api/more", { id, owner_token: owner }), env });
  assert.equal(again.status, 200, "token still valid for the second ask");
});

test("/api/more strips an ownerHash that an old shared record somehow carries", async (t) => {
  t.mock.method(Math, "random", () => 0);
  const fetchMock = installFetch(cooperativeFetch("More."));
  t.after(() => fetchMock.restore());
  const id = "AbCdEfGhIj";
  const owner = "B".repeat(22);
  const ownerHash = await sha256Hex(owner);
  const four = ROSTER.slice(0, 4).map((pid) => card(pid));
  const kv = mockKV({
    ["share-pending:" + id]: JSON.stringify({ worry: "W?", lang: "en", answers: four.slice(0, 3), ownerHash }),
    ["share:" + id]: JSON.stringify({ worry: "W?", lang: "en", answers: four, ownerHash }), // longer copy wins
  });
  const res = await morePost({ request: post("/api/more", { id, owner_token: owner }), env: makeEnv({ SEANCE_KV: kv }) });
  assert.equal(res.status, 200);
  const shared = JSON.parse(kv.store.get("share:" + id));
  assert.equal(shared.answers.length, 5);
  assert.ok(!("ownerHash" in shared));
  assert.equal(JSON.parse(kv.store.get("share-pending:" + id)).ownerHash, ownerHash);
});
