import { test } from "node:test"
import assert from "node:assert/strict"
import { buildStops, nearestOpen, tasksLeft, stopSize, gaps, roadPath, shortName, coinLabels, dateWords, daysText, daysBetween, ringParts, splitWork, GAP_MIN, LATE } from "./tas-road-state.js"

const today = "2026-12-22"
const T = (id, end, o = {}) => ({ id, end, name: "Task " + id, ...o })
const done = new Set()
const build = (o, isDone = () => false) => buildStops({ today, points: () => 100, isDone, ...o })

/* Lays stops out the way the page does, and checks the drawn line. */
function lay(stops, { w = 390, room = 640, h = () => 100 } = {}) {
  const heights = stops.map(h), g = gaps(stops, heights, room)
  let y = 0
  const boxes = stops.map((s, i) => {
    const b = { x: i % 2 ? w - 50 : 50, top: y, bottom: y + heights[i], cy: y + s.size / 2, cut: y + s.size + 40 }
    y += heights[i] + (g[i] || 0)
    return b
  })
  return { boxes, g, end: y }
}
// Points along every curve of the path
function sample(d) {
  const pts = []; let at = null
  for (const [, c, a] of d.matchAll(/([MLC])([^MLC]*)/g)) {
    const n = a.trim().split(/\s+/).map(Number)
    assert.ok(n.every(Number.isFinite), "a number in the path is broken: " + d)
    if (c === "C") for (let i = 0; i <= 40; i++) {
      const t = i / 40, u = 1 - t, f = k => u ** 3 * at[k] + 3 * u * u * t * n[k] + 3 * u * t * t * n[2 + k] + t ** 3 * n[4 + k]
      pts.push([f(0), f(1)])
    }
    at = n.slice(-2)
  }
  return pts
}
/* The road is 18px wide and content starts 48px from a circle's middle.
   Past that it may only be inside a gap. */
function clear(boxes, d) {
  for (const [x, y] of sample(d)) for (const b of boxes) {
    if (Math.abs(x - b.x) < 46) continue
    assert.ok(y - 9 >= b.bottom - 1 || y + 9 <= b.top + 1, `the road is behind a stop at ${x.toFixed()},${y.toFixed()} (${b.top}-${b.bottom})`)
  }
}

test("0 tasks: no stops, no road, nothing open", () => {
  const s = build({})
  assert.deepEqual(s, [])
  assert.equal(nearestOpen(s), null)
  assert.equal(tasksLeft(s), 0)
  assert.deepEqual(gaps(s, [], 600), [])
  assert.equal(roadPath([], { x: 195, y: 600 }), "")
})

test("1 task: one stop, open, with no gap to cross", () => {
  const s = build({ tasks: [T("a", "2026-12-24")] })
  assert.equal(s.length, 1)
  assert.equal(s[0].days, 2)
  assert.equal(nearestOpen(s), "2026-12-24")
  const { boxes, g } = lay(s)
  assert.deepEqual(g, [])
  assert.equal(roadPath(boxes, null), "")
  assert.match(roadPath(boxes, { x: 195, y: 600 }), /^M50 /)
})

test("12 tasks on one day are one stop, and a tall stop keeps the road clear", () => {
  const s = build({ tasks: [...Array.from({ length: 12 }, (_, i) => T("t" + i, "2026-12-23")), T("z", "2026-12-25")] })
  assert.deepEqual(s.map(x => x.tasks.length), [12, 1])
  assert.equal(s[0].points, 1200)
  const { boxes, end } = lay(s, { h: (x, i) => i ? 100 : 12 * 90 })
  clear(boxes, roadPath(boxes, { x: 195, y: end + 80 }))
})

test("overdue work is one stop, first and red, and is what opens", () => {
  const s = build({ tasks: [T("a", today)], late: [T("x", "2026-12-20"), T("y", "2026-12-18")] })
  assert.equal(s[0].key, LATE)
  assert.ok(s[0].late)
  assert.deepEqual(s[0].tasks.map(t => t.id), ["y", "x"])   // longest overdue first
  assert.equal(s[0].days, -4)
  assert.equal(nearestOpen(s), LATE)
})

test("a task that is both listed and late is only counted once", () => {
  const x = T("x", "2026-12-20")
  assert.equal(tasksLeft(build({ tasks: [x], late: [x] })), 1)
})

test("a date with only a marker is a stop, but never the one that opens", () => {
  const s = build({ markers: [{ id: "m", date: "2026-12-23", name: "Exam" }], tasks: [T("a", "2026-12-24")] })
  assert.deepEqual(s.map(x => x.key), ["2026-12-23", "2026-12-24"])
  assert.equal(s[0].left, 0)
  assert.equal(s[0].size, 48)
  assert.equal(nearestOpen(s), "2026-12-24")
  assert.equal(nearestOpen(build({ markers: [{ id: "m", date: "2026-12-23" }] })), null)
})

test("finished work leaves the road, and a date with nothing else goes too", () => {
  const isDone = t => t.id === "a"
  const tasks = [T("a", "2026-12-23"), T("b", "2026-12-24"), T("a2", "2026-12-24")]
  const s = build({ tasks }, isDone)
  assert.deepEqual(s.map(x => x.key), ["2026-12-24"])
  const all = build({ tasks, showDone: true }, isDone)
  assert.equal(all.length, 2)
  assert.equal(all[0].left, 0)
  assert.equal(nearestOpen(all), "2026-12-24")   // finished work never opens first
})

