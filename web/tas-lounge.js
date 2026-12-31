/* ─────────────────────────────────────────────────────────────
   The lounge, inside class.html:
     ?lounge=1  the lobby    ?room=new, ?room=…&edit=1  the form    ?room=…  a room
   Nobody's device runs the timer: see tas-lounge-state.js. c, handed in by
   tas-class-page.js, is how these move around and tidy up after themselves.
   ───────────────────────────────────────────────────────────── */
import { esc } from "./tas-road-parts.js"
import { say } from "./tas-road-toast.js"
import { flag } from "./tas-road-ui.js"
import { rise, calm } from "./tas-road-motion.js"
import * as S from "./tas-class-store.js"
import * as A from "./tas-lounge-art.js"
import * as Z from "./tas-lounge-state.js"
import { tables } from "./tas-lounge-move.js"
import { ms, oldest } from "./tas-class-state.js"
import { I, person, everyone, subjectList, sheet, line, trying, dropdown, asOption, shrink } from "./tas-class-ui.js"
import { isHidden, setHidden } from "./tas-online.js"

/* The phone's clock can be wrong, and then the shared timer would be too. Our own server says the time. */
let off = 0, asked = null
const now = () => Date.now() + off
const setClock = () => asked ||= (async () => {
  try {
    const a = Date.now(), r = await fetch("class.html", { method: "HEAD", cache: "no-store" }), b = Date.now()
    const d = Date.parse(r.headers.get("date")) + (Number(r.headers.get("age")) || 0) * 1000 + 500 - (a + b) / 2
    if (Math.abs(d) > 3000) off = Math.round(d)
  } catch (e) {}
})()

/* Avatars people drew themselves, by person. Followed live while they're on screen, so a removed one goes at once. */
const skins = new Map(), following = new Map()
function followSkins(ids, then) {
  for (const id of ids) if (!following.has(id)) following.set(id, S.watchSkin(id, v => { if (v || skins.get(id)) { skins.set(id, v); then() } }))
}
const unfollow = () => { following.forEach(stop => stop()); following.clear() }
const guy = p => ({ skin: skins.get(p.id) || null, seed: Z.hash(p.id) % 9999 + 1, shape: Z.shapeOf(p.id), look: Z.lookOf(p), pic: p.pic, name: p.name })
const guysOf = seats => seats.map(s => person(s.id)).filter(Boolean).map(guy)
const names = l => l.length < 3 ? l.join(" and ") : l.length === 3 ? `${l[0]}, ${l[1]} and ${l[2]}` : `${l[0]}, ${l[1]} and ${l.length - 2} more`
const mins = left => Math.max(1, Math.ceil(left / 6e4)) + " min"
export const roomURL = id => "class.html?room=" + encodeURIComponent(id)
/** "Zone 2, 18 min left" */
export function roomTime(seats) {
  const r = Z.roomClock(seats)
  if (!r) return "Nobody inside"
  const k = Z.clockAt(r, now())
  return (k.rest ? "Break, " : `Zone ${k.zone}, `) + mins(k.to - now()) + " left"
}
/** The door swings open, then we go through. */
async function through(btn, then) {
  const leaf = btn.querySelector(".lg-leaf"), svg = btn.querySelector("svg")
  if (leaf && !calm()) {
    const ease = "cubic-bezier(.4,0,.2,1)", big = leaf.classList.contains("big")
    leaf.animate({ transform: ["none", big ? "scaleX(.45)" : "scaleX(.18)"] }, { duration: 260, easing: ease, fill: "forwards" })
    await svg.animate({ transform: ["none", "scale(1.5)"], opacity: [1, 1, 0] }, { duration: 420, easing: ease, fill: "forwards" }).finished.catch(() => {})
  }
  then()
}

/* ── The door in Class ── */
export function gate(btn, seats, go) {
  const inside = seats.map(s => person(s.id)).filter(Boolean), key = inside.map(p => p.id + p.look).join()
  if (btn.dataset.key !== key || !btn.innerHTML) {
    btn.dataset.key = key
    btn.innerHTML = `${A.gateSVG(inside.map(guy))}<span><b>The lounge</b><small>${inside.length ? esc(names(inside.map(p => p.name))) + (inside.length === 1 ? " is" : " are") + " studying" : "Nobody's in yet. Open a room"}</small></span><em>Come in</em>`
  }
  btn.onclick = () => through(btn, () => go("class.html?lounge=1"))
}

