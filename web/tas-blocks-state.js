/* ─────────────────────────────────────────────────────────────
   TAS Blocks — the arithmetic.

   A day plan is { start?, bedtime?, blocks }. Each block has a
   length; a block with `fixedAt` sits at that time, the rest flow
   in array order around it. Everything here takes plain values and
   returns new ones, with no DOM and no Firestore, so it can be
   tested on its own — the same split as tas-todo-state.js.

   v1 days (before 2026-12) had no lengths, only a morning /
   afternoon / evening `part`. They are upgraded on read in
   sanitizeBlocks, so nothing needs migrating in the database.
   ───────────────────────────────────────────────────────────── */

export const PARTS = [
  { id: "morning",   label: "Morning" },
  { id: "afternoon", label: "Afternoon" },
  { id: "evening",   label: "Evening" }
]
export const CATS = [
  { id: "study",   label: "Study",     emoji: "📚" },
  { id: "project", label: "Project",   emoji: "🛠️" },
  { id: "rest",    label: "Rest",      emoji: "☕" },
  { id: "other",   label: "Other",     emoji: "📌" },
  { id: "free",    label: "Free time", emoji: "🌿" }
]
// Mirrors the 60-block cap in firestore.rules, so the page refuses before
// Firestore does and the error is one we can word ourselves.
export const MAX_BLOCKS = 60
export const MAX_TEXT = 200
export const MAX_NOTES = 1000
export const MAX_STEPS = 20
export const MIN_MINS = 5
export const MAX_MINS = 480
export const DEFAULT_MINS = 30
export const DEFAULT_START = "09:00"
export const DEFAULT_BED = "23:00"
// Finishing closer to bedtime than this turns the day yellow.
export const SPARE_MIN = 30

const PART_IDS = PARTS.map(p => p.id)
const CAT_IDS = CATS.map(c => c.id)
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/

/* A local calendar date as the doc id. Not toISOString(): that is UTC,
   and before 07:00 in Thailand it names yesterday. */
export function dayKey(d) {
  return d.getFullYear() + "-" +
    String(d.getMonth() + 1).padStart(2, "0") + "-" +
    String(d.getDate()).padStart(2, "0")
}
export function keyToDate(k) { return new Date(k + "T00:00:00") }
export function addDays(k, n) {
  const d = keyToDate(k)
  d.setDate(d.getDate() + n)
  return dayKey(d)
}

/* ── Clock maths: minutes since midnight ─────────────── */
export const isHHMM = s => typeof s === "string" && HHMM.test(s)
export const toMin = s => isHHMM(s) ? Number(s.slice(0, 2)) * 60 + Number(s.slice(3)) : NaN
// Past midnight wraps, so a block running to 00:30 reads "00:30", not "24:30"
export function fmtMin(m) {
  const w = ((Math.round(m) % 1440) + 1440) % 1440
  return String(Math.floor(w / 60)).padStart(2, "0") + ":" + String(w % 60).padStart(2, "0")
}
export function fmtDur(m) {
  const h = Math.floor(m / 60), r = m % 60
  return h ? (r ? `${h}h ${r}m` : `${h}h`) : `${r}m`
}
export const nowMinOf = d => d.getHours() * 60 + d.getMinutes()
const round5 = n => Math.round(n / 5) * 5
const clampMins = n => Math.min(MAX_MINS, Math.max(MIN_MINS, round5(n)))

/* Text typed as "Morning: math" — kept for Ideas, which used to land
   lines in a part. The prefix is simply dropped now that days are
   timed. */
export function parseEntry(raw, fallbackPart) {
  let text = String(raw ?? "").trim()
  let part = fallbackPart
  const m = text.match(/^(morning|afternoon|evening)\s*[:\-–]\s*(.+)$/i)
  if (m) { part = m[1].toLowerCase(); text = m[2].trim() }
  return { text: text.slice(0, MAX_TEXT), part }
}

const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7)

export function makeBlock({ text, mins = DEFAULT_MINS, emoji, subject, taskId, fixedAt, notes, steps, part, cat } = {}) {
  return cleanBlock({ id: newId(), text, mins, emoji, subject, taskId, fixedAt, notes, steps, part, cat, done: false })
}

