/* ─────────────────────────────────────────────────────────────
   TAS — Road's bottom nav.

   Four tabs: Home, Calendar, Class, Tools. Moderators also get a
   round + in the middle that opens a sheet of things to add.

   The + is only a shortcut. Every page it leads to still checks the
   person itself, and firestore.rules checks again before anything is
   saved, so nothing here can hand out a right.

   mountNav (tas-nav.js) calls this on every page, so the bar is always
   in the document; tas-road.css shows it only under html[data-road].
   No Firebase in here: any page can load it.
   ───────────────────────────────────────────────────────────── */

const TABS = [
  { key: "home",     href: "index.html",                icon: "home",     label: "Home", guest: true },
  { key: "calendar", href: "calendar.html",             icon: "calendar", label: "Calendar", guest: true },
  { key: "class",    href: "class.html",                icon: "people",   label: "Class" },
  { key: "hub",      href: "tools.html",                icon: "tools",    label: "Tools" },
]
const ADDS = [
  { key: "add-card",   href: "announce.html",            icon: "card",  label: "Homework card", desc: "Write it, then post it" },
  { key: "add-task",   href: "calendar.html?add=task",   icon: "check", label: "Class task",    desc: "Everyone sees it" },
  { key: "add-marker", href: "calendar.html?add=marker", icon: "flag",  label: "Class marker",  desc: "A quiz, exam or event" },
  { key: "add-own",    href: "calendar.html?add=own",    icon: "me",    label: "My own task",   desc: "Only you see it" },
]
// Every Tools page passes its own key; they all light Tools
const TOOL_KEYS = ["hub", "qr", "link", "convert", "widget"]

