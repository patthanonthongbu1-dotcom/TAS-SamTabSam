/* ─────────────────────────────────────────────────────────────
   Daily "due today / tomorrow" reminder — a scheduled function.

   The calendar has always been able to raise this notification, but
   only from an open tab (sendDueReminders() runs on a setInterval), so
   the one evening you forget to open the app is the one evening it says
   nothing. Installing the site as an app doesn't change that: a PWA is
   still only running while it is open.

   This was written as a Firebase Cloud Function first, which turned out
   to need the Blaze plan. It lives here instead — Netlify already runs
   the short-link redirect, and scheduled functions come with the same
   free plan. Cron lives in netlify.toml, not in the code.

   Zero dependencies, like redirect.js next door: a service-account JWT
   signed with node's own crypto, exchanged for an access token, then
   plain REST against Firestore and FCM. That keeps this directory free
   of a package.json and an install step, and keeps a 50 MB SDK out of a
   function that runs every quarter hour.

   Needs one secret, FIREBASE_SERVICE_ACCOUNT — the JSON from Firebase
   console → Project settings → Service accounts → Generate new private
   key, pasted into Netlify → Site configuration → Environment variables
   (raw JSON or base64, either is accepted below). It is needed because
   fcmTokens is `read: if false` and the per-user docs are owner-only;
   there is no lighter credential since FCM's legacy server key was
   retired in 2024.
   ───────────────────────────────────────────────────────────── */

const crypto = require("crypto")

const PROJECT_ID = process.env.FIREBASE_PROJECT_ID || "tas-samtabsam"
const DB = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`
const FCM = `https://fcm.googleapis.com/v1/projects/${PROJECT_ID}/messages:send`

// How long after the chosen time a run will still send. The cron in
// netlify.toml ticks every 15 minutes; four ticks of slack means one late
// or dropped run no longer costs somebody their reminder for the day —
// lastSent is what stops the later ticks sending it again.
const CATCHUP_MINUTES = 60
const DEFAULT_TZ = "Asia/Bangkok"

/* ── Auth ─────────────────────────────────────────────────────
   A service-account JWT exchanged for an access token. Two scopes:
   Firestore to read who wants what, messaging to actually send. */

function serviceAccount() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT
  if (!raw) throw new Error("FIREBASE_SERVICE_ACCOUNT is not set")
  const text = raw.trim().startsWith("{")
    ? raw
    : Buffer.from(raw, "base64").toString("utf8")   // base64 is easier to paste
  const sa = JSON.parse(text)
  if (!sa.client_email || !sa.private_key) throw new Error("Service account JSON is missing client_email/private_key")
  return sa
}

const b64url = (b) => Buffer.from(b).toString("base64url")

async function accessToken() {
  const sa = serviceAccount()
  const now = Math.floor(Date.now() / 1000)
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }))
  const claim = b64url(JSON.stringify({
    iss: sa.client_email,
    scope: [
      "https://www.googleapis.com/auth/datastore",
      "https://www.googleapis.com/auth/firebase.messaging",
    ].join(" "),
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  }))
  const sig = crypto.createSign("RSA-SHA256").update(`${header}.${claim}`).sign(sa.private_key)
  const jwt = `${header}.${claim}.${b64url(sig)}`

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    }),
  })
  const body = await res.json()
  if (!res.ok) throw new Error("Token exchange failed: " + JSON.stringify(body))
  return body.access_token
}

/* ── Firestore REST ───────────────────────────────────────────
   The REST API hands back typed values ({stringValue}, {mapValue}…);
   `plain` turns a document into the shape the rest of this file — and
   the calendar — actually thinks in. */

function plain(fields) {
  const out = {}
  for (const [k, v] of Object.entries(fields || {})) out[k] = value(v)
  return out
}

function value(v) {
  if (!v || typeof v !== "object") return null
  if ("stringValue" in v) return v.stringValue
  if ("booleanValue" in v) return v.booleanValue
  if ("integerValue" in v) return Number(v.integerValue)
  if ("doubleValue" in v) return v.doubleValue
  if ("timestampValue" in v) return v.timestampValue
  if ("nullValue" in v) return null
  if ("mapValue" in v) return plain(v.mapValue.fields)
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(value)
  return null
}