test("circles grow with points, between 48 and 66", () => {
  assert.equal(stopSize(0), 48)
  assert.equal(stopSize(1000), 57)
  assert.equal(stopSize(2000), 66)
  assert.equal(stopSize(99999), 66)
  assert.ok(stopSize(500) < stopSize(900))
})

test("a longer wait gets more road, and two weeks still fit one screen", () => {
  const s = build({ tasks: ["2026-12-22", "2026-12-23", "2026-12-24", "2026-12-30", "2027-01-04"].map((d, i) => T(i, d)) })
  const { g, end } = lay(s, { room: 640, h: () => 90 })
  assert.ok(g[2] > g[0] && g[2] > g[1])
  assert.ok(g.every(x => x >= GAP_MIN))
  assert.ok(end <= 640, "ends at " + end)
})

test("the road never runs behind a stop, at any phone width or spacing", () => {
  for (const w of [360, 390, 430]) for (const n of [2, 3, 7, 20]) for (const step of [1, 3, 9]) {
    const s = build({ tasks: Array.from({ length: n }, (_, i) => T(i, new Date(Date.UTC(2026, 11, 22 + i * step)).toISOString().slice(0, 10))) })
    const { boxes, end } = lay(s, { w, h: (x, i) => 95 + (i * 37) % 260 })
    clear(boxes, roadPath(boxes, { x: w / 2, y: end + 60 }))
  }
})

test("the road starts below the words under each circle", () => {
  const d = roadPath([{ x: 50, top: 0, bottom: 100, cy: 30, cut: 96 }, { x: 340, top: 150, bottom: 250, cy: 180, cut: 240 }], null)
  assert.ok(d.startsWith("M50 96L50 100C"))
  // A column that fills its block still clears its words by 4px, and never runs backwards
  assert.ok(roadPath([{ x: 50, top: 0, bottom: 90, cy: 30, cut: 96 }, { x: 340, top: 150, bottom: 250, cy: 180, cut: 240 }], null).startsWith("M50 94L50 94C"))
})

test("very long Thai names are cut at a word, never inside a letter", () => {
  const name = "รายงานการศึกษาค้นคว้าอิสระเรื่องผลกระทบของการเปลี่ยนแปลงสภาพภูมิอากาศ"
  const s = shortName(name, 16)
  assert.ok(s.endsWith("…"))
  assert.ok(name.startsWith(s.slice(0, -1)))
  assert.ok([...new Intl.Segmenter("th", { granularity: "grapheme" }).segment(s)].length <= 16)
  // What follows the cut isn't a vowel or tone mark torn off its letter
  assert.doesNotMatch(name.slice(s.length - 1, s.length), /[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/)
  assert.ok(shortName("Supercalifragilisticexpialidocious", 10).length <= 10)
  assert.equal(shortName("ศิลปะ"), "ศิลปะ")
  assert.equal(shortName(undefined), "")
})

test("two coins with one subject show the tasks' own names", () => {
  const sub = t => t.s ? { key: t.s, short: t.s } : null
  assert.deepEqual(coinLabels([{ name: "Poster", s: "Art" }, { name: "Drawing", s: "Art" }, { name: "Lab", s: "Sci" }, { name: "In-Zone" }], sub),
    ["Poster", "Drawing", "Sci", "In-Zone"])
})

test("dates in words", () => {
  assert.equal(dateWords("2026-12-24").text, "Thu 24 Dec")
  assert.equal(daysBetween("2026-12-31", "2027-01-01"), 1)
  assert.deepEqual([0, 1, 2, -1, -3].map(daysText), ["today", "tomorrow", "2 days", "yesterday", "3 days ago"])
})

test("a task with a broken date is left off rather than breaking the road", () => {
  assert.deepEqual(build({ tasks: [T("a", ""), T("b", "soon"), { id: "c" }], late: [T("d", null)], markers: [{ id: "m" }] }), [])
})

test("the Today ring gives every task an equal arc and closes the circle", () => {
  assert.deepEqual(ringParts(0), [])
  assert.deepEqual(ringParts(1), [{ from: 0, len: 100 }])
  for (const n of [2, 4, 12, 40]) {
    const r = ringParts(n)
    assert.equal(r.length, n)
    assert.ok(r.every(a => a.len > 0 && Math.abs(a.len - r[0].len) < 1e-9))
    assert.ok(r.at(-1).from + r.at(-1).len < 100)
  }
})

test("splitWork follows the calendar's overdue rules", () => {
  const t = (id, end, o = {}) => ({ id, end, type: "normal", ...o }), today = "2026-12-23"
  const tasks = [t("past", "2026-12-20"), t("old", "2026-11-01"), t("ticked", "2026-12-20"), t("hid", "2026-12-20"), t("guess", "2026-12-20", { type: "prediction" }),
    t("now", today), t("m", "2026-12-25", { type: "marker", date: "2026-12-25" }), t("gone", "2026-12-01", { type: "marker", date: "2026-12-01" }), t("none", "")]
  const go = mode => splitWork({ tasks, today, mode, done: { ticked: 1 }, hidden: { hid: true } })
  const ids = l => l.map(x => x.id).join()
  assert.equal(ids(go("tick").late), "past")
  assert.equal(ids(go("keep").late), "past,old")
  assert.equal(ids(go("auto").late), "")
  assert.equal(ids(go("tick").tasks), "guess,now")
  assert.equal(ids(go("tick").markers), "m")
})
