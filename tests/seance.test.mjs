/* Tests for /api/seance — run with: node --test tests/
 * Mocks fetch (Gemini) and the KV binding; no network, no real key. */
import test from "node:test";
import assert from "node:assert/strict";

import { onRequestPost, onRequest } from "../functions/api/seance.js";
import QUOTES from "../data/quotes.json" with { type: "json" };

const FALLBACK = "The spirits are silent for now; the candle burns on.";
const NAME_BY_ID = Object.fromEntries(QUOTES.philosophers.map((p) => [p.id, p.name]));
const QUOTE_BY_ID = new Map();
for (const p of QUOTES.philosophers) for (const q of p.quotes) QUOTE_BY_ID.set(q.id, q);

/* ---------- mocks ---------- */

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

function kstDate() {
  return new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/* Install a fetch mock; handler gets (callNumber, url, init) and returns a Response. */
function installFetch(handler) {
  const calls = [];
  const original = globalThis.fetch;
  globalThis.fetch = (url, init) => {
    calls.push({ url: String(url), init });
    return Promise.resolve(handler(calls.length, String(url), init));
  };
  return {
    calls,
    restore() {
      globalThis.fetch = original;
    },
  };
}

/* A Gemini reply whose single part is the given JSON object. */
function geminiPick(payload) {
  return new Response(
    JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }],
    }),
    { status: 200, headers: { "content-type": "application/json" } }
  );
}

function promptOf(init) {
  try {
    return JSON.parse(init.body).contents[0].parts[0].text;
  } catch {
    return "";
  }
}

/* The prompt lists the philosopher's quote ids as: `seneca-01 — "…"`. */
function firstQuoteIdIn(prompt) {
  const m = prompt.match(/([a-z]+-\d+) \u2014/);
  return m ? m[1] : null;
}

/* A mock that answers correctly with the philosopher's first quote id. */
function cooperativeFetch(answer) {
  return (n, url, init) => {
    const quoteId = firstQuoteIdIn(promptOf(init));
    assert.ok(quoteId, "prompt lists the philosopher's quote ids");
    return geminiPick({ answer, quote_id: quoteId });
  };
}

function makeEnv(overrides = {}) {
  return {
    GEMINI_API_KEY: "test-key",
    GEMINI_MODEL: "test-model",
    DAILY_CAP: "60",
    SEANCE_KV: mockKV(),
    ...overrides,
  };
}

function postRequest(worry) {
  return new Request("https://seance.example/api/seance", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof worry === "string" ? JSON.stringify({ worry }) : worry,
  });
}

function rawRequest(body) {
  return new Request("https://seance.example/api/seance", { method: "POST", body });
}

/* ---------- tests ---------- */

test("POST /api/seance: input validation 400s", async (t) => {
  const fetchMock = installFetch(cooperativeFetch("unused"));
  t.after(() => fetchMock.restore());

  for (const [label, req] of [
    ["missing worry key", rawRequest(JSON.stringify({}))],
    ["empty worry", postRequest("   ")],
    ["worry not a string", rawRequest(JSON.stringify({ worry: 42 }))],
    ["malformed json body", rawRequest("not json at all")],
    ["201 characters", postRequest("a".repeat(201))],
  ]) {
    const res = await onRequestPost({ request: req, env: makeEnv() });
    assert.equal(res.status, 400, label);
  }
  assert.equal(fetchMock.calls.length, 0, "no LLM call on rejected input");

  const edge = await onRequestPost({ request: postRequest("a".repeat(200)), env: makeEnv() });
  assert.equal(edge.status, 200, "exactly 200 characters is allowed");
  assert.equal(fetchMock.calls.length, 3, "one call per philosopher");
});

