import { test } from "node:test"
import assert from "node:assert/strict"
import { swipeStep, pull, holdAt, letGo, DEAD, FAR, HOLD_MS, TAP_MS } from "./tas-road-touch.js"

const run = (pts, s = { x: 100, y: 300, phase: "wait" }) => pts.reduce((st, [x, y]) => swipeStep(st, x, y), s)

test("a swipe right past the line marks done; left opens progress", () => {
  assert.equal(run([[115, 302], [160, 305], [100 + FAR + 5, 306]]).action, "done")
  assert.equal(run([[85, 301], [40, 303], [100 - FAR - 5, 304]]).action, "progress")
})

test("letting go early does nothing: the row springs back", () => {
  const s = run([[115, 300], [150, 301]])
  assert.equal(s.phase, "on")
  assert.equal(s.action, null)
  assert.ok(s.dx > 0 && s.dx < FAR)
})

test("the row follows the finger, and gets heavier only far past the line", () => {
  assert.equal(run([[115, 300], [170, 300]]).dx, 70)
  assert.equal(pull(FAR * 1.4), FAR * 1.4)
  assert.ok(pull(400) < 400 && pull(400) > FAR * 1.4)
  assert.equal(pull(-400), -pull(400))
})

test("a scroll never swipes: up or down first, and the row stays put for good", () => {
  const s = run([[103, 320]])
  assert.equal(s.phase, "off")
  assert.equal(run([[300, 330]], s).phase, "off")             // sideways later still doesn't count
  assert.equal(run([[105, 340], [250, 345]]).phase, "off")
})

test("small wobbles and diagonal drags don't start a swipe", () => {
  const s = run([[100 + DEAD - 1, 300 + DEAD - 1]])
  assert.equal(s.phase, "wait"); assert.equal(s.dx, 0)
  const diag = run([[115, 311]])                              // more sideways than down, but not by enough
  assert.equal(diag.phase, "wait")
})

test("a tap is not a swipe, so the row's buttons still work", () => {
  const s = run([[101, 301], [102, 300]])
  assert.equal(s.phase, "wait")
  assert.equal(s.action ?? null, null)
})

test("hold to delete fills over 0.8s, and only a full hold deletes", () => {
  assert.equal(HOLD_MS, 800)
  assert.deepEqual(holdAt(0), { p: 0, done: false })
  assert.deepEqual(holdAt(400), { p: 0.5, done: false })
  assert.deepEqual(holdAt(HOLD_MS), { p: 1, done: true })
  assert.deepEqual(holdAt(2000), { p: 1, done: true })
})

test("letting go: a quick tap asks with the dialog, a half hold cancels, a full one deletes", () => {
  assert.equal(letGo(80), "tap")
  assert.equal(letGo(TAP_MS - 1), "tap")
  assert.equal(letGo(TAP_MS), "cancel")
  assert.equal(letGo(HOLD_MS - 1), "cancel")
  assert.equal(letGo(HOLD_MS), "done")
})
