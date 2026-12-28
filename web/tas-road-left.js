/* ─────────────────────────────────────────────────────────────
   Road's Tasks tab: everything still to do, in one list.

   First the daily check (tas-road-deck.js). Then how much is left, two
   menus (what to show, in which order) and the subjects it is made of,
   then a card for every task. Nothing is left out here, whatever the
   view options hide from the road.
   ───────────────────────────────────────────────────────────── */
import { icon, esc, coinSVG, artOf } from "./tas-road-parts.js"
import { daysText, lateText, dateWords, daysBetween, remaining, subjectShares, SHOWS } from "./tas-road-state.js"
import { calm, EASE } from "./tas-road-motion.js"
import { deps, num, endOf, labelKey, colorFor, cardHTML } from "./tas-road-ui.js"
import { deckHTML, wireDeck } from "./tas-road-deck.js"

const D = () => deps()
let only = null          // the one subject being shown, or null for all of them
let showing = "all"      // which of SHOWS; never kept, so a forgotten one can't hide work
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

/** Nothing left at all: the road runs on to a flag, and one of a few lines, a new one each day. */
const CLEAR = [["All clear", "Every task is done. The road's yours."], ["You did it", "Nothing left to hand in. Go do something fun."], ["Empty road", "No tasks in sight. Rest while it lasts."]]
function clearHTML(today) {
  const [h, p] = CLEAR[Math.abs(daysBetween("2026-01-01", today)) % CLEAR.length]
  return `<div class="rd-left"><div class="rd-clear"><svg viewBox="0 0 240 150" aria-hidden="true"><path class="r" d="M-10 132C60 132 58 92 112 92S168 52 214 52"/><path class="d" d="M-10 132C60 132 58 92 112 92S168 52 214 52"/><path class="p" d="M206 53V14"/><path class="f" d="M206 15h26l-7 8 7 8h-26z"/></svg>
    <h2>${h}</h2><p>${p}</p>${D().isGuest() ? "" : `<button type="button" class="rd-btn" data-add>Add a task of your own</button>`}</div></div>`
}
/** A filter that matches nothing says so, and how to get back. */
const noneHTML = () => `<div class="rd-clear small"><p>${SHOWS.find(s => s.id === showing).none}</p><button type="button" class="rd-ghost" data-all>Show everything</button></div>`
const pick = (cls, name, pic, options, now) => `<label class="rd-sort ${cls}${cls === "show" && now !== "all" ? " set" : ""}">${icon(pic)}<span>${name}</span><select aria-label="${name}">${options.map(o => `<option value="${o.id}"${o.id === now ? " selected" : ""}>${esc(o.label)}</option>`).join("")}</select>${icon("down")}</label>`

/** given: what the Timeline was handed; its `all` is every task, whatever the
    view options hide from the road. Returns the whole tab. */