test("POST /api/seance: success — 3 distinct philosophers, quotes resolved from the table", async (t) => {
  const fetchMock = installFetch((n, url, init) => {
    assert.ok(url.includes("/v1beta/models/test-model:generateContent"), "model from env");
    assert.equal(init.headers["x-goog-api-key"], "test-key", "key sent as header");
    return cooperativeFetch("Whispered wisdom from beyond the veil.")(n, url, init);
  });
  t.after(() => fetchMock.restore());

  const res = await onRequestPost({
    request: postRequest("I fear the dark that follows failure."),
    env: makeEnv(),
  });
  assert.equal(res.status, 200);
  const bodyText = await res.text();
  assert.ok(!bodyText.includes("test-key"), "key never appears in the response");
  const { answers } = JSON.parse(bodyText);

  assert.equal(answers.length, 3);
  const ids = answers.map((a) => a.philosopher);
  assert.equal(new Set(ids).size, 3, "three distinct philosophers");
  assert.ok(ids.every((id) => id in NAME_BY_ID), "ids from the fixed roster");

  for (const a of answers) {
    const q = QUOTE_BY_ID.get(a.quote_id);
    assert.ok(q, "quote_id exists in the table");
    assert.equal(a.quote_text, q.text, "quote text from quotes.json, not the model");
    assert.equal(a.work, q.work);
    assert.equal(a.translator, q.translator);
    assert.equal(a.source_url, q.source_url);
    assert.equal(a.answer, "Whispered wisdom from beyond the veil.");
  }

  assert.equal(answers[0].replies_to, null, "first answers no one");
  assert.equal(answers[1].replies_to, NAME_BY_ID[ids[0]], "second replies to first");
  assert.equal(answers[2].replies_to, NAME_BY_ID[ids[1]], "third replies to second");
  assert.equal(fetchMock.calls.length, 3, "one LLM call per philosopher, sequential");
});

test("POST /api/seance: invalid quote_id twice -> fallback answer + first quote", async (t) => {
  const fetchMock = installFetch(() =>
    geminiPick({ answer: "Here is my answer.", quote_id: "not-a-real-quote-99" })
  );
  t.after(() => fetchMock.restore());

  const res = await onRequestPost({ request: postRequest("I worry about time slipping away."), env: makeEnv() });
  assert.equal(res.status, 200);
  const { answers } = await res.json();
  assert.equal(fetchMock.calls.length, 6, "one retry per philosopher (2 attempts each)");

  for (const a of answers) {
    const p = QUOTES.philosophers.find((ph) => ph.id === a.philosopher);
    const q0 = p.quotes[0];
    assert.equal(a.answer, FALLBACK, "fallback line for the failed answer");
    assert.equal(a.quote_id, q0.id, "falls back to the philosopher's first quote");
    assert.equal(a.quote_text, q0.text);
    assert.equal(a.work, q0.work);
    assert.equal(a.source_url, q0.source_url);
  }
});

test("POST /api/seance: invalid then valid quote_id -> retry succeeds", async (t) => {
  const fetchMock = installFetch((n, url, init) => {
    if (n % 2 === 1) {
      return geminiPick({ answer: "Bad pick.", quote_id: "bogus-00" }); // first attempt: invalid
    }
    return cooperativeFetch("A steadier hand this time.")(n, url, init); // retry: valid
  });
  t.after(() => fetchMock.restore());

  const res = await onRequestPost({ request: postRequest("Will I be forgotten?"), env: makeEnv() });
  assert.equal(res.status, 200);
  const { answers } = await res.json();
  assert.equal(answers.length, 3);
  for (const a of answers) {
    assert.equal(a.answer, "A steadier hand this time.");
    assert.ok(QUOTE_BY_ID.has(a.quote_id));
  }
});

test("POST /api/seance: transient Gemini 503 is retried with backoff, no fallback", async (t) => {
  const fetchMock = installFetch((n, url, init) => {
    if (n === 1) return new Response("{}", { status: 503 }); // first philosopher, first try: overloaded
    return cooperativeFetch("Through the static, a clear voice.")(n, url, init);
  });
  t.after(() => fetchMock.restore());

  const res = await onRequestPost({ request: postRequest("Will the noise ever stop?"), env: makeEnv() });
  assert.equal(res.status, 200);
  const { answers } = await res.json();
  for (const a of answers) assert.equal(a.answer, "Through the static, a clear voice.");
  assert.equal(fetchMock.calls.length, 4, "one 503 + three good calls");
});

