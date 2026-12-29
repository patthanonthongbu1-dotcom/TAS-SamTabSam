import { test } from "node:test"
import assert from "node:assert/strict"
import { cleanCode, newCode, cleanName, nameProblem, ago, repliesWord, isNew, sawPost, onNow, onByTask, namesOf, helpOf, groupReports, ms, initials, peopleGroups, untilWhen, noteOf } from "./tas-class-state.js"

test("a class code survives how people type it", () => {
  assert.equal(cleanCode(" mango-33x "), "MANGO33X")
  assert.equal(cleanCode("มะม่วง"), "")
  for (let i = 0; i < 50; i++) assert.match(newCode(), /^[A-HJKMNP-Z2-9]{8}$/)
  assert.equal(newCode(n => new Uint8Array(n).fill(0).map((_, i) => i ? 0 : 255)), "AAAAAAAA")   // 255 is skipped, not wrapped
})
test("nicknames: Thai is fine, tricks aren't", () => {
  assert.equal(cleanName("  พลอย   ใส "), "พลอย ใส")
  for (const ok of ["Ploy", "น้ำ", "เจ", "J.J-2", "a".repeat(20)]) assert.equal(nameProblem(ok), "", ok)
  for (const bad of ["", "Moderator", "someone", "<b>", "🍓", "a/b", ".x", "a".repeat(21), "a\u200Bb"]) assert.notEqual(nameProblem(bad), "", bad)
})
test("how long ago", () => {
  const now = new Date(2026, 11, 28, 12).getTime(), h = 36e5
  assert.deepEqual([0, 5 * 6e4, 3 * h, 26 * h, 72 * h].map(d => ago(now - d, now)), ["Now", "5 min", "3 hr", "Yesterday", "3 days"])
  assert.equal(ago(new Date(2026, 10, 2).getTime(), now), "2 Nov")
  assert.equal(ago(new Date(2025, 10, 2).getTime(), now), "2 Nov 2025")
  assert.equal(ago(now + 9e4, now), "Now")   // a phone clock that runs slow
})
test("answers and replies are counted in words", () => {
  assert.deepEqual([0, 1, 2].map(n => repliesWord("q", n)), ["Answer", "1 answer", "2 answers"])
  assert.deepEqual([0, 1, 2].map(n => repliesWord("p", n)), ["Reply", "1 reply", "2 replies"])
})
test("new means since this device last looked", () => {
  const p = { id: "a", lastAt: { toMillis: () => 50 } }
  assert.equal(isNew(p, { at: 40 }), true); assert.equal(isNew(p, { at: 60 }), false)
  const s = sawPost({ at: 40, posts: { old: 30, b: 45 } }, "a", 50)
  assert.equal(isNew(p, s), false); assert.deepEqual(Object.keys(s.posts), ["b", "a"])
  assert.equal(isNew({ id: "a", lastAt: 51 }, s), true)
})
test("an hour later nobody is on it", () => {
  assert.deepEqual(onNow([{ id: 1, until: 5 }, { id: 2, until: 20 }, { id: 3, until: 30 }], 10).map(x => x.id), [3, 2])
  assert.equal(ms(undefined), 0)
})
test("initials, in Thai and English", () => {
  assert.deepEqual(["Ploy", "น้ำ ใส", "เจ", "J.J-2", "somchai jai dee", ""].map(initials), ["P", "นส", "จ", "JJ", "SJ", "?"])
})
test("people who need help come first, and nobody is missing", () => {
  const P = ["b", "a", "c", "d"].map(id => ({ id, name: id }))
  assert.deepEqual(peopleGroups(P, [{ id: "c", state: "help" }, { id: "b" }, { id: "left" }]).map(g => [g.title, g.list.map(p => p.id).join("")]), [["Needs help", "c"], ["Working", "b"], ["Everyone else", "ad"]])
  assert.equal(peopleGroups(P, [])[0].title, "Everyone")
})
test("a note clears when it says", () => {
  const now = new Date(2026, 11, 28, 22, 30).getTime()
  assert.equal(untilWhen("4", now) - now, 4 * 36e5); assert.equal(untilWhen("day", now) - now, 1.5 * 36e5)
  assert.equal(noteOf({ taskName: "Lab" }), "Lab"); assert.equal(noteOf({ note: "hi", taskName: "Lab" }), "hi")
})
test("two reports of one reply are one row", () => {
  const g = groupReports([{ id: "1", post: "p" }, { id: "2", post: "p", reply: "r" }, { id: "3", post: "p", reply: "r" }])
  assert.deepEqual(g.map(x => [x.reply, x.ids.length]), [["r", 2], ["", 1]])
})

test("who is on the same homework", () => {
  const now = 1000, people = new Map(["me", "mint", "pun", "beam"].map(id => [id, { id, name: id[0].toUpperCase() + id.slice(1) }]))
  const x = (id, task, state, until = 5000) => ({ id, task, state, until })
  const by = onByTask([x("pun", "t1", "work", 9000), x("mint", "t1", "help"), x("me", "t1", "work", 2000), x("beam", "t2", "work"),
    x("left", "t2", "work"), x("beam2", "t3", "work"), x("mint", "t4", "work", 900), { id: "pun", note: "Only a note", until: 5000 }], people, "me", now)
  assert.deepEqual([...by.keys()].sort(), ["t1", "t2"])          // nobody left the class, ran out, or has only a note
  assert.deepEqual(by.get("t1").map(r => r.id), ["me", "mint", "pun"])
  assert.equal(namesOf(by.get("t1"), people, "me"), "You, Mint and Pun")
  assert.equal(namesOf(by.get("t2"), people, "me"), "Beam")
  assert.equal(namesOf([x("mint"), x("pun")], people, "me"), "Mint and Pun")
  assert.equal(namesOf([x("me"), x("mint"), x("pun"), x("beam")], people, "me"), "You, Mint and 2 others")
  // You still count before you've picked a nickname
  assert.equal(namesOf(onByTask([x("me", "t1", "work")], new Map(), "me", now).get("t1"), new Map(), "me"), "You")
  assert.equal(helpOf(by.get("t1"), people, "me"), "Mint needs help")
  assert.equal(helpOf([x("mint", "", "help"), x("pun", "", "help")], people, "me"), "2 need help")
  assert.equal(helpOf([x("me", "", "help"), x("pun", "", "work")], people, "me"), "")
})