const str = (v, max) => typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null

/* One block, cleaned: anything missing or wrong is dropped or defaulted,
   so the renderer never meets a NaN length or a time it can't place.
   null when there's no text — a block with no name isn't a block. */
function cleanBlock(b) {
  if (!b || typeof b !== "object") return null
  const text = str(b.text, MAX_TEXT)
  if (!text) return null
  const mins = Number(b.mins)
  const out = {
    id: typeof b.id === "string" && b.id ? b.id : newId(),
    text,
    mins: Number.isFinite(mins) && mins > 0 ? clampMins(mins) : DEFAULT_MINS,
    done: b.done === true
  }
  // Up to 8 code units covers any one emoji, flags and ZWJ families included
  const emoji = str(b.emoji, 8)
  if (emoji) out.emoji = emoji
  const subject = str(b.subject, 80)
  if (subject) out.subject = subject
  const notes = typeof b.notes === "string" && b.notes.trim() ? b.notes.slice(0, MAX_NOTES) : null
  if (notes) out.notes = notes
  if (Array.isArray(b.steps)) {
    const steps = b.steps.map(s => {
      const t = str(s?.t, MAX_TEXT)
      return t ? { id: typeof s.id === "string" && s.id ? s.id : newId(), t, done: s.done === true } : null
    }).filter(Boolean).slice(0, MAX_STEPS)
    if (steps.length) out.steps = steps
  }
  if (isHHMM(b.fixedAt)) out.fixedAt = b.fixedAt
  if (typeof b.taskId === "string" && b.taskId) out.taskId = b.taskId
  if (out.done && Number.isFinite(b.doneAt)) out.doneAt = b.doneAt
  if (CAT_IDS.includes(b.cat)) out.cat = b.cat
  if (PART_IDS.includes(b.part)) out.part = b.part
  return out
}

/* Reads are cleaned on the way in: a hand-edited doc, or one written by a
   newer client, can never hand the renderer something it can't draw.
   A v1 list (no block has a length yet) is put in part order — morning
   first — since its array order only meant order *within* a part, and
   each block gets its old category's emoji. */
export function sanitizeBlocks(raw) {
  if (!Array.isArray(raw)) return []
  const v1 = raw.length && raw.every(b => !b || !("mins" in b))
  let list = raw
  if (v1) {
    const rank = b => Math.max(0, PART_IDS.indexOf(b?.part))
    list = raw.map((b, i) => [b, i]).sort((x, y) => rank(x[0]) - rank(y[0]) || x[1] - y[1]).map(x => x[0])
  }
  return list.map(b => {
    const c = cleanBlock(b)
    if (c && v1) {
      if (!c.cat) c.cat = "other"
      if (!c.emoji) c.emoji = CATS.find(x => x.id === c.cat).emoji
    }
    return c
  }).filter(Boolean).slice(0, MAX_BLOCKS)
}

/* A whole day. Accepts the v1 shape (a bare array, as the device copy
   stored it) as well as { start, bedtime, blocks }. start and bedtime
   are kept only when they are real times, so a missing one means
   "the default", never "midnight". */
export function sanitizeDay(raw) {
  const src = Array.isArray(raw) ? { blocks: raw } : (raw && typeof raw === "object" ? raw : {})
  const out = { blocks: sanitizeBlocks(src.blocks) }
  if (isHHMM(src.start)) out.start = src.start
  if (isHHMM(src.bedtime)) out.bedtime = src.bedtime
  return out
}
export const emptyDay = () => ({ blocks: [] })
export const isEmptyDay = d => !d || !d.blocks || !d.blocks.length

/* ── v1 helpers, still used by the Designer until the Day View lands ── */
export const inPart = (blocks, part) => blocks.filter(b => (b.part || "morning") === part)

export function addBlock(blocks, block) {
  if (blocks.length >= MAX_BLOCKS) return blocks
  if (!block.part) return [...blocks, block]
  let at = -1
  blocks.forEach((b, i) => { if ((b.part || "morning") === block.part) at = i })
  if (at === -1) return [...blocks, block]
  return [...blocks.slice(0, at + 1), block, ...blocks.slice(at + 1)]
}

