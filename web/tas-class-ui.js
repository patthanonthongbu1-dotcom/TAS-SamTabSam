/* ─────────────────────────────────────────────────────────────
   Class: the pieces both places draw. class.html is the whole feed;
   on a task's details in the calendar (Road only) it is "I'm on this" and
   that task's questions. Styles are in tas-class.css, all under .cl.
   ───────────────────────────────────────────────────────────── */
import { esc, icon, coinSVG, artOf, subjectFor } from "./tas-road-parts.js"
import { popSheet, calm } from "./tas-road-motion.js"
import { daysBetween, daysText, lateText } from "./tas-road-state.js"
import { say } from "./tas-road-toast.js"
import { flag } from "./tas-road-ui.js"
import * as Subj from "./tas-subjects.js"
import * as S from "./tas-class-store.js"
import { MAX_TEXT, initials, stateOf, ms, ago, repliesWord, isNew, sawPost, onNow, newest } from "./tas-class-state.js"

const own = d => `<svg class="rd-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`
export const I = {
  chat: own(`<path d="M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v8.5A1.5 1.5 0 0 1 19 17h-7l-4.5 3.5V17H5a1.5 1.5 0 0 1-1.5-1.5V7A1.5 1.5 0 0 1 5 5.5z"/>`),
  photo: own(`<rect x="4" y="5" width="16" height="14" rx="3"/><path d="M5 17l5-5 4 4 2-2 4 4M15.5 9.5h.01"/>`),
  shield: own(`<path d="M12 3.5l7 2.5v5.5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"/>`),
  people: own(`<circle cx="9" cy="9" r="3.3"/><path d="M3 19.5c.5-3.5 2.8-5.2 6-5.2s5.5 1.7 6 5.2M15.5 6a3 3 0 0 1 0 6M17.5 14.8c2 .6 3.2 2.2 3.5 4.7"/>`),
  back: icon("prev"), send: own(`<path d="M5 12h13M12 5.5l6.5 6.5-6.5 6.5"/>`),
  work: icon("edit"), help: own(`<path d="M9 9.2a3 3 0 1 1 4.3 2.7c-.9.5-1.3 1-1.3 2.1M12 17.5h.01"/>`), rest: own(`<path d="M5 8h11v5.5a4.5 4.5 0 0 1-4.5 4.5h-2A4.5 4.5 0 0 1 5 13.5zM16 9.500h1.500a2.300 2.300 0 0 1 0 4.600H16M8.500 3.500V5M12.500 3.500V5"/>`),
  down: icon("down"), grip: icon("grip"), none: own(`<path d="M7 12h10"/>`),
  more: icon("more"), plus: icon("plus"), close: icon("close"), hide: icon("me"), flag: icon("flag"), check: icon("check"), next: icon("next"), bin: icon("bin"), fresh: icon("undo"),
}

let subjects = Subj.listOrTimetable([]), people = new Map()
export const setSubjects = l => { subjects = Subj.listOrTimetable(l) }
export const subjectList = () => subjects
export const setPeople = m => { people = m }
export const person = uid => people.get(uid)
export const everyone = () => people

export const coin = (t, size = 28) => coinSVG({ color: subjectFor(t, subjects).color || "#4E5975", art: artOf(t, subjects), size })
export const face = (p, cls = "", tag = "span", attr = "") => p
  ? `<${tag} class="cl-av ${cls}" style="--c:${esc(p.color)}" ${attr}>${p.pic ? `<img src="${esc(p.pic)}" alt="">` : `<b>${esc(initials(p.name))}</b>`}</${tag}>`
  : `<${tag} class="cl-av ${cls}" ${attr}>${I.hide}</${tag}>`
/** The same, with a small badge for what they're up to. on: their row in classNow. */
export const faceOn = (p, on, cls = "") => `<span class="cl-fon">${face(p, cls)}${on ? `<i class="cl-st ${stateOf(on)}">${I[stateOf(on)]}</i>` : ""}</span>`
const taskOf = x => ({ id: x.task, name: x.taskName, subject: x.subject })

/** Links in what people write open in a new tab; everything else is only text. */
export const words = s => esc(s).replace(/https?:\/\/[^\s<]+[^\s<.,!?)]/g, u => `<a href="${u}" target="_blank" rel="noopener noreferrer nofollow">${u}</a>`)

