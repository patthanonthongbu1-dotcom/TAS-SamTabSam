/* ─────────────────────────────────────────────────────────────
   The lounge, moving. Springs pull each part of a person to where their mood
   wants it. It is drawn 12 times a second, with three slightly different
   hands, so it looks like a flip book. Reduced motion: one still picture.

   A person's own avatar (skin) is up to eight black and white pictures, one
   for each part. A part they didn't draw stays the usual one.
   ───────────────────────────────────────────────────────────── */
import * as A from "./tas-lounge-art.js"
import { calm } from "./tas-road-motion.js"

const NS = "http://www.w3.org/2000/svg", HY = 41, T = 274, GAP = 190, H = 366   // HY: neck to the middle of the head; T: the table
/** name: [label, size]. Each is a square around the part's own middle; faces share the head's. */
export const PARTS = { head: ["Head and hair", 160], body: ["Body", 120], hand: ["Hand", 44], thing: ["Table thing", 110], awake: ["Face", 160], shut: ["Eyes shut", 160], talk: ["Talking", 160], happy: ["Happy", 160] }

/** The usual parts, three times over with a slightly different hand */
export function drawn({ look, shape, seed, host, pic }) {
  const [rx, ry] = A.SHAPES[shape], [hair, eyes, thing] = look, back = A.BEHIND.includes(hair), own = eyes === 4 && pic, top = host && !back ? 0 : hair   // a crown takes the place of a bow
  return [0, 1, 2].map(k => {
    const s = f => { A.reseed(seed + k * 97); return f() }, face = m => own ? "" : s(() => A.face(eyes, 0, m))
    return {
      head: s(() => { const h = A.TOPS[top](-ry, rx), p = A.ring(0, 0, rx, ry); return (back ? h : "") + A.fill([...p.slice(0, 16), p[0]]) + (own ? A.photo(pic, 0, rx, ry) : "") + A.pen(p) + (back ? "" : h) }),
      body: "", hand: s(() => A.blob(0, 0, 11, 10, 4)), thing: `<g transform="translate(0 45)">${s(() => A.THINGS[thing]())}</g>`,
      awake: face(""), talk: face("talk"), happy: face("happy"),
      shut: own ? "" : s(() => A.pen([[-20, 2], [-14, 5], [-8, 2]], 3.8) + A.pen([[8, 2], [14, 5], [20, 2]], 3.8) + A.pen([[-7, 17], [0, 21], [8, 16]], 3.8)),
    }
  })
}

const spring = (x, k = 120, c = 15) => ({ x, s: 0, k, c })
const step = (p, to, dt) => { p.s += ((to - p.x) * p.k - p.s * p.c) * dt; p.x += p.s * dt }
const S = Math.sin, f = n => n.toFixed(1), line = `fill="none" stroke="#111" stroke-width="4.6" stroke-linecap="round"`

