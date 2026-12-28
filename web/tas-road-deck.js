/* ─────────────────────────────────────────────────────────────
   Road's daily check: one card per subject, at the top of the Tasks tab.

   Swipe the card, use its arrows or tap a circle to change subject. The
   card has all of that subject's tasks, each with a button for progress
   and one for done, so a swipe never finishes anything. The subject whose
   work is due first comes first.

   Moving on from a subject counts as having checked it. That is kept on
   this device and starts again tomorrow. Every task also stays in the
   grid below, so nothing is only reachable from here.
   ───────────────────────────────────────────────────────────── */
import { icon, esc, coinSVG, artOf } from "./tas-road-parts.js"
import { daysText, lateText, dateWords, daysBetween, subjectShares, nextOf, deckMove } from "./tas-road-state.js"
import { calm, EASE } from "./tas-road-motion.js"
import { deps, bar, num, endOf, colorFor, progressWords } from "./tas-road-ui.js"

const D = () => deps()
const KEY = "tas_road_check"
let subs = []            // [{ key, name, tasks, points }], soonest work first
let at = null            // the subject on the card
let place = 0            // where it was, for when its last task is finished
let seen = null          // { day, keys: [subjects checked today] }
let strip = 0            // how far the circles are scrolled

function load() {
  const day = D().today()
  if (seen?.day === day) return
  seen = { day, keys: [] }
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s?.day === day && Array.isArray(s.keys)) seen = s } catch (e) {}
}
function check(key) {
  if (key === null || seen.keys.includes(key)) return
  seen.keys.push(key)
  try { localStorage.setItem(KEY, JSON.stringify(seen)) } catch (e) {}
}
const circle = (s, size, pct = 0) => coinSVG({ color: colorFor(s.tasks[0]), art: artOf(s.tasks[0], D().subjects()), pct, size })

function rowHTML(t) {
  const end = endOf(t), n = end ? daysBetween(D().today(), end) : null, late = D().isLate(t)
  const when = !end ? "No date" : late ? lateText(n) : daysText(n), name = esc(t.name)
  return `<li><button type="button" class="rd-dr-b" onclick="showDetail(event,'${t.id}')"><span class="rd-dr-n">${name}</span>
      <span class="rd-due"><b${late ? ` class="rd-late"` : ""}>${when[0].toUpperCase() + when.slice(1)}</b>${end && Math.abs(n) > 1 ? ` ${dateWords(end).text}` : ""}</span>
      <span class="rd-pg">${bar(t)}<em>${progressWords(t.id)}</em></span></button>
    <button type="button" class="rd-x" data-progress="${t.id}" aria-label="Set progress: ${name}">${icon("bars")}</button>
    <label class="check-row rd-tick"><input type="checkbox" aria-label="Done: ${name}" onchange="toggleDone('${t.id}',this.checked,this)"></label></li>`
}
function inside() {
  const i = subs.findIndex(s => s.key === at), s = subs[i], many = subs.length > 1
  const n = subs.filter(x => seen.keys.includes(x.key)).length, all = n === subs.length
  const go = (step, name) => `<button type="button" class="rd-x" data-go="${step}" aria-label="${name}">${icon(step < 0 ? "prev" : "next")}</button>`
  return `<div class="rd-deck-h"><h2>Daily check</h2><span role="status"${all ? ` class="all"` : ""}>${all ? `${icon("check")}All checked today` : `${n} of ${subs.length} checked`}</span></div>
    ${many ? `<div class="rd-subj" role="group" aria-label="Pick a subject">${subs.map(x => `<button type="button" data-sub="${esc(x.key)}" aria-pressed="${x === s}">
      <span class="rd-cb">${circle(x, 54, x === s ? 100 : 0)}<em>${x.tasks.length}</em></span><span>${seen.keys.includes(x.key) ? icon("check") : ""}${esc(x.name)}</span></button>`).join("")}</div>` : ""}
    <div class="rd-pile${many ? " many" : ""}"><article class="rd-dc" style="--c:${esc(colorFor(s.tasks[0]))}" aria-label="${esc(s.name)}">
      <header><span class="rd-cb">${circle(s, 48)}</span><div><h3>${esc(s.name)}</h3><p>${s.tasks.length} ${s.tasks.length === 1 ? "task" : "tasks"}${s.points ? `, ${num(s.points)} pt` : ""}</p></div>${many ? go(-1, "Subject before") + go(1, "Next subject") : ""}</header>
      <ul>${s.tasks.map(rowHTML).join("")}</ul></article></div>`
}

