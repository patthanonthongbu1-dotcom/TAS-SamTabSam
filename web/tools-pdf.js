/* ─────────────────────────────────────────────────────────────
   Photos to PDF: pick photos, put them in order, save one file.
   Everything happens on the device. Each photo is shrunk as it comes in,
   so forty of them still fit in a phone's memory; the page sizes and the
   file name are worked out in tools-state.js.
   ───────────────────────────────────────────────────────────── */
import { initShell, icon, toast, download } from "./tools-shell.js"
import { icon as road } from "./tas-road-parts.js"
import { pageFor, moved, pdfName } from "./tools-state.js"

const MAX = 60, SIDE = 2000, QUALITY = .82   // 2000px down an A4 page is sharp enough to print
const $ = id => document.getElementById(id)
let photos = []      // { id, blob, turn: 0-3 quarter turns, thumb }
let size = "a4", seq = 0, busy = "", made = null

await initShell({ title: "Photos to PDF", active: "pdf" })

/* ── Photos ── */
// createImageBitmap keeps a phone photo the right way up; the <img> way is for older Safari
async function decode(blob) {
  try { return await createImageBitmap(blob, { imageOrientation: "from-image" }) } catch (e) {}
  const url = URL.createObjectURL(blob)
  try { const im = new Image(); im.src = url; await im.decode(); return im } finally { URL.revokeObjectURL(url) }
}
async function drawn(blob, side, turn = 0) {
  const src = await decode(blob), w0 = src.naturalWidth || src.width, h0 = src.naturalHeight || src.height
  const k = Math.min(1, side / Math.max(w0, h0)), w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k))
  const c = document.createElement("canvas"), x = c.getContext("2d")
  c.width = turn % 2 ? h : w; c.height = turn % 2 ? w : h
  x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height)   // a see-through PNG would turn black
  x.translate(c.width / 2, c.height / 2); x.rotate(turn * Math.PI / 2)
  x.drawImage(src, -w / 2, -h / 2, w, h)
  src.close?.()
  return c
}
const jpeg = (c, q) => new Promise((ok, no) => c.toBlob(b => { c.width = c.height = 0; b ? ok(b) : no(new Error("encode")) }, "image/jpeg", q))
const thumb = async p => {
  const url = URL.createObjectURL(await jpeg(await drawn(p.blob, 420, p.turn), .75))
  if (p.thumb) URL.revokeObjectURL(p.thumb)
  p.thumb = url
}

async function add(files) {
  const list = [...files], room = MAX - photos.length
  if (!list.length || busy) return
  let bad = 0
  for (const [i, f] of list.slice(0, room).entries()) {
    setBusy(`Adding ${i + 1} of ${Math.min(list.length, room)}`)
    try { const p = { id: ++seq, turn: 0, blob: await jpeg(await drawn(f, SIDE), QUALITY) }; await thumb(p); photos.push(p) } catch (e) { bad++ }
  }
  changed()
  if (bad) toast(`Couldn't open ${bad === 1 ? "1 photo" : bad + " photos"}. Try a JPEG or PNG.`, { error: true })
  else if (list.length > room) toast(`${MAX} photos is the most for one PDF, so ${list.length - room} were left out.`, { error: true })
}

