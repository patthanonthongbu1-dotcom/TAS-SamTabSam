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
  var ro = window.ResizeObserver ? new ResizeObserver(function (es) { es.forEach(function (e) { drawLights(e.target) }) }) : null
  function addStrand(parent, where) {
    if (!parent || parent.querySelector(":scope > .xm-lights")) return
    if (getComputedStyle(parent).position === "static") parent.style.position = "relative"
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
    if (getComputedStyle(parent).position === "static") parent.style.position = "relative"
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
      addOnce(pane, "xm-holly", HOLLY)
      addOnce(pane, "xm-cap", "")
    }
    startSnow()
  }
  function undecorate() {
    document.querySelectorAll(".xm-lights,.xm-cap,.xm-hat,.xm-holly").forEach(function (el) {
      if (ro && el.classList.contains("xm-lights")) ro.unobserve(el)
      el.remove()
    })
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
