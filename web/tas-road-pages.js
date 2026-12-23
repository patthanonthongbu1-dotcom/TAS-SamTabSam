/* ─────────────────────────────────────────────────────────────
   Road's pages behind the ⋯: Settings, the Archive and the week on top of
   Blocks. What they do still lives where it did (calendar.html and
   tas-blocks-ui.js); this only decides how Road shows it.
   ───────────────────────────────────────────────────────────── */
import { icon, esc } from "./tas-road-parts.js"
import { dateWords, daysText, daysBetween, weekOf } from "./tas-road-state.js"
import { on, deps, num, endOf } from "./tas-road-ui.js"
import { growFrom, rise, slideIn } from "./tas-road-motion.js"
import { taskRow } from "./tas-road-tabs.js"

const D = () => deps()
const $ = id => document.getElementById(id)
const text = id => $(id)?.textContent.trim() || ""

/* ══ Settings ══════════════════════════════════════════════════
   The page is one long list of groups, each under its label. Road shows the
   labels as a list first and then one group at a time. Nothing in the page
   moves: a group that isn't being looked at gets .rd-off, which only means
   something under html[data-road]. */
const SECTIONS = {
  Appearance:    ["view",    "Look",          () => "Theme and colours"],
  Notifications: ["bell",    "Notifications", () => text("notifyStateHint")],
  Tasks:         ["check",   "Tasks",         () => "Overdue work, side quests, progress"],
  Workload:      ["bars",    "Points",        () => text("ptTargetVal") && `Aim for ${text("ptTargetVal")} at a time`],
  "This device": ["phone",   "Phone widget",  () => text("widgetStateHint")],
  About:         ["help",    "About",         () => "How to use TAS, tools"],
}
let section = ""        // the group being looked at; "" is the list
const wide = () => matchMedia("(min-width: 900px)").matches

/** The groups as they are on the page now: [{ name, parts: [elements] }] */
function groups() {
  const out = []
  for (const el of document.querySelector("#settingsPage .set-scroll").children) {
    if (el.classList.contains("set-group-label")) out.push({ name: el.textContent.trim(), parts: [], hide: el.classList.contains("acct-only") && D().isGuest() })
    out.at(-1)?.parts.push(el)
  }
  return out.filter(g => SECTIONS[g.name] && !g.hide)
}
/** Called whenever Settings is shown or something in it changed. to: a section to go straight to. */
export function settings(to) {
  if (!on() || !$("settingsPage")) return
  if (to !== undefined) section = to
  let list = $("rdSetList")
  if (!list) {
    const layout = document.querySelector("#settingsPage .set-layout")
    layout.insertAdjacentHTML("beforebegin", `<div class="rd-only rd-page-h" id="rdSetHead"><button type="button" class="rd-back"></button><h1></h1></div>`)
    layout.insertAdjacentHTML("afterbegin", `<nav class="rd-only" id="rdSetList" aria-label="Settings"></nav>`)
    list = $("rdSetList")
    list.onclick = e => { const b = e.target.closest("[data-set]"); if (b) go(b.dataset.set) }
    $("rdSetHead").firstChild.onclick = () => section && !wide() ? go("") : window.closeSettings()
    matchMedia("(min-width: 900px)").addEventListener("change", () => settings())
  }
  const all = groups(), subs = $("subjectsRow"), n = D().subjects().length
  const rows = all.map(g => ({ key: g.name, icon: SECTIONS[g.name][0], label: SECTIONS[g.name][1], note: SECTIONS[g.name][2]() }))
  // Two things with a page of their own that sit inside a bigger group
  rows.splice(1, 0, { key: "Subjects", icon: "book", label: "Subjects", note: n ? `${n} in the class list` : "The class's list" })
  if ($("historyRow").style.display !== "none") rows.push({ key: "History", icon: "undo", label: "Change history", note: "Who changed the class's tasks" })
  if (section && !rows.some(r => r.key === section)) section = ""
  const at = section || (wide() ? rows[0].key : "")
  $("settingsPage").dataset.rdSec = at
  list.innerHTML = rows.map(r => `<button type="button" class="rd-opt line" data-set="${r.key}"${r.key === at ? ` aria-current="true"` : ""}><i>${icon(r.icon)}</i><span><b>${r.label}</b>${r.note ? `<small>${esc(r.note)}</small>` : ""}</span>${icon("next", "go")}</button>`).join("")
  const open = at === "Subjects" ? "Appearance" : at
  for (const g of all) for (const el of g.parts) el.classList.toggle("rd-off", g.name !== open)
  for (const row of subs.parentElement.children) row.classList.toggle("rd-off", (row === subs) !== (at === "Subjects"))
  $("historyRow").classList.add("rd-off")
  const title = wide() || !at ? "Settings" : rows.find(r => r.key === at).label
  $("rdSetHead").firstChild.innerHTML = `${icon("prev")}${title === "Settings" ? "Back" : "Settings"}`
  $("rdSetHead").lastChild.textContent = title
}
function go(key) {
  if (key === "History") return window.openHistory()
  const from = section, row = document.querySelector(`#rdSetList [data-set="${CSS.escape(key)}"]`)
  settings(key)
  window.scrollTo(0, 0)
  if (!wide()) {
    if (key) growFrom(document.querySelector("#settingsPage .set-layout"), row, { ms: 420, round: 0 })
    else { slideIn(document.querySelector("#settingsPage .set-layout"), -1); rise(document.querySelectorAll("#rdSetList .rd-opt")) }
  }
  if (!wide()) (key ? $("rdSetHead").firstChild : document.querySelector(`#rdSetList [data-set="${CSS.escape(from)}"]`))?.focus({ preventScroll: true })
}

