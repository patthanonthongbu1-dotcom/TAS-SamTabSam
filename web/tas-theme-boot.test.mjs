import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import vm from "node:vm"

const SRC = readFileSync(new URL("./tas-theme-boot.js", import.meta.url), "utf8")

// Runs the boot script on a fresh page: saved storage, device dark or not.
// `now` is pinned outside December unless a test says otherwise, so the
// Christmas season never leaks into the tests that aren't about it.
function fakeDate(iso) {
  const fixed = new Date(iso)
  return class extends Date { constructor(...a) { super(...(a.length ? a : [fixed])) } }
}
function boot(saved = {}, deviceDark = false, { now = "2026-06-15T09:00:00", search = "", phone = false, roadOnly = false, always = false } = {}) {
  const store = new Map(Object.entries(saved))
  const listeners = []
  const meta = { content: "", setAttribute(k, v) { this[k] = v } }
  const html = { dataset: {}, style: {} }
  const win = {
    localStorage: {
      getItem: k => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: k => store.delete(k)
    },
    matchMedia: q => ({ matches: q.includes("max-width") ? phone : deviceDark, addEventListener: (_, fn) => listeners.push(fn) }),
    document: {
      currentScript: { hasAttribute: a => (roadOnly && a === "data-road-only") || (always && a === "data-road-always") },
      documentElement: html,
      querySelector: () => meta,
      createElement: () => ({ remove() {} }),
      head: { appendChild: () => {} },
      dispatchEvent: () => {}
    },
    CustomEvent: class { constructor(t) { this.type = t } },
    Date: fakeDate(now),
    location: { search }
  }
  win.window = win
  vm.runInNewContext(SRC, win)
  return { theme: () => html.dataset.theme, store, win, meta, flip: dark => { win.matchMedia = () => ({ matches: dark }); deviceDark = dark } }
}

test("a first visit gets Road, and nothing is saved for them", () => {
  const p = boot()
  assert.equal(p.theme(), "light")
  assert.equal(road(p), "")
  assert.equal(p.win.tasThemeChoice(), "road")
  assert.equal(p.store.has("tas_theme"), false)
})

test("after the move, a saved theme is never changed", () => {
  for (const t of ["sky", "light", "paper", "dark", "road"])
    assert.equal(boot({ tas_theme: t, tas_theme_road: "1" }).win.tasThemeChoice(), t)
})

test("sky, and a 'dark' TAS saved by itself, move to Road once, from any page", () => {
  for (const [saved, o] of [[{ tas_theme: "sky", tas_theme_sky: "1" }], [{ tas_theme: "sky" }, { roadOnly: true }], [{ tas_theme: "dark" }]]) {
    const p = boot(saved, false, o)
    assert.equal(road(p), "")
    assert.equal(p.store.get("tas_theme"), "road")
    assert.equal(p.store.get("tas_road_hello"), "1")
    assert.equal(p.win.tasLegacyTheme(), saved.tas_theme)
    p.win.tasApplyTheme("sky")
    assert.equal(boot(Object.fromEntries(p.store)).win.tasThemeChoice(), "sky")
  }
})

test("a Dark they picked stays, and Class moves nobody", () => {
  assert.equal(boot({ tas_theme: "dark", tas_theme_sky: "1" }).theme(), "dark")
  assert.equal(boot({ tas_theme: "sky" }, false, { always: true }).store.get("tas_theme"), "sky")
})

test("the Legacy tab remembers the last older theme", () => {
  const p = boot()
  assert.equal(p.win.tasLegacyTheme(), "sky")
  p.win.tasApplyTheme("paper"); p.win.tasApplyTheme("road")
  assert.equal(p.win.tasLegacyTheme(), "paper")
})

test("light and paper choices survive the move", () => {
  assert.equal(boot({ tas_theme: "light" }).theme(), "light")
  assert.equal(boot({ tas_theme: "paper" }).theme(), "paper")
})

test("sky follows a dark device", () => {
  const p = boot({ tas_theme: "sky", tas_theme_road: "1" }, true)
  assert.equal(p.theme(), "sky-dark")
  assert.equal(p.win.tasIsDark(), true)
  assert.equal(p.win.tasThemeChoice(), "sky")   // the choice, not the resolved attribute
  assert.equal(p.meta.content, "#0b1530")
})

