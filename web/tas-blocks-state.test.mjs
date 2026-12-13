/* Tests for the pure Blocks state layer.
   Run from the repo root:  node --test web/ */

import test from "node:test"
import assert from "node:assert/strict"
import {
  dayKey, addDays, parseEntry, makeBlock, sanitizeBlocks, addBlock,
  moveBlock, removeBlock, updateBlock, progress, copyInto, inPart, MAX_BLOCKS
} from "./tas-blocks-state.js"

const b = (id, part, extra = {}) => ({ id, text: id, part, cat: "study", done: false, ...extra })
const ids = list => list.map(x => x.id).join(",")

test("dayKey is the local date, and addDays crosses month ends", () => {
  assert.equal(dayKey(new Date(2026, 9, 10, 2, 0)), "2026-10-10")
  assert.equal(addDays("2026-10-31", 1), "2026-11-01")
  assert.equal(addDays("2026-03-01", -1), "2026-02-28")
})

test("parseEntry honours a typed part prefix", () => {
  assert.deepEqual(parseEntry("Morning: math, systems of equations", "evening"),
    { text: "math, systems of equations", part: "morning" })
  assert.deepEqual(parseEntry("  OC story sketches ", "afternoon"),
    { text: "OC story sketches", part: "afternoon" })
})

test("addBlock lands at the end of its own part", () => {
  const l = [b("m1", "morning"), b("a1", "afternoon"), b("m2", "morning")]
  const out = addBlock(l, b("m3", "morning"))
  assert.equal(ids(out), "m1,a1,m2,m3")
  assert.equal(ids(addBlock([b("a1", "afternoon"), b("e1", "evening")], b("a2", "afternoon"))), "a1,a2,e1")
})

test("moveBlock reorders within and across parts", () => {
  const l = [b("m1", "morning"), b("m2", "morning"), b("a1", "afternoon")]
  assert.equal(ids(inPart(moveBlock(l, "m2", "morning", "m1"), "morning")), "m2,m1")
  const across = moveBlock(l, "m1", "afternoon", null)
  assert.equal(ids(inPart(across, "afternoon")), "a1,m1")
  assert.equal(ids(inPart(across, "morning")), "m2")
  assert.equal(moveBlock(l, "m1", "morning", "m1"), l)
})

test("sanitizeBlocks drops junk and upgrades a v1 block", () => {
  const out = sanitizeBlocks([null, { text: "" }, { id: "x", text: "ok", part: "night", cat: "fun", done: "yes", taskId: 4 }])
  assert.equal(out.length, 1)
  assert.deepEqual(out[0], { id: "x", text: "ok", mins: 30, done: false, cat: "other", emoji: "📌" })
  assert.deepEqual(sanitizeBlocks("nope"), [])
})

test("update, remove, progress", () => {
  let l = [b("m1", "morning"), b("m2", "morning")]
  l = updateBlock(l, "m1", { done: true, taskId: null })
  assert.equal("taskId" in l[0], false)
  assert.deepEqual(progress(l), { done: 1, total: 2 })
  assert.equal(ids(removeBlock(l, "m1")), "m2")
})

test("copyInto appends unticked copies and respects the cap", () => {
  const from = [b("m1", "morning", { done: true, taskId: "t1" })]
  const { blocks, copied } = copyInto(from, [b("e1", "evening")])
  assert.equal(copied, 1)
  assert.equal(blocks.length, 2)
  const copy = inPart(blocks, "morning")[0]
  assert.equal(copy.done, false)
  assert.equal(copy.taskId, "t1")
  assert.notEqual(copy.id, "m1")
  const full = Array.from({ length: MAX_BLOCKS }, (_, i) => makeBlock({ text: "x" + i, part: "morning" }))
  assert.equal(copyInto(from, full).copied, 0)
})

