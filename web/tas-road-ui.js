/* ─────────────────────────────────────────────────────────────
   Road on the calendar: the tab row, the ⋯ sheet, and (further down)
   what each tab draws.

   calendar.html still owns the data and every action. It hands this file
   its helpers through initRoad, the way it does for the To Do list and
   the day report, so ticking, progress and saving stay in one place.
   Everything returns early unless html[data-road] is set.
   ───────────────────────────────────────────────────────────── */
import { icon, esc } from "./tas-road-parts.js"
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

export function initRoad(deps) {
  D = deps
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
  document.body.dataset.rdAdmin = D.isAdmin() ? "1" : ""
  if (!on()) { top?.querySelector("dialog[open]")?.close(); return }
  if (!top) build()
  const now = lit()
  top.querySelectorAll(".rd-tab").forEach(b => {
    if (b.dataset.tab === now) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current")
  })
}
