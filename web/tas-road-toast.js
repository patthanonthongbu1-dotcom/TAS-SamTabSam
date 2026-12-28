/* ─────────────────────────────────────────────────────────────
   Road's small pop-ups: one short line for each thing you do, with
   Undo where it can be undone.

   They use the page's own #toastWrap, so errors still look and stack the
   way they always did. These replace each other instead, so ticking five
   tasks quickly never leaves a pile of five. Outside Road, say() does
   nothing, which is what keeps the other themes as they were.
   ───────────────────────────────────────────────────────────── */
import { esc, icon } from "./tas-road-parts.js"
import { on, deps, coin, endOf } from "./tas-road-ui.js"
import { doneWords, movedWords, arrivedWords } from "./tas-road-state.js"

let drop = null   // takes away the one that is showing

/** say("Idea saved", { sub, task, icon, action, onAction, duration }) */
export function say(title, { sub = "", task, icon: pic = "check", action, onAction, duration = 3200 } = {}) {
  if (!on() || !title) return
  drop?.()
  let wrap = document.getElementById("toastWrap")
  if (!wrap) { wrap = document.createElement("div"); wrap.id = "toastWrap"; document.body.appendChild(wrap) }
  wrap.setAttribute("role", "status")
  const el = document.createElement("div")
  el.className = "toast rd-say"
  el.innerHTML = `<i class="${task ? "coin" : ""}">${task ? coin(task, 34, false) : icon(pic)}</i>` +
    `<span><b>${esc(title)}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</span>` +
    (action ? `<button type="button" class="toast-action">${esc(action)}</button>` : "")
  wrap.appendChild(el)
  // Never over the box being typed in: writing idea after idea keeps it in sight
  wrap.style.top = ""
  const box = document.activeElement?.matches("input:not([type=checkbox]),textarea") && document.activeElement.getBoundingClientRect(), at = wrap.getBoundingClientRect()
  if (box && box.bottom > at.top && box.top < at.bottom) wrap.style.top = Math.round(box.bottom + 10) + "px"
  requestAnimationFrame(() => el.classList.add("show"))
  const go = () => { if (drop === go) drop = null; clearTimeout(timer); el.classList.remove("show"); setTimeout(() => el.remove(), 250) }
  // Long enough to reach for the button, when there is one
  const timer = setTimeout(go, action ? Math.max(duration, 5000) : duration)
  if (action) el.querySelector("button").onclick = () => { go(); onAction() }
  drop = go
}

/** A tick was saved, or taken back. */
export function saidDone(t, checked) {
  if (!on() || !t) return
  if (!checked) return say(t.name, { sub: "Back on your list", task: t })
  const open = deps().openTasks().filter(x => x.id !== t.id)
  const w = doneWords({ name: t.name, left: open.length, end: endOf(t), onDay: open.filter(x => endOf(x) === endOf(t)).length, today: deps().today() })
  say(w.title, { sub: w.sub, task: t, action: "Undo", onAction: () => window.toggleDone(t.id, false) })
}

/** Progress moved from one saved value to another. */
export function saidProgress(t, was, now, undo) {
  const w = t && movedWords(was, now, deps().pct)
  if (w) say(w.title, { sub: w.sub || t.name, task: t, action: "Undo", onAction: undo })
}

/* Class tasks someone else posts while the page is open. The first list is
   only remembered, since everything in it was already there. */
let known = null
export function saidArrived(list, mine) {
  const was = known
  known = new Set(list.map(t => t.id))
  if (!was || !on()) return
  const fresh = list.filter(t => !was.has(t.id) && t.by !== mine)
  const w = arrivedWords(fresh)
  if (w) say(w.title, { sub: w.sub, task: fresh.length === 1 ? fresh[0] : undefined, icon: "bell", duration: 7000,
    action: "See", onAction: () => fresh.length === 1 ? window.showDetail(new Event("click"), fresh[0].id) : deps().showTimeline() })
}
