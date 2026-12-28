/* ─────────────────────────────────────────────────────────────
   Road's sums: which dates are stops, how big each one is, and the line
   that joins them. No DOM and no Firebase; see tas-road-state.test.mjs.
   ───────────────────────────────────────────────────────────── */

export const LATE = "late"
const DAY = 864e5
const utc = ymd => { const [y, m, d] = ymd.split("-").map(Number); return Date.UTC(y, m - 1, d) }
const ymdOf = v => { const s = String(v || "").slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : "" }
export const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / DAY)

/** A task with no name is a broken record: it never shows (nothing can be said about it). */
export const hasName = t => !!String(t?.name || "").trim()
/** Estimates have no real due date, so they never go late; past this many days they stop counting as left. */
export const GUESS_DAYS = 30
export const isGuess = t => t?.type === "prediction" || t?.type === "estimated"
/** An estimate whose date is long gone: it lives in the Archive, not in what's left. */
export const staleGuess = (t, today) => { const d = ymdOf(t?.end || t?.date); return isGuess(t) && !!d && daysBetween(d, today) > GUESS_DAYS }

/**
 * Tasks and markers → the stops down the road, nearest first.
 * tasks:   work still on the calendar (what the filters let through)
 * late:    past-due work, which gets one stop of its own at the very top
 * markers: quizzes, exams and events from today on
 * points(t) → number, isDone(t) → boolean, showDone keeps finished work.
 */
export function buildStops({ tasks = [], late = [], markers = [], today, points = () => 0, isDone = () => false, showDone = false }) {
  const by = new Map()
  const at = key => {
    if (!by.has(key)) by.set(key, { key, late: key === LATE, days: key === LATE ? null : daysBetween(today, key), tasks: [], markers: [] })
    return by.get(key)
  }
  const keep = t => t && (showDone || !isDone(t))
  const lateIds = new Set()
  for (const t of late) if (keep(t) && hasName(t) && ymdOf(t.end)) { at(LATE).tasks.push(t); lateIds.add(t.id) }
  for (const t of tasks) { const d = ymdOf(t.end || t.date); if (d && keep(t) && hasName(t) && !lateIds.has(t.id)) at(d).tasks.push(t) }
  for (const m of markers) { const d = ymdOf(m.date || m.start); if (d) at(d).markers.push(m) }

  const out = [...by.values()].sort((a, b) => a.late ? -1 : b.late ? 1 : a.key < b.key ? -1 : 1)
  for (const s of out) {
    // Within a date, what's left comes before what's finished
    s.tasks = s.tasks.map((t, i) => ({ t, i })).sort((a, b) => isDone(a.t) - isDone(b.t) || a.i - b.i).map(x => x.t)
    if (s.late) {
      s.tasks.sort((a, b) => isDone(a) - isDone(b) || (ymdOf(a.end) < ymdOf(b.end) ? -1 : 1))
      s.days = Math.min(...s.tasks.map(t => daysBetween(today, ymdOf(t.end))))
    }
    s.left = s.tasks.filter(t => !isDone(t)).length
    s.points = s.tasks.reduce((n, t) => n + (isDone(t) ? 0 : Number(points(t)) || 0), 0)
    s.size = stopSize(s.points)
  }
  return out
}

/**
 * Which of these tasks are still ahead, which are overdue, and the markers
 * to come: the calendar's own rules (its getArchivedTasks), for Home.
 * mode is Settings' "Overdue tasks": auto, tick or keep.
 */
export function splitWork({ tasks = [], done = {}, hidden = {}, today, mode = "tick", keepDays = 20 }) {
  const out = { tasks: [], late: [], markers: [] }
  for (const t of tasks) {
    if (!t) continue
    if (t.type === "marker") { const d = ymdOf(t.date || t.start); if (d && d >= today) out.markers.push(t); continue }
    const end = ymdOf(t.end || t.date)
    if (!end || !hasName(t) || staleGuess(t, today)) continue
    if (end >= today || isGuess(t)) out.tasks.push(t)
    else if (mode !== "auto" && !hidden[t.id] && !done[t.id] && (mode === "keep" || daysBetween(end, today) <= keepDays)) out.late.push(t)
  }
  return out
}


/** A date's circle: 64px with nothing on it, room for "Thu 24 Dec" on three lines, and 74px from 2,000 points up. */
export const stopSize = pts => Math.round(64 + 10 * Math.min(1, Math.max(0, pts) / 2000))

