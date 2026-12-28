/* ─────────────────────────────────────────────────────────────
   Road's task details. calendar.html fills the sheet and owns every
   button in it; this adds what only Road shows: the coin, the days left
   as one big number, "Done a step", and the button that tucks the small
   print away. tas-road.css puts it all in order.
   ───────────────────────────────────────────────────────────── */
import { icon, esc } from "./tas-road-parts.js"
import { bigDue } from "./tas-road-state.js"
import { on, deps, coin, endOf, watchDetail } from "./tas-road-ui.js"

let shown = null   // the task it was last drawn for
const by = id => document.getElementById(id)

function build() {
  document.querySelector("#detailPopup .detail-header").insertAdjacentHTML("afterbegin", `<span id="rdDpCoin" class="rd-only"></span>`)
  by("dp-mark-done").insertAdjacentHTML("beforebegin", `<button type="button" id="rdStep" class="rd-only rd-btn" onclick="tasRoadStep()">Done a step</button>`)
  by("dp-note-section").insertAdjacentHTML("beforeend", `<button type="button" id="rdNoteAll" class="rd-only rd-text" hidden>Read all</button>`)
  by("dp-days").insertAdjacentHTML("beforebegin", `<div id="rdDue" class="rd-only"></div>`)
  by("dp-dates").insertAdjacentHTML("beforebegin", `<button type="button" id="rdFine" class="rd-only" aria-controls="dp-pts-row dp-dates"><span></span>${icon("down")}</button>`)
  document.body.insertAdjacentHTML("beforeend", `<div id="rdScrim" class="rd-only" onclick="closeDetail()"></div>`)
  by("rdFine").onclick = () => fine(!by("detailPopup").classList.contains("rd-fine"))
  by("rdNoteAll").onclick = () => { by("dp-note").classList.remove("cut"); by("rdNoteAll").hidden = true }
  watchDetail()
}
/** Difficulty, dates, who posted it and the calendar links: shown or tucked away. */
function fine(open) {
  by("detailPopup").classList.toggle("rd-fine", open)
  by("rdFine").setAttribute("aria-expanded", open)
  by("rdFine").querySelector("span").textContent = open ? "Less" : "More details"
}

/** Drawn when a task opens, and again whenever its progress moves. */
export function detail(t) {
  if (!on() || !t) return
  if (!by("rdDpCoin")) build()
  const popup = by("detailPopup"), D = deps(), marker = t.type === "marker", done = !marker && D.isDone(t.id)
  by("rdDpCoin").innerHTML = coin(t, 52)
  // An event for the whole class has no subject, so no dot before its kind
  const first = by("dp-subject").firstChild
  if (first?.nodeType === 3 && /^\s*·\s*$/.test(first.data)) first.remove()

  const d = bigDue(endOf(t), D.today(), { marker, done, guess: t.type === "prediction" })
  by("rdDue").innerHTML = d ? `<b class="${d.tone}">${esc(d.big)}</b><span>${esc(d.date)}</span>` : ""
  by("rdDue").hidden = !d

  const p = D.progress(t.id), more = !marker && !done && p && p.mode !== "percent" && p.value < p.total
  by("rdStep").hidden = !more
  popup.classList.toggle("rd-steps", !!more)

  // Another task, or the same one opened again, starts tidy
  if (shown === t.id && popup.classList.contains("open")) return
  shown = t.id
  fine(false)
  const note = by("dp-note")
  note.classList.add("cut")
  by("rdNoteAll").hidden = true
  // Only a note that really is cut short gets the button. Measured once it is on the page.
  requestAnimationFrame(() => {
    const cut = note.scrollHeight > note.clientHeight + 4
    note.classList.toggle("cut", cut)
    by("rdNoteAll").hidden = !cut
  })
}
if (typeof window !== "undefined") window.tasRoadStep = () => {
  const D = deps(), id = D.detailId(), p = id && D.progress(id)
  if (p && p.value < p.total) D.saveProgress(id, { ...p, value: p.value + 1 })
}
