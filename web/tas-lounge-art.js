/* ─────────────────────────────────────────────────────────────
   The lounge, drawn: little people, doors, the table and the clock.
   Strings of SVG only. Every line is one pen stroke with its own
   thickness. Each thing sets its own seed first, so it comes out the same
   every time it is drawn again.
   ───────────────────────────────────────────────────────────── */
import { esc } from "./tas-road-parts.js"

const INK = "#111", W = 5
let seed = 7
const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647, J = a => (R() - .5) * 2 * a, f = n => Math.round(n * 10) / 10
/** Points along a smooth curve through p */
function curve(p) {
  if (p.length === 2) return Array.from({ length: 13 }, (_, i) => [0, 1].map(m => p[0][m] + (p[1][m] - p[0][m]) * i / 12))
  const out = []
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[i - 1] || p[i], b = p[i], c = p[i + 1], d = p[i + 2] || c, n = Math.max(2, Math.hypot(c[0] - b[0], c[1] - b[1]) / 2.5 | 0)
    for (let j = 0; j < n; j++) { const t = j / n; out.push([0, 1].map(m => .5 * (2 * b[m] + (c[m] - a[m]) * t + (2 * a[m] - 5 * b[m] + 4 * c[m] - d[m]) * t * t + (3 * b[m] - a[m] - 3 * c[m] + d[m]) * t * t * t))) }
  }
  return [...out, p.at(-1)]
}
const path = (p, c) => `<path fill="${c}" d="M${p.map(e => f(e[0]) + " " + f(e[1])).join("L")}z"/>`
/** One stroke: it swells, thins out at the ends and drifts a little. Short ones stay steady. */
function pen(p, w = W, c = INK, off = .5) {
  const q = curve(p), n = q.length, a1 = R() * 6, a2 = R() * 6, up = [], down = []
  const k = Math.min(1, q.reduce((s, e, i) => i ? s + Math.hypot(e[0] - q[i - 1][0], e[1] - q[i - 1][1]) : 0, 0) / 90)
  q.forEach(([x, y], i) => {
    const a = q[Math.max(0, i - 1)], b = q[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (a[1] - b[1]) / l, ny = (b[0] - a[0]) / l, t = i / (n - 1)
    const d = (Math.sin(t * 5 + a1) + Math.sin(t * 11 + a2) * .4) * off * k
    const h = w / 2 * (.86 - .2 * k + (.08 + .22 * k) * Math.sin(t * 6 + a2)) * Math.min(1, .55 + 5 * t, .5 + 5 * (1 - t)) + .18
    up.push([x + nx * (d + h), y + ny * (d + h)]); down.unshift([x + nx * (d - h), y + ny * (d - h)])
  })
  return path([...up, ...down], c)
}
const fill = (p, c = "#fff") => path(curve(p), c), poly = (p, c = "#fff") => path(p, c)
/** Straight sides, one stroke each, running a little past the corners */
const sides = (p, w, shut = true) => p.map((a, i) => {
  if (!shut && i === p.length - 1) return ""
  const b = p[(i + 1) % p.length], d = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(...d), s = R() * 3.5 / l, e = R() * 4 / l
  return pen([[a[0] - d[0] * s, a[1] - d[1] * s + J(.6)], [b[0] + d[0] * e, b[1] + d[1] * e + J(.6)]], w)
}).join("")
const box = (p, w) => poly(p) + sides(p, w)
const dot = (x, y, r = 4.5, h = 1) => `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${f(r * h)}" fill="${INK}"/>`
function ring(x, y, rx, ry) { const n = 16, a0 = -2.2; return Array.from({ length: n + 2 }, (_, i) => { const a = a0 + i / n * 6.283, k = 1 + (i > n - 1 ? .05 : 0) + J(.018); return [x + rx * k * Math.cos(a), y + ry * k * Math.sin(a)] }) }
const blob = (x, y, rx, ry, w = W) => { const p = ring(x, y, rx, ry); return fill([...p.slice(0, 16), p[0]]) + pen(p, w) }
const hand = x => blob(x, -4, 11, 10, 4)

const THINGS = [
  () => fill([[-13, -26], [-12, 0], [12, 0], [13, -26], [-13, -26]]) + pen([[-13, -26], [-12, -2], [-8, 1], [8, 1], [12, -2], [13, -26]], 4) + pen([[-14, -26], [14, -27]], 3.5) + pen([[13, -21], [23, -19], [21, -8], [12, -7]], 3.5) + `<g class="lg-steam">${pen([[-4, -34], [-7, -40], [-2, -46]], 2.6)}${pen([[5, -34], [2, -40], [7, -47]], 2.6)}</g>`,
  () => poly([[-34, -8], [0, -3], [34, -8], [34, -22], [0, -16], [-34, -22]]) + pen([[-34, -22], [-16, -23], [0, -16]], 3.6) + pen([[0, -16], [16, -23], [34, -22]], 3.6) + pen([[-34, -22], [-35, -7]], 3.6) + pen([[34, -22], [35, -7]], 3.6) + pen([[-35, -7], [-16, -9], [0, -2], [16, -9], [35, -7]], 4) + pen([[0, -16], [0, -3]], 2.6) + pen([[-27, -16], [-9, -13]], 2) + pen([[9, -13], [27, -16]], 2),
  () => sides([[-24, -14], [18, -14], [26, 0], [-20, 0]], 3) + pen([[-15, -9], [6, -9]], 2) + pen([[-12, -5], [2, -5]], 2) + box([[13, -14], [18, -10], [35, -38], [30, -42]], 3) + pen([[13, -14], [11, -7], [18, -10]], 3),
  () => box([[-12, -36], [12, -36], [9, 0], [-9, 0]], 4) + pen([[-15, -36], [15, -37]], 4) + pen([[2, -36], [8, -58]], 4) + [[-4, -6], [3, -5], [0, -12], [-5, -14], [6, -13]].map(d => dot(d[0], d[1], 2.6)).join(""),
  () => box([[-10, -34], [11, -35], [12, 0], [-9, 1]], 4) + pen([[-3, -29], [4, -29]], 2.4),
]
/* On the head. y: its top. Some go behind the head, so the outline covers where they meet. */
const TOPS = [
  () => "",
  y => pen([[0, y + 3], [-1, y - 13]], 4) + fill([[-1, y - 12], [-13, y - 23], [-19, y - 15], [-1, y - 12]], INK) + fill([[-1, y - 12], [8, y - 25], [17, y - 18], [-1, y - 12]], INK),
  y => pen([[-15, y + 6], [-19, y - 9]], 4.4) + pen([[-3, y + 2], [-3, y - 15]], 4.4) + pen([[10, y + 3], [15, y - 11]], 4.4),
  (y, rx) => blob(-rx * .68, y + 7, 14, 13) + blob(rx * .68, y + 7, 14, 13),
  y => fill([[14, y + 6], [0, y - 9], [-1, y + 13], [14, y + 6]], INK) + fill([[14, y + 6], [30, y - 7], [30, y + 17], [14, y + 6]], INK) + `<circle cx="14" cy="${y + 6}" r="5" fill="#fff" stroke="${INK}" stroke-width="3"/>`,
  (y, rx) => [-1, 1].map(s => box([[s * rx * .88, y + 24], [s * rx * .74, y - 15], [s * rx * .2, y + 6]], W)).join(""),
]
const BEHIND = [3, 5], SHAPES = [[45, 41], [53, 39], [47, 46], [42, 40]]
const crown = y => { const p = [[-23, 0], [-27, -27], [-12, -13], [0, -33], [12, -13], [27, -27], [23, 0]]; return `<g transform="translate(2 ${y}) rotate(7)">${box(p, 4.6)}${dot(-27, -30, 3.6)}${dot(0, -36, 3.6)}${dot(27, -30, 3.6)}</g>` }

function face(eyes, y, mood) {
  const e = 14, ey = y + 2, both = d => d(-e) + d(e)
  if (mood === "sleep") return both(x => pen([[x - 6, ey + 5], [x, ey + 9], [x + 6, ey + 5]], 3.8)) + blob(0, ey + 20, 4, 3.6, 3)
  const d = mood === "work" ? 5 : 0
  let s = mood === "happy" ? both(x => pen([[x - 7, ey + 4], [x, ey - 5], [x + 7, ey + 4]], 4.2))
    : eyes === 1 ? both(x => dot(x, ey + d, 4.4, 1.9))
    : eyes === 3 ? both(x => dot(x, ey + d, 6, 1.1) + `<circle cx="${x + 2}" cy="${ey + d - 2}" r="2" fill="#fff"/>`)
    : both(x => dot(x, ey + d, 4.2, 1.2))
  s = `<g class="lg-eyes">${s}</g>`
  if (eyes === 2) s = blob(-e - 1, ey + 2, 12, 12, 3.4) + blob(e + 1, ey + 2, 12, 12, 3.4) + pen([[-3, ey + 1], [3, ey + 1]], 3) + s
  return s + (mood === "talk" ? fill([[-7, ey + 14], [7, ey + 14], [5, ey + 24], [-4, ey + 25], [-7, ey + 14]], INK) : pen([[-7, ey + 15], [0, ey + (mood === "work" ? 18 : 21)], [8, ey + 14]], 3.8))
}
let ids = 0
/** The head alone, its middle at 0,y. p: { look: [top, eyes, thing], shape, pic, seed } */
function head(p, y, mood, host) {
  const [rx, ry] = SHAPES[p.shape], [top, eyes] = p.look, t = y - ry
  const hat = TOPS[top](t, rx), pts = ring(0, y, rx, ry), own = eyes === 4 && p.pic, id = "lgp" + ++ids
  return (BEHIND.includes(top) ? hat : "") + fill([...pts.slice(0, 16), pts[0]])
    + (own ? `<clipPath id="${id}"><ellipse cx="0" cy="${y}" rx="${rx}" ry="${ry}"/></clipPath><image href="${esc(p.pic)}" x="${-rx}" y="${y - rx}" width="${rx * 2}" height="${rx * 2}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${id})"/>` : "")
    + pen(pts, W) + (BEHIND.includes(top) ? "" : host ? "" : hat) + (host ? crown(t + 5) : "") + (own ? "" : face(eyes, y, mood))
}
/** Just the head, as a picture of its own */
export function headSVG(p, { size = 46, host = false, mood = "" } = {}) { seed = p.seed; return `<svg class="lg-head" viewBox="-66 -92 132 146" height="${size}" width="${Math.round(size * .904)}" aria-hidden="true">${head(p, 0, mood, host)}</svg>` }
/** Someone at the table; the table is at y = 0 */
function person(p, mood, host) {
  seed = p.seed
  const [rx, ry] = SHAPES[p.shape], nap = mood === "sleep", y = nap ? 5 - ry : -62 - ry
  return (nap ? pen([[-rx - 13, -5], [-rx - 4, -13], [-rx + 8, -12]]) : fill([[-20, -72], [-31, 0], [31, 0], [20, -72]]) + pen([[-19, -66], [-26, -36], [-31, -2]]) + pen([[19, -66], [26, -36], [31, -4]]))
    + `<g class="lg-bob">${head(p, y, mood, host)}</g>` + (nap ? hand(-rx - 14) + `<g class="lg-zz"><text x="${rx - 4}" y="${y - ry - 4}" font-size="24">z</text><text x="${rx + 12}" y="${y - ry - 22}" font-size="32">z</text></g>` : hand(-31) + hand(32))
}
/** On their own, for picking a look */
export const wholeSVG = p => { const b = person(p, "", false); return `<svg viewBox="-80 -190 220 202" aria-hidden="true">${pen([[-76, 0], [136, 1]])}${b}<g transform="translate(74 -2)">${THINGS[p.look[2]]()}</g></svg>` }

// Thai vowels and tones sit on another letter, so they take no room
const cut = (s, n) => { const l = s.match(/\P{M}\p{M}*/gu) || []; return l.length > n ? l.slice(0, n - 1).join("") + "…" : s }, wide = s => (s.match(/\P{M}/gu) || []).length
function tag(x, y, p) {
  const t = cut(p.name, 11), w = 23 + wide(t) * 5.8, h = 15
  return pen([[x - w + 5, y - h], [x, y - h - 2], [x + w - 5, y - h], [x + w, y], [x + w - 6, y + h], [x, y + h + 1], [x - w + 5, y + h], [x - w, y], [x - w + 7, y - h - 1]], 4) + `<text x="${x}" y="${y + 7}" text-anchor="middle" font-size="20">${esc(t)}</text>` + (p.me ? `<text x="${x}" y="${y + 38}" text-anchor="middle" font-size="18">you</text>` : "")
}
function bubble(at, y, text, max) {
  const t = cut(text.replace(/\s+/g, " "), 24), w = 28 + wide(t) * 5.4, x = Math.max(w + 6, Math.min(max - w - 6, at - 30)), k = Math.max(x - w + 34, Math.min(x + w - 40, at - 14))
  return `<g class="lg-say">${fill([[x - w, y], [x - w * .7, y - 22], [x, y - 28], [x + w * .7, y - 23], [x + w, y], [x + w * .7, y + 22], [x, y + 25], [x - w * .7, y + 22], [x - w, y]])}${pen([[x - w * .55, y + 23], [x - w, y + 1], [x - w * .7, y - 22], [x, y - 28], [x + w * .7, y - 23], [x + w, y], [x + w * .72, y + 21], [x, y + 25], [x - w * .55, y + 23]], 4.4)}${poly([[k, y + 21], [k + 22, y + 21], [k + 12, y + 40]])}${pen([[k, y + 24], [k + 12, y + 41]], 4)}${pen([[k + 12, y + 41], [k + 21, y + 24]], 4)}<text x="${x}" y="${y + 7}" text-anchor="middle" font-size="20">${esc(t)}</text></g>`
}
/** One stretch of table. people: [{ ...p, name, me, mood, host, fresh, say }] · w: how wide the drawing is */
export function tableSVG(people, w, no = 0) {
  const gap = 190, h = 366, T = 274, x0 = (w - gap * (people.length - 1)) / 2 - 24, X = i => x0 + i * gap
  const who = people.map((p, i) => `<g transform="translate(${X(i)} ${T})"><g class="${p.fresh ? "lg-new" : ""}" style="--d:${(p.seed % 40) / 10}s">${person(p, p.mood, p.host)}</g></g>`).join("")
  seed = 11 + no
  const line = pen(Array.from({ length: 9 }, (_, i) => [8 + (w - 16) * i / 8, T + Math.sin(i * 1.4 + no) * 4]), W + .5)
  const top = people.map((p, i) => { seed = p.seed; const nap = p.mood === "sleep"; return `<g transform="translate(${X(i)} ${T})">${nap ? "" : hand(-31) + hand(32)}<g transform="translate(${nap ? 84 : 74} -2) scale(.95)">${THINGS[p.look[2]]()}</g></g>` + tag(X(i), T + 36, p) }).join("")
  return `<svg class="lg-table" viewBox="0 0 ${w} ${h}" aria-hidden="true">${who}${line}${top}${people.map((p, i) => p.say ? bubble(X(i), 32, p.say, w) : "").join("")}</svg>`
}

const DIGIT = [[[[22, 2], [6, 14], [3, 40], [12, 64], [26, 66], [38, 48], [38, 20], [28, 4], [18, 3]]], [[[12, 14], [23, 3]], [[23, 3], [22, 34], [24, 67]]], [[[5, 17], [14, 4], [30, 5], [35, 20], [24, 42], [5, 65]], [[5, 65], [20, 63], [39, 65]]], [[[6, 9], [22, 2], [34, 12], [30, 27], [16, 32]], [[16, 32], [34, 37], [36, 54], [22, 67], [4, 60]]], [[[27, 3], [14, 26], [3, 44]], [[3, 44], [40, 43]], [[29, 24], [28, 68]]], [[[34, 4], [11, 5]], [[11, 5], [8, 30]], [[8, 30], [26, 27], [37, 42], [30, 62], [14, 67], [4, 59]]], [[[31, 3], [13, 20], [4, 44], [12, 64], [28, 65], [36, 50], [27, 36], [12, 40], [5, 49]]], [[[4, 6], [20, 7], [37, 4]], [[37, 4], [24, 32], [15, 67]]], [[[30, 9], [18, 2], [8, 12], [14, 27], [30, 38], [36, 54], [22, 67], [7, 57], [12, 40], [28, 26], [32, 12], [25, 3]]], [[[35, 16], [22, 3], [7, 12], [8, 29], [22, 34], [35, 20]], [[35, 16], [34, 42], [27, 67]]]]
const drawn = []
const digit = c => drawn[c] ||= (seed = 5 + c, DIGIT[c].map(p => pen(p, 6.4)).join(""))
/** "18:24", written by hand */
export function clockSVG(t) {
  let x = 6, s = ""
  for (const c of t) if (c === ":") { s += dot(x + 9, 26, 4.6, 1.1) + dot(x + 8, 49, 4.6, 1.1); x += 25 } else { s += `<g transform="translate(${x} 4)">${digit(c)}</g>`; x += 52 }
  seed = 5
  return `<svg viewBox="0 0 ${x} 104" aria-hidden="true">${s}${pen([[x / 2 - 58, 86], [x / 2, 81], [x / 2 + 62, 85]], 6)}${pen([[x / 2 - 18, 97], [x / 2 + 30, 95]], 4)}</svg>`
}

/** A room's door, people in its window. o: { people, lock, add } */
export function doorSVG(o, no = 0) {
  const at = 40 + no * 7, id = "lgw" + ++ids, q = [[24, 14], [136, 12], [137, 204], [23, 205]]
  seed = at
  const floor = pen([[4, 206], [70, 204], [156, 206]], 4), svg = s => `<svg viewBox="0 -6 160 222" aria-hidden="true">${s}</svg>`
  if (o.add) return svg(floor + `<g opacity=".5">${sides(q, 3)}</g>` + pen([[80, 82], [80, 126]], 6) + pen([[58, 104], [102, 103]], 6))
  const frame = sides([[14, 205], [13, 5], [147, 4], [147, 205]], 5, false), leaf = box(q, 4), l = (o.people || []).slice(0, 3), k = [.56, .56, .4, .34][l.length], gap = l.length === 3 ? 27 : 38
  const heads = l.map((p, i) => { seed = p.seed; return `<g transform="translate(${80 + (i - (l.length - 1) / 2) * gap} ${90 - (i % 2) * 8}) scale(${k})">${head(p, 0, "", false)}</g>` }).join("")
  seed = at + 3
  return svg(floor + frame + `<g class="lg-leaf">${leaf}<clipPath id="${id}"><path d="M40 32H120V104H40z"/></clipPath><g clip-path="url(#${id})">${heads}</g>${sides([[40, 32], [120, 32], [120, 104], [40, 104]], 4)}${sides([[42, 126], [104, 126], [104, 186], [42, 186]], 2.4)}`
    + (o.lock ? pen([[115, 142], [115, 131], [121, 127], [127, 131], [127, 142]], 3.4) + box([[110, 142], [132, 142], [132, 160], [110, 160]], 3.4) : dot(122, 128, 5.5)) + `</g>`)
}
/** The big door in Class: open, with whoever is inside looking out */
export function gateSVG(people) {
  seed = 12
  const floor = pen([[6, 190], [110, 189], [294, 191]]), frame = sides([[96, 190], [96, 8], [254, 7], [254, 190]], 5.4, false), leaf = box([[96, 12], [42, 28], [42, 198], [96, 190]], 4.6) + sides([[84, 34], [54, 43], [54, 98], [84, 93]], 3) + dot(52, 122)
  const l = people.slice(0, 2), in_ = l.map((p, i) => `<g transform="translate(${l.length === 1 ? 175 : 143 + i * 68} 190) scale(.72)">${person(p, "happy", p.host)}</g>`).join("")
  return `<svg class="lg-gate" viewBox="24 -6 252 210" aria-hidden="true">${floor}${in_}${frame}<g class="lg-leaf big">${leaf}</g></svg>`
}
