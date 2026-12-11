/* ─────────────────────────────────────────────────────────────
   TAS — Christmas decorations. Draws the lights, the snow, the hat
   and the holly while html[data-season="xmas"] is set (December, see
   tas-theme-boot.js), and takes them all down again when it isn't.
   Re-checks on the "tas-theme" event, so picking a theme in Settings
   adds or removes them live.

   Everything here is aria-hidden and pointer-events:none: it is
   decoration, never content. Snow is off under reduced motion and has
   its own switch (tas_snow = "0" turns it off).

   Plain script (no module) so the Tools pages can load it the same way.
   ───────────────────────────────────────────────────────────── */
(function () {
  var root = document.documentElement
  var SNOW_KEY = "tas_snow"
  var reduce = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : { matches: false }

  function on() { return root.dataset.season === "xmas" }
  function snowOn() {
    try { return localStorage.getItem(SNOW_KEY) !== "0" } catch (e) { return true }
  }

  var HAT = '<svg viewBox="0 0 34 28" aria-hidden="true"><path d="M4 21 C8 9 16 3 25 4 C29 5 31 9 30 13 C27 10 23 10 20 12 C15 15 12 19 12 22 Z" fill="#c62a1f"/>' +
    '<path d="M25 4 C29 5 31 9 30 13 C29 11 27 10 25 10 Z" fill="#9b1c13"/>' +
    '<rect x="1.5" y="19.5" width="16" height="6.5" rx="3.2" fill="#fffaf2"/><circle cx="30.5" cy="14" r="3.4" fill="#fffaf2"/></svg>'
  var HOLLY = '<svg viewBox="0 0 46 34" aria-hidden="true">' +
    '<path d="M22 20 C16 18 10 20 3 16 C7 15 8 12 6 9 C11 11 14 9 15 6 C17 10 20 11 23 10 C21 13 22 17 22 20Z" fill="#1f6b45"/>' +
    '<path d="M24 20 C30 17 35 19 43 14 C39 13 38 10 40 7 C35 9 32 7 31 4 C29 8 26 9 23 8 C25 12 24 16 24 20Z" fill="#2f8a5c"/>' +
    '<path d="M22 19 C18 15 12 13 7 12 M24 19 C28 14 34 11 39 10" stroke="#174d33" stroke-width="0.9" fill="none"/>' +
    '<circle cx="21" cy="22" r="3.6" fill="#c62a1f"/><circle cx="26.5" cy="23" r="3.3" fill="#b42318"/><circle cx="23.5" cy="27.5" r="3.2" fill="#d6453a"/>' +
    '<circle cx="20" cy="21" r="1" fill="#fff" opacity=".7"/><circle cx="25.6" cy="22" r=".9" fill="#fff" opacity=".7"/></svg>'

  var BOW = '<svg viewBox="0 0 62 44" aria-hidden="true"><defs><linearGradient id="xmGold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f6d98a"/><stop offset=".55" stop-color="#c8963e"/><stop offset="1" stop-color="#9c6d24"/></linearGradient></defs>' +
    '<path d="M28 22 C18 8 4 6 3 15 C2 24 16 26 28 22Z" fill="url(#xmGold)"/><path d="M34 22 C44 8 58 6 59 15 C60 24 46 26 34 22Z" fill="url(#xmGold)"/>' +
    '<path d="M28 23 L19 42 L24 40 L27 44 L30 26Z" fill="#b98a35"/><path d="M34 23 L43 42 L38 40 L35 44 L32 26Z" fill="#b98a35"/>' +
    '<path d="M9 14 C14 12 21 15 26 20" stroke="#8a6020" stroke-width="1.1" fill="none" opacity=".6"/><path d="M53 14 C48 12 41 15 36 20" stroke="#8a6020" stroke-width="1.1" fill="none" opacity=".6"/>' +
    '<rect x="26" y="16" width="10" height="11" rx="4" fill="#d8a94c" stroke="#9c6d24" stroke-width="1"/></svg>'

  // A snowy village for the bottom of the page: pines, little lit houses,
  // drifts. Drawn once at 1200×150 and scaled; dark mode just changes the
  // fills through CSS variables on the <svg>.
  function villageSVG() {
    var dark = root.dataset.theme === "sky-dark"
    var C = dark
      ? { far: "#2a4436", snow: "#e9eef0", snow2: "#cfd9dc", pine: "#123423", pine2: "#1a4a32", wall: "#5b2a20", wall2: "#3e4a5a", roof: "#2a1a16", win: "#ffcf6b", door: "#2a1610" }
      : { far: "#e7c9a9", snow: "#ffffff", snow2: "#f1ece6", pine: "#1f5c3c", pine2: "#2f7a50", wall: "#b4432f", wall2: "#7a5a46", roof: "#4a2a20", win: "#ffc95a", door: "#5a2a1c" }
    function pine(x, h, c) {
      var w = h * 0.62, y = 150 - 18
      var p = ""
      for (var i = 0; i < 3; i++) {
        var ty = y - h + i * h * 0.26, by = ty + h * 0.48, hw = w * (0.36 + i * 0.16)
        p += '<path d="M' + x + ' ' + ty.toFixed(1) + ' L' + (x + hw).toFixed(1) + ' ' + by.toFixed(1) + ' L' + (x - hw).toFixed(1) + ' ' + by.toFixed(1) + 'Z" fill="' + c + '"/>'
        p += '<path d="M' + x + ' ' + ty.toFixed(1) + ' L' + (x + hw * 0.45).toFixed(1) + ' ' + (ty + h * 0.2).toFixed(1) + ' Q' + x + ' ' + (ty + h * 0.14).toFixed(1) + ' ' + (x - hw * 0.45).toFixed(1) + ' ' + (ty + h * 0.2).toFixed(1) + 'Z" fill="' + C.snow + '"/>'
      }
      return '<rect x="' + (x - 2.5) + '" y="' + (y - 4) + '" width="5" height="8" fill="' + C.roof + '"/>' + p
    }
    function house(x, w, h, wall, d) {
      var y = 150 - 20 - h, roofH = h * 0.62
      var g = '<rect x="' + (x + w * 0.62) + '" y="' + (y - roofH * 0.7) + '" width="' + (w * 0.13) + '" height="' + (roofH * 0.6) + '" fill="' + C.roof + '"/>' +
        '<rect x="' + (x + w * 0.6) + '" y="' + (y - roofH * 0.78) + '" width="' + (w * 0.17) + '" height="5" rx="2.5" fill="' + C.snow + '"/>' +
        '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="' + wall + '"/>' +
        '<path d="M' + (x - 6) + ' ' + (y + 2) + ' L' + (x + w / 2) + ' ' + (y - roofH) + ' L' + (x + w + 6) + ' ' + (y + 2) + 'Z" fill="' + C.roof + '"/>' +
        '<path d="M' + (x - 8) + ' ' + (y + 3) + ' L' + (x + w / 2) + ' ' + (y - roofH - 3) + ' L' + (x + w + 8) + ' ' + (y + 3) + ' L' + (x + w + 2) + ' ' + (y + 6) + ' Q' + (x + w * 0.75) + ' ' + (y - roofH * 0.3) + ' ' + (x + w / 2) + ' ' + (y - roofH + 5) + ' Q' + (x + w * 0.25) + ' ' + (y - roofH * 0.3) + ' ' + (x - 2) + ' ' + (y + 6) + 'Z" fill="' + C.snow + '"/>'
      var ww = w * 0.2, wh = h * 0.3
      g += '<rect class="xm-win" style="animation-delay:' + d + 's" x="' + (x + w * 0.14) + '" y="' + (y + h * 0.22) + '" width="' + ww + '" height="' + wh + '" rx="2" fill="' + C.win + '"/>'
      g += '<rect class="xm-win" style="animation-delay:' + (d + 1.3) + 's" x="' + (x + w * 0.66) + '" y="' + (y + h * 0.22) + '" width="' + ww + '" height="' + wh + '" rx="2" fill="' + C.win + '"/>'
      g += '<rect x="' + (x + w * 0.42) + '" y="' + (y + h * 0.45) + '" width="' + (w * 0.17) + '" height="' + (h * 0.55) + '" rx="3" fill="' + C.door + '"/>'
      // A tiny wreath on the door
      g += '<circle cx="' + (x + w * 0.505) + '" cy="' + (y + h * 0.6) + '" r="3.2" fill="none" stroke="#2f7a50" stroke-width="2"/><circle cx="' + (x + w * 0.505) + '" cy="' + (y + h * 0.6 + 3) + '" r="1.2" fill="#d6453a"/>'
      return g
    }
    var g = '<svg viewBox="0 0 1200 150" preserveAspectRatio="xMidYMax slice" aria-hidden="true">'
    g += '<path d="M0 108 Q150 82 300 100 T600 96 T900 92 T1200 100 V150 H0Z" fill="' + C.far + '" opacity="' + (dark ? 0.9 : 0.55) + '"/>'
    var trees = [[40, 70, 1], [92, 96, 0], [150, 58, 1], [330, 84, 0], [372, 52, 1], [610, 66, 1], [668, 92, 0], [880, 60, 1], [1010, 100, 0], [1062, 64, 1], [1150, 80, 0]]
    trees.forEach(function (t) { g += pine(t[0], t[1], t[2] ? C.pine2 : C.pine) })
    // Night is a quiet snowy forest under the stars; the houses only come out by day
    if (dark) [[230, 78, 0], [262, 54, 1], [510, 88, 1], [560, 62, 0], [770, 74, 0], [810, 50, 1], [950, 70, 1]].forEach(function (t) { g += pine(t[0], t[1], t[2] ? C.pine2 : C.pine) })
    else g += house(196, 74, 46, C.wall, 0) + house(470, 92, 54, C.wall2, 0.8) + house(742, 70, 44, C.wall, 1.7) + house(920, 60, 38, C.wall2, 2.4)
    g += '<path d="M0 126 Q120 112 260 124 T540 122 T820 126 T1200 120 V150 H0Z" fill="' + C.snow2 + '"/>'
    g += '<path d="M0 134 Q160 124 330 134 T700 132 T1000 136 T1200 130 V150 H0Z" fill="' + C.snow + '"/>'
    return g + '</svg>'
  }
  function putVillage() {
    var v = document.querySelector(".xm-village")
    if (!v) {
      v = document.createElement("div")
      v.className = "xm-village"
      v.setAttribute("aria-hidden", "true")
      // Right after the background orbs, so it sits behind the page content
      var orbs = document.querySelector(".bg-orbs")
      if (orbs && orbs.parentNode) orbs.parentNode.insertBefore(v, orbs.nextSibling)
      else document.body.insertBefore(v, document.body.firstChild)
    }
    var key = root.dataset.theme
    if (v.dataset.k !== key) { v.innerHTML = villageSVG(); v.dataset.k = key }
  }

  // Warm house lights: mostly warm white and amber, the odd red and gold.
  var BULBS = ["var(--xm-bulb-warm)", "var(--xm-bulb-amber)", "var(--xm-bulb-warm)", "var(--xm-bulb-red)", "var(--xm-bulb-warm)", "var(--xm-bulb-gold)"]

  // One strand: the wire hangs in scallops between hooks, a bulb every
  // ~34px along it, each tilted to follow the wire's slope.
  function drawLights(host) {
    var w = host.clientWidth
    if (!w) return
    var sag = 11, top = 3
    var hooks = Math.max(2, Math.round(w / 150))
    var seg = w / hooks
    var d = "M0 " + top
    for (var i = 0; i < hooks; i++) {
      var x0 = i * seg, x1 = x0 + seg
      d += " Q" + (x0 + seg / 2).toFixed(1) + " " + (top + sag * 2) + " " + x1.toFixed(1) + " " + top
    }
    var bulbs = ""
    var per = Math.max(3, Math.round(seg / 34))
    var n = 0
    for (var h = 0; h < hooks; h++) {
      for (var k = 1; k < per; k++) {
        var t = k / per
        var x = h * seg + t * seg
        // Quadratic from (0,top) via (½,top+2·sag) to (1,top): y = top + 4·sag·t(1−t)
        var y = top + 4 * sag * t * (1 - t)
        var slope = 4 * sag * (1 - 2 * t) / seg
        var r = (Math.atan(slope) * 180 / Math.PI).toFixed(1)
        var c = BULBS[n++ % BULBS.length]
        var dur = (2.4 + ((n * 37) % 23) / 10).toFixed(2)
        var dl = (-((n * 53) % 31) / 10).toFixed(2)
        bulbs += '<span class="xm-bulb" style="left:' + x.toFixed(1) + 'px;top:' + y.toFixed(1) + 'px;--c:' + c + ';--r:' + r + 'deg;--d:' + dur + 's;--dl:' + dl + 's"></span>'
      }
    }
    host.innerHTML = '<svg viewBox="0 0 ' + w.toFixed(0) + ' 26" preserveAspectRatio="none"><path d="' + d + '"/></svg>' + bulbs
  }

  var strands = []
  // The decorations hang off their parent, so it has to be positioned. A
  // class rather than an inline style: the rule behind it has no weight
  // (tas-xmas.css), so a host that positions itself, like the fixed
  // detail pane, keeps its own. Reading getComputedStyle here and writing
  // position:relative inline went wrong on iPad, where Safari can run this
  // before the page's styles apply: the pane read as static, got pinned
  // relative, and opened below the page instead of on screen.
  function host(el) { el.classList.add("xm-host") }
  var ro = window.ResizeObserver ? new ResizeObserver(function (es) { es.forEach(function (e) { drawLights(e.target) }) }) : null
  function addStrand(parent, where) {
    if (!parent || parent.querySelector(":scope > .xm-lights")) return
    host(parent)
    var el = document.createElement("div")
    el.className = "xm-lights " + where
    el.setAttribute("aria-hidden", "true")
    parent.appendChild(el)
    strands.push(el)
    drawLights(el)
    if (ro) ro.observe(el)
  }
  function addOnce(parent, cls, html) {
    if (!parent || parent.querySelector(":scope > ." + cls)) return
    host(parent)
    var el = document.createElement("div")
    el.className = cls
    el.setAttribute("aria-hidden", "true")
    el.innerHTML = html
    parent.appendChild(el)
  }

  // ── Snow: one canvas, slow flakes, paused when nobody's looking ──
  var canvas = null, ctx = null, flakes = [], raf = 0, last = 0
  function startSnow() {
    if (canvas || reduce.matches || !snowOn()) return
    canvas = document.createElement("canvas")
    canvas.className = "xm-snow"
    canvas.setAttribute("aria-hidden", "true")
    document.body.appendChild(canvas)
    ctx = canvas.getContext("2d")
    size()
    var count = Math.round(Math.min(70, innerWidth / 18))
    flakes = []
    for (var i = 0; i < count; i++) flakes.push(flake(true))
    last = performance.now()
    raf = requestAnimationFrame(tick)
  }
  function flake(anywhere) {
    return {
      x: Math.random() * innerWidth,
      y: anywhere ? Math.random() * innerHeight : -8,
      r: 1 + Math.random() * 2.4,
      vy: 14 + Math.random() * 26,       // px per second: drifting, not falling
      sway: 8 + Math.random() * 18,
      ph: Math.random() * Math.PI * 2,
      a: 0.45 + Math.random() * 0.45
    }
  }
  function size() {
    if (!canvas) return
    var dpr = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = Math.round(innerWidth * dpr)
    canvas.height = Math.round(innerHeight * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  }
  function tick(now) {
    if (!canvas) return
    var dt = Math.min(0.05, (now - last) / 1000)
    last = now
    ctx.clearRect(0, 0, innerWidth, innerHeight)
    var dark = root.dataset.theme === "sky-dark"
    for (var i = 0; i < flakes.length; i++) {
      var f = flakes[i]
      f.y += f.vy * dt
      f.ph += dt * 0.8
      var x = f.x + Math.sin(f.ph) * f.sway
      if (f.y > innerHeight + 8) flakes[i] = flake(false)
      ctx.beginPath()
      ctx.arc(x, f.y, f.r, 0, Math.PI * 2)
      // On cream, pure white vanishes; a soft blue-grey edge keeps it visible
      ctx.fillStyle = dark ? "rgba(255,255,255," + f.a + ")" : "rgba(255,255,255," + f.a + ")"
      ctx.shadowColor = dark ? "rgba(255,255,255,0.6)" : "rgba(120,100,90,0.45)"
      ctx.shadowBlur = dark ? 4 : 2
      ctx.fill()
    }
    raf = requestAnimationFrame(tick)
  }
  function stopSnow() {
    cancelAnimationFrame(raf)
    if (canvas) canvas.remove()
    canvas = null; ctx = null; flakes = []
  }
  document.addEventListener("visibilitychange", function () {
    if (!canvas) return
    if (document.hidden) cancelAnimationFrame(raf)
    else { last = performance.now(); raf = requestAnimationFrame(tick) }
  })
  window.addEventListener("resize", size)

  // ── Put up / take down ──
  function decorate() {
    // The bar you can see: .topnav on the calendar, .topbar on Tools
    var bar = document.querySelector(".topnav") || document.querySelector(".topbar")
    if (bar) { addStrand(bar, "under"); addOnce(bar, "xm-cap", "") }
    document.querySelectorAll(".brand-chip").forEach(function (c) { addOnce(c, "xm-hat", HAT) })
    var pane = document.getElementById("detailPopup")
    if (pane) {
      addOnce(pane, "xm-cap", "")
      // A gold bow where the ribbon under the header begins
      var head = pane.querySelector(".detail-header")
      if (head) addOnce(head, "xm-bow", BOW)
    }
    putVillage()
    startSnow()
  }
  function undecorate() {
    document.querySelectorAll(".xm-lights,.xm-cap,.xm-hat,.xm-holly,.xm-bow,.xm-village").forEach(function (el) {
      if (ro && el.classList.contains("xm-lights")) ro.unobserve(el)
      el.remove()
    })
    document.querySelectorAll(".xm-host").forEach(function (el) { el.classList.remove("xm-host") })
    strands = []
    stopSnow()
  }
  function sync() { if (on()) decorate(); else undecorate() }

  // Snow's own switch, for the Settings row
  window.tasSnowOn = snowOn
  window.tasSetSnow = function (v) {
    try { localStorage.setItem(SNOW_KEY, v ? "1" : "0") } catch (e) {}
    if (v && on()) startSnow(); else stopSnow()
  }
  // Confetti and anything else festive can ask
  window.tasIsXmas = on

  document.addEventListener("tas-theme", sync)
  // The top bar and logo are drawn by script on some pages, so look again
  // once things have settled.
  function boot() {
    sync()
    setTimeout(sync, 600)
    setTimeout(sync, 2000)
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot)
  else boot()
})()
