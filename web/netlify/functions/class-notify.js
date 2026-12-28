/* ─────────────────────────────────────────────────────────────
   Class: tells people about new questions and answers.

   The page calls this right after it saved something, with only the ids:
     POST { post }          a new question → the class Discord
     POST { post, reply }   an answer → a phone alert for whoever asked
     GET                    → { discord: is there a Discord to post to }

   Nothing the page says is trusted. The sign-in is checked, the words are
   read from the database, and only the person who wrote a thing can have
   it sent, once (classAuthors/{id}.told), within ten minutes. A hidden
   name goes out as "Someone".

   Uses reminder.js's sender and its FIREBASE_SERVICE_ACCOUNT. Discord
   needs CLASS_DISCORD_WEBHOOK in Netlify's environment variables; without
   it everything else still works.
   ───────────────────────────────────────────────────────────── */
const crypto = require("crypto")
const { accessToken, api, queryEq, pushTo, plain } = require("./reminder.js")._internals

const PROJECT_ID = process.env.FIREBASE_PROJECT_ID || "tas-samtabsam"
const CERTS = "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com"
const SITE = () => process.env.URL || "https://tas-33.netlify.app"
const FRESH = 10 * 60 * 1000
const hook = () => { const u = process.env.CLASS_DISCORD_WEBHOOK || ""; return /^https:\/\/(\w+\.)?discord(app)?\.com\/api\/webhooks\//.test(u) ? u : "" }
const say = (statusCode, body) => ({ statusCode, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }, body: JSON.stringify(body) })
const cut = (s, n) => { const a = [...String(s || "")]; return a.length > n ? a.slice(0, n - 1).join("") + "…" : a.join("") }

/** The uid inside a Firebase sign-in token, or null when it isn't a real one. */
async function whoIs(header) {
  try {
    const [h, p, s] = String(header || "").replace(/^Bearer /, "").split(".")
    const head = JSON.parse(Buffer.from(h, "base64url")), body = JSON.parse(Buffer.from(p, "base64url")), now = Date.now() / 1000
    if (head.alg !== "RS256" || body.aud !== PROJECT_ID || body.iss !== "https://securetoken.google.com/" + PROJECT_ID || !(body.exp > now) || !body.sub) return null
    const certs = await (await fetch(CERTS)).json()
    if (!Object.hasOwn(certs, head.kid)) return null
    return crypto.createVerify("RSA-SHA256").update(h + "." + p).verify(crypto.createPublicKey(certs[head.kid]), Buffer.from(s, "base64url")) ? body.sub : null
  } catch (e) { return null }
}

function discordMessage(post, name) {
  const quiet = s => String(s).replace(/[*_`~|\\]/g, "\\$&").replace(/\s+/g, " ")
  return {
    content: `❓ **${quiet(name)}** asked${post.taskName ? ` about **${quiet(cut(post.taskName, 120))}**` : ""}\n${cut(post.text, 1000).split("\n").map(l => "> " + l).join("\n")}\n<${SITE()}/class.html?post=${post.id}>`,
    allowed_mentions: { parse: [] },   // @everyone in a question stays plain text
  }
}

async function run(uid, { post: id, reply: rid, discord }) {
  const token = await accessToken(), key = rid ? `${id}_${rid}` : id
  const read = async p => { const d = await api(token, p); return d && { ...plain(d.fields), id: d.name.split("/").pop(), v: d.updateTime } }
  const [author, post, reply] = await Promise.all([read("/classAuthors/" + key), read("/classPosts/" + id), rid ? read(`/classPosts/${id}/replies/${rid}`) : null])
  if (!author || !post || (rid && !reply) || author.uid !== uid) return say(403, { error: "not yours" })
  if (author.told || Date.now() - Date.parse((reply || post).at) > FRESH) return say(200, { sent: 0 })
  // Claimed before sending. If two calls race, the second one's version is old and this throws
  const q = new URLSearchParams({ "updateMask.fieldPaths": "told", "currentDocument.updateTime": author.v })
  try { await api(token, `/classAuthors/${key}?${q}`, { method: "PATCH", body: JSON.stringify({ fields: { told: { booleanValue: true } } }) }) }
  catch (e) { return say(200, { sent: 0 }) }

  if (!rid) {
    if (post.kind !== "q" || !discord || !hook()) return say(200, { sent: 0 })
    const name = post.hid ? "Someone" : (await read("/classProfiles/" + uid))?.name || "Someone"
    const r = await fetch(hook(), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(discordMessage(post, name)) })
    if (!r.ok) console.warn("Discord said", r.status)
    return say(200, { sent: r.ok ? 1 : 0 })
  }
  const asker = (await read("/classAuthors/" + id))?.uid
  if (!asker || asker === uid || (await read("/notifyPrefs/" + asker))?.on !== true) return say(200, { sent: 0 })
  let sent = 0
  for (const t of await queryEq(token, "fcmTokens", "uid", asker)) {
    const r = await pushTo(token, t.id, post.kind === "q" ? "Someone answered your question" : "Someone replied to your post", cut(reply.text, 120), "tas-class-" + id, `${SITE()}/class.html?post=${id}`)
    if (r === "dead") await api(token, "/fcmTokens/" + encodeURIComponent(t.id), { method: "DELETE" }).catch(() => {})
    else if (r) sent++
  }
  return say(200, { sent })
}

exports.handler = async event => {
  if (event.httpMethod === "GET") return say(200, { discord: !!hook() })
  if (event.httpMethod !== "POST") return say(405, { error: "POST only" })
  let body
  try { body = JSON.parse(event.body) } catch (e) {}
  const ok = v => typeof v === "string" && /^[A-Za-z0-9]{8,40}$/.test(v)
  if (!body || !ok(body.post) || (body.reply !== undefined && !ok(body.reply))) return say(400, { error: "bad ids" })
  const uid = await whoIs(event.headers?.authorization)
  if (!uid) return say(401, { error: "sign in" })
  try { return await run(uid, body) }
  catch (e) { console.error("Class alert failed:", e.message); return say(500, { error: "failed" }) }
}
exports._internals = { whoIs, discordMessage }
