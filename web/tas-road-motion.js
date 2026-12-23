/* ─────────────────────────────────────────────────────────────
   Road's one movement: a thing grows out of the thing you tapped, and
   folds back into it. A date's ring opens into its cards, and a card
   opens into the task's details, with the same sums.

   Nothing is stretched, so words never smear. The real element is put
   with its logo on top of the spot it came from, and a window over it
   (clip-path) opens from that spot to its full size.
   ───────────────────────────────────────────────────────────── */

export const EASE = "cubic-bezier(.22,.9,.3,1)"
export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches

const n = v => Math.round(v * 100) / 100
const mid = r => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 })
const inset = (t, r, b, l, round) => `inset(${n(t)}px ${n(r)}px ${n(b)}px ${n(l)}px round ${n(round)}px)`

/**
 * How `box` looks while it is still inside `from`. All rects are where things
 * are on screen: { left, top, width, height }.
 * box: the element at rest. logo: its logo at rest, inside box.
 * from: the shape it grows out of. at: the middle of the logo there.
 * scale: that logo's size against this one's.
 */
export function folded({ box, logo, from, at, scale = 1, round = 0 }) {
  const c = mid(logo), ox = c.x - box.left, oy = c.y - box.top
  // The edges of `from`, measured from the logo and undone by the scale
  const left = ox - (at.x - from.left) / scale, top = oy - (at.y - from.top) / scale
  return {
    transformOrigin: `${n(ox)}px ${n(oy)}px`,
    transform: `translate(${n(at.x - c.x)}px, ${n(at.y - c.y)}px) scale(${n(scale * 100) / 100})`,
    clipPath: inset(top, box.width - left - from.width / scale, box.height - top - from.height / scale, left, round / scale),
  }
}
export const unfolded = (origin, round) => ({ transformOrigin: origin, transform: "none", clipPath: inset(0, 0, 0, 0, round) })

/**
 * The frames for one card leaving a date's ring: a dot on the ring, then its
 * logo in place, then the whole card. dot: { x, y, r }.
 */
export function outOfRing(box, logo, dot, round = 18) {
  const r = logo.width / 2, ball = { left: dot.x - dot.r, top: dot.y - dot.r, width: dot.r * 2, height: dot.r * 2 }
  const a = folded({ box, logo, from: ball, at: dot, scale: dot.r / r, round: dot.r })
  const b = folded({ box, logo, from: logo, at: mid(logo), round: r })
  return [{ ...a, offset: 0, easing: "cubic-bezier(.3,.7,.3,1)" }, { ...b, offset: .42, easing: "cubic-bezier(.3,0,.2,1)" }, { ...unfolded(a.transformOrigin, round), offset: 1 }]
}

/** Where piece i of a ring of n sits: 0 is the top, going clockwise. */
export function ringSpot(circle, i, count, thick = 5) {
  const c = mid(circle), a = 2 * Math.PI * (i + .5) / count, r = circle.width / 2 - thick / 2
  return { x: c.x + r * Math.sin(a), y: c.y - r * Math.cos(a), r: thick }
}

