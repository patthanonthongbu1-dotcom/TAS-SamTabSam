/* ─────────────────────────────────────────────────────────────
   Road's Format page. The form and the preview stay on one page: side by
   side on a computer, one under the other on a phone.

   Homework is a short list. The row you tap grows into a box with the
   everyday things in it; "More" shows every other option. The form's own
   code in announce.html still draws and saves all of it. This file only
   makes the new pieces and moves them.
   ───────────────────────────────────────────────────────────── */
import { esc, icon, coinSVG, artOf } from "./tas-road-parts.js"
import { readBack } from "./tas-road-nav.js"
import { calm, EASE, popSheet } from "./tas-road-motion.js"
import { schoolWeeks, dayGrid, monthDays, classPeriods, PERIODS, periodLabel } from "./tas-subjects.js"

export const isRoad = () => document.documentElement.hasAttribute("data-road")
/** "Fri 8 Jan" */
export const dayName = ymd => ymd ? new Date(ymd + "T00:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }).replace(",", "") : ""
const coin = (s, list, size) => coinSVG({ color: s?.color || "#66708A", art: artOf({ subject: s?.name || "" }, list), size })

export function mountFormat({ help }) {
  const main = document.getElementById("mainContent")
  if (!main || document.getElementById("rdFmt")) return
  const bar = document.createElement("div")
  bar.id = "rdFmt"; bar.className = "rd-only"
  bar.innerHTML = `<div class="rd-fmt-top"><a href="${readBack()}">${icon("prev")}Back</a><button type="button" class="rd-x" aria-label="How it works">${icon("help")}</button></div>
    <h1>Homework card</h1>`
  main.prepend(bar)
  bar.querySelector(".rd-x").onclick = help
  if (!isRoad()) return
  // The form on one side; the preview and Share on the other
  const card = main.querySelector(".card"), form = document.createElement("div"), side = document.createElement("div")
  form.className = "rd-form"; side.className = "rd-side"
  const all = [...card.children], cut = all.findIndex(e => e.classList.contains("divider"))
  form.append(...all.slice(0, cut)); side.append(...all.slice(cut)); card.append(form, side)
}

/** The subjects taught on the card's day. A tick: already on the card. */
export const subjectsHTML = (title, list, used, all) => list.length ? `<h2>${title}</h2><div class="rd-subs">${list.map((s, i) =>
  `<button type="button" data-rd="subject" data-i="${i}"${used.has(s) ? ` class="on" aria-label="${esc(s.short || s.name)}, on the card"` : ""}>${coin(s, all, 48)}${used.has(s) ? `<i>${icon("check")}</i>` : ""}<span>${esc(s.short || s.name)}</span></button>`).join("")}</div>` : ""

/** One homework in the list. */
export const rowHTML = ({ s, all, text, title, due, extras }) => `<button type="button" class="rd-hw rd-only" data-rd="open" aria-expanded="false">
  <i class="rd-hw-c">${coin(s, all, 42)}</i><span class="rd-hw-t"><b${text ? "" : ` class="none"`}>${esc(text || "What to do?")}</b><small>${esc(title || "No subject yet")}${extras.map(([svg, name]) => `<em title="${esc(name)}"><span class="rd-sr">${esc(name)}</span>${svg}</em>`).join("")}</small></span><span class="rd-hw-d">${esc(due)}</span></button>`

/** The due buttons and the calendar line under them. */
const offerHTML = o => `<div class="rd-link"><span><b>${esc(o.name)}</b>${esc(o.kind)}, ${dayName(o.end)}</span><button type="button" data-rd="use" data-id="${esc(o.id)}">Use it</button></div>`
export function dueHTML({ chips, cur, hint, pill, link, offers }) {
  const hit = chips.findIndex(c => c[1] === cur)
  return `<div class="rd-dues" role="group" aria-label="Due date">${chips.map(([label, v], i) => `<button type="button" data-rd="due" data-v="${v}" aria-pressed="${i === hit}">${esc(label)}</button>`).join("")}<button type="button" data-rd="sched" aria-haspopup="dialog" class="${cur && hit < 0 ? "on" : ""}" aria-label="${cur && hit < 0 ? dayName(cur) + ", pick another date" : "Pick from the timetable or calendar"}">${icon("grid")}<span>${cur && hit < 0 ? dayName(cur) : "Pick a day"}</span></button></div>
  ${hint ? `<p class="rd-hint">${pill ? `<em class="${pill.tone}" title="How it looks on the card">${esc(pill.label)}</em>` : ""}${esc(hint)}</p>` : ""}
  ${link ? `<p class="rd-link"><span>Linked to <b>${esc(link)}</b> on the calendar. Changes here change it for the class too.</span><button type="button" data-rd="unlink">Unlink</button></p>` : ""}
  ${offers.length ? `<div class="rd-offers"><p>Already on the calendar</p>${offerHTML(offers[0])}${offers.length > 1 ? `<details><summary>${offers.length - 1} more</summary>${offers.slice(1).map(offerHTML).join("")}</details>` : ""}</div>` : ""}`
}
export const footHTML = (more, all) => `<label class="rd-all"><input type="checkbox" data-rd-all${all ? " checked" : ""}>Always show all options</label>
  <div class="rd-box-f"><button type="button" data-rd="more" aria-expanded="${more}">${icon(more ? "up" : "down")}${more ? "Less" : "More"}</button><button type="button" class="go" data-rd="done">Done</button></div>`

/* ── The morph ──
   Call before the form is drawn again, then call what it returns after.
   Rows are matched by the homework they show (_su), never by number. Each
   one glides to its new height, and its icon and words glide to their
   place in the box or back in the list. */
const PARTS = { shut: [".rd-hw-c", ".rd-hw-t b"], open: [".rd-hw-c2", ".bullet-inp"] }
const look = b => ({ open: b.classList.contains("rd-open"), h: b.offsetHeight, at: PARTS[b.classList.contains("rd-open") ? "open" : "shut"].map(q => b.querySelector(q)?.getBoundingClientRect()) })
export function morphRows(list) {
  if (calm()) return () => {}
  const was = new Map([...list.querySelectorAll(".subject-block")].map(b => [b._su, look(b)]))
  return () => {
    // Measure everything first: an animation started early would move the rest
    const now = [...list.querySelectorAll(".subject-block")].map(b => [b, was.get(b._su), look(b)])
    for (const [b, a, z] of now) {
      if (!a || a.h === z.h) continue
      const o = { duration: 380, easing: EASE }
      b.style.overflow = "hidden"
      b.animate([{ height: a.h + "px" }, { height: z.h + "px" }], o).finished.catch(() => {}).then(() => { b.style.overflow = "" })
      if (a.open === z.open) continue
      PARTS[z.open ? "open" : "shut"].forEach((q, i) => {
        const el = b.querySelector(q), f = a.at[i], t = z.at[i]
        if (el && f && t) el.animate([{ transform: `translate(${f.left - t.left}px,${f.top - t.top}px)` }, { transform: "none" }], o)
      })
      if (z.open) b.querySelectorAll(".rd-in").forEach((e, i) => e.animate([{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], { duration: 300, delay: 90 + i * 35, easing: EASE, fill: "backwards" }))
      else b.querySelectorAll(".rd-hw small,.rd-hw-d").forEach(e => e.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: 120, fill: "backwards" }))
    }
  }
}
export const boxCoin = (s, all) => `<button type="button" class="rd-hw-c2 rd-only" data-rd="done" aria-expanded="true" aria-label="Close this homework">${coin(s, all, 42)}<i>${icon("up")}</i></button>`
export const gripHTML = (what, kind) => `<button type="button" class="rd-grip rd-only" data-grip="${kind}" aria-label="Move ${esc(what)}. Use the up and down arrows">${icon("grip")}</button>`