/* ══ The Timeline's road ══════════════════════════════════════
   It has no first or last date. The page asks for the weeks around today
   and asks for more as you scroll, so every date is in its real place:
   late work stays on the day it was due. */
const add = (ymd, n) => new Date(utc(ymd) + n * DAY).toISOString().slice(0, 10)
export const weekOf = ymd => add(ymd, -new Date(utc(ymd)).getUTCDay())   // its Sunday

/**
 * The stops from `back` weeks before today's week to `on` weeks after it.
 * Every date with something on it, today whatever happens, and one small
 * stop for each week with nothing, so no stretch of road is ever a mystery.
 *
 * tasks: all of them, past ones too. late: ids that are overdue.
 * Finished work leaves the days ahead (unless showDone) but stays on the
 * days behind, where it is what you got done.
 */
export function buildRoad({ tasks = [], markers = [], late = new Set(), today, back = 12, on = 12, points = () => 0, isDone = () => false, showDone = false }) {
  const from = add(weekOf(today), -7 * back), to = add(weekOf(today), 7 * on + 6)
  const by = new Map()
  const at = key => {
    if (!by.has(key)) by.set(key, { key, days: daysBetween(today, key), tasks: [], markers: [] })
    return by.get(key)
  }
  const inside = d => d && d >= from && d <= to
  at(today)
  for (const t of tasks) { const d = ymdOf(t.end || t.date); if (inside(d) && hasName(t) && (showDone || d < today || !isDone(t))) at(d).tasks.push(t) }
  for (const m of markers) { const d = ymdOf(m.date || m.start); if (inside(d)) at(d).markers.push(m) }
  const busy = new Set([...by.keys()].map(weekOf))
  for (let w = from; w <= to; w = add(w, 7)) if (!busy.has(w)) by.set(w, { key: w, quiet: true, until: add(w, 6), days: daysBetween(today, w), tasks: [], markers: [] })

  // Empty weeks in a row become one line, but never across a month's line
  const out = []
  for (const s of [...by.values()].sort((a, b) => a.key < b.key ? -1 : 1)) {
    const p = out.at(-1)
    if (s.quiet && p?.quiet && p.key.slice(0, 7) === s.key.slice(0, 7)) p.until = s.until
    else out.push(s)
  }
  // An empty stretch ahead says when something is next due
  let next = null
  for (let i = out.length - 1; i >= 0; i--) { if (!out[i].quiet) next = out[i].key; else if (out[i].days > 0) out[i].next = next }
  const now = out.findIndex(s => s.key === today)
  out.forEach((s, i) => {
    s.today = i === now
    // Which way the road leans here. Counted from today, so loading more
    // road never moves a date
    s.right = Math.abs(i - now) % 2 === 1
    s.tasks = s.tasks.map((t, j) => ({ t, j })).sort((a, b) => isDone(a.t) - isDone(b.t) || a.j - b.j).map(x => x.t)
    s.late = s.tasks.filter(t => late.has(t.id)).length
    s.left = s.tasks.filter(t => !isDone(t)).length
    s.points = s.tasks.reduce((n, t) => n + (isDone(t) ? 0 : Number(points(t)) || 0), 0)
    s.size = s.quiet ? 18 : stopSize(s.points)
  })
  return out
}
/** The line painted across the road between two stops, where a new month or a new year begins. */
export function breakBefore(prev, stop) {
  if (!prev || prev.key.slice(0, 7) === stop.key.slice(0, 7)) return null
  const year = stop.key.slice(0, 4)
  return { key: stop.key.slice(0, 7), month: MONTHS[+stop.key.slice(5, 7) - 1], year: year === prev.key.slice(0, 4) ? "" : year }
}
/** What opens by itself: today if it has work left, else the next date that does. */
export const firstOpen = stops => stops.find(s => s.days >= 0 && s.left)?.key || null

/** The late date the button goes to: the nearest one above you, else the most recent. */
export function nextLate(stops, seen) {
  const l = stops.filter(s => s.late).map(s => s.key).reverse()
  return l.find(k => !seen || k < seen) || l[0] || null
}

/* The road keeps to the left, in a lane that never has words in it, and
   leans one way then the other. Every lean is the same: BEND px tall,
   halfway between two circles. A date with more on it gets a longer
   straight, never a different bend. */