/* ── The lobby ── */
export function lobby(c) {
  let rooms = null, list = null, online = [], invites = [], risen = false, cleared = false
  setClock()
  c.root.classList.add("lounge")
  c.root.innerHTML = `<div class="cl-back"><button type="button" class="cl-ib" data-do="back" aria-label="Back">${I.back}</button><div><h1>The lounge</h1><small class="lg-n"></small></div></div>
    <div class="lg-two"><section class="lg-on" aria-label="Who's online"></section><section><div class="lg-inv"></div><h2>Rooms</h2><div class="lg-doors"></div></section></div>
    <label class="rd-opt line lg-hide"><i>${I.hide}</i><span><b>Appear offline</b><small>You still show up while you're in a room</small></span><input type="checkbox" class="cl-sw" role="switch"></label>`
  const $ = s => c.root.querySelector(s), me = S.myUid()
  const draw = () => {
    const t = now(), open = rooms && list ? Z.openRooms(rooms, list, t) : null, at = new Map((open || []).flatMap(r => r.seats.map(s => [s.id, r])))
    const on = new Set([me, ...at.keys(), ...online.filter(o => ms(o.until) > Date.now()).map(o => o.id)]), here = [...everyone().values()].filter(p => on.has(p.id)).sort((a, b) => (b.id === me) - (a.id === me) || at.has(b.id) - at.has(a.id) || a.name.localeCompare(b.name, "th"))
    followSkins(here.map(p => p.id), draw)
    $(".lg-n").textContent = here.length === 1 ? "Only you right now" : here.length + " people online"
    $(".lg-on").innerHTML = here.map(p => `<button type="button" data-who="${esc(p.id)}">${A.headSVG(guy(p), { size: 62 })}<span><b>${p.id === me ? "You" : esc(p.name)}</b><small>${p.id === me && !at.has(me) ? "Change your look" : esc(at.get(p.id)?.name || "Online")}</small></span></button>`).join("")
    $(".lg-hide input").checked = isHidden()
    $(".lg-inv").innerHTML = invites.filter(x => !x.no && t - ms(x.at) < 72e5 && open?.some(r => r.id === x.room)).map(x => `<div class="lg-ask" data-id="${esc(x.id)}"><p><b>${esc(x.byName)}</b> invited you to <b>${esc(x.roomName)}</b></p><button type="button" class="lg-t" data-no>Not now</button><button type="button" class="lg-t on" data-room="${esc(x.room)}">Join</button></div>`).join("")
    if (!open) return
    $(".lg-doors").innerHTML = open.map((r, i) => { const may = Z.mayEnter(r, me, S.amMod()); return `<button type="button" class="lg-door" data-room="${esc(r.id)}">${A.doorSVG({ people: guysOf(r.seats), lock: !r.open }, i)}<b>${esc(r.name)}</b><small>${esc(r.subject || r.taskName || "Anything")}</small><small class="k">${may || r.seats.length ? roomTime(r.seats) : "Invite only"}</small></button>` }).join("") +
      `<button type="button" class="lg-door" data-room="new">${A.doorSVG({ add: 1 }, open.length)}<b>Make a room</b><small>Pick a subject</small></button>`
    if (!risen) { risen = true; rise(c.root.querySelectorAll(".lg-door")) }
    if (!cleared) { cleared = true; Z.staleRooms(rooms, list, t).slice(0, 5).forEach(r => S.closeRoom(r.id).catch(() => {})) }
  }
  c.onPeople(draw); draw()
  const bad = () => { $(".lg-doors").innerHTML = `<p class="cl-hint">Couldn't load the rooms. Check your internet.</p>` }
  c.keep(unfollow, S.watchRooms(l => { rooms = l; draw() }, bad), S.watchNow(l => { list = l; draw() }, bad), S.watchOnline(l => { online = l; draw() }), S.watchInvites(l => { invites = l; draw() }))
  const tick = setInterval(draw, 3e4)
  c.keep(() => clearInterval(tick))
  $(".lg-hide input").onchange = async e => { const b = e.target; if (!await trying(b, () => setHidden(b.checked))) b.checked = !b.checked; else say(b.checked ? "You look offline" : "You're online", { icon: "me" }) }
  c.listen(async e => {
    const b = e.target.closest("[data-do],[data-who],[data-room],[data-no]")
    if (!b) return
    if (b.dataset.do) return c.leave()
    if (b.dataset.who) return b.dataset.who === me ? openLook(b, draw) : c.openPerson(b.dataset.who, list?.find(x => x.id === b.dataset.who), b, rooms)
    if ("no" in b.dataset) return trying(b, () => S.sayNo(b.closest(".lg-ask").dataset.id))
    const id = b.dataset.room, r = rooms.find(x => x.id === id)
    if (r && !Z.mayEnter(r, me, S.amMod())) return say("This room is invite only", { sub: `Ask ${person(r.by)?.name || "the host"} to invite you.`, icon: "me" })
    through(b, () => c.go(id === "new" ? "class.html?room=new" : roomURL(id)))
  })
}

