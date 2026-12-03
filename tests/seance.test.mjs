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
