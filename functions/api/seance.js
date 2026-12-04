/* /api/seance — the séance itself (Cloudflare Pages Function).
 * One route: POST { worry, lang? } -> { answers: [3] }.
 * The model may only pick a quote_id from data/quotes.json; all quote
 * text/work/translator/source_url are resolved from that table server-side.
 */
import QUOTES from "../../data/quotes.json" with { type: "json" };

const TABLE = QUOTES.philosophers;
const BY_ID = new Map(TABLE.map((p) => [p.id, p]));
const ROSTER_IDS = TABLE.map((p) => p.id);
const NAMES_KO = {
  seneca: "세네카",
  marcus: "마르쿠스 아우렐리우스",
  epictetus: "에픽테토스",
  schopenhauer: "쇼펜하우어",
  buddha: "붓다",
};

const MAX_WORRY = 200;
const FALLBACK_ANSWER = {
  en: "The spirits are silent for now; the candle burns on.",
  ko: "영혼들은 잠시 말이 없어요. 촛불은 여전히 타오르고 있어요.",
};
const LLM_TIMEOUT_MS = 25000;
/* Worst case per séance: 3 philosophers x (1 call + 1 retry). The cap counts model calls, not séances. */
const SLOTS_PER_SEANCE = 6;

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

/* Gentle, non-philosophical answers for worries that mention self-harm.
 * Each points to local emergency help instead of philosophy. */
const CRISIS_ANSWERS = {
  seneca:
    "Dear one, set the candle down and listen: some nights are too heavy for philosophy. Please tell another living person right now — someone nearby, your local emergency number, or a crisis line in your country. That is the wise act; everything else can wait.",
  marcus:
    "This sorrow is bigger than any thought I can offer you tonight. Do not fight it alone: call your local emergency number or a crisis line where you live, now, tonight. Your only duty in this moment is to reach out; the rest will come.",
  epictetus:
    "This is not a burden to carry alone, and no wisdom of mine will lift it. What is in your power tonight is one call: your local emergency number, or a crisis line in your country. Make that call, and let a living hand help you.",
  schopenhauer:
    "I have written much about pain, but tonight you need people, not pages. Please call your local emergency number or a crisis line in your country right now. Suffering like this softens when it is shared; that is the one truth I am sure of.",
  buddha:
    "Breathe, friend; put everything down, even this séance. Please call your local emergency number or a crisis line where you are, now, and speak with someone who is alive. Kindness for yourself begins with that one call.",
};

const CRISIS_ANSWERS_KO = {
  seneca:
    "마음을 털어놓아 줘서 고마워요. 지금 곁에 있는 사람에게 혼자 있고 싶지 않다고 말해 주세요. 한국에 계시다면 자살예방상담전화 109에 전화해서 여기 적은 말부터 들려주세요.",
  marcus:
    "지금은 안전한 곳에서 누군가와 함께 있어 주세요. 한국에서는 자살예방상담전화 109에 도움을 청할 수 있어요. 이미 다쳤거나 당장 다칠 것 같다면 119에 전화해 주세요.",
  epictetus:
    "믿을 만한 사람에게 지금 와 줄 수 있느냐고 물어봐 주세요. 말문이 막히면 여기 쓴 글을 그대로 보여줘도 괜찮아요. 한국에 계시다면 자살예방상담전화 109에 함께 전화해 보세요.",
  schopenhauer:
    "지금 얼마나 힘든지 다 설명하지 않아도 괜찮아요. 한국에 계시면 자살예방상담전화 109에 전화해서 지금 도움이 필요하다고 말해 주세요. 당장 위험하다면 119나 경찰 112에 도움을 청해 주세요.",
  buddha:
    "여기까지 이야기해 줘서 고마워요. 가까운 사람에게 곁에 있어 달라고 부탁해 주세요. 한국에서는 자살예방상담전화 109로 전화해 지금 마음이 어떤지 이야기할 수 있어요.",
};
const EMPTY_QUOTE = { id: "", text: "", text_ko: "", work: "", work_ko: "", translator: "", source_url: "" };

/* Broad net, deliberately: better to answer gently to a false positive
 * than to philosophize at a real crisis. */
const CRISIS_RE =
  /(suicid\w*|self[-\s]?harm\w*|hurt(?:ing)? (?:myself|me)|harmin(?:g)? (?:myself|me)|kill(?:ing)? myself|want(?:ing|ed)? to (?:die|be dead)|end(?:ing)? (?:my|it all|my life)|no reason to live|overdos\w*|cut(?:ting)? myself)/i;