/* ── Making a room, or changing one ── */
export async function roomForm(c, id) {
  const me = S.myUid(), $ = s => c.root.querySelector(s)
  let old = null, kept = false, online = new Set()
  c.root.classList.add("lounge", "form")
  c.root.innerHTML = `<div class="cl-post wait"></div>`
  let live = true
  c.keep(() => { live = false })
  const first = f => new Promise((ok, no) => { let stop, done; const end = g => v => { if (done) return; done = true; setTimeout(() => stop?.()); g(v) }; stop = f(end(ok), end(no)) })
  let tasks = [], all = []
  try { [tasks, all] = await Promise.all([c.tasks().catch(() => []), first(S.watchRooms)]) } catch (e) {}
  if (!live) return
  if (id) { old = all.find(r => r.id === id); if (!old || (old.by !== me && !S.amMod())) return c.swap(old ? roomURL(id) : "class.html?lounge=1") }
  kept = all.find(r => r.keep && r.by === (old?.by || me) && r.id !== id)
  const d = { focus: old?.focus || 25, open: old ? old.open : true, picked: new Set() }, sorted = () => [...everyone().values()].filter(p => p.id !== me).sort((a, b) => online.has(b.id) - online.has(a.id) || a.name.localeCompare(b.name, "th"))
  const seg = (key, l) => `<div class="lg-seg" role="group">${l.map(([v, t]) => `<button type="button" data-k="${key}" data-v="${v}">${t}</button>`).join("")}</div>`
  c.root.innerHTML = `<div class="cl-back"><button type="button" class="cl-ib" data-do="back" aria-label="Back">${I.back}</button><h1>${old ? "Change the room" : "Make a room"}</h1></div>
    <form novalidate><label class="cl-lab" for="lgName">Room name</label><div class="cl-field"><input class="cl-in" id="lgName" maxlength="30" autocomplete="off" value="${esc(old?.name || "")}"></div>
    <span class="cl-lab">What are you working on?</span><div id="lgSubj"></div><div id="lgTask"></div>
    <span class="cl-lab">Timer</span>${seg("focus", [[25, "25 min, 5 off"], [50, "50 min, 10 off"]])}${old ? `<p class="cl-hint">A new timer starts the next time the room is empty.</p>` : ""}
    <span class="cl-lab">Who can come in</span>${seg("open", [[1, "Everyone in Class"], [0, "Only who I invite"]])}
    <label class="rd-opt line lg-keep"><span><b>Keep this room</b><small>${kept ? `You already keep ${esc(kept.name)}. You can keep one` : "It stays when everyone leaves"}</small></span><input type="checkbox" class="cl-sw" id="lgKeep" role="switch"${old?.keep ? " checked" : ""}${kept ? " disabled" : ""}></label>
    ${old ? "" : `<span class="cl-lab">Invite people</span><div class="lg-pick"></div>`}
    <button class="rd-btn">${old ? "Save" : "Open the room"}</button>${old ? `<button type="button" class="rd-text mid" data-do="close">Close this room for good</button>` : ""}</form>`
  const box = $("#lgName"), task = dropdown($("#lgTask"), { label: "Homework", options: [] })
  const subs = subjectList().map(s => s.name), subject = dropdown($("#lgSubj"), { label: "Subject", value: old?.subject || "", options: [{ value: "", name: "Anything" }, ...[...new Set([...subs, ...(old?.subject ? [old.subject] : [])])].map(name => ({ value: name, name }))], onPick: () => fit("") })
  const fit = v => task.set([{ value: "", name: "No homework in particular" }, ...tasks.filter(t => t.type !== "marker" && (!subject.value || t.subject === subject.value)).map(asOption)], v)
  fit(old?.task && tasks.some(t => t.id === old.task) ? old.task : "")
  const draw = () => {
    c.root.querySelectorAll("[data-k]").forEach(b => b.setAttribute("aria-pressed", b.dataset.v == Number(d[b.dataset.k])))
    if (!old) $(".lg-pick").innerHTML = sorted().map(p => `<button type="button" data-ask="${esc(p.id)}" aria-pressed="${d.picked.has(p.id)}">${A.headSVG(guy(p), { size: 56 })}<span>${esc(p.name)}</span>${online.has(p.id) ? `<i role="img" aria-label="Online"></i>` : ""}</button>`).join("") || `<p class="cl-hint">Nobody else has joined Class yet.</p>`
  }
  c.onPeople(draw); draw()
  if (!old) c.keep(S.watchOnline(l => { online = new Set(l.filter(o => ms(o.until) > Date.now()).map(o => o.id)); draw() }))
  c.listen(async e => {
    const b = e.target.closest("[data-do],[data-k],[data-ask]")
    if (!b) return
    if (b.dataset.do === "back") return c.leave()
    if (b.dataset.do === "close") {
      if (!b.dataset.sure) { b.dataset.sure = 1; b.classList.add("sure"); b.textContent = "Tap again to close it and delete its chat"; return }
      if (await trying(b, () => S.closeRoom(id))) { say("Room closed", { icon: "bin" }); c.swap("class.html?lounge=1") }
      return
    }
    if (b.dataset.k) d[b.dataset.k] = b.dataset.k === "open" ? b.dataset.v === "1" : +b.dataset.v
    if (b.dataset.ask) d.picked.has(b.dataset.ask) ? d.picked.delete(b.dataset.ask) : d.picked.add(b.dataset.ask)
    const again = b.dataset.ask; draw()
    if (again) $(`[data-ask="${CSS.escape(again)}"]`)?.focus({ preventScroll: true })
  })
  $("form").onsubmit = async e => {
    e.preventDefault()
    const name = box.value.trim().replace(/\s+/g, " ")
    if (!name) return flag(box, "Give the room a name.")
    const t = tasks.find(x => x.id === task.value), r = { name, subject: subject.value || t?.subject || "", task: t, focus: d.focus, open: d.open, keep: $("#lgKeep").checked }
    let made = id
    S.setMyName(person(me).name)
    if (!await trying($(".rd-btn"), async () => { if (old) await S.editRoom(id, r, r.open ? [] : Z.seatsIn(await first(S.watchNow), id, now()).map(s => s.id)); else made = await S.makeRoom(r, [...d.picked]) })) return
    say(old ? "Saved" : "Room open", { sub: old || !d.picked.size ? "" : `${d.picked.size} invited`, icon: "check" })
    c.swap(roomURL(made))
  }
}