/** list: everything left, soonest first. subject(t) → { key, short }. */
export function deckHTML(list, subject, points) {
  load()
  const first = new Map(list.map((t, i) => [subject(t).key, i]).reverse())
  subs = subjectShares(list, subject, points).sort((a, b) => first.get(a.key) - first.get(b.key))
  if (!subs.some(s => s.key === at)) at = subs[Math.min(place, subs.length - 1)].key   // its last task was just done
  place = subs.findIndex(s => s.key === at)
  return `<section class="rd-deck" aria-label="Daily check">${inside()}</section>`
}
/** Next time the tab opens, start from what's due first again. */
export const forgetDeck = () => { at = null; place = 0; strip = 0 }

export function wireDeck(root) {
  const box = root.querySelector(".rd-deck"), cardOf = () => box.querySelector(".rd-dc")
  const circles = () => box.querySelector(".rd-subj")
  if (circles()) circles().scrollLeft = strip

  /** dir: 1 the next subject comes in from the right, -1 the one before from the left. */
  function turn(key, dir, dx = 0, focus) {
    if (key === at) return
    const old = cardOf(), r = old.getBoundingClientRect(), h = old.offsetHeight
    strip = circles()?.scrollLeft || 0
    check(at)
    at = key; place = subs.findIndex(s => s.key === key)
    if (seen.keys.length >= subs.length - 1 && subs.every(s => s.key === key || seen.keys.includes(s.key))) check(key)   // the last one has nothing to move on to
    box.innerHTML = inside()
    const c = circles(), on = c.querySelector("[aria-pressed=true]")
    c.scrollLeft = strip
    c.scrollTo({ left: on.offsetLeft - (c.clientWidth - on.offsetWidth) / 2, behavior: calm() ? "instant" : "smooth" })
    if (focus) box.querySelector(focus)?.focus({ preventScroll: true })
    if (calm()) return
    const ghost = old, card = cardOf()
    ghost.setAttribute("aria-hidden", "true"); ghost.inert = true
    ghost.classList.add("gone")
    ghost.style.cssText += `;position:fixed;left:${r.left - (dx || 0)}px;top:${r.top}px;width:${old.dataset.w || r.width}px;transform:none`
    document.body.append(ghost)
    ghost.animate([{ transform: `translateX(${dx}px) rotate(${dx / 40}deg)`, opacity: 1 }, { transform: `translateX(${-dir * (r.width + 40)}px) rotate(${-dir * 8}deg)`, opacity: 0 }],
      { duration: 280, easing: "cubic-bezier(.4,.1,.7,.6)", fill: "forwards" }).finished.finally(() => ghost.remove())
    // The next one rises out of the pile while the page below glides to its height
    card.animate([{ transform: "translateY(10px) scale(.95)", opacity: .4 }, { transform: "none", opacity: 1 }], { duration: 280, easing: EASE })
    const pile = card.parentElement, to = card.offsetHeight
    if (to !== h) pile.animate([{ height: h + pile.offsetHeight - to + "px" }, { height: pile.offsetHeight + "px" }], { duration: 280, easing: EASE })
  }
  const step = (dir, dx, focus) => turn(nextOf(subs.map(s => s.key), at, dir), dir, dx, focus)

  let s = null, card = null, thrown = false
  box.addEventListener("click", e => {
    if (thrown) { thrown = false; e.stopPropagation(); e.preventDefault(); return }
    const b = e.target.closest("[data-go],[data-sub],[data-progress]")
    if (!b) return
    if (b.dataset.progress) return window.openProgressSheet(b.dataset.progress)
    if (b.dataset.go) return step(+b.dataset.go, 0, `[data-go="${b.dataset.go}"]`)
    const k = b.dataset.sub, i = subs.findIndex(x => x.key === k)
    turn(k, i < place ? -1 : 1, 0, `[data-sub="${CSS.escape(k)}"]`)
  }, true)

  // The card follows the finger (or the mouse); up and down is still a scroll
  box.addEventListener("pointerdown", e => {
    thrown = false
    card = e.button > 0 || subs.length < 2 ? null : e.target.closest(".rd-dc")
    s = card && { x: e.clientX, y: e.clientY, t: e.timeStamp, phase: "wait" }
  })
  box.addEventListener("pointermove", e => {
    if (!s) return
    const n = deckMove(s, e.clientX, e.clientY, e.timeStamp)
    if (n.phase === "off") { s = null; return }
    if (n.phase === "on") {
      if (s.phase !== "on") { try { box.setPointerCapture(e.pointerId) } catch (x) {} card.classList.add("held"); card.dataset.w = card.offsetWidth }
      if (!calm()) card.style.transform = `translateX(${n.dx}px) rotate(${n.dx / 40}deg)`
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
    if (drop && was.action) return step(was.action, calm() ? 0 : was.dx)
    c.classList.remove("held")
    if (!calm()) c.animate([{ transform: c.style.transform }, { transform: "none" }], { duration: 260, easing: "cubic-bezier(.3,1.5,.5,1)" })
    c.style.transform = ""
  }
  box.addEventListener("pointerup", () => end(true))
  box.addEventListener("pointercancel", () => end(false))
}
