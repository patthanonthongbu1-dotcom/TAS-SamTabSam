/* ─────────────────────────────────────────────────────────────
   Road on the calendar: the tab row, the ⋯ sheet, and (further down)
   what each tab draws.

   calendar.html still owns the data and every action. It hands this file
   its helpers through initRoad, the way it does for the To Do list and
   the day report, so ticking, progress and saving stay in one place.
   Everything returns early unless html[data-road] is set.
   ───────────────────────────────────────────────────────────── */
import { icon, esc, coinSVG, artOf, subjectFor } from "./tas-road-parts.js"
import { buildRoad, firstOpen, nextLate, roadPath, coinLabels, dateWords, daysText, lateText, weekWords, monthWords, markerWords, daysBetween } from "./tas-road-state.js"
import { markRoadNav } from "./tas-road-nav.js"

export const on = () => typeof document !== "undefined" && document.documentElement.dataset.road !== undefined

let D = null      // calendar.html's helpers
let top = null    // the tab row, built the first time Road is on
let was = ""      // the tab that was lit before this one

const TABS = [["timeline", "Timeline"], ["today", "Today"], ["todo", "To Do"], ["tasks", "My Tasks"]]
const MORE = [
  { key: "grid",     icon: "grid",    label: "Month grid" },
  { key: "blocks",   icon: "blocks",  label: "Blocks" },
  { key: "view",     icon: "view",    label: "View options" },
  { key: "archive",  icon: "archive", label: "Archive" },
  { key: "card",     icon: "card",    label: "Card" },
  { key: "settings", icon: "gear",    label: "Settings" },
  { key: "help",     icon: "help",    label: "Help" },
  { key: "mod",      icon: "edit",    label: "Mod mode", mod: true },
  { key: "firebase", icon: "out",     label: "Open Firebase", mod: true },
  { key: "signin",   icon: "me",      label: "Sign in", guest: true },
]

export const deps = () => D
export function initRoad(given) {
  D = given
  sync()
}

/** Which tab is lit. The four tabs, or ⋯ for everything behind it. */
const lit = () => {
  const v = D.view()
  if (v === "calendar") return D.mode() === "timeline" ? "timeline" : "more"
  return ["today", "todo", "tasks"].includes(v) ? v : "more"
}

function build() {
  top = document.createElement("div")
  top.id = "rdTop"
  top.innerHTML = `<nav class="rd-tabs" aria-label="Calendar">` +
    TABS.map(([k, l]) => `<button type="button" class="rd-tab" data-tab="${k}">${l}</button>`).join("") +
    `<button type="button" class="rd-tab rd-more" data-tab="more" aria-label="More" aria-haspopup="dialog">${icon("more")}</button></nav>` +
    `<dialog class="rd-sheet" id="rdMore" aria-labelledby="rdMoreT"><div class="rd-sheet-in">` +
    `<div class="rd-sheet-h"><h2 id="rdMoreT">More</h2><button class="rd-x" type="button" aria-label="Close">${icon("close")}</button></div>` +
    `<div id="rdMoreRows"></div></div></dialog>`
  document.getElementById("calWrap").before(top)
  const dlg = top.querySelector("dialog")
  top.querySelector(".rd-x").onclick = () => dlg.close()
  dlg.addEventListener("click", e => { if (e.target === dlg) dlg.close() })
  dlg.addEventListener("keydown", e => { if (e.key === "Escape") e.stopPropagation() })
  top.querySelector(".rd-tabs").addEventListener("click", e => {
    const k = e.target.closest("[data-tab]")?.dataset.tab
    if (!k) return
    if (k === "more") { fillMore(); dlg.showModal() }
    else if (k === "timeline") D.showTimeline()
    else if (k === "today") window.openToday()
    else { window.switchView(k); window.scrollTo(0, 0) }
  })
  dlg.querySelector("#rdMoreRows").addEventListener("click", e => {
    const k = e.target.closest("[data-more]")?.dataset.more
    if (!k) return
    dlg.close()
    // Later, so the click that opened a sheet isn't also the one that shuts it
    setTimeout(() => ({
      grid: () => D.setMode("grid"), blocks: () => D.setMode("blocks"),
      view: () => window.toggleConfig(),
      archive: () => { window.switchView("archive"); window.scrollTo(0, 0) },
      card: () => window.openHwCard(), settings: () => window.openSettings(),
      help: () => window.openTour(), mod: () => window.toggleModMode(),
      signin: () => window.requireSignIn("keep your own list"),
      firebase: () => window.open(document.getElementById("ddFirebase").href, "_blank", "noopener"),
    })[k](), 0)
  })
}
function fillMore() {
  const n = D.archiveCount(), now = D.view() === "calendar" ? D.mode() : D.view()
  const side = { archive: n || "", mod: D.isMod() ? "On" : "Off" }
  document.getElementById("rdMoreRows").innerHTML = MORE
    .filter(m => (!m.guest || D.isGuest()) && (!m.mod || D.canMod()))
    .map(m => `<button type="button" class="rd-opt line" data-more="${m.key}"${m.key === now ? ` aria-current="true"` : ""}>` +
      `<i>${icon(m.icon)}</i><span><b>${m.label}</b></span>${side[m.key] !== undefined ? `<em>${esc(side[m.key])}</em>` : ""}</button>`).join("")
}

