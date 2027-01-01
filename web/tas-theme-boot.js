/* ─────────────────────────────────────────────────────────────
   TAS — which theme, decided before first paint.

   Loaded as a plain blocking <script> in <head> by every themed page,
   so html[data-theme] is right before anything is drawn and nothing
   flashes. It replaces the one-liner each page used to copy.

   The choice saved in tas_theme:
     road   — New: the main look, and the default.
   The rest are Legacy, with the older layout:
     sky    — calm white and soft blue, after DESIGN.md.
              Follows the device: "sky" in light mode, "sky-dark" in
              dark, and switches live when the device does.
     dark   — Dark: the navy and pink glass that came before.
     light  — Classic, green on white.
     paper  — Papercraft.
            Road is white, a winding road, one pink. Light only. It is the light
              base plus html[data-road], which tas-road.css and the
              tas-road-*.js files key on.

   "sky" is built on the light theme the way paper is (every light rule
   is written :is(light, paper, sky)); "sky-dark" is built on the dark
   base, which is what the unthemed CSS already draws.

   Christmas — a season, not a fifth theme. All of December it lays
   html[data-season="xmas"] over Sky (light or dark, by the device), so
   every Sky rule still holds and tas-xmas.css only says what changes.
   It turns itself on each December 1st and off on January 1st; the
   saved theme underneath is never touched. It never covers Road unless
   Christmas was picked this year (tas_xmas_on holds the year). Picking another theme in
   December turns it off for the rest of that December only
   (tas_xmas_off holds the year). ?season=xmas previews it any time.
   Mods get it all year: the calendar marks a whitelisted account with
   tas_xmas_mod once it knows (tasSetXmasMod), and every page after that
   treats the whole year like December for them.

   Home and the Formatter have looks of their own and never followed the
   theme. They load this with data-road-only, which adds data-road when
   Road is on and otherwise leaves the page exactly as it was.

   Class is always drawn in Road, whatever is picked. It loads this with
   data-road-always, which reads and saves nothing.
   ───────────────────────────────────────────────────────────── */