/** One post or reply. o: { open: it's its own page, task: false hides the task, seen, reply } */
export function postHTML(p, o = {}) {
  const who = p.hid ? null : person(p.uid), left = !p.hid && !who
  const name = who ? esc(who.name) : left ? "Left Class" : "Someone", mine = p.uid === S.myUid(), key = `data-id="${esc(p.id)}"`
  const isNewer = o.seen && !mine && isNew(p, o.seen)
  return `<article class="cl-post" ${key}>
    ${who ? face(who, "", "button", `type="button" data-do="person" data-uid="${esc(p.uid)}" aria-label="${name}'s posts"`) : face(null)}
    <div class="cl-b"><div class="cl-who"><b>${name}</b>${who?.mod ? `<span class="cl-mod">Moderator</span>` : ""}<small>${ago(ms(p.at))}</small>${isNewer ? `<i class="cl-new" role="img" aria-label="New"></i>` : ""}</div>
      <p class="cl-tx">${words(p.text)}</p>
      ${p.photo ? `<button type="button" class="cl-ph" data-do="photo" data-photo="${esc(p.id)}" aria-label="Open the photo"></button>` : ""}
      ${p.task && o.task !== false ? `<button type="button" class="cl-task" data-do="task" data-task="${esc(p.task)}">${coin(taskOf(p))}<span>${esc(p.taskName)}</span></button>` : ""}
      <div class="cl-act">${o.open || o.reply ? "" : `<button type="button" data-do="open" class="${isNewer ? "hot" : ""}">${I.chat}${repliesWord(p.kind, p.n)}</button>`}
        <button type="button" class="end" data-do="menu" aria-label="More about this">${I.more}</button></div></div></article>`
}

/* Photos are fetched when they come near the screen, once each */
const near = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(list => list.forEach(async e => {
  if (!e.isIntersecting) return
  near.unobserve(e.target)
  const p = await S.photoOf(e.target.dataset.photo)
  if (p) e.target.innerHTML = `<img src="${esc(p.src)}" alt="Photo in the post">`
  else e.target.textContent = "Couldn't load the photo."
}), { rootMargin: "300px" })
export const wakePhotos = root => root.querySelectorAll(".cl-ph:empty").forEach(e => near.observe(e))

/* ── Seen: what this device has looked at ── */
const seenKey = () => "tas_class_seen_" + S.myUid()
export function readSeen() {
  try { const s = JSON.parse(localStorage.getItem(seenKey())); if (s && s.at) return s } catch (e) {}
  const s = { at: Date.now(), posts: {} }   // the first visit starts clean, not with everything new
  writeSeen(s)
  return s
}
export function writeSeen(s) { try { localStorage.setItem(seenKey(), JSON.stringify(s)) } catch (e) {} }
/** This post was just looked at, or just written. saw.now: the same, for the page that's open. */
export function saw(id) {
  const t = Date.now() + 5000   // the server's clock may be a little ahead
  saw.now[id] = t
  writeSeen(sawPost(readSeen(), id, t))
}
saw.now = {}

/* ── Sheets ── */
let count = 0
export function sheet(title, html, from) {
  const d = document.createElement("dialog"), id = "clT" + ++count
  d.className = "rd-sheet cl-sheet cl"
  d.setAttribute("aria-labelledby", id)
  d.innerHTML = `<div class="rd-sheet-in"><div class="rd-sheet-h"><h2 id="${id}">${esc(title)}</h2><button type="button" class="rd-x" aria-label="Close">${I.close}</button></div>${html}</div>`
  document.body.append(d)
  const pop = popSheet(d, from?.isConnected ? from : null)
  d.querySelector(".rd-x").onclick = pop.shut
  d.addEventListener("keydown", e => { if (e.key === "Escape") e.stopPropagation() })   // only the sheet closes, not the task under it
  d.addEventListener("close", () => { d.remove(); from?.isConnected && from.focus({ preventScroll: true }) })
  pop.open()
  return { el: d, shut: pop.shut, $: s => d.querySelector(s) }
}
export const line = (ic, title, sub = "", attr = "", end = "") => `<button type="button" class="rd-opt line" ${attr}><i>${ic}</i><span><b>${esc(title)}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</span>${end}</button>`

/** Runs a save with its button held; says what went wrong and never pretends it worked. */
export async function trying(btn, job, bad = "That didn't save. Try again.") {
  if (btn?.disabled) return false
  if (btn) btn.disabled = true
  try {
    if (navigator.onLine === false) throw Object.assign(new Error("offline"), { code: "offline" })
    await job(); return true
  } catch (e) {
    console.warn("Class:", e.code || e)
    say(e.code === "offline" ? "You're offline" : bad, { sub: e.code === "offline" ? "Nothing was sent. Try again when you're back." : "", icon: "alert" })
    return false
  } finally { if (btn) btn.disabled = false }
}

