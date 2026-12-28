/* ─────────────────────────────────────────────────────────────
   Road on the calendar: the tab row, the ⋯ sheet, and (further down)
   what each tab draws.

   calendar.html still owns the data and every action. It hands this file
   its helpers through initRoad, the way it does for the To Do list and
   the day report, so ticking, progress and saving stay in one place.
   Everything returns early unless html[data-road] is set.
   ───────────────────────────────────────────────────────────── */
import { icon, esc, coinSVG, artOf, subjectFor } from "./tas-road-parts.js"
import { calm, EASE, folded, unfolded, outOfRing, ringSpot, whenStill, glide, popSheet, growFrom, foldInto, rectOf, rise, slideIn, shrinkAway, stagger, countUp } from "./tas-road-motion.js"
import { buildRoad, breakBefore, firstOpen, nextLate, roadPath, remaining, ringParts, coinLabels, dateWords, daysText, lateText, weekWords, monthWords, markerName, daysBetween } from "./tas-road-state.js"
import { tasksHTML, wireTasks, forget } from "./tas-road-left.js"
import { markRoadNav, plusNow } from "./tas-road-nav.js"
import { saidDone } from "./tas-road-toast.js"
export { hasName, staleGuess } from "./tas-road-state.js"

/** Nothing left anywhere: the last task was just finished (no confetti then). */
export const allClear = () => on() && !!D && D.openTasks().length === 0

/** A field that can't be saved as it is: a small shake and a message right under it, gone once it's changed. */
export function flag(el, msg) {
  if (!el) return
  const field = el.closest(".modal-field,.pt-field") || el.parentElement
  const box = el.offsetParent === null ? field.querySelector('[id$="-ss"]') || field : el
  field.querySelector(".rd-err")?.remove()
  const p = document.createElement("p")
  p.className = "rd-err"; p.id = el.id + "-err"; p.setAttribute("role", "alert"); p.textContent = msg
  field.appendChild(p)
  el.setAttribute("aria-invalid", "true"); el.setAttribute("aria-describedby", p.id)
  box.classList.remove("rd-bad"); void box.offsetWidth; box.classList.add("rd-bad")
  const clear = () => { p.remove(); box.classList.remove("rd-bad"); el.removeAttribute("aria-invalid"); el.removeAttribute("aria-describedby") }
  for (const ev of ["input", "change"]) el.addEventListener(ev, clear, { once: true })
  if (el.offsetParent !== null) el.focus({ preventScroll: false })
}

export const on = () => typeof document !== "undefined" && document.documentElement.dataset.road !== undefined

let D = null      // calendar.html's helpers
let top = null    // the tab row, built the first time Road is on
let was = ""      // the tab that was lit before this one

