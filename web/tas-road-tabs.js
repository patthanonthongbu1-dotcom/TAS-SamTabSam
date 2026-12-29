/* ─────────────────────────────────────────────────────────────
   Road's Today, To Do and My Tasks: what each one looks like.

   The work behind them stays where it was (tas-today.js, tas-todo-ui.js,
   tas-ideas.js and the My Tasks form in calendar.html). They hand over
   what they have; this returns HTML with the same ids and data-attributes
   their own click handlers look for.
   ───────────────────────────────────────────────────────────── */
import { icon, esc } from "./tas-road-parts.js"
import { dateWords, daysText, lateText, daysBetween, coinLabels, ringParts } from "./tas-road-state.js"
import { ownGroups } from "./tas-manage.js"
import { on, deps, coin, tick, bar, num, endOf, subjectName, labelKey, colorFor, progressWords } from "./tas-road-ui.js"

const D = () => deps()

/** When a task is due, in two short pieces: { date: "Fri 25", days: "2 days", late } */
export function dueWords(t) {
  const end = endOf(t)
  if (!end) return { date: "", days: "No date", late: false }
  const today = D().today(), w = dateWords(end), n = daysBetween(today, end)
  const late = n < 0 && t.type !== "marker" && t.type !== "prediction" && !D().isDone(t.id)
  return { date: `${w.wd} ${w.num}${end.slice(0, 7) !== today.slice(0, 7) ? " " + w.mo : ""}`, days: late ? lateText(n) : daysText(n), late }
}
const points = t => { const p = D().points(t).points; return p ? num(p) + " pt" : "" }
const side = t => D().isSide(t) ? icon("moon") : ""

/**
 * One task as a row: coin, name, what it is, progress, when it's due, tick.
 * o: { sub: [words], due: false to leave the date out, tick, below: html }
 */
export function taskRow(t, o = {}) {
  const marker = t.type === "marker", d = dueWords(t)
  const sub = (o.sub || [subjectName(t), marker ? D().marker(t).label : D().typeLabel(t), marker ? "" : points(t)]).filter(Boolean)
  return `<div class="rd-card rd-row${D().isDone(t.id) ? " done" : ""}" data-id="${t.id}">
    <div class="rd-row-top"><button type="button" class="rd-card-b" onclick="showDetail(event,'${t.id}')">
      ${coin(t, 44)}
      <span class="rd-row-t"><span class="rd-nm">${esc(t.name || "Untitled")}</span>
        <span class="rd-sub">${side(t)}<span>${sub.map(esc).join(", ")}</span></span>
        ${o.due === false ? "" : `<span class="rd-due"><b>${esc(d.date)}</b> <span${d.late ? ` class="rd-late"` : ""}>${esc(d.days)}</span></span>`}
        ${marker ? "" : `<span class="rd-pg">${bar(t)}<em>${progressWords(t.id)}</em></span>`}</span>
    </button>${o.tick === false || marker ? "" : tick(t)}</div>${o.below || ""}</div>`
}
const group = (title, rows, note = "") => rows.length ? `<h2 class="rd-h2">${title}${note ? ` <span>${note}</span>` : ""}</h2>${rows.join("")}` : ""

/* ══ Today ═══════════════════════════════════════════════════ */

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
/** The day at the top of Today, in Road's words: "Today", "27 December 2026" */
export function dayWords(ymd, isToday) {
  if (!on()) return null
  const d = new Date(ymd + "T00:00:00Z")
  return { title: isToday ? "Today" : WEEKDAYS[d.getUTCDay()], sub: `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}` }
}

