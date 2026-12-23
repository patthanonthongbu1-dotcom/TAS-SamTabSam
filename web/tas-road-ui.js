/* ─────────────────────────────────────────────────────────────
   Road on the calendar: the tab row, the ⋯ sheet, and (further down)
   what each tab draws.

   calendar.html still owns the data and every action. It hands this file
   its helpers through initRoad, the way it does for the To Do list and
   the day report, so ticking, progress and saving stay in one place.
   Everything returns early unless html[data-road] is set.
   ───────────────────────────────────────────────────────────── */
import { icon, esc, coinSVG, artOf } from "./tas-road-parts.js"
import { buildStops, nearestOpen, tasksLeft, gaps, roadPath, coinLabels, dateWords, daysText, lateText, daysBetween } from "./tas-road-state.js"
import { markRoadNav } from "./tas-road-nav.js"

export const on = () => typeof document !== "undefined" && document.documentElement.dataset.road !== undefined

let D = null      // calendar.html's helpers
let top = null    // the tab row, built the first time Road is on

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
  top.querySelectorAll(".rd-tab").forEach(b => {
    if (b.dataset.tab === now) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current")
  })
}

/* ══ Pieces every tab uses ═══════════════════════════════════ */

export const num = n => Number(n || 0).toLocaleString("en-US")
const onTimeline = () => on() && D?.view() === "calendar" && D.mode() === "timeline"

/** A task's coin: subject icon, my progress round it. */
export function coin(t, size = 50) {
  const done = D.isDone(t.id), p = D.progress(t.id)
  return coinSVG({
    color: t.type === "marker" ? "#17203A" : D.color(t.subject), art: t.type === "marker" ? "M7 20V5h11l-2.800 4 2.800 4H7" : artOf(t, D.subjects()),
    pct: p ? D.pct(p) : 0, done, dashed: D.kind(t) === "prediction", size,
  }) + (D.isSide(t) ? `<span class="rd-moon" title="Side quest">${icon("moon")}</span>` : "")
}
export const endOf = t => String(t.end || t.date || "").slice(0, 10)
export const subjectName = t => { const h = D.match(t.subject); return h ? h.short || h.name : (t.subject || "").trim() }
/** What coinLabels asks for: which subject a task has, and its short name */
export const labelKey = t => { const h = D.match(t.subject), n = subjectName(t); return n ? { key: h ? h.id || h.name : n, short: n } : null }

/** "67%, 2 of 3" — both ways of saying it, or just the percent if that's how it is tracked. */
export function progressWords(id) {
  if (D.isDone(id)) return "Done"
  const p = D.progress(id)
  if (!p) return "0%"
  return D.pct(p) + "%" + (p.mode === "percent" ? "" : `, ${p.value} of ${p.total}`)
}
export const bar = t => {
  const p = D.progress(t.id), v = D.isDone(t.id) ? 100 : p ? D.pct(p) : 0
  return `<span class="rd-bar"><i style="width:${v}%;background:${esc(D.color(t.subject))}"></i></span>`
}
/* The same control the old timeline has: .check-row and cr-<id> are what the
   page's hold-to-set-up-progress gesture looks for. */
export const tick = t => `<label class="check-row rd-tick" id="cr-${t.id}" title="Hold to set up progress">
    <input type="checkbox" aria-label="Done: ${esc(t.name)}"${D.isDone(t.id) ? " checked" : ""} onchange="toggleDone('${t.id}',this.checked,this)">
    <span class="hold-ring"></span></label>`

/* ══ Timeline ════════════════════════════════════════════════ */

let openKey            // undefined until the page has picked one; null is "all closed"
let lastUndo = null    // { id, name } of the last task ticked off
let lastKeys = []
const DONE_KEY = "tas_road_done"
let doneShown = false
try { doneShown = localStorage.getItem(DONE_KEY) === "1" } catch (e) {}
export const showsDone = () => doneShown
export function setShowsDone(v) {
  doneShown = !!v
  try { v ? localStorage.setItem(DONE_KEY, "1") : localStorage.removeItem(DONE_KEY) } catch (e) {}
}