class Guy {
  constructor(i, clip) {
    this.t = i * 1.7; this.mood = ""; this.since = -i * .2; this.act = null; this.nextAct = 3 + i * 1.6; this.blink = 1 + i; this.hello = true; this.ver = 0
    this.p = { hx: spring(0), hy: spring(0, 150, 14), tilt: spring(0, 90, 11), sq: spring(1, 260, 13), lx: spring(-31), ly: spring(-4), rx: spring(32), ry: spring(-4), y: spring(230, 130, 14), tx: spring(78, 110, 14), ty: spring(0, 110, 14), tr: spring(0, 110, 13) }
    // Two layers: the person behind the table, then hands and things on it
    this.g = document.createElementNS(NS, "g"); this.top = document.createElementNS(NS, "g")
    this.g.innerHTML = `<g clip-path="url(#${clip}a)"><path class="la" ${line}/><path class="ra" ${line}/><g class="torso"></g><g class="b"></g><g class="hd"><g class="h"></g><g class="f"></g><g class="cr"></g></g></g><g class="z"></g>`
    this.top.innerHTML = `<g clip-path="url(#${clip}b)"><g class="th"></g><g class="hl"></g><g class="hr"></g></g><g class="nm"></g>`
    this.el = Object.fromEntries([...this.g.querySelectorAll("[class]"), ...this.top.querySelectorAll("[class]")].map(e => [e.getAttribute("class"), e]))
  }
  at(x) { for (const g of [this.g, this.top]) g.setAttribute("transform", `translate(${x} ${T})`) }
  is(o) {
    const key = JSON.stringify([o.look, o.shape, o.host, o.name, o.me, o.pic?.length])
    if (key !== this.key || o.skin !== this.skin) {
      this.key = key; this.skin = o.skin; this.ver++; this.sets = drawn(o); this.look = o.look
      this.el.nm.innerHTML = o.name ? (A.reseed(o.seed), A.tag(0, 36, o)) : ""
      this.el.cr.innerHTML = o.host ? A.crown(-A.SHAPES[o.shape][1] + 5) : ""
    }
    this.feel(o.mood)
  }
  feel(m) {
    if (m === this.mood) return
    if (this.mood) { this.since = 0; this.hello = false; if (m !== "away") this.p.sq.s += 1.6 }
    this.mood = m; this.act = null; this.nextAct = this.since + (m === "rest" ? 1 + Math.random() * 3 : 4 + Math.random() * 5)
  }
  put(c, name, k) {
    const e = this.el[c], key = name + k + "." + this.ver
    if (e.dataset.k === key) return
    e.dataset.k = key; e.innerHTML = this.skin?.[name] ? A.own(this.skin[name], PARTS[name][1]) : this.sets[k][name]
  }
  tick(dt) {
    this.t += dt; this.since += dt
    const t = this.t, m = this.mood, p = this.p
    let to = { hx: 0, hy: S(t * 1.7) * 1.4, tilt: S(t * .8) * 1.5, sq: 1 + S(t * 1.7) * .008, lx: -31, ly: -4, rx: 32, ry: -4, y: 0, tx: 78, ty: 0, tr: 0 }, face = "awake"
    if (m === "work") {
      // Writing: the hand runs along a line, hops back, and the head follows it
      const w = (t * .55) % 1, row = w < .82 ? w / .82 : 1 - (w - .82) / .18
      to = { ...to, rx: 26 + row * 24, ry: -5 + S(t * 19) * 2.6 * (w < .82), tilt: 3 + row * 4, hx: 2 + row * 3, hy: 6 + S(t * 1.7) }
    } else if (m === "talk") {
      face = S(t * 7) + S(t * 11.3) > -.3 ? "talk" : "awake"
      to = { ...to, hy: -4 + S(t * 7) * 3, tilt: S(t * 3.1) * 7, rx: 50 + S(t * 4) * 9, ry: -62 + S(t * 5.7) * 10, lx: -31 + S(t * 2) * 2 }
    } else if (m === "rest") {
      face = "happy"; to = { ...to, hx: S(t * 1.9) * 5, tilt: S(t * 1.9) * 6, hy: Math.abs(S(t * 1.9)) * -4 }
    } else if (m === "sleep") {
      face = "shut"; const b = S(t * 1.5)
      to = { ...to, hx: 2, hy: 62 - b * 1.6, tilt: -9, sq: 1 + b * .025, lx: -58, ly: -5, rx: 56, ry: -5, tx: 92 }
    } else to.y = this.since < .9 ? -6 : 240
    // Arriving or leaving: a wave
    if ((this.hello && this.since > .35 && this.since < 2) || (m === "away" && this.since < .9)) { to.lx = -56 + S(t * 15) * 11; to.ly = -92; face = "happy"; to.tilt = -6 }
    // Now and then: a sip, a look around, a stretch, a scratch of the head
    if (!this.act && this.since > this.nextAct && ["work", "rest"].includes(m)) this.act = { k: [[0, 3].includes(this.look[2]) && !this.skin?.thing ? "sip" : "look", "look", "stretch", "scratch"][Math.random() * 4 | 0], at: 0 }
    if (this.act) {
      const a = this.act; a.at += dt
      if (a.k === "sip") { const u = a.at > .45 && a.at < 1.6; to.rx = u ? 25 : 66; to.ry = u ? -64 : -16; if (a.at > .4 && a.at < 1.7) { to.tx = 27; to.ty = u ? -48 : -10; to.tr = u ? -22 : 0 } to.tilt = u ? -7 : 2; face = u ? "shut" : face }
      if (a.k === "look") { const l = a.at < 1.2; to.hx = l ? -9 : 10; to.tilt = l ? -8 : 8; to.hy = -3; to.rx = 34; to.ry = -4 }
      if (a.k === "stretch") { to.lx = -52; to.rx = 53; to.ly = to.ry = -150; to.hy = -9; to.sq = 1.05; face = "shut" }
      if (a.k === "scratch") { to.lx = -46 + S(t * 24) * 4; to.ly = -118; to.tilt = 7 }
      if (a.at > { sip: 2.1, look: 2.4, stretch: 2, scratch: 1.6 }[a.k]) { this.act = null; this.nextAct = this.since + 4 + Math.random() * 6 }
    }
    if ((this.blink -= dt) < .13) { if (face === "awake") face = "shut"; if (this.blink < 0) this.blink = 1.8 + Math.random() * 3.5 }
    for (const k in to) step(p[k], to[k], dt)
    this.face = face
  }
  draw(k) {
    const v = Object.fromEntries(Object.entries(this.p).map(([a, s]) => [a, s.x])), y = v.y, nx = v.hx * .6, ny = -62 + v.hy + y, e = this.el, sk = this.skin, move = (c, s) => e[c].setAttribute("transform", s)
    const drew = sk && ["awake", "shut", "talk", "happy"].some(n => sk[n])
    this.put("h", "head", k); this.put("f", drew && !sk[this.face] ? "awake" : this.face, k); this.put("b", "body", k); this.put("hl", "hand", k); this.put("hr", "hand", (k + 1) % 3); this.put("th", "thing", k)
    move("hd", `translate(${f(v.hx)} ${f(ny)}) rotate(${f(v.tilt)}) scale(${(2 - v.sq).toFixed(3)} ${v.sq.toFixed(3)}) translate(0 ${-HY})`)
    const arm = (sx, hx, hy) => { const ax = sx + nx, ay = ny + 2, by = hy + y, out = Math.sign(sx) * Math.min(26, 5 + Math.max(0, 62 - Math.hypot(hx - ax, by - ay)) * .5); return `M${f(ax)} ${f(ay)}Q${f((ax + hx) / 2 + out)} ${f((ay + by) / 2 + 3)} ${f(hx)} ${f(by)}` }
    e.la.setAttribute("d", arm(-19, v.lx, v.ly)); e.ra.setAttribute("d", arm(19, v.rx, v.ry))
    // Hands on the table: the arms are the body's sides. A raised hand leaves a side to draw.
    const side = (d, hy) => hy < -14 ? `<path d="M${f(nx + d * 17)} ${f(ny)}Q${f(d * 24)} ${f(ny / 2)} ${d * 25} ${f(y + 2)}" ${line}/>` : ""
    e.torso.innerHTML = sk?.body ? "" : `<path fill="#fff" d="M${f(nx - 17)} ${f(ny)}L-25 ${f(y + 4)}L25 ${f(y + 4)}L${f(nx + 17)} ${f(ny)}z"/>` + side(-1, v.ly) + side(1, v.ry)
    move("b", `translate(${f(nx * .5)} ${f(y + Math.max(0, v.hy) - 40)}) rotate(${f(v.tilt * .25)})`)
    move("hl", `translate(${f(v.lx)} ${f(v.ly + y)})`); move("hr", `translate(${f(v.rx)} ${f(v.ry + y)}) scale(-1 1)`)
    move("th", `translate(${f(v.tx)} ${f(v.ty + y - 47)}) rotate(${f(v.tr)})`)
    e.z.innerHTML = this.mood === "sleep" && this.since > 1 ? [0, 1, 2].map(i => { const u = (this.t * .35 + i / 3) % 1; return `<text x="${f(38 + u * 26 + S(u * 9) * 5)}" y="${f(-70 - u * 70)}" font-size="${f(15 + u * 17)}" opacity="${f(Math.min(1, u * 5, (1 - u) * 3))}">z</text>` }).join("") : ""
  }
}