export function tasksHTML(given) {
  const { today } = given, isDone = t => D().isDone(t.id)
  const all = remaining({ ...given, tasks: given.all, isDone })
  if (!all.length) { only = null; showing = "all"; drawn = null; return clearHTML(today) }

  const left = all.flatMap(g => g.tasks), show1 = SHOWS.find(s => s.id === showing)
  const every = left.filter(t => { const p = D().progress(t.id), end = endOf(t); return show1.test(t, { late: D().isLate(t), days: end ? daysBetween(today, end) : null, pct: p ? D().pct(p) : 0, mine: !!t._personal }) })
  const shares = subjectShares(every, subOf, pts)
  if (only !== null && !shares.some(s => s.key === only)) only = null
  const mine = t => only === null || subOf(t).key === only
  const list = every.filter(mine), sort = D().sort()
  const cards = (l, named) => `<div class="rd-cards">${l.map(t => cardHTML(t, due(t, today, named))).join("")}</div>`
  const count = l => `${l.length} ${l.length === 1 ? "task" : "tasks"}`

  // Another order: by subject, or simply the list in that order
  const inOrder = given.all.filter(t => list.includes(t))
  const body = !list.length ? noneHTML()
    : sort === "due"
    ? all.map(g => ({ ...g, tasks: g.tasks.filter(t => list.includes(t)) })).filter(g => g.tasks.length).map(g => `<section${g.name === "Overdue" ? ` class="late"` : g.name === "Today" ? ` class="now"` : ""}><h2 class="rd-g">${g.name} <span>${g.name === "Today" || g.name === "Tomorrow" ? `${dateWords(endOf(g.tasks[0])).text}, ` : ""}${count(g.tasks)}</span></h2>${cards(g.tasks, g.name === "Today" || g.name === "Tomorrow")}</section>`).join("")
    : sort === "subject"
      ? shares.filter(s => only === null || s.key === only).map(s => { const l = inOrder.filter(t => subOf(t).key === s.key); return `<section><h2 class="rd-g">${esc(s.name)} <span>${count(l)}</span></h2>${cards(l)}</section>` }).join("")
      : `<section class="flat">${cards(inOrder)}</section>`

  const total = shares.reduce((n, s) => n + s.points, 0), show = shares.find(s => s.key === only)
  const word = list.length === 1 ? "task" : "tasks", tail = { all: "left", late: "overdue", week: "this week", fresh: "not started", going: "started", class: "from class", own: "of your own" }[showing]
  return `<div class="rd-left">${deckHTML(left)}<div class="rd-sumup">
      <p class="rd-count" aria-label="${list.length} ${word} ${tail}"><b data-n="${list.length}">${list.length}</b> <span>${word} ${tail}</span></p>
      ${total ? `<p class="rd-pts">${num(show ? show.points : total)} points${show ? ` in ${esc(show.name)}` : " to earn"}</p>` : ""}
      ${total ? `<div class="rd-seg" aria-hidden="true">${shares.filter(s => s.points).map(s => `<i data-sub="${esc(s.key)}" class="${show && show !== s ? "off" : ""}" style="flex:${s.points} 0 0;background:${esc(colorFor(s.tasks[0]))}"></i>`).join("")}</div>` : ""}</div>
    <div class="rd-sift">${pick("show", "Show", "view", SHOWS, showing)}${pick("order", "Order", "swap", D().sorts(), sort)}</div>
    ${shares.length > 1 ? `<div class="rd-subj" role="group" aria-label="Show one subject">${shares.map(s => `<button type="button" data-only="${esc(s.key)}" aria-pressed="${only === s.key}"${show && show !== s ? ` class="off"` : ""}>
      <span class="rd-cb">${coinSVG({ color: colorFor(s.tasks[0]), art: artOf(s.tasks[0], D().subjects()), pct: only === s.key ? 100 : 0, size: 54 })}<em>${s.tasks.length}</em></span><span>${esc(s.name)}</span></button>`).join("")}</div>` : ""}
    <div class="rd-all">${body}</div></div>`
}

/** Hooks up what tasksHTML drew, and moves the bar and the number from what they said before. */
export function wireTasks(wrap, fresh) {
  const root = wrap.querySelector(".rd-left")
  if (!root) return
  if (root.querySelector(".rd-clear:not(.small)")) return
  wireDeck(root)
  const show = v => { showing = v; D().redraw(); document.querySelector(".rd-sort.show select")?.focus({ preventScroll: true }) }
  root.querySelector(".order select").onchange = e => window.setCalSort(e.target.value)
  root.querySelector(".show select").onchange = e => show(e.target.value)
  root.querySelector("[data-all]")?.addEventListener("click", () => show("all"))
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
  if (!was) [...root.querySelectorAll(".rd-subj button")].slice(0, 8).concat([...root.querySelectorAll(".rd-deck,.rd-g,.rd-card")].slice(0, 9)).forEach((e, i) =>
    e.animate([{ opacity: 0, transform: "translateY(14px)" }, { opacity: 1, transform: "none" }], { duration: 340, delay: 60 + (i % 8) * 35, easing: EASE, fill: "backwards" }))
}
/** Leaving the Timeline shows every subject again next time. */
export const forget = () => { only = null; showing = "all"; drawn = null }