async function api(token, path, init = {}) {
  const res = await fetch(path.startsWith("http") ? path : DB + path, {
    ...init,
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json", ...(init.headers || {}) },
  })
  if (!res.ok && res.status !== 404) {
    throw new Error(`${init.method || "GET"} ${path} → ${res.status} ${await res.text()}`)
  }
  return res.status === 404 ? null : res.json()
}

/** Every document in a collection, following pageToken. */
async function listAll(token, collection) {
  const out = []
  let pageToken = ""
  do {
    const url = `${DB}/${collection}?pageSize=300${pageToken ? "&pageToken=" + pageToken : ""}`
    const page = await api(token, url)
    if (!page) break
    for (const d of page.documents || [])
      out.push({ id: d.name.split("/").pop(), ...plain(d.fields) })
    pageToken = page.nextPageToken || ""
  } while (pageToken)
  return out
}

/** One equality filter, run against a top-level collection. */
async function queryEq(token, collection, field, value) {
  const body = {
    structuredQuery: {
      from: [{ collectionId: collection }],
      where: {
        fieldFilter: {
          field: { fieldPath: field },
          op: "EQUAL",
          value: typeof value === "boolean" ? { booleanValue: value } : { stringValue: String(value) },
        },
      },
      limit: 500,
    },
  }
  const res = await api(token, `${DB}:runQuery`, { method: "POST", body: JSON.stringify(body) })
  return (res || [])
    .filter(r => r.document)
    .map(r => ({ id: r.document.name.split("/").pop(), ...plain(r.document.fields) }))
}

/* ── Dates, in the reader's own zone ──────────────────────────
   Identical to the versions in functions/index.js, and covered by the
   same assertions: getting a timezone wrong here is the sort of bug
   that only shows up at 1am. */

function minutesInZone(date, timeZone) {
  const p = new Intl.DateTimeFormat("en-GB", {
    timeZone, hour: "2-digit", minute: "2-digit", hour12: false,
  }).formatToParts(date)
  const get = (t) => Number(p.find(x => x.type === t).value)
  return get("hour") * 60 + get("minute")
}

function dateInZone(date, timeZone) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
  }).format(date)
}

/* Whole days from today to `iso`, in the user's zone. Both sides go
   through Date.UTC so the subtraction is calendar days and can't be
   knocked off by an hour of daylight saving. */
function daysUntil(iso, timeZone, now) {
  const [ty, tm, td] = dateInZone(now, timeZone).split("-").map(Number)
  const [y, m, d] = String(iso).slice(0, 10).split("-").map(Number)
  if (!y || !m || !d) return NaN
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(ty, tm - 1, td)) / 86400000)
}

/* The calendar day, in the reader's zone, that the reminder time `past`
   minutes ago belonged to. */
function reminderDay(now, past, timeZone) {
  return dateInZone(new Date(now.getTime() - past * 60000), timeZone)
}

const THAI_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.",
  "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."]

/* ── Sending ──────────────────────────────────────────────────
   FCM's v1 REST API takes one token per request — the SDK's
   "multicast" is a loop like this one. A token the server reports as
   dead is deleted, so the list stays clean. */

async function pushTo(token, fcmToken, title, body, tag, link = "/calendar.html") {
  const res = await fetch(FCM, {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({
      message: {
        token: fcmToken,
        webpush: {
          notification: { title, body, icon: "TASLogo.png", tag },
          fcm_options: { link },
        },
      },
    }),
  })
  if (res.ok) return true
  const err = await res.text()
  // 404 UNREGISTERED / 400 INVALID_ARGUMENT mean the token is finished
  if (res.status === 404 || res.status === 400) return "dead"
  console.warn("FCM send failed:", res.status, err)
  return false
}

/* ── New homework ─────────────────────────────────────────────
   Besides the daily reminder, each run looks for class tasks posted since
   the last one it announced (notifyState/newHomework.lastStamp). A Publish
   from the formatter writes several tasks a few seconds apart, so the push
   waits until the newest is SETTLE_MS old: one Publish, one notification.
   The very first run only records where things stand, so turning this on
   doesn't announce every task ever posted. */