export const BEND = 52
/**
 * boxes: { x, top, bottom, cy } per stop: the middle of its circle and its
 * block. Returns the road up to today's circle and the road after it. The
 * road runs off both ends of the page.
 */
export function roadPath(boxes, now, end) {
  if (!boxes.length) return { behind: "", ahead: "" }
  const n = v => Math.round(v * 10) / 10
  const leg = (a, b) => {
    const y = (a.bottom + b.top) / 2, h = BEND / 2
    return a.x === b.x ? `V${n(b.cy)}` : `V${n(y - h)}C${n(a.x)} ${n(y)} ${n(b.x)} ${n(y)} ${n(b.x)} ${n(y + h)}V${n(b.cy)}`
  }
  const draw = (i, j, start) => { let d = start; for (; i < j; i++) d += leg(boxes[i], boxes[i + 1]); return d }
  const t = boxes[now]
  return {
    behind: draw(0, now, `M${n(boxes[0].x)} 0V${n(boxes[0].cy)}`),
    ahead: draw(now, boxes.length - 1, `M${n(t.x)} ${n(t.cy)}`) + `V${n(end)}`,
  }
}

/**
 * Everything still to do, for the Tasks tab, soonest first and in groups.
 * late: ids that are overdue; those come first, longest overdue at the top.
 * Past next week they go by month, with the year once it isn't this one.
 */
export function remaining({ tasks = [], late = new Set(), today, isDone = () => false }) {
  const week = add(weekOf(today), 6), out = new Map(["Overdue", "Date passed", "Today", "Tomorrow", "This week", "Next week"].map(k => [k, []])), months = new Map(), none = []
  const month = d => { const k = d.slice(0, 7); if (!months.has(k)) months.set(k, []); return months.get(k) }
  for (const t of tasks) {
    if (isDone(t) || !hasName(t)) continue
    const d = ymdOf(t.end || t.date), n = d && daysBetween(today, d)
    // An estimate whose date went by isn't late, but it isn't gone either,
    // until a month has passed: then it waits in the Archive.
    // Other past work that isn't overdue has been cleared from the archive.
    if (d && n < 0 && !late.has(t.id) && (!isGuess(t) || staleGuess(t, today))) continue
    if (!d) none.push(t)
    else if (n > 1 && d > add(week, 7)) month(d).push(t)
    else out.get(late.has(t.id) ? "Overdue" : n < 0 ? "Date passed" : n === 0 ? "Today" : n === 1 ? "Tomorrow" : d <= week ? "This week" : "Next week").push(t)
  }
  const when = t => ymdOf(t.end || t.date)
  // "January 2027", or "Later in December" when some of the month is in a group above
  const named = [...months].sort((a, b) => a[0] < b[0] ? -1 : 1).map(([k, l]) => {
    const name = MONTHS[+k.slice(5) - 1]
    return [k === today.slice(0, 7) ? `Later in ${name}` : k.slice(0, 4) === today.slice(0, 4) ? name : `${name} ${k.slice(0, 4)}`, l]
  })
  return [...out, ...named, ["No date", none]].filter(([, l]) => l.length).map(([name, l]) => ({ name, tasks: l.map((t, i) => ({ t, i })).sort((a, b) => when(a.t) < when(b.t) ? -1 : when(a.t) > when(b.t) ? 1 : a.i - b.i).map(x => x.t) }))
}

/** What's left, split by subject, most points first: [{ key, name, tasks, points }]. subject(t) → { key, short }. */
export function subjectShares(tasks, subject, points) {
  const by = new Map()
  for (const t of tasks) {
    const s = subject(t)
    if (!by.has(s.key)) by.set(s.key, { key: s.key, name: s.short, tasks: [], points: 0 })
    const x = by.get(s.key)
    x.tasks.push(t); x.points += Number(points(t)) || 0
  }
  return [...by.values()].sort((a, b) => b.points - a.points || b.tasks.length - a.tasks.length)
}

/* ── The name under a coin ── */
const words = typeof Intl !== "undefined" && Intl.Segmenter ? new Intl.Segmenter("th", { granularity: "word" }) : null
const marks = typeof Intl !== "undefined" && Intl.Segmenter ? new Intl.Segmenter("th", { granularity: "grapheme" }) : null
const count = s => marks ? [...marks.segment(s)].length : [...s].length