/* ── Moving homework and sections ──
   The page itself is the order: a drag or an arrow key moves the block, then
   done() reads the blocks back and draws again. done(null) puts it back. */
export function mountMoves(list, done) {
  const rows = sec => [...sec.querySelectorAll(".subject-block")], secs = () => [...list.children].filter(e => e.matches(".section-block"))
  const put = (sec, row, last) => { const body = sec.querySelector(".section-body"); body.insertBefore(row, last ? body.lastElementChild : body.firstElementChild) }
  const pick = g => g.closest(g.dataset.grip === "sec" ? ".section-block" : ".subject-block")
  list.addEventListener("keydown", e => {
    const step = { ArrowUp: -1, ArrowDown: 1 }[e.key], g = e.target.closest(".rd-grip")
    if (!g || !step) return
    e.preventDefault()
    const it = pick(g), sec = it.closest(".section-block"), all = g.dataset.grip === "sec" ? secs() : rows(sec), to = all[all.indexOf(it) + step]
    if (to) step < 0 ? to.before(it) : to.after(it)
    else {
      const next = it !== sec && secs()[secs().indexOf(sec) + step]
      if (!next) return
      put(next, it, step < 0)
    }
    done(it)
  })
  list.addEventListener("pointerdown", e => {
    const g = e.target.closest(".rd-grip")
    if (!g || e.button > 0) return
    e.preventDefault()
    const it = pick(g), whole = g.dataset.grip === "sec", dy = e.clientY - it.getBoundingClientRect().top
    let y = e.clientY, raf = 0, moved = false
    list.setPointerCapture(e.pointerId); it.classList.add("rd-held")
    const place = () => {
      it.style.transform = ""
      if (whole) {                             // by where the held one is, so a fast flick can't skip past
        const top = y - dy, mid = s => { const b = s.getBoundingClientRect(); return b.top + b.height / 2 }, h = it.offsetHeight
        for (let n; (n = it.nextElementSibling) && top + h > mid(n);) n.after(it)
        for (let n; (n = it.previousElementSibling) && top < mid(n);) n.before(it)
        it.style.transform = `translateY(${top - it.getBoundingClientRect().top}px)`
        return
      }
      const mine = it.closest(".section-block"), sec = secs().find(s => y < s.getBoundingClientRect().bottom) || secs().at(-1)   // past an edge: the nearest one
      const over = rows(sec).find(r => { const b = r.getBoundingClientRect(); return b.height && y > b.top && y < b.bottom })
      if (over && over !== it) {
        const b = over.getBoundingClientRect(), down = !!(it.compareDocumentPosition(over) & 4)
        if (down ? y > b.top + b.height / 2 : y < b.top + b.height / 2) down ? over.after(it) : over.before(it)
      } else if (!over && sec !== mine) put(sec, it, !!(it.compareDocumentPosition(sec) & 2))   // its title or an empty section
      else if (!over) {                    // flicked past its own rows
        const all = rows(sec), top = all[0].getBoundingClientRect().top, end = all.at(-1).getBoundingClientRect().bottom
        if (y < top || y > end) put(sec, it, y > end)
      }
      it.style.transform = `translateY(${y - dy - it.getBoundingClientRect().top}px)`
    }
    // Folding makes the page shorter: bring the held section back under the finger
    const foldAll = () => {
      list.classList.add("rd-secs")
      const gap = () => y - dy - it.getBoundingClientRect().top
      scrollBy(0, -gap()); list.style.paddingTop = Math.max(0, gap()) + "px"
    }
    const tick = () => {                       // near an edge the page follows
      const by = y < 90 ? -9 : y > innerHeight - 130 ? 9 : 0
      if (by) { scrollBy(0, by); place() }
      raf = requestAnimationFrame(tick)
    }
    const move = ev => {
      if (!moved) { if (Math.abs(ev.clientY - y) < 4) return; moved = true; if (whole) foldAll(); raf = requestAnimationFrame(tick) }
      y = ev.clientY; place()
    }
    const end = ev => {
      cancelAnimationFrame(raf)
      list.removeEventListener("pointermove", move)
      for (const n of ["pointerup", "pointercancel"]) list.removeEventListener(n, end)
      list.classList.remove("rd-secs"); list.style.paddingTop = ""; it.classList.remove("rd-held")
      if (moved) done(ev.type === "pointerup" ? it : null)
    }
    list.addEventListener("pointermove", move)
    for (const n of ["pointerup", "pointercancel"]) list.addEventListener(n, end)
  })
}