export function updateBlock(blocks, id, patch) {
  return blocks.map(b => {
    if (b.id !== id) return b
    const next = { ...b, ...patch }
    for (const k of ["taskId", "fixedAt", "emoji", "subject", "notes", "steps", "doneAt"])
      if (next[k] == null || next[k] === "") delete next[k]
    return next
  })
}

export const removeBlock = (blocks, id) => blocks.filter(b => b.id !== id)

export function moveBlock(blocks, id, part, beforeId) {
  const moving = blocks.find(b => b.id === id)
  if (!moving || beforeId === id) return blocks
  const rest = blocks.filter(b => b.id !== id)
  const placed = { ...moving, part }
  if (beforeId) {
    const i = rest.findIndex(b => b.id === beforeId)
    if (i !== -1) return [...rest.slice(0, i), placed, ...rest.slice(i)]
  }
  return addBlock(rest, placed)
}

/* Moves `id` to sit before `beforeId`, or to the end — the v2 reorder,
   where order is the whole day's order, not a part's. */
export function reorder(blocks, id, beforeId) {
  const moving = blocks.find(b => b.id === id)
  if (!moving || beforeId === id) return blocks
  const rest = blocks.filter(b => b.id !== id)
  const i = beforeId ? rest.findIndex(b => b.id === beforeId) : -1
  return i === -1 ? [...rest, moving] : [...rest.slice(0, i), moving, ...rest.slice(i)]
}

export function progress(blocks) {
  return { done: blocks.filter(b => b.done).length, total: blocks.length }
}

/* Copying a day adds to whatever is already planned for the target day
   rather than replacing it, and every copy starts unticked — steps too.
   Returns the target's new list and how many were actually copied (the
   cap can cut it short). */
export function copyInto(from, to) {
  let out = to
  let n = 0
  for (const b of from) {
    if (out.length >= MAX_BLOCKS) break
    const { id, done, doneAt, ...rest } = b
    out = addBlock(out, makeBlock({ ...rest, steps: rest.steps?.map(s => ({ t: s.t })) }))
    n++
  }
  return { blocks: out, copied: n }
}

export const isProtected = (blocks, part) => blocks.some(b => b.part === part && b.cat === "free")

/* How heavy a day is: the points of the tasks its blocks are linked to,
   each task counted once however many blocks it spans. */
export function dayLoad(blocks, pointsOf) {
  const ids = new Set(blocks.filter(b => b.taskId && b.cat !== "free").map(b => b.taskId))
  let n = 0
  for (const id of ids) n += Number(pointsOf(id)) || 0
  return n
}

/* A task dragged in gets a length from its points: 500 pts (Normal) is
   about 45 minutes. A first guess, one tap to change. */
export const minsForPoints = p => Math.min(180, Math.max(15, round5((Number(p) || 0) * 0.09)))

/* A quiz or exam is a one-date marker with no points, so its block is a
   revision session of a set length instead. Same rule as `counts` in
   tas-manage.js. Mirrored by make_block() in web/mcp/tas33_mcp_server.py. */
export const QUIZ_MINS = 45
export const isQuiz = t => !!t && t.type === "marker" && ["quiz", "exam"].includes(t.markerType)

/* The block a task becomes when it's dropped into a day. */
export function taskBlock(t, points) {
  const out = { taskId: t.id, subject: t.subject || undefined }
  if (isQuiz(t)) return { ...out, text: `Revise: ${t.name}`, mins: QUIZ_MINS, emoji: "📝" }
  return { ...out, text: t.name, mins: minsForPoints(points) }
}

/* ── The timeline ─────────────────────────────────────────
   Each block gets `at` and `end` in minutes since midnight. Fixed
   blocks sit at their time. Flexible ones follow array order from the
   day's start, each in the first gap long enough for it — a block is
   never split around a fixed one, it goes after.

   Given nowMin (today only), the first unfinished flexible block whose
   slot has already ended is moved to start now, and everything after
   it follows: that is "running late". A block whose slot contains now
   is in progress and stays put.

   `over` marks a block that ends past bedtime — the hard wall. */