(function () {
  var KEY = "tas_theme"
  // TAS saved "sky" for people by itself (and "dark" before that), so being
  // the default reaches almost nobody. Those two move to Road once. Light,
  // Paper and a Dark picked since then were real picks and stay, and so does
  // any pick made after this.
  var PICKED = "tas_theme_sky"   // set since "dark" stopped being saved by itself
  var MOVED = "tas_theme_road"
  var OLD = "tas_theme_old"      // the last Legacy theme, for the Legacy tab
  var CHOICES = ["sky", "dark", "light", "paper", "road"]
  var XMAS_OFF = "tas_xmas_off"
  var XMAS_ON = "tas_xmas_on"
  var XMAS_MOD = "tas_xmas_mod"
  var mq = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null
  var me = document.currentScript
  var roadOnly = !!(me && me.hasAttribute("data-road-only"))

  var always = !!(me && me.hasAttribute("data-road-always"))

  function stored() {
    if (always) return "road"
    var t = null
    try {
      t = localStorage.getItem(KEY)
      if (!localStorage.getItem(MOVED)) {
        if (t === "sky" || (t === "dark" && !localStorage.getItem(PICKED))) {
          localStorage.setItem(OLD, t)
          localStorage.setItem(KEY, t = "road")
          localStorage.setItem("tas_road_hello", "1")   // the calendar says so, once
        }
        localStorage.setItem(PICKED, "1"); localStorage.setItem(MOVED, "1")
      }
    } catch (e) {}
    if (!t) return "road"   // nothing picked yet: Road, and nothing is saved
    return CHOICES.indexOf(t) === -1 ? "sky" : t
  }

  // The attribute the CSS keys on, which for sky depends on the device.
  function resolve(choice) {
    if (choice === "road") return "light"
    return choice === "sky" && mq && mq.matches ? "sky-dark" : choice
  }

  var now = new Date()
  var year = String(now.getFullYear())
  var forced = false
  try { forced = /(?:^|[?&])season=xmas(?:&|$)/.test((window.location && window.location.search) || "") } catch (e) {}
  function xmasOptedOut() {
    try { return localStorage.getItem(XMAS_OFF) === year } catch (e) { return false }
  }
  var mod = false
  try { mod = localStorage.getItem(XMAS_MOD) === "1" } catch (e) {}
  // December for everyone; every month for mods
  function seasonOpen() { return forced || mod || now.getMonth() === 11 }
  function xmasPicked() {
    try { return localStorage.getItem(XMAS_ON) === year } catch (e) { return false }
  }
  var choice = stored()
  // The season lays itself over every theme but Road, unless picked.
  function autoXmas() { return !always && seasonOpen() && !xmasOptedOut() && (choice !== "road" || xmasPicked()) }
  if (always) forced = false
  var xmas = forced || autoXmas()

  function roadOn() { return !xmas && choice === "road" }
  // The browser's own bar (Android, installed app) matches the page top.
  var BAR = { sky: "#f8fbff", "sky-dark": "#0b1530", dark: "#0b1c3d", light: "#f4f6f4", paper: "#c5dccf" }
  var XMAS_BAR = { sky: "#fbf3e6", "sky-dark": "#10241a" }
  var pageMove = null
  function apply() {
    var html = document.documentElement
    var road = roadOn()
    if (road) html.dataset.road = ""
    else delete html.dataset.road
    // Road only: moving between its pages fades instead of flashing white
    if (road && !pageMove) {
      pageMove = document.createElement("style")
      pageMove.textContent = "@media (prefers-reduced-motion:no-preference){@view-transition{navigation:auto}}"
      document.head.appendChild(pageMove)
    } else if (!road && pageMove) { pageMove.remove(); pageMove = null }
    if (roadOnly) {
      html.style.colorScheme = road ? "light" : ""
      return
    }
    var t = resolve(xmas ? "sky" : choice)
    html.dataset.theme = t
    if (xmas) html.dataset.season = "xmas"
    else delete html.dataset.season
    document.documentElement.style.colorScheme = window.tasIsDark() ? "dark" : "light"
    var meta = document.querySelector('meta[name="theme-color"]')
    if (meta) meta.setAttribute("content", (xmas && XMAS_BAR[t]) || (road && "#ffffff") || BAR[t] || BAR.dark)
  }

  // True while Road is what's on screen: picked, and out of season.
  window.tasRoadOn = roadOn
  // What the picker shows as chosen: Christmas while the season is on.
  window.tasThemeChoice = function () { return xmas ? "xmas" : choice }
  // What the Legacy tab goes back to
  window.tasLegacyTheme = function () {
    var t = null
    try { t = localStorage.getItem(OLD) } catch (e) {}
    return CHOICES.indexOf(t) > -1 && t !== "road" ? t : choice !== "road" ? choice : "sky"
  }
  // True in December (or when previewing): the picker offers Christmas.
  window.tasXmasSeason = seasonOpen
  // The calendar calls this once it knows whether the account is a mod.
  window.tasSetXmasMod = function (on) {
    on = !!on
    if (on === mod) return
    mod = on
    try { if (on) localStorage.setItem(XMAS_MOD, "1"); else localStorage.removeItem(XMAS_MOD) } catch (e) {}
    var was = xmas
    xmas = forced || autoXmas()
    if (xmas !== was) { apply(); document.dispatchEvent(new CustomEvent("tas-theme")) }
  }
  // Dark surfaces take the light-on-dark logo: Dark and sky's dark mode.
  window.tasIsDark = function () {
    var t = document.documentElement.dataset.theme
    return t === "dark" || t === "sky-dark"
  }
  // Saves the pick and applies it. Pages wrap it to update their own chrome.
  window.tasApplyTheme = function (t) {
    if (t === "xmas") {
      xmas = true
      try { localStorage.removeItem(XMAS_OFF); localStorage.setItem(XMAS_ON, year) } catch (e) {}
    } else {
      choice = CHOICES.indexOf(t) === -1 ? "sky" : t
      try { localStorage.setItem(KEY, choice); localStorage.removeItem(XMAS_ON); if (choice !== "road") localStorage.setItem(OLD, choice) } catch (e) {}
      // Leaving Christmas in December means "not this year".
      if (xmas || window.tasXmasSeason()) {
        xmas = false
        forced = false
        try { localStorage.setItem(XMAS_OFF, year) } catch (e) {}
      }
    }
    // Switching fades the whole page across in a quarter of a second, where
    // the browser can; a page load never fades (it's painted right first)
    var swap = function () { apply(); document.dispatchEvent(new CustomEvent("tas-theme")) }
    var still = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches
    if (!document.startViewTransition || still) return swap()
    var fade = document.createElement("style")
    fade.textContent = "::view-transition-group(*),::view-transition-old(*),::view-transition-new(*){animation-duration:.25s}"
    document.head.appendChild(fade)
    document.startViewTransition(swap).finished.finally(function () { fade.remove() })
  }
  if (mq) {
    var onChange = function () {
      if (choice !== "sky" && !xmas) return
      apply()
      document.dispatchEvent(new CustomEvent("tas-theme"))
    }
    if (mq.addEventListener) mq.addEventListener("change", onChange)
    else if (mq.addListener) mq.addListener(onChange)
  }
  apply()
})()
