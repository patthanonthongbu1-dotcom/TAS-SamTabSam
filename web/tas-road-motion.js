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