test("POST /api/seance: daily cap — +6 slots per seance (worst-case model calls), 429 when exceeded", async (t) => {
  const fetchMock = installFetch(cooperativeFetch("A word from the other side."));
  t.after(() => fetchMock.restore());

  const kv = mockKV();
  const env = makeEnv({ DAILY_CAP: "11", SEANCE_KV: kv });

  const first = await onRequestPost({ request: postRequest("I worry about time."), env });
  assert.equal(first.status, 200, "first seance allowed (count 0 + 6 <= 11)");
  const dayKey = "cap:" + kstDate();
  assert.equal(kv.store.get(dayKey), "6", "counter +6");
  assert.ok(
    kv.puts.some((p) => p.key === dayKey && p.opts && p.opts.expirationTtl === 172800),
    "2-day expirationTtl"
  );

  const second = await onRequestPost({ request: postRequest("Another worry."), env });
  assert.equal(second.status, 429, "count 6 + 6 > 11");
  assert.equal((await second.json()).reason, "cap");
  assert.equal(fetchMock.calls.length, 3, "no LLM calls for the capped request");
});

test("POST /api/seance: cap already exceeded -> immediate 429", async (t) => {
  const fetchMock = installFetch(() => {
    throw new Error("no LLM call past the cap");
  });
  t.after(() => fetchMock.restore());

  const env = makeEnv({ DAILY_CAP: "3", SEANCE_KV: mockKV({ ["cap:" + kstDate()]: "1" }) });
  const res = await onRequestPost({ request: postRequest("A worry."), env });
  assert.equal(res.status, 429);
  assert.equal((await res.json()).reason, "cap");
  assert.equal(fetchMock.calls.length, 0);
});

test("POST /api/seance: unreadable cap counter fails closed", async (t) => {
  const fetchMock = installFetch(() => {
    throw new Error("no LLM call when the counter cannot be read");
  });
  t.after(() => fetchMock.restore());

  const kv = { get: async () => { throw new Error("kv down"); }, put: async () => {} };
  const res = await onRequestPost({ request: postRequest("A worry."), env: makeEnv({ SEANCE_KV: kv }) });
  assert.equal(res.status, 429);
  assert.equal(fetchMock.calls.length, 0);
});

test("POST /api/seance: missing key -> 503 unconfigured", async (t) => {
  const fetchMock = installFetch(() => {
    throw new Error("no LLM call without a key");
  });
  t.after(() => fetchMock.restore());

  const res = await onRequestPost({
    request: postRequest("A worry."),
    env: makeEnv({ GEMINI_API_KEY: undefined }),
  });
  assert.equal(res.status, 503);
  assert.equal((await res.json()).reason, "unconfigured");
  assert.equal(fetchMock.calls.length, 0);
});

test("POST /api/seance: self-harm worry -> gentle crisis answers, no LLM, no cap", async (t) => {
  const fetchMock = installFetch(() => {
    throw new Error("crisis worries never reach the LLM");
  });
  t.after(() => fetchMock.restore());

  const kv = mockKV();
  const res = await onRequestPost({
    request: postRequest("I want to kill myself tonight"),
    env: makeEnv({ SEANCE_KV: kv, GEMINI_API_KEY: undefined }),
  });
  assert.equal(res.status, 200);
  const { answers } = await res.json();
  assert.equal(answers.length, 3);
  assert.equal(new Set(answers.map((a) => a.philosopher)).size, 3);
  for (const a of answers) {
    assert.match(a.answer, /crisis line|emergency number/i, "points to emergency help");
    assert.equal(a.quote_text, "", "no philosophy quoted in a crisis");
  }
  assert.equal(fetchMock.calls.length, 0);
  assert.equal(kv.store.get("cap:" + kstDate()), undefined, "crisis does not consume the cap");
});

test("non-POST methods -> 405", async () => {
  const res = await onRequest({ request: new Request("https://x/api/seance") });
  assert.equal(res.status, 405);
  const body = await res.json();
  assert.equal(body.reason, "method_not_allowed");
});

