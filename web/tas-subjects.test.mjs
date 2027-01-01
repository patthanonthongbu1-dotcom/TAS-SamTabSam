import { test } from "node:test"
import assert from "node:assert/strict"
import { sanitize, match, candidates, colorOf, label, TIMETABLE, subjectsOn, nextClass, schoolWeeks, dayPeriods, dayGrid, monthDays } from "./tas-subjects.js"

const items = sanitize([
  { name: "คณิตศาสตร์พื้นฐาน 5", short: "คณิต", color: "#2563EB", icon: "📐", aliases: ["คณิตพื้นฐาน"] },
  { name: "คณิตศาสตร์เพิ่มเติม", short: "คณิตเพิ่ม", color: "#dc2626" },
  { name: "ภาษาอังกฤษ", short: "อังกฤษ", color: "nope" },
  { name: "  ภาษาอังกฤษ " },   // duplicate, dropped
  { name: "" },               // empty, dropped
  null,
])

test("sanitize drops junk and dupes, fixes colours", () => {
  assert.equal(items.length, 3)
  assert.equal(items[0].color, "#2563eb")
  assert.equal(items[2].color, "#64748b")
  assert.equal(sanitize([{ name: "x", code: "bad code!" }])[0].code, "")
})

test("match: exact name, short, alias", () => {
  assert.equal(match("คณิตศาสตร์พื้นฐาน 5", items).short, "คณิต")
  assert.equal(match(" คณิต ", items).name, "คณิตศาสตร์พื้นฐาน 5")
  assert.equal(match("คณิตพื้นฐาน", items).name, "คณิตศาสตร์พื้นฐาน 5")
  assert.equal(match("ENGLISH", sanitize([{ name: "English" }])).name, "English")
})

test("match: unique prefix wins, ambiguous prefix is null", () => {
  assert.equal(match("ภาษาอังกฤษ (ครูบี)", items).name, "ภาษาอังกฤษ")
  assert.equal(match("คณิตศาสตร์", items), null)   // fits both maths
  assert.equal(match("ฟิสิกส์", items), null)
  assert.equal(match("", items), null)
})

test("colorOf", () => {
  assert.equal(colorOf("คณิตเพิ่ม", items), "#dc2626")
  assert.equal(colorOf("ไม่มี", items), null)
})

const tt = sanitize(TIMETABLE)

test("timetable: codes settle it, the three Englishes stay apart", () => {
  assert.equal(tt.length, 17)
  assert.equal(match("อ23212", tt).name, "English Reading & Writing")
  assert.equal(match("อ23204 งานพูด", tt).name, "English Communication")
  assert.equal(match("english-core", tt).code, "อ23102")
  assert.equal(match("Eng.Core", tt).code, "อ23102")
  assert.equal(match("T.Miles", tt).code, "อ23204")          // by teacher
  assert.equal(tt[9].teacher, "T.Allan")
  assert.equal(match("ว23210", tt).code, "ว23104")          // second code, as an alias
  assert.equal(match("อังกฤษ", tt), null)
  assert.equal(candidates("อังกฤษ", tt).length, 3)          // ambiguous, not unknown
  assert.equal(candidates("english", tt).length, 3)
  assert.equal(candidates("คณิต", tt).length, 2)
  assert.equal(match("คณิตศาสตร์พื้นฐาน 5", tt).code, "ค23102")
  assert.equal(match("island", tt), null)                   // short "IS" can't swallow it
  assert.equal(label(tt[0]), "ท23102 · ภาษาไทย")
})

test("listOrTimetable: falls back only when empty", async () => {
  const S = await import("./tas-subjects.js")
  assert.equal(S.listOrTimetable(undefined).length, S.TIMETABLE.length)
  assert.deepEqual(S.listOrTimetable([{ name: "X" }]).map(x => x.name), ["X"])
})

test("timetable aliases settle the spellings seen on the live calendar", async () => {
  const S = await import("./tas-subjects.js")
  const L = S.sanitize(S.TIMETABLE)
  const code = t => S.match(t, L)?.code ?? null
  assert.equal(code("Communications"), "อ23204")      // was Computer via "com"
  assert.equal(code("Communication"), "อ23204")
  assert.equal(code("Com"), "ว23104")
  assert.equal(code("Math Core"), "ค23102")
  assert.equal(code("Math Sup"), "ค23202")
  assert.equal(code("Health"), "พ23102")
  assert.equal(code("Science"), "ว23102")
  assert.equal(code("นาฎศิลป์"), "ศ23102")
  assert.equal(code("Thai"), "ท23102")
  assert.equal(code("Reading & Writting"), "อ23212")
  assert.equal(code("ประวัติสาสตร์"), "ส23104")
  assert.equal(code("Social (UNIT 1)"), "ส23102")
  assert.equal(code("คณิตศาสตร์"), null)              // two maths: still asked, never guessed
  assert.equal(code("Math"), null)
  assert.equal(code("อังกฤษ"), null)
})