/** r: what tas-today.js worked out for this day, plus photos(t) → [{src}] */
export function today(r) {
  if (!on()) return null
  const pics = t => {
    const ph = r.photos(t)
    return ph.length ? `<button type="button" class="rd-pics" onclick="showDetail(event,'${t.id}')" aria-label="${ph.length} ${ph.length === 1 ? "photo" : "photos"} for ${esc(t.name)}">${ph.map(p => `<img src="${esc(p.src)}" alt="">`).join("")}</button>` : ""
  }
  const isNew = new Set(r.posted.map(t => t.id)), isDue = new Set(r.due.map(t => t.id))
  const work = r.due.filter(t => t.type !== "marker")
  const how = t => [subjectName(t), t.type === "marker" ? D().marker(t).label : D().typeLabel(t), points(t), t.dueAt, D().sendLabel(t.send)]
  const row = (t, due) => taskRow(t, { sub: [...how(t), !due ? "" : isNew.has(t.id) ? r.isToday ? "posted today" : "posted this day" : ""], due: due ? false : undefined, below: pics(t) + D().onIt(t) })
  const posted = r.posted.filter(t => !isDue.has(t.id)), shown = new Set([...isNew, ...isDue])
  const next = r.upcoming.filter(t => !shown.has(t.id))
  if (!r.due.length && !posted.length && !next.length) {
    // An empty day still says what's coming next
    const ahead = D().openTasks().filter(t => endOf(t) > r.date).sort((a, b) => endOf(a) < endOf(b) ? -1 : endOf(a) > endOf(b) ? 1 : 0)[0]
    const when = ahead && daysBetween(r.date, endOf(ahead))
    return `<div class="rd-empty"><p>This is the class report for one day. Nothing was posted or due.</p></div>` +
      (ahead ? group("Next due", [taskRow(ahead, { sub: how(ahead) })], `${dateWords(endOf(ahead)).text}, ${when === 1 ? "the day after" : `${when} days later`}`) : "") +
      `<div class="rd-empty"><button type="button" class="rd-btn" onclick="tasRoadTimeline()">See what's coming</button></div>`
  }
  const left = work.filter(t => !D().isDone(t.id)).length
  return ring(work, left, r.isToday) +
    group(r.isToday ? "Due today" : "Due this day", r.due.map(t => row(t, true))) +
    group(r.isToday ? "Posted today" : "Posted this day", posted.map(t => row(t))) +
    group(r.week ? "Due next week" : r.isToday ? "Due tomorrow" : "Due the next day", next.map(t => row(t)))
}
/** One arc per task due that day, each filled by its own progress. */
function ring(tasks, left, isToday) {
  const arcs = ringParts(tasks.length).map(({ from, len }, i) => {
    const t = tasks[i], p = D().progress(t.id), f = D().isDone(t.id) ? 1 : p ? D().pct(p) / 100 : 0, c = esc(colorFor(t))
    const arc = (l, o) => `<circle cx="90" cy="90" r="80" pathLength="100" stroke="${c}" stroke-opacity="${o}"${l >= 100 ? "" : ` stroke-dasharray="${l.toFixed(2)} 200" stroke-dashoffset="${(-from).toFixed(2)}"`}/>`
    return arc(len, .24) + (f ? arc(len * f, 1) : "")
  }).join("") || `<circle cx="90" cy="90" r="80" stroke="#E7EAF1"/>`
  const [big, small] = !tasks.length ? ["0", isToday ? "due today" : "due this day"] : left ? [left, `left of ${tasks.length}`] : [icon("check"), tasks.length === 1 ? "It's done" : `All ${tasks.length} done`]
  return `<div class="rd-ring" role="img" aria-label="${tasks.length ? `${left} left of ${tasks.length}` : "Nothing due"}"><svg viewBox="0 0 180 180" fill="none" stroke-width="12" transform="rotate(-90)" aria-hidden="true">${arcs}</svg><div><b>${big}</b><span>${small}</span></div></div>`
}

/* ══ To Do ═══════════════════════════════════════════════════ */