function stopHTML(s, i, today) {
  const open = s.key === openKey
  const w = s.late ? null : dateWords(s.key), thisMonth = today.slice(0, 7)
  const flag = m => `${icon("flagOn")}<span>${esc(D.marker(m).label)}: ${esc(m.name)}</span>`
  const when = s.late
    ? `<b>Overdue</b><span>${s.tasks.length === 1 ? lateText(s.days) : `since ${dateWords(endOf(s.tasks[0])).num} ${dateWords(endOf(s.tasks[0])).mo}`}</span>`
    // One line while it fits, so two weeks of dates stay on one screen
    : `<em><b>${w.wd}${s.key.slice(0, 7) !== thisMonth ? " " + w.mo : ""}</b> <span>${daysText(s.days)}</span></em>`
  const label = (s.late ? "Overdue" : `${w.text}, ${daysText(s.days)}`) + `, ${s.left} left` + (s.points ? `, ${num(s.points)} points` : "")
  let body = ""
  if (open) {
    body = s.markers.map(m => `<button type="button" class="rd-mk" onclick="showDetail(event,'${m.id}')">${flag(m)}</button>`).join("")
    body += s.tasks.length
      ? `<p class="rd-sum">${s.left} ${s.left === 1 ? "task" : "tasks"}${s.points ? `, ${num(s.points)} pt` : ""}</p>` + s.tasks.map(t => cardHTML(t, s, today)).join("")
      : `<p class="rd-sum">Nothing to hand in</p>`
  } else {
    if (s.markers.length) body = `<p class="rd-flag">${flag(s.markers[0])}${s.markers.length > 1 ? `<em>+${s.markers.length - 1}</em>` : ""}</p>`
    if (s.tasks.length) {
      const names = coinLabels(s.tasks, labelKey)
      body += `<div class="rd-coins">` + s.tasks.map((t, j) =>
        `<button type="button" class="rd-coin" onclick="showDetail(event,'${t.id}')" aria-label="${esc(t.name)}, ${esc(progressWords(t.id))}">${coin(t)}<span>${esc(names[j])}</span></button>`).join("") + `</div>`
    }
  }
  return `<section class="rd-stop ${i % 2 ? "R" : "L"}${open ? " open" : ""}${s.late ? " late" : ""}${s.days === 0 ? " today" : ""}" data-key="${s.key}">
    <button type="button" class="rd-date" aria-expanded="${open}" aria-label="${esc(label)}"><i style="width:${s.size}px;height:${s.size}px">${s.late ? "!" : w.num}</i>${when}</button>
    <div class="rd-body${s.markers.length ? " mk" : ""}" style="--sz:${s.size}px">${body}</div></section>`
}
function cardHTML(t, s, today) {
  const sub = [subjectName(t), D.typeLabel(t)].filter(Boolean).map(esc)
  if (s.late) sub.push(`<b class="rd-late">${lateText(daysBetween(today, endOf(t)))}</b>`)
  return `<div class="rd-card${D.isDone(t.id) ? " done" : ""}">
    <button type="button" class="rd-card-b" onclick="showDetail(event,'${t.id}')">
      <span class="rd-nm">${esc(t.name)}</span>
      <span class="rd-sub">${D.isSide(t) ? icon("moon") : t._personal ? icon("me") : ""}<span>${sub.join(", ")}</span></span>
      <span class="rd-pg">${bar(t)}<em>${progressWords(t.id)}</em></span>
    </button>${tick(t)}</div>`
}

/** Draws the Timeline. data comes from calendar.html, already filtered. */
export function renderTimeline(wrap, data) {
  const today = data.today
  const stops = buildStops({ ...data, points: t => D.points(t).points, isDone: t => D.isDone(t.id), showDone: doneShown })
  const keys = stops.map(s => s.key)
  // Pick the nearest unfinished date on arrival, and again if the open one is gone
  if (openKey === undefined || (openKey && !keys.includes(openKey))) openKey = nearestOpen(stops) || undefined
  lastKeys = keys
  if (lastUndo && !D.isDone(lastUndo.id)) lastUndo = null
  const n = tasksLeft(stops)
  const head = `<div class="rd-head${lastUndo ? " stick" : ""}"><h1>${n ? `${n} ${n === 1 ? "task" : "tasks"} left` : data.hidden && !stops.length ? "Nothing showing" : "All clear"}</h1>` +
    `<span role="status">${lastUndo ? `<button type="button" class="rd-undo" title="${esc(lastUndo.name)}">${icon("undo")}Undo</button>` : ""}</span></div>`
  let body
  if (!stops.length) {
    body = data.hidden
      ? `<div class="rd-empty"><p>Your view options hide everything that's left.</p><button type="button" class="rd-btn" onclick="clearCalFilters()">Show everything</button></div>`
      : `<div class="rd-empty"><p>This is where you see what's coming and when.</p>` +
        (D.isGuest() ? `<button type="button" class="rd-btn" onclick="requireSignIn('add a task')">Sign in to add your own</button>`
                     : `<button type="button" class="rd-btn" data-add>Add a task of your own</button>`) + `</div>`
  } else {
    body = `<div class="rd-road"><svg class="rd-line" aria-hidden="true"><path/></svg>${stops.map((s, i) => stopHTML(s, i, today)).join("")}</div>`
  }
  wrap.innerHTML = `<div class="rd-page rd-tl">${head}${body}</div>`
  wrap.querySelector(".rd-undo")?.addEventListener("click", () => { const u = lastUndo; lastUndo = null; window.toggleDone(u.id, false) })
  wrap.querySelector("[data-add]")?.addEventListener("click", () => D.addOwn())
  wrap.querySelectorAll(".rd-date").forEach(b => b.addEventListener("click", () => toggleStop(b.parentElement.dataset.key)))
  layRoad(stops)
}