/* ── The page ── */
function setBusy(words) { busy = words; status() }
/** The photos, their order or the settings changed, so a saved file is out of date. */
function changed() { made = null; busy = ""; draw() }
function status() {
  const n = photos.length, mb = photos.reduce((t, p) => t + p.blob.size, 0) / 1048576
  $("ppSave").innerHTML = `${icon("download", 16)} Save PDF, ${n} ${n === 1 ? "page" : "pages"}`
  $("ppSave").disabled = !!busy
  $("ppList").inert = !!busy
  $("ppHint").textContent = busy || "You can pick many at once"
  $("ppInfo").textContent = busy || `About ${mb < .1 ? "0.1" : mb.toFixed(1)} MB`
  $("ppShare").hidden = !!busy || !made || !navigator.canShare?.({ files: [made] })
}
function draw() {
  const n = photos.length
  $("ppDrop").hidden = n > 0; $("ppWork").hidden = !n
  $("ppList").innerHTML = photos.map((p, i) => `<li data-id="${p.id}"><span class="pp-ph"><img src="${p.thumb}" alt="Page ${i + 1}" draggable="false"></span><span class="pp-n" aria-hidden="true">${i + 1}</span>
      <button type="button" class="pp-x" data-do="off" aria-label="Remove page ${i + 1}"><i>${road("close")}</i></button>
      <div class="pp-b"><button type="button" class="pp-g" aria-label="Move page ${i + 1} of ${n}. Drag it, or use the arrow keys">${road("grip")}</button><button type="button" data-do="turn" aria-label="Turn page ${i + 1}">${icon("refresh", 20)}</button></div></li>`).join("") +
    (n < MAX ? `<li><label class="pp-add"><input type="file" accept="image/*" multiple aria-label="Add photos">${icon("plus", 26)}Add photos</label></li>` : "")
  status()
}
const at = id => photos.findIndex(p => p.id === +id)
const focusOn = (id, what) => $("ppList").querySelector(`[data-id="${id}"] ${what}`)?.focus({ preventScroll: true })

$("ppList").addEventListener("click", async e => {
  const b = e.target.closest("[data-do]")
  if (!b || busy) return
  const id = b.closest("li").dataset.id, i = at(id), p = photos[i]
  if (b.dataset.do === "off") {
    photos.splice(i, 1); changed()
    if (photos.length) focusOn(photos[Math.min(i, photos.length - 1)].id, ".pp-x"); else $("ppDrop").querySelector("input").focus()
    toast("Photo removed", { action: "Undo", onAction: () => { if (!busy && photos.length < MAX) { photos.splice(Math.min(i, photos.length), 0, p); changed() } } })
  } else {
    p.turn = (p.turn + 1) % 4
    setBusy("Turning it")
    try { await thumb(p) } catch (x) { p.turn = (p.turn + 3) % 4; toast("Couldn't turn that one", { error: true }) }
    changed(); focusOn(id, "[data-do=turn]")
  }
})

/* Moving: hold the grip and drag, or arrow keys on it */
$("ppList").addEventListener("keydown", e => {
  const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key], g = e.target.closest(".pp-g")
  if (!g || !step) return
  e.preventDefault()
  const id = g.closest("li").dataset.id
  photos = moved(photos, at(id), at(id) + step); changed(); focusOn(id, ".pp-g")
})
$("ppList").addEventListener("pointerdown", e => {
  const g = e.target.closest(".pp-g"), li = g?.closest("li"), list = $("ppList")
  if (!g || e.button > 0 || busy) return
  e.preventDefault(); g.focus({ preventScroll: true })
  let x0 = e.clientX, y0 = e.clientY, last = e, raf = 0
  list.setPointerCapture(e.pointerId); li.classList.add("held")
  const place = () => {
    li.style.transform = ""
    const over = [...list.querySelectorAll("li[data-id]")].find(r => { const b = r.getBoundingClientRect(); return r !== li && last.clientX > b.left && last.clientX < b.right && last.clientY > b.top && last.clientY < b.bottom })
    if (over) {
      const was = li.getBoundingClientRect()
      list.insertBefore(li, li.compareDocumentPosition(over) & 4 ? over.nextSibling : over)
      const now = li.getBoundingClientRect(); x0 += now.left - was.left; y0 += now.top - was.top
      list.querySelectorAll("li[data-id] .pp-n").forEach((n, i) => { n.textContent = i + 1 })
    }
    li.style.transform = `translate(${last.clientX - x0}px,${last.clientY - y0}px)`
  }
  // Near the top or bottom of the screen, the page moves along with the finger
  const roll = () => {
    const d = last.clientY < 80 ? -9 : last.clientY > innerHeight - 130 ? 9 : 0, y = scrollY
    if (d) { scrollBy({ top: d, behavior: "instant" }); y0 -= scrollY - y; if (scrollY !== y) place() }
    raf = requestAnimationFrame(roll)
  }
  const move = ev => { last = ev; place() }
  const end = () => {
    cancelAnimationFrame(raf)
    list.removeEventListener("pointermove", move)
    for (const n of ["pointerup", "pointercancel"]) list.removeEventListener(n, end)
    const ids = [...list.querySelectorAll("li[data-id]")].map(r => +r.dataset.id), same = ids.every((id, i) => photos[i].id === id)
    li.classList.remove("held"); li.style.transform = ""
    if (!same) { photos = ids.map(id => photos[at(id)]); changed(); focusOn(li.dataset.id, ".pp-g") }
  }
  list.addEventListener("pointermove", move)
  for (const n of ["pointerup", "pointercancel"]) list.addEventListener(n, end)
  raf = requestAnimationFrame(roll)
})

