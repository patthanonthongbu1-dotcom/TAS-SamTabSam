import { test } from "node:test"
import assert from "node:assert/strict"
import { buildStops, buildRoad, firstOpen, nextLate, weekOf, stopSize, roadPath, BAND, shortName, coinLabels, markerWords, weekWords, monthWords, dateWords, daysText, daysBetween, ringParts, splitWork, LATE } from "./tas-road-state.js"
import { subjectFor, artOf } from "./tas-road-parts.js"

const today = "2026-12-22"   // a Tuesday
const T = (id, end, o = {}) => ({ id, end, name: "Task " + id, ...o })
const build = (o, isDone = () => false) => buildStops({ today, points: () => 100, isDone, ...o })
const road = (o, isDone = () => false) => buildRoad({ today, points: () => 100, isDone, ...o })
const busy = stops => stops.filter(s => !s.quiet)
const day = i => new Date(Date.UTC(2026, 11, 22 + i)).toISOString().slice(0, 10)

/* Lays stops out the way the page does: a band between every two blocks,
   the circle in a lane at the side. */
function lay(stops, { w = 390, h = () => 112 } = {}) {
  let y = 20
  const boxes = stops.map((s, i) => {
    const tall = h(s, i), b = { x: s.right ? w - 42 : 42, top: y, bottom: y + tall, cy: y + 22 }
    y += tall + BAND
    return b
  })
  return { boxes, end: y + 20, now: stops.findIndex(s => s.today) }
}
// Points along a path of M, V, H and Q
function sample(d) {
  const pts = []; let [x, y] = [0, 0]
  const line = (X, Y) => { for (let i = 0; i <= 20; i++) pts.push([x + (X - x) * i / 20, y + (Y - y) * i / 20]); [x, y] = [X, Y] }
  for (const [, c, a] of d.matchAll(/([MVHQ])([^MVHQ]*)/g)) {
    const n = a.trim().split(/\s+/).map(Number)
    assert.ok(n.every(Number.isFinite), "a number in the path is broken: " + d)
    if (c === "M") [x, y] = n
    else if (c === "V") line(x, n[0])
    else if (c === "H") line(n[0], y)
    else { const [ax, ay, bx, by] = n, [sx, sy] = [x, y]; for (let i = 0; i <= 20; i++) { const t = i / 20, u = 1 - t; pts.push([u * u * sx + 2 * u * t * ax + t * t * bx, u * u * sy + 2 * u * t * ay + t * t * by]) } [x, y] = [bx, by] }
  }
  return pts
}
/* The road is 18px wide. Outside a stop's lane it may only be in the band
   between two blocks, which holds no words. */
function clear(boxes, d, w = 390) {
  for (const [x, y] of sample(d)) {
    if (x < 84 || x > w - 84) continue
    for (const b of boxes) assert.ok(y - 9 >= b.bottom || y + 9 <= b.top, `the road is behind a stop at ${x.toFixed()},${y.toFixed()} (${b.top}-${b.bottom})`)
  }
}

test("0 tasks: today is still there, with a road both ways", () => {
  const s = road({})
  assert.deepEqual(busy(s).map(x => x.key), [today])
  assert.ok(busy(s)[0].today)
  assert.equal(s.filter(x => x.days < 0).length, 12)
  assert.ok(s.at(-1).days > 70)
  assert.equal(firstOpen(s), null)
  assert.equal(nextLate(s), null)
  assert.deepEqual(roadPath([], 0, 0), { behind: "", ahead: "" })
})

test("1 task: its own date, and it is the one that opens", () => {
  const s = road({ tasks: [T("a", "2026-12-24")] })
  assert.deepEqual(busy(s).map(x => [x.key, x.days]), [[today, 0], ["2026-12-24", 2]])
  assert.equal(firstOpen(s), "2026-12-24")
})