test("free time: kept by sanitize, protects its part, weighs nothing", async () => {
  const { sanitizeBlocks, isProtected, dayLoad } = await import("./tas-blocks-state.js")
  const l = sanitizeBlocks([
    { id: "f", text: "เวลาว่าง", part: "evening", cat: "free" },
    { id: "a", text: "Ex 1", part: "morning", cat: "study", taskId: "t1" },
    { id: "b", text: "Ex 1 again", part: "afternoon", cat: "study", taskId: "t1" },
    { id: "c", text: "Essay", part: "afternoon", cat: "study", taskId: "t2" },
    { id: "d", text: "chill with a link", part: "evening", cat: "free", taskId: "t3" },
  ])
  assert.equal(l.find(b => b.id === "f").cat, "free")
  assert.equal(isProtected(l, "evening"), true)
  assert.equal(isProtected(l, "morning"), false)
  const pts = { t1: 500, t2: 250, t3: 1000 }
  assert.equal(dayLoad(l, id => pts[id]), 750)   // t1 once, t3 on a free block ignored
})

/* ── v2: the timed day ───────────────────────────────── */
import {
  sanitizeDay, schedule, caution, suggestPush, shrinkPlan, applyShrink,
  applyOps, minsForPoints, toMin, fmtMin, fitsBeforeBed, reorder
} from "./tas-blocks-state.js"

const v = (id, mins, extra = {}) => ({ id, text: id, mins, done: false, ...extra })
const times = sched => sched.map(x => `${x.id}@${fmtMin(x.at)}-${fmtMin(x.end)}`).join(" ")

test("a v1 day is put in part order, morning first", () => {
  const d = sanitizeDay([
    { id: "e", text: "e", part: "evening", cat: "rest" },
    { id: "m1", text: "m1", part: "morning", cat: "study" },
    { id: "a", text: "a", part: "afternoon", cat: "project" },
    { id: "m2", text: "m2", part: "morning" },
  ])
  assert.equal(ids(d.blocks), "m1,m2,a,e")
  assert.deepEqual(d.blocks.map(b => b.emoji), ["📚", "📌", "🛠️", "☕"])
  assert.equal("start" in d, false)
})

test("sanitizeDay keeps real times only, and cleans steps and lengths", () => {
  const d = sanitizeDay({ start: "10:00", bedtime: "25:00", blocks: [
    v("a", 7, { steps: [{ t: "read" }, { t: " " }, null], fixedAt: "9:00", notes: "  " }),
    v("b", 9999),
  ] })
  assert.equal(d.start, "10:00")
  assert.equal("bedtime" in d, false)
  assert.equal(d.blocks[0].mins, 5)
  assert.equal(d.blocks[0].steps.length, 1)
  assert.equal("fixedAt" in d.blocks[0], false)
  assert.equal("notes" in d.blocks[0], false)
  assert.equal(d.blocks[1].mins, 480)
})

test("clock helpers", () => {
  assert.equal(toMin("09:30"), 570)
  assert.ok(Number.isNaN(toMin("9:30")))
  assert.equal(fmtMin(1470), "00:30")
  assert.equal(minsForPoints(500), 45)
  assert.equal(minsForPoints(100), 15)
  assert.equal(minsForPoints(7500), 180)
})

test("flexible blocks flow from the start and go around a fixed one, never split", () => {
  const d = { start: "10:00", blocks: [v("a", 60), v("lunch", 60, { fixedAt: "12:00" }), v("b", 90), v("c", 30)] }
  // b (90m) can't fit 11:00–12:00, so it goes after lunch; c then follows b
  assert.equal(times(schedule(d)), "a@10:00-11:00 lunch@12:00-13:00 b@13:00-14:30 c@14:30-15:00")
  const d2 = { start: "10:00", blocks: [v("a", 60), v("lunch", 60, { fixedAt: "12:00" }), v("b", 60)] }
  assert.equal(times(schedule(d2)), "a@10:00-11:00 lunch@12:00-13:00 b@11:00-12:00")
})

test("running late: a missed block moves to now, one in progress stays", () => {
  const d = { start: "09:00", blocks: [v("a", 60, { done: true }), v("b", 60), v("c", 60)] }
  // 10:30: b (10:00–11:00) is in progress, nothing moves
  assert.equal(times(schedule(d, { nowMin: toMin("10:30") })), "a@09:00-10:00 b@10:00-11:00 c@11:00-12:00")
  // 11:15: b's slot is over and it isn't ticked — it starts now, c follows
  assert.equal(times(schedule(d, { nowMin: toMin("11:15") })), "a@09:00-10:00 b@11:15-12:15 c@12:15-13:15")
})