test("search: every word narrows, best first, one typo forgiven", async () => {
  const S = await import("./tas-subjects.js")
  const L = S.sanitize(S.TIMETABLE)
  const codes = q => S.search(q, L).map(x => x.code)
  assert.deepEqual(codes("eng").sort(), ["อ23102", "อ23204", "อ23212"])
  assert.deepEqual(codes("eng core"), ["อ23102"])
  assert.deepEqual(codes("english > core"), ["อ23102"])
  assert.deepEqual(codes("คณิต core"), ["ค23102"])
  assert.deepEqual(codes("คณิต > เพิ่ม"), ["ค23202"])
  assert.deepEqual(codes("อ232").sort(), ["อ23204", "อ23212"])
  assert.equal(codes("Englsh core")[0], "อ23102")
  assert.equal(codes("คนิต").length, 2)
  assert.equal(codes("thai")[0], "ท23102")               // the exact alias beats Thai Dance
  assert.equal(codes("allan")[0], "อ23102")               // teacher
  assert.deepEqual(codes("zzzz"), [])
  assert.equal(codes("  ").length, L.length)
})

import { classPeriods, periodLabel } from "./tas-subjects.js"

test("timetable: a subject's period on a given day", () => {
  assert.deepEqual(classPeriods("ค23102", "2026-11-17"), [3])     // Tuesday, a 3–4 block
  assert.deepEqual(classPeriods("อ23212", "2026-11-20"), [7])     // Friday
  assert.deepEqual(classPeriods("อ23212", "2026-11-16"), [3])     // Monday
  assert.deepEqual(classPeriods("อ23102", "2026-11-18"), [7])     // Wednesday
  assert.deepEqual(classPeriods("ว23210", "2026-11-16"), [1])     // the shared EP Com block
  assert.deepEqual(classPeriods("ค23102", "2026-11-14"), [])      // Saturday
  assert.deepEqual(classPeriods("ค23102", "junk"), [])
  assert.equal(periodLabel(7), "คาบ 7 · 13:20")
  assert.equal(periodLabel(11), "")
})

test("the subjects of a day, in order, each once", () => {
  const all = sanitize(TIMETABLE), names = d => subjectsOn(d, all).map(s => s.code)
  assert.deepEqual(names("2027-01-05"), ["ส23102", "I23202", "ค23102", "ค23202", "ว23206"])   // Tuesday, with double periods
  assert.deepEqual(names("2027-01-09"), [])                       // Saturday
  assert.deepEqual(names(""), []); assert.deepEqual(names("nope"), [])
  assert.deepEqual(subjectsOn("2027-01-05", []), [])
})
test("the next class is never the same day, and skips the weekend", () => {
  assert.equal(nextClass("ส23102", "2027-01-05"), "2027-01-06")   // Tue → Wed
  assert.equal(nextClass("อ23102", "2027-01-08"), "2027-01-11")   // Fri → Mon
  assert.equal(nextClass("I23202", "2027-01-05"), "2027-01-12")   // once a week
  assert.equal(nextClass("พ99999", "2027-01-05"), ""); assert.equal(nextClass("", "2027-01-05"), ""); assert.equal(nextClass("ส23102", "bad"), "")
})

test("days off: the next class jumps over them", () => {
  assert.equal(nextClass("ส23102", "2027-01-05", ["2027-01-06"]), "2027-01-07")
  assert.equal(nextClass("อ23102", "2027-01-08", ["2027-01-11"]), "2027-01-13")
  assert.equal(nextClass("I23202", "2027-01-05", ["2027-01-12", "2027-01-19"]), "2027-01-26")   // a long holiday
  assert.equal(nextClass("พ99999", "2027-01-05", ["2027-01-06"]), "")
})
test("the schedule's weeks and days", () => {
  assert.deepEqual(schoolWeeks("2026-12-31", 2), [["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01"], ["2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07", "2027-01-08"]])
  assert.equal(schoolWeeks("2027-01-09")[0][0], "2027-01-11"); assert.equal(schoolWeeks("2027-01-10")[0][0], "2027-01-11")   // Sat, Sun
  assert.deepEqual(schoolWeeks("bad"), [])
  const all = sanitize(TIMETABLE), com = all.find(s => s.code === "ว23104")
  assert.equal(dayPeriods("2027-01-04", all, com)[0][1], com)       // the shared period shows the one asked for
  assert.deepEqual(dayPeriods("2027-01-05", all).map(x => x[0]), [1, 2, 3, 4, 6, 7, 8, 9])
  assert.deepEqual(dayPeriods("2027-01-09", all), [])
})

test("the picker's grid: double periods are one cell, lunch and clubs show", () => {
  const all = sanitize(TIMETABLE), g = d => dayGrid(d, all).map(x => `${x.p}${x.span > 1 ? "-" + (x.p + x.span - 1) : ""} ${x.slot || x.subject.code}`)
  assert.deepEqual(g("2027-01-05"), ["1 ส23102", "2 I23202", "3-4 ค23102", "5 พักกลางวัน", "6-7 ค23202", "8-9 ว23206", "10 EAC"])
  assert.deepEqual(g("2027-01-08"), ["1 ชุมนุม", "2 อ23102", "3 ค23102", "4 ง23102", "5 พักกลางวัน", "6 ว23102", "7 อ23212"])
  assert.deepEqual(g("2027-01-09"), [])
  assert.deepEqual([monthDays("2027-01").slice(0, 5), monthDays("2027-01").length, monthDays("2028-02").at(-1)], [["", "", "", "", "2027-01-01"], 35, "2028-02-29"])
})