/* The subject editor: a line per subject, which opens into its boxes. */
let openSubject = -1, rowsBefore = -1
export function subjects(list) {
  if (!on() || !$("subjEditor")) return
  // "+ Add" puts a new one at the end, ready to fill in
  if (rowsBefore >= 0 && list.length === rowsBefore + 1 && !list.at(-1).name) openSubject = list.length - 1
  else if (list.length < rowsBefore) openSubject = -1
  rowsBefore = list.length
  $("subjEditor").querySelectorAll(".subj-row").forEach((row, i) => {
    const s = list[i], b = document.createElement("button")
    b.type = "button"; b.className = "rd-only rd-subj-line"
    const draw = () => { b.innerHTML = `${s.name ? D().subjectCoin(s) : `<span class="rd-subj-new">${icon("plus")}</span>`}<span><b>${esc(s.name || "New subject")}</b><small>${esc([s.short, s.code, s.teacher].filter(Boolean).join(", "))}</small></span>${icon("down")}` }
    const set = () => { row.classList.toggle("rd-shut", i !== openSubject); b.setAttribute("aria-expanded", i === openSubject) }
    draw(); set()
    b.onclick = () => {
      openSubject = i === openSubject ? -1 : i
      $("subjEditor").querySelectorAll(".subj-row").forEach((r, j) => { r.classList.toggle("rd-shut", j !== openSubject); r.querySelector(".rd-subj-line").setAttribute("aria-expanded", j === openSubject) })
    }
    row.addEventListener("input", draw)
    row.prepend(b)
  })
}