const SETTLE_MS = 3 * 60 * 1000

function pickNewHomework(tasks, lastStamp, now, settle = SETTLE_MS) {
  const counts = t => t && !t.daily && t.type !== "prediction" &&
    (t.type !== "marker" || t.markerType === "quiz" || t.markerType === "exam")
  const stamp = t => Number(t.createdAt) || 0
  if (lastStamp === null || lastStamp === undefined || !Number.isFinite(Number(lastStamp))) {
    return { seed: true, ready: false, list: [], newest: (tasks || []).reduce((m, t) => Math.max(m, stamp(t)), 0) }
  }
  const list = (tasks || []).filter(t => counts(t) && stamp(t) > Number(lastStamp))
    .sort((a, b) => stamp(a) - stamp(b))
  const newest = list.reduce((m, t) => Math.max(m, stamp(t)), Number(lastStamp))
  return { seed: false, list, newest, ready: list.length > 0 && now - newest >= settle }
}

function newHomeworkMessage(list) {
  const title = `📚 ${list.length} new homework`
  const lines = list.slice(0, 3).map(t => `${t.subject ? t.subject + ": " : ""}${t.name || ""}`.slice(0, 80))
  return { title, body: lines.join("\n") + (list.length > 3 ? "\n…" : "") }
}

async function announceNewHomework(token, shared, prefs, now) {
  const state = await api(token, "/notifyState/newHomework")
  const last = state ? plain(state.fields).lastStamp : null
  const pick = pickNewHomework(shared, last, now.getTime())
  if (!pick.seed && !pick.ready) return 0
  let sent = 0
  if (pick.ready) {
    const { title, body } = newHomeworkMessage(pick.list)
    for (const pref of prefs) {
      if (pref.newHw === false) continue
      const tokens = (await queryEq(token, "fcmTokens", "uid", pref.id)).map(t => t.id)
      for (const fcmToken of tokens) {
        const r = await pushTo(token, fcmToken, title, body, "tas-new-" + pick.newest, "/today.html")
        if (r === "dead") await api(token, `/fcmTokens/${encodeURIComponent(fcmToken)}`, { method: "DELETE" }).catch(() => {})
        else if (r) sent++
      }
    }
  }
  await api(token, "/notifyState/newHomework?updateMask.fieldPaths=lastStamp", {
    method: "PATCH", body: JSON.stringify({ fields: { lastStamp: { integerValue: String(pick.newest) } } }) })
  return sent
}

/* ── "Your day is running late" ───────────────────────────────
   Blocks v2: today's plan (dayPlans/{uid}/days/{date}) read against the
   clock in the reader's zone. A push goes out only when the day gets
   *worse* — green → yellow, or anything → red — never while it stays
   where it was. The last level sent is kept in notifyPrefs.dayAlertSent,
   lowered too when the day recovers, so a day that slips again is told
   again.

   ponytail: schedule + caution are copied from web/tas-blocks-state.js,
   since a CommonJS function can't import that ES module without a
   bundler step. reminder.test.mjs runs both on the same days and fails
   if they ever disagree — change them together. */

const RANK = { green: 0, yellow: 1, red: 2 }
const SPARE_MIN = 30
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/
const toMin = s => HHMM.test(s || "") ? Number(s.slice(0, 2)) * 60 + Number(s.slice(3)) : NaN
const fmtMin = m => { const w = ((Math.round(m) % 1440) + 1440) % 1440; return String(Math.floor(w / 60)).padStart(2, "0") + ":" + String(w % 60).padStart(2, "0") }

