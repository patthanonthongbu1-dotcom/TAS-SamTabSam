/* ─────────────────────────────────────────────────────────────
   Road's Home: who you are, anything overdue, your next date and three
   numbers. The rest of the term is index.html's own section, tucked
   under one row and restyled in tas-road.css. Account, Archive and
   Settings sit behind the round letter at the top.

   index.html hands over what it has already read; nothing is saved here.
   ───────────────────────────────────────────────────────────── */
import { pointsOf } from "./tas-points.js"
import { pinDailies } from "./tas-todo-state.js"
import { icon, esc, coinSVG, artOf, subjectFor } from "./tas-road-parts.js"
import { splitWork, buildStops, coinLabels, dateWords, daysText, lateText, daysBetween, isGuess, LATE, hasName } from "./tas-road-state.js"
import { say } from "./tas-road-toast.js"
import { initials } from "./tas-class-state.js"
import { countUp, rise, popSheet, rectOf, calm, EASE } from "./tas-road-motion.js"

export const on = () => document.documentElement.dataset.road !== undefined
const pref = (k, d = "") => { try { return localStorage.getItem(k) || d } catch (e) { return d } }
const pct = p => !p ? 0 : p.mode === "percent" ? Number(p.value) || 0 : p.total ? Math.round(p.value / p.total * 100) : 0