test("bedtime is a wall, and caution reads the unfinished blocks", () => {
  const d = { start: "20:00", bedtime: "23:00", blocks: [v("a", 60), v("b", 60)] }
  let s = schedule(d)
  assert.equal(s.some(b => b.over), false)
  assert.deepEqual(caution(s, toMin("23:00")), { level: "green", finish: toMin("22:00"), spare: 60, over: 0 })
  s = schedule({ ...d, blocks: [v("a", 60), v("b", 100)] })
  assert.equal(caution(s, toMin("23:00")).level, "yellow")
  s = schedule({ ...d, blocks: [v("a", 60), v("b", 150)] })
  assert.equal(s[1].over, true)
  assert.deepEqual(caution(s, toMin("23:00")), { level: "red", finish: toMin("23:30"), spare: -30, over: 30 })
  assert.equal(caution(schedule({ ...d, blocks: [v("a", 600, { done: true })] }), toMin("23:00")).level, "green")
})

test("fitsBeforeBed refuses an add past the wall", () => {
  const d = { start: "21:00", blocks: [v("a", 90)] }
  assert.equal(fitsBeforeBed(d, v("b", 30)), true)
  assert.equal(fitsBeforeBed(d, v("b", 31)), false)
})

test("suggestPush: unlinked first, then latest-due, never fixed or done", () => {
  const d = { start: "19:00", blocks: [
    v("soon", 60, { taskId: "t1" }), v("late", 60, { taskId: "t2" }), v("free", 30),
    v("fixed", 60, { fixedAt: "22:00" }), v("done", 30, { done: true }),
  ] }
  const due = { t1: "2026-12-13", t2: "2026-12-20" }
  // 19:00 soon, 20:00 late, 21:00 free(→21:30), 22:00 fixed, done 23:00–23:30 → done blocks don't count
  assert.deepEqual(suggestPush(d, { dueOf: id => due[id] }), [])
  const heavy = { ...d, blocks: [...d.blocks, v("extra", 60, { taskId: "t1" })] }
  // extra lands 23:00–00:00 → red by 60; the unlinked 30m block goes first, then latest-due
  assert.deepEqual(suggestPush(heavy, { dueOf: id => due[id] }), ["free", "late"])
})

test("shrinkPlan previews proportional cuts, floors at 15m or half, applies only on request", () => {
  const d = { start: "21:00", blocks: [v("a", 60), v("b", 60), v("c", 30)] }   // ends 23:30, 30 over
  const { changes, after } = shrinkPlan(d)
  assert.ok(changes.length)
  for (const c of changes) assert.ok(c.to >= 15 && c.to >= c.from / 2 && c.to % 5 === 0)
  assert.equal(after.level !== "red", true)
  assert.equal(d.blocks[0].mins, 60)                    // untouched
  const next = applyShrink(d, changes)
  assert.equal(caution(schedule(next), toMin("23:00")).over, 0)
  // Not enough slack: everything goes to its floor and it says so
  const tight = shrinkPlan({ start: "22:30", blocks: [v("a", 20), v("b", 20), v("c", 20)] })
  assert.equal(tight.after.level, "red")
})

test("applyOps works on the current day and counts ops that no longer apply", () => {
  const d = { blocks: [v("a", 30), v("b", 30)] }
  const { day, skipped } = applyOps(d, [
    { op: "add", block: { text: "Essay", mins: 45, emoji: "✍️" }, beforeId: "b" },
    { op: "update", id: "a", patch: { mins: 60, fixedAt: "10:00", done: true } },
    { op: "tick", id: "b", done: true, at: 5 },
    { op: "remove", id: "gone" },
    { op: "set_start", start: "11:00" },
    { op: "nonsense" },
  ])
  assert.equal(skipped, 2)
  assert.equal(day.start, "11:00")
  assert.equal(day.blocks.map(b => b.text).join(","), "a,Essay,b")
  assert.deepEqual([day.blocks[0].mins, day.blocks[0].fixedAt, day.blocks[0].done], [60, "10:00", false])
  assert.deepEqual([day.blocks[2].done, day.blocks[2].doneAt], [true, 5])
  const un = applyOps(day, [{ op: "tick", id: "b", done: false }, { op: "update", id: "a", patch: { fixedAt: null } }]).day
  assert.equal("doneAt" in un.blocks[2], false)
  assert.equal("fixedAt" in un.blocks[0], false)
  const rep = applyOps(d, [{ op: "replace", blocks: [{ text: "x", mins: 20, done: true }] }]).day
  assert.deepEqual(rep.blocks.map(b => [b.text, b.done]), [["x", false]])
})

