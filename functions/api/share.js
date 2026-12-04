/* /api/share — POST { id } -> { url: "/s/<id>" }.
 * Only publishes a séance the server itself generated (kept as share-pending:<id>
 * for an hour by /api/seance); the visitor cannot post arbitrary text.
 */
import { SHARE_ID_RE, hasKV, jsonResponse, readRecord, withoutOwner } from "../_lib/seance-core.js";

export async function onRequestPost({ request, env }) {
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse(400, { reason: "bad_body" });
  }
  const id = typeof body?.id === "string" ? body.id : "";
  if (!SHARE_ID_RE.test(id)) return jsonResponse(400, { reason: "bad_id" });
  if (!hasKV(env)) return jsonResponse(404, { reason: "not_found" });

  const kv = env.SEANCE_KV;
  const url = "/s/" + id;
  try {
    if (await kv.get("share:" + id)) return jsonResponse(200, { url }); // idempotent
    const pending = await readRecord(kv, "share-pending:" + id);
    if (!pending) return jsonResponse(404, { reason: "not_found" });
    // permanent: no expiry; ownerHash stays in pending only
    await kv.put("share:" + id, JSON.stringify(withoutOwner(pending)));
    return jsonResponse(200, { url });
  } catch {
    return jsonResponse(503, { reason: "unavailable" });
  }
}

/* Anything that is not POST gets a plain 405. */
export function onRequest() {
  return jsonResponse(405, { reason: "method_not_allowed" });
}