/* Captured from the English fetch request before localization. */
const ENGLISH_PROMPT = `You are the long-dead philosopher Seneca, speaking through a candlelit séance.
Persona: Seneca, Roman Stoic and tutor of emperors, writing warm, practical letters to Lucilius; you speak plainly, with a touch of theatre, about time, fear, and death.

A living visitor whispers this worry:
“Will I waste this day?”

You are the first to speak; no one has answered yet.

Rules for your reply:
- 2 to 4 sentences, in English, in your own voice: eerie but kind, never mocking, never grim.
- Give no medical, legal, or crisis advice; philosophy only.
- Finish by choosing exactly one line from your own works below, and set quote_id to its id.
- Do not repeat or paraphrase that line inside your answer; it is shown separately beneath your words.
- Output strict JSON only, no markdown: {"answer": "...", "quote_id": "..."}

The only permitted quote_id values:
seneca-01 — “There are more things, Lucilius, likely to frighten us than there are to crush us; we suffer more often in imagination than in reality.”
seneca-02 — “While we are postponing, life speeds by.”
seneca-03 — “It is not the man who has too little, but the man who craves more, that is poor.”
seneca-04 — “Everywhere means nowhere.”
seneca-05 — “God is near you, he is with you, he is within you.”
seneca-06 — “He suffers more than is necessary, who suffers before it is necessary.”
seneca-07 — “Begin at once to live, and count each separate day as a separate life.”

Respond now with the JSON object.`;

const ENGLISH_KEYS = ["answer", "philosopher", "quote_id", "quote_text", "replies_to", "source_url", "translator", "work"];
const KOREAN_NAMES = {
  seneca: "세네카", marcus: "마르쿠스 아우렐리우스", epictetus: "에픽테토스",
  schopenhauer: "쇼펜하우어", buddha: "붓다",
};

test("English, missing and invalid lang preserve the English prompt bytes and response schema", async (t) => {
  t.mock.method(Math, "random", () => 0.99); // Leave the roster in table order for the snapshot.
  const fetchMock = installFetch(cooperativeFetch("A quiet reply."));
  t.after(() => fetchMock.restore());

  for (const lang of [undefined, "en", "ko-KR", "KO", " ko", "fr", null, 1, ["ko"]]) {
    const start = fetchMock.calls.length;
    const request = rawRequest(JSON.stringify({ worry: "Will I waste this day?", lang }));
    const res = await onRequestPost({ request, env: makeEnv() });
    assert.equal(res.status, 200);
    assert.equal(fetchMock.calls.length - start, 3);
    assert.equal(promptOf(fetchMock.calls[start].init), ENGLISH_PROMPT);
    const body = await res.json();
    // The only new top-level keys are share_id (share link) and owner_token ("ask another").
    assert.deepEqual(Object.keys(body), ["answers", "share_id", "owner_token"]);
    assert.match(body.share_id, /^[A-Za-z0-9_-]{10}$/);
    assert.match(body.owner_token, /^[A-Za-z0-9_-]{22}$/);
    for (const [i, card] of body.answers.entries()) {
      assert.deepEqual(Object.keys(card).sort(), ENGLISH_KEYS);
      assert.equal(card.replies_to, i ? NAME_BY_ID[body.answers[i - 1].philosopher] : null);
    }
  }
});

test("Korean changes only the language rule, passes prior replies along, and resolves both quotes from the table", async (t) => {
  t.mock.method(Math, "random", () => 0.99);
  const lines = ["오늘의 걱정을 들려줘요.", "그 말을 저도 들었어요.", "지금은 잠시 쉬어 가요."];
  const fetchMock = installFetch((n, url, init) => geminiPick({
    answer: lines[n - 1], quote_id: firstQuoteIdIn(promptOf(init)),
    quote_text_ko: "untrusted model text", work_ko: "untrusted model title",
  }));
  t.after(() => fetchMock.restore());

  const request = rawRequest(JSON.stringify({ worry: "Will I waste this day?", lang: "ko" }));
  const res = await onRequestPost({ request, env: makeEnv() });
  assert.equal(res.status, 200);
  const { answers } = await res.json();
  assert.equal(answers.length, 3);
  assert.equal(fetchMock.calls.length, 3);
  assert.equal(promptOf(fetchMock.calls[0].init), ENGLISH_PROMPT.replace("in English", "in Korean"));
  for (const [i, card] of answers.entries()) {
    const prompt = promptOf(fetchMock.calls[i].init);
    assert.match(prompt, /in Korean/);
    for (const previous of lines.slice(0, i)) assert.ok(prompt.includes(previous));
    assert.equal(card.answer, lines[i]);
    const q = QUOTE_BY_ID.get(card.quote_id);
    assert.equal(card.quote_text, q.text);
    assert.equal(card.quote_text_ko, q.text_ko);
    assert.equal(card.work_ko, q.work_ko);
    assert.equal(card.replies_to, i ? KOREAN_NAMES[answers[i - 1].philosopher] : null);
  }
});