/** Runs `then` once the page has stopped scrolling. */
export function whenStill(then) {
  let y = scrollY, same = 0, left = 180
  const step = () => {
    same = scrollY === y ? same + 1 : 0; y = scrollY
    if (same > 5 || !--left) then(); else requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}

/* ── The same movement for anything else: menus, sheets, settings, forms ── */

const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const ok = r => !!r && [r.left, r.top, r.width, r.height].every(Number.isFinite)

/**
 * How `box` looks while it is still the size of `from` (a button, a row):
 * a window of from's size over the part of box nearest to it, moved onto it.
 * Nothing is scaled, so text never stretches. Null when a rect is missing.
 */
export function opening(box, from, round = 0) {
  if (!ok(box) || !ok(from)) return null
  const w = clamp(from.width, 0, box.width), h = clamp(from.height, 0, box.height), c = mid(from)
  const x = clamp(c.x, box.left + w / 2, box.left + box.width - w / 2), y = clamp(c.y, box.top + h / 2, box.top + box.height - h / 2)
  return {
    transform: `translate(${n(c.x - x)}px, ${n(c.y - y)}px)`,
    clipPath: inset(y - h / 2 - box.top, box.left + box.width - x - w / 2, box.top + box.height - y - h / 2, x - w / 2 - box.left, round),
  }
}
/** How long the i-th thing in a list waits before it moves: a short ripple that stops growing. */
export const stagger = (i, step = 35, most = 8) => Math.min(Math.max(0, i), most) * step

/** A rect from an element or a stored { left, top, width, height } */
export const rectOf = el => { if (!el) return null; const r = el.getBoundingClientRect ? el.getBoundingClientRect() : el; return { left: r.left, top: r.top, width: r.width, height: r.height } }
const restClip = el => { const s = getComputedStyle(el), r = k => parseFloat(s[k]) || 0
  return `inset(0px 0px 0px 0px round ${r("borderTopLeftRadius")}px ${r("borderTopRightRadius")}px ${r("borderBottomRightRadius")}px ${r("borderBottomLeftRadius")}px)` }

/** A panel that has just appeared grows out of `from` (an element or a rect). */
export function growFrom(panel, from, { ms = 380, round = 14 } = {}) {
  if (!panel || calm()) return null
  const a = opening(rectOf(panel), rectOf(from), round)
  if (!a) return null
  panel.getAnimations().forEach(x => x.cancel())
  return panel.animate([{ ...a, opacity: .5 }, { opacity: 1, offset: .3 }, { transform: "none", clipPath: restClip(panel), opacity: 1 }], { duration: ms, easing: EASE })
}
/** The way back: the panel folds into `from`. Resolves when it has, so the caller can hide it. */
export function foldInto(panel, from, { ms = 280, round = 14 } = {}) {
  if (!panel || calm()) return Promise.resolve()
  const a = opening(rectOf(panel), rectOf(from), round)
  if (!a) return Promise.resolve()
  panel.getAnimations().forEach(x => x.cancel())
  const anim = panel.animate([{ transform: "none", clipPath: restClip(panel), opacity: 1 }, { opacity: 1, offset: .7 }, { ...a, opacity: 0 }], { duration: ms, easing: "cubic-bezier(.4,.1,.2,1)", fill: "forwards" })
  return anim.finished.then(() => anim, () => anim)
}

/* Rows rise in one after another, once each time a page is arrived at,
   not on every redraw while you stay. */
const risen = new Set()
export function rise(els, key) {
  if (calm() || (key && risen.has(key))) return
  if (key) risen.add(key)
  ;[...els].forEach((e, i) => e.animate([{ opacity: 0, transform: "translateY(14px)" }, { opacity: 1, transform: "none" }], { duration: 340, delay: 40 + stagger(i), easing: EASE, fill: "backwards" }))
}
/** Leaving a page: its rows rise again next time. */
export const riseAgain = key => risen.delete(key)

/** A number counts up (or down) to `to` from wherever it was last. */
export function countUp(el, to, fmt = v => Math.round(v).toLocaleString("en-US")) {
  if (!el) return
  const from = el._n ?? 0
  el._n = to
  if (calm() || from === to) { el.textContent = fmt(to); return }
  const t0 = performance.now(), ms = 650
  const step = t => {
    const k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3)
    if (el._n !== to) return   // a newer number took over
    el.textContent = fmt(from + (to - from) * e)
    if (k < 1) requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}

/** A row that is going away shrinks to nothing first. Resolves when it has. */
export function shrinkAway(el, ms = 260) {
  if (!el || calm()) return Promise.resolve()
  const h = el.offsetHeight
  el.style.overflow = "hidden"
  const a = el.animate([{ height: h + "px", opacity: 1 }, { height: "0px", opacity: 0, marginTop: "0px", marginBottom: "0px", paddingTop: "0px", paddingBottom: "0px" }], { duration: ms, easing: "cubic-bezier(.4,0,.2,1)", fill: "forwards" })
  return a.finished.then(() => {}, () => {})
}

/** A page that took over slides in from the side it came from: dir 1 is from the right. */
export function slideIn(el, dir) {
  if (!el || calm() || !dir) return
  el.animate([{ opacity: 0, transform: `translateX(${dir * 28}px)` }, { opacity: 1, transform: "none" }], { duration: 300, easing: EASE })
}

/** Open or shut something tall: its height glides between the two. */
export function growHeight(el, open, ms = 360) {
  if (!el) return Promise.resolve()
  if (calm()) { el.hidden = !open; return Promise.resolve() }
  const from = el.hidden ? 0 : el.offsetHeight
  el.hidden = false
  const to = open ? el.scrollHeight : 0
  el.style.overflow = "hidden"
  const a = el.animate([{ height: from + "px", opacity: open ? 0 : 1 }, { height: to + "px", opacity: open ? 1 : 0 }], { duration: ms, easing: EASE })
  return a.finished.then(() => { el.style.overflow = ""; if (!open) el.hidden = true }, () => {})
}

/** A <dialog> sheet that grows out of its button and folds back into it. */
export function popSheet(dlg, btn, round = 22) {
  let shutting = false
  const open = () => { dlg.showModal(); growFrom(dlg, btn, { round }) }
  const shut = async () => {
    if (!dlg.open || shutting) return
    shutting = true
    await foldInto(dlg, btn, { round })
    dlg.close(); dlg.getAnimations().forEach(a => a.cancel()); shutting = false
  }
  dlg.addEventListener("cancel", e => { e.preventDefault(); shut() })
  dlg.addEventListener("click", e => { if (e.target === dlg) shut() })   // the backdrop
  return { open, shut }
}

/** Call before a redraw, then call what it returns after: whatever is still there glides to its new place. */
export function glide(root, pick) {
  if (!root || calm()) return () => {}
  const old = new Map([...root.querySelectorAll(pick)].map(e => [e.dataset.id, e.getBoundingClientRect().top]))
  return (now, shift = 0) => {
    for (const e of now.querySelectorAll(pick)) {
      const from = old.get(e.dataset.id), d = from === undefined ? 0 : from - shift - e.getBoundingClientRect().top
      if (Math.abs(d) > 1 && Math.abs(d) < innerHeight) e.animate([{ transform: `translateY(${d}px)` }, { transform: "none" }], { duration: 300, easing: EASE })
    }
  }
}