/* ══ Archive ═══════════════════════════════════════════════════ */
let picking = false
/** a: all, visible, subjects, selected (Set), subject, type, keep (days) */
export function archive(a) {
  if (!on()) return ""
  if (!a.all.length) { picking = false; return `<div class="archive-wrap rd-arch"><h1 class="rd-h1">Archive</h1><div class="rd-empty"><p>This keeps tasks whose date has passed, for ${a.keep} days. There are none right now.</p></div></div>` }
  const today = D().today(), n = a.selected.size
  const row = t => {
    const on = a.selected.has(t.id)
    const card = taskRow(t, { tick: !picking, below: picking ? "" : `<div class="rd-row-f"><button type="button" class="rd-note" onclick="archiveExtendTask(event,'${t.id}')">${icon("undo")}<span>Bring it back</span></button><button type="button" class="rd-x" onclick="archiveDeleteOne(event,'${t.id}')" aria-label="Remove ${esc(t.name)}">${icon("bin")}</button></div>` })
    return picking ? `<label class="rd-pick${on ? " on" : ""}"><input type="checkbox" aria-label="${esc(t.name)}"${on ? " checked" : ""} onchange="toggleArchiveSelect('${t.id}',this.checked)">${card}</label>` : card
  }
  const part = (title, l) => l.length ? `<h2 class="rd-g">${title} <span>${l.length} ${l.length === 1 ? "task" : "tasks"}</span></h2><div class="rd-list">${l.map(row).join("")}</div>` : ""
  const chip = (v, l) => `<button type="button" class="filter-chip${a.type === v ? " active" : ""}" aria-pressed="${a.type === v}" onclick="setArchiveTypeFilter('${v}')">${l}</button>`
  const done = t => D().isDone(t.id), soon = [...a.visible].sort((x, y) => endOf(x) < endOf(y) ? 1 : -1)
  const oldest = Math.min(...a.all.map(t => a.keep + daysBetween(today, endOf(t))).filter(d => d >= 0))
  return `<div class="archive-wrap rd-arch"><div class="rd-arch-h"><h1 class="rd-h1">Archive</h1>
      <button type="button" class="rd-text" onclick="rdArchivePick()">${picking ? "Cancel" : "Select"}</button></div>
    <p class="rd-lead">Tasks whose date has passed. They clear themselves after ${a.keep} days${Number.isFinite(oldest) ? `, the next one ${oldest === 0 ? "today" : oldest === 1 ? "tomorrow" : `in ${oldest} days`}` : ""}.</p>
    <div class="rd-arch-f">${a.subjects.length > 1 ? `<label class="rd-sort"><span>Subject</span><select onchange="setArchiveSubjectFilter(this.value)"><option value="">All subjects</option>${a.subjects.map(s => `<option value="${esc(s)}"${s === a.subject ? " selected" : ""}>${esc(s)}</option>`).join("")}</select>${icon("down")}</label>` : ""}${chip("", "All")}${chip("normal", "Send On")}${chip("deadline", "Send Before")}</div>
    ${a.visible.length ? part("Not finished", soon.filter(t => !done(t))) + part("Finished", soon.filter(done)) : `<div class="rd-empty"><p>Nothing in the archive matches that.</p></div>`}
    <p class="rd-lead foot">Removing a class task only takes it out of your archive. Bringing one back makes your own copy with new dates.</p>
    ${picking ? `<div class="rd-pickbar"><button type="button" class="rd-ghost" onclick="toggleArchiveSelectAll({checked:${n < a.visible.length}})">${n < a.visible.length ? "Select all" : "Select none"}</button><button type="button" class="rd-btn" onclick="archiveDeleteSelected()"${n ? "" : " disabled"}>Remove ${n || ""}</button></div>` : ""}</div>`
}
if (typeof window !== "undefined") window.rdArchivePick = () => { picking = !picking; window.archiveClearSelection() }
/** Another page opened, or the picked ones are gone. */
export const donePicking = () => { picking = false }

/* ══ Blocks: the week above the day ════════════════════════════ */
/** w: day (being planned), today, planned(key) → { done, total, colors }, exam(key) → its name or "" */
export function week(w) {
  if (!on()) return ""
  const from = weekOf(w.day), key = i => new Date(Date.parse(from + "T00:00:00Z") + i * 864e5).toISOString().slice(0, 10)
  const d = dateWords(w.day), n = daysBetween(w.today, w.day), rel = daysText(n)
  return `<div class="rd-wk-h"><div><h1 class="rd-h1">${n >= -1 && n <= 1 ? `${rel[0].toUpperCase() + rel.slice(1)}'s plan` : `Plan for ${d.text}`}</h1><p>${n >= -1 && n <= 1 ? d.text : n > 0 ? `in ${n} days` : rel}</p></div>
      <span>${n ? `<button type="button" class="rd-text" onclick="bkShiftDay(${-n})">Today</button>` : ""}<button type="button" class="rd-x" onclick="bkShiftDay(-7)" aria-label="A week earlier">${icon("prev")}</button><button type="button" class="rd-x" onclick="bkShiftDay(7)" aria-label="A week later">${icon("next")}</button></span></div>
    <div class="rd-wk">
    ${Array.from({ length: 7 }, (_, i) => {
      const k = key(i), x = dateWords(k), p = w.planned(k), exam = w.exam(k), all = p.total && p.done === p.total
      return `<button type="button" class="rd-wk-d${k === w.today ? " today" : ""}" onclick="bkShiftDay(${daysBetween(w.day, k)})"${k === w.day ? ` aria-current="date"` : ""} aria-label="${x.text}${p.total ? `, ${p.done} of ${p.total} blocks done` : ""}${exam ? `, ${esc(exam)}` : ""}">
        <small>${x.wd}</small><b>${x.num}</b><i class="${all ? "all" : ""}">${p.colors.slice(0, 3).map(c => `<u style="background:${esc(c)}"></u>`).join("")}</i>${exam ? icon("flagOn") : ""}</button>`
    }).join("")}</div>`
}