test("12 tasks on one day are one stop, and a tall stop keeps the road clear", () => {
  const s = road({ tasks: [...Array.from({ length: 12 }, (_, i) => T("t" + i, "2026-12-23")), T("z", "2026-12-25")] })
  assert.deepEqual(busy(s).map(x => x.tasks.length), [0, 12, 1])
  assert.equal(busy(s)[1].points, 1200)
  const { boxes, now, end } = lay(s, { h: x => x.tasks.length === 12 ? 12 * 90 : 112 }), r = roadPath(boxes, now, end)
  clear(boxes, r.behind + r.ahead)
})

test("overdue work sits on the day it was due, not in a stop of its own", () => {
  const s = road({ tasks: [T("x", "2026-12-18"), T("y", "2026-12-20"), T("a", today)], late: new Set(["x", "y"]) })
  assert.deepEqual(busy(s).map(x => [x.key, x.late]), [["2026-12-18", 1], ["2026-12-20", 1], [today, 0]])
  assert.equal(firstOpen(s), today)   // the road opens where you are, not on what you missed
})

test("the overdue button walks back through every late date, then starts again", () => {
  const s = road({ tasks: ["2026-12-10", "2026-12-15", "2026-12-20"].map((d, i) => T(i, d)), late: new Set([0, 1, 2]) })
  const seen = []; let at = null
  for (let i = 0; i < 4; i++) seen.push(at = nextLate(s, at))
  assert.deepEqual(seen, ["2026-12-20", "2026-12-15", "2026-12-10", "2026-12-20"])
  // Finishing the last one you were on goes to whichever is left
  assert.equal(nextLate(road({ tasks: [T(1, "2026-12-15")], late: new Set([1]) }), "2026-12-10"), "2026-12-15")
})

test("a date with only a marker is a stop, but never the one that opens", () => {
  const s = road({ markers: [{ id: "m", date: "2026-12-23", name: "Exam" }], tasks: [T("a", "2026-12-24")] })
  assert.deepEqual(busy(s).map(x => x.key), [today, "2026-12-23", "2026-12-24"])
  assert.equal(busy(s)[1].left, 0)
  assert.equal(firstOpen(s), "2026-12-24")
})

test("finished work leaves the days ahead and stays on the days behind", () => {
  const tasks = [T("old", "2026-12-20"), T("a", "2026-12-23"), T("b", "2026-12-24")], isDone = t => t.id !== "b"
  assert.deepEqual(busy(road({ tasks }, isDone)).map(x => x.key), ["2026-12-20", today, "2026-12-24"])
  assert.equal(busy(road({ tasks, showDone: true }, isDone)).length, 4)
})

test("every week is on the road: busy ones by date, empty ones as one small stop", () => {
  const s = road({ tasks: [T("a", "2027-01-20")] }), weeks = new Set(s.map(x => weekOf(x.key)))
  assert.equal(weeks.size, 25)
  assert.ok(s.filter(x => x.quiet).every(x => weekOf(x.key) === x.key && daysBetween(x.key, x.until) === 6))
  assert.ok(!s.some(x => x.quiet && x.key === weekOf(today)))
})

test("loading more road never moves a date to the other side", () => {
  const o = { tasks: [0, 1, 3, 9, 30, -4, -20].map((n, i) => T(i, day(n))) }
  const side = s => Object.fromEntries(s.map(x => [x.key, x.right]))
  const small = side(road(o)), big = side(road({ ...o, back: 36, on: 48 }))
  for (const k in small) assert.equal(big[k], small[k], k)
  const s = road(o)
  for (let i = 1; i < s.length; i++) assert.notEqual(s[i].right, s[i - 1].right)
})

test("the road never runs behind words, at any width or spacing", () => {
  for (const w of [360, 390, 430, 980]) for (const n of [2, 7, 20]) for (const step of [1, 3, 9]) {
    const s = road({ tasks: Array.from({ length: n }, (_, i) => T(i, day(i * step))) })
    const { boxes, now, end } = lay(s, { w, h: (x, i) => x.quiet ? 44 : 112 + (i * 37) % 260 }), r = roadPath(boxes, now, end)
    clear(boxes, r.behind, w); clear(boxes, r.ahead, w)
  }
})

