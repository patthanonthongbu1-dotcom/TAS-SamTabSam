/* ─────────────────────────────────────────────────────────────
   Your own avatar for the lounge: draw each part here, or save a sheet, draw
   on it in any app and upload it. Black and white only: every colour becomes
   one or the other. Loaded only when someone opens it.
   ───────────────────────────────────────────────────────────── */
import { say } from "./tas-road-toast.js"
import * as S from "./tas-class-store.js"
import { sheet, trying } from "./tas-class-ui.js"
import { PARTS, drawn, tables } from "./tas-lounge-move.js"

const N = 480, C = 500, KEYS = Object.keys(PARTS), FACES = ["awake", "shut", "talk", "happy"], MOOD = { shut: "sleep", talk: "talk", happy: "rest" }, BLUE = "#7fd6f5", MOST = 60000   // letters in one part; same limit as firestore.rules
const canvas = (w = N, h = w) => Object.assign(document.createElement("canvas"), { width: w, height: h })
const svg = (box, s) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-box / 2} ${-box / 2} ${box} ${box}">${s}</svg>`
const picture = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src })
const fromSVG = (box, s) => picture("data:image/svg+xml," + encodeURIComponent(svg(box, s).replace("<svg ", `<svg width="${N}" height="${N}" `)))

/* Dark becomes black. Whatever is left and can be reached from the edge is outside, so see-through; the
   rest is white, so things behind don't show. On a coarse grid, so a small gap in a line doesn't leak. */