function schedule(day, nowMin, bed) {
  const blocks = (day.blocks || []).filter(b => b && typeof b.text === "string")
    .map(b => ({ ...b, mins: Math.min(480, Math.max(5, Math.round((Number(b.mins) || 30) / 5) * 5)), done: b.done === true }))
  const fixed = blocks.filter(b => HHMM.test(b.fixedAt || ""))
    .map(b => ({ id: b.id, at: toMin(b.fixedAt), end: toMin(b.fixedAt) + b.mins })).sort((x, y) => x.at - y.at)
  const fit = (from, mins) => { let at = from; for (const f of fixed) if (at < f.end && at + mins > f.at) at = f.end; return at }
  const slots = new Map(fixed.map(f => [f.id, f]))
  let cursor = HHMM.test(day.start || "") ? toMin(day.start) : 540
  let shifted = nowMin == null
  for (const b of blocks) {
    if (HHMM.test(b.fixedAt || "")) continue
    let at = fit(cursor, b.mins)
    if (!shifted && !b.done) { shifted = true; if (at + b.mins <= nowMin) at = fit(nowMin, b.mins) }
    slots.set(b.id, { at, end: at + b.mins })
    cursor = at + b.mins
  }
  return blocks.map(b => ({ ...b, ...slots.get(b.id), over: slots.get(b.id).end > bed }))
}

function caution(sched, bed) {
  const left = sched.filter(b => !b.done)
  if (!left.length) return { level: "green", finish: null, spare: null, over: 0 }
  const finish = Math.max(...left.map(b => b.end))
  const over = Math.max(0, finish - bed)
  return { level: over > 0 ? "red" : bed - finish < SPARE_MIN ? "yellow" : "green", finish, spare: bed - finish, over }
}

const dur = m => { const h = Math.floor(m / 60), r = m % 60; return h ? (r ? `${h}h ${r}m` : `${h}h`) : `${r}m` }

/* The words, shared with calendar.html's in-page check so a phone shows
   the same notification whichever raised it. */
function dayAlertText(c, bedHHMM) {
  return c.level === "red"
    ? { title: `🔴 Today runs ${dur(c.over)} past bedtime`, body: `Bedtime is ${bedHHMM}. Open TAS to push a block to tomorrow or shrink some.` }
    : { title: "🟡 Today's getting tight", body: `${dur(Math.max(0, c.spare))} to spare before bed (${bedHHMM}).` }
}

async function dayAlert(token, pref, now) {
  if (pref.dayAlertOn === false) return false
  const uid = pref.id
  const tz = pref.tz || DEFAULT_TZ
  const today = dateInZone(now, tz)
  const docu = await api(token, `/dayPlans/${uid}/days/${today}`)
  const sent = pref.dayAlertSent && pref.dayAlertSent.day === today ? pref.dayAlertSent.level : "green"
  let level = "green", c = null, bed = 0
  if (docu) {
    const day = plain(docu.fields)
    bed = toMin(day.bedtime) || toMin(pref.bedtime) || 23 * 60
    c = caution(schedule(day, minutesInZone(now, tz), bed), bed)
    level = c.level
  }
  if (level === sent) return false
  if (RANK[level] > RANK[sent]) {
    const { title, body } = dayAlertText(c, fmtMin(bed))
    const tokens = (await queryEq(token, "fcmTokens", "uid", uid)).map(t => t.id)
    for (const fcmToken of tokens) {
      const r = await pushTo(token, fcmToken, title, body, `tas-day-${today}-${level}`)
      if (r === "dead") await api(token, `/fcmTokens/${encodeURIComponent(fcmToken)}`, { method: "DELETE" }).catch(() => {})
    }
  }
  await api(token, `/notifyPrefs/${uid}?updateMask.fieldPaths=dayAlertSent`, { method: "PATCH", body: JSON.stringify({
    fields: { dayAlertSent: { mapValue: { fields: { day: { stringValue: today }, level: { stringValue: level } } } } } }) })
  return RANK[level] > RANK[sent]
}

/* ── The run ─────────────────────────────────────────────────── */