const PATHS = {
  home:     `<path d="M4 11l8-7 8 7v8.500a1 1 0 0 1-1 1h-4.500v-6h-5v6H5a1 1 0 0 1-1-1z"/>`,
  calendar: `<rect x="4" y="5" width="16" height="15.500" rx="3"/><path d="M4 10h16M8 3v4M16 3v4"/>`,
  people:   `<circle cx="9" cy="9" r="3.300"/><path d="M3 19.500c.500-3.500 2.800-5.200 6-5.200s5.500 1.700 6 5.200M15.500 6a3 3 0 0 1 0 6M17.500 14.800c2 .600 3.200 2.200 3.500 4.700"/>`,
  tools:    `<path d="M4 8.500h16v10.500a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zM9 8.500V6a1.500 1.500 0 0 1 1.500-1.500h3A1.500 1.500 0 0 1 15 6v2.500M4 13.500h16"/>`,
  plus:     `<path d="M12 5v14M5 12h14"/>`,
  close:    `<path d="M6 6l12 12M18 6L6 18"/>`,
  card:     `<path d="M4 6h13M4 11h8M4 16h6M17 12.500l1.200 2.800 2.800 1.200-2.800 1.200L17 20.500l-1.200-2.800-2.800-1.200 2.800-1.200z"/>`,
  check:    `<circle cx="12" cy="12" r="8.500"/><path d="M8.300 12.200l2.600 2.600 4.800-5.300"/>`,
  flag:     `<path d="M6 20.500V4M6 4.500h11.500l-2.500 4 2.500 4H6"/>`,
  me:       `<circle cx="12" cy="8" r="3.700"/><path d="M5 20c.700-4 3.300-6 7-6s6.300 2 7 6"/>`,
}
const svg = n => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[n]}</svg>`

/* Was the last visit on this device a moderator's? Only decides whether
   the +'s space is kept while the real check runs. */
const HINT = "tas_road_admin"
const readHint = () => { try { return localStorage.getItem(HINT) === "1" } catch (e) { return false } }
const writeHint = on => { try { on ? localStorage.setItem(HINT, "1") : localStorage.removeItem(HINT) } catch (e) {} }

/** on: shown · hold: an empty space, waiting for the check · off: no space */
export function plusState(admin, hint) {
  if (admin === true) return "on"
  if (admin === false) return "off"
  return hint ? "hold" : "off"
}

/* Where Format's Back button goes. Kept for the tab, and only ever one of
   our own pages: a name plus an optional query, never a full address. */
import { popSheet, rise } from "./tas-road-motion.js"
const BACK = "tas_road_back"
export const safeBack = v => /^(index|calendar|class|tools|tools-[a-z]+)\.html(\?[\w=&-]*)?$/.test(v || "") ? v : "calendar.html"
export const readBack = () => { try { return safeBack(sessionStorage.getItem(BACK)) } catch (e) { return "calendar.html" } }
function rememberBack() {
  const file = (location.pathname.split("/").pop() || "index").replace(/\.html$/, "") || "index"
  if (file === "announce") return
  const view = pageView?.()
  try { sessionStorage.setItem(BACK, safeBack(file + ".html" + (view ? "?view=" + view : ""))) } catch (e) {}
}

let root = null, here = null, handler = null, pageView = null, asked = 0
const sheet = () => root.querySelector(".rdn-sheet")

/** The +'s state right now. The calendar's Modify tab goes by the same answer. */
export const plusNow = () => root ? root.dataset.plus : plusState(undefined, readHint())

function setPlus(state) {
  root.dataset.plus = state
  const b = root.querySelector(".rdn-add")
  b.tabIndex = state === "on" ? 0 : -1
  if (state !== "on" && sheet().open) sheet().close()
}
function markHere(key) {
  const lit = TOOL_KEYS.includes(key) ? "hub" : key
  root.querySelectorAll(".rdn-tab").forEach(a =>
    a.dataset.key === lit ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"))
}
function build() {
  const tab = t => `<a class="rdn-tab${t.guest ? "" : " rdn-acct"}" data-key="${t.key}" href="${t.href}">${svg(t.icon)}<span>${t.label}</span></a>`
  const el = document.createElement("div")
  el.className = "rdn no-anim"
  el.innerHTML = `<nav class="rdn-bar" aria-label="Pages">${tab(TABS[0])}${tab(TABS[1])}` +
      `<span class="rdn-mid"><button class="rdn-add" type="button" aria-label="Add or post" aria-haspopup="dialog">${svg("plus")}</button></span>` +
      `${tab(TABS[2])}${tab(TABS[3])}</nav>` +
    `<dialog class="rdn-sheet rd-sheet" aria-labelledby="rdnT"><div class="rd-sheet-in">` +
      `<div class="rd-sheet-h"><h2 id="rdnT">Add or post</h2><button class="rd-x" type="button" aria-label="Close">${svg("close")}</button></div>` +
      ADDS.map(a => `<a class="rd-opt" data-key="${a.key}" href="${a.href}"><i>${svg(a.icon)}</i><span><b>${a.label}</b><small>${a.desc}</small></span></a>`).join("") +
    `</div></dialog>`
  return el
}
function wire() {
  const dlg = sheet(), pop = popSheet(dlg, root.querySelector(".rdn-add"), 28)
  root.querySelector(".rdn-add").addEventListener("click", pop.open)
  root.querySelector(".rd-x").addEventListener("click", pop.shut)
  dlg.addEventListener("keydown", e => { if (e.key === "Escape") e.stopPropagation() })
  root.addEventListener("click", e => {
    const a = e.target.closest("a[data-key]")
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    const key = a.dataset.key
    if (dlg.open) dlg.close()
    if (key === "add-card") {
      if (here === "announce") { e.preventDefault(); return }   // already writing one
      rememberBack()
    }
    if (handler?.(key)) { e.preventDefault(); return }
    if (key === here) { e.preventDefault(); return }   // a reload would only lose what's on the page
    if (a.classList.contains("rdn-tab")) markHere(key)
  })
  // Back can restore this page as it was left, with the other tab lit
  window.addEventListener("pageshow", e => {
    if (e.persisted) markHere(here)
    document.querySelectorAll(".tc-title").forEach(t => t.style.viewTransitionName = "")
  })
  // Tools: the list rises in
  if (document.documentElement.hasAttribute("data-road")) rise(document.querySelectorAll(".tool-card"))
  // The tool you tap takes its name with it into the tool's own header
  document.addEventListener("click", e => {
    const card = e.target.closest?.("a.tool-card:not(.ext)")
    if (card && document.documentElement.hasAttribute("data-road")) card.querySelector(".tc-title").style.viewTransitionName = "rd-tool"
  })
}

/** Light another tab. */
export function markRoadNav(key) { here = key; if (root) markHere(key) }

/**
 * Puts the bar on the page, or updates the one already there.
 * admin: true/false once known, a promise of it, or left out while it isn't.
 * guest: signed out, so only the tabs that work without an account.
 * onGo(key): return true to handle a tap without leaving the page.
 * viewOf(): the page's current view, for Format's Back button.
 */
export function mountRoadNav({ active, admin, guest, onGo, viewOf } = {}) {
  if (typeof document === "undefined") return null
  if (active) here = active
  if (onGo) handler = onGo
  if (viewOf) pageView = viewOf
  const first = !root
  if (first) { root = build(); wire() }
  if (guest !== undefined || first) root.classList.toggle("guest", !!guest)
  markHere(here)

  const turn = ++asked
  if (typeof admin === "boolean") {
    setPlus(plusState(admin, false))
    // Signed out isn't "not a moderator": keep the space for next time
    if (!guest) writeHint(admin)
  } else {
    if (first || root.dataset.plus !== "on") setPlus(plusState(undefined, !guest && readHint()))
    admin?.then?.(ok => { if (turn === asked) { setPlus(plusState(!!ok, false)); writeHint(!!ok) } },
                  () => { if (turn === asked) setPlus("off") })
  }
  if (first) {
    document.body.appendChild(root)
    const go = () => root.classList.remove("no-anim")
    requestAnimationFrame(() => requestAnimationFrame(go))
    setTimeout(go, 150)   // a background tab gets no frames
  }
  return root
}