// Accept common Korean inflections and omitted spaces between words.
const CRISIS_RE_KO = new RegExp([
  /자살|자해|극단적(?:인)?\s*선택/,
  /죽고만?\s*싶|죽어\s*버리고\s*싶|죽을래|죽을\s*(?:생각|계획|결심)/,
  /살기(?:가|도)?\s*싫|살고\s*싶(?:지|진)(?:가|는)?\s*않|살(?:아갈)?\s*이유가?\s*없/,
  /사라지고만?\s*싶|뛰어\s*내리(?:고만?\s*싶|려|겠)/,
  /(?:목숨|생명)을?\s*(?:끊|버리|버릴)|손목을?\s*(?:긋|그어|그었|그으|그을)/,
  /(?:삶을?|인생을?|생을)\s*(?:끝내|끝낼|마감하)|(?:나\s*자신|내\s*몸)을?\s*해치/,
].map((pattern) => pattern.source).join("|"));

const isCrisis = (worry) => CRISIS_RE.test(worry) || CRISIS_RE_KO.test(worry.normalize("NFC"));

/* ---------- helpers ---------- */

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

function pickThree() {
  const pool = ROSTER_IDS.slice();
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, 3);
}

/* Calendar day in KST (UTC+9), as YYYY-MM-DD. */
function kstDate(now = new Date()) {
  return new Date(now.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function dailyCap(env) {
  const n = parseInt(env.DAILY_CAP, 10);
  return Number.isFinite(n) && n > 0 ? n : 120;
}

/* Reserve SLOTS_PER_SEANCE cap slots. A missing binding means "no counter" (local dev only);
 * a counter that exists but cannot be read fails closed. KV is read-then-write, so a burst of
 * concurrent requests can overshoot the cap slightly (known limit; a Durable Object would fix it). */
async function takeCapSlots(env, cap) {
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
  if (used + SLOTS_PER_SEANCE > cap) return false;
  try {
    await kv.put(key, String(used + SLOTS_PER_SEANCE), { expirationTtl: 2 * 24 * 60 * 60 });
  } catch {
    /* counter write failed: let the séance through rather than dead-end */
  }
  return true;
}

function buildPrompt(p, worry, prior, lang) {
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
async function askPhilosopher(p, worry, prior, env, apiKey, lang) {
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

function toAnswerCard(p, result, prev, lang) {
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

/* ---------- handlers ---------- */

export async function onRequestPost({ request, env }) {
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse(400, { reason: "bad_body" });
  }
  const worry = typeof body?.worry === "string" ? body.worry.trim() : "";
  const lang = body?.lang === "ko" ? "ko" : "en";
  if (!worry) return jsonResponse(400, { reason: "empty" });
  if (worry.length > MAX_WORRY) return jsonResponse(400, { reason: "too_long" });

  const picks = pickThree();

  /* Crisis worries never reach the LLM and never count against the cap. */
  if (isCrisis(worry)) {
    const crisisAnswers = lang === "ko" ? CRISIS_ANSWERS_KO : CRISIS_ANSWERS;
    const answers = picks.map((id, i) => {
      const prev = BY_ID.get(picks[i - 1]);
      return toAnswerCard(BY_ID.get(id), { answer: crisisAnswers[id], quote: EMPTY_QUOTE }, prev, lang);
    });
    return jsonResponse(200, { answers });
  }

  const apiKey = env.GEMINI_API_KEY || env.SEANCE_LLM_KEY;
  if (!apiKey) return jsonResponse(503, { reason: "unconfigured" });

  if (!(await takeCapSlots(env, dailyCap(env)))) {
    return jsonResponse(429, { reason: "cap" });
  }

  const answers = [];
  for (let i = 0; i < picks.length; i++) {
    const p = BY_ID.get(picks[i]);
    const prior = answers.map((a, j) => ({
      name: BY_ID.get(picks[j]).name,
      answer: a.answer,
    }));
    const result = await askPhilosopher(p, worry, prior, env, apiKey, lang);
    answers.push(toAnswerCard(p, result, BY_ID.get(picks[i - 1]), lang));
  }

  return jsonResponse(200, { answers });
}

/* Anything that is not POST gets a plain 405. */
export function onRequest() {
  return jsonResponse(405, { reason: "method_not_allowed" });
}
