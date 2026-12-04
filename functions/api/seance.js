/* /api/seance — the séance itself (Cloudflare Pages Function).
 * One route: POST { worry, lang? } -> { answers: [3], share_id?, owner_token? }.
 * The model may only pick a quote_id from data/quotes.json; all quote
 * text/work/translator/source_url are resolved from that table server-side.
 */
import {
  BY_ID,
  ROSTER_IDS,
  PENDING_TTL,
  askPhilosopher,
  dailyCap,
  hasKV,
  jsonResponse,
  newOwnerToken,
  newShareId,
  sha256Hex,
  takeCapSlots,
  toAnswerCard,
} from "../_lib/seance-core.js";

const MAX_WORRY = 200;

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

function pickThree() {
  const pool = ROSTER_IDS.slice();
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, 3);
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

  const kept = await keepForSharing(env, { worry, lang, answers });
  return jsonResponse(200, kept ? { answers, share_id: kept.id, owner_token: kept.owner } : { answers });
}

/* Keep a real séance for an hour so it can be shared or extended. Never fails the séance.
 * The owner token goes back to the visitor only; pending keeps just its SHA-256. */
async function keepForSharing(env, { worry, lang, answers }) {
  if (!hasKV(env)) return null;
  const id = newShareId();
  try {
    const owner = newOwnerToken();
    const ownerHash = await sha256Hex(owner);
    await env.SEANCE_KV.put(
      "share-pending:" + id,
      JSON.stringify({ worry, lang, answers, created: Date.now(), ownerHash }),
      { expirationTtl: PENDING_TTL }
    );
    return { id, owner };
  } catch {
    return null;
  }
}

/* Anything that is not POST gets a plain 405. */
export function onRequest() {
  return jsonResponse(405, { reason: "method_not_allowed" });
}
