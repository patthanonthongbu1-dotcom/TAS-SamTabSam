/* ─────────────────────────────────────────────────────────────
   Road's Home: who you are, your next two dates, anything overdue, and
   a dot for every task finished this term. The rest of the term section
   is index.html's own, restyled in tas-road.css.

   index.html hands over what it has already read; nothing is saved here.
   ───────────────────────────────────────────────────────────── */
import * as Subj from "./tas-subjects.js"
import { pointsOf } from "./tas-points.js"
import { pinDailies } from "./tas-todo-state.js"
import { icon, esc, coinSVG, artOf } from "./tas-road-parts.js"
import { splitWork, buildStops, coinLabels, dateWords, daysText, lateText, LATE } from "./tas-road-state.js"

export const on = () => document.documentElement.dataset.road !== undefined
const pref = (k, d = "") => { try { return localStorage.getItem(k) || d } catch (e) { return d } }
const pct = p => !p ? 0 : p.mode === "percent" ? Number(p.value) || 0 : p.total ? Math.round(p.value / p.total * 100) : 0

/** d: { shared, mine, done, hidden, progress, overrides, subjects, today } */
export function nextHTML(d) {
  const mine = pinDailies(d.mine.map(t => ({ ...t, _personal: true })), d.done, d.today)
    .filter(t => !(t.sideQuest && pref("tas_hide_side_quests") === "1"))
  const work = splitWork({ tasks: [...d.shared, ...mine], done: d.done, hidden: d.hidden, today: d.today, mode: pref("tas_overdue_mode", "tick") })
  const isDone = t => !!d.done[t.id]
  const stops = buildStops({ ...work, today: d.today, isDone, points: t => pointsOf(t, d.overrides).points }).filter(s => s.left)
  const late = stops.find(s => s.key === LATE), next = stops.filter(s => s.key !== LATE).slice(0, 2)
  const key = t => { const h = Subj.match(t.subject, d.subjects), n = h ? h.short || h.name : (t.subject || "").trim(); return n ? { key: h ? h.id || h.name : n, short: n } : null }
  const coins = s => { const names = coinLabels(s.tasks, key); return `<div class="rd-coins">${s.tasks.map((t, i) =>
    `<a class="rd-coin" href="calendar.html?open=${encodeURIComponent(t.id)}" aria-label="${esc(t.name)}">${coinSVG({ color: Subj.colorOf(t.subject, d.subjects) || "#64748b", art: artOf(t, d.subjects), pct: pct(d.progress[t.id]), dashed: ["prediction", "estimated"].includes(t.type) })}${t._personal && t.sideQuest ? `<span class="rd-moon">${icon("moon")}</span>` : ""}<span>${esc(names[i])}</span></a>`).join("")}</div>` }
  const block = (cls, big, small, s) => `<section class="rd-next ${cls}"><h2><b>${big}</b> <span>${small}</span></h2>${s.markers.map(m => `<p class="rd-flag">${icon("flagOn")}<span>${esc(m.name)}</span></p>`).join("")}${coins(s)}</section>`
  const html = (late ? block("late", "Overdue", late.tasks.length === 1 ? lateText(late.days) : `${late.tasks.length} tasks`, late) : "") +
    next.map(s => s.days === 0 ? block("today", "Today", `${s.left} left`, s) : s.days > 0
      ? block("", s.days === 1 ? "Tomorrow" : daysText(s.days), `${s.days === 1 ? "" : "to "}${dateWords(s.key).text}`, s)
      : block("", dateWords(s.key).text, "estimated", s)).join("")
  return html || `<p class="rd-line-note">Nothing left to do right now. Your next dates show up here.</p>`
}

/** One dot per finished task, in the order they were finished. */
export function dotsHTML(rows, subjects) {
  const done = rows.filter(r => r.isDone).sort((a, b) => (a.doneAt || 0) - (b.doneAt || 0))
  if (!done.length) return ""
  const by = new Map()
  for (const r of done) { const n = Subj.match(r.subject, subjects)?.name || r.subject; by.set(n, (by.get(n) || 0) + 1) }
  return `<div class="rd-only rd-dots"><p>${done.length} finished this term</p><div role="img" aria-label="${esc([...by].map(([n, c]) => `${n} ${c}`).join(", "))}">${
    done.map(r => `<i style="background:${esc(Subj.colorOf(r.subject, subjects) || "#64748b")}"></i>`).join("")}</div></div>`
}

/** The signed-in page around those two. Built once; safe to call again. */
export function mountHome(user, { signOut }) {
  if (document.getElementById("rdHome")) return
  const first = (user.displayName || user.email || "").trim().split(/\s+/)[0]
  const page = document.createElement("div")
  page.id = "rdHome"; page.className = "rd-only"
  page.innerHTML = `<h1>Hi, ${esc(first)}</h1><div id="rdNext" aria-live="polite"><span class="rd-bone" style="width:150px;height:28px;margin:18px 0 14px"></span><span class="rd-bone" style="height:58px"></span><span class="rd-bone" style="width:190px;height:28px;margin:30px 0 14px"></span><span class="rd-bone" style="height:58px"></span></div>`
  document.getElementById("statsSection").before(page)
  const foot = document.createElement("div")
  foot.id = "rdHomeFoot"; foot.className = "rd-only"
  foot.innerHTML = `<a class="rd-opt line" href="calendar.html?view=archive"><i>${icon("archive")}</i><span><b>Archive</b></span></a>
    <a class="rd-opt line" href="calendar.html?view=settings"><i>${icon("gear")}</i><span><b>Settings</b></span></a>
    <div class="rd-opt line rd-me"><i>${icon("me")}</i><span><b>${esc(user.displayName || first)}</b><small>${esc(user.email || "")}</small><small id="rdRole"></small></span></div>
    <button type="button" class="rd-opt line" id="rdOut"><i>${icon("out")}</i><span><b>Log out</b></span></button>`
  document.getElementById("statsSection").after(foot)
  foot.querySelector("#rdOut").onclick = signOut
}
export function setRole(isMod) {
  const el = document.getElementById("rdRole")
  if (el) el.textContent = isMod ? "Moderator" : "Student. Moderators come from the Academic Department; ask Non for access."
}
export function unmountHome() { for (const id of ["rdHome", "rdHomeFoot"]) document.getElementById(id)?.remove() }