/** Called whenever the view, the layout or who is signed in may have changed. */
export function sync() {
  if (!D) return
  markRoadNav(D.navKey())
  document.body.dataset.rdView = D.view()
  document.body.dataset.rdMode = D.view() === "calendar" ? D.mode() : ""
  document.body.dataset.rdAdmin = D.isAdmin() ? "1" : ""
  D.synced?.()
  if (!on()) { top?.querySelector("dialog[open]")?.close(); return }
  if (!top) build()
  const now = lit()
  // How far down the road you were means nothing on another page
  if (was === "timeline" && now !== was) window.scrollTo(0, 0)
  was = now
  top.querySelectorAll(".rd-tab").forEach(b => {
    if (b.dataset.tab === now) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current")
  })
}

/* ══ Pieces every tab uses ═══════════════════════════════════ */

export const num = n => Number(n || 0).toLocaleString("en-US")
const onTimeline = () => on() && D?.view() === "calendar" && D.mode() === "timeline"

/** A task's colour, by the same rule that finds its logo. */
export const colorFor = t => subjectFor(t, D.subjects()).color || (t.type === "marker" ? "#17203A" : D.color(t.subject))
/** A task's coin: subject icon, my progress round it. A quiz or exam gets one too, with a flag on it. */
export function coin(t, size = 50) {
  const marker = t.type === "marker", p = D.progress(t.id)
  const badge = marker ? ["flag", "Quiz, exam or event", "flagOn"] : onTimeline() && D.isLate(t) ? ["late", "Overdue", "alert"] : D.isSide(t) ? ["", "Side quest", "moon"] : null
  return coinSVG({
    color: colorFor(t), art: artOf(t, D.subjects()),
    pct: p && !marker ? D.pct(p) : 0, done: !marker && D.isDone(t.id), dashed: D.kind(t) === "prediction", size,
  }) + (badge ? `<span class="rd-moon ${badge[0]}" title="${badge[1]}">${icon(badge[2])}</span>` : "")
}
export const endOf = t => String(t.end || t.date || "").slice(0, 10)
const hitOf = t => subjectFor(t, D.subjects()).hit
export const subjectName = t => { const h = hitOf(t); return h ? h.short || h.name : (t.subject || "").trim() }
/** What coinLabels asks for: which subject a task has, and its short name */
export const labelKey = t => { const h = hitOf(t), n = subjectName(t); return n ? { key: h ? h.id || h.name : n, short: n } : null }

/** "67%, 2 of 3" — both ways of saying it, or just the percent if that's how it is tracked. */
export function progressWords(id) {
  if (D.isDone(id)) return "Done"
  const p = D.progress(id)
  if (!p) return "0%"
  return D.pct(p) + "%" + (p.mode === "percent" ? "" : `, ${p.value} of ${p.total}`)
}
export const bar = t => {
  const p = D.progress(t.id), v = D.isDone(t.id) ? 100 : p ? D.pct(p) : 0
  return `<span class="rd-bar"><i style="width:${v}%;background:${esc(colorFor(t))}"></i></span>`
}
/* The same control the old timeline has: .check-row and cr-<id> are what the
   page's hold-to-set-up-progress gesture looks for. */