export const startOf = day => toMin(day.start || DEFAULT_START)
export const bedOf = (day, fallback = DEFAULT_BED) => toMin(day.bedtime || fallback)

export function schedule(day, { nowMin = null, bed = bedOf(day) } = {}) {
  const blocks = day.blocks || []
  const fixed = blocks.filter(b => b.fixedAt)
    .map(b => ({ id: b.id, at: toMin(b.fixedAt), end: toMin(b.fixedAt) + b.mins }))
    .sort((x, y) => x.at - y.at)
  const fit = (from, mins) => {
    let at = from
    for (const f of fixed) if (at < f.end && at + mins > f.at) at = f.end
    return at
  }
  const slots = new Map(fixed.map(f => [f.id, f]))
  let cursor = startOf(day)
  let shifted = nowMin == null
  for (const b of blocks) {
    if (b.fixedAt) continue
    let at = fit(cursor, b.mins)
    if (!shifted && !b.done) {
      shifted = true
      if (at + b.mins <= nowMin) at = fit(nowMin, b.mins)
    }
    slots.set(b.id, { at, end: at + b.mins })
    cursor = at + b.mins
  }
  return blocks.map(b => {
    const s = slots.get(b.id)
    return { ...b, at: s.at, end: s.end, over: s.end > bed }
  })
}

/* Green, yellow or red, from the unfinished blocks only — a day where
   everything left fits with SPARE_MIN to spare is green. */
export function caution(sched, bed) {
  const left = sched.filter(b => !b.done)
  if (!left.length) return { level: "green", finish: null, spare: null, over: 0 }
  const finish = Math.max(...left.map(b => b.end))
  const over = Math.max(0, finish - bed)
  const level = over > 0 ? "red" : bed - finish < SPARE_MIN ? "yellow" : "green"
  return { level, finish, spare: bed - finish, over }
}

/* Which blocks to push to tomorrow so the rest fits before bed. Only
   unfinished, flexible blocks that haven't started; blocks with no task
   go first, then the ones whose task is due latest, then later in the
   day first. Re-schedules after each pick, so a gap held open by a
   fixed block is accounted for. Returns block ids, in the order picked. */
export function suggestPush(day, { nowMin = null, bed = bedOf(day), dueOf = () => null } = {}) {
  const red = d => caution(schedule(d, { nowMin, bed }), bed).level === "red"
  if (!red(day)) return []
  const sched = schedule(day, { nowMin, bed })
  const idx = new Map(day.blocks.map((b, i) => [b.id, i]))
  const due = b => (b.taskId && dueOf(b.taskId)) || "9999-99-99"
  const pool = sched
    .filter(b => !b.done && !b.fixedAt && (nowMin == null || b.at >= nowMin))
    .sort((x, y) => due(y).localeCompare(due(x)) || idx.get(y.id) - idx.get(x.id))
  const picked = []
  let cur = day
  for (const b of pool) {
    if (!red(cur)) break
    picked.push(b.id)
    cur = { ...cur, blocks: cur.blocks.filter(x => x.id !== b.id) }
  }
  return picked
}

/* How flexible blocks could shrink to get the day back under bedtime:
   each unfinished, unstarted, flexible block gives up time in proportion
   to what it can spare, never going below 15 minutes or half its length.
   Rounded up to 5 minutes. Nothing is applied — the caller previews the
   list and asks first. `after` is the caution the day would then have. */
