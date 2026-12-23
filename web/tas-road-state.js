/* ─────────────────────────────────────────────────────────────
   Road's sums: which dates are stops, how big each one is, and the line
   that joins them. No DOM and no Firebase; see tas-road-state.test.mjs.
   ───────────────────────────────────────────────────────────── */

export const LATE = "late"
const DAY = 864e5
const utc = ymd => { const [y, m, d] = ymd.split("-").map(Number); return Date.UTC(y, m - 1, d) }
const ymdOf = v => { const s = String(v || "").slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : "" }
export const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / DAY)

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
  for (const t of late) if (keep(t) && ymdOf(t.end)) { at(LATE).tasks.push(t); lateIds.add(t.id) }
  for (const t of tasks) { const d = ymdOf(t.end || t.date); if (d && keep(t) && !lateIds.has(t.id)) at(d).tasks.push(t) }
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
  const guess = t => t.type === "prediction" || t.type === "estimated"
  const out = { tasks: [], late: [], markers: [] }
  for (const t of tasks) {
    if (!t) continue
    if (t.type === "marker") { const d = ymdOf(t.date || t.start); if (d && d >= today) out.markers.push(t); continue }
    const end = ymdOf(t.end || t.date)
    if (!end) continue
    if (end >= today || guess(t)) out.tasks.push(t)
    else if (mode !== "auto" && !hidden[t.id] && !done[t.id] && (mode === "keep" || daysBetween(end, today) <= keepDays)) out.late.push(t)
  }
  return out
}

/** The date that is open when the page opens: the nearest with work left. */
export const nearestOpen = stops => stops.find(s => s.left)?.key || null
export const tasksLeft = stops => stops.reduce((n, s) => n + s.left, 0)

/** A date's circle: 48px with nothing on it, 66px from 2,000 points up. */
export const stopSize = pts => Math.round(48 + 18 * Math.min(1, Math.max(0, pts) / 2000))

/* Days a stop counts as when spacing the road. Late work is "now". */
const dayOf = s => s.late ? 0 : Math.max(0, s.days)

/**
 * The road between each stop and the next, in px. Every gap gets MIN; the
 * room left on the screen is shared out by how many days each gap skips, so
 * a long wait looks longer without pushing two weeks off the page.
 */
export const GAP_MIN = 28, GAP_EXTRA = 72
export function gaps(stops, heights, room = 0) {
  const n = Math.max(0, stops.length - 1)
  if (!n) return []
  const days = Array.from({ length: n }, (_, i) => Math.max(0, dayOf(stops[i + 1]) - dayOf(stops[i])))
  const total = days.reduce((a, b) => a + b, 0) || 1
  const free = Math.max(0, room - heights.reduce((a, b) => a + b, 0) - GAP_MIN * n)
  // Even a full screen lets a week-long wait show a little
  return days.map(d => Math.floor(GAP_MIN + Math.min(GAP_EXTRA, Math.max(free * d / total, Math.min(14, d * 1.5)))))
}

/**
 * The line itself. Each stop: { x, top, bottom, cut } where x is the middle
 * of its circle, top/bottom its block, and cut the foot of the words under
 * its circle: the road starts again below them, so it is never behind text.
 * Between stops it crosses over inside the gap, where nothing is written.
 */
export function roadPath(boxes, end) {
  const r = n => Math.round(n * 10) / 10
  let d = ""
  boxes.forEach((b, i) => {
    const n = boxes[i + 1], from = Math.min(b.cut, b.bottom + 4), foot = Math.max(from, b.bottom)
    if (n) {
      const g = n.top - b.bottom
      d += `M${r(b.x)} ${r(from)}L${r(b.x)} ${r(foot)}C${r(b.x)} ${r(b.bottom + g * .95)} ${r(n.x)} ${r(b.bottom + g * .05)} ${r(n.x)} ${r(n.top)}L${r(n.x)} ${r(n.cy)}`
    } else if (end && end.y > b.bottom + 12) {
      const g = end.y - b.bottom
      d += `M${r(b.x)} ${r(from)}L${r(b.x)} ${r(foot)}C${r(b.x)} ${r(b.bottom + g * .7)} ${r(end.x)} ${r(b.bottom + g * .3)} ${r(end.x)} ${r(end.y)}`
    }
  })
  return d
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

/* ── Words for days ── */
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], MO = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
export function dateWords(ymd) {
  const d = new Date(utc(ymd))
  return { num: String(d.getUTCDate()), wd: WD[d.getUTCDay()], mo: MO[d.getUTCMonth()], text: `${WD[d.getUTCDay()]} ${d.getUTCDate()} ${MO[d.getUTCMonth()]}` }
}
export const daysText = n => n === 0 ? "today" : n === 1 ? "tomorrow" : n === -1 ? "yesterday" : n > 0 ? `${n} days` : `${-n} days ago`
export const lateText = n => n === -1 ? "1 day late" : `${-n} days late`
