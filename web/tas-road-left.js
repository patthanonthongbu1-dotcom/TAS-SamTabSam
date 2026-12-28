/* ─────────────────────────────────────────────────────────────
   Road's Tasks tab: everything still to do, in one list.

   At the top, how much is left and which subjects it is made of. Tap a
   subject to see only its tasks. Then the one to do next, then the rest,
   soonest first (or in the order picked from the menu).
   ───────────────────────────────────────────────────────────── */
import { icon, esc, coinSVG, artOf } from "./tas-road-parts.js"
import { daysText, lateText, dateWords, daysBetween, remaining, subjectShares } from "./tas-road-state.js"
import { calm, EASE } from "./tas-road-motion.js"
import { deps, coin, bar, num, endOf, subjectName, labelKey, colorFor, progressWords, cardHTML } from "./tas-road-ui.js"

const D = () => deps()
let only = null          // the one subject being shown, or null for all of them
let drawn = null         // what the bar and the number said last time, so they can move from there

const pts = t => D().points(t).points
const subOf = t => labelKey(t) || { key: "", short: "No subject" }

/** The due line of a card, unless the heading above already says it. */
function due(t, today, named) {
  const end = endOf(t), n = end && daysBetween(today, end)
  if (!end || named && (n === 0 || n === 1)) return ""
  const late = D().isLate(t)
  return `<span class="rd-due"><b>${dateWords(end).text}</b> <span${late ? ` class="rd-late"` : ""}>${late ? lateText(n) : daysText(n)}</span></span>`
}

/** The task to do next, with room to show it properly. */
function nextHTML(t, today) {
  const end = endOf(t), n = end && daysBetween(today, end), late = D().isLate(t)
  const sub = [subjectName(t), D().typeLabel(t), pts(t) ? `${num(pts(t))} pt` : ""].filter(Boolean)
  return `<section class="rd-now" data-id="${t.id}"><button type="button" class="rd-now-b" onclick="showDetail(event,'${t.id}')">
      <span class="rd-cb" style="width:72px">${coin(t, 72)}</span>
      <span class="rd-card-t"><span class="rd-now-k${late ? " rd-late" : ""}">${late ? lateText(n)[0].toUpperCase() + lateText(n).slice(1) : `Next up${end ? `, ${daysText(n)}` : ""}`}</span>
        <span class="rd-now-n">${esc(t.name)}</span><span class="rd-sub"><span>${sub.map(esc).join(", ")}</span></span></span>
      <span class="rd-pg">${bar(t)}<em>${progressWords(t.id)}</em></span></button>
    <div class="rd-now-f"><label class="check-row rd-do" id="cr-${t.id}" title="Hold to set up progress"><input type="checkbox" aria-label="Done: ${esc(t.name)}" onchange="toggleDone('${t.id}',this.checked,this)">${icon("check")}<span>Mark as done</span><span class="hold-ring"></span></label>
      <button type="button" class="rd-ghost" onclick="openProgressSheet('${t.id}')">Progress</button></div></section>`
}

