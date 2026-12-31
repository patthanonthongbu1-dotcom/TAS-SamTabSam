/* ─────────────────────────────────────────────────────────────
   Road's Format page: Back and help on top. The form, the preview and
   Share stay on one page, in announce.html's own order.
   ───────────────────────────────────────────────────────────── */
import { icon } from "./tas-road-parts.js"
import { readBack } from "./tas-road-nav.js"

export function mountFormat({ help }) {
  const main = document.getElementById("mainContent")
  if (!main || document.getElementById("rdFmt")) return
  const bar = document.createElement("div")
  bar.id = "rdFmt"; bar.className = "rd-only"
  bar.innerHTML = `<div class="rd-fmt-top"><a href="${readBack()}">${icon("prev")}Back</a><button type="button" class="rd-x" aria-label="How it works">${icon("help")}</button></div>
    <h1>Homework card</h1>`
  main.prepend(bar)
  bar.querySelector(".rd-x").onclick = help
}