/** d: { shared, mine, done, hidden, progress, overrides, subjects, today } */
export function nextHTML(d) {
  const mine = pinDailies(d.mine.map(t => ({ ...t, _personal: true })), d.done, d.today)
    .filter(t => !(t.sideQuest && pref("tas_hide_side_quests") === "1"))
  const work = splitWork({ tasks: [...d.shared, ...mine], done: d.done, hidden: d.hidden, today: d.today, mode: pref("tas_overdue_mode", "tick") })
  const isDone = t => !!d.done[t.id]
  const all = buildStops({ ...work, today: d.today, isDone, points: t => pointsOf(t, d.overrides).points }).filter(s => s.left || s.markers.length)
  const stops = all.filter(s => s.left)
  // The next date ahead; an estimate whose date went by only if nothing is ahead
  const late = stops.find(s => s.key === LATE), ahead = stops.filter(s => s.key !== LATE)
  const next = [ahead.find(s => s.days >= 0) || ahead[0]].filter(Boolean)
  const key = t => { const h = subjectFor(t, d.subjects).hit, n = h ? h.short || h.name : (t.subject || "").trim(); return n ? { key: h ? h.id || h.name : n, short: n } : null }
  const coins = s => { const names = coinLabels(s.tasks, key); return `<div class="rd-coins">${s.tasks.map((t, i) =>
    `<a class="rd-coin" href="calendar.html?open=${encodeURIComponent(t.id)}" aria-label="${esc(t.name)}">${coinSVG({ color: subjectFor(t, d.subjects).color || "#64748b", art: artOf(t, d.subjects), pct: pct(d.progress[t.id]), dashed: ["prediction", "estimated"].includes(t.type) })}${t._personal && t.sideQuest ? `<span class="rd-moon">${icon("moon")}</span>` : ""}<span>${esc(names[i])}</span></a>`).join("")}</div>` }
  const block = (cls, big, small, s) => `<section class="rd-next ${cls}"><h2><b>${big}</b> <span>${small}</span></h2>${s.markers.map(m => `<p class="rd-flag">${icon("flagOn")}<span>${esc(m.name)}</span></p>`).join("")}${coins(s)}</section>`
  // A wide screen has room for the names: what's late and what's next as rows you can tick, the dates after it beside them
  const subj = t => subjectFor(t, d.subjects).hit?.short || subjectFor(t, d.subjects).hit?.name || t.subject || ""
  const link = t => `calendar.html?open=${encodeURIComponent(t.id)}`
  const row = (t, isLate) => { const p = pct(d.progress[t.id]), sub = [subj(t), t._personal ? "Only yours" : "", p ? p + "%" : ""].filter(Boolean).join(", "); return `<li data-id="${esc(t.id)}"><a class="rd-hrow" href="${link(t)}">${coinSVG({ color: subjectFor(t, d.subjects).color || "#64748b", art: artOf(t, d.subjects), pct: p, dashed: isGuess(t) })}<span><b>${esc(t.name)}</b><small>${esc(sub)}</small></span><em${isLate ? ' class="r"' : ""}>${isLate ? lateText(daysBetween(d.today, String(t.end).slice(0, 10))) : `${pointsOf(t, d.overrides).points} pt`}</em></a><label class="check-row rd-tick"><input type="checkbox" data-done="${esc(t.id)}" aria-label="Done: ${esc(t.name)}"></label></li>` }
  const part = (cls, big, small, s) => `<section class="rd-next ${cls}"><h2><b>${big}</b> <span>${small}</span></h2>${s.markers.map(m => `<p class="rd-flag">${icon("flagOn")}<span>${esc(m.name)}</span></p>`).join("")}<ul>${s.tasks.map(t => row(t, cls === "late")).join("")}</ul></section>`
  const after = all.filter(s => s.key !== LATE && s.days > (next[0]?.days ?? -1)).slice(0, 6), MANY = 4
  const soon = after.map(s => `<li><b>${s.days === 1 ? "Tomorrow" : dateWords(s.key).text}</b><span>${s.markers.map(m => `<i>${esc(m.name)}</i>`).join("")}${s.tasks.slice(0, MANY).map(t => `<a href="${link(t)}">${esc(t.name)}</a>`).join("")}${s.tasks.length > MANY ? `<small>and ${s.tasks.length - MANY} more</small>` : ""}</span></li>`).join("")
  const wide = `<div class="rd-hwide"><div>${late ? part("late", "Overdue", late.tasks.length === 1 ? "1 task" : `${late.tasks.length} tasks`, late) : ""}${next.map(s => part(s.days === 0 ? "today" : "", s.days === 0 ? "Today" : s.days === 1 ? "Tomorrow" : s.days > 0 ? daysText(s.days) : dateWords(s.key).text, s.days === 0 ? `${s.left} left` : s.days < 0 ? "estimated" : s.days === 1 ? dateWords(s.key).text : `to ${dateWords(s.key).text}`, s)).join("")}${late || next.length ? "" : `<p class="rd-line-note">Nothing left to do right now.</p>`}</div>
    <section class="rd-next rd-soon"><h2><b>Coming up</b></h2>${soon ? `<ul>${soon}</ul>` : `<p class="rd-line-note">Nothing after that yet.</p>`}<a class="rd-see" href="calendar.html"><span>See it all on the road</span>${icon("next")}</a></section></div>`
  const html = (late ? block("late", "Overdue", late.tasks.length === 1 ? lateText(late.days) : `${late.tasks.length} tasks`, late) : "") +
    next.map(s => s.days === 0 ? block("today", "Today", `${s.left} left`, s) : s.days > 0
      ? block("", s.days === 1 ? "Tomorrow" : daysText(s.days), `${s.days === 1 ? "" : "to "}${dateWords(s.key).text}`, s)
      : block("", dateWords(s.key).text, "estimated", s)).join("")
  return `<div class="rd-hthin">${html ? html + `<a class="rd-see" href="calendar.html"><span>See it all on the road</span>${icon("next")}</a>`
    : `<p class="rd-line-note">Nothing left to do right now. Your next dates show up here.</p>`}</div>${wide}`
}

/** Which tasks the term numbers may count, so Home says what the road says:
    everything finished, and of the rest only what Road still shows as left
    or overdue (no nameless tasks, no long-gone estimates, nothing cleared). */
export function countable(d) {
  const work = splitWork({ tasks: [...d.shared, ...pinDailies(d.mine, d.done, d.today)], done: d.done, hidden: d.hidden, today: d.today, mode: pref("tas_overdue_mode", "tick") })
  const shown = new Set([...work.tasks, ...work.late].map(t => t.id))
  return t => !!d.done[t.id] || (t.type === "marker" ? hasName(t) : shown.has(t.id))
}