export const tick = t => `<label class="check-row rd-tick" id="cr-${t.id}" title="Hold to set up progress">
    <input type="checkbox" aria-label="Done: ${esc(t.name)}"${D.isDone(t.id) ? " checked" : ""} onchange="toggleDone('${t.id}',this.checked,this)">
    <span class="hold-ring"></span></label>`

/* ══ Timeline ════════════════════════════════════════════════ */

let openKey            // undefined until the page has picked one; null is "all closed"
let lastUndo = null    // { id, name } of the last task ticked off
let weeks = { back: 12, on: 12 }   // how much road is drawn; scrolling adds more
const MORE_WEEKS = 12
let data = null        // what calendar.html last handed over
let stops = []
let arriving = true    // the next draw starts at today instead of keeping its place
let hold = null        // a date to keep still through the next draw
let lateSeen = null    // where the overdue button last took you
const DONE_KEY = "tas_road_done"
let doneShown = false
try { doneShown = localStorage.getItem(DONE_KEY) === "1" } catch (e) {}
export const showsDone = () => doneShown
export function setShowsDone(v) {
  doneShown = !!v
  try { v ? localStorage.setItem(DONE_KEY, "1") : localStorage.removeItem(DONE_KEY) } catch (e) {}
}

function stopHTML(s) {
  const side = s.right ? "R" : "L", past = s.days < 0 ? " past" : ""
  if (s.quiet) return `<section class="rd-stop quiet ${side}${past}" data-key="${s.key}"><span class="rd-date"><i></i></span>
    <p class="rd-when"><b>${weekWords(s.key, s.until)}</b><span>${s.days < 0 ? "Nothing was due" : "Nothing due yet"}</span></p></section>`
  const open = s.key === openKey, w = dateWords(s.key)
  const flag = m => `${icon("flagOn")}<span>${esc(markerWords(m, D.marker(m).label))}</span>`
  const days = s.late ? lateText(s.days) : daysText(s.days)
  const when = `<p class="rd-when"><b>${w.text}</b>${s.today ? `<span class="rd-here">${icon("here")}You're here</span>` : `<span>${days}</span>`}</p>`
  const label = `${w.text}, ${days}, ${s.left} left` + (s.points ? `, ${num(s.points)} points` : "")
  let body = ""
  if (open) {
    body = s.markers.map(m => `<button type="button" class="rd-mk" onclick="showDetail(event,'${m.id}')">${coinBox(m)}<span>${esc(markerWords(m, D.marker(m).label))}</span></button>`).join("")
    if (s.tasks.length) body += `<p class="rd-sum">${s.left ? `${s.left} ${s.left === 1 ? "task" : "tasks"} left` : "All done"}${s.points ? `, ${num(s.points)} pt` : ""}</p><div class="rd-cards">${s.tasks.map(t => cardHTML(t)).join("")}</div>`
  } else if (s.tasks.length || s.markers.length) {
    if (s.markers.length) body = `<p class="rd-flag">${flag(s.markers[0])}${s.markers.length > 1 ? `<em>+${s.markers.length - 1}</em>` : ""}</p>`
    // The line above already names the exam, so its coin just says what it is
    const all = [...s.markers, ...s.tasks], names = [...s.markers.map(m => D.marker(m).label), ...coinLabels(s.tasks, labelKey)]
    body += `<div class="rd-coins">` + all.map((t, j) =>
      `<button type="button" class="rd-coin${D.isDone(t.id) && t.type !== "marker" ? " done" : ""}" onclick="showDetail(event,'${t.id}')" aria-label="${esc(t.name)}${t.type === "marker" ? "" : `, ${esc(progressWords(t.id))}`}">${coin(t)}<span>${esc(names[j])}</span></button>`).join("") + `</div>`
  } else body = `<p class="rd-free-day">${nothingToday()}</p>`
  const can = s.tasks.length || s.markers.length
  return `<section class="rd-stop ${side}${past}${open ? " open" : ""}${s.late ? " late" : ""}${s.today ? " today" : ""}" data-key="${s.key}">
    <${can ? `button type="button" aria-expanded="${open}"` : `span role="img"`} class="rd-date" aria-label="${esc(label)}"><i style="width:${s.size}px;height:${s.size}px">${w.num}</i></${can ? "button" : "span"}>
    <div class="rd-body">${when}${body}</div></section>`
}
const coinBox = (t, size = 44) => `<span class="rd-cb" style="width:${size}px">${coin(t, size)}</span>`
function nothingToday() {
  if (data.tasks.length || data.markers.length || data.hidden) return "Nothing due today"
  return `This is where you see what's coming and when.` + (D.isGuest()
    ? `<button type="button" class="rd-btn" onclick="requireSignIn('add a task')">Sign in to add your own</button>`
    : `<button type="button" class="rd-btn" data-add>Add a task of your own</button>`)
}
function cardHTML(t) {
  const sub = [subjectName(t), D.typeLabel(t)].filter(Boolean).map(esc)
  if (D.isLate(t)) sub.push(`<b class="rd-late">${lateText(daysBetween(data.today, endOf(t)))}</b>`)
  return `<div class="rd-card${D.isDone(t.id) ? " done" : ""}">
    <button type="button" class="rd-card-b" onclick="showDetail(event,'${t.id}')">${coinBox(t)}
      <span class="rd-card-t"><span class="rd-nm">${esc(t.name)}</span>
      <span class="rd-sub">${t._personal && !D.isSide(t) ? icon("me") : ""}<span>${sub.join(", ")}</span></span>
      <span class="rd-pg">${bar(t)}<em>${progressWords(t.id)}</em></span></span>
    </button>${tick(t)}</div>`
}