/* ── A room ── */
export function oneRoom(c, id) {
  let room, list = null, lines = null, was = null, over = false, busy = false, lastTry = 0, phase = "", chatOpen = matchMedia("(min-width:1000px)").matches, read = now(), stopTalk = null
  const me = S.myUid(), $ = s => c.root.querySelector(s), met = new Set(), title = document.title
  setClock()
  c.root.classList.add("lounge", "room")
  c.root.innerHTML = `<div class="cl-back"><button type="button" class="cl-ib" data-do="back" aria-label="Back">${I.back}</button><div><h1></h1><small class="lg-n"></small></div>
      <button type="button" class="lg-ic" data-do="chat" aria-label="Chat">${I.chat}<i hidden></i></button><button type="button" class="lg-ic" data-do="more" aria-label="Room options">${I.more}</button></div>
    <div class="lg-room"><section class="lg-scene"><p class="lg-z"></p><div class="lg-clock" role="timer"></div><div class="lg-tables"></div><p class="lg-who cl-hint"></p><div class="lg-do"></div></section>
    <section class="lg-chat" aria-label="Chat" hidden><h2>Chat</h2><div class="lg-lines" role="log" aria-live="off"></div><form><input class="lg-say-in" maxlength="200" autocomplete="off" placeholder="Say something" aria-label="Say something"><button class="lg-t on">Send</button></form></section></div>`
  const none = (h, p) => { over = true; stopTalk?.(); c.root.classList.remove("room"); c.root.innerHTML = `<div class="cl-back"><button type="button" class="cl-ib" data-do="lobby" aria-label="Back">${I.back}</button></div><div class="cl-mid none"><div class="lg-shut">${A.doorSVG({ lock: 1 })}</div><h2>${h}</h2><p>${p}</p><button type="button" class="cl-on" data-do="lobby">Back to the lobby</button></div>` }

  const table = tables($(".lg-tables"))
  function draw() {
    if (over || room === undefined || !list) return
    const t = now(), seats = Z.seatsIn(list, id, t), mine = seats.find(s => s.id === me)
    if (was && !mine && !busy) return receipt(Math.min(t, was.until))
    if (!room) return none("This room is closed", "Someone closed it, or everyone went home.")
    if (!Z.mayEnter(room, me, S.amMod()) && !mine) return none("Invite only", `Ask ${esc(person(room.by)?.name || "the host")} to invite you.`)
    stopTalk ||= S.watchTalk(id, l => { lines = oldest(l); drawChat(); draw() })
    if (mine) { was = mine; seats.forEach(s => s.id !== me && met.add(s.id)) }
    const r = Z.roomClock(seats), k = r && Z.clockAt(r, t), host = Z.hostOf(room, seats)
    $("h1").textContent = room.name; $(".lg-n").textContent = room.taskName || room.subject || "Anything you like"
    $(".lg-z").textContent = k ? (k.rest ? "Break" : "Zone " + k.zone) : "Nobody here yet"
    const left = Z.mmss(k ? k.to - t : room.focus * 6e4)
    if ($(".lg-clock").dataset.t !== left) {
      $(".lg-clock").dataset.t = left; $(".lg-clock").innerHTML = A.clockSVG(left)
      $(".lg-clock").setAttribute("aria-label", k ? mins(k.to - t) + " left" : room.focus + " minutes")
      if (mine) document.title = `${left} ${k.rest ? "Break" : room.name}, TAS`
    }
    // Everyone at the table
    followSkins(seats.map(s => s.id), draw)
    const w = c.root.clientWidth < 700 ? 400 : 1010
    const said = new Map((lines || []).filter(l => t - ms(l.at) < 8000).map(l => [l.uid, l.text]))
    const all = seats.map(s => ({ s, p: person(s.id) })).filter(x => x.p).sort((a, b) => (b.s.id === me) - (a.s.id === me)).map(({ s, p }) => {
      const g = guy(p), talk = said.get(s.id)
      return { ...g, id: s.id, me: s.id === me, host: s.id === host, say: talk, mood: talk ? "talk" : k.rest ? (g.seed % 3 ? "rest" : "sleep") : "work" }
    })
    table.set(all, w, w === 400 ? 2 : 5)
    const who = all.length ? "Here: " + all.map(p => p.me ? "you" : p.name).join(", ") : ""
    if ($(".lg-who").textContent !== who) $(".lg-who").textContent = who
    const act = mine ? "" : k ? "Sit down" : "Start the Zone"
    if ($(".lg-do").dataset.a !== act) { $(".lg-do").dataset.a = act; $(".lg-do").innerHTML = act && `<button type="button" class="rd-btn" data-do="sit">${act}</button><p class="cl-hint mid">${k ? "You'll share their timer. Only whole Zones count." : "Anyone who comes in shares your timer."}</p>` }
    if (!mine) { phase = ""; return }
    const p = k.zone + (k.rest ? "r" : "")
    if (phase && phase !== p) say(k.rest ? "Break time" : "Zone " + k.zone, { sub: k.rest ? mins(k.to - t) + ". You finished a Zone." : "Back to it.", icon: "check" })
    phase = p
    // Keep the seat: once a round, or when someone turns out to have started first
    if ((mine.start !== r.start || mine.focus !== r.focus || mine.until < Z.seatUntil(r, t) - 1000) && t - lastTry > 2e4) {
      lastTry = t
      S.sit(id, { start: r.start, focus: r.focus, sat: mine.sat, until: Z.seatUntil(r, t) }).catch(e => console.warn("Lounge:", e.code || e))
    }
  }
  function drawChat() {
    if (over || !lines) return
    const box = $(".lg-lines"), low = box.scrollHeight - box.scrollTop - box.clientHeight < 60
    $(".lg-chat").hidden = !chatOpen; $("[data-do=chat]").setAttribute("aria-expanded", chatOpen)
    box.innerHTML = lines.map(l => `<p data-id="${esc(l.id)}"><b>${l.uid === me ? "You" : esc(person(l.uid)?.name || "Left Class")}</b><span>${esc(l.text)}</span><button type="button" class="cl-ib" data-do="line" aria-label="More about this">${I.more}</button></p>`).join("") || `<p class="cl-hint">Nothing yet. Say hi.</p>`
    if (low) box.scrollTop = box.scrollHeight
    if (chatOpen) read = now()
    const n = lines.filter(l => l.uid !== me && ms(l.at) > read).length, dot = $("[data-do=chat] i")
    dot.hidden = !n; dot.textContent = n > 9 ? "9+" : n
    $("[data-do=chat]").setAttribute("aria-label", n ? `Chat, ${n} new` : "Chat")
  }
  function receipt(end) {
    const w = was, z = Z.fullZones(w, w.sat, end), hm = t => new Date(t - off).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }), row = (a, b) => `<dt>${a}</dt><dd>${b}</dd>`
    over = true; was = null; stopTalk?.(); document.title = title
    if (!z && end - w.sat < 6e4) return c.swap("class.html?lounge=1")
    c.root.classList.remove("room"); c.root.classList.add("form")
    c.root.innerHTML = `<div class="cl-back"><button type="button" class="cl-ib" data-do="lobby" aria-label="Back">${I.back}</button><h1>The lounge</h1></div>
      <div class="lg-rc"><div class="lg-me">${A.headSVG(guy(person(me)), { size: 96, mood: "happy" })}</div><h2>${z ? "Nice work, " : "See you, "}${esc(person(me).name)}</h2><small>${hm(w.sat)} to ${hm(end)}</small>
      <dl>${row("Room", esc(room?.name || "Closed"))}${room?.taskName ? row("Homework", esc(room.taskName)) : ""}${row("Whole Zones", z)}${row("Focus", z * w.focus + " min")}${met.size ? row("With", esc(names([...met].map(i => person(i)?.name).filter(Boolean)))) : ""}</dl></div>
      ${room?.task ? `<button type="button" class="rd-btn" data-do="task">Open the homework</button>` : ""}<button type="button" class="rd-text mid" data-do="lobby">Back to the lobby</button>`
    scrollTo(0, 0)
  }
  const isHost = () => room.by === me || S.amMod()
  function more(from) {
    const mine = was, k = mine && Z.clockAt(Z.roomClock(Z.seatsIn(list, id, now())) || mine, now())
    const s = sheet(room.name, `${room.open || isHost() ? line(I.people, "Invite people", "", `data-a="ask"`) : ""}${line(I.next, "Copy the link", room.open ? "For LINE or Discord. They need to be in Class" : "Only invited people can open it", `data-a="link"`)}
      ${line(I.hide, "Your look", "", `data-a="look"`)}${isHost() ? line(I.work, "Change the room", "", `data-a="edit"`) : ""}
      ${mine ? `<button type="button" class="lg-leave${k.rest ? "" : " hold"}" data-a="leave"><span>${k.rest ? "Leave" : "Hold to leave"}</span></button>${k.rest ? "" : `<p class="cl-hint mid">This Zone won't count if you leave now.</p>`}` : ""}`, from)
    const out = async () => { const end = now(); busy = true; const ok = await trying(s.$("[data-a=leave]"), () => S.stand(id), "Couldn't leave. Try again."); busy = false; if (ok) { await s.shut(); if (!over) receipt(end) } }
    s.el.addEventListener("click", async e => {
      const a = e.target.closest("[data-a]")?.dataset.a
      if (!a || (a === "leave" && !k.rest)) return
      if (a === "leave") return out()
      if (a === "link") { const u = new URL(roomURL(id), location.href).href; try { await navigator.clipboard.writeText(u); say("Link copied") } catch (x) { sheet("Copy this link", `<input class="cl-in" readonly value="${esc(u)}" aria-label="Link">`, from).$("input").select() } return }
      await s.shut()
      if (a === "ask") askPeople(room, () => Z.seatsIn(list, id, now()).map(x => x.id), from)
      if (a === "look") openLook(from, draw)
      if (a === "edit") c.go(roomURL(id) + "&edit=1")
    })
    const h = s.$(".hold")
    if (!h) return
    let timer
    const down = () => { if (timer) return; h.classList.add("on"); timer = setTimeout(out, 2000) }, up = () => { h.classList.remove("on"); clearTimeout(timer); timer = null }
    h.onpointerdown = e => { e.preventDefault(); down() }; h.onpointerup = h.onpointerleave = h.onpointercancel = h.onblur = up; h.oncontextmenu = e => e.preventDefault()
    h.onkeydown = e => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); down() } }; h.onkeyup = up
    s.el.addEventListener("close", up)
  }
  function lineMenu(l, from) {
    const mine = l.uid === me
    const s = sheet(mine ? "Your message" : "This message", `<p class="cl-tx">${esc(l.text)}</p>${mine ? "" : line(I.flag, "Report", "A moderator will look at it", `data-a="flag"`)}${mine || isHost() ? line(I.bin, "Delete", "", `data-a="del"`) : ""}`, from)
    s.el.addEventListener("click", async e => {
      const b = e.target.closest("[data-a]"), del = b?.dataset.a === "del"
      if (b && await trying(b, () => del ? S.dropLine(id, l.id) : S.reportLine(id, l.id))) { s.shut(); say(del ? "Deleted" : "Reported", { icon: del ? "bin" : "flag" }) }
    })
  }
  c.onPeople(() => { drawChat(); draw() })
  const bad = () => { if (!over && !room) c.root.querySelector(".lg-tables").innerHTML = `<p class="cl-hint">Couldn't load the room. Check your internet.</p>` }
  c.keep(unfollow, S.watchRoom(id, r => { room = r; draw() }, bad), S.watchNow(l => { list = l; draw() }, bad), () => { over = true; stopTalk?.(); document.title = title })
  const tick = setInterval(draw, 500), wake = () => draw()
  document.addEventListener("visibilitychange", wake); addEventListener("resize", wake)
  c.keep(() => { clearInterval(tick); document.removeEventListener("visibilitychange", wake); removeEventListener("resize", wake) })
  $("form").onsubmit = async e => {
    e.preventDefault()
    const box = $(".lg-say-in"), text = box.value.trim()
    if (!text) return box.focus()
    box.value = ""
    if (!await trying($(".lg-chat form button"), () => S.sayIn(id, text), "That didn't send. Your words are still here.")) box.value ||= text
    box.focus()
  }
  c.listen(async e => {
    const b = e.target.closest("[data-do]"), a = b?.dataset.do
    if (a === "back") return c.leave()   // the seat stays: come back any time
    if (a === "lobby") return c.swap("class.html?lounge=1")
    if (a === "task") return c.go("class.html?task=" + encodeURIComponent(room.task))
    if (a === "line") return lineMenu(lines.find(l => l.id === b.closest("p").dataset.id), b)
    if (a === "chat") { chatOpen = !chatOpen; drawChat(); if (!lines) $(".lg-chat").hidden = !chatOpen; if (chatOpen) { $(".lg-lines").scrollTop = 1e6; $(".lg-chat").scrollIntoView({ block: "nearest", behavior: calm() ? "instant" : "smooth" }) } return }
    if (a === "more" && room) return more(b)
    if (a === "sit") {
      await setClock()
      const t = now(), r = Z.roomClock(Z.seatsIn(list, id, t)) || { start: t, focus: room.focus }
      lastTry = t
      trying(b, () => S.sit(id, { start: r.start, focus: r.focus, sat: t, until: Z.seatUntil(r, t) }), "Couldn't sit down. Try again.")
        .then(ok => { if (ok) { document.getElementById("tasAsk")?.remove(); S.sayNo(id + "_" + me).catch(() => {}) } })   // an invite is used up
    }
  })
}