/** One dot per finished task, in the order they were finished. */
export function dotsHTML(rows, subjects) {
  const done = rows.filter(r => r.isDone).sort((a, b) => (a.doneAt || 0) - (b.doneAt || 0))
  if (!done.length) return ""
  const by = new Map()
  for (const r of done) { const n = subjectFor(r, subjects).hit?.name || r.subject; by.set(n, (by.get(n) || 0) + 1) }
  return `<div class="rd-only rd-dots"><p>${done.length} finished this term</p><div role="img" aria-label="${esc([...by].map(([n, c]) => `${n} ${c}`).join(", "))}">${
    done.map(r => `<i style="background:${esc(subjectFor(r, subjects).color || "#64748b")}"></i>`).join("")}</div></div>`
}

/** The three numbers at the top of Home, from tas-stats.js summarise(). */
export function termTop(s) {
  if (!on()) return
  const box = document.getElementById("rdNums")
  if (!box) return
  const items = [
    [s.done.points, "points cleared", ""],
    [s.done.count, s.done.count === 1 ? "task done" : "tasks done", s.open.count ? `${s.open.count} still open` : "nothing open"],
    [s.open.count, "still open", ""],   // its own number where there's room, else under "tasks done"
    [s.awards.current, "day streak", s.awards.longest ? `best ${s.awards.longest}` : ""],
  ]
  if (!box.querySelector("b")?.dataset.n) box.innerHTML = items.map(([, lab, sub]) => `<div><b data-n="1">0</b><span>${esc(lab)}</span>${sub ? `<small>${esc(sub)}</small>` : ""}</div>`).join("")
  box.children[1].querySelector("small").textContent = items[1][2]
  box.querySelectorAll("b").forEach((b, i) => countUp(b, Number(items[i][0]) || 0))
}

/** After the term is drawn: the next dates rise in. */
export function drawn() {
  if (!on()) return
  rise(document.querySelectorAll(".rd-hthin>*,.rd-hwide li"), "home-next")
}

/* The whole term: index.html's own section, tucked under one row. */
function openTerm(open, quiet) {
  const sec = document.getElementById("statsSection"), btn = document.getElementById("rdTermBtn")
  if (!sec || !btn || sec.classList.contains("rd-open") === open) return
  btn.setAttribute("aria-expanded", open)
  if (calm() || quiet) { sec.classList.toggle("rd-open", open); return }
  const from = sec.classList.contains("rd-open") ? sec.offsetHeight : 0
  sec.classList.add("rd-open")
  const to = open ? sec.scrollHeight : 0
  sec.style.overflow = "hidden"
  sec.getAnimations().forEach(a => a.cancel())
  const a = sec.animate([{ height: from + "px", opacity: open ? 0 : 1 }, { height: to + "px", opacity: open ? 1 : 0 }], { duration: open ? 420 : 300, easing: EASE })
  a.finished.then(() => { sec.style.overflow = ""; if (!open) sec.classList.remove("rd-open") }, () => {})
  if (open) fill(sec)
}
/* What is drawn inside fills in: bars grow, dots pop, rows rise. */
function fill(sec) {
  if (calm()) return
  const go = (sel, frames, step, ms = 420) => sec.querySelectorAll(sel).forEach((e, i) => e.animate(frames, { duration: ms, delay: 120 + Math.min(i, 30) * step, easing: EASE, fill: "backwards" }))
  go(".act-bar", [{ transform: "scaleY(0)" }, { transform: "none" }], 18)
  go(".subj-fill,.pun-seg", [{ transform: "scaleX(0)" }, { transform: "none" }], 60, 520)
  go(".rd-dots i", [{ transform: "scale(0)" }, { transform: "scale(1.3)", offset: .7 }, { transform: "none" }], 14, 320)
  go(".reading,.block,.rd-dots>p,.award", [{ opacity: 0, transform: "translateY(12px)" }, { opacity: 1, transform: "none" }], 50, 360)
}

