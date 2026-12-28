import { test } from "node:test"
import assert from "node:assert/strict"
import { hasName, staleGuess, buildStops, buildRoad, breakBefore, subjectShares, firstOpen, nextLate, weekOf, stopSize, roadPath, BEND, remaining, shortName, coinLabels, markerName, weekWords, monthWords, dateWords, daysText, daysBetween, ringParts, splitWork, LATE, bigDue, doneWords, movedWords, arrivedWords, checkPile, deckMove, SHOWS } from "./tas-road-state.js"
import { folded, ringSpot } from "./tas-road-motion.js"
import { subjectFor, artOf } from "./tas-road-parts.js"

const today = "2026-12-22"   // a Tuesday
const T = (id, end, o = {}) => ({ id, end, name: "Task " + id, ...o })
const build = (o, isDone = () => false) => buildStops({ today, points: () => 100, isDone, ...o })
const road = (o, isDone = () => false) => buildRoad({ today, points: () => 100, isDone, ...o })
const busy = stops => stops.filter(s => !s.quiet)
const day = i => new Date(Date.UTC(2026, 11, 22 + i)).toISOString().slice(0, 10)

/* Lays stops out the way the page does: 30px between two blocks, and the
   circles in a lane on the left, leaning one way and then the other. */
const LANE = 96, GAP = 30
function lay(stops, { h = () => 78, lean = 20 } = {}) {
  let y = 24
  const boxes = stops.map((s, i) => {
    const tall = h(s, i), b = { x: (LANE - lean) / 2 + (s.right ? lean : 0), top: y, bottom: y + tall, cy: y + 33 }
    y += tall + GAP
    return b
  })
  return { boxes, end: y + 24, now: stops.findIndex(s => s.today) }
}
// Points along a path of M, V and C
function sample(d) {
  const pts = []; let [x, y] = [0, 0]
  for (const [, c, a] of d.matchAll(/([A-Z])([^A-Z]*)/g)) {
    const n = a.trim().split(/\s+/).map(Number)
    assert.ok("MVC".includes(c) && n.every(Number.isFinite), "the path is broken: " + d)
    if (c === "M") [x, y] = n
    else if (c === "V") { for (let i = 0; i <= 20; i++) pts.push([x, y + (n[0] - y) * i / 20]); assert.ok(n[0] >= y, "the road turns back on itself"); y = n[0] }
    else { for (let i = 0; i <= 20; i++) { const t = i / 20, u = 1 - t, at = k => u ** 3 * [x, y][k] + 3 * u * u * t * n[k] + 3 * u * t * t * n[2 + k] + t ** 3 * n[4 + k]; pts.push([at(0), at(1)]) } [x, y] = n.slice(4) }
  }
  return pts
}
/* The road is 20px wide and words start where the lane ends. */
const clear = d => { for (const [x] of sample(d)) assert.ok(x - 10 >= 0 && x + 10 < LANE, "the road leaves its lane at " + x) }