test("reorder moves within the whole day", () => {
  const l = [v("a", 5), v("b", 5), v("c", 5)]
  assert.equal(ids(reorder(l, "c", "a")), "c,a,b")
  assert.equal(ids(reorder(l, "a", null)), "b,c,a")
})

import { sanitizeTemplates, templateFromDay, templateOps, STARTER_TEMPLATES } from "./tas-blocks-state.js"

test("templates: saved without ids or ticks, applied as add or replace", () => {
  const day = { start: "10:00", blocks: [v("a", 60, { done: true, doneAt: 3, emoji: "📚", steps: [{ id: "s", t: "x", done: true }] }), v("b", 30)] }
  const tpl = templateFromDay(day, "  Study day ", "🧠")
  assert.equal(tpl.name, "Study day")
  assert.equal(tpl.start, "10:00")
  assert.deepEqual(tpl.blocks[0], { text: "a", mins: 60, emoji: "📚", steps: [{ t: "x" }] })
  assert.equal(templateFromDay({ blocks: [] }, "Empty"), null)
  assert.equal(sanitizeTemplates("x"), null)
  assert.equal(sanitizeTemplates([{ name: "", blocks: [v("a", 5)] }, { name: "ok", blocks: [] }]).length, 0)

  const added = applyOps({ blocks: [v("keep", 30)] }, templateOps(tpl)).day
  assert.equal(added.blocks.map(b => b.text).join(","), "keep,a,b")
  assert.equal(added.start, undefined)
  const replaced = applyOps({ blocks: [v("keep", 30)] }, templateOps(tpl, { replace: true })).day
  assert.equal(replaced.blocks.map(b => b.text).join(","), "a,b")
  assert.equal(replaced.start, "10:00")
  assert.equal(replaced.blocks[0].steps[0].done, false)
  for (const t of STARTER_TEMPLATES) assert.equal(sanitizeTemplates([t])[0].blocks.length, t.blocks.length)
})

import { sanitizeProposal, diffDays } from "./tas-blocks-state.js"

test("proposals are cleaned, and diffDays says what changes", () => {
  assert.equal(sanitizeProposal({ id: "p", day: "2026-1-5", ops: [{}] }), null)
  assert.equal(sanitizeProposal({ id: "p", day: "2026-01-05", ops: [] }), null)
  assert.equal(sanitizeProposal({ id: "p", day: "2026-01-05", ops: [{ op: "tick", id: "a" }] }).summary, "Changes to this day")
  const before = { blocks: [v("a", 30), v("b", 30), v("c", 30)] }
  const { day } = applyOps(before, [
    { op: "add", block: { id: "n", text: "New", mins: 15 } }, { op: "update", id: "a", patch: { mins: 45 } },
    { op: "remove", id: "c" }, { op: "set_start", start: "10:00" }])
  const d = diffDays(sanitizeDay(before), day)
  assert.deepEqual([[...d.added], [...d.changed], d.removed.map(b => b.id), d.start], [["n"], ["a"], ["c"], true])
})

import { isQuiz, taskBlock, QUIZ_MINS } from "./tas-blocks-state.js"

test("a quiz or exam becomes a revision block; homework keeps its points length", () => {
  const quiz = { id: "q", name: "Ch.3", subject: "Maths", type: "marker", markerType: "quiz" }
  const exam = { ...quiz, id: "e", markerType: "exam" }
  const event = { ...quiz, id: "v", markerType: "event" }
  const hw = { id: "h", name: "Worksheet", subject: "Science", type: "normal" }
  assert.deepEqual([quiz, exam, event, hw, null].map(isQuiz), [true, true, false, false, false])
  assert.deepEqual(taskBlock(quiz, 0), { taskId: "q", subject: "Maths", text: "Revise: Ch.3", mins: QUIZ_MINS, emoji: "📝" })
  assert.equal(taskBlock(exam, 0).text, "Revise: Ch.3")
  assert.deepEqual(taskBlock(hw, 500), { taskId: "h", subject: "Science", text: "Worksheet", mins: 45 })
  assert.equal(taskBlock({ id: "x", name: "n" }, 100).subject, undefined)
})