/** v: rows, pool, query, open (Set of row ids with notes open), totals, target, loaded, mode, daily */
export function todo(v) {
  if (!on()) return null
  if (v.failed) return `<div class="rd-empty"><p>Couldn't load your To Do list. Check your connection, then open this tab again.</p></div>`
  if (!v.rows) return `<div class="rd-page rd-todo" role="status" aria-label="Loading your To Do list"><div class="rd-head"><span class="rd-bone" style="width:110px;height:24px"></span></div><div class="rd-list">${`<span class="rd-bone" style="height:104px;border-radius:18px;margin-bottom:8px"></span>`.repeat(3)}</div></div>`
  const n = v.rows.filter(r => !r.task || !D().isDone(r.task.id)).length
  const labels = coinLabels(v.pool, labelKey)
  return `<div class="rd-page rd-todo todo-view no-anim">
    <div class="rd-head"><h1>${v.rows.length && !n ? "All done" : `${n} to do`}</h1>${meterRead(v)}</div>
    ${meter(v)}
    <div class="rd-list todo-drop" data-lane="list">${v.rows.map(r => todoRow(r, v.open.has(r.id))).join("") ||
      `<p class="rd-line-note">This is for what you've picked to do now. Tap a task below to add it.</p>`}</div>
    <div class="rd-list">
      ${v.daily ? `<div class="rd-daily"><input id="todoDaily" type="text" maxlength="200" autocomplete="off" enterkeyhint="done" placeholder="Add a daily task" aria-label="Add a daily task"><button type="button" class="rd-x" data-daily-go aria-label="Add this daily task">${icon("plus")}</button></div>` : ""}
      <button type="button" class="rd-text" id="todoAddNote">${icon("note")}Add a note</button>
    </div>
    <section class="rd-tray"><h2 class="rd-h2">Tap one to add it</h2>
      <label class="rd-find">${icon("search")}<input id="todoSearch" type="search" placeholder="Search your tasks" aria-label="Search your tasks" autocomplete="off" value="${esc(v.query)}"></label>
      ${v.pool.length ? `<div class="rd-coins">${v.pool.map((t, i) => { const d = dueWords(t); return `<button type="button" class="rd-coin" data-add="${esc(t.id)}" aria-label="Add ${esc(t.name)}, ${esc(d.days)}">${coin(t)}<span>${esc(labels[i])}</span><em${d.late ? ` class="rd-late"` : ""}>${esc(d.days)}</em></button>` }).join("")}</div>`
        : `<p class="rd-line-note">${v.query ? "Nothing matches that." : v.rows.length ? "Everything you have is already on the list." : "You have no tasks to add yet."}</p>`}
    </section></div>`
}
const meterRead = v => {
  if (!v.totals.total) return ""
  const earned = v.mode === "earned", a = earned ? v.totals.earned : v.totals.load, b = earned ? v.totals.total : v.target
  return `<button type="button" class="rd-meter-read" id="todoMeterTarget"${earned ? " disabled" : ` aria-label="${num(a)} of ${num(b)} points. Change your target"`}>${num(a)} of ${num(b)} pt</button>`
}
function meter(v) {
  if (!v.totals.total) return ""
  const earned = v.mode === "earned", over = !earned && v.totals.load > v.target
  // Over target, the whole bar is the load, so the pieces always fit
  const full = earned ? v.totals.total : Math.max(v.target, v.totals.load)
  const parts = v.rows.filter(r => r.task).map(r => {
    const t = r.task, p = D().progress(t.id), f = D().isDone(t.id) ? 1 : p ? D().pct(p) / 100 : 0
    return { c: colorFor(t), w: D().points(t).points * (earned ? f : 1 - f) }
  }).filter(p => p.w > 0)
  const say = earned ? `${num(v.totals.total - v.totals.earned)} pt still to go` : over ? `${num(v.totals.load - v.target)} pt over your target` : v.band
  const tab = (m, l) => `<button type="button"${v.mode === m ? ` aria-pressed="true"` : ` aria-pressed="false" id="todoMeterFlip"`}>${l}</button>`
  return `<div class="rd-meter${over ? " over" : ""}"><div class="rd-seg" aria-hidden="true">${v.loaded || earned ? parts.map(p => `<i style="width:${(p.w / full * 100).toFixed(2)}%;background:${esc(p.c)}"></i>`).join("") : ""}</div>
    <div class="rd-meter-b"><div class="rd-switch">${tab("load", "Left to do")}${tab("earned", "Cleared")}</div><span>${esc(say)}</span></div></div>`
}
function todoRow(r, notesOpen) {
  const t = r.task, name = r.title || (r.source === "note" ? "Note" : "Task")
  const notes = notesOpen
    ? `<textarea class="todo-notes" data-notesfor="${esc(r.id)}" rows="3" aria-label="Notes for ${esc(name)}" placeholder="Page numbers, what's left, who you're working with">${esc(r.notes)}</textarea>` : ""
  const foot = `${notes}<div class="rd-row-f"><button type="button" class="rd-note" data-notes="${esc(r.id)}" aria-expanded="${notesOpen}">${icon("note")}<span>${notesOpen ? "Close note" : r.notes && t ? esc(r.notes) : t ? "Add a note" : "Edit note"}</span></button>
    <span class="todo-grip" role="button" tabindex="0" data-move="${esc(r.id)}" aria-label="Move ${esc(name)}. Drag it, or press the up and down arrow keys" title="Drag to reorder">${icon("grip")}</span>
    <button type="button" class="rd-x" data-del="${esc(r.id)}" aria-label="Take ${esc(name)} off the list">${icon("close")}</button></div>`
  const inner = t && !r.orphan
    ? taskRow(t, { sub: [subjectName(t), points(t)], below: foot })
    : `<div class="rd-card rd-row"><p class="rd-free">${r.orphan ? `<s>${esc(name)}</s><small>This task was deleted</small>` : esc(r.notes || "New note")}</p>${foot}</div>`
  return `<div class="todo-item" data-item="${esc(r.id)}">${inner}</div>`
}

/* ══ My Tasks ════════════════════════════════════════════════ */

/** My list in wrap: a search box, then the rows by when they're due. Or one
    line and a button when there are none. The box is built once, so it keeps
    its words while the rows change under it. */
export function mine(wrap, list, anyAtAll) {
  if (!on()) return false
  if (!list.length) {
    wrap.innerHTML = `<div class="rd-empty"><p>${anyAtAll ? "Everything of yours is ticked off. Finished tasks stay on your calendar." : "This is for your own tasks and dates. Only you can see them."}</p><button type="button" class="rd-btn" onclick="mtTab('add')">Add a task</button></div>`
    return true
  }
  mineList = list
  if (!wrap.querySelector(".rd-mine")) {
    wrap.innerHTML = `<label class="rd-find">${icon("search")}<input id="mineQ" type="search" placeholder="Search your tasks" aria-label="Search your tasks" autocomplete="off"></label><div class="rd-mine"></div>`
    wrap.querySelector("input").oninput = () => drawMine(wrap)
  }
  drawMine(wrap)
  return true
}
let mineList = []
function drawMine(wrap) {
  const q = wrap.querySelector("#mineQ").value.trim(), g = ownGroups(mineList, D().today(), q)
  const names = [["overdue", "Overdue"], ["today", "Due today"], ["next", g.week ? "Due next week" : "Due tomorrow"], ["later", "Later"], ["none", "No date"], ["past", "Earlier dates"]]
  wrap.querySelector(".rd-mine").innerHTML = names.filter(([k]) => g[k].length).map(([k, l]) =>
    `<h2 class="manage-h ${k}">${l}<span class="n">${g[k].length}</span></h2>${g[k].map(t => taskRow(t)).join("")}`).join("") ||
    `<p class="rd-line-note">Nothing of yours matches “${esc(q)}”.</p>`
}

/* The add form is the page's own; it only becomes a sheet. Built once per
   visit, like the form is. */
export function dressForm() {
  if (!on()) return false
  const pane = document.getElementById("mtAddPane")
  if (!pane || pane.querySelector(".rd-form-h")) return false
  pane.insertAdjacentHTML("afterbegin", `<div class="rd-form-h rd-only"><p id="rdFormN"></p><button type="button" class="rd-x" data-close aria-label="Close">${icon("close")}</button></div>`)
  pane.insertAdjacentHTML("beforebegin", `<div class="rd-form-scrim rd-only" data-close></div>`)
  pane.setAttribute("aria-label", "Add to My Tasks")
  // The other themes have a moon button for this; here it's a switch behind ⋯
  pane.querySelector("#ptSideQuestRow .pt-marker-toggle-sub").textContent = "Yours, not the class's. View options can hide these when you need to focus."
  const subs = D().subjects().filter(s => s && s.name)
  for (const id of ["pt-subject", "pt-m-subject"]) {
    const box = document.getElementById(id)
    box.closest(".pt-field").insertAdjacentHTML("beforeend", `<div class="rd-subs rd-only" data-for="${id}">${subs.map(s =>
      `<button type="button" data-sub="${esc(s.name)}" aria-pressed="false">${D().subjectCoin(s)}<span>${esc(s.short || s.name)}</span></button>`).join("")}</div>`)
    box.addEventListener("input", () => lightSubjects(id))
  }
  for (const id of ["pt-end", "pt-m-date"]) {
    const box = document.getElementById(id)
    ;(box.closest(".pt-date-row") || box.closest(".pt-field")).insertAdjacentHTML("beforebegin", `<div class="rd-days rd-only" data-for="${id}"></div>`)
    box.addEventListener("input", () => drawDays(id)); box.addEventListener("change", () => drawDays(id))
  }
  document.querySelector(".mt-page").addEventListener("click", e => {
    if (e.target.closest("[data-close]")) return window.mtTab("list")
    const sub = e.target.closest(".rd-subs [data-sub]"), day = e.target.closest(".rd-days [data-day]")
    if (sub) put(sub.parentElement.dataset.for, sub.dataset.sub)
    if (day) put(day.parentElement.dataset.for, day.dataset.day)
  })
  return true
}
const put = (id, v) => {
  const box = document.getElementById(id)
  if (box.readOnly) return
  box.value = v
  box.dispatchEvent(new Event("input", { bubbles: true })); box.dispatchEvent(new Event("change", { bubbles: true }))
}
function lightSubjects(id) {
  const now = D().match(document.getElementById(id).value)
  document.querySelectorAll(`.rd-subs[data-for="${id}"] button`).forEach(b => b.setAttribute("aria-pressed", String(!!now && now.name === b.dataset.sub)))
}
/** The next 14 days. A ring marks a day that already has work due. */
function drawDays(id) {
  const box = document.querySelector(`.rd-days[data-for="${id}"]`), val = document.getElementById(id).value, busy = D().busyDays()
  if (!box) return
  const start = new Date(D().today() + "T00:00:00Z")
  box.innerHTML = [...Array(14)].map((_, i) => {
    const day = new Date(+start + i * 864e5).toISOString().slice(0, 10), w = dateWords(day)
    return `<button type="button" data-day="${day}" aria-pressed="${day === val}" aria-label="${w.text}${busy.has(day) ? ", has work due" : ""}"${busy.has(day) ? ` class="busy"` : ""}>${i < 7 ? `<small>${w.wd}</small>` : ""}<b>${w.num}</b></button>`
  }).join("")
}
/** Called each time the form shows a step. */
export function formStep(n, of) {
  if (!on() || !document.getElementById("rdFormN")) return
  document.getElementById("rdFormN").textContent = `Step ${n} of ${of}`
  for (const id of ["pt-end", "pt-m-date"]) drawDays(id)
  for (const id of ["pt-subject", "pt-m-subject"]) lightSubjects(id)
}
/** The form opens over the list, so the page behind it must not scroll. */
export function formOpen(open) {
  document.documentElement.classList.toggle("rd-adding", !!open && on())
}
/** The floating +. Moderators already have one in the bottom nav. */
export function syncFab() {
  let b = document.getElementById("rdFab")
  const want = on() && D() && D().view() === "tasks" && !D().isGuest() && !D().isAdmin()
  if (!want) { b?.remove(); return }
  if (b) return
  b = document.createElement("button")
  b.id = "rdFab"; b.type = "button"; b.setAttribute("aria-label", "Add a task"); b.innerHTML = icon("plus")
  b.onclick = () => window.mtTab("add")
  document.body.append(b)
}
if (typeof document !== "undefined") document.addEventListener("keydown", e => {
  // A window on top of the form closes first
  if (e.key === "Escape" && document.documentElement.classList.contains("rd-adding") && !document.querySelector(".modal-overlay.open")) window.mtTab("list")
})

/* ══ Modify ══════════════════════════════════════════════════ */

export const isOn = on

/** p: tas-manage's due label. The whole row opens the full edit form. */
export function modifyRow(t, p) {
  if (!on()) return ""
  const sub = [subjectName(t) || (t.type === "marker" ? D().marker(t).label : ""), D().sendLabel(t.send)].filter(Boolean)
  return `<div class="rd-card rd-row" data-id="${t.id}"><button type="button" class="rd-card-b" onclick="manageEdit('${t.id}')">
      ${coin(t, 44)}
      <span class="rd-row-t"><span class="rd-nm">${esc(t.name || "Untitled")}</span>
        ${sub.length ? `<span class="rd-sub"><span>${sub.map(esc).join(", ")}</span></span>` : ""}
        ${p ? `<span class="rd-due${dueWords(t).late ? " rd-late" : ""}">${esc(p.label)}</span>` : ""}</span>
      <span class="rd-pen">${icon("edit")}</span></button></div>`
}
export function modifyEmpty(mine, query) {
  if (!on()) return ""
  if (query) return `<div class="rd-empty"><p>Nothing here matches “${esc(query)}”.</p></div>`
  return `<div class="rd-empty"><p>${mine ? "This is where you change your own tasks. You have none left right now." : "This is where you change the class's tasks. There are none left right now."}</p><button type="button" class="rd-btn" onclick="${mine ? "tasRoadAdd('own')" : "tasRoadAdd('task')"}">Add ${mine ? "my own" : "a class"} task</button></div>`
}