/** A name cut at a word, so Thai never breaks in the middle of one. */
export function shortName(name, max = 16) {
  const s = String(name || "").trim().replace(/\s+/g, " ")
  if (count(s) <= max) return s
  let out = ""
  for (const w of words ? [...words.segment(s)].map(x => x.segment) : s.split(/(\s)/)) {
    if (count(out + w) > max - 1) break
    out += w
  }
  if (!out.trim()) out = marks ? [...marks.segment(s)].slice(0, max - 1).map(x => x.segment).join("") : [...s].slice(0, max - 1).join("")
  return out.replace(/[\s,.+\-–:;(]+$/, "") + "…"
}

/**
 * One label per task on a stop: the subject's short name, or the task's own
 * when it has no subject or two coins there share one.
 * subject(t) → { key, short }, with an empty key for no subject.
 */
export function coinLabels(tasks, subject) {
  const seen = new Map()
  const subs = tasks.map(t => subject(t) || { key: "", short: "" })
  for (const s of subs) if (s.key) seen.set(s.key, (seen.get(s.key) || 0) + 1)
  return tasks.map((t, i) => subs[i].key && seen.get(subs[i].key) === 1 ? shortName(subs[i].short, 12) : shortName(t.name))
}

/** The Today ring: n equal arcs with a gap between, as percents of the circle. */
export function ringParts(n, gap = 1.8) {
  if (n < 1) return []
  if (n === 1) return [{ from: 0, len: 100 }]
  const g = Math.min(gap, 40 / n), len = 100 / n - g
  return Array.from({ length: n }, (_, i) => ({ from: i * 100 / n + g / 2, len }))
}

/* Moderators often type "Dates" or "Upcoming Quiz" as a marker's name and put
   what it is in the subject box, or start the name with the kind again. */
const VAGUE = /^(dates?|misc\.?|upcoming\b.*|(quiz|exam|test|event|important)|วัน(จันทร์|อังคาร|พุธ|พฤหัสบดี|ศุกร์|เสาร์|อาทิตย์)|(quiz|exam)\s+\S*(หน้า|หน่))$/i
export function markerName(m, kind) {
  const name = String(m.name || "").trim(), sub = String(m.subject || "").trim()
  const what = VAGUE.test(name) && sub ? sub : name || sub
  // "Quiz: Unit 3" and "Quiz เรื่อง…" both drop the word the row already says
  return what.replace(new RegExp(`^${kind}(\\s*[:\\-–]\\s*|\\s+(?=[\\u0E00-\\u0E7F]))`, "i"), "") || what
}

/* ── Words for days ── */
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], MO = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
export function dateWords(ymd) {
  const d = new Date(utc(ymd))
  return { num: String(d.getUTCDate()), wd: WD[d.getUTCDay()], mo: MO[d.getUTCMonth()], text: `${WD[d.getUTCDay()]} ${d.getUTCDate()} ${MO[d.getUTCMonth()]}` }
}
export const daysText = n => n === 0 ? "today" : n === 1 ? "tomorrow" : n === -1 ? "yesterday" : n > 0 ? `${n} days` : `${-n} days ago`
/** "10–16 Jan", or "27 Dec – 2 Jan" when a week crosses months */
export function weekWords(a, b) {
  const x = dateWords(a), y = dateWords(b)
  return x.mo === y.mo ? `${x.num}–${y.num} ${y.mo}` : `${x.num} ${x.mo} – ${y.num} ${y.mo}`
}
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
export const monthWords = ymd => `${MONTHS[+ymd.slice(5, 7) - 1]} ${ymd.slice(0, 4)}`
export const lateText = n => n === -1 ? "1 day late" : `${-n} days late`

/* ── Task details: the days left, as one big number ── */
/** { big: "2 days", tone: "" | "now" | "late" | "done", date: "Friday 25 December" }, or null with no date */
export function bigDue(end, today, { marker = false, done = false, guess = false } = {}) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(end || "")) return null
  const n = daysBetween(today, end), d = new Date(utc(end)), y = end.slice(0, 4)
  const date = `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}${y === today.slice(0, 4) ? "" : " " + y}`
  if (done) return { big: "Done", tone: "done", date: "Due " + date }
  const late = n < 0 && !marker && !guess, words = late ? lateText(n) : daysText(n)
  return { big: words[0].toUpperCase() + words.slice(1), tone: late ? "late" : n === 0 || n === 1 ? "now" : "", date: marker ? date : (guess ? "Around " : "Due ") + date }
}
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]

