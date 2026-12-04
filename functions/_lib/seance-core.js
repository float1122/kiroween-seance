/* Shared séance core for /api/seance and /api/more (Cloudflare Pages Functions).
 * Moved verbatim from functions/api/seance.js so both routes build prompts,
 * call the model, count the cap and shape cards the same way.
 */
import QUOTES from "../../data/quotes.json" with { type: "json" };

export const TABLE = QUOTES.philosophers;
export const BY_ID = new Map(TABLE.map((p) => [p.id, p]));
export const ROSTER_IDS = TABLE.map((p) => p.id);
export const NAMES_KO = {
  seneca: "세네카",
  marcus: "마르쿠스 아우렐리우스",
  epictetus: "에픽테토스",
  schopenhauer: "쇼펜하우어",
  buddha: "붓다",
};

const FALLBACK_ANSWER = {
  en: "The spirits are silent for now; the candle burns on.",
  ko: "영혼들은 잠시 말이 없어요. 촛불은 여전히 타오르고 있어요.",
};
const LLM_TIMEOUT_MS = 25000;
/* Worst case per séance: 3 philosophers x (1 call + 1 retry). The cap counts model calls, not séances. */
export const SLOTS_PER_SEANCE = 6;

/* Personas are written fresh for this project (product.md: no employer prompts). */
const PERSONAS = {
  seneca:
    "Seneca, Roman Stoic and tutor of emperors, writing warm, practical letters to Lucilius; you speak plainly, with a touch of theatre, about time, fear, and death.",
  marcus:
    "Marcus Aurelius, emperor and quiet diarist; you speak as much to yourself as to the visitor, calm and exact, about what is and is not in our power.",
  epictetus:
    "Epictetus, once a slave, now a teacher; you are blunt but kind, fond of short questions that cut to what a person actually controls.",
  schopenhauer:
    "Arthur Schopenhauer, the pessimist of Frankfurt; dry, witty, oddly tender; you admit life's darkness and then make the reader comfortable inside it.",
  buddha:
    "The Buddha, speaking in the Dhammapada's plain verses; you teach with images from the village — water, arrows, oxen, fire — and great gentleness.",
};

/* ---------- helpers ---------- */

export function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

/* Calendar day in KST (UTC+9), as YYYY-MM-DD. */
function kstDate(now = new Date()) {
  return new Date(now.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function dailyCap(env) {
  const n = parseInt(env.DAILY_CAP, 10);
  return Number.isFinite(n) && n > 0 ? n : 120;
}

/* Reserve `slots` cap slots (SLOTS_PER_SEANCE by default). A missing binding means "no counter" (local dev only);
 * a counter that exists but cannot be read fails closed. KV is read-then-write, so a burst of
 * concurrent requests can overshoot the cap slightly (known limit; a Durable Object would fix it). */
export async function takeCapSlots(env, cap, slots = SLOTS_PER_SEANCE) {
  const kv = env.SEANCE_KV;
  if (!kv || typeof kv.get !== "function" || typeof kv.put !== "function") {
    return true;
  }
  const key = "cap:" + kstDate();
  let used = 0;
  try {
    used = parseInt((await kv.get(key)) || "0", 10) || 0;
  } catch {
    return false;
  }
  if (used + slots > cap) return false;
  try {
    await kv.put(key, String(used + slots), { expirationTtl: 2 * 24 * 60 * 60 });
  } catch {
    /* counter write failed: let the séance through rather than dead-end */
  }
  return true;
}

export function buildPrompt(p, worry, prior, lang) {
  const quotes = p.quotes.map((q) => `${q.id} \u2014 \u201C${q.text}\u201D`).join("\n");
  let priorBlock = "You are the first to speak; no one has answered yet.";
  if (prior.length) {
    const prevName = prior[prior.length - 1].name;
    priorBlock =
      `Before you, others spoke:\n` +
      prior.map((a) => `${a.name} said: \u201C${a.answer}\u201D`).join("\n") +
      `\nOpen your reply with at least one sentence reacting to ${prevName}.`;
  }
  return `You are the long-dead philosopher ${p.name}, speaking through a candlelit s\u00E9ance.
Persona: ${PERSONAS[p.id] || p.name}

A living visitor whispers this worry:
\u201C${worry}\u201D

${priorBlock}

Rules for your reply:
- 2 to 4 sentences, in ${lang === "ko" ? "Korean" : "English"}, in your own voice: eerie but kind, never mocking, never grim.
- Give no medical, legal, or crisis advice; philosophy only.
- Finish by choosing exactly one line from your own works below, and set quote_id to its id.
- Do not repeat or paraphrase that line inside your answer; it is shown separately beneath your words.
- Output strict JSON only, no markdown: {"answer": "...", "quote_id": "..."}

The only permitted quote_id values:
${quotes}

Respond now with the JSON object.`;
}

/* Strip possible markdown fences; Gemini usually returns raw JSON with
 * responseMimeType set, but be forgiving. */
function extractJson(text) {
  if (!text) return null;
  let t = String(text).trim();
  if (t.startsWith("```")) {
    t = t.replace(/^```[a-z]*\s*/i, "").replace(/```\s*$/, "").trim();
  }
  try {
    return JSON.parse(t);
  } catch {
    return null;
  }
}

/* Gemini returns short-lived 503 "overloaded" errors under load; they are rejected before any
 * generation (not billed), so only 503 is retried here, at most twice, outside the call budget.
 * 429 (quota) and other errors are not retried. */
const TRANSIENT_BACKOFF_MS = [1000, 2500];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function callGemini(env, apiKey, prompt) {
  for (let i = 0; ; i++) {
    try {
      return await callGeminiOnce(env, apiKey, prompt);
    } catch (e) {
      const transient = /^gemini_http_503$/.test(e?.message || "");
      if (!transient || i >= TRANSIENT_BACKOFF_MS.length) throw e;
      await sleep(TRANSIENT_BACKOFF_MS[i]);
    }
  }
}

/* One Gemini call. Throws on network/HTTP error; returns parsed JSON or null. */
async function callGeminiOnce(env, apiKey, prompt) {
  const model = env.GEMINI_MODEL || "gemini-3.5-flash-lite";
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-goog-api-key": apiKey, // never logged, never echoed back
      },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 1,
          maxOutputTokens: 1024,
        },
      }),
      signal: AbortSignal.timeout(LLM_TIMEOUT_MS),
    }
  );
  if (!res.ok) throw new Error("gemini_http_" + res.status);
  const data = await res.json();
  const text = (data?.candidates?.[0]?.content?.parts || [])
    .map((part) => part?.text || "")
    .join("");
  return extractJson(text);
}

