/* ─────────────────────────────────────────────────────────────
   Road's two touch gestures, after the swipe in tas-ideas.js:

   Swipe a task row: right marks it done, left opens its progress. The
   row follows the finger, says what letting go will do, and springs back
   if let go early. A finger that moves up or down first is a scroll, and
   the row never moves for it.

   Hold to delete: a permanent delete button fills over 0.8s and deletes
   with no question asked; letting go early cancels. A tap, or Enter or
   Space from a keyboard or screen reader, still gets the confirm dialog.

   The sums are pure (see tas-road-touch.test.mjs); the wiring below them
   only runs in a page.
   ───────────────────────────────────────────────────────────── */

export const DEAD = 12      // px before a finger counts as moving at all
export const FAR = 90       // px past which letting go does the action
export const HOLD_MS = 800  // how long a delete has to be held
export const TAP_MS = 250   // shorter than this is a tap, which asks instead

/**
 * One step of a swipe. s: { x, y, phase: "wait" | "on" | "off" }, then
 * the finger's position. Returns the next state with dx (how far the row
 * sits) and action ("done", "progress" or null).
 */
export function swipeStep(s, x, y) {
  if (s.phase === "off") return s
  const dx = x - s.x, dy = y - s.y
  if (s.phase !== "on") {
    // Up or down first: it's a scroll, and stays one
    if (Math.abs(dy) > DEAD && Math.abs(dy) >= Math.abs(dx)) return { ...s, phase: "off", dx: 0, action: null }
    if (Math.abs(dx) < DEAD || Math.abs(dx) < Math.abs(dy) * 1.5) return { ...s, dx: 0, action: null }
  }
  return { ...s, phase: "on", dx: pull(dx), action: dx >= FAR ? "done" : dx <= -FAR ? "progress" : null }
}
/** Past the point of no return the row gets heavier, so it never leaves the screen. */
export const pull = dx => { const a = Math.abs(dx), stop = FAR * 1.4; return Math.sign(dx) * (a <= stop ? a : stop + (a - stop) * 0.3) }

/** Where a hold is after `ms`: p from 0 to 1, done once it's full. */
export const holdAt = ms => ({ p: Math.max(0, Math.min(1, ms / HOLD_MS)), done: ms >= HOLD_MS })
/** Letting go after `ms`: a tap asks, a hold that filled deletes, anything between cancels. */
export const letGo = ms => ms >= HOLD_MS ? "done" : ms < TAP_MS ? "tap" : "cancel"

/* ── Wiring ── */
const calm = () => globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches
const roadOn = () => document.documentElement.dataset.road !== undefined

/** Swipe on every task row under root. done(id, el) and progress(id) do the work. */
export function wireSwipe(root, { rows = ".rd-card[data-id]", skip = ".rd-tick,.rd-do,.todo-grip,input,select,textarea,a,.rd-pics", done, progress }) {
  let s = null, el = null, swallow = false
  const put = (dx, action) => {
    el.style.setProperty("--sx", dx + "px")
    el.dataset.swipe = dx > 0 ? "done" : dx < 0 ? "progress" : ""
    el.classList.toggle("sw-go", !!action)
  }
  const back = () => {
    if (!el) return
    const row = el
    row.classList.add("sw-back")
    put(0, null)
    setTimeout(() => { row.classList.remove("sw", "sw-back", "sw-go"); row.dataset.swipe = "" }, calm() ? 0 : 220)
  }
  root.addEventListener("pointerdown", e => {
    if (!roadOn() || e.pointerType !== "touch" || e.target.closest(skip)) return
    const row = e.target.closest(rows)
    if (!row || !root.contains(row)) return
    el = row; s = { x: e.clientX, y: e.clientY, phase: "wait" }
  })
  root.addEventListener("pointermove", e => {
    if (!s) return
    const n = swipeStep(s, e.clientX, e.clientY)
    if (n.phase === "off") { s = null; el = null; return }
    if (n.phase === "on") { if (s.phase !== "on") el.classList.add("sw"); put(n.dx, n.action) }
    s = n
  })
  const end = cancel => {
    if (!s) return
    const was = s, row = el
    s = null
    if (was.phase !== "on") { el = null; return }
    swallow = true   // the lift would otherwise press whatever is under the finger
    back()
    el = null
    if (cancel || !was.action) return
    const id = row.dataset.id
    if (was.action === "done") done(id, row)
    else progress(id, row)
  }
  root.addEventListener("pointerup", () => end(false))
  root.addEventListener("pointercancel", () => end(true))
  root.addEventListener("click", e => { if (swallow) { swallow = false; e.stopPropagation(); e.preventDefault() } }, true)
}

/** Hold to delete on every button matching sel. A held press clicks the
    button with window.tasHeld set, which confirmDialog takes as a yes. */
export function wireHold(sel, cancelled = () => {}) {
  let btn = null, t0 = 0, timer = 0, swallow = null
  const stop = () => { clearTimeout(timer); btn?.classList.remove("holding"); btn = null }
  document.addEventListener("pointerdown", e => {
    swallow = null
    const b = roadOn() && e.target.closest(sel)
    if (!b || e.button > 0) return
    btn = b; t0 = performance.now()
    b.classList.add("holding")
    timer = setTimeout(() => {
      const held = btn
      stop()
      swallow = held   // the finger is still down: its click must not ask again
      window.tasHeld = true
      held.click()
      window.tasHeld = false
    }, HOLD_MS)
  }, true)
  document.addEventListener("pointerup", () => {
    if (!btn) return
    const how = letGo(performance.now() - t0), b = btn
    stop()
    if (how === "cancel") { swallow = b; cancelled(b) }   // let go too soon: say how it works
  }, true)
  document.addEventListener("pointercancel", () => { if (btn) { swallow = btn; stop() } }, true)
  document.addEventListener("click", e => {
    if (!swallow || !swallow.contains(e.target) || window.tasHeld) return
    swallow = null; e.stopPropagation(); e.preventDefault()
  }, true)
}