function cutOut(src, inside) {
  const c = canvas(), x = c.getContext("2d"), G = 120, q = N / G
  x.drawImage(src, 0, 0)
  const im = x.getImageData(0, 0, N, N), d = im.data, ink = new Uint8Array(G * G), cell = n => (n / N / q | 0) * G + ((n % N) / q | 0)
  const dark = i => d[i + 3] > 100 && d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11 < 160
  let any = false
  for (let i = 0; i < d.length; i += 4) if (dark(i)) { any = true; ink[cell(i / 4)] = 1 }
  if (!any) return ""
  const out = new Uint8Array(G * G), todo = []
  for (let i = 0; i < G; i++) todo.push(i, G * (G - 1) + i, i * G, i * G + G - 1)
  while (todo.length) { const n = todo.pop(); if (out[n] || ink[n]) continue; out[n] = 1; const a = n % G; if (a) todo.push(n - 1); if (a < G - 1) todo.push(n + 1); if (n >= G) todo.push(n - G); if (n < G * G - G) todo.push(n + G) }
  for (let i = 0; i < d.length; i += 4) { const k = dark(i), show = k || (inside && !out[cell(i / 4)]); d[i] = d[i + 1] = d[i + 2] = k ? 17 : 255; d[i + 3] = show ? 255 : 0 }
  x.putImageData(im, 0, 0)
  return c.toDataURL("image/png")
}
/** me: how you look now, as in tas-lounge.js. done(skin or null) after a save. */
export function openSkin(me, from, done) {
  const art = {}, undo = {}, skin = { ...me.skin }, seg = (key, l) => l.map(([v, t]) => `<button type="button" data-${key}="${v}">${t}</button>`).join("")
  for (const k of KEYS) { art[k] = canvas(); undo[k] = [] }
  let part = "head", tool = "thick", at = null, stroke = null
  const s = sheet("Draw your avatar", `<div class="lg-try"></div>
    <div class="lg-opts words" role="group" aria-label="Part">${seg("part", KEYS.map(k => [k, PARTS[k][0]]))}</div>
    <div class="lg-pad"><div></div><canvas width="${N}" height="${N}" role="img" aria-label="Drawing pad"></canvas></div>
    <div class="lg-opts words" role="group" aria-label="Pen">${seg("tool", [["thin", "Thin"], ["thick", "Thick"], ["erase", "Eraser"]])}${seg("do", [["undo", "Undo"], ["clear", "Clear"]])}</div>
    <p class="cl-hint">A part you leave empty stays the usual one.</p>
    <span class="cl-lab">Start from</span><div class="lg-opts words">${seg("do", [["trace", "How I look now"], ["empty", "Empty"]])}</div>
    <span class="cl-lab">Or draw it in another app</span><p class="cl-hint">Save the sheet, draw in its boxes, then upload the whole picture. Colours turn black or white.</p>
    <div class="lg-opts words">${seg("do", [["sheet", "Save the sheet"]])}<label class="lg-up">Upload my sheet<input type="file" accept="image/*"></label></div><p class="cl-hint lg-msg" role="status"></p>
    <button type="button" class="rd-btn">Save</button>${me.skin ? `<button type="button" class="rd-text mid" data-do="remove">Go back to the usual look</button>` : ""}`, from)
  const $ = s.$, pad = $("canvas"), ctx = pad.getContext("2d"), table = tables($(".lg-try")), tell = t => { $(".lg-msg").textContent = t }
  const preview = () => table.set([{ ...me, skin: Object.keys(skin).length ? { ...skin } : null, id: "me", name: "", host: false, mood: MOOD[part] || "work" }], 260)
  const swap = (k, img) => { const x = art[k].getContext("2d"); x.clearRect(0, 0, N, N); if (img) x.drawImage(img, 0, 0, N, N) }
  const keep = k => { const c = canvas(); c.getContext("2d").drawImage(art[k], 0, 0); undo[k].push(c); if (undo[k].length > 30) undo[k].shift() }
  const wear = k => { const v = cutOut(art[k], !FACES.includes(k)); if (v) skin[k] = v; else delete skin[k] }
  const guide = (k, faces = true) => {
    const b = PARTS[k][1], dash = `fill="none" stroke="#111" stroke-width="${b / 160}" stroke-dasharray="${b / 32} ${b / 40}"`
    return k === "body" ? `<path d="M-20 -22H20M-30 40H30M-20 -22L-30 40M20 -22L30 40" ${dash}/>` : k === "hand" ? `<circle r="11" ${dash}/>` : k === "thing" ? `<path d="M-50 47H50" ${dash}/>`
      : faces && k !== "head" && skin.head ? `<image href="${skin.head}" x="-80" y="-80" width="160" height="160"/>` : `<circle r="42" ${dash}/>${k === "head" ? `<path d="M-20 41H20" ${dash}/>` : ""}`
  }
  function show(k = part) {
    part = k
    s.el.querySelectorAll("[data-part]").forEach(b => { b.setAttribute("aria-pressed", b.dataset.part === k); b.classList.toggle("has", b.dataset.part in skin) })
    s.el.querySelectorAll("[data-tool]").forEach(b => b.setAttribute("aria-pressed", b.dataset.tool === tool))
    $(".lg-pad div").innerHTML = svg(PARTS[k][1], guide(k)); ctx.clearRect(0, 0, N, N); ctx.drawImage(art[k], 0, 0); preview()
  }
  const point = e => { const r = pad.getBoundingClientRect(); return [(e.clientX - r.x) * N / r.width, (e.clientY - r.y) * N / r.height, e.pointerType === "pen" ? .45 + e.pressure * 1.1 : 1] }
  function draw(a, b) {
    for (const x of [art[part].getContext("2d"), ctx]) {
      x.globalCompositeOperation = tool === "erase" ? "destination-out" : "source-over"; x.lineCap = "round"; x.strokeStyle = "#111"
      x.lineWidth = tool === "erase" ? 42 : (tool === "thin" ? 8 : 15) * (a[2] + b[2]) / 2
      x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(b[0] + .01, b[1]); x.stroke(); x.globalCompositeOperation = "source-over"
    }
  }
  pad.onpointerdown = e => { if (stroke !== null || e.button > 0) return; e.preventDefault(); stroke = e.pointerId; pad.setPointerCapture(stroke); keep(part); at = point(e); draw(at, at) }
  pad.onpointermove = e => { if (e.pointerId === stroke) for (const m of e.getCoalescedEvents?.() || [e]) { const n = point(m); draw(at, n); at = n } }
  pad.onpointerup = pad.onpointercancel = e => { if (e.pointerId === stroke) { stroke = null; wear(part); show() } }

  /* The sheet: two rows of four boxes. Its guides are pale, so they vanish when it comes back. */
  async function save() {
    const c = canvas(C * 4, C * 2), x = c.getContext("2d")
    x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); await document.fonts.load("600 26px Mali").catch(() => {})
    for (const [i, k] of KEYS.entries()) {
      const ox = i % 4 * C, oy = (i / 4 | 0) * C
      x.strokeStyle = x.fillStyle = BLUE; x.lineWidth = 4; x.strokeRect(ox + 4, oy + 4, C - 8, C - 8); x.font = "600 26px Mali, sans-serif"; x.fillText(PARTS[k][0], ox + 24, oy + 42)
      x.drawImage(await fromSVG(PARTS[k][1], guide(k, false).replaceAll("#111", BLUE)), ox + 10, oy + 10); x.drawImage(art[k], ox + 10, oy + 10)
    }
    Object.assign(document.createElement("a"), { href: c.toDataURL("image/png"), download: "tas-avatar-sheet.png" }).click()
    tell("Saved to your downloads.")
  }
  async function upload(file) {
    const url = URL.createObjectURL(file), b = await picture(url).catch(() => null)
    URL.revokeObjectURL(url)
    if (!b) return tell("Couldn't open that picture. Try a PNG.")
    if (Math.abs(b.naturalWidth / b.naturalHeight - 2) > .06) return tell("That isn't the sheet's shape. Upload the whole sheet, not a part of it.")
    const c = canvas(C * 4, C * 2); c.getContext("2d").drawImage(b, 0, 0, c.width, c.height)
    let n = 0
    KEYS.forEach((k, i) => {
      const one = canvas(); one.getContext("2d").drawImage(c, i % 4 * C + 10, (i / 4 | 0) * C + 10, N, N, 0, 0, N, N)
      const lines = cutOut(one, false)
      if (!lines) return        // an empty box leaves what is there
      n++; keep(k); todo.push(picture(lines).then(img => { swap(k, img); wear(k) }))
    })
    await Promise.all(todo.splice(0)); show()
    tell(n ? `Found ${n} of 8 parts.` : "Couldn't find a drawing on that sheet.")
  }
  const todo = []
  const DO = {
    undo() { const c = undo[part].pop(); if (c) { swap(part, c); wear(part) } },
    clear() { keep(part); swap(part); wear(part) },
    empty() { for (const k of KEYS) { keep(k); swap(k); wear(k) } },
    async trace() { const now = drawn({ ...me, host: false })[0]; for (const k of KEYS) { keep(k); swap(k, now[k] ? await fromSVG(PARTS[k][1], now[k]) : null); wear(k) } },
    sheet: save,
  }
  const finish = (b, v) => trying(b, () => v ? S.saveSkin(v) : S.dropSkin(S.myUid())).then(ok => { if (ok) { done(v); s.shut(); say(v ? "Avatar saved" : "Back to the usual look", { icon: "me" }) } })
  s.el.addEventListener("click", async e => {
    const b = e.target.closest("[data-part],[data-tool],[data-do]")
    if (!b) return
    if (b.dataset.do === "remove") return finish(b, null)
    if (b.dataset.part) return show(b.dataset.part)
    if (b.dataset.tool) { tool = b.dataset.tool; return show() }
    await DO[b.dataset.do](); show()
  })
  $("input[type=file]").onchange = e => { const f = e.target.files[0]; e.target.value = ""; if (f) upload(f) }
  $(".rd-btn").onclick = e => {
    const big = KEYS.find(k => skin[k]?.length > MOST)
    if (big) { show(big); return tell(`${PARTS[big][0]} has too much detail. Use fewer, thicker lines.`) }
    finish(e.target, Object.keys(skin).length ? { ...skin } : null)
  }
  show()
  Promise.all(Object.keys(skin).map(async k => swap(k, await picture(skin[k])))).then(() => { if (stroke === null) show() }).catch(() => {})
}
