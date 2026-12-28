import { test } from "node:test"
import assert from "node:assert/strict"
import { plusState, safeBack } from "./tas-road-nav.js"

test("the + shows only for a yes, and only its space is held while asking", () => {
  assert.equal(plusState(true, false), "on")
  assert.equal(plusState(false, true), "off")
  assert.equal(plusState(undefined, true), "hold")
  assert.equal(plusState(undefined, false), "off")
  assert.equal(plusState("yes", false), "off")
})

test("Format's Back only goes to our own pages", () => {
  assert.equal(safeBack("calendar.html?view=todo"), "calendar.html?view=todo")
  assert.equal(safeBack("tools-qr.html"), "tools-qr.html")
  assert.equal(safeBack("class.html"), "class.html")
  for (const bad of ["https://evil.example", "//evil.example", "javascript:alert(1)", "announce.html", "", null])
    assert.equal(safeBack(bad), "calendar.html")
})