const stopEl = key => document.querySelector(`.rd-stop[data-key="${key}"]`)
const headFoot = () => document.querySelector(".rd-tl .rd-head")?.getBoundingClientRect().bottom || 60
const inView = () => [...document.querySelectorAll(".rd-road .rd-stop")].find(e => e.getBoundingClientRect().bottom > headFoot() + 8)

/** Draws the Timeline. given comes from calendar.html, already filtered:
    { today, tasks, markers, late: Set of ids, hidden } */
export function renderTimeline(wrap, given) {
  data = given
  if (lastUndo && !D.isDone(lastUndo.id)) lastUndo = null
  // Overdue work is always on the road, however far back it is
  for (const t of data.tasks) if (data.late.has(t.id)) weeks.back = Math.max(weeks.back, Math.ceil(daysBetween(endOf(t), data.today) / 7) + 2)
  stops = buildRoad({ ...data, ...weeks, points: t => D.points(t).points, isDone: t => D.isDone(t.id), showDone: doneShown })
  if (openKey === undefined || (openKey && !stops.some(s => s.key === openKey && !s.quiet))) openKey = firstOpen(stops) || undefined

  // Keep whatever is being looked at where it is, however much changes above it
  const still = arriving ? null : (hold && stopEl(hold)) || inView()
  const key = still?.dataset.key, was = still?.getBoundingClientRect().top
  hold = null

  const left = stops.reduce((n, s) => n + (s.days >= 0 ? s.left : s.tasks.filter(t => data.late.has(t.id) || D.kind(t) === "prediction" && !D.isDone(t.id)).length), 0)
  const late = stops.reduce((n, s) => n + s.late, 0)
  wrap.innerHTML = `<div class="rd-page rd-tl"><div class="rd-head stick"><h1><span id="rdWhere">${monthWords(key || data.today)}</span><small>${left ? `${left} ${left === 1 ? "task" : "tasks"} left` : "All clear"}</small></h1>
      <span role="status">${lastUndo ? `<button type="button" class="rd-undo" title="${esc(lastUndo.name)}">${icon("undo")}Undo</button>` : ""}</span></div>
    ${data.hidden && !left ? `<div class="rd-hid"><span>Your view options hide everything that's left.</span><button type="button" class="rd-text" onclick="clearCalFilters()">Show everything</button></div>` : ""}
    <div class="rd-road"><svg class="rd-line" aria-hidden="true"><path class="ahead"/><path class="behind"/><path class="dash"/></svg>${stops.map(stopHTML).join("")}</div>
    <div class="rd-jump"><button type="button" class="rd-to-today" hidden>${icon("arrow")}Today</button>${late ? `<button type="button" class="rd-to-late" aria-label="${late} overdue. Go to ${late === 1 ? "it" : "the next one"}">${icon("arrow")}${late} overdue</button>` : ""}</div></div>`
  wrap.querySelector(".rd-undo")?.addEventListener("click", () => { const u = lastUndo; lastUndo = null; window.toggleDone(u.id, false) })
  wrap.querySelector("[data-add]")?.addEventListener("click", () => D.addOwn())
  wrap.querySelector(".rd-to-today").onclick = () => goTo(data.today, true)
  wrap.querySelector(".rd-to-late")?.addEventListener("click", toLate)
  // The circle is the button; the date beside it does the same for a thumb
  wrap.querySelector(".rd-road").addEventListener("click", e => {
    const hit = e.target.closest("button.rd-date,.rd-when"), el = hit?.closest(".rd-stop:not(.quiet)")
    if (el?.querySelector("button.rd-date")) toggleStop(el.dataset.key)
  })
  layRoad()
  if (arriving) { arriving = false; goTo(data.today) }
  else if (key && stopEl(key)) window.scrollBy(0, stopEl(key).getBoundingClientRect().top - was)
  look()
  watch?.disconnect(); watch?.observe(wrap.querySelector(".rd-road"))
}

/** Puts a date just under the header, with a little of the road before it. */
function goTo(key, smooth) {
  const el = stopEl(key)
  if (!el) return
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches
  window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + scrollY - headFoot() - 64), behavior: smooth && !calm ? "smooth" : "instant" })
}
/** Calendar tapped, or arriving from another page: back to where you are. */
export function toToday() { if (onTimeline() && data) goTo(data.today, true); else arriving = true }

function toLate() {
  const key = nextLate(stops, lateSeen)
  if (!key) return
  lateSeen = key
  if (openKey !== key) { openKey = key; D.redraw() }
  goTo(key, true)
  const el = stopEl(key)
  el.classList.add("found")
  el.querySelector(".rd-date").focus({ preventScroll: true })
}

function toggleStop(key) {
  openKey = openKey === key ? null : key
  hold = key
  D.redraw()
  const el = stopEl(key)
  if (!el) return
  el.querySelector(".rd-date").focus({ preventScroll: true })
  if (openKey === key) el.classList.add("unfold")
}
/** Opens the date a task is on, so a link to it has something to light up. */
export function reveal(ids) {
  if (!onTimeline() || !data) return
  const t = [...data.tasks, ...data.markers].find(x => ids.includes(x.id)), key = t && endOf(t)
  if (!key) return
  weeks.back = Math.max(weeks.back, Math.ceil(daysBetween(key, data.today) / 7) + 2)
  weeks.on = Math.max(weeks.on, Math.ceil(daysBetween(data.today, key) / 7) + 2)
  if (key !== openKey || !stopEl(key)) { openKey = key; D.redraw() }
  goTo(key)
}

function layRoad() {
  const road = document.querySelector(".rd-road"), W = road?.clientWidth
  if (!W) return
  const boxes = [...road.querySelectorAll(".rd-stop")].map(e => {
    const b = e.querySelector(".rd-date"), i = b.firstElementChild, top = e.offsetTop
    return { x: b.offsetLeft + b.offsetWidth / 2, top, bottom: top + e.offsetHeight, cy: top + i.offsetTop + i.offsetHeight / 2 }
  })
  const H = road.offsetHeight, svg = road.querySelector("svg")
  const { behind, ahead } = roadPath(boxes, stops.findIndex(s => s.today), H)
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.setAttribute("width", W); svg.setAttribute("height", H)
  svg.querySelector(".behind").setAttribute("d", behind)
  svg.querySelector(".ahead").setAttribute("d", ahead)
  svg.querySelector(".dash").setAttribute("d", behind + ahead)
}

/* Where you are, which way today is, and more road before you reach the end. */
function look() {
  if (!onTimeline() || !data) return
  const at = inView(), today = stopEl(data.today)
  if (!at || !today) return
  seen = { key: at.dataset.key, top: at.getBoundingClientRect().top, y: scrollY }
  const where = document.getElementById("rdWhere"), words = monthWords(at.dataset.key)
  if (where.textContent !== words) where.textContent = words
  const r = today.getBoundingClientRect(), b = document.querySelector(".rd-to-today"), foot = document.querySelector(".rdn-bar")?.offsetTop || innerHeight
  const above = r.bottom < headFoot() + 20, below = r.top > foot - 60
  b.hidden = !above && !below
  b.classList.toggle("down", below)
  const lateBtn = document.querySelector(".rd-to-late")
  if (lateBtn) { const l = stopEl(nextLate(stops, lateSeen)); lateBtn.classList.toggle("down", !!l && l.getBoundingClientRect().top > foot - 60) }
  const el = document.documentElement
  if (scrollY < 900) { weeks.back += MORE_WEEKS; D.redraw() }
  else if (el.scrollHeight - scrollY - innerHeight < 1200) { weeks.on += MORE_WEEKS; D.redraw() }
}
let watch = null, asked = false
let seen = null        // the date at the top, and where: { key, top, y }
if (typeof window !== "undefined") {
  const again = () => { if (onTimeline() && data) layRoad() }
  // The details opened beside it, or the window changed: names wrap
  // differently, so put the date being looked at back where it was
  if (typeof ResizeObserver !== "undefined") watch = new ResizeObserver(() => {
    if (!onTimeline() || !data) return
    const el = seen && stopEl(seen.key)
    if (el && Math.abs(el.getBoundingClientRect().top - seen.top) > 1 && scrollY === seen.y) window.scrollBy(0, el.getBoundingClientRect().top - seen.top)
    layRoad(); look()
  })
  document.fonts?.ready.then(again)
  document.fonts?.addEventListener?.("loadingdone", again)
  window.addEventListener("scroll", () => {
    if (asked) return
    asked = true
    requestAnimationFrame(() => { asked = false; look() })
  }, { passive: true })
}

/** A task was just ticked or unticked (toggleDone calls this once it's saved). */
export function ticked(t, checked) {
  if (!on() || !t) return
  lastUndo = checked ? { id: t.id, name: t.name } : lastUndo?.id === t.id ? null : lastUndo
}
/** Leaving the Timeline is the end of that Undo, and of the date left open. Coming back starts at today. */
export function left(view) {
  if (view !== "calendar") { lastUndo = null; openKey = undefined; lateSeen = null; arriving = true }
}

export const skeleton = () => `<div class="cal-skeleton rd-page" data-skel="road" role="status" aria-label="Loading tasks"><div class="rd-head"><span class="rd-bone" style="width:170px;height:26px"></span></div>` +
  [4, 3, 1, 2].map((n, i) => `<div class="rd-stop ${i % 2 ? "R" : "L"}"><span class="rd-date"><i class="rd-bone" style="width:56px;height:56px"></i></span><div class="rd-body"><p class="rd-when"><span class="rd-bone" style="width:110px;height:18px"></span></p><div class="rd-coins">${`<span class="rd-coin"><i class="rd-bone" style="width:50px;height:50px"></i></span>`.repeat(n)}</div></div></div>`).join("") + `</div>`

/* ══ Task details ════════════════════════════════════════════ */

/** Road's additions to the detail sheet; drawn again whenever progress moves. */
export function detail(t) {
  if (!on() || !t) return
  let c = document.getElementById("rdDpCoin")
  if (!c) {
    document.querySelector("#detailPopup .detail-header").insertAdjacentHTML("afterbegin", `<span id="rdDpCoin" class="rd-only"></span>`)
    document.getElementById("dp-mark-done").insertAdjacentHTML("beforebegin", `<button type="button" id="rdStep" class="rd-only rd-btn" onclick="tasRoadStep()">Done a step</button>`)
    document.body.insertAdjacentHTML("beforeend", `<div id="rdScrim" class="rd-only" onclick="closeDetail()"></div>`)
    c = document.getElementById("rdDpCoin")
  }
  c.innerHTML = coin(t, 52)
  // An event for the whole class has no subject, so no dot before its kind
  const first = document.getElementById("dp-subject").firstChild
  if (first?.nodeType === 3 && /^\s*·\s*$/.test(first.data)) first.remove()
  const p = D.progress(t.id), step = document.getElementById("rdStep")
  const more = t.type !== "marker" && !D.isDone(t.id) && p && p.mode !== "percent" && p.value < p.total
  step.hidden = !more
  document.getElementById("detailPopup").classList.toggle("rd-steps", !!more)
}
if (typeof window !== "undefined") window.tasRoadTimeline = () => D.showTimeline()
if (typeof window !== "undefined") window.tasRoadStep = () => {
  const id = D.detailId(), p = id && D.progress(id)
  if (p && p.value < p.total) D.saveProgress(id, { ...p, value: p.value + 1 })
}