export function shrinkPlan(day, { nowMin = null, bed = bedOf(day) } = {}) {
  const sched = schedule(day, { nowMin, bed })
  const over = caution(sched, bed).over
  if (!over) return { changes: [], after: caution(sched, bed) }
  const floorOf = m => Math.min(m, Math.max(15, Math.ceil(m / 2 / 5) * 5))
  const pool = sched.filter(b => !b.done && !b.fixedAt && (nowMin == null || b.at >= nowMin))
  const spare = pool.reduce((n, b) => n + b.mins - floorOf(b.mins), 0)
  const changes = []
  if (spare > 0) {
    const r = Math.min(1, over / spare)
    for (const b of pool) {
      const to = Math.max(floorOf(b.mins), b.mins - Math.ceil((b.mins - floorOf(b.mins)) * r / 5) * 5)
      if (to < b.mins) changes.push({ id: b.id, from: b.mins, to })
    }
  }
  const next = applyShrink(day, changes)
  return { changes, after: caution(schedule(next, { nowMin, bed }), bed) }
}
export function applyShrink(day, changes) {
  const to = new Map(changes.map(c => [c.id, c.to]))
  return { ...day, blocks: day.blocks.map(b => to.has(b.id) ? { ...b, mins: to.get(b.id) } : b) }
}

/* Would `block` fit before bed if appended to the day? Used to refuse an
   add that would land past the wall. */
export function fitsBeforeBed(day, block, opts = {}) {
  const sched = schedule({ ...day, blocks: [...day.blocks, block] }, opts)
  return !sched[sched.length - 1].over
}

/* ── Change lists ─────────────────────────────────────────
   Claude's proposals and templates are lists of operations, applied to
   whatever the day holds *when approved* — so an edit made after the
   proposal was written survives. An op naming a block that no longer
   exists is skipped and counted, so the review can say so.

     { op:"add", block, beforeId? }      { op:"update", id, patch }
     { op:"remove", id }                 { op:"tick", id, done }
     { op:"set_start", start }           { op:"set_bedtime", bedtime }
     { op:"replace", blocks }                                          */
const PATCHABLE = ["text", "emoji", "mins", "subject", "notes", "steps", "fixedAt", "taskId"]

export function applyOps(day, ops) {
  let d = sanitizeDay(day)
  let skipped = 0
  const has = id => d.blocks.some(b => b.id === id)
  for (const o of Array.isArray(ops) ? ops : []) {
    if (!o || typeof o !== "object") { skipped++; continue }
    if (o.op === "add") {
      const b = cleanBlock({ ...o.block, done: false, id: has(o.block?.id) ? null : o.block?.id })
      if (!b || d.blocks.length >= MAX_BLOCKS) { skipped++; continue }
      d = { ...d, blocks: [...d.blocks, b] }
      if (o.beforeId && has(o.beforeId)) d.blocks = reorder(d.blocks, b.id, o.beforeId)
    } else if (o.op === "update" && has(o.id)) {
      const patch = {}
      for (const k of PATCHABLE) if (o.patch && k in o.patch) patch[k] = o.patch[k]
      d.blocks = d.blocks.map(b => b.id === o.id ? (cleanBlock(updateBlock([b], b.id, patch)[0]) || b) : b)
    } else if (o.op === "remove" && has(o.id)) {
      d.blocks = removeBlock(d.blocks, o.id)
    } else if (o.op === "tick" && has(o.id)) {
      const done = o.done !== false
      d.blocks = d.blocks.map(b => b.id !== o.id ? b
        : done ? { ...b, done: true, doneAt: Number.isFinite(o.at) ? o.at : Date.now() }
        : (({ doneAt, ...rest }) => ({ ...rest, done: false }))(b))
    } else if (o.op === "set_start" && isHHMM(o.start)) {
      d = { ...d, start: o.start }
    } else if (o.op === "set_bedtime" && isHHMM(o.bedtime)) {
      d = { ...d, bedtime: o.bedtime }
    } else if (o.op === "replace" && Array.isArray(o.blocks)) {
      d = { ...d, blocks: o.blocks.map(b => cleanBlock({ ...b, done: false })).filter(Boolean).slice(0, MAX_BLOCKS) }
    } else skipped++
  }
  return { day: d, skipped }
}

/* ── Day templates ────────────────────────────────────────
   A reusable day: a name, an emoji, a start time and blocks with no ids
   or ticks. Stored in settings/{uid}.dayTemplates (signed out, on the
   device). The two starters show until the first one is saved. */