function toggleStop(key) {
  const find = () => document.querySelector(`.rd-stop[data-key="${key}"]`)
  const was = find().getBoundingClientRect().top
  openKey = openKey === key ? null : key
  D.redraw()
  const el = find()
  if (!el) return
  // Closing the date above would slide this one off; keep it under the thumb
  window.scrollBy(0, el.getBoundingClientRect().top - was)
  el.querySelector(".rd-date").focus({ preventScroll: true })
  if (openKey === key) el.classList.add("unfold")
}
/** Opens the date a task is on, so a link to it has something to light up. */
export function reveal(ids) {
  if (!onTimeline()) return
  for (const id of ids) {
    const key = document.querySelector(`.rd-stop [onclick*="'${CSS.escape(id)}'"]`)?.closest(".rd-stop").dataset.key
    if (key) { if (key !== openKey) { openKey = key; D.redraw() } return }
  }
}

let laid = null
function layRoad(stops) {
  laid = stops
  const road = document.querySelector(".rd-road")
  if (!road) return
  const els = [...road.querySelectorAll(".rd-stop")], W = road.clientWidth
  if (!W) return
  els.forEach(e => { e.style.marginBottom = "" })
  const navH = document.querySelector(".rdn-bar")?.offsetHeight || 88
  const room = innerHeight - navH - (road.getBoundingClientRect().top + scrollY)
  const g = gaps(stops, els.map(e => e.offsetHeight), room - 24)
  els.forEach((e, i) => { if (g[i]) e.style.marginBottom = g[i] + "px" })
  const boxes = els.map((e, i) => {
    const b = e.querySelector(".rd-date"), top = e.offsetTop
    return { x: b.offsetLeft + b.offsetWidth / 2, top, bottom: top + e.offsetHeight, cy: top + b.offsetTop + stops[i].size / 2, cut: top + b.offsetTop + b.offsetHeight + 5 }
  })
  // It carries on past the last date, to the foot of the screen at least
  const H = Math.max(room, boxes.at(-1).bottom + 70)
  road.style.minHeight = H + "px"
  const svg = road.querySelector("svg")
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.setAttribute("width", W); svg.setAttribute("height", H)
  svg.firstElementChild.setAttribute("d", roadPath(boxes, { x: W / 2, y: H + 12 }))
}
if (typeof window !== "undefined") {
  const again = () => { if (onTimeline() && laid) layRoad(laid) }
  window.addEventListener("resize", again)
  document.fonts?.ready.then(again)
  document.fonts?.addEventListener?.("loadingdone", again)
}

/** A task was just ticked or unticked (toggleDone calls this once it's saved). */
export function ticked(t, checked) {
  if (!on() || !t) return
  lastUndo = checked ? { id: t.id, name: t.name } : lastUndo?.id === t.id ? null : lastUndo
}
/** Leaving the Timeline is the end of that Undo, and of the date left open. */
export function left(view) {
  if (view !== "calendar") { lastUndo = null; openKey = undefined }
}

export const skeleton = () => `<div class="cal-skeleton rd-page" data-skel="road" role="status" aria-label="Loading tasks"><div class="rd-head"><span class="rd-bone" style="width:150px;height:24px"></span></div>` +
  [4, 3, 1, 2].map((n, i) => `<div class="rd-stop ${i % 2 ? "R" : "L"}" style="margin-bottom:52px"><span class="rd-date"><i class="rd-bone" style="width:56px;height:56px"></i></span><div class="rd-body"><div class="rd-coins">${`<span class="rd-coin"><i class="rd-bone" style="width:50px;height:50px"></i></span>`.repeat(n)}</div></div></div>`).join("") + `</div>`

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