/** Shrinks a picked photo until it fits. Drawing it again also drops where it was taken.
    face: cut square from the middle, small enough for everyone to load everyone's. */
export async function shrink(file, face) {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image(); img.src = url; await img.decode()
    if (face) for (const q of [.75, .55, .35]) {
      const m = Math.min(img.naturalWidth, img.naturalHeight), c = document.createElement("canvas"); c.width = c.height = 128
      const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, 128, 128); x.imageSmoothingQuality = "high"
      x.drawImage(img, (img.naturalWidth - m) / 2, (img.naturalHeight - m) / 2, m, m, 0, 0, 128, 128)
      const src = c.toDataURL("image/jpeg", q)
      if (src.length <= 15900) return { src }
    }
    for (const [side, q] of [[900, .72], [900, .5], [640, .6], [480, .5]]) {
      const k = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement("canvas")
      c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k))
      const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height)
      const src = c.toDataURL("image/jpeg", q)
      if (src.length <= 390000) return { src, w: c.width, h: c.height }
    }
    throw new Error("too big")
  } finally { URL.revokeObjectURL(url) }
}

/* ── Our own dropdown ──
   A button that opens its list right under itself. options: [{ value, name, sub, icon }].
   It works with arrows, Enter and Esc, like the phone's own would. */
let lists = 0
export function dropdown(host, { options, value = "", label, hint = "", onPick }) {
  const id = "clL" + ++lists, find = v => options.find(o => o.value === v)
  let at = 0
  const inside = o => `${o.icon || I.none}<span>${esc(o.name)}</span>`
  host.className += " cl-dd"
  host.innerHTML = `<button type="button" class="cl-ddb" aria-haspopup="listbox" aria-expanded="false" aria-controls="${id}"></button><div class="cl-ddl" id="${id}" role="listbox" aria-label="${esc(label)}" tabindex="-1" hidden></div>`
  const b = host.querySelector(".cl-ddb"), box = host.querySelector(".cl-ddl")
  const face = () => { const o = find(value); b.innerHTML = (o ? inside(o) : `${I.plus}<span>${esc(hint)}</span>`) + I.down; b.setAttribute("aria-label", label + ": " + (o?.name || hint)) }
  const light = i => {
    at = Math.max(0, Math.min(options.length - 1, i))
    box.querySelectorAll("[role=option]").forEach((e, n) => e.classList.toggle("at", n === at))
    const e = box.children[at]
    if (e?.id) { box.setAttribute("aria-activedescendant", e.id); box.scrollTop = Math.max(0, e.offsetTop - 80) }
  }
  const open = yes => {
    box.hidden = !yes; b.setAttribute("aria-expanded", yes)
    if (!yes) return
    box.innerHTML = options.map((o, i) => `<div role="option" id="${id}-${i}" data-i="${i}" aria-selected="${o.value === value}">${inside(o)}${o.sub ? `<small>${esc(o.sub)}</small>` : ""}${o.value === value ? I.check : ""}</div>`).join("") || `<p class="cl-hint">Nothing to pick.</p>`
    light(Math.max(0, options.findIndex(o => o.value === value)))
    box.focus({ preventScroll: true }); box.scrollIntoView({ block: "nearest", behavior: calm() ? "instant" : "smooth" })
  }
  const pick = i => { const o = options[i]; if (!o) return; value = o.value; open(false); face(); b.focus({ preventScroll: true }); onPick?.(o.value) }
  b.onclick = () => open(box.hidden)
  box.onclick = e => { const o = e.target.closest("[data-i]"); if (o) pick(+o.dataset.i) }
  box.onkeydown = e => {
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: options.length - 1 }[e.key]
    if (to !== undefined) light(to)
    else if (e.key === "Enter" || e.key === " ") pick(at)
    else if (e.key === "Escape") { open(false); b.focus() }
    else return
    e.preventDefault(); e.stopPropagation()
  }
  host.addEventListener("focusout", e => { if (!host.contains(e.relatedTarget)) open(false) })
  face()
  return { get value() { return value }, set(o, v = "") { options = o; value = v; face() } }
}
const dayWord = t => { const d = t.end || t.date; if (!d) return ""; const n = daysBetween(new Date().toLocaleDateString("en-CA"), String(d).slice(0, 10)), w = n < 0 ? lateText(n) : daysText(n); return w[0].toUpperCase() + w.slice(1) }
export const asOption = t => ({ value: t.id, name: t.name, sub: dayWord(t), icon: coin(t, 30) })

