/* ─────────────────────────────────────────────────────────────
   Class inside the calendar: "I'm on this" and the questions on a class
   task, and the small number on a task with something new in Class.

   Road draws them right in the task's details. The other themes get one
   "Questions" button there that opens the same thing on class.html.
   Road's Today also says who is on each homework right now.
   Someone who never joined costs no reads: only the button is there.
   ───────────────────────────────────────────────────────────── */
import * as S from "./tas-class-store.js"
import { taskSection, setPeople, setSubjects, readSeen, everyone, person, face, trying, I } from "./tas-class-ui.js"
import { isNew, onByTask, namesOf, helpOf } from "./tas-class-state.js"
import { say } from "./tas-road-toast.js"
import { esc } from "./tas-road-parts.js"
import { on, deps } from "./tas-road-ui.js"

let ready = null       // resolves to: is this person in Class?
let peopleIn = null    // resolves once the names are here
let news = new Map()   // task id → how many posts moved since this device last looked
let section = null, shown = null, closing = 0
const by = id => document.getElementById(id)
const go = url => { location.href = url }

export const newsOf = id => news.get(id) || 0

/** Called once the calendar knows who this is and whether they moderate. */
export function startClass(db, user, mod) {
  S.setClass(db, user, mod)
  let joined = mod
  try { joined ||= localStorage.getItem("tas_class_member") === user.uid } catch (e) {}
  ready = joined ? S.isIn().catch(() => false) : Promise.resolve(false)
  ready.then(async yes => {
    if (!yes) return
    const seen = readSeen(), fresh = (await S.movedSince(seen.at)).filter(p => isNew(p, seen))
    for (const p of fresh) if (p.task) news.set(p.task, newsOf(p.task) + 1)
    document.querySelector(".rdn-tab[data-key=class]")?.toggleAttribute("data-news", fresh.length > 0)
    if (news.size && on()) deps().redraw()
  }).catch(e => console.warn("Class:", e.code || e))
}
/** The names, once per visit. They keep themselves fresh. */
function needPeople() {
  return peopleIn ||= new Promise(r => S.watchPeople(m => { setPeople(m); r(); section?.redraw(); fillOn() }, () => r()))
}

/* ── Today: who is on the same homework ──
   Listens only while Today is on the screen, and only for people in Class. */
let nowList = null, stopOn = null, starting = false
/** The line under one homework in Today. Empty, and unseen, while nobody is on it. */
export const onRow = t => {
  if (!ready || t._personal || t.type === "marker") return ""
  startOn()
  return `<div class="cl cl-today" data-on="${esc(t.id)}">${onInside(t.id)}</div>`
}
function onInside(id) {
  const me = S.myUid(), rows = nowList && onByTask(nowList, everyone(), me).get(id)
  if (!rows) return ""
  const mine = rows[0].id === me, help = helpOf(rows, everyone(), me)
  return `<button type="button" class="cl-tw" onclick="showDetail(event,'${esc(id)}')"><span class="cl-stack">${rows.filter(x => person(x.id)).slice(0, 3).map(x => face(person(x.id), "xs")).join("")}</span><span><span>${esc(namesOf(rows, everyone(), me))}</span>${help ? `<small>${esc(help)}</small>` : ""}</span></button>
    <button type="button" class="cl-on" data-onit aria-pressed="${mine}">${mine ? I.check + "On it" : "I'm on this"}</button>`
}
function fillOn() {
  const all = document.querySelectorAll("[data-on]")
  if (!all.length) return void stopOn?.()   // Today was closed
  for (const el of all) {
    const html = onInside(el.dataset.on), held = el.contains(document.activeElement) && document.activeElement.hasAttribute("data-onit")
    if (el.was === html) continue
    el.was = html; el.innerHTML = html
    if (held) el.querySelector("[data-onit]")?.focus({ preventScroll: true })
  }
}
async function startOn() {
  if (stopOn || starting) return
  starting = true
  const yes = await ready
  if (yes) await needPeople()
  starting = false
  if (!yes || stopOn || !document.querySelector("[data-on]")) return
  const off = S.watchNow(l => { nowList = l; fillOn() }), tick = setInterval(fillOn, 6e4)   // notes run out by themselves
  stopOn = () => { off(); clearInterval(tick); stopOn = null; nowList = null }
}
if (typeof document !== "undefined") document.addEventListener("click", async e => {
  const b = e.target.closest?.("[data-onit]")
  if (!b) return
  const t = deps().task(b.closest("[data-on]").dataset.on)
  if (b.getAttribute("aria-pressed") === "true") trying(b, S.stopNow)
  else if (t && await trying(b, () => S.goOn(t))) say("You're on it", { sub: "Clears by itself in an hour.", icon: "me" })
})

const stop = () => { section?.stop(); section = null; shown = null; by("rdClass").innerHTML = "" }

/** A task's details opened. Your own tasks and estimates of nothing have no Class part. */
export async function showClass(t) {
  clearTimeout(closing)
  const ok = !!ready && !t._personal, link = by("dp-class")
  link.style.display = ok ? "" : "none"
  link.href = "class.html?task=" + encodeURIComponent(t.id)
  if (section && shown === t.id && on()) return
  stop()
  if (!ok || !on()) return
  shown = t.id
  const box = by("rdClass"), here = () => shown === t.id
  const yes = await ready
  if (!here()) return
  if (!yes) { box.innerHTML = `<a class="cl-ask" href="${link.href}">${I.chat}<span>Ask the class about this</span>${I.next}</a>`; return }
  setSubjects(deps().subjects())
  await needPeople()
  if (!here()) return
  section = taskSection(box, t, { go, few: true })
  if (news.delete(t.id)) document.querySelectorAll(`[data-news-of="${CSS.escape(t.id)}"]`).forEach(e => e.remove())
}
/** Closed: stop listening once it has slid away. */
export const hideClass = () => { clearTimeout(closing); closing = setTimeout(stop, 500) }