test("0 tasks: today is still there, with a road both ways", () => {
  const s = road({})
  assert.deepEqual(busy(s).map(x => x.key), [today])
  assert.ok(busy(s)[0].today)
  assert.equal(s.filter(x => x.days < 0).length, 4)              // 12 empty weeks, one line a month
  assert.ok(daysBetween(today, s.at(-1).until) > 70)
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
  const { boxes, now, end } = lay(s, { h: x => x.tasks.length === 12 ? 12 * 90 : 78 }), r = roadPath(boxes, now, end)
  clear(r.behind + r.ahead)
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

test("every week is on the road: busy ones by date, empty weeks in a row as one small stop per month", () => {
  const s = road({ tasks: [T("a", "2027-01-20")] }), q = s.filter(x => x.quiet)
  // every week from the first to the last is covered exactly once
  const covered = s.flatMap(x => x.quiet ? Array.from({ length: (daysBetween(x.key, x.until) + 1) / 7 }, (_, i) => daysBetween(today, x.key) + 7 * i) : [daysBetween(today, weekOf(x.key))])
  assert.equal(new Set(covered.map(n => Math.floor((n + 2) / 7))).size, 25)
  assert.ok(q.every(x => weekOf(x.key) === x.key && daysBetween(x.key, x.until) % 7 === 6))
  assert.ok(q.every(x => x.key.slice(0, 7) === weekOf(x.until).slice(0, 7)))   // never across a month
  for (let i = 1; i < s.length; i++) assert.ok(!(s[i].quiet && s[i - 1].quiet && s[i].key.slice(0, 7) === s[i - 1].key.slice(0, 7)))
  assert.ok(!s.some(x => x.quiet && x.key === weekOf(today)))
  // ahead, an empty stretch says when the next thing is due
  assert.equal(q.find(x => x.days > 0 && x.key < "2027-01-20").next, "2027-01-20")
  assert.equal(q.filter(x => x.key > "2027-01-20").every(x => !x.next), true)
})

test("loading more road never moves a date to the other side", () => {
  const o = { tasks: [0, 1, 3, 9, 30, -4, -20].map((n, i) => T(i, day(n))) }
  const side = s => Object.fromEntries(busy(s).map(x => [x.key, x.right]))
  const small = side(road(o)), big = side(road({ ...o, back: 36, on: 48 }))
  for (const k in small) assert.equal(big[k], small[k], k)
  const s = road(o)
  for (let i = 1; i < s.length; i++) assert.notEqual(s[i].right, s[i - 1].right)
})

test("the road stays in its lane, away from the words, at any spacing", () => {
  for (const n of [2, 7, 20]) for (const step of [1, 3, 9]) {
    const s = road({ tasks: Array.from({ length: n }, (_, i) => T(i, day(i * step))) })
    const { boxes, now, end } = lay(s, { h: (x, i) => x.quiet ? 46 : 78 + (i * 37) % 260 }), r = roadPath(boxes, now, end)
    clear(r.behind); clear(r.ahead)
  }
})

test("every bend is the same shape, however much is on a date", () => {
  const s = road({ tasks: [0, 1, 2, 5].map((n, i) => T(i, day(n))) })
  const { boxes, now, end } = lay(s, { h: (x, i) => 78 + (i % 3) * 200 }), r = roadPath(boxes, now, end)
  let at = [0, 0]; const bends = new Set()
  for (const [, c, a] of (r.behind + r.ahead).matchAll(/([MVC])([^MVC]*)/g)) {
    const n = a.trim().split(/\s+/).map(Number)
    if (c === "C") bends.add(Math.abs(n[4] - at[0]).toFixed() + "x" + Math.abs(n[5] - at[1]).toFixed())
    at = c === "M" ? n : c === "V" ? [at[0], n[0]] : n.slice(4)
  }
  assert.deepEqual([...bends], [`20x${BEND}`])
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

test("circles grow with points, between 48 and 60", () => {
  assert.equal(stopSize(0), 64)
  assert.equal(stopSize(1000), 69)
  assert.equal(stopSize(2000), 74)
  assert.equal(stopSize(99999), 74)
})

test("Tasks: everything left, soonest first, with overdue on top", () => {
  const E = (id, d, o) => T(id, day(d), o)   // today is a Tuesday
  const g = remaining({ today, late: new Set(["l1", "l2"]), isDone: t => t.id === "done", tasks: [
    E("far", 40), E("sat", 4), E("sun", 5), E("tom", 1), E("l1", -2), E("now", 0), E("l2", -9), E("done", 0), E("guess", -3, { type: "prediction" }), E("cleared", -30), { id: "free", name: "No date" }] })
  assert.deepEqual(g.map(x => [x.name, x.tasks.map(t => t.id).join()]), [
    ["Overdue", "l2,l1"], ["Date passed", "guess"], ["Today", "now"], ["Tomorrow", "tom"], ["This week", "sat"], ["Next week", "sun"], ["January 2027", "far"], ["No date", "free"]])
})
test("Tasks: later work goes by month, and says the year once it changes", () => {
  const g = remaining({ today: "2026-12-10", tasks: [["a", "2026-12-30"], ["b", "2027-01-05"], ["c", "2027-03-01"], ["d", "2026-12-19"]].map(([i, e]) => ({ id: i, name: i, end: e })) })
  assert.deepEqual(g.map(x => x.name), ["Next week", "Later in December", "January 2027", "March 2027"])
  assert.equal(remaining({ today: "2026-05-10", tasks: [{ id: "a", name: "a", end: "2026-07-01" }] })[0].name, "July")
})
test("a month's line sits before its first stop, and a new year says so", () => {
  const b = (a, z) => breakBefore({ key: a }, { key: z })
  assert.equal(breakBefore(undefined, { key: "2027-01-03" }), null)
  assert.equal(b("2026-12-01", "2026-12-31"), null)
  assert.deepEqual(b("2026-11-30", "2026-12-01"), { key: "2026-12", month: "December", year: "" })
  assert.deepEqual(b("2026-12-27", "2027-01-03"), { key: "2027-01", month: "January", year: "2027" })
  const s = buildRoad({ today: "2026-12-22", back: 30, on: 30 }), breaks = s.map((x, i) => breakBefore(s[i - 1], x)).filter(Boolean)
  assert.equal(new Set(breaks.map(x => x.key)).size, breaks.length)
  assert.deepEqual(breaks.filter(x => x.year).map(x => x.year), ["2027"])
})
test("Tasks: nothing left is no groups, and tasks on one day keep their order", () => {
  assert.deepEqual(remaining({ today }), [])
  assert.deepEqual(remaining({ today, tasks: ["b", "a", "c"].map(i => T(i, today)) })[0].tasks.map(t => t.id), ["b", "a", "c"])
})

test("a card starts exactly on the spot it grows out of", () => {
  const R = (left, top, width, height) => ({ left, top, width, height })
  const box = R(0, 200, 390, 600), logo = R(20, 260, 52, 52), from = R(96, 330, 278, 85), at = { x: 131, y: 361 }, scale = 44 / 52
  const f = folded({ box, logo, from, at, scale, round: 18 })
  // Undo it by hand: where does the open window over it land on the screen?
  const [ox, oy] = f.transformOrigin.match(/[-\d.]+/g).map(Number), [dx, dy, k] = f.transform.match(/[-\d.]+/g).map(Number)
  const [t, r, b, l] = f.clipPath.match(/[-\d.]+/g).map(Number), X = x => box.left + ox + dx + (x - ox) * k, Y = y => box.top + oy + dy + (y - oy) * k
  const near = (a, b) => assert.ok(Math.abs(a - b) < .6, `${a} is not ${b}`)
  near(X(l), 96); near(Y(t), 330); near(X(box.width - r), 374); near(Y(box.height - b), 415)
})
test("the pieces of a ring sit around it, from the top", () => {
  const c = { left: 0, top: 0, width: 60, height: 60 }, a = ringSpot(c, 0, 4), b = ringSpot(c, 2, 4)
  assert.ok(a.x > 30 && a.y < 30)
  assert.ok(b.x < 30 && b.y > 30)
})

test("a marker's name never repeats the kind its row already says", () => {
  assert.equal(markerName({ name: "Dates", subject: "Science 5" }, "Quiz"), "Science 5")
  assert.equal(markerName({ name: "Exam: สอบกลางภาค" }, "Exam"), "สอบกลางภาค")
  assert.equal(markerName({ name: "Sports day" }, "Event"), "Sports day")
  assert.equal(markerName({ name: "Quiz เรื่อง Rational" }, "Quiz"), "เรื่อง Rational")
  assert.equal(markerName({ name: "Exam week" }, "Exam"), "Exam week")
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
  const t = (id, end, o = {}) => ({ id, end, name: id, type: "normal", ...o }), today = "2026-12-23"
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

test("Tasks: what's left is split by subject, the most points first", () => {
  const t = [["a", "m", 10], ["b", "", 5], ["c", "m", 5], ["d", "s", 40], ["e", "x", undefined]].map(([id, s, p]) => ({ id, s, p }))
  const out = subjectShares(t, x => ({ key: x.s, short: x.s.toUpperCase() }), x => x.p)
  assert.deepEqual(out.map(x => [x.key, x.points, x.tasks.length]), [["s", 40, 1], ["m", 15, 2], ["", 5, 1], ["x", 0, 1]])
  assert.deepEqual(subjectShares([], () => ({}), () => 0), [])
})

test("bigDue says how long is left in one short line", () => {
  const f = (end, o) => bigDue(end, "2026-12-23", o)
  assert.deepEqual(f("2026-12-25"), { big: "2 days", tone: "", date: "Due Friday 25 December" })
  assert.equal(f("2026-12-23").big, "Today")
  assert.equal(f("2026-12-24").big, "Tomorrow")
  assert.deepEqual(f("2026-12-21"), { big: "2 days late", tone: "late", date: "Due Monday 21 December" })
  assert.equal(f("2026-12-21", { marker: true }).big, "2 days ago")
  assert.equal(f("2026-12-21", { guess: true }).tone, "")
  assert.equal(f("2027-01-02").date, "Due Saturday 2 January 2027")
  assert.equal(f("2026-12-21", { done: true }).big, "Done")
  assert.equal(f(""), null)
})

test("pop-ups say what changed and what is left", () => {
  const w = { name: "Lab", end: "2026-12-24", today: "2026-12-23" }
  assert.deepEqual(doneWords({ ...w, left: 5, onDay: 2 }), { title: "Lab done", sub: "5 tasks left" })
  assert.equal(doneWords({ ...w, left: 5, onDay: 0 }).title, "Thu 24 Dec is clear!")
  assert.equal(doneWords({ ...w, end: w.today, left: 1, onDay: 0 }).title, "Today is clear!")
  assert.deepEqual(doneWords({ ...w, left: 0, onDay: 0 }), { title: `${w.name} done`, sub: "That was the last one" })
  const pct = p => p.mode === "percent" ? p.value : Math.round(p.value / p.total * 100), n = ["Read", "Plan", "Write"]
  const at = (value, names) => ({ mode: "steps", value, total: 3, names })
  assert.deepEqual(movedWords(at(1, n), at(2, n), pct), { title: "Plan done", sub: "1 step to go" })
  assert.equal(movedWords(at(0), at(2), pct).title, "2 of 3 done")
  assert.equal(movedWords(at(2, n), at(1, n), pct).title, "1 of 3 done")
  assert.equal(movedWords(at(2), at(3), pct), null)
  assert.equal(movedWords(at(2), at(2), pct), null)
  assert.equal(movedWords(null, { mode: "percent", value: 40, total: 100 }, pct).title, "40% done")
  assert.equal(arrivedWords([]), null)
  assert.equal(arrivedWords([{ name: "Lab", end: "2026-12-24" }]).sub, "Just posted, due Thu 24 Dec")
  assert.equal(arrivedWords([{ name: "A" }, { name: "B" }]).title, "2 new class tasks")
})

/* ── One rule for "overdue", "left" and nameless tasks, wherever it's counted ── */
test("a task with no name never shows or counts, anywhere", () => {
  const blank = [{ id: "x", end: "" , type: "normal" }, { id: "y", name: "  ", end: day(1) }, { id: "z", name: "", end: day(-2) }]
  assert.equal(hasName(blank[0]), false)
  assert.deepEqual(remaining({ today, tasks: blank, late: new Set(["z"]) }), [])
  assert.equal(road({ tasks: blank, late: new Set(["z"]) }).reduce((n, s) => n + s.tasks.length, 0), 0)
  const w = splitWork({ tasks: blank, today })
  assert.equal(w.tasks.length + w.late.length, 0)
  assert.equal(build({ ...w }).length, 0)
})

test("an estimate counts as left for 30 days after its date, then only the Archive has it", () => {
  const g = d => T("g" + d, day(d), { type: "prediction" })
  assert.equal(staleGuess(g(-30), today), false)
  assert.equal(staleGuess(g(-31), today), true)
  assert.equal(staleGuess(T("n", day(-90)), today), false)          // only estimates
  const left = remaining({ today, tasks: [g(-3), g(-30), g(-31), g(-180)] }).flatMap(x => x.tasks.map(t => t.id))
  assert.deepEqual(left, ["g-30", "g-3"])
  assert.deepEqual(splitWork({ tasks: [g(-3), g(-180)], today }).tasks.map(t => t.id), ["g-3"])
})

test("every overdue number agrees: the road's button, the Tasks heading and Home", () => {
  const tasks = [T("a", day(-1)), T("b", day(-4)), T("c", day(-9)), T("d", day(-15)), T("e", day(-2)), T("f", day(-19)),
    T("old", day(-40)), T("ok", day(2)), T("g", day(-5), { type: "prediction" }), T("ticked", day(-3))]
  const done = { ticked: 1 }, isDone = t => !!done[t.id]
  // Home works it out from scratch, with the calendar's rules
  const home = splitWork({ tasks, today, done, mode: "tick" })
  const late = new Set(home.late.map(t => t.id))
  const button = road({ tasks, late, back: 8 }, isDone).reduce((n, s) => n + s.late, 0)
  const heading = remaining({ today, tasks, late, isDone }).find(g => g.name === "Overdue").tasks.length
  const homeCount = build({ ...home }, isDone).find(s => s.key === LATE).left
  assert.equal(late.size, 6)
  assert.deepEqual([button, heading, homeCount], [6, 6, 6])
})

test("the daily check asks about late work and the week ahead, once a day", () => {
  const tasks = [T("late", day(-3)), T("a", day(0)), T("b", day(7)), T("far", day(20)), T("none", "")], isLate = t => t.id === "late"
  const ids = o => { const p = checkPile({ tasks, today, isLate, ...o }); return [p.pile.map(t => t.id).join(), p.at, p.total, p.later] }
  assert.deepEqual(ids({}), ["late,a,b", 1, 3, 2])
  assert.deepEqual(ids({ seen: { late: "later", a: "moved" } }), ["b", 3, 3, 2])
  // Finished ones have left the list but still count; an unticked one is asked about again
  assert.deepEqual(ids({ seen: { gone: "done" } }), ["late,a,b", 2, 4, 2])
  assert.deepEqual(ids({ seen: { a: "done" } }), ["late,a,b", 1, 3, 2])
  assert.deepEqual(ids({ rest: true, seen: { late: "later", a: "later", b: "later" } }), ["far,none", 4, 5, 0])
  assert.deepEqual(checkPile({ today }), { pile: [], at: 1, total: 0, later: 0 })
})
test("a card is only thrown sideways, far or fast enough", () => {
  const s = { x: 0, y: 0, t: 0, phase: "wait" }
  assert.equal(deckMove(s, 5, 40, 50).phase, "off")
  assert.equal(deckMove(deckMove(s, 5, 40, 50), 200, 40, 90).phase, "off")
  assert.equal(deckMove(s, 60, 5, 400).action, null)
  assert.equal(deckMove(s, 60, 5, 60).action, "done")
  assert.equal(deckMove(s, -95, 5, 900).action, "later")
})
test("every filter has a word for finding nothing", () => {
  for (const f of SHOWS) if (f.id !== "all") assert.ok(f.none)
  const get = (id, o) => SHOWS.find(s => s.id === id).test({}, { late: false, days: null, pct: 0, mine: false, ...o })
  assert.equal(get("week", { days: 7 }), true); assert.equal(get("week", { days: null }), false); assert.equal(get("week", { days: -1, late: true }), false)
  assert.equal(get("fresh", {}), true); assert.equal(get("going", { pct: 20 }), true)
})