/* ── The schedule ──
   Three weeks of the class timetable. A class sets the date and period
   together; a day's heading marks it off for every moderator. */
export function openSchedule(btn, { subject, all, from, due, off, onPick, onOff }) {
  let { cur, curAt } = due()
  const weeks = schoolWeeks(from), names = ["This week", "Next week", "In 2 weeks"], d = document.createElement("dialog")
  let at = Math.max(0, weeks.findIndex(w => w.includes(cur))), ym = (cur || from).slice(0, 7), last = "", marking = false
  // A date the three weeks don't reach can only be shown by the calendar
  let tab = cur && !weeks.some(w => w.includes(cur)) ? "month" : "week"
  d.className = "rd-sheet rd-sch"; d.setAttribute("aria-labelledby", "rdSchT")
  const isOff = x => off().includes(x), no = x => !marking && (x < from || isOff(x))
  const day = (x, inside, cls = "") => `<button type="button" class="day ${cls}" data-s="day" data-d="${x}"${x === cur ? ` aria-current="date"` : ""}${no(x) ? " disabled" : ""}${marking ? ` aria-pressed="${isOff(x)}"` : ""} aria-label="${dayName(x)}${isOff(x) ? ", day off" : ""}">${inside}${isOff(x) ? "<small>Off</small>" : ""}</button>`
  const week = () => `<div class="rd-sch-w" role="group" aria-label="Week">${names.map((n, i) => `<button type="button" data-s="week" data-i="${i}" aria-pressed="${i === at}">${n}</button>`).join("")}</div>
    <div class="rd-tt" tabindex="-1"><div class="rd-tt-g"><span class="h c"></span>${PERIODS.slice(1).map((p, i) => `<span class="h" style="grid-column:${i + 2}"><b>${i + 1}</b>${p.start}</span>`).join("")}
    ${weeks[at].map((x, r) => { const [a, n, m] = dayName(x).split(" ")
      return day(x, `<b>${a}</b>${n} ${m}`, "c").replace("<button", `<button style="grid-row:${r + 2}"`) + dayGrid(x, all, subject).map(({ p, span, subject: s, slot }) => {
        const place = `style="grid-row:${r + 2};grid-column:${p + 1}/span ${span}${s ? `;--c:${esc(s.color || "#66708A")}` : ""}"`
        return slot ? `<span class="slot" ${place}>${esc(slot)}</span>`
          : `<button type="button" data-s="pick" data-d="${x}" data-p="${p}" ${place} class="${s === subject ? "mine" : ""}${x === cur && (curAt ? periodLabel(p) === curAt : s === subject) ? " cur" : ""}"${no(x) || marking ? " disabled" : ""} aria-label="${esc(s.name)}, ${dayName(x)}, period ${p}, ${PERIODS[p].start}"><b>${esc(s.short || s.name)}</b><small>${esc(s.code || "")}</small><small>${esc(s.teacher || "")}</small></button>`
      }).join("") }).join("")}</div></div>`
  const month = () => `<div class="rd-mo-h"><button type="button" class="rd-x" data-s="mon" data-n="-1" aria-label="Month before"${ym <= from.slice(0, 7) ? " disabled" : ""}>${icon("prev")}</button><b>${new Date(ym + "-01T00:00:00").toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</b><button type="button" class="rd-x" data-s="mon" data-n="1" aria-label="Month after">${icon("next")}</button></div>
    <div class="rd-mo" style="--c:${esc(subject?.color || "#66708A")}">${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(n => `<span>${n}</span>`).join("")}${monthDays(ym).map(x => !x ? "<span></span>" : day(x, +x.slice(8), subject && !isOff(x) && classPeriods(subject.code, x).length ? "has" : "")).join("")}</div>${subject ? `<p class="rd-mo-k" style="--c:${esc(subject.color || "#66708A")}"><i></i>Days with ${esc(subject.short || subject.name)}</p>` : ""}`
  const draw = () => {
    const x = d.querySelector(".rd-tt")?.scrollLeft
    d.innerHTML = `<div class="rd-sheet-in"><div class="rd-sheet-h"><h2 id="rdSchT">When is it due?</h2><button class="rd-x" type="button" data-s="shut" aria-label="Close">${icon("close")}</button></div>
      <div class="rd-sch-t" role="group" aria-label="Pick from">${[["week", "Timetable"], ["month", "Calendar"]].map(([k, n]) => `<button type="button" data-s="tab" data-k="${k}" aria-pressed="${k === tab}">${n}</button>`).join("")}</div>
      ${tab === "week" ? week() : month()}
      <div class="rd-sch-n"><p role="status">${last ? `${dayName(last)} is ${isOff(last) ? "a day off for the class now" : "a school day again"}. <button type="button" data-s="undo">Undo</button>` : marking ? "Tap a day without school. Everyone who makes cards sees it." : ""}</p><button type="button" data-s="mark" aria-pressed="${marking}">${marking ? "Done" : "Mark a day off"}</button></div></div>`
    const t = d.querySelector(".rd-tt")
    if (t && x !== undefined) t.scrollLeft = x
  }
  // On a phone the grid is wider than the screen: bring the picked class, or the subject's next one, into view
  const reveal = () => {
    const t = d.querySelector(".rd-tt"), c = t && (t.querySelector(".cur") || t.querySelector(".mine:not(:disabled)"))
    if (c) t.scrollLeft = c.offsetLeft - t.querySelector(".c").offsetWidth - (t.clientWidth - t.querySelector(".c").offsetWidth - c.offsetWidth) / 2
  }
  const focus = q => d.querySelector(q)?.focus({ preventScroll: true })
  const s = popSheet(d, btn), shut = async () => { await s.shut(); d.remove() }
  d.addEventListener("close", () => d.remove())
  const flip = async x => { if (await onOff(x)) last = x; ({ cur, curAt } = due()); draw() }
  d.addEventListener("click", async e => {
    const b = e.target.closest("[data-s]"), a = b?.dataset.s, x = b?.dataset.d
    if (a === "shut") shut()
    if (a === "tab") { tab = b.dataset.k; draw(); reveal(); focus(`[data-k=${tab}]`) }
    if (a === "week") { at = +b.dataset.i; draw(); reveal(); focus(`[data-s=week][data-i="${at}"]`) }
    if (a === "mon") { const [y, m] = ym.split("-"); ym = new Date(Date.UTC(+y, +m - 1 + +b.dataset.n, 1)).toISOString().slice(0, 7); draw(); focus(`[data-n="${b.dataset.n}"]:not(:disabled)`) }
    if (a === "pick") { await shut(); onPick(x, +b.dataset.p) }
    if (a === "day" && !marking) { await shut(); onPick(x) }
    if (a === "day" && marking) { b.disabled = true; await flip(x); focus(`.day[data-d="${x}"]`) }
    if (a === "undo") { b.disabled = true; await flip(last); focus("[data-s=mark]") }
    if (a === "mark") { marking = !marking; last = ""; draw(); focus("[data-s=mark]") }
  })
  draw(); document.body.append(d); s.open(); reveal()
}