/** The signed-in page. Built once; safe to call again. */
export function mountHome(user, { signOut, setDone, redraw }) {
  if (document.getElementById("rdHome")) return
  const first = (user.displayName || user.email || "").trim().split(/\s+/)[0]
  const page = document.createElement("div")
  page.id = "rdHome"; page.className = "rd-only"
  const bone = w => `<div><span class="rd-bone" style="width:${w}px;height:34px"></span><span class="rd-bone" style="width:80px;height:18px;margin-top:6px"></span></div>`
  page.innerHTML = `<header class="rd-hi"><h1>Hi, ${esc(first)}</h1>
      <button type="button" class="rd-ava" id="rdAva" aria-haspopup="dialog" aria-label="Your account, Archive and Settings">${esc(initials(first))}</button></header>
    <div id="rdNext" aria-live="polite"><span class="rd-bone" style="width:150px;height:28px;margin:18px 0 14px"></span><span class="rd-bone" style="height:58px"></span></div>
    <div id="rdNums" class="rd-nums">${bone(90) + bone(40) + bone(40)}</div>
    <button type="button" class="rd-term-btn" id="rdTermBtn" aria-expanded="false" aria-controls="statsSection"><span>Your whole term</span>${icon("down")}</button>
    <dialog class="rd-sheet" id="rdMe" aria-labelledby="rdMeT"><div class="rd-sheet-in">
      <div class="rd-sheet-h"><h2 id="rdMeT">You</h2><button class="rd-x" type="button" aria-label="Close">${icon("close")}</button></div>
      <div class="rd-opt line rd-me"><i>${icon("me")}</i><span><b>${esc(user.displayName || first)}</b><small>${esc(user.email || "")}</small><small id="rdRole"></small></span></div>
      <a class="rd-opt line" href="calendar.html?view=archive"><i>${icon("archive")}</i><span><b>Archive</b></span></a>
      <a class="rd-opt line" href="calendar.html?view=settings"><i>${icon("gear")}</i><span><b>Settings</b></span></a>
      <button type="button" class="rd-opt line" id="rdOut"><i>${icon("out")}</i><span><b>Log out</b></span></button>
    </div></dialog>`
  document.getElementById("statsSection").before(page)
  const me = popSheet(page.querySelector("#rdMe"), page.querySelector("#rdAva"))
  page.querySelector("#rdAva").onclick = me.open
  page.querySelector(".rd-x").onclick = me.shut
  page.querySelector("#rdOut").onclick = signOut
  page.querySelector("#rdTermBtn").onclick = () => openTerm(!document.getElementById("statsSection").classList.contains("rd-open"))
  // Ticking a row: it folds away at once, and comes back if it didn't save
  page.querySelector("#rdNext").addEventListener("change", async e => {
    const id = e.target.dataset.done
    if (!id) return
    const li = e.target.closest("li"), name = li.querySelector("b").textContent, saving = setDone(id, true)
    if (!calm()) await li.animate([{ height: li.offsetHeight + "px", opacity: 1 }, { height: li.offsetHeight + "px", opacity: 1, offset: .4 }, { height: 0, opacity: 0 }], { duration: 420, easing: EASE }).finished
    li.style.display = "none"
    const ok = await saving
    redraw()
    if (!ok) return say("Couldn't save that", { sub: "It's back the way it was.", icon: "alert" })
    say("Done", { sub: name, action: "Undo", onAction: async () => { const ok = await setDone(id, false); redraw(); if (!ok) say("Couldn't undo that", { sub: "Try again.", icon: "alert" }) } })
  })
  // A coin opens its task on the calendar, and the details grow from where the coin was
  page.querySelector("#rdNext").addEventListener("click", e => {
    const c = e.target.closest(".rd-coin,.rd-hrow")
    if (c) try { sessionStorage.setItem("tas_road_from", JSON.stringify({ ...rectOf(c.querySelector("svg") || c), t: Date.now() })) } catch (err) {}
  })
}
/** Their Class picture, or their initials on their Class colour. */
export function setFace(p) {
  const el = document.getElementById("rdAva")
  if (!el || !p) return
  el.classList.add("own"); el.style.background = p.color
  if (p.pic) { const i = new Image(); i.alt = ""; i.src = p.pic; el.replaceChildren(i) } else el.textContent = initials(p.name)
}
export function setRole(isMod) {
  const el = document.getElementById("rdRole")
  if (el) el.textContent = isMod ? "Moderator" : "Student. Moderators come from the Academic Department; ask Non for access."
}
export function unmountHome() { document.getElementById("rdHome")?.remove(); document.getElementById("statsSection")?.classList.remove("rd-open") }
