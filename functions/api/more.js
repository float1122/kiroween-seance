/* /api/more — POST { id, owner_token } -> { answer }: one more philosopher answers the same worry.
 * Prior answers are read from the server's own record, so they cannot be forged by the client.
 * Only the visitor who held the séance can ask: it needs the live share-pending:<id> (one hour)
 * and the owner_token /api/seance gave them (checked against the stored SHA-256).
 * A share link alone (share:<id>) cannot append answers; when the séance is already shared,
 * the shared page is updated too.
 */
import {
  BY_ID,
  OWNER_TOKEN_RE,
  PENDING_TTL,
  ROSTER_IDS,
  SHARE_ID_RE,
  askPhilosopher,
  dailyCap,
  hasKV,
  jsonResponse,
  ownerTokenMatches,
  readRecord,
  takeCapSlots,
  toAnswerCard,
  withoutOwner,
} from "../_lib/seance-core.js";

/* One call plus one retry. */
const SLOTS_PER_MORE = 2;

export async function onRequestPost({ request, env }) {
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse(400, { reason: "bad_body" });
  }
  const id = typeof body?.id === "string" ? body.id : "";
  if (!SHARE_ID_RE.test(id)) return jsonResponse(400, { reason: "bad_id" });
  const ownerToken = typeof body?.owner_token === "string" ? body.owner_token : "";
  if (!OWNER_TOKEN_RE.test(ownerToken)) return jsonResponse(400, { reason: "bad_token" });
  if (!hasKV(env)) return jsonResponse(404, { reason: "not_found" });

  const kv = env.SEANCE_KV;
  let shared, pending;
  try {
    shared = await readRecord(kv, "share:" + id);
    pending = await readRecord(kv, "share-pending:" + id);
  } catch {
    return jsonResponse(503, { reason: "unavailable" });
  }
  // Only the séance's own visitor (pending still alive) may ask for more.
  if (!pending) return jsonResponse(404, { reason: "not_found" });
  // A share link is not enough: the token must match. Checked before any cap slot or model call.
  if (!(await ownerTokenMatches(ownerToken, pending.ownerHash))) return jsonResponse(403, { reason: "forbidden" });
  // A /api/share racing an earlier /api/more can leave either copy ahead; take the longer one.
  const record = shared && shared.answers.length > pending.answers.length ? shared : pending;

  const spoken = new Set(record.answers.map((a) => a.philosopher));
  const left = ROSTER_IDS.filter((pid) => !spoken.has(pid));
  if (!left.length) return jsonResponse(409, { reason: "none_left" });

  const apiKey = env.GEMINI_API_KEY || env.SEANCE_LLM_KEY;
  if (!apiKey) return jsonResponse(503, { reason: "unconfigured" });
  if (!(await takeCapSlots(env, dailyCap(env), SLOTS_PER_MORE))) {
    return jsonResponse(429, { reason: "cap" });
  }

  const lang = record.lang === "ko" ? "ko" : "en";
  const p = BY_ID.get(left[Math.floor(Math.random() * left.length)]);
  // Same prior as /api/seance: table (English) names, every answer so far.
  const prior = record.answers.map((a) => ({ name: BY_ID.get(a.philosopher)?.name || a.philosopher, answer: a.answer }));
  const prev = BY_ID.get(record.answers[record.answers.length - 1]?.philosopher);
  const result = await askPhilosopher(p, record.worry, prior, env, apiKey, lang);
  const answer = toAnswerCard(p, result, prev, lang);

  // ownerHash lives in pending only; the shared copy never carries it.
  const grown = withoutOwner({ ...record, answers: [...record.answers, answer] });
  const updatedPending = JSON.stringify({ ...grown, ownerHash: pending.ownerHash });
  const updatedShared = JSON.stringify(grown);
  try {
    // Re-read right before writing: the séance may have been shared while the model was answering.
    const [sharedNow, pendingNow] = await Promise.all([kv.get("share:" + id), kv.get("share-pending:" + id)]);
    if (pendingNow) await kv.put("share-pending:" + id, updatedPending, { expirationTtl: PENDING_TTL });
    if (sharedNow) await kv.put("share:" + id, updatedShared);
  } catch {
    /* the answer is still shown; it just will not appear on a shared page */
  }
  return jsonResponse(200, { answer });
}

/* Anything that is not POST gets a plain 405. */
export function onRequest() {
  return jsonResponse(405, { reason: "method_not_allowed" });
}
