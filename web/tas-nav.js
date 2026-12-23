/* ─────────────────────────────────────────────────────────────
   TAS — the page navigator: the bar along the bottom of every page.

   Everyone gets four tabs: Home, Calendar, Modify, Tools. Moderators
   (the people on config/modWhitelist) also get a round + in the middle,
   which opens a small sheet of things to add.

   The + is only a shortcut. Showing it grants nothing: announce.html
   gates itself, calendar.html checks the role again before it opens a
   class form, and firestore.rules has the last word on every write.

   Usage from a page:
     import { mountNav } from "./tas-nav.js"
     mountNav({ active:"calendar", admin:isWhitelisted })

   `admin` is true, false, a promise of either, or left out for "not known
   yet". The tabs never wait for it. While it is unknown the + has its
   space held only if the last visit on this device was a moderator's, so
   for them the tabs are already where they will end up.

   `onGo(key)` lets a page handle a destination without a reload: return
   true and the link is not followed. Calling mountNav again updates the
   bar in place.

   This module deliberately has no imports: tools-shell.js would drag a
   second Firebase init into calendar.html and announce.html.
   Styling lives in tas-nav.css, which every host page links.
   ───────────────────────────────────────────────────────────── */

const TABS = [
  { key:"home",     href:"index.html",                icon:"home",     label:"Home" },
  { key:"calendar", href:"calendar.html",             icon:"calendar", label:"Calendar" },
  { key:"manage",   href:"calendar.html?view=manage", icon:"edit",     label:"Modify" },
  { key:"hub",      href:"tools.html",                icon:"tools",    label:"Tools" },
]

/* What the + offers. calendar.html reads ?add= (see addFromNav there). */
const ADDS = [
  { key:"announce",   href:"announce.html",            icon:"note",  label:"Homework card", desc:"Write today's card in the Formatter" },
  { key:"add-task",   href:"calendar.html?add=task",   icon:"check", label:"Class task",    desc:"Homework for the whole class" },
  { key:"add-marker", href:"calendar.html?add=marker", icon:"flag",  label:"Class marker",  desc:"A quiz, exam or event" },
  { key:"add-own",    href:"calendar.html?add=own",    icon:"user",  label:"My own task",   desc:"Only you can see it" },
]

/* The Tools pages each pass their own key as `active`; all light Tools. */
const TOOL_KEYS = ["hub", "qr", "link", "convert", "widget"]

/* Each entry is the inside of a 24×24 viewBox, one stroke convention. */
const PATHS = {
  home:     `<path d="M4.5 11 12 4.5l7.5 6.5V19a1 1 0 0 1-1 1H14v-5h-4v5H5.5a1 1 0 0 1-1-1z"/>`,
  calendar: `<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M8.5 3v4M15.5 3v4"/>`,
  edit:     `<path d="M5 19l.9-3.8L16 5.1a1.7 1.7 0 0 1 2.4 0l.5.5a1.7 1.7 0 0 1 0 2.4L8.8 18.1zM14 7.2l2.8 2.8"/>`,
  tools:    `<path d="M4 9h16v10H4zM9 9V6h6v3M4 13.5h16"/>`,
  plus:     `<path d="M12 5v14M5 12h14"/>`,
  note:     `<path d="M4 6h16M4 10.5h10M4 15h6"/><path d="M17 12.5l1.1 2.9 2.9 1.1-2.9 1.1L17 20.5l-1.1-2.9-2.9-1.1 2.9-1.1z"/>`,
  check:    `<rect x="4" y="4" width="16" height="16" rx="4"/><path d="m8.5 12.3 2.5 2.5 4.7-5.3"/>`,
  flag:     `<path d="M6 21V4M6 5h11l-2.5 4L17 13H6"/>`,
  user:     `<circle cx="12" cy="8" r="3.8"/><path d="M5 20c.6-3.7 3.3-5.5 7-5.5s6.4 1.8 7 5.5"/>`,
  close:    `<path d="M6 6l12 12M18 6 6 18"/>`,
}
const svg = name =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" ` +
  `stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name]}</svg>`

/* Fallback for a host that forgets to pass `active`. */
function detectActive(){
  const file = (location.pathname.split("/").pop() || "index.html").toLowerCase()
  if(file.startsWith("tools")) return "hub"
  return TABS.find(t => t.href === file)?.key || null
}

/* "The last visit here was a moderator's". It only ever holds an empty
   space open; it never shows the +. Private windows throw, hence the try. */
const HINT_KEY = "tas_nav_admin"
function readHint(){
  try{ return localStorage.getItem(HINT_KEY) === "1" }catch(e){ return false }
}
function writeHint(on){
  try{ on ? localStorage.setItem(HINT_KEY, "1") : localStorage.removeItem(HINT_KEY) }catch(e){}
}