test("a pick is saved and applied, junk falls back to sky", () => {
  const p = boot()
  p.win.tasApplyTheme("paper")
  assert.equal(p.theme(), "paper")
  assert.equal(p.store.get("tas_theme"), "paper")
  p.win.tasApplyTheme("neon")
  assert.equal(p.theme(), "sky")
  assert.equal(boot({ tas_theme: "neon", tas_theme_road: "1" }).theme(), "sky")
})

test("storage that throws still paints Road", () => {
  const html = { dataset: {}, style: {} }
  const broken = { getItem() { throw new Error("blocked") }, setItem() { throw new Error("blocked") } }
  const win = { localStorage: broken, document: { documentElement: html, querySelector: () => null, dispatchEvent() {}, createElement: () => ({}), head: { appendChild() {} } }, CustomEvent: class {}, Date: fakeDate("2026-06-15T09:00:00") }
  win.window = win
  vm.runInNewContext(SRC, win)
  assert.equal(html.dataset.theme, "light")
  assert.equal(html.dataset.road, "")
})

// ── Christmas: Sky with data-season="xmas", all of December ──
const season = p => p.win.document.documentElement.dataset.season

test("December turns Christmas on, over whatever was saved", () => {
  const p = boot({ tas_theme: "paper", tas_theme_road: "1" }, false, { now: "2026-12-01T00:05:00" })
  assert.equal(season(p), "xmas")
  assert.equal(p.theme(), "sky")
  assert.equal(p.win.tasThemeChoice(), "xmas")
  assert.equal(p.store.get("tas_theme"), "paper")   // the saved theme is left alone
  assert.equal(p.meta.content, "#fbf3e6")
})

test("November and January have no season", () => {
  for (const now of ["2026-11-30T23:59:00", "2027-01-01T00:00:00"]) {
    const p = boot({ tas_theme: "paper", tas_theme_road: "1" }, false, { now })
    assert.equal(season(p), undefined)
    assert.equal(p.theme(), "paper")
    assert.equal(p.win.tasXmasSeason(), false)
  }
})

test("Christmas follows a dark device", () => {
  const p = boot({ tas_theme: "sky", tas_theme_road: "1" }, true, { now: "2026-12-24T20:00:00" })
  assert.equal(p.theme(), "sky-dark")
  assert.equal(season(p), "xmas")
  assert.equal(p.win.tasIsDark(), true)
  assert.equal(p.meta.content, "#10241a")
})

test("picking another theme in December turns it off for that year only", () => {
  const p = boot({ tas_theme: "sky", tas_theme_road: "1" }, false, { now: "2026-12-10T12:00:00" })
  p.win.tasApplyTheme("light")
  assert.equal(season(p), undefined)
  assert.equal(p.theme(), "light")
  assert.equal(p.store.get("tas_xmas_off"), "2026")
  const sameYear = boot(Object.fromEntries(p.store), false, { now: "2026-12-20T12:00:00" })
  assert.equal(season(sameYear), undefined)
  const nextYear = boot(Object.fromEntries(p.store), false, { now: "2027-12-01T12:00:00" })
  assert.equal(season(nextYear), "xmas")
})

test("picking Christmas brings it back", () => {
  const p = boot({ tas_theme: "sky", tas_theme_road: "1", tas_xmas_off: "2026" }, false, { now: "2026-12-10T12:00:00" })
  assert.equal(season(p), undefined)
  assert.equal(p.win.tasXmasSeason(), true)
  p.win.tasApplyTheme("xmas")
  assert.equal(season(p), "xmas")
  assert.equal(p.store.has("tas_xmas_off"), false)
})

test("?season=xmas previews it outside December", () => {
  const p = boot({}, false, { search: "?season=xmas" })
  assert.equal(season(p), "xmas")
  assert.equal(p.win.tasXmasSeason(), true)
})

test("outside December a pick doesn't write an opt-out", () => {
  const p = boot()
  p.win.tasApplyTheme("paper")
  assert.equal(p.store.has("tas_xmas_off"), false)
})

// ── Mods: Christmas all year ──
test("a mod gets Christmas outside December", () => {
  const p = boot({ tas_theme: "sky", tas_theme_road: "1", tas_xmas_mod: "1" }, false, { now: "2026-06-15T09:00:00" })
  assert.equal(season(p), "xmas")
  assert.equal(p.win.tasXmasSeason(), true)
})

test("tasSetXmasMod turns it on and off live, and remembers", () => {
  const p = boot({ tas_theme: "sky", tas_theme_road: "1" }, false, { now: "2026-03-03T09:00:00" })
  assert.equal(season(p), undefined)
  p.win.tasSetXmasMod(true)
  assert.equal(season(p), "xmas")
  assert.equal(p.store.get("tas_xmas_mod"), "1")
  p.win.tasSetXmasMod(false)
  assert.equal(season(p), undefined)
  assert.equal(p.store.has("tas_xmas_mod"), false)
})