const TABS = [["timeline", "Timeline"], ["today", "Today"], ["todo", "To Do"], ["tasks", "My Tasks"], ["manage", "Modify"]]   // Modify: moderators only
const MORE = [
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

/** Which tab is lit. One of the tabs, or ⋯ for everything behind it. */
const lit = () => {
  const v = D.view()
  if (v === "calendar") return D.mode() === "timeline" ? "timeline" : "more"
  return ["today", "todo", "tasks", "manage"].includes(v) ? v : "more"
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
  watchForms()
  const dlg = top.querySelector("dialog"), pop = popSheet(dlg, top.querySelector(".rd-more"))
  top.querySelector(".rd-x").onclick = pop.shut
  dlg.addEventListener("keydown", e => { if (e.key === "Escape") e.stopPropagation() })
  top.querySelector(".rd-tabs").addEventListener("click", e => {
    const k = e.target.closest("[data-tab]")?.dataset.tab
    if (!k) return
    if (k === "more") { fillMore(); pop.open() }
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
      blocks: () => D.setMode("blocks"),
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
  // Modify's space is kept until the moderator check is in, like the +'s
  top.dataset.mod = plusNow()
  const now = lit(), before = was
  // How far down the road you were means nothing on another page
  if (was === "timeline" && now !== was) window.scrollTo(0, 0)
  was = now
  const key = D.view() === "calendar" ? D.mode() : D.view()
  if (key !== shownKey) {
    const a = ORDER.indexOf(before), b = ORDER.indexOf(now)
    arrive(shownKey && a >= 0 && b >= 0 && a !== b ? Math.sign(b - a) : 0, shownKey = key)
  }
  top.querySelectorAll(".rd-tab").forEach(b => {
    if (b.dataset.tab === now) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current")
  })
}

/* ── Arriving at a page ── */
const ORDER = ["timeline", "today", "todo", "tasks", "manage"]
let shownKey = null
const ROWS = ".rd-head,.rd-meter,.rd-ring,.rd-h2,.rd-row,.rd-empty,.rd-coins>*,.rd-find,.rd-tabs2,.rd-mt-tabs"
const onScreen = e => { const r = e.getBoundingClientRect(); return r.height > 0 && r.top < innerHeight && r.bottom > 0 }
function arrive(dir, key, tries = 0) {
  requestAnimationFrame(() => {
    if (shownKey !== key || !on()) return
    const wrap = document.getElementById("calWrap")
    if (!tries && dir) slideIn(wrap, dir)
    if (key === "timeline" || key === "blocks") return   // the road has its own way in
    // Still loading: wait for the real rows, up to about three seconds
    if (wrap.querySelector(".cal-skeleton,[role=status]") && tries < 40) return setTimeout(() => arrive(dir, key, tries + 1), 80)
    rise([...wrap.querySelectorAll(ROWS)].filter(onScreen).slice(0, 16))
    drawRing(wrap)
    // To Do: the points count up and the bar fills, piece by piece
    const m = wrap.querySelector("#todoMeterTarget"), n = m?.textContent.match(/[\d,]+/g)
    if (n?.length === 2) { const to = +n[0].replace(/,/g, ""); countUp(m, to, v => `${num(v)} of ${n[1]} pt`) }
    if (!calm()) wrap.querySelectorAll(".rd-meter .rd-seg i").forEach((e, i) => e.animate([{ transform: "scaleX(0)" }, { transform: "none" }], { duration: 500, delay: 150 + stagger(i, 50), easing: EASE, fill: "backwards" }))
  })
}
/* Today's ring draws itself, one task's piece after another */
function drawRing(root) {
  if (calm()) return
  root.querySelectorAll(".rd-ring circle").forEach((c, i) => {
    const full = c.getAttribute("stroke-dasharray") || "100 200"
    c.animate([{ strokeDasharray: "0 200" }, { strokeDasharray: full }], { duration: 520, delay: 120 + stagger(i, 60), easing: EASE, fill: "backwards" })
  })
}
/* Today's day before / day after: the new day slides in from that side */
if (typeof document !== "undefined") document.addEventListener("click", e => {
  const act = e.target.closest?.(".tv [data-act]")?.dataset.act
  const card = act && document.querySelector(".tv-card")
  if (!card || !on() || !["prev", "next", "today"].includes(act)) return
  const dir = act === "prev" ? -1 : act === "next" ? 1 : 0
  const mo = new MutationObserver(() => { mo.disconnect(); slideIn(card, dir || 1); drawRing(card) })
  mo.observe(card, { childList: true })
  setTimeout(() => mo.disconnect(), 3000)
}, true)   // before tas-today.js redraws the day, so the watch is already on

/* ══ Pieces every tab uses ═══════════════════════════════════ */

export const num = n => Number(n || 0).toLocaleString("en-US")
const onTimeline = () => on() && D?.view() === "calendar" && D.mode() === "timeline"

/** A task's colour, by the same rule that finds its logo. */
export const colorFor = t => subjectFor(t, D.subjects()).color || (t.type === "marker" ? "#17203A" : D.color(t.subject))
/** A task's coin: subject icon, my progress round it. A quiz or exam gets one too, with a flag on it. */
export function coin(t, size = 50, badged = true) {
  const marker = t.type === "marker", p = D.progress(t.id)
  const badge = !badged ? null : marker ? ["flag", "Quiz, exam or event", "flagOn"] : onTimeline() && D.isLate(t) ? ["late", "Overdue", "alert"] : D.isSide(t) ? ["", "Side quest", "moon"] : null
  return coinSVG({
    color: colorFor(t), art: artOf(t, D.subjects()),
    pct: p && !marker ? D.pct(p) : 0, done: !marker && D.isDone(t.id), dashed: D.kind(t) === "prediction", size,
  }) + (badge ? `<span class="rd-moon ${badge[0]}" title="${badge[1]}">${icon(badge[2])}</span>` : "") + (badged && D.news?.(t.id) ? `<span class="rd-news" data-news-of="${esc(t.id)}" role="img" aria-label="${D.news(t.id)} new in Class">${D.news(t.id)}</span>` : "")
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
let pane = "dates"     // or "tasks"
let lateSeen = null    // where the overdue button last took you
let leftNow = 0        // how much is left in all, for the line on an empty road
const DONE_KEY = "tas_road_done"
let doneShown = false
try { doneShown = localStorage.getItem(DONE_KEY) === "1" } catch (e) {}
export const showsDone = () => doneShown
export function setShowsDone(v) {
  doneShown = !!v
  try { v ? localStorage.setItem(DONE_KEY, "1") : localStorage.removeItem(DONE_KEY) } catch (e) {}
}

function stopHTML(s) {
  const side = s.right ? "R" : "L", past = s.days < 0 ? " past" : s.key.slice(0, 7) > data.today.slice(0, 7) ? " later" : ""
  if (s.quiet) return `<section class="rd-stop quiet ${side}${past}" data-key="${s.key}"><span class="rd-date"><i></i></span>
    <p class="rd-when">${s.next ? `<span>Nothing due until <b>${dateWords(s.next).text}</b></span>` : `<b>${weekWords(s.key, s.until)}</b><span>${s.days < 0 ? "Nothing was due" : "Nothing due yet"}</span>`}</p></section>`
  const open = s.key === openKey, w = dateWords(s.key), days = s.late ? lateText(s.days) : daysText(s.days)
  const label = `${w.text}, ${days}, ${s.left} left` + (s.points ? `, ${num(s.points)} points` : "")
  const can = s.tasks.length || s.markers.length
  return `<section class="rd-stop ${side}${past}${open ? " open" : ""}${s.late ? " late" : ""}${s.today ? " today" : ""}${can ? " can" : ""}" data-key="${s.key}">
    <${can ? `button type="button" aria-expanded="${open}"` : `span role="img"`} class="rd-date" aria-label="${esc(label)}"><i style="width:${s.size}px;height:${s.size}px">${ringSVG(s)}<b><small>${w.wd}</small>${w.num}<small>${w.mo}</small></b></i></${can ? "button" : "span"}>
    <div class="rd-body"><p class="rd-when">${s.today ? `<span class="rd-here">${icon("here")}You're here</span>` : `<b>${days[0].toUpperCase() + days.slice(1)}</b>`}</p>
      <div class="rd-fold">${foldHTML(s, open)}</div></div></section>`
}
/** Where a month starts: its name, and a line painted across the road. A new year gets a chequered one. */
function breakHTML(b, prev) {
  const n = data.tasks.filter(t => endOf(t).startsWith(b.key) && !D.isDone(t.id)).length
  return `<div class="rd-break ${prev.right ? "R" : "L"}${b.year ? " year" : ""}${b.key > data.today.slice(0, 7) ? " later" : ""}" role="separator" aria-label="${b.month} ${b.key.slice(0, 4)}"><i></i><p>${b.year ? `<strong>${b.year}</strong>` : ""}<b>${b.month}</b>${n ? `<span>${n} left</span>` : ""}</p></div>`
}
const itemsOf = s => [...s.markers, ...s.tasks]
/** The date's edge, split between everything due that day in its subject's colour. Finished pieces go pale. */
function ringSVG(s) {
  const all = itemsOf(s)
  if (!all.length) return ""
  return `<svg class="rd-rim" viewBox="0 0 ${s.size} ${s.size}" aria-hidden="true">` + ringParts(all.length, all.length > 1 ? 2.4 : 0).map(({ from, len }, i) =>
    `<circle cx="${s.size / 2}" cy="${s.size / 2}" r="${s.size / 2 - 2.5}" pathLength="100" style="stroke:${esc(colorFor(all[i]))};--l:${len.toFixed(2)}" stroke-dashoffset="${(-from).toFixed(2)}"${all[i].type !== "marker" && D.isDone(all[i].id) ? ` class="done"` : ""}/>`).join("") + `</svg>`
}
/* What sits beside a date. Closed: a logo and a few words each. Open: the
   exams, then a card per task. Tapping turns one into the other (fold). */
function foldHTML(s, open) {
  if (!s.tasks.length && !s.markers.length) return `<p class="rd-free-day">${nothingToday()}</p>`
  if (open) return (s.markers.length ? `<div class="rd-mks">${s.markers.map(markerHTML).join("")}</div>` : "") +
    (s.tasks.length ? `<p class="rd-sum">${s.left ? `${s.left} ${s.left === 1 ? "task" : "tasks"} left` : "All done"}${s.points ? `, ${num(s.points)} pt` : ""}</p><div class="rd-cards">${s.tasks.map(t => cardHTML(t)).join("")}</div>` : "")
  const names = coinLabels(s.tasks, labelKey)
  // Late work says what it is, not only its subject
  const said = (t, i) => !D.isLate(t) ? names[i] : names[i] === subjectName(t) && names[i] ? `${names[i]}: ${t.name}` : t.name
  return s.markers.map(m => { const k = D.marker(m).label; return `<p class="rd-mini line">${glyph(m)}<b>${esc(k)}</b><span>${esc(markerName(m, k))}</span></p>` }).join("") +
    (s.tasks.length ? `<p class="rd-minis">${s.tasks.map((t, i) => `<span class="rd-mini${D.isDone(t.id) ? " done" : ""}${D.isLate(t) ? " line" : ""}">${glyph(t)}<span>${esc(said(t, i))}</span>${D.isSide(t) ? icon("moon", "side") : ""}${D.kind(t) === "prediction" ? `<small>est.</small>` : ""}</span>`).join("")}</p>` : "")
}
/** A logo on its own, in its subject's colour. */
const glyph = t => `<svg class="rd-glyph" viewBox="0 0 24 24" aria-hidden="true" style="color:${esc(colorFor(t))}"><path d="${artOf(t, D.subjects())}"/></svg>`
function markerHTML(m) {
  const kind = D.marker(m).label, name = markerName(m, kind), sub = subjectName(m)
  return `<button type="button" class="rd-mk" data-id="${m.id}" onclick="showDetail(event,'${m.id}')">${coinBox(m, 40, false)}<span class="rd-mk-t"><span class="rd-mk-n">${esc(name)}</span><span class="rd-mk-k"><b>${esc(kind)}</b>${sub && sub !== name && name !== String(m.subject || "").trim() ? `, ${esc(sub)}` : ""}</span></span></button>`
}
const coinBox = (t, size = 44, badge = true) => `<span class="rd-cb" style="width:${size}px">${coin(t, size, badge)}</span>`
function nothingToday() {
  // Everything finished: the road settles into one calm line
  if (data.tasks.length && !leftNow && !data.hidden) return `<span class="rd-rest">Maybe take a break now</span>`
  if (data.tasks.length || data.markers.length || data.hidden) return "Nothing due today"
  return `This is where you see what's coming and when.` + (D.isGuest()
    ? `<button type="button" class="rd-btn" onclick="requireSignIn('add a task')">Sign in to add your own</button>`
    : `<button type="button" class="rd-btn" data-add>Add a task of your own</button>`)
}
export function cardHTML(t, due = "") {
  const sub = [subjectName(t), D.typeLabel(t)].filter(Boolean).map(esc)
  if (!due && D.isLate(t)) sub.push(`<b class="rd-late">${lateText(daysBetween(data.today, endOf(t)))}</b>`)
  return `<div class="rd-card${D.isDone(t.id) ? " done" : ""}" data-id="${t.id}">
    <button type="button" class="rd-card-b" onclick="showDetail(event,'${t.id}')">${coinBox(t)}
      <span class="rd-card-t"><span class="rd-nm">${esc(t.name)}</span>
      <span class="rd-sub">${t._personal && !D.isSide(t) ? icon("me") : ""}<span>${sub.join(", ")}</span></span>${due}
      <span class="rd-pg">${bar(t)}<em>${progressWords(t.id)}</em></span></span>
    </button>${tick(t)}</div>`
}

const onRoad = () => onTimeline() && pane === "dates" && !!data && !!document.querySelector(".rd-road")
const stopEl = key => document.querySelector(`.rd-stop[data-key="${key}"]`)
const headFoot = () => document.querySelector(".rd-tl .rd-head")?.getBoundingClientRect().bottom || 60
const inView = () => [...document.querySelectorAll(".rd-road .rd-stop")].find(e => e.getBoundingClientRect().bottom > headFoot() + 8)

/** Draws the Timeline. given comes from calendar.html, already filtered:
    { today, tasks, markers, late: Set of ids, hidden } */
export function renderTimeline(wrap, given) {
  data = given
  settle = null; pin = null
  if (lastUndo && !D.isDone(lastUndo.id)) lastUndo = null
  // Overdue work is always on the road, however far back it is
  for (const t of data.tasks) if (data.late.has(t.id)) weeks.back = Math.max(weeks.back, Math.ceil(daysBetween(endOf(t), data.today) / 7) + 2)
  stops = buildRoad({ ...data, ...weeks, points: t => D.points(t).points, isDone: t => D.isDone(t.id), showDone: doneShown })
  if (openKey === undefined || (openKey && !stops.some(s => s.key === openKey && !s.quiet))) openKey = firstOpen(stops) || undefined

  // Keep whatever is being looked at where it is, however much changes above it
  const still = arriving ? null : inView(), key = still?.dataset.key, was = still?.getBoundingClientRect().top
  const same = !arriving && wrap.querySelector(".rd-tl")?.dataset.pane === pane, slide = same ? glide(wrap, "[data-id]") : null
  const fold = same && openKey && wrap.querySelector(`.rd-stop.open[data-key="${openKey}"] .rd-fold`)?.offsetHeight

  const count = tasks => remaining({ ...data, tasks, isDone: t => D.isDone(t.id) }).reduce((n, g) => n + g.tasks.length, 0)
  leftNow = count(data.tasks)
  const left = count(data.all)   // Tasks has every one, whatever the view options hide from the road
  const late = stops.reduce((n, s) => n + s.late, 0), dates = pane === "dates"
  const tab = (k, l) => `<button type="button" data-pane="${k}" aria-pressed="${pane === k}">${l}</button>`
  wrap.innerHTML = `<div class="rd-page rd-tl" data-pane="${pane}"><div class="rd-head stick"><div class="rd-panes">${tab("dates", "Dates")}${tab("tasks", `Tasks <small>${left}</small>`)}</div>
      ${dates ? `<span id="rdWhere">${monthWords(key || data.today)}</span>` : ""}<span role="status">${lastUndo ? `<button type="button" class="rd-undo" title="${esc(lastUndo.name)}">${icon("undo")}Undo</button>` : ""}</span></div>
    ${dates && data.hidden && !leftNow ? `<div class="rd-hid"><span>Your view options hide everything that's left.</span><button type="button" class="rd-text" onclick="clearCalFilters()">Show everything</button></div>` : ""}
    ${dates ? `<div class="rd-road"><svg class="rd-line" aria-hidden="true"><path class="ahead"/><path class="behind"/><path class="dash"/></svg>${stops.map((s, i) => { const b = breakBefore(stops[i - 1], s); return (b ? breakHTML(b, stops[i - 1]) : "") + stopHTML(s) }).join("")}</div>
    <div class="rd-jump"><button type="button" class="rd-to-today" hidden>${icon("arrow")}Today</button>${late ? `<button type="button" class="rd-to-late" aria-label="${late} overdue. Go to ${late === 1 ? "it" : "the next one"}">${icon("arrow")}${late} overdue</button>` : ""}</div>` : tasksHTML(data)}</div>`
  wrap.querySelector(".rd-undo")?.addEventListener("click", () => { const u = lastUndo; lastUndo = null; window.toggleDone(u.id, false) })
  wrap.querySelector("[data-add]")?.addEventListener("click", () => D.addOwn())
  wrap.querySelectorAll(".rd-panes button").forEach(b => b.onclick = () => setPane(b.dataset.pane))
  watch?.disconnect()
  if (!dates) { const fresh = arriving; arriving = false; wireTasks(wrap, fresh); slide?.(wrap); return }
  wrap.querySelector(".rd-to-today").onclick = () => goTo(data.today, true)
  wrap.querySelector(".rd-to-late")?.addEventListener("click", toLate)
  // A closed date opens wherever you tap it. An open one closes from its circle or its date.
  wrap.querySelector(".rd-road").addEventListener("click", e => {
    const el = e.target.closest(".rd-stop.can")
    if (el && (!el.classList.contains("open") || e.target.closest(".rd-date,.rd-when"))) toggleStop(el.dataset.key)
  })
  layRoad()
  if (arriving) { arriving = false; goTo(data.today) }
  else if (key && stopEl(key)) window.scrollBy(0, stopEl(key).getBoundingClientRect().top - was)
  look()
  // A task ticked off: its date closes up around the gap instead of jumping
  const now = fold && stopEl(openKey)?.querySelector(".rd-fold")
  if (now && !calm() && Math.abs(now.offsetHeight - fold) > 2) {
    slide?.(now)
    now.animate([{ height: fold + "px" }, { height: now.offsetHeight + "px" }], { duration: 300, easing: EASE })
  }
  watch?.observe(wrap.querySelector(".rd-road"))
}

function setPane(k) {
  if (k === pane) return
  pane = k
  arriving = true   // Dates starts at today, Tasks at its top
  D.redraw()
  if (k === "tasks") window.scrollTo(0, 0)
  const el = document.querySelector(".rd-road,.rd-left")
  if (el && k === "dates" && !calm()) el.animate([{ opacity: 0, transform: "translateX(-24px)" }, { opacity: 1, transform: "none" }], { duration: 260, easing: EASE })
  document.querySelector(`.rd-panes [data-pane="${k}"]`)?.focus({ preventScroll: true })
}
const showDates = () => { if (pane !== "dates") { pane = "dates"; arriving = true; D.redraw() } }

/** Puts a date just under the header, with a little of the road before it. */
function goTo(key, smooth) {
  const el = stopEl(key)
  if (!el) return
  window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + scrollY - headFoot() - 64), behavior: smooth && !calm() ? "smooth" : "instant" })
}
/** Calendar tapped, or arriving from another page: back to where you are. */
export function toToday() {
  if (!onTimeline() || !data) { pane = "dates"; arriving = true }
  else if (pane !== "dates") showDates()
  else goTo(data.today, true)
}

function toLate() {
  const key = nextLate(stops, lateSeen)
  if (!key) return
  lateSeen = key
  goTo(key, true)
  // Get there first, then open it, so you see where the cards come from
  whenStill(() => {
    const el = onRoad() && stopEl(key)
    if (!el) return
    if (openKey !== key) toggleStop(key)
    el.classList.add("found")
    el.querySelector(".rd-date").focus({ preventScroll: true })
  })
}

/* ── Opening and closing a date ──
   The ring's pieces slide out and grow into the cards, and go back into the
   ring when it closes. The rest of the road glides along underneath: the
   fold's height is what animates, and the road is redrawn on every frame of
   it (see the ResizeObserver below). */
let settle = null   // finishes whatever is still moving
let pin = null      // { key, top }: the date tapped, held still while things move
const OPEN_MS = 460, SHUT_MS = 340

function toggleStop(key) {
  settle?.()
  const shut = openKey && stopEl(openKey), el = stopEl(key)
  const from = openKey
  openKey = openKey === key ? null : key
  if (!el) return D.redraw()
  if (calm()) { D.redraw(); stopEl(key)?.querySelector(".rd-date").focus({ preventScroll: true }); return }
  pin = { key, top: el.getBoundingClientRect().top }
  const runs = []
  if (shut) runs.push(fold(shut, stops.find(s => s.key === from), false))
  if (openKey) runs.push(fold(el, stops.find(s => s.key === key), true))
  const mine = settle = () => { if (settle === mine) settle = null; runs.forEach(r => r()); keepPin(); pin = null; layRoad(); look() }
  Promise.all(runs.map(r => r.done)).then(() => { if (settle === mine) mine() }, () => {})
  el.querySelector(".rd-date").focus({ preventScroll: true })
}

/** Starts one date folding or unfolding. Returns a function that finishes it at once; its .done is a promise. */
function fold(el, s, open) {
  const box = el.querySelector(".rd-fold"), h = box.offsetHeight, ms = open ? OPEN_MS : SHUT_MS
  const before = box.innerHTML, layer = document.createElement("div")
  layer.className = "rd-layer"; layer.inert = true
  // The cards are the real ones; the closed words lie over them and fade
  if (open) { box.innerHTML = foldHTML(s, true); layer.innerHTML = before } else layer.innerHTML = foldHTML(s, false)
  box.append(layer)
  const tall = open ? box.offsetHeight : layer.offsetHeight
  const circle = el.querySelector(".rd-date i").getBoundingClientRect(), things = [...box.querySelectorAll(":scope [data-id]")]
  const anims = things.map((c, i) => {
    const frames = outOfRing(c.getBoundingClientRect(), c.querySelector(".rd-coin-svg").getBoundingClientRect(), ringSpot(circle, i, things.length), c.classList.contains("rd-card") ? 18 : 12)
    // The first few leave one after another; past that nobody can tell
    const wait = Math.min(i, 6) * (open ? 32 : 16)
    return c.animate(frames, open ? { duration: ms - 60, delay: wait, fill: "backwards" } : { duration: ms - 90, delay: wait, fill: "both", direction: "reverse" })
  })
  anims.push(box.animate([{ height: h + "px" }, { height: tall + "px" }], { duration: ms, easing: open ? EASE : "cubic-bezier(.45,0,.2,1)", fill: "forwards" }))
  anims.push(layer.animate(open ? [{ opacity: 1 }, { opacity: 0 }] : [{ opacity: 0 }, { opacity: 0, offset: .55 }, { opacity: 1 }], { duration: open ? 140 : ms, fill: "forwards" }))
  const sum = box.querySelector(".rd-sum")
  if (sum) anims.push(sum.animate(open ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 1 }, { opacity: 0 }], { duration: open ? 260 : 120, delay: open ? 140 : 0, fill: "both" }))
  el.classList.toggle("open", open); el.classList.add("moving")
  el.querySelector(".rd-date").setAttribute("aria-expanded", open)
  let over = false
  const finish = () => {
    if (over) return
    over = true
    anims.forEach(a => a.cancel())
    if (open) layer.remove(); else box.innerHTML = foldHTML(s, false)
    el.classList.remove("moving")
  }
  finish.done = Promise.all(anims.map(a => a.finished))
  finish.done.catch(() => {})
  return finish
}
function keepPin() {
  const el = pin && stopEl(pin.key), d = el ? el.getBoundingClientRect().top - pin.top : 0
  if (Math.abs(d) > .5) window.scrollBy(0, d)
}

/** Opens the date a task is on, so a link to it has something to light up. */
export function reveal(ids) {
  if (!onTimeline() || !data) return
  const t = [...data.tasks, ...data.markers].find(x => ids.includes(x.id)), key = t && endOf(t)
  if (!key) return
  weeks.back = Math.max(weeks.back, Math.ceil(daysBetween(key, data.today) / 7) + 2)
  weeks.on = Math.max(weeks.on, Math.ceil(daysBetween(data.today, key) / 7) + 2)
  if (pane !== "dates" || key !== openKey || !stopEl(key)) { pane = "dates"; openKey = key; D.redraw() }
  goTo(key)
}

function layRoad() {
  const road = document.querySelector(".rd-road"), W = road?.clientWidth
  if (!W) return
  let x = 0, now = 0
  const boxes = [...road.querySelectorAll(".rd-stop,.rd-break")].map((e, n) => {
    const top = e.offsetTop
    // The road goes straight over a month's line, then leans as it always does
    if (e.classList.contains("rd-break")) return { x, top, bottom: top + e.offsetHeight, cy: top + e.offsetHeight / 2 }
    const b = e.querySelector(".rd-date"), i = b.firstElementChild
    if (e.classList.contains("today")) now = n
    x = b.offsetLeft + i.offsetLeft + i.offsetWidth / 2
    return { x, top, bottom: top + e.offsetHeight, cy: top + i.offsetTop + i.offsetHeight / 2 }
  })
  const H = road.offsetHeight, svg = road.querySelector("svg")
  const { behind, ahead } = roadPath(boxes, now, H)
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.setAttribute("width", W); svg.setAttribute("height", H)
  svg.querySelector(".behind").setAttribute("d", behind)
  svg.querySelector(".ahead").setAttribute("d", ahead)
  svg.querySelector(".dash").setAttribute("d", behind + ahead)
}

/* Where you are, which way today is, and more road before you reach the end. */
function look() {
  if (!onRoad()) return
  const at = inView(), today = stopEl(data.today)
  if (!at || !today) return
  seen = { key: at.dataset.key, top: at.getBoundingClientRect().top, y: scrollY }
  const where = document.getElementById("rdWhere"), words = monthWords(at.dataset.key)
  if (where.textContent !== words) where.textContent = words
  const r = today.getBoundingClientRect(), b = document.querySelector(".rd-to-today"), foot = document.querySelector(".rdn-bar")?.offsetTop || innerHeight
  const above = r.bottom < headFoot() + 20, below = r.top > foot - 30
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
  const again = () => { if (onRoad()) layRoad() }
  // The details opened beside it, or the window changed: names wrap
  // differently, so put the date being looked at back where it was
  if (typeof ResizeObserver !== "undefined") watch = new ResizeObserver(() => {
    if (!onRoad()) return
    if (pin) { keepPin(); layRoad(); return }
    const el = seen && stopEl(seen.key)
    if (el && Math.abs(el.getBoundingClientRect().top - seen.top) > 1 && scrollY === seen.y) window.scrollBy(0, el.getBoundingClientRect().top - seen.top)
    layRoad(); look()
  })
  document.fonts?.ready.then(again)
  document.fonts?.addEventListener?.("loadingdone", again)
  // Scrolling away yourself lets go of the date being held still
  for (const ev of ["wheel", "touchmove"]) window.addEventListener(ev, () => { pin = null }, { passive: true })
  window.addEventListener("scroll", () => {
    if (asked || pin) return
    asked = true
    requestAnimationFrame(() => { asked = false; look() })
  }, { passive: true })
}

/** A task was just ticked or unticked (toggleDone calls this once it's saved). */
export function ticked(t, checked) {
  if (!on() || !t) return
  lastUndo = checked ? { id: t.id, name: t.name } : lastUndo?.id === t.id ? null : lastUndo
  saidDone(t, checked)
  if (onTimeline() || calm()) return
  // The list is about to be redrawn: what moves glides, and the row that leaves shrinks away
  const wrap = document.getElementById("calWrap"), after = glide(wrap, ".rd-row[data-id]")
  const row = wrap.querySelector(`.rd-row[data-id="${CSS.escape(t.id)}"]`)
  let ghost = null
  if (row && onScreen(row)) {
    const r = row.getBoundingClientRect()
    ghost = row.cloneNode(true)
    ghost.removeAttribute("data-id")
    ghost.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;margin:0;z-index:5;pointer-events:none;box-sizing:border-box`
    ghost.setAttribute("aria-hidden", "true")
  }
  requestAnimationFrame(() => {
    after(wrap)
    if (!ghost || wrap.querySelector(`.rd-row[data-id="${CSS.escape(t.id)}"]`)) return   // it stayed, ticked
    document.body.append(ghost)
    shrinkAway(ghost).then(() => ghost.remove())
  })
}
/** Leaving the Timeline is the end of that Undo, and of the date left open. Coming back starts at today. */
export function left(view) {
  if (view !== "calendar") { lastUndo = null; openKey = undefined; lateSeen = null; arriving = true; pane = "dates"; forget() }
}

export const skeleton = () => `<div class="cal-skeleton rd-page" data-skel="road" role="status" aria-label="Loading tasks"><div class="rd-head"><span class="rd-bone" style="width:170px;height:26px"></span></div>` +
  [4, 3, 1, 2].map((n, i) => `<div class="rd-stop ${i % 2 ? "R" : "L"}"><span class="rd-date"><i class="rd-bone" style="width:56px;height:56px"></i></span><div class="rd-body"><p class="rd-when"><span class="rd-bone" style="width:110px;height:18px"></span></p><p class="rd-minis">${`<i class="rd-bone" style="width:64px;height:18px"></i>`.repeat(n)}</p></div></div>`).join("") + `</div>`

/* ══ Task details ════════════════════════════════════════════ */

/** ‹ › in the details go through every date on the road, closed ones too. */
export const order = () => onRoad() ? stops.flatMap(s => itemsOf(s).map(t => t.id)) : null

/* ── A card opens into its details ── */
let tapped = null   // what was just tapped to open them
if (typeof document !== "undefined") document.addEventListener("click", e => { tapped = e.target.closest?.('[onclick*="showDetail(event,"]') || null }, true)
const cardOf = el => el?.closest(".rd-card") || el
const logoOf = el => el.querySelector(".rd-coin-svg,svg") || el
let away = null     // the card standing in as the details, hidden until they close
function comeBack() { if (away) away.style.visibility = ""; away = null }
function detailFrames(popup, card) {
  // Where the panel rests, whatever slide it is in the middle of
  const now = popup.getBoundingClientRect(), box = { left: popup.offsetLeft, top: popup.offsetTop, width: popup.offsetWidth, height: popup.offsetHeight }
  const c = document.getElementById("rdDpCoin").getBoundingClientRect(), k = popup.offsetWidth / now.width || 1
  const logo = { left: box.left + (c.left - now.left) * k, top: box.top + (c.top - now.top) * k, width: c.width * k, height: c.height * k }
  const from = card.getBoundingClientRect(), l = logoOf(card).getBoundingClientRect()
  const start = folded({ box, logo, from, at: { x: l.left + l.width / 2, y: l.top + l.height / 2 }, scale: l.width / logo.width, round: parseFloat(getComputedStyle(card).borderRadius) || 12 })
  return [start, { ...unfolded(start.transformOrigin, 0), clipPath: "inset(0px 0px 0px 0px round 28px 28px 0px 0px)" }]
}
const seenNow = el => { const r = el?.getBoundingClientRect(); return !!r && r.height > 0 && r.bottom > headFoot() && r.top < innerHeight - 40 && el.checkVisibility() }
/* A coin on Home saved where it was; the task it opens here grows from that spot.
   Only once, and only straight after the tap. */
function homeSpot() {
  let r = null
  try { r = JSON.parse(sessionStorage.getItem("tas_road_from")); sessionStorage.removeItem("tas_road_from") } catch (e) {}
  if (!r || !(Date.now() - r.t < 8000)) return null
  const el = document.createElement("div")
  el.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;border-radius:50%;pointer-events:none;visibility:hidden`
  document.body.append(el)
  setTimeout(() => el.remove(), 600)
  return el
}
function growDetail() {
  const popup = document.getElementById("detailPopup")
  let card = cardOf(tapped)
  tapped = null
  popup.style.visibility = ""
  if (calm() || !popup.classList.contains("open")) return
  if (!card) { const spot = homeSpot(); if (spot) { popup.getAnimations().forEach(a => a.cancel()); const [a, b] = detailFrames(popup, spot); popup.animate([{ ...a, opacity: 0 }, { opacity: 1, offset: .35 }, { ...b, opacity: 1 }], { duration: 480, easing: EASE }) } return }
  if (!seenNow(card)) return
  popup.getAnimations().forEach(a => a.cancel())
  const [a, b] = detailFrames(popup, card)
  popup.animate([{ ...a, opacity: 0 }, { opacity: 1, offset: .35 }, { ...b, opacity: 1 }], { duration: 440, easing: EASE })
  comeBack(); away = card
  setTimeout(() => { if (away === card) card.style.visibility = "hidden" }, 90)
}
function shrinkDetail() {
  const popup = document.getElementById("detailPopup"), id = D.detailId()
  comeBack()
  const card = cardOf([...document.querySelectorAll(`#appWrap [onclick*="showDetail(event,'${CSS.escape(id || "")}'"]`)].find(seenNow))
  if (calm() || !card) return   // no longer on screen: it slides away instead
  popup.scrollTop = 0
  // The card fades in under the last of it, so its own words take over softly
  const [from, to] = detailFrames(popup, card)
  card.animate([{ opacity: 0 }, { opacity: 0, offset: .55 }, { opacity: 1 }], { duration: 340 })
  const a = popup.animate([{ ...to, opacity: 1 }, { opacity: 1, offset: .7 }, { ...from, opacity: 0 }], { duration: 340, easing: "cubic-bezier(.4,.1,.2,1)", fill: "forwards" })
  const end = () => { popup.style.visibility = "hidden"; setTimeout(() => { a.cancel(); popup.style.visibility = "" }, 160) }
  a.finished.then(end, () => {})
}
/* A form or question (edit, new task, progress, points, delete?) grows out of
   the button or row that opened it, and folds back into it when it closes. */
let pressed = null
if (typeof document !== "undefined") document.addEventListener("pointerdown", e => { pressed = { el: e.target.closest?.("button,a,[onclick],[role=button],.rd-row") || null, t: Date.now() } }, true)
function watchForms() {
  for (const ov of document.querySelectorAll(".modal-overlay,.marker-modal-overlay")) {
    const box = ov.querySelector(".modal,.marker-modal")
    if (!box) continue
    let from = null
    new MutationObserver(() => {
      if (!on()) return
      if (ov.classList.contains("open") && !from) {
        const el = pressed && Date.now() - pressed.t < 900 && pressed.el
        from = el && !ov.contains(el) && el.isConnected ? el : null
        if (from) growFrom(box, from, { ms: 400, round: 16 })
      } else if (ov.classList.contains("closing") && from) {
        const back = from; from = null
        if (back.isConnected && back.checkVisibility()) foldInto(box, back, { ms: 240, round: 16 }).then(a => setTimeout(() => a?.cancel?.(), 60))
      } else if (!ov.classList.contains("open")) from = null
    }).observe(ov, { attributes: true, attributeFilter: ["class"] })
  }
}

let wasOpen = false
export function watchDetail() {
  const popup = document.getElementById("detailPopup")
  new MutationObserver(() => {
    const open = popup.classList.contains("open")
    if (open === wasOpen) return
    wasOpen = open
    if (!on()) return
    open ? growDetail() : shrinkDetail()
  }).observe(popup, { attributes: true, attributeFilter: ["class"] })
}

if (typeof window !== "undefined") window.tasRoadTimeline = () => D.showTimeline()