let made = 0
/** Tables that keep moving until host leaves the page. set(people, width, how many at one table): each { ...as in tas-lounge.js, id, mood, say, me, host } */
export function tables(host) {
  const guys = new Map(), clip = "lgm" + ++made, still = calm()
  let list = [], w = 0, per = 5, laid = "", said = "", on = false, last = 0, shown = 0, turned = 0, hand = 0
  function lay() {
    const all = [...list.map(p => p.id), ...[...guys].filter(([, g]) => g.gone).map(([id]) => id)], key = w + "/" + per + all.join()
    if (key === laid) return
    laid = key; said = ""; host.innerHTML = ""
    for (let i = 0; i < Math.max(1, all.length); i += per) {
      const row = all.slice(i, i + per), svg = document.createElementNS(NS, "svg"), x0 = (w - GAP * (row.length - 1)) / 2 - 24
      svg.setAttribute("viewBox", `0 0 ${w} ${H}`); svg.setAttribute("class", "lg-table"); svg.setAttribute("aria-hidden", "true")
      A.reseed(11 + i / per)
      svg.innerHTML = `${i ? "" : `<defs><clipPath id="${clip}a"><rect x="-140" y="-330" width="300" height="331"/></clipPath><clipPath id="${clip}b"><rect x="-140" y="-330" width="300" height="342"/></clipPath></defs>`}<g></g>${A.pen(Array.from({ length: 9 }, (_, n) => [8 + (w - 16) * n / 8, T + S(n * 1.4 + i) * 2]), 5.5)}<g></g><g class="says"></g>`
      const [back, front] = svg.querySelectorAll(":scope>g")
      row.forEach((id, n) => { const g = guys.get(id); g.x = x0 + n * GAP; g.svg = svg; g.at(g.x); back.append(g.g); front.append(g.top) })
      host.append(svg)
    }
  }
  function loop(now) {
    if (!host.isConnected) { on = false; return }
    const dt = Math.min(.05, (now - last) / 1000); last = now
    let left = false
    for (const [id, g] of guys) { g.tick(dt / 2); g.tick(dt / 2); if (g.gone && g.since > 1.7) { guys.delete(id); left = true } }
    if (left) lay()
    if (now - shown >= 81) { shown = now; if (now - turned > 190) { turned = now; hand = (hand + 1) % 3 } guys.forEach(g => g.draw(hand)) }
    requestAnimationFrame(loop)
  }
  return {
    set(people, width, each = 5) {
      list = people; w = width; per = each
      const ids = new Set(people.map(p => p.id))
      for (const [id, g] of guys) if (!ids.has(id)) { if (still) guys.delete(id); else if (!g.gone) { g.gone = true; g.feel("away") } }
      people.forEach((p, i) => {
        let g = guys.get(p.id)
        if (!g || g.gone) { guys.set(p.id, g = new Guy(i, clip)); laid = "" }
        const was = g.ver + g.mood; g.is(p)
        if (still && was !== g.ver + g.mood) { g.hello = false; g.since = 0; g.nextAct = 1e9; g.blink = 1e9; for (let n = 0; n < 250; n++) g.tick(.02); g.draw(0) }
      })
      lay()
      const s = people.map(p => p.id + (p.say || "")).join("\n")
      if (s !== said) { said = s; host.querySelectorAll(".says").forEach(e => { e.innerHTML = "" }); people.forEach(p => { const g = guys.get(p.id); if (p.say) g.svg.querySelector(".says").innerHTML += A.bubble(g.x, 32, p.say, w) }) }
      if (!on && !still) { on = true; last = performance.now(); requestAnimationFrame(loop) }
    },
  }
}
