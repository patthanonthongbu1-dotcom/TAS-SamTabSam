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
import { calm, EASE } from "./tas-road-motion.js"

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
export function dueHTML({ chips, cur, hint, link, offer }) {
  const hit = chips.findIndex(c => c[1] === cur)
  return `<div class="rd-dues" role="group" aria-label="Due date">${chips.map(([label, v], i) => `<button type="button" data-rd="due" data-v="${v}" aria-pressed="${i === hit}">${esc(label)}</button>`).join("")}<label class="${cur && hit < 0 ? "on" : ""}">${icon("grid")}<span>${cur && hit < 0 ? dayName(cur) : "Pick"}</span><input type="date" class="rd-pick" value="${esc(cur)}" aria-label="Pick a due date"></label></div>
  ${hint ? `<p class="rd-hint">${esc(hint)}</p>` : ""}
  ${link ? `<p class="rd-link"><span>Linked to <b>${esc(link)}</b> on the calendar. Changes here change it for the class too.</span><button type="button" data-rd="unlink">Unlink</button></p>` : ""}
  ${offer ? `<p class="rd-link"><span>Already on the calendar: <b>${esc(offer.name)}</b>, ${dayName(offer.end)}</span><button type="button" data-rd="use" data-id="${esc(offer.id)}">Use it</button></p>` : ""}`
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
export const boxCoin = (s, all) => `<i class="rd-hw-c2 rd-only">${coin(s, all, 42)}</i>`
