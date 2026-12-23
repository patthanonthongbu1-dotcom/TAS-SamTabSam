import { test } from "node:test"
import assert from "node:assert/strict"
import { plusState } from "./tas-nav.js"

test("the + shows only on a plain yes", () => {
  assert.equal(plusState(true, false), "on")
  assert.equal(plusState(false, true), "off")          // the hint never outranks the answer
  assert.equal(plusState("yes", false), "off")
})

test("while the check runs, the hint holds the space but never shows the +", () => {
  assert.equal(plusState(undefined, true), "hold")
  assert.equal(plusState(Promise.resolve(true), true), "hold")
  assert.equal(plusState(undefined, false), "off")
})