/** Ask or share. tasks: what can be linked; task: the one already chosen, which then can't change. */
export function compose({ tasks = [], task, kind = "q", from, onSent }) {
  const me = person(S.myUid())
  let photo = null, discord = false
  const s = sheet(task ? "Ask about this" : "Ask or share", `
    ${task ? `<p class="cl-task on">${coin(task)}<span>${esc(task.name)}</span></p>` : `<div class="cl-tabs" role="group" aria-label="What is it"><button type="button" data-kind="q">Question</button><button type="button" data-kind="p">Post</button></div>`}
    <div class="cl-field"><textarea class="cl-in" id="clText" maxlength="${MAX_TEXT}" aria-label="What you want to say"></textarea></div>
    ${task ? "" : `<span class="cl-lab">Homework</span><div id="clTask"></div>`}
    <label class="rd-opt line cl-addp"><i>${I.photo}</i><span><b>Add a photo</b></span><input type="file" id="clPhoto" accept="image/*"></label>
    <div class="cl-prev" hidden><img alt="Your photo"><button type="button" class="rd-x" aria-label="Remove the photo">${I.close}</button></div>
    <label class="rd-opt line"><i>${I.hide}</i><span><b>Hide my name</b><small>Moderators can still see who wrote it</small></span><input type="checkbox" class="cl-sw" id="clHide" role="switch"></label>
    <button type="button" class="rd-btn" id="clSend"></button><p class="cl-hint mid" id="clWhere"></p>`, from)
  const box = s.$("#clText"), go = s.$("#clSend")
  const link = task ? null : dropdown(s.$("#clTask"), { label: "Homework", options: [{ value: "", name: "No homework" }, ...tasks.map(asOption)] })
  const draw = () => {
    s.el.querySelectorAll("[data-kind]").forEach(b => b.setAttribute("aria-pressed", b.dataset.kind === kind))
    box.placeholder = kind === "q" ? "What do you want to ask?" : "What do you want to share?"
    go.textContent = kind === "q" ? "Ask the class" : "Post"
    s.$("#clWhere").textContent = `${s.$("#clHide").checked ? "Your name stays hidden." : `Shows as ${me?.name || "you"}.`} ${kind === "q" && discord ? "Also goes to the class Discord." : "Only people in Class can see it."}`
  }
  S.hasDiscord().then(y => { discord = y; draw() })
  s.el.addEventListener("click", e => { const b = e.target.closest("[data-kind]"); if (b) { kind = b.dataset.kind; draw() } })
  s.$("#clHide").onchange = draw
  const clear = () => { photo = null; s.$("#clPhoto").value = ""; s.$(".cl-prev").hidden = true; s.$(".cl-addp").hidden = false }
  s.$(".cl-prev button").onclick = clear
  s.$("#clPhoto").onchange = async e => {
    const f = e.target.files[0]
    if (!f) return
    go.disabled = true
    try { photo = await shrink(f); s.$(".cl-prev img").src = photo.src; s.$(".cl-prev").hidden = false; s.$(".cl-addp").hidden = true }
    catch (x) { clear(); say("Couldn't open that photo", { sub: "Try a JPEG or PNG.", icon: "alert" }) }
    go.disabled = false
  }
  go.onclick = async () => {
    const text = box.value.trim()
    if (!text) return flag(box, kind === "q" ? "Write your question first." : "Write something first.")
    const picked = task || tasks.find(t => t.id === link.value)
    let id
    if (!await trying(go, async () => { id = await S.send({ kind, text, hid: s.$("#clHide").checked, task: picked, photo }) })) return
    saw(id)
    if (kind === "q" && discord) S.tell({ post: id, discord: true })
    s.shut()
    say(kind === "q" ? "Question sent" : "Posted", { sub: picked?.name || "" })
    onSent?.(id)
  }
  draw()
  box.focus()
  return s
}