/* ── Pop-ups: what each one says ── */
const some = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`
/** A task was ticked. left: how many are still open, onDay: how many of those share its date */
export function doneWords({ name, left, onDay, end, today }) {
  if (!left) return { title: `${name} done`, sub: "That was the last one" }   // the road itself says "Maybe take a break now"
  if (end && !onDay) return { title: end === today ? "Today is clear!" : `${dateWords(end).text} is clear!`, sub: `${name} done, ${left} left` }
  return { title: `${name} done`, sub: `${some(left, "task")} left` }
}
/** Progress went from `was` to `now` ({ mode, value, total, names }). Null when nothing moved, or when it's finished, which has its own question. */
export function movedWords(was, now, pct) {
  if (!now || now.value === (was?.value ?? 0) || pct(now) >= 100) return null
  if (now.mode === "percent") return { title: `${pct(now)}% done`, sub: "" }
  const up = now.value > (was?.value ?? 0), left = now.total - now.value
  const name = up && now.value - (was?.value ?? 0) === 1 ? now.names?.[now.value - 1] : ""
  return { title: name ? `${name} done` : `${now.value} of ${now.total} done`, sub: `${some(left, "step")} to go` }
}
export function arrivedWords(list) {
  if (!list.length) return null
  if (list.length > 1) return { title: `${list.length} new class tasks`, sub: list.map(t => t.name).slice(0, 2).join(", ") }
  const t = list[0], end = String(t.end || t.date || "").slice(0, 10)
  return { title: t.name || "New class task", sub: `Just posted${end ? `, ${t.type === "marker" ? "on" : "due"} ${dateWords(end).text}` : ""}` }
}

/* ── The daily check ── */
/**
 * tasks: everything left, soonest first. seen: what was answered today, by id.
 * pile: what's still to look at. Late work and the week ahead, or all of it with `rest`.
 * at/total: "2 of 7", where a finished task still counts. later: how many more there are to look through.
 */
export function checkPile({ tasks = [], today, seen = {}, isLate = () => false, rest = false }) {
  const soon = t => { const d = ymdOf(t.end || t.date); return isLate(t) || (!!d && daysBetween(today, d) <= 7) }
  // Still on the list but answered "done": it was unticked, so ask again
  const answered = t => t.id in seen && seen[t.id] !== "done"
  const fresh = tasks.filter(t => !answered(t)), pile = rest ? fresh : fresh.filter(soon)
  const left = new Set(tasks.map(t => t.id)), looked = Object.keys(seen).filter(id => seen[id] !== "done" || !left.has(id)).length
  return { pile, at: looked + 1, total: looked + pile.length, later: fresh.length - pile.length }
}
/** One step of dragging the card. Far enough, or quick enough, answers it. */
export function deckMove(s, x, y, t = 0) {
  if (s.phase === "off") return s
  const dx = x - s.x, dy = y - s.y, ax = Math.abs(dx), ay = Math.abs(dy)
  if (s.phase !== "on") {
    if (ay > 10 && ay >= ax) return { ...s, phase: "off", dx: 0, action: null }   // a scroll
    if (ax < 10 || ax < ay * 1.3) return { ...s, dx: 0, action: null }
  }
  const fast = ax > 45 && t > s.t && ax / (t - s.t) > 0.6
  return { ...s, phase: "on", dx, action: ax >= 90 || fast ? (dx > 0 ? "done" : "later") : null }
}

/** What the Tasks list can be narrowed to. test(t, { late, days, pct, mine }) */
export const SHOWS = [
  { id: "all", label: "Everything", test: () => true, none: "" },
  { id: "late", label: "Overdue", test: (t, o) => o.late, none: "Nothing's overdue. Nice work." },
  { id: "week", label: "Due this week", test: (t, o) => !o.late && o.days !== null && o.days >= 0 && o.days <= 7, none: "The next seven days are clear." },
  { id: "fresh", label: "Not started", test: (t, o) => !o.pct, none: "You've started every single one." },
  { id: "going", label: "Started", test: (t, o) => o.pct > 0, none: "Nothing's started yet. Pick a small one first." },
  { id: "class", label: "Class tasks", test: (t, o) => !o.mine, none: "Nothing left from the class." },
  { id: "own", label: "My own", test: (t, o) => o.mine, none: "None of these are your own." },
]