/** Ask people along. inside(): who is already here. */
function askPeople(r, inside, from) {
  let online = new Set()
  const s = sheet("Invite people", `<div class="lg-asks"></div>`, from), sent = new Set()
  const draw = () => {
    const here = inside()
    s.$(".lg-asks").innerHTML = [...everyone().values()].filter(p => p.id !== S.myUid() && !here.includes(p.id)).sort((a, b) => online.has(b.id) - online.has(a.id) || a.name.localeCompare(b.name, "th"))
      .map(p => `<div class="cl-row">${A.headSVG(guy(p), { size: 48 })}<span>${esc(p.name)}<small>${online.has(p.id) ? "Online" : "Offline"}</small></span><button type="button" class="lg-t on" data-to="${esc(p.id)}"${sent.has(p.id) ? " disabled" : ""}>${sent.has(p.id) ? "Invited" : "Invite"}</button></div>`).join("") || `<p class="cl-hint">Everyone is already here.</p>`
  }
  const stop = S.watchOnline(l => { online = new Set(l.filter(o => ms(o.until) > Date.now()).map(o => o.id)); draw() })
  s.el.addEventListener("close", stop)
  draw()
  s.el.addEventListener("click", async e => {
    const b = e.target.closest("[data-to]"), to = b?.dataset.to
    if (!to) return
    let ok
    S.setMyName(person(S.myUid()).name)
    if (!await trying(b, async () => { ok = await S.invite(r, to) }, "That didn't send. Try again.")) return
    if (!ok) return say("You already asked them", { sub: "Try again in an hour.", icon: "me" })
    sent.add(to); b.textContent = "Invited"; b.disabled = true
  })
}

