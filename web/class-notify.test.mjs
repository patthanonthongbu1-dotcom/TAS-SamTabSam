import { test } from "node:test"
import assert from "node:assert/strict"
import crypto from "node:crypto"
import { createRequire } from "node:module"

// Everything outside is faked: Google, Firestore, FCM and Discord. Nothing real is sent.
const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs8", format: "pem" } })
process.env.FIREBASE_SERVICE_ACCOUNT = JSON.stringify({ client_email: "x@y.z", private_key: privateKey })
process.env.CLASS_DISCORD_WEBHOOK = "https://discord.com/api/webhooks/1/fake"
const { handler } = createRequire(import.meta.url)("./netlify/functions/class-notify.js")

const b = o => Buffer.from(JSON.stringify(o)).toString("base64url")
const sign = (sub, o = {}, key = privateKey) => { const m = b({ alg: "RS256", kid: "k" }) + "." + b({ sub, aud: "tas-samtabsam", iss: "https://securetoken.google.com/tas-samtabsam", exp: Date.now() / 1000 + 60, ...o }); return "Bearer " + m + "." + crypto.createSign("RSA-SHA256").update(m).sign(key).toString("base64url") }
const enc = v => typeof v === "boolean" ? { booleanValue: v } : v instanceof Date ? { timestampValue: v.toISOString() } : { stringValue: v }
let db, sent
const now = () => new Date(), Q = "question1", R = "reply0001"
function reset(o = {}) {
  sent = []
  db = {
    ["classPosts/" + Q]: { kind: "q", text: "Page 7? @everyone", hid: false, at: now(), taskName: "Radicals", ...o },
    ["classAuthors/" + Q]: { uid: "ploy" }, "classProfiles/ploy": { name: "Ploy" },
    [`classPosts/${Q}/replies/${R}`]: { text: "Yes", at: now() }, [`classAuthors/${Q}_${R}`]: { uid: "mint" },
    "notifyPrefs/ploy": { on: true },
  }
}
const json = (o, status = 200) => ({ ok: status < 300, status, json: async () => o, text: async () => JSON.stringify(o) })
globalThis.fetch = async (url, init = {}) => {
  url = String(url)
  if (url.includes("robot/v1")) return json({ k: publicKey })
  if (url.includes("oauth2")) return json({ access_token: "t" })
  if (url.includes("discord.com")) { sent.push(["discord", JSON.parse(init.body)]); return json({}) }
  if (url.includes("fcm.googleapis")) { sent.push(["push", JSON.parse(init.body).message]); return json({}) }
  if (url.endsWith(":runQuery")) return json([{ document: { name: "a/tok1", fields: {} } }])
  const u = new URL(url), p = u.pathname.split("/documents/")[1]
  if (init.method === "PATCH") { if (!u.searchParams.get("currentDocument.updateTime")) throw new Error("no guard"); db[p].told = true; return json({}) }
  return db[p] ? json({ name: "x/" + p, updateTime: "v1", fields: Object.fromEntries(Object.entries(db[p]).map(([k, v]) => [k, enc(v)])) }) : json({}, 404)
}
const post = (body, auth) => handler({ httpMethod: "POST", headers: { authorization: auth }, body: JSON.stringify(body) })

test("a question goes to Discord once, and can't ping anyone", async () => {
  reset()
  assert.equal((await post({ post: Q, discord: true }, sign("ploy"))).statusCode, 200)
  await post({ post: Q, discord: true }, sign("ploy"))
  assert.equal(sent.length, 1)
  assert.match(sent[0][1].content, /\*\*Ploy\*\* asked about \*\*Radicals\*\*\n> Page 7/)
  assert.deepEqual(sent[0][1].allowed_mentions, { parse: [] })
})
test("a hidden name never leaves", async () => {
  reset({ hid: true })
  await post({ post: Q, discord: true }, sign("ploy"))
  assert.match(sent[0][1].content, /\*\*Someone\*\*/); assert.doesNotMatch(JSON.stringify(sent), /ploy/i)
})
test("an answer tells whoever asked, without naming who answered", async () => {
  reset()
  await post({ post: Q, reply: R }, sign("mint"))
  assert.equal(sent.length, 1); assert.equal(sent[0][1].token, "tok1")
  assert.match(sent[0][1].webpush.fcm_options.link, /class\.html\?post=question1$/); assert.doesNotMatch(JSON.stringify(sent), /mint/i)
})
test("nobody is told about their own answer, or with alerts off", async () => {
  reset(); db[`classAuthors/${Q}_${R}`].uid = "ploy"; await post({ post: Q, reply: R }, sign("ploy"))
  reset(); db["notifyPrefs/ploy"].on = false; await post({ post: Q, reply: R }, sign("mint"))
  assert.equal(sent.length, 0)
})
test("nothing goes out for strangers, fakes, old posts or someone else's", async () => {
  const other = crypto.generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } }).privateKey
  reset()
  for (const [auth, code] of [[undefined, 401], [sign("ploy", {}, other), 401], [sign("ploy", { exp: 1 }), 401], [sign("ploy", { aud: "x" }), 401], [sign("mint"), 403]])
    assert.equal((await post({ post: Q, discord: true }, auth)).statusCode, code)
  assert.equal((await post({ post: "../x" }, sign("ploy"))).statusCode, 400)
  await post({ post: Q }, sign("ploy"))   // the page didn't say it goes to Discord
  reset({ at: new Date(Date.now() - 36e5) }); await post({ post: Q, discord: true }, sign("ploy"))
  reset({ kind: "p" }); await post({ post: Q, discord: true }, sign("ploy"))
  assert.equal(sent.length, 0)
})
