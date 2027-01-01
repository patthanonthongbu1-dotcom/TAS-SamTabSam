import { test } from "node:test"
import assert from "node:assert/strict"
import { codeProblem, normalizeUrl, canShorten, usedNow, splitRecent, pageFor, moved, pdfName } from "./tools-state.js"

test("links: what students paste, and nothing unsafe", () => {
  assert.equal(normalizeUrl(" docs.google.com/a ").url, "https://docs.google.com/a")
  assert.equal(normalizeUrl("http://x.co").url, "http://x.co/")
  for (const bad of ["", "javascript:alert(1)", "ftp://x.co", "hello", "https://x.co/" + "a".repeat(2000)]) assert.ok(normalizeUrl(bad).error, bad.slice(0, 30))
  assert.equal(codeProblem("math-4"), "")
  for (const bad of ["ab", "a b c", "calendar", "ก๊อก", "a".repeat(25)]) assert.ok(codeProblem(bad), bad)
})
test("only real links that aren't short yet can be shortened", () => {
  const base = "https://tas-33.netlify.app/r/"
  for (const yes of ["https://docs.google.com/a", "docs.google.com/a?b=1", " tas-33.netlify.app/calendar.html "]) assert.equal(canShorten(yes, base), true, yes)
  for (const no of ["", "hello", "3.14", "see x.co now", "mailto:a@x.co", base + "abc", "tas-33.netlify.app/r/abc", "https://nope"]) assert.equal(canShorten(no, base), false, no)
})
test("recent tools come first, once each", () => {
  const keys = ["qr", "link", "pdf", "convert", "widget", "inone"]
  assert.deepEqual(splitRecent(keys, []), { lately: [], rest: keys })
  let r = null
  for (const k of ["qr", "pdf", "qr"]) r = usedNow(r, k)
  assert.deepEqual(r, ["qr", "pdf"])
  assert.deepEqual(splitRecent(keys, r), { lately: ["qr", "pdf"], rest: ["link", "convert", "widget", "inone"] })
  // A tool that's gone, a damaged save, and never more than three
  assert.deepEqual(splitRecent(keys, ["gone", 4, "link"]).lately, ["link"])
  assert.deepEqual(splitRecent(keys, "oops").rest, keys)
  assert.equal(splitRecent(keys, keys).lately.length, 3)
})
test("a photo sits whole and centred on its page", () => {
  for (const [w, h] of [[3000, 4000], [4000, 3000], [500, 5000], [1000, 1000]]) {
    const p = pageFor(w, h)
    assert.equal(p.page[0] > p.page[1], w > h)
    assert.ok(Math.abs(p.w / p.h - w / h) < 1e-9)
    assert.ok(p.x >= 17.99 && p.y >= 17.99 && Math.min(p.x, p.y) < 18.01)
    assert.ok(Math.abs(p.x * 2 + p.w - p.page[0]) < 1e-9 && Math.abs(p.y * 2 + p.h - p.page[1]) < 1e-9)
  }
  assert.deepEqual(pageFor(300, 200, "photo"), { page: [300, 200], x: 0, y: 0, w: 300, h: 200 })
})
test("moving a photo, and naming the file", () => {
  const l = ["a", "b", "c", "d"]
  assert.deepEqual(moved(l, 0, 2), ["b", "c", "a", "d"])
  assert.deepEqual(moved(l, 3, 0), ["d", "a", "b", "c"])
  assert.deepEqual(moved(l, 1, 99), ["a", "c", "d", "b"])
  assert.deepEqual(moved(l, 9, 0), l)
  assert.deepEqual(l, ["a", "b", "c", "d"])
  assert.deepEqual(["Math 4", "a/b:c.pdf", "  ", "ใบงาน 4"].map(pdfName), ["Math 4.pdf", "a b c.pdf", "photos.pdf", "ใบงาน 4.pdf"])
})