/** ⋯ on a post or reply: report it, or delete it when it's yours to delete. gone(): after a delete. */
export async function menu(p, { rid, from, gone } = {}) {
  const word = rid ? "reply" : p.kind === "q" ? "question" : "post", it = rid ? p.reply : p
  const uid = it.hid ? await S.authorOf(p.id, rid) : it.uid, mine = uid === S.myUid(), wrote = it.hid && !mine && uid && person(uid)
  const s = sheet(mine ? "Your " + word : "This " + word, `
    ${it.hid && mine ? `<p class="cl-hint">Your name is hidden on this one.</p>` : ""}${wrote ? `<p class="cl-hint">Written by <b>${esc(wrote.name)}</b>. Only moderators see this.</p>` : ""}
    ${mine ? "" : line(I.flag, "Report", "A moderator will look at it", `data-act="report"`)}
    ${mine || S.amMod() ? line(I.bin, "Delete", rid || !p.n ? "" : `Its ${repliesWord(p.kind, p.n)} go too`, `data-act="delete"`) : ""}`, from)
  s.el.addEventListener("click", async e => {
    const b = e.target.closest("[data-act]")
    if (!b) return
    if (b.dataset.act === "report") { if (await trying(b, () => S.report(p.id, rid))) { s.shut(); say("Reported", { sub: "A moderator will look at it.", icon: "flag" }) } return }
    if (!b.dataset.sure) { b.dataset.sure = 1; b.classList.add("sure"); b.querySelector("b").textContent = "Tap again to delete it for good"; return }
    if (await trying(b, () => rid ? S.removeReply(p.id, rid) : S.removePost(p), "That didn't delete. Try again.")) { s.shut(); say("Deleted", { icon: "bin" }); gone?.() }
  })
}
export async function bigPhoto(id, from) {
  const p = await S.photoOf(id)
  if (p) sheet("Photo", `<img class="cl-big" src="${esc(p.src)}" width="${+p.w}" height="${+p.h}" alt="Photo in the post">`, from)
}

/* ── One task: "I'm on this" and its questions ──
   Fills `box` and keeps it fresh until the returned function is called.
   go(url): how to leave for the Class page. few: only the newest two. */
export function taskSection(box, task, { go, few = false } = {}) {
  let posts = null, now = []
  const seen = readSeen()
  box.innerHTML = `<div class="cl-onrow"></div><section class="cl-qs"><h2></h2><div class="cl-list"></div><button type="button" class="cl-ask" data-do="ask">${face(person(S.myUid()), "s")}<span>Ask about this</span></button></section>`
  const $ = s => box.querySelector(s)
  const drawNow = () => {
    if (task.type === "marker") return   // nobody is "on" an exam date
    const on = onNow(now).filter(x => x.task === task.id), mine = on.some(x => x.id === S.myUid()), n = on.length
    $(".cl-onrow").innerHTML = `<button type="button" class="cl-on" data-do="${mine ? "off" : "on"}" aria-pressed="${mine}">${mine ? I.check : I.people}${mine ? "You're on this" : "I'm on this"}</button>` +
      (n ? `<span class="cl-stack">${on.slice(0, 4).map(x => person(x.id) ? face(person(x.id), "s") : "").join("")}</span><small>${n} on it</small>` : "")
  }
  const draw = () => {
    const list = newest(posts || [])
    $("h2").textContent = "Questions" + (list.length ? " " + list.length : "")
    $(".cl-list").innerHTML = posts === null ? "" : !list.length ? `<p class="cl-hint">Nobody has asked yet.</p>`
      : (few ? list.slice(0, 2) : list).map(p => postHTML(p, { task: false, seen })).join("") + (few && list.length > 2 ? `<button type="button" class="rd-text" data-do="all">See all ${list.length}</button>` : "")
    wakePhotos(box)
    list.slice(0, few ? 2 : undefined).forEach(p => { if (isNew(p, seen)) saw(p.id) })
  }
  const bad = () => { $(".cl-list").innerHTML = `<p class="cl-hint">Couldn't load the questions.</p>` }
  const click = async e => {
    const b = e.target.closest("[data-do]")
    if (!b) return
    const p = posts?.find(x => x.id === b.closest(".cl-post")?.dataset.id), act = b.dataset.do
    if (act === "ask") compose({ task, from: b })
    if (act === "on" && await trying(b, () => S.goOn(task))) say("You're on it", { sub: "Clears by itself in an hour.", icon: "me" })
    if (act === "off") trying(b, S.stopNow)
    if (act === "all") go("class.html?task=" + encodeURIComponent(task.id))
    if (act === "open") go("class.html?post=" + p.id)
    if (act === "person") go("class.html?who=" + encodeURIComponent(b.dataset.uid))
    if (act === "photo") bigPhoto(b.dataset.photo, b)
    if (act === "menu") menu(p, { from: b })
  }
  box.addEventListener("click", click)
  drawNow(); draw()
  const stops = [S.watchTask(task.id, l => { posts = l; draw() }, bad), S.watchNow(l => { now = l; drawNow() })]
  const tick = setInterval(drawNow, 6e4)
  return { stop() { stops.forEach(f => f()); clearInterval(tick); box.removeEventListener("click", click); box.innerHTML = "" }, redraw() { drawNow(); draw() } }
}