test("a mod can still turn it off, and back on", () => {
  const p = boot({ tas_xmas_mod: "1" }, false, { now: "2026-04-10T09:00:00" })
  p.win.tasApplyTheme("paper")
  assert.equal(season(p), undefined)
  assert.equal(p.theme(), "paper")
  p.win.tasApplyTheme("xmas")
  assert.equal(season(p), "xmas")
})

test("losing mod outside December takes it away; in December it stays", () => {
  const june = boot({ tas_theme: "sky", tas_theme_road: "1", tas_xmas_mod: "1" }, false, { now: "2026-06-15T09:00:00" })
  june.win.tasSetXmasMod(false)
  assert.equal(season(june), undefined)
  const dec = boot({ tas_theme: "sky", tas_theme_road: "1", tas_xmas_mod: "1" }, false, { now: "2026-12-15T09:00:00" })
  dec.win.tasSetXmasMod(false)
  assert.equal(season(dec), "xmas")
})

// ── Road: every screen, over the light base ──
const road = p => p.win.document.documentElement.dataset.road
const picked = { tas_theme: "road", tas_theme_road: "1" }

test("Road on a phone is the light base plus data-road, even on a dark device", () => {
  const p = boot(picked, true, { phone: true })
  assert.equal(road(p), "")
  assert.equal(p.theme(), "light")
  assert.equal(p.win.tasIsDark(), false)
  assert.equal(p.win.tasThemeChoice(), "road")
  assert.equal(p.meta.content, "#ffffff")
})

test("Road is the same theme on a computer", () => {
  const p = boot(picked)
  assert.equal(road(p), "")
  assert.equal(p.theme(), "light")
  assert.equal(p.win.tasThemeChoice(), "road")
})

test("no other theme ever gets data-road", () => {
  for (const t of ["sky", "dark", "light", "paper"])
    assert.equal(road(boot({ tas_theme: t, tas_theme_road: "1" }, false, { phone: true })), undefined)
})

test("December never covers Road, picked or default, nor for a mod", () => {
  for (const saved of [picked, {}, { ...picked, tas_xmas_mod: "1" }]) {
    const p = boot(saved, false, { phone: true, now: "2026-12-10T12:00:00" })
    assert.equal(season(p), undefined)
    assert.equal(road(p), "")
    assert.equal(p.win.tasXmasSeason(), true)   // still offered in the picker
  }
})

test("Christmas picked over Road stays for the season, then Road comes back", () => {
  const p = boot(picked, false, { phone: true, now: "2026-12-10T12:00:00" })
  p.win.tasApplyTheme("xmas")
  assert.equal(season(p), "xmas")
  assert.equal(road(p), undefined)
  const later = boot(Object.fromEntries(p.store), false, { phone: true, now: "2026-12-20T12:00:00" })
  assert.equal(season(later), "xmas")
  const jan = boot(Object.fromEntries(p.store), false, { phone: true, now: "2027-01-02T12:00:00" })
  assert.equal(road(jan), "")
  p.win.tasApplyTheme("road")
  assert.equal(season(p), undefined)
  assert.equal(road(p), "")
  assert.equal(p.store.has("tas_xmas_on"), false)
})

test("data-road-only never touches a page unless Road is on", () => {
  for (const [saved, on] of [[{}, true], [{ tas_theme: "paper" }, false], [picked, true]]) {
    const p = boot(saved, false, { phone: true, roadOnly: true })
    assert.equal(p.theme(), undefined)
    assert.equal(road(p), on ? "" : undefined)
    assert.deepEqual(Object.fromEntries(p.store), saved.tas_theme_road ? saved : { ...saved, tas_theme_sky: "1", tas_theme_road: "1" })   // only that the move is behind them
  }
})

test("Class is always Road, even at Christmas, and saves nothing", () => {
  for (const saved of [{}, { tas_theme_road: "1", tas_theme: "dark" }, { tas_theme_road: "1", tas_theme: "sky", tas_xmas_on: "2026", tas_xmas_mod: "1" }]) {
    const p = boot(saved, true, { always: true, now: "2026-12-20T09:00:00", search: "?season=xmas" })
    assert.equal(p.theme(), "light"); assert.equal(road(p), "")
    assert.deepEqual(Object.fromEntries(p.store), saved)
  }
})