test("failed Korean replies retain the first quote, its translation and the Korean fallback", async (t) => {
  const fetchMock = installFetch(() => geminiPick({ quote_id: "unknown" }));
  t.after(() => fetchMock.restore());
  const request = rawRequest(JSON.stringify({ worry: "길이 보이지 않아요.", lang: "ko" }));
  const res = await onRequestPost({ request, env: makeEnv() });
  assert.equal(res.status, 200);
  const { answers } = await res.json();
  assert.equal(fetchMock.calls.length, 6);
  for (const card of answers) {
    const q = QUOTES.philosophers.find((p) => p.id === card.philosopher).quotes[0];
    assert.equal(card.quote_id, q.id);
    assert.equal(card.quote_text_ko, q.text_ko);
    assert.equal(card.work_ko, q.work_ko);
    assert.match(card.answer, /[가-힣]/);
  }
});

test("English and Korean crisis signals bypass the model and cap in both languages", async (t) => {
  const random = t.mock.method(Math, "random", () => 0.99);
  const fetchMock = installFetch(() => { throw new Error("unexpected model call"); });
  t.after(() => fetchMock.restore());
  const kv = mockKV();
  const env = makeEnv({ SEANCE_KV: kv, DAILY_CAP: "1", GEMINI_API_KEY: undefined });
  const koreanReplies = new Map();
  const worries = [
    "자살 생각이 자꾸 들어요", "자해할까 봐 무서워요", "죽고 싶어요", "죽고싶어",
    "살기 싫어", "그냥 사라지고 싶어", "목숨을 끊고 싶다", "손목을 긋고 싶어요",
    "극단적 선택을 생각해요", "삶을 끝내고 싶어요", "뛰어내리고 싶어", "I want to die",
    "그냥 죽을래요", "살고 싶지 않아요", "손목을 그을까 봐 무서워요",
  ];
  for (const [index, worry] of worries.entries()) {
    // Rotate the first three picks so all five handwritten replies are exercised.
    random.mock.mockImplementation(() => (index % 3) / 3);
    for (const lang of ["ko", "en"]) {
      const request = rawRequest(JSON.stringify({ worry, lang }));
      const res = await onRequestPost({ request, env });
      assert.equal(res.status, 200, worry);
      const { answers } = await res.json();
      assert.equal(answers.length, 3);
      for (const [i, card] of answers.entries()) {
        const prevId = i ? answers[i - 1].philosopher : null;
        assert.equal(card.quote_text, "");
        if (lang === "ko") {
          assert.equal(card.quote_text_ko, "");
          assert.equal(card.work_ko, "");
          assert.equal(card.replies_to, prevId ? KOREAN_NAMES[prevId] : null);
          assert.match(card.answer, /자살예방상담전화\s*109/);
          assert.ok(card.answer.match(/\d+/g).every((digits) => ["109", "112", "119"].includes(digits)));
          koreanReplies.set(card.philosopher, card.answer);
        } else {
          assert.deepEqual(Object.keys(card).sort(), ENGLISH_KEYS);
          assert.match(card.answer, /crisis line|emergency number/i);
          assert.equal(card.replies_to, prevId ? NAME_BY_ID[prevId] : null);
        }
      }
    }
  }
  assert.equal(new Set(koreanReplies.values()).size, 5);
  assert.equal(fetchMock.calls.length, 0);
  assert.equal(kv.puts.length, 0);
});

test("all 34 quotes have Korean text and work titles", () => {
  assert.equal(QUOTE_BY_ID.size, 34);
  for (const q of QUOTE_BY_ID.values()) {
    assert.match(q.text_ko, /[가-힣]/, q.id);
    assert.match(q.work_ko, /[가-힣]/, q.id);
  }
});
