/* ─────────────────────────────────────────────────────────────
   Road's daily check: one card at a time, at the top of the Tasks tab.

   Right is done, left is not yet, and Progress opens the usual sheet.
   It goes through what's late or due within a week, once a day; the rest
   can be looked through too. Every task also stays in the list below, so
   nothing is only reachable from here.

   Ticking goes through the page's own toggleDone. What was already looked
   at today is kept on this device and starts again tomorrow.
   ───────────────────────────────────────────────────────────── */
import { icon, esc } from "./tas-road-parts.js"
import { daysText, lateText, dateWords, daysBetween, checkPile, deckMove } from "./tas-road-state.js"
import { calm, EASE } from "./tas-road-motion.js"
import { deps, coin, bar, num, endOf, subjectName, progressWords } from "./tas-road-ui.js"

const D = () => deps()
const KEY = "tas_road_check", SWIPED = "tas_road_swiped"
let every = []           // everything left, soonest first
let seen = null          // { day, ids: { id: "done" | "later" | "moved" } }
let trail = []           // today's answers in order, for going back
let rest = false         // also looking through what's due later
let asked = null         // { id, was }: progress was opened from the card

const today = () => D().today()
function load() {
  if (seen?.day === today()) return
  trail = []; rest = false; asked = null
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s?.day === today() && s.ids && typeof s.ids === "object") { seen = s; return } } catch (e) {}
  seen = { day: today(), ids: {} }
}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(seen)) } catch (e) {} }
const knows = () => { try { return localStorage.getItem(SWIPED) === "1" } catch (e) { return false } }
const swiped = () => { try { localStorage.setItem(SWIPED, "1") } catch (e) {} }

function pile() {
  load()
  // Progress saved from the card counts as having looked at it
  if (asked && every.some(t => t.id === asked.id) && progressWords(asked.id) !== asked.was) { seen.ids[asked.id] = "moved"; trail.push(asked.id); asked = null; save() }
  return checkPile({ tasks: every, today: today(), seen: seen.ids, isLate: t => D().isLate(t), rest })
}

function cardHTML(t, i) {
  const end = endOf(t), n = end ? daysBetween(today(), end) : null, late = D().isLate(t)
  const when = !end ? "No date" : late ? lateText(n) : daysText(n), p = D().points(t).points
  const sub = [subjectName(t), D().typeLabel(t), p ? num(p) + " pt" : ""].filter(Boolean)
  return `<article class="rd-dc" data-id="${t.id}" style="--i:${i}"${i ? " inert" : ""}><button type="button" class="rd-dc-b" onclick="showDetail(event,'${t.id}')">
      <span class="rd-cb" style="width:60px">${coin(t, 60)}</span>
      <span class="rd-card-t"><span class="rd-dc-k${late ? " rd-late" : ""}">${when[0].toUpperCase() + when.slice(1)}${end && Math.abs(n) > 1 ? ` <span>${dateWords(end).text}</span>` : ""}</span>
        <span class="rd-dc-n">${esc(t.name)}</span><span class="rd-sub"><span>${sub.map(esc).join(", ")}</span></span></span>
      <span class="rd-pg">${bar(t)}<em>${progressWords(t.id)}</em></span></button>
    <i class="rd-stamp yes" aria-hidden="true">Done</i><i class="rd-stamp no" aria-hidden="true">Not yet</i></article>`
}

const tasks = n => `${n} ${n === 1 ? "task" : "tasks"}`
/** Nothing left in the pile: what today came to, and what could be next. */
function overHTML(p) {
  const done = Object.values(seen.ids).filter(v => v === "done").length, looked = p.total
  const title = !looked ? "Nothing due this week" : done >= looked ? "All of it, done" : "That's today checked"
  const next = every.find(t => !(t.id in seen.ids) && endOf(t))
  const words = !looked ? (next ? `Next is ${esc(next.name)}, ${dateWords(endOf(next)).text}.` : "You're ahead. Enjoy it.")
    : done >= looked ? "Nothing to carry into tomorrow." : done ? `${done} done, ${looked - done} still going. See you tomorrow.` : `${tasks(looked)} still going. Pick one and start small.`
  return `<div class="rd-over"><svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="27" pathLength="100"/><path d="M20.500 33l8 8 15.500-17" pathLength="100"/></svg>
      <div><h3>${title}</h3><p>${words}</p></div></div>
    <div class="rd-deck-f">${p.later ? `<button type="button" class="rd-ghost" data-deck="rest">Check ${p.later} more</button>` : ""}${looked ? `<button type="button" class="rd-ghost" data-deck="again">Go again</button>` : ""}</div>`
}

function inside() {
  const p = pile(), top = p.pile[0]
  return `<div class="rd-deck-h"><h2>Daily check</h2><span role="status">${top ? `${p.at} of ${p.total}` : ""}</span>
      ${trail.length ? `<button type="button" class="rd-x" data-deck="back" aria-label="Go back one card">${icon("undo")}</button>` : ""}</div>
    ${top ? `<div class="rd-pile">${p.pile.slice(0, 3).map(cardHTML).reverse().join("")}</div>
    <div class="rd-deck-f"><button type="button" class="rd-ghost" data-deck="later">${icon("close")}Not yet</button><button type="button" class="rd-ghost" data-deck="progress" aria-label="Set progress">${icon("bars")}</button><button type="button" class="rd-ghost yes" data-deck="done">${icon("check")}Done</button></div>
    ${knows() ? "" : `<p class="rd-deck-tip">Swipe right if it's done, left if not yet</p>`}` : overHTML(p)}`
}