/* ── Your look ── */
export function openLook(from, done = () => {}) {
  const p = person(S.myUid()), d = { ...p, look: Z.lookOf(p) }
  const pick = (k, i, html, name) => `<button type="button" data-k="${k}" data-i="${i}" aria-label="${name}" title="${name}">${html}</button>`
  const s = sheet("Your look", `<div class="lg-big"></div>
    <span class="cl-lab">Head</span><div class="lg-opts" id="lgTop"></div><span class="cl-lab">Face</span><div class="lg-opts" id="lgEyes"></div>
    <label class="rd-opt line cl-addp"><i>${I.photo}</i><span><b>Use my own picture</b><small>A photo or something you drew. It's your Class picture too</small></span><input type="file" accept="image/*"></label>
    ${line(I.work, p.id && skins.get(p.id) ? "Change your own avatar" : "Draw your whole avatar", "Every part, like a Minecraft skin", `data-a="skin"`)}
    <span class="cl-lab">On the table</span><div class="lg-opts words">${Z.LOOK.thing.map((n, i) => pick(2, i, n, n)).join("")}</div>
    <button type="button" class="rd-btn">Save</button>`, from)
  const draw = () => {
    s.$(".lg-big").innerHTML = A.wholeSVG({ ...guyAs(d.look), skin: skins.get(p.id) })
    s.$("#lgTop").innerHTML = Z.LOOK.top.map((n, i) => pick(0, i, A.headSVG(guyAs([i, d.look[1], 0]), { size: 58 }), n)).join("")
    s.$("#lgEyes").innerHTML = Z.LOOK.eyes.map((n, i) => i === 4 && !d.pic ? "" : pick(1, i, A.headSVG(guyAs([d.look[0], i, 0]), { size: 58 }), n)).join("")
    s.el.querySelectorAll("[data-k]").forEach(b => b.setAttribute("aria-pressed", d.look[b.dataset.k] === +b.dataset.i))
  }
  const guyAs = look => ({ ...guy({ ...d, look: "" }), look, skin: null })
  draw()
  s.el.addEventListener("click", async e => {
    if (e.target.closest("[data-a=skin]")) {
      const { openSkin } = await import("./tas-lounge-skin.js")
      await s.shut()
      return openSkin({ ...guyAs(d.look), skin: skins.get(p.id) }, from, v => { skins.set(p.id, v); done() })
    }
    const b = e.target.closest("[data-k]")
    if (!b) return
    const { k, i } = b.dataset
    d.look[k] = +i; draw()
    s.$(`[data-k="${k}"][data-i="${i}"]`).focus({ preventScroll: true })
  })
  s.$("input[type=file]").onchange = async e => {
    const f = e.target.files[0]
    e.target.value = ""
    if (!f) return
    try { d.pic = (await shrink(f, true)).src; d.look[1] = 4; draw() } catch (x) { say("Couldn't open that picture", { sub: "Try a JPEG or PNG.", icon: "alert" }) }
  }
  s.$(".rd-btn").onclick = async e => { if (await trying(e.target, () => S.saveProfile({ ...d, look: d.look.join("") }, p))) { s.shut(); say("Looking good", { icon: "me" }) } }
}