/* Picking, dropping and pasting photos */
document.querySelector(".page").addEventListener("change", e => {
  if (e.target.type !== "file") return
  const files = [...e.target.files]
  e.target.value = ""   // so the same photo can be picked again
  add(files)
})
const over = yes => document.querySelectorAll(".drop,.pp-add").forEach(z => z.classList.toggle("over", yes))
const hasFiles = e => [...(e.dataTransfer?.types || [])].includes("Files")
addEventListener("dragover", e => { if (hasFiles(e)) { e.preventDefault(); over(true) } })
addEventListener("dragleave", e => { if (!e.relatedTarget) over(false) })
addEventListener("drop", e => { if (hasFiles(e)) { e.preventDefault(); over(false); add([...e.dataTransfer.files].filter(f => !f.type || f.type.startsWith("image/"))) } })
addEventListener("paste", e => { const f = [...(e.clipboardData?.files || [])].filter(x => x.type.startsWith("image/")); if (f.length) add(f) })

$("ppSize").addEventListener("click", e => {
  const b = e.target.closest("[data-v]")
  if (!b || busy || b.dataset.v === size) return
  size = b.dataset.v
  $("ppSize").querySelectorAll("button").forEach(x => { x.classList.toggle("active", x === b); x.setAttribute("aria-pressed", x === b) })
  made = null; status()
})
$("ppName").addEventListener("input", () => { if (made) { made = null; status() } })

/* ── Saving ── */
async function build() {
  const { PDFDocument } = await import("https://esm.sh/pdf-lib@1.17.1")
  const pdf = await PDFDocument.create()
  for (const [i, p] of photos.entries()) {
    setBusy(`Page ${i + 1} of ${photos.length}`)
    const blob = p.turn ? await jpeg(await drawn(p.blob, SIDE, p.turn), .9) : p.blob
    const img = await pdf.embedJpg(await blob.arrayBuffer()), f = pageFor(img.width, img.height, size)
    pdf.addPage(f.page).drawImage(img, { x: f.x, y: f.y, width: f.w, height: f.h })
  }
  return new File([await pdf.save()], pdfName($("ppName").value), { type: "application/pdf" })
}
$("ppSave").onclick = async () => {
  if (busy || !photos.length) return
  try {
    setBusy("Making the PDF")
    const file = made || await build()
    download(file, file.name); made = file
    toast("PDF saved")
  } catch (e) {
    console.warn("PDF failed:", e)
    toast(navigator.onLine === false ? "You're offline. Connect once so the PDF maker can load." : "Couldn't make the PDF. Try again.", { error: true })
  }
  setBusy("")
  $("ppSave").focus({ preventScroll: true })
}
$("ppShare").onclick = () => made && navigator.share({ files: [made] }).catch(e => { if (e.name !== "AbortError") toast("Couldn't share it", { error: true }) })
draw()