test("every bend is the same shape, however much is on a date", () => {
  const s = road({ tasks: [0, 1, 2, 5].map((n, i) => T(i, day(n))) })
  const { boxes, now, end } = lay(s, { h: (x, i) => 112 + (i % 3) * 200 }), r = roadPath(boxes, now, end)
  let at = [0, 0]; const bends = new Set()
  for (const [, c, a] of (r.behind + r.ahead).matchAll(/([MVHQ])([^MVHQ]*)/g)) {
    const n = a.trim().split(/\s+/).map(Number)
    if (c === "Q") { bends.add(Math.abs(n[2] - at[0]).toFixed() + "x" + Math.abs(n[3] - at[1]).toFixed()); at = n.slice(2) }
    else at = c === "M" ? n : c === "V" ? [at[0], n[0]] : [n[0], at[1]]
  }
  assert.deepEqual([...bends], ["26x26"])
})

test("the road reaches both ends of the page and joins at today", () => {
  const { boxes, now, end } = lay(road({ tasks: [T("a", day(3))] })), r = roadPath(boxes, now, end), t = boxes[now]
  assert.match(r.behind, /^M[\d.]+ 0V/)
  assert.ok(r.behind.endsWith("V" + t.cy))
  assert.ok(r.ahead.startsWith(`M${t.x} ${t.cy}`))
  assert.ok(r.ahead.endsWith("V" + end))
})

test("Home still puts overdue work first, and counts a listed late task once", () => {
  const x = T("x", "2026-12-20"), s = build({ tasks: [T("a", today), x], late: [x, T("y", "2026-12-18")] })
  assert.deepEqual(s.map(q => q.key), [LATE, today])
  assert.deepEqual(s[0].tasks.map(t => t.id), ["y", "x"])
  assert.equal(s[0].days, -4)
})

test("circles grow with points, between 48 and 66", () => {
  assert.equal(stopSize(0), 48)
  assert.equal(stopSize(1000), 57)
  assert.equal(stopSize(2000), 66)
  assert.equal(stopSize(99999), 66)
})

test("a marker's line says what it is, once", () => {
  assert.equal(markerWords({ name: "Dates", subject: "Science 5" }, "Quiz"), "Quiz: Science 5")
  assert.equal(markerWords({ name: "Exam: สอบกลางภาค" }, "Exam"), "Exam: สอบกลางภาค")
  assert.equal(markerWords({ name: "Sports day" }, "Event"), "Event: Sports day")
})

test("an old task filed under a word that isn't a subject still finds its logo", () => {
  const subjects = [{ id: "a", name: "ศิลปะ", short: "ศิลปะ", code: "ศ23102", color: "#aa00aa" }]
  assert.equal(subjectFor({ name: "ศิลปะ", subject: "การบ้าน" }, subjects).hit?.id, "a")
  assert.equal(subjectFor({ name: "Something", subject: "การบ้าน" }, subjects).hit, null)
  assert.ok(artOf({ name: "Something", subject: "การบ้าน" }, subjects))   // no match still gets a picture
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
  assert.equal(weekWords("2027-01-10", "2027-01-16"), "10–16 Jan")
  assert.equal(weekWords("2026-12-27", "2027-01-02"), "27 Dec – 2 Jan")
  assert.equal(monthWords("2027-01-10"), "January 2027")
  assert.deepEqual([0, 1, 2, -1, -3].map(daysText), ["today", "tomorrow", "2 days", "yesterday", "3 days ago"])
})

test("a task with a broken date is left off rather than breaking the road", () => {
  assert.deepEqual(build({ tasks: [T("a", ""), T("b", "soon"), { id: "c" }], late: [T("d", null)], markers: [{ id: "m" }] }), [])
  assert.equal(busy(road({ tasks: [T("a", ""), T("b", "soon")], markers: [{ id: "m" }] })).length, 1)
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