/** list: everything left, soonest first. */
export function deckHTML(list) {
  every = list
  return `<section class="rd-deck" aria-label="Daily check">${inside()}</section>`
}

export function wireDeck(root) {
  const box = root.querySelector(".rd-deck")
  if (!box) return
  const topCard = () => box.querySelector(".rd-dc:last-child")
  const redraw = focus => {
    box.innerHTML = inside()
    if (focus) (box.querySelector(`[data-deck="${focus}"]`) || box.querySelector("[data-deck]"))?.focus({ preventScroll: true })
  }
  const lift = () => { if (!calm()) topCard()?.animate([{ transform: "translateY(12px) scale(.95)" }, { transform: "none" }], { duration: 260, easing: EASE }) }

  /** The card leaves the way it was thrown while the next one comes up. */
  function answer(how, dx = 0, focus) {
    const card = topCard()
    if (!card) return
    const id = card.dataset.id, r = card.getBoundingClientRect(), side = how === "done" ? 1 : -1
    if (!calm()) {
      const ghost = card.cloneNode(true)
      ghost.removeAttribute("data-id"); ghost.setAttribute("aria-hidden", "true"); ghost.inert = true
      ghost.classList.add("gone", how === "done" ? "yes" : "no")
      ghost.style.cssText = `position:fixed;left:${r.left - dx}px;top:${r.top}px;width:${card.offsetWidth}px;height:${card.offsetHeight}px`
      document.body.append(ghost)
      ghost.animate([{ transform: `translateX(${dx}px) rotate(${dx / 26}deg)`, opacity: 1 }, { transform: `translateX(${side * (innerWidth * .7 + 120)}px) rotate(${side * 16}deg)`, opacity: 0 }],
        { duration: 300, easing: "cubic-bezier(.4,.1,.7,.6)", fill: "forwards" }).finished.finally(() => ghost.remove())
    }
    seen.ids[id] = how
    trail = [...trail.filter(x => x !== id), id]
    save()
    redraw(focus)
    const finished = !topCard()
    finished ? finish() : lift()
    // Saved like any other tick. If that fails the page unticks it, and the card comes back
    if (how === "done") window.toggleDone(id, true, box.querySelector('[data-deck="done"]') || box)
  }
  const finish = () => { if (!calm()) box.querySelector(".rd-over")?.classList.add("in") }
  function back() {
    const id = trail.pop(), was = seen.ids[id]
    delete seen.ids[id]
    save()
    if (was === "done" && D().isDone(id)) window.toggleDone(id, false)   // its redraw brings the card back
    else { redraw("back"); if (!calm()) topCard()?.animate([{ transform: `translateX(${was === "done" ? 90 : -90}px) rotate(${was === "done" ? 6 : -6}deg)`, opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 260, easing: EASE }) }
  }

  let s = null, card = null, thrown = false
  box.addEventListener("click", e => {
    if (thrown) { thrown = false; e.stopPropagation(); e.preventDefault(); return }
    const k = e.target.closest("[data-deck]")?.dataset.deck
    if (!k) return
    if (k === "done" || k === "later") answer(k, 0, k)
    else if (k === "progress") { const id = topCard().dataset.id; asked = { id, was: progressWords(id) }; window.openProgressSheet(id) }
    else if (k === "back") back()
    else if (k === "rest") { rest = true; redraw("later"); lift() }
    else if (k === "again") { seen.ids = {}; trail = []; save(); redraw("later"); lift() }
  }, true)

  // The card follows the finger (or the mouse); up and down is still a scroll
  box.addEventListener("pointerdown", e => {
    thrown = false
    card = e.button > 0 ? null : e.target.closest(".rd-dc:last-child")
    s = card && { x: e.clientX, y: e.clientY, t: e.timeStamp, phase: "wait" }
  })
  box.addEventListener("pointermove", e => {
    if (!s) return
    const n = deckMove(s, e.clientX, e.clientY, e.timeStamp)
    if (n.phase === "off") { s = null; return }
    if (n.phase === "on") {
      if (s.phase !== "on") { try { box.setPointerCapture(e.pointerId) } catch (x) {} card.classList.add("held") }
      card.style.transform = calm() ? "" : `translateX(${n.dx}px) rotate(${n.dx / 26}deg)`
      card.style.setProperty("--yes", Math.max(0, Math.min(1, n.dx / 90))); card.style.setProperty("--no", Math.max(0, Math.min(1, -n.dx / 90)))
    }
    s = n
  })
  const end = drop => {
    if (!s) return
    const was = s, c = card
    s = card = null
    if (was.phase !== "on") return
    thrown = true
    setTimeout(() => { thrown = false }, 60)   // only the click this very lift makes
    if (drop && was.action) { swiped(); return answer(was.action, was.dx) }
    c.classList.remove("held")
    if (!calm()) c.animate([{ transform: c.style.transform }, { transform: "none" }], { duration: 260, easing: "cubic-bezier(.3,1.5,.5,1)" })
    c.style.transform = ""; c.style.setProperty("--yes", 0); c.style.setProperty("--no", 0)
  }
  box.addEventListener("pointerup", () => end(true))
  box.addEventListener("pointercancel", () => end(false))
}
