/* ─────────────────────────────────────────────────────────────
   Road's Format page: Back, and the form split into Write and Card.

   announce.html keeps every field, button and rule it had. This only adds
   the bar on top; tas-road.css shows one half of the form at a time.
   ───────────────────────────────────────────────────────────── */
import { icon } from "./tas-road-parts.js"
import { readBack } from "./tas-road-nav.js"
import { dateWords } from "./tas-road-state.js"

export function mountFormat({ help }) {
  const main = document.getElementById("mainContent")
  if (!main || document.getElementById("rdFmt")) return
  const bar = document.createElement("div")
  bar.id = "rdFmt"; bar.className = "rd-only"
  bar.innerHTML = `<div class="rd-fmt-top"><a href="${readBack()}">${icon("prev")}Back</a><button type="button" class="rd-x" aria-label="How it works">${icon("help")}</button></div>
    <div class="rd-big-tabs" role="group" aria-label="Homework card"><button type="button" data-v="write">Write</button><button type="button" data-v="card">Card</button><span></span></div>`
  main.prepend(bar)
  const see = document.createElement("button")
  see.type = "button"; see.id = "rdSee"; see.className = "rd-only rd-btn"; see.textContent = "See the card"
  document.getElementById("addSectionBtn").after(see)

  const show = (v, top = true) => {
    main.dataset.rd = v
    bar.querySelectorAll("[data-v]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === v)))
    // The preview is fitted to its box, which had no width while it was hidden
    if (v === "card") document.querySelector(".pv-btn.active")?.click()
    if (top) scrollTo(0, 0)
  }
  bar.querySelectorAll("[data-v]").forEach(b => { b.onclick = () => show(b.dataset.v) })
  bar.querySelector(".rd-x").onclick = help
  see.onclick = () => { show("card"); document.querySelector('.pv-btn[data-mode="card"]').click() }

  const date = document.getElementById("fmtDate"), out = bar.querySelector(".rd-big-tabs span")
  const words = () => { const w = date.value && dateWords(date.value); out.textContent = w ? `${w.wd} ${w.num} ${w.mo}` : "" }
  date.addEventListener("input", words); date.addEventListener("change", words); words()
  show("write", false)
}