/** What the middle of the bar shows: "on" the +, "hold" its empty space,
    "off" neither. Anything but a plain true/false is an answer still to come. */
export function plusState(admin, hint){
  if(admin === true) return "on"
  if(admin === false) return "off"
  return hint ? "hold" : "off"
}

let root = null       // the one navigator on the page
let here = null       // key of the page we are on
let handler = null    // the host's onGo
let asked = 0         // so a slow answer can't overwrite a newer one

function setPlus(state){
  root.dataset.plus = state
  if(state !== "on" && sheet().open) sheet().close()
}
function settle(admin){
  setPlus(plusState(admin, false))
  writeHint(admin)
}
const sheet = () => root.querySelector(".tasnav-sheet")

function markHere(key){
  const lit = TOOL_KEYS.includes(key) ? "hub" : key
  root.querySelectorAll(".tasnav-item").forEach(a =>
    a.dataset.key === lit ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"))
}

function build(){
  const tab = t => `<a class="tasnav-item" data-key="${t.key}" href="${t.href}">${svg(t.icon)}<span>${t.label}</span></a>`
  const el = document.createElement("div")
  /* no-anim until the first frames are out: the starting state should just
     be there, not be seen arriving. */
  el.className = "tasnav no-anim"
  el.innerHTML =
    `<nav class="tasnav-surface" aria-label="Pages">` +
      tab(TABS[0]) + tab(TABS[1]) +
      `<span class="tasnav-mid"><button class="tasnav-add" type="button" aria-label="Add" aria-haspopup="dialog">${svg("plus")}</button></span>` +
      tab(TABS[2]) + tab(TABS[3]) +
    `</nav>` +
    `<dialog class="tasnav-sheet" aria-labelledby="tasnavSheetT"><div class="tasnav-sheet-in">` +
      `<div class="tasnav-sheet-h"><h2 id="tasnavSheetT">Add</h2>` +
      `<button class="tasnav-x" type="button" aria-label="Close">${svg("close")}</button></div>` +
      ADDS.map(a => `<a class="tasnav-opt" data-key="${a.key}" href="${a.href}">` +
        `<span class="tasnav-opt-ic">${svg(a.icon)}</span>` +
        `<span><b>${a.label}</b><small>${a.desc}</small></span></a>`).join("") +
    `</div></dialog>`
  return el
}

function wire(){
  const dlg = sheet()
  root.querySelector(".tasnav-add").addEventListener("click", () => dlg.showModal())
  root.querySelector(".tasnav-x").addEventListener("click", () => dlg.close())
  // A tap on the dialog element itself is a tap on its backdrop
  dlg.addEventListener("click", e => { if(e.target === dlg) dlg.close() })
  // Escape closes the sheet (the browser does that) and nothing under it
  dlg.addEventListener("keydown", e => { if(e.key === "Escape") e.stopPropagation() })

  root.addEventListener("click", e => {
    const a = e.target.closest("a[data-key]")
    if(!a) return
    if(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return   // a new tab is the browser's business
    const key = a.dataset.key
    if(dlg.open) dlg.close()
    if(handler?.(key)){ e.preventDefault(); return }
    // Already there: a reload would only lose what is on the page
    if(key === here){ e.preventDefault(); return }
    // Light it now; the next page takes a moment
    if(a.classList.contains("tasnav-item")) markHere(key)
  })
  // Back can restore this page as it was left, with the other tab lit
  window.addEventListener("pageshow", e => { if(e.persisted) markHere(here) })
}

/** Light another tab without touching the +, for a page that holds two of them. */
export function markNav(key){
  here = key
  if(root) markHere(key)
}

/**
 * Puts the navigator on the page, or updates the one already there.
 * @param {{active?: string, admin?: boolean|Promise<boolean>, onGo?: (key:string)=>boolean}} opts
 * @returns {HTMLElement} the navigator root
 */
export function mountNav({ active, admin, onGo } = {}){
  here = active || detectActive()
  if(onGo) handler = onGo
  const first = !root
  if(first){ root = build(); wire() }
  markHere(here)

  const turn = ++asked
  if(typeof admin === "boolean") settle(admin)
  else{
    if(first) setPlus(plusState(admin, readHint()))
    admin?.then?.(ok => { if(turn === asked) settle(!!ok) },
                  () => { if(turn === asked) setPlus("off") })
  }

  if(first){
    document.body.appendChild(root)
    // The timer covers a background tab, which gets no animation frames
    const animate = () => root.classList.remove("no-anim")
    requestAnimationFrame(() => requestAnimationFrame(animate))
    setTimeout(animate, 150)
  }
  return root
}