export const MAX_TEMPLATES = 20
export const STARTER_TEMPLATES = [
  { id: "starter-work-sat", name: "Work Saturday", emoji: "💼", start: "10:00", blocks: [
    { text: "Revision", emoji: "📚", mins: 90 }, { text: "Break", emoji: "☕", mins: 15 },
    { text: "Homework", emoji: "✍️", mins: 75 }, { text: "Lunch", emoji: "🍜", mins: 60, fixedAt: "13:00" },
    { text: "Project", emoji: "💻", mins: 120 }, { text: "Exercise", emoji: "🏃", mins: 45 },
    { text: "Review the day", emoji: "📝", mins: 20 } ] },
  { id: "starter-rev-sun", name: "Revision Sunday", emoji: "📖", start: "09:00", blocks: [
    { text: "Maths", emoji: "🧮", mins: 60 }, { text: "Science", emoji: "🧪", mins: 60 },
    { text: "Break", emoji: "☕", mins: 20 }, { text: "English", emoji: "✍️", mins: 60 },
    { text: "Lunch", emoji: "🍜", mins: 45, fixedAt: "12:30" }, { text: "Thai", emoji: "📚", mins: 60 },
    { text: "Past papers", emoji: "📝", mins: 90 }, { text: "Plan next week", emoji: "🗓️", mins: 20 } ] },
]

const tplBlock = ({ id, done, doneAt, part, ...b }) => ({ ...b, ...(b.steps ? { steps: b.steps.map(s => ({ t: s.t })) } : {}) })

export function sanitizeTemplates(raw) {
  if (!Array.isArray(raw)) return null
  return raw.map(t => {
    const name = str(t?.name, 60)
    const blocks = sanitizeBlocks(t?.blocks).map(tplBlock)
    if (!name || !blocks.length) return null
    const out = { id: typeof t.id === "string" && t.id ? t.id : newId(), name, blocks }
    const emoji = str(t.emoji, 8)
    if (emoji) out.emoji = emoji
    if (isHHMM(t.start)) out.start = t.start
    return out
  }).filter(Boolean).slice(0, MAX_TEMPLATES)
}

export function templateFromDay(day, name, emoji) {
  return sanitizeTemplates([{ name, emoji, start: day.start, blocks: day.blocks }])[0] || null
}

/* Using a template is a change list, so it goes through the same
   applyOps as a proposal: either replacing the day or adding to it. */
export function templateOps(tpl, { replace = false } = {}) {
  const ops = replace ? [{ op: "replace", blocks: tpl.blocks }] : tpl.blocks.map(block => ({ op: "add", block }))
  if (tpl.start && replace) ops.push({ op: "set_start", start: tpl.start })
  return ops
}

/* ── Claude's proposals ───────────────────────────────────
   dayPlans/{uid}/proposals/{id}, written by the TAS MCP server: a day,
   a change list for applyOps, and a one-line summary. Cleaned on read
   like everything else; one with no usable day or ops is dropped. */
const DAY_ID = /^\d{4}-\d{2}-\d{2}$/
export function sanitizeProposal(p) {
  if (!p || typeof p.id !== "string" || !DAY_ID.test(p.day) || !Array.isArray(p.ops) || !p.ops.length) return null
  return { id: p.id, day: p.day, ops: p.ops.slice(0, 200), summary: str(p.summary, 500) || "Changes to this day",
           createdAt: Number.isFinite(p.createdAt) ? p.createdAt : 0 }
}

/* What a change list does to a day, for the review: blocks added, blocks
   changed (by id) and blocks removed (kept whole, to show struck out). */
export function diffDays(before, after) {
  const was = new Map(before.blocks.map(b => [b.id, b]))
  const now = new Set(after.blocks.map(b => b.id))
  const added = new Set(), changed = new Set()
  for (const b of after.blocks) {
    if (!was.has(b.id)) added.add(b.id)
    else if (JSON.stringify(was.get(b.id)) !== JSON.stringify(b)) changed.add(b.id)
  }
  const removed = before.blocks.filter(b => !now.has(b.id))
  return { added, changed, removed, start: (before.start || DEFAULT_START) !== (after.start || DEFAULT_START) }
}
