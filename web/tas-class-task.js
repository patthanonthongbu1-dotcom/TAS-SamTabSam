/* ─────────────────────────────────────────────────────────────
   Class inside the calendar: "I'm on this" and the questions on a class
   task, and the small number on a task with something new in Class.

   Road draws them right in the task's details. The other themes get one
   "Questions" button there that opens the same thing on class.html.
   Someone who never joined costs no reads: only the button is there.
   ───────────────────────────────────────────────────────────── */
import * as S from "./tas-class-store.js"
import { taskSection, setPeople, setSubjects, readSeen, I } from "./tas-class-ui.js"
import { isNew } from "./tas-class-state.js"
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
  let first
  peopleIn ||= new Promise(r => { first = r; S.watchPeople(m => { setPeople(m); first(); section?.redraw() }, () => first()) })
  await peopleIn
  if (!here()) return
  section = taskSection(box, t, { go, few: true })
  if (news.delete(t.id)) document.querySelectorAll(`[data-news-of="${CSS.escape(t.id)}"]`).forEach(e => e.remove())
}
/** Closed: stop listening once it has slid away. */
export const hideClass = () => { clearTimeout(closing); closing = setTimeout(stop, 500) }