exports.handler = async () => {
  const now = new Date()
  let token
  try {
    token = await accessToken()
  } catch (e) {
    console.error("Auth failed:", e.message)
    return { statusCode: 500, body: "auth failed" }
  }

  let notified = 0, skipped = 0, newPushes = 0, dayAlerts = 0
  try {
    const prefs = await queryEq(token, "notifyPrefs", "on", true)

    // The shared board is the same for everyone — read it once.
    const shared = await listAll(token, "tasks")

    // New homework first: its own push, its own bookkeeping. A failure here
    // must not cost anyone their daily reminder.
    try { newPushes = await announceNewHomework(token, shared, prefs, now) }
    catch (e) { console.error("New-homework push failed:", e) }

    if (!prefs.length) return { statusCode: 200, body: "nobody has reminders on" }

    for (const pref of prefs) {
      const uid = pref.id
      const tz = pref.tz || DEFAULT_TZ
      // Every run, whatever the reminder time; a failure here must never
      // cost anyone their due-soon reminder below.
      try { if (await dayAlert(token, pref, now)) dayAlerts++ }
      catch (e) { console.warn("Day alert failed for one user:", e.message) }

      const [hh, mm] = String(pref.time || "18:00").split(":").map(Number)
      if (!Number.isFinite(hh) || !Number.isFinite(mm)) continue
      const want = hh * 60 + mm
      const nowMin = minutesInZone(now, tz)
      /* How far past the chosen minute this run is, counted the short way
         round the clock. The modulo is what makes a late-night time work:
         23:50 is caught by the 00:00 run, and a plain `now >= want`
         comparison would put that at -1430 and silently never fire —
         so anyone picking a time in the last quarter hour of the day
         would simply never have been reminded. */
      const past = (nowMin - want + 1440) % 1440
      if (past >= CATCHUP_MINUTES) { skipped++; continue }

      const today = dateInZone(now, tz)
      // Stamped with the day the chosen time fell on, not the day this run
      // happens to land in: a 23:10 reminder is inside the window at both
      // 23:15 and 00:00, and stamping "now" would send it at each.
      const sentFor = reminderDay(now, past, tz)
      if (pref.lastSent === sentFor) { skipped++; continue }   // already told them

      const [mine, doneDoc] = await Promise.all([
        listAll(token, `userTasks/${uid}/tasks`),
        api(token, `/userDone/${uid}`),
      ])
      const done = (doneDoc && plain(doneDoc.fields).done) || {}
      // Subjects this person has asked not to be reminded about
      const muted = Array.isArray(pref.muted) ? pref.muted : []

      // Markers are events rather than work, and a prediction is a guess.
      const due = [...shared, ...mine].filter(t => {
        if (!t || !t.end || t.type === "marker" || t.type === "prediction") return false
        if (done[t.id] || muted.includes(t.subject)) return false
        const dl = daysUntil(t.end, tz, now)
        return dl >= 0 && dl <= 1
      })

      // Stamp the day either way: with nothing to say, the next run
      // would otherwise look at the same empty list all over again.
      const stamp = () => api(token,
        `/notifyPrefs/${uid}?updateMask.fieldPaths=lastSent`,
        { method: "PATCH", body: JSON.stringify({ fields: { lastSent: { stringValue: sentFor } } }) })

      if (!due.length) { await stamp(); continue }

      const lines = due.slice(0, 4).map(t =>
        `${t.name} — ${daysUntil(t.end, tz, now) === 0 ? "due today" : "due tomorrow"}`)
      const title = `⏰ ${due.length} task${due.length === 1 ? "" : "s"} due soon`
      const body = lines.join("\n") + (due.length > 4 ? "\n…" : "")

      const tokens = (await queryEq(token, "fcmTokens", "uid", uid)).map(t => t.id)
      if (!tokens.length) { await stamp(); continue }

      // The same tag calendar.html uses, so a device that also raised the
      // local fallback shows one notification rather than two.
      const tag = "tas-due-" + today
      for (const fcmToken of tokens) {
        const r = await pushTo(token, fcmToken, title, body, tag)
        if (r === "dead") {
          await api(token, `/fcmTokens/${encodeURIComponent(fcmToken)}`, { method: "DELETE" })
            .catch(() => {})
        }
      }
      await stamp()
      notified++
    }
  } catch (e) {
    console.error("Reminder run failed:", e)
    return { statusCode: 500, body: String(e.message || e) }
  }

  const msg = `notified ${notified}, skipped ${skipped}, new-homework pushes ${newPushes}, day alerts ${dayAlerts}`
  console.log("Daily reminder:", msg)
  return { statusCode: 200, body: msg }
}

// Exported for the offline tests, and for class-notify.js next door.
exports._internals = { accessToken, api, queryEq, pushTo, minutesInZone, dateInZone, daysUntil, reminderDay, plain, value, THAI_MONTHS, pickNewHomework, newHomeworkMessage, schedule, caution, dayAlertText }