/* Ask one philosopher; retry once on invalid quote_id or malformed JSON.
 * Returns {answer, quote} on any outcome (fail-soft: first quote + fallback line). */
export async function askPhilosopher(p, worry, prior, env, apiKey, lang) {
  const prompt = buildPrompt(p, worry, prior, lang);
  const allowed = new Set(p.quotes.map((q) => q.id));
  let parsed = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      parsed = await callGemini(env, apiKey, prompt);
    } catch {
      parsed = null;
    }
    if (parsed && allowed.has(parsed.quote_id)) break;
    parsed = null;
  }
  if (parsed) {
    const q = p.quotes.find((q) => q.id === parsed.quote_id);
    const answer = typeof parsed.answer === "string" && parsed.answer.trim() ? parsed.answer.trim() : FALLBACK_ANSWER[lang];
    return { answer, quote: q };
  }
  return { answer: FALLBACK_ANSWER[lang], quote: p.quotes[0] };
}

export function toAnswerCard(p, result, prev, lang) {
  const q = result.quote;
  return {
    philosopher: p.id,
    answer: result.answer,
    quote_id: q.id,
    quote_text: q.text,
    work: q.work,
    ...(lang === "ko" ? { quote_text_ko: q.text_ko, work_ko: q.work_ko } : {}),
    translator: q.translator,
    source_url: q.source_url,
    replies_to: prev ? (lang === "ko" ? NAMES_KO[prev.id] : prev.name) : null,
  };
}


/* ---------- share records ---------- */

export const SHARE_ID_RE = /^[A-Za-z0-9_-]{10}$/;
export const PENDING_TTL = 3600;
const ID_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-";

const ALNUM = 62; // ID_ALPHABET[0..61] are letters and digits

/* 10 URL-safe chars; 64 symbols, so masking a byte to 6 bits is unbiased.
 * The last char is letters/digits only, so a pasted link never ends in "-" or "_"
 * (some apps drop trailing punctuation when they auto-link). */
export function newShareId() {
  const bytes = crypto.getRandomValues(new Uint8Array(9));
  return Array.from(bytes, (b) => ID_ALPHABET[b & 63]).join("") + ID_ALPHABET[randomBelow(ALNUM)];
}

/* Unbiased integer in [0, n) for n <= 256, by rejection sampling. */
function randomBelow(n) {
  const limit = 256 - (256 % n);
  const one = new Uint8Array(1);
  for (;;) {
    crypto.getRandomValues(one);
    if (one[0] < limit) return one[0] % n;
  }
}

/* ---------- owner token: only the séance's own visitor may ask for more ---------- */

/* 16 random bytes, base64url without padding = 22 chars. */
export const OWNER_TOKEN_RE = /^[A-Za-z0-9_-]{22}$/;

export function newOwnerToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/* SHA-256 of a string, lowercase hex. Only this hash is stored, never the raw token. */
export async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/* Constant-time check of a presented token against the stored hash (byte-wise XOR over equal-length hex). */
export async function ownerTokenMatches(token, storedHash) {
  if (typeof storedHash !== "string" || storedHash.length !== 64) return false;
  const given = await sha256Hex(token);
  let diff = 0;
  for (let i = 0; i < 64; i++) diff |= given.charCodeAt(i) ^ storedHash.charCodeAt(i);
  return diff === 0;
}

/* The public share:<id> record must never carry ownerHash. */
export function withoutOwner(record) {
  const { ownerHash, ...rest } = record;
  return rest;
}

export function hasKV(env) {
  const kv = env?.SEANCE_KV;
  return !!kv && typeof kv.get === "function" && typeof kv.put === "function";
}

/* Read a stored séance record (JSON) or null. */
export async function readRecord(kv, key) {
  const raw = await kv.get(key);
  if (!raw) return null;
  try {
    const rec = JSON.parse(raw);
    return rec && Array.isArray(rec.answers) ? rec : null;
  } catch {
    return null;
  }
}
