import { test } from "node:test"
import assert from "node:assert/strict"
import * as S from "./tas-todo-state.js"
import { sanitizeChanges, howMany, forClass, reviewText, outdated, todoAfter } from "./tas-claude-changes.js"

const wrap = (...changes) => ({ id: "p", kind: "changes", createdAt: 1, changes, lines: changes.map(c => ({ text: c.op, detail: "", class: false })) })
const state = (task = {}, progress = null, todo = []) => ({ task: id => task[id] || null, progress: () => progress, todo })

test("only whole, known lists get through", () => {
  const good = wrap({ op: "done", id: "a", done: true })
  assert.equal(sanitizeChanges(good).changes.length, 1)
  assert.equal(sanitizeChanges({ ...good, kind: undefined, day: "2026-12-28", ops: [{}] }), null)
  assert.equal(sanitizeChanges(wrap({ op: "done", id: "a" }, { op: "launch" })), null)
  assert.equal(sanitizeChanges({ ...good, lines: [] }), null, "nothing hidden from the review")
  assert.equal(sanitizeChanges(wrap()), null)
})

test("the review names everything and flags the class", () => {
  const p = wrap({ op: "done", id: "a" }, { op: "delete_task", id: "b", personal: false, was: {} })
  p.lines[1] = { text: "Delete: Lab", detail: "due 5 Jan", class: true }
  assert.equal(howMany(p), "2 changes")
  assert.equal(forClass(p), true)
  assert.equal(forClass(wrap({ op: "edit_task", id: "a", personal: true })), false)
  assert.equal(reviewText(p), "done\n\nDelete: Lab\ndue 5 Jan\nEveryone in the class sees this")
})

test("a task edited since is refused; one already changed is fine", () => {
  const p = wrap({ op: "edit_task", id: "a", was: { end: "2026-12-31", note: null }, patch: { end: "2027-01-01", note: "x" } })
  assert.equal(outdated(p, state({ a: { name: "A", end: "2026-12-31", note: "" } })), null)
  assert.equal(outdated(p, state({ a: { name: "A", end: "2027-01-01", note: "x" } })), null)
  assert.match(outdated(p, state({ a: { name: "A", end: "2026-12-30" } })), /edited/)
  assert.match(outdated(p, state()), /deleted/)
  assert.equal(outdated(wrap({ op: "delete_task", id: "a", was: { name: "A" } }), state()), null)
})

test("progress is compared by value", () => {
  const was = { mode: "steps", value: 1, total: 3 }, p = wrap({ op: "progress", id: "a", was, next: { ...was, value: 2 } })
  assert.equal(outdated(p, state({ a: { name: "A" } }, { total: 3, value: 1, mode: "steps" })), null)
  assert.match(outdated(p, state({ a: { name: "A" } }, { ...was, value: 3 })), /progress/)
})

test("To Do changes run in order, and adding twice adds once", () => {
  const items = [S.makeItem({ source: "shared", ref: "a" }), S.makeItem({ source: "note", text: "glue", order: 1 })]
  const add = { op: "todo_add", item: { id: "n", ref: "b", source: "shared", text: "", notes: "", createdAt: 9 } }
  const out = todoAfter(items, [add, add, { op: "todo_move", id: items[1].id, beforeId: items[0].id }, { op: "todo_note", id: "n", notes: "hi" }], S)
  assert.deepEqual(out.map(i => [i.ref || i.text, i.order, i.notes]), [["glue", 0, ""], ["a", 1, ""], ["b", 2, "hi"]])
  assert.match(outdated(wrap({ op: "todo_note", id: "zz", was: "", notes: "x" }), state({}, null, items)), /To Do/)
})
