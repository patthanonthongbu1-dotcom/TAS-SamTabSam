import test from "node:test"
import assert from "node:assert/strict"
import { opening, stagger, folded } from "./tas-road-motion.js"

const box = { left: 0, top: 400, width: 390, height: 444 }   // a bottom sheet
const nums = s => s.match(/-?[\d.]+/g).map(Number)

test("opening: a sheet starts as the button that opened it", () => {
  const btn = { left: 330, top: 10, width: 44, height: 44 }   // the ⋯ at the top, above the sheet
  const a = opening(box, btn, 22)
  const [t, r, b, l] = nums(a.clipPath)
  // A 44 by 44 window inside the sheet...
  assert.equal(box.width - l - r, 44)
  assert.equal(box.height - t - b, 44)
  assert.equal(t, 0)                       // at the sheet's top edge, nearest the button
  // ...moved up onto the button
  const [dx, dy] = nums(a.transform)
  assert.equal(dx, 0)
  assert.equal(dy, 32 - (400 + 22))        // button middle minus window middle
})

test("opening: a row inside the panel needs no moving", () => {
  const page = { left: 0, top: 60, width: 390, height: 700 }, row = { left: 16, top: 200, width: 358, height: 72 }
  const a = opening(page, row)
  assert.deepEqual(nums(a.transform), [0, 0])
  assert.deepEqual(nums(a.clipPath).slice(0, 4), [140, 16, 700 - 140 - 72, 16])
})

test("opening: odd rects", () => {
  // A size-0 point still gives a window of size 0, never negative
  const a = opening(box, { left: 100, top: 500, width: 0, height: 0 })
  const [t, r, b, l] = nums(a.clipPath)
  assert.ok([t, r, b, l].every(v => v >= 0))
  assert.equal(box.width - l - r, 0)
  // Bigger than the panel: the window is the whole panel
  const big = opening(box, { left: -50, top: 0, width: 900, height: 2000 })
  assert.deepEqual(nums(big.clipPath).slice(0, 4), [0, 0, 0, 0])
  // Off screen to the left: the window hugs the left edge
  assert.equal(nums(opening(box, { left: -300, top: 500, width: 40, height: 40 }).clipPath)[3], 0)
  // Missing or broken: nothing to grow from
  assert.equal(opening(box, null), null)
  assert.equal(opening(box, { left: NaN, top: 0, width: 1, height: 1 }), null)
})

test("stagger: a short ripple that stops growing", () => {
  assert.equal(stagger(0), 0)
  assert.equal(stagger(3), 105)
  assert.equal(stagger(50), stagger(8))
  assert.equal(stagger(-2), 0)
  assert.equal(stagger(2, 10, 1), 10)
})

test("folded still lines the logo up with where it came from", () => {
  const card = { left: 100, top: 300, width: 260, height: 90 }, logo = { left: 114, top: 320, width: 44, height: 44 }
  const f = folded({ box: card, logo, from: { left: 20, top: 200, width: 60, height: 60 }, at: { x: 50, y: 230 }, scale: 1 })
  assert.deepEqual(nums(f.transform), [50 - 136, 230 - 342, 1])
})