/** given: what the Timeline was handed. Returns the whole tab. */
export function tasksHTML(given) {
  const { today } = given, isDone = t => D().isDone(t.id)
  const all = remaining({ ...given, isDone })
  if (!all.length) { only = null; drawn = null; return given.hidden ? "" : `<div class="rd-empty"><p>This is everything you still have to do. Right now that's nothing.</p>${D().isGuest() ? "" : `<button type="button" class="rd-btn" data-add>Add a task of your own</button>`}</div>` }

  const every = all.flatMap(g => g.tasks), shares = subjectShares(every, subOf, pts)
  if (only !== null && !shares.some(s => s.key === only)) only = null
  const mine = t => only === null || subOf(t).key === only
  const list = every.filter(mine), sort = D().sort(), first = sort === "due" ? list[0] : null
  // A heading counts the big card above too, so "Overdue" says what the road's button says
  const rest = first ? all.map(g => ({ ...g, n: g.tasks.filter(mine).length, tasks: g.tasks.filter(t => mine(t) && t !== first) })).filter(g => g.tasks.length) : []
  const cards = (l, named) => `<div class="rd-cards">${l.map(t => cardHTML(t, due(t, today, named))).join("")}</div>`

  // Another order: by subject, or simply the list in that order
  const inOrder = given.tasks.filter(t => list.includes(t))
  const body = first
    ? nextHTML(first, today) + rest.map(g => `<section${g.name === "Overdue" ? ` class="late"` : g.name === "Today" ? ` class="now"` : ""}><h2 class="rd-g">${g.name} <span>${g.name === "Today" || g.name === "Tomorrow" ? `${dateWords(endOf(g.tasks[0])).text}, ` : ""}${g.n} ${g.n === 1 ? "task" : "tasks"}</span></h2>${cards(g.tasks, g.name === "Today" || g.name === "Tomorrow")}</section>`).join("")
    : sort === "subject"
      ? shares.filter(s => only === null || s.key === only).map(s => { const l = inOrder.filter(t => subOf(t).key === s.key); return `<section><h2 class="rd-g">${esc(s.name)} <span>${l.length} ${l.length === 1 ? "task" : "tasks"}</span></h2>${cards(l)}</section>` }).join("")
      : `<section class="flat">${cards(inOrder)}</section>`

  const total = shares.reduce((n, s) => n + s.points, 0), show = shares.find(s => s.key === only)
  const word = list.length === 1 ? "task left" : "tasks left"
  return `<div class="rd-left"><div class="rd-sumup">
      <p class="rd-count" aria-label="${list.length} ${word}"><b data-n="${list.length}">${list.length}</b> <span>${word}</span></p>
      <label class="rd-sort"><span>Order</span><select aria-label="Order">${D().sorts().map(o => `<option value="${o.id}"${o.id === sort ? " selected" : ""}>${esc(o.label)}</option>`).join("")}</select>${icon("down")}</label>
      <p class="rd-pts">${num(show ? show.points : total)} points${show ? ` in ${esc(show.name)}` : " to earn"}</p>
      ${total ? `<div class="rd-seg" aria-hidden="true">${shares.filter(s => s.points).map(s => `<i data-sub="${esc(s.key)}" class="${show && show !== s ? "off" : ""}" style="flex:${s.points} 0 0;background:${esc(colorFor(s.tasks[0]))}"></i>`).join("")}</div>` : ""}</div>
    ${shares.length > 1 ? `<div class="rd-subj" role="group" aria-label="Show one subject">${shares.map(s => `<button type="button" data-only="${esc(s.key)}" aria-pressed="${only === s.key}"${show && show !== s ? ` class="off"` : ""}>
      <span class="rd-cb">${coinSVG({ color: colorFor(s.tasks[0]), art: artOf(s.tasks[0], D().subjects()), pct: only === s.key ? 100 : 0, size: 54 })}<em>${s.tasks.length}</em></span><span>${esc(s.name)}</span></button>`).join("")}</div>` : ""}
    ${body}</div>`
}

/** Hooks up what tasksHTML drew, and moves the bar and the number from what they said before. */
export function wireTasks(wrap, fresh) {
  const root = wrap.querySelector(".rd-left")
  if (!root) return
  root.querySelector(".rd-sort select").onchange = e => window.setCalSort(e.target.value)
  const strip = root.querySelector(".rd-subj")
  if (strip) {
    strip.scrollLeft = fresh ? 0 : drawn?.at || 0
    strip.onscroll = () => { if (drawn) drawn.at = strip.scrollLeft }
    strip.onclick = e => {
      const b = e.target.closest("[data-only]")
      if (!b) return
      const k = b.dataset.only
      only = only === k ? null : k
      D().redraw()
      document.querySelector(`.rd-subj [data-only="${CSS.escape(k)}"]`)?.focus({ preventScroll: true })
    }
  }
  const was = fresh ? null : drawn, big = root.querySelector(".rd-count b"), n = +big.dataset.n
  const bits = [...root.querySelectorAll(".rd-seg i")], wide = new Map(bits.map(b => [b.dataset.sub, b.offsetWidth]))
  drawn = { n, wide, at: strip?.scrollLeft || 0 }
  if (calm()) return
  bits.forEach((b, i) => {
    const from = was ? was.wide.get(b.dataset.sub) || 0 : 0, to = wide.get(b.dataset.sub)
    if (Math.abs(from - to) > 1) b.animate([{ flex: `0 0 ${from}px` }, { flex: `0 0 ${to}px` }], { duration: 520, delay: was ? 0 : i * 40, easing: EASE, fill: "backwards" })
  })
  if (was && was.n !== n) big.animate([{ transform: `translateY(${n < was.n ? -14 : 14}px)`, opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 320, easing: EASE })
  if (!was) [...root.querySelectorAll(".rd-subj button")].slice(0, 8).concat([...root.querySelectorAll(".rd-now,.rd-g,.rd-card")].slice(0, 9)).forEach((e, i) =>
    e.animate([{ opacity: 0, transform: "translateY(14px)" }, { opacity: 1, transform: "none" }], { duration: 340, delay: 60 + (i % 8) * 35, easing: EASE, fill: "backwards" }))
}
/** Leaving the Timeline shows every subject again next time. */
export const forget = () => { only = null; drawn = null }
