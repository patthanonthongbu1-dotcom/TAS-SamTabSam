/* ─────────────────────────────────────────────────────────────
   class.html: getting in, the feed, one post, one task, one person, and
   the moderators' tools. The address says which:
     class.html  ?post=  ?task=  ?who=  ?me=1  ?lounge=1  ?room=
   ───────────────────────────────────────────────────────────── */
import { esc } from "./tas-road-parts.js"
import { say } from "./tas-road-toast.js"
import { flag } from "./tas-road-ui.js"
import { rise } from "./tas-road-motion.js"
import * as S from "./tas-class-store.js"
import { COLORS, STATES, stateOf, noteOf, peopleGroups, MAX_TEXT, ms, cleanCode, newCode, cleanName, nameProblem, repliesWord, isNew, onNow, inLounge, newest, oldest, groupReports } from "./tas-class-state.js"
import { initTodoStore } from "./tas-todo-store.js"
import { openStatus } from "./tas-class-status.js"
import { startOnline } from "./tas-online.js"
import { openRooms, seatsIn, mayEnter } from "./tas-lounge-state.js"
import { gate, lobby, roomForm, oneRoom, roomURL, roomTime, openLook } from "./tas-lounge.js"
import { I, faceOn, shrink, setSubjects, setPeople, person, everyone, coin, face, postHTML, wakePhotos, readSeen, writeSeen, saw, sheet, line, trying, compose, menu, bigPhoto, taskSection } from "./tas-class-ui.js"

const MEMBER = "tas_class_member"   // lets the calendar skip asking when this account never joined
const root = document.getElementById("cl")
const $ = s => root.querySelector(s)
let base, stops = [], tasks = null, seen = null, reports = [], stay = 0, limit = 30, only = "all"
const ago14 = () => { const d = new Date(Date.now() - 14 * 864e5); return d.toLocaleDateString("en-CA") }
const back = title => `<div class="cl-back"><button type="button" class="cl-ib" data-do="back" aria-label="Back">${I.back}</button><h1>${title}</h1></div>`
const keep = (...f) => stops.push(...f)

/* ── Signed out, and getting in ── */
const hello = (title, text) => `<div class="cl-mid"><span class="cl-stack">${["T", "A", "S"].map((name, i) => face({ name, color: COLORS[i] })).join("")}</span><h1>${title}</h1><p>${text}</p></div>`
export function showGuest(signIn) {
  root.innerHTML = hello("Your class, in here", "Ask about homework, see who's working on it and share your notes. Only people with the class code can get in.") + `<button type="button" class="rd-btn">Sign in</button>`
  $(".rd-btn").onclick = signIn
}
export async function openClass(db, user, mod) {
  S.setClass(db, user, mod); initTodoStore(db); base = db
  let inside
  try { inside = await S.isIn() } catch (e) { return stuck() }
  if (!inside) return showCode()
  enter()
}
function stuck() {
  root.innerHTML = hello("Class didn't load", "Check your internet, then try again.") + `<button type="button" class="rd-btn">Try again</button>`
  $(".rd-btn").onclick = () => location.reload()
}
async function showCode() {
  try { localStorage.removeItem(MEMBER) } catch (e) {}
  if (await S.isBlocked()) { root.innerHTML = hello("You're not in Class", "A moderator took you out. Talk to them if you think that's a mistake."); return }
  root.innerHTML = hello("Your class, in here", "Ask about homework, see who's working on it and share your notes. Only people with the class code can get in.") +
    `<form novalidate><label class="cl-lab" for="clCode">Class code</label><div class="cl-field"><input class="cl-in code" id="clCode" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="24"></div><p class="cl-hint">Ask a moderator if you don't have it.</p><button class="rd-btn">Next</button></form>`
  $("form").onsubmit = async e => {
    e.preventDefault()
    const box = $("#clCode"), code = cleanCode(box.value), b = $(".rd-btn")
    if (!code) return flag(box, box.value.trim() ? "The code only has English letters and numbers." : "Type the class code.")
    b.disabled = true
    try { await S.join(code); enter() }
    catch (x) { b.disabled = false; flag(box, x.code === "permission-denied" ? "That's not the class code. Check it and try again." : "Couldn't check the code. Try again.") }
  }
}
/** In. People first: every post needs their names. */
function enter() {
  try { localStorage.setItem(MEMBER, S.myUid()) } catch (e) {}
  startOnline(base, S.myUid())
  let first = true
  S.subjectList().then(l => { setSubjects(l); refresh() })
  S.watchPeople(map => {
    setPeople(map)
    const me = person(S.myUid())
    if (first) {
      first = false
      if (!me) return showMe()
      if (me.mod !== S.amMod()) S.saveProfile(me, me).catch(() => {})   // became a moderator, or stopped being one
      if (S.amMod()) S.watchReports(l => { reports = l; $(".cl-ib .dot")?.toggleAttribute("hidden", !l.length) })
      return show()
    }
    refresh()
  }, stuck)
  addEventListener("popstate", show)
}

/* ── Moving around ── */
let redraw = null
const refresh = () => redraw?.()
function go(url) {
  if (!url.startsWith("class.html")) { location.href = url; return }
  history.replaceState({ ...history.state, y: scrollY }, "")
  history.pushState({ in: true }, "", url)
  show()
}
// Opened from a task in the calendar? Then Back goes there.
const came = document.referrer.startsWith(location.origin) && !/class/.test(document.referrer) && location.search
const leave = () => history.state?.in || came ? history.back() : (history.replaceState(null, "", "class.html"), show())
function show() {
  stops.forEach(f => f()); stops = []; redraw = null
  root.classList.remove("wide", "lounge", "form", "room")
  const q = new URLSearchParams(location.search), y = history.state?.y || 0
  if (q.get("post")) onePost(q.get("post"))
  else if (q.get("task")) oneTask(q.get("task"))
  else if (q.get("who")) onePerson(q.get("who"))
  else if (q.get("me")) showMe()
  else if (q.get("room") === "new") roomForm(ways)
  else if (q.get("room")) q.get("edit") ? roomForm(ways, q.get("room")) : oneRoom(ways, q.get("room"))
  else if (q.get("lounge")) lobby(ways)
  else feed()
  stay = y
  scrollTo(0, 0)
}
const settle = () => { if (stay) { scrollTo(0, stay); stay = 0 } }
const taskList = async () => tasks ||= (await S.classTasks(ago14())).filter(t => t.name).sort((a, b) => String(a.end).localeCompare(b.end))

/** What the lounge needs to live in this page */
const ways = { root, go, leave: () => leave(), keep, tasks: () => taskList(), listen: f => { root.onclick = f }, onPeople: f => { redraw = f }, swap: url => { history.replaceState(history.state, "", url); show() }, openPerson: (...a) => openPerson(...a) }

/** Taps on any post in a list. find(id) → the post. */
const tap = find => async e => {
  const b = e.target.closest("[data-do]")
  if (!b) return
  const act = b.dataset.do, p = find?.(b.closest(".cl-post")?.dataset.id)
  if (act === "back") leave()
  if (act === "open") go("class.html?post=" + p.id)
  if (act === "task") go("class.html?task=" + encodeURIComponent(b.dataset.task))
  if (act === "person") go("class.html?who=" + encodeURIComponent(b.dataset.uid))
  if (act === "photo") bigPhoto(b.dataset.photo, b)
  if (act === "menu") menu(p, { from: b })
}
const listen = f => { root.onclick = f }

/* ── The feed ── */
function feed() {
  let posts = null, now = [], rooms = [], online = []
  seen ||= readSeen()
  root.innerHTML = `<header class="cl-head"><h1>Class</h1><div>${S.amMod() ? `<button type="button" class="cl-ib" data-do="mod" aria-label="Moderator tools">${I.shield}<i class="dot"${reports.length ? "" : " hidden"}></i></button>` : ""}<button type="button" class="cl-ib" data-do="me" aria-label="My profile"></button></div></header>
    <div class="cl-main"><section aria-label="What people are up to"><div class="cl-now"></div></section>
    <button type="button" class="lg-gateb"></button>
    <button type="button" class="cl-ask" data-do="write"></button>
    <div class="cl-tabs" role="group" aria-label="Show"><button type="button" data-only="all">All</button><button type="button" data-only="q">Questions</button><button type="button" data-only="people"></button></div>
    <div class="cl-list" aria-live="polite"><div class="cl-post wait"></div><div class="cl-post wait"></div><div class="cl-post wait"></div></div><button type="button" class="rd-text" data-do="older" hidden>Show older</button></div>
    <aside class="cl-side" aria-label="People"></aside>`
  root.classList.add("wide")
  const drawNow = () => {
    const on = onNow(now), mine = on.find(x => x.id === S.myUid()), me = person(S.myUid())
    const one = (p, x, name) => `<button type="button" data-do="who" data-uid="${esc(p.id)}"><span class="cl-bub${x ? "" : " add"}"><span>${x ? esc(noteOf(x)) : "Add a note"}</span></span>${faceOn(p, x)}<span>${name}</span></button>`
    $(".cl-now").innerHTML = one(me, mine, "You") + on.filter(x => x !== mine && person(x.id)).map(x => one(person(x.id), x, esc(person(x.id).name))).join("")
    const at = Date.now(), seats = openRooms(rooms, now, at).flatMap(r => r.seats), here = new Set(online.filter(o => ms(o.until) > at).map(o => o.id))
    gate($(".lg-gateb"), seats, go)
    const all = peopleHTML(on, rooms, here)
    $(".cl-side").innerHTML = `<h2 class="cl-n">People ${everyone().size}</h2>` + all
    if (only === "people") $(".cl-list").innerHTML = all
  }
  const draw = () => {
    const me = person(S.myUid())
    $(".cl-head [data-do=me]").innerHTML = face(me, "s")
    $("[data-do=write]").innerHTML = `${face(me, "s")}<span>Ask or share something</span>${I.photo}`
    if (only === "people" && wide.matches) only = "all"   // the list is already beside the feed
    $("[data-only=people]").textContent = "People " + everyone().size
    root.querySelectorAll("[data-only]").forEach(b => b.setAttribute("aria-pressed", b.dataset.only === only))
    drawNow()
    if (!posts) return
    if (only === "people") { $(".cl-list").innerHTML = ""; $("[data-do=older]").hidden = true; return drawNow() }
    const list = newest(posts).filter(p => only === "all" || p.kind === "q")
    $(".cl-list").innerHTML = list.map(p => postHTML(p, { seen: { ...seen, posts: { ...seen.posts, ...saw.now } } })).join("") ||
      `<div class="cl-mid none">${I.chat}<h2>${only === "q" ? "No questions yet" : "It's quiet in here"}</h2><p>${only === "q" ? "Stuck on something? You're probably not the only one." : "Say hi, share your notes or ask the first question."}</p></div>`
    $("[data-do=older]").hidden = posts.length < limit
    wakePhotos(root); settle()
  }
  redraw = draw
  draw()
  let stopFeed
  const wide = matchMedia("(min-width:1000px)")
  const load = () => { stopFeed?.(); stopFeed = S.watchFeed(limit, l => {
    const first = !posts
    posts = l; draw()
    writeSeen({ at: Math.max(Date.now(), ...l.map(p => ms(p.lastAt))), posts: {} })   // seen from the next visit on
    if (first && !scrollY) rise(root.querySelectorAll(".cl-list>.cl-post"))
  }, () => { $(".cl-list").innerHTML = `<p class="cl-hint">Couldn't load the posts. Check your internet.</p>` }) }
  load()
  const tick = setInterval(draw, 6e4)
  keep(() => stopFeed(), S.watchNow(l => { now = l; drawNow() }), S.watchRooms(l => { rooms = l; drawNow() }), S.watchOnline(l => { online = l; drawNow() }), () => clearInterval(tick), () => wide.removeEventListener("change", draw))
  wide.addEventListener("change", draw)
  const each = tap(id => posts?.find(p => p.id === id))
  listen(async e => {
    const o = e.target.closest("[data-only]"), b = e.target.closest("[data-do]")
    if (o) { only = o.dataset.only; return draw() }
    if (b?.dataset.do === "who") { const id = b.dataset.uid; return id === S.myUid() ? myStatus(now, b) : openPerson(id, onNow(now).find(x => x.id === id), b, rooms) }
    if (!b) return
    const act = b.dataset.do
    if (act === "me") return go("class.html?me=1")
    if (act === "mod") return modTools(b)
    if (act === "older") { limit += 30; return load() }
    if (act === "write") return compose({ tasks: await taskList().catch(() => []), kind: only === "q" ? "q" : "p", from: b, onSent: refresh })
    each(e)
  })
}
/** Someone tapped a note or a name: what they're up to, and where to go from there. */
function openPerson(uid, x, from, rooms = []) {
  const p = person(uid)
  if (!p) return
  const need = x && stateOf(x) === "help", room = inLounge(x) && rooms.find(r => r.id === x.seat.room)
  const s = sheet(p.name, `<div class="cl-pers">${faceOn(p, x, "l")}<div>${x ? `<b>${room ? "In the lounge" : STATES[stateOf(x)][1]}</b>` : ""}<p>${esc(x?.note || (room ? room.name : x ? "" : "No note right now"))}</p></div></div>
    ${room && mayEnter(room, S.myUid(), S.amMod()) ? line(I.people, "Join them in " + room.name, "", `data-go="${esc(roomURL(room.id))}"`) : ""}
    ${x?.post ? line(I.chat, need ? "Help " + p.name : "See the question", "", `data-go="class.html?post=${esc(x.post)}"`) : ""}
    ${x?.task ? `<button type="button" class="rd-opt line" data-go="class.html?task=${encodeURIComponent(x.task)}"><i>${coin({ name: x.taskName, subject: x.subject })}</i><span><b>${esc(x.taskName)}</b><small>See its questions</small></span></button>` : ""}
    ${line(I.people, "See posts", "", `data-go="class.html?who=${encodeURIComponent(uid)}"`)}<div class="lg-mod"></div>`, from)
  if (uid !== S.myUid()) S.skinOf(uid).then(v => { if (v) s.$(".lg-mod").innerHTML = S.amMod() ? line(I.bin, "Remove their drawn avatar", "They go back to the usual look", `data-a="skin"`) : line(I.flag, "Report their avatar", "A moderator will look at it", `data-a="skin"`) })
  s.el.addEventListener("click", async e => {
    const b = e.target.closest("[data-go],[data-a=skin]")
    if (b?.dataset.a) { const mod = S.amMod(); if (await trying(b, () => mod ? S.dropSkin(uid) : S.reportSkin(uid))) { s.shut(); say(mod ? "Avatar removed" : "Reported", { icon: mod ? "bin" : "flag" }) } return }
    if (b) { await s.shut(); go(b.dataset.go) }
  })
}
const myStatus = async (now, from) => openStatus({ now: now.find(x => x.id === S.myUid()), tasks: (await taskList().catch(() => [])).filter(t => t.type !== "marker"), from })
/** Everyone in Class. now: who shares something. online: a Set of ids. */
function peopleHTML(now, rooms, online) {
  const lounge = x => { const r = inLounge(x) && rooms.find(r => r.id === x.seat.room); return r && r.name + ", " + roomTime(seatsIn(now, r.id, Date.now())) }
  const by = new Map(now.map(x => [x.id, x]))
  return peopleGroups(everyone().values(), now, online).map(g => `<h2 class="cl-grp">${g.title} ${g.list.length}</h2>` + g.list.map(p => { const x = by.get(p.id); return `<button type="button" class="cl-row" data-do="who" data-uid="${esc(p.id)}">${faceOn(p, x)}<span>${esc(p.name)}${p.id === S.myUid() ? " (you)" : ""}${p.mod ? ` <em class="cl-mod">Moderator</em>` : ""}${x ? `<small>${esc(lounge(x) || [x.note, x.taskName && (x.note ? "on " : "") + x.taskName].filter(Boolean).join(", "))}</small>` : ""}</span></button>` }).join("")).join("")
}

/* ── One post and its replies ── */
function onePost(id) {
  let post, list = null, hide = false
  root.innerHTML = back("") + `<div class="cl-one"></div><h2 class="cl-n"></h2><div class="cl-list" aria-live="polite"></div>
    <form class="cl-bar" hidden><button type="button" class="cl-as" data-do="as" aria-pressed="false"></button><div><textarea rows="1" maxlength="${MAX_TEXT}"></textarea><button class="cl-send" aria-label="Send">${I.send}</button></div></form>`
  const bar = $(".cl-bar"), box = $("textarea"), as = $(".cl-as")
  const drawAs = () => {
    const w = post?.kind === "p" ? "Replying" : "Answering"
    as.innerHTML = `${face(hide ? null : person(S.myUid()), "xs")}<span>${hide ? w + " without your name" : w + " as " + esc(person(S.myUid())?.name)}</span><em>${hide ? "Show" : "Hide name"}</em>`
    as.setAttribute("aria-pressed", hide)
    box.placeholder = post?.kind === "p" ? "Write a reply" : "Write an answer"; box.setAttribute("aria-label", box.placeholder)
  }
  const draw = () => {
    if (post === undefined) return
    bar.hidden = !post
    if (!post) { $(".cl-one").innerHTML = `<div class="cl-mid none"><h2>This was deleted</h2><p>There's nothing here any more.</p></div>`; $(".cl-list").innerHTML = $(".cl-n").textContent = ""; return }
    $("h1").textContent = post.kind === "q" ? "Question" : "Post"
    $(".cl-one").innerHTML = postHTML(post, { open: true })
    $(".cl-n").textContent = list?.length ? repliesWord(post.kind, list.length) : ""
    if (list) $(".cl-list").innerHTML = oldest(list).map(r => postHTML(r, { reply: true })).join("") || `<p class="cl-hint">${post.kind === "q" ? "No answers yet. Know this one?" : "No replies yet."}</p>`
    drawAs(); wakePhotos(root)
    if (isNew(post, { ...readSeen(), posts: saw.now })) saw(post.id)
  }
  redraw = draw
  const bad = () => { $(".cl-one").innerHTML = `<p class="cl-hint">Couldn't load this. Check your internet.</p>` }
  keep(S.watchPost(id, p => { post = p; draw() }, bad), S.watchReplies(id, l => { list = l; draw() }))
  box.onkeydown = e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) bar.requestSubmit() }
  bar.onsubmit = async e => {
    e.preventDefault()
    const text = box.value.trim()
    if (!text) return box.focus()
    let rid
    if (!await trying($(".cl-send"), async () => { rid = await S.reply(id, text, hide) }, "That didn't send. Your words are still here.")) return
    S.tell({ post: id, reply: rid })
    box.value = ""
    saw(id)
    root.querySelector(".cl-list>:last-child")?.scrollIntoView({ block: "center", behavior: "smooth" })
  }
  const each = tap(() => post)
  listen(e => {
    const b = e.target.closest("[data-do]")
    if (b?.dataset.do === "as") { hide = !hide; return drawAs() }
    const rid = b?.dataset.do === "menu" && b.closest(".cl-list") && b.closest(".cl-post").dataset.id
    if (rid) return menu({ ...post, reply: list.find(r => r.id === rid) }, { rid, from: b })
    if (b?.dataset.do === "menu") return menu(post, { from: b, gone: leave })
    each(e)
  })
}

/* ── One task ── */
async function oneTask(id) {
  root.innerHTML = back("") + `<div class="cl-t"></div><div class="cl-sec"></div>`
  listen(e => { if (e.target.closest("[data-do=back]")) leave() })
  let live = true, sec = null
  keep(() => { live = false; sec?.stop() })
  const t = await S.taskById(id).catch(() => null)
  if (!live) return
  if (!t) { $(".cl-t").innerHTML = `<div class="cl-mid none"><h2>This homework is gone</h2><p>Its questions are still in the feed.</p></div>`; return }
  redraw = () => { $(".cl-t").innerHTML = `<div class="cl-thead">${coin(t, 52)}<h2>${esc(t.name)}</h2></div>`; sec?.redraw() }
  redraw()
  sec = taskSection($(".cl-sec"), t, { go })
}

/* ── One person ── */
function onePerson(uid) {
  let posts = null, now = []
  root.innerHTML = back("") + `<div class="cl-mid"></div><h2 class="cl-n">Posts</h2><div class="cl-list"></div>`
  redraw = () => {
    const p = person(uid), on = onNow(now).find(x => x.id === uid)
    $(".cl-mid").innerHTML = p ? `${face(p, "l")}<h1>${esc(p.name)}</h1><p>${p.mod ? "Moderator" : ""}${p.mod && on ? ", " : ""}${on ? inLounge(on) ? "In the lounge now" : on.taskName ? "On " + esc(on.taskName) + " now" : "" : ""}</p>${uid === S.myUid() ? `<button type="button" class="cl-on" data-do="edit">Edit my profile</button>` : ""}` : `${face(null, "l")}<h1>Left Class</h1>`
    if (posts) $(".cl-list").innerHTML = newest(posts).map(x => postHTML(x)).join("") || `<p class="cl-hint">Nothing posted yet.</p>`
    wakePhotos(root)
  }
  redraw()
  keep(S.watchBy(uid, l => { posts = l; refresh() }), S.watchNow(l => { now = l; refresh() }))
  const each = tap(id => posts?.find(p => p.id === id))
  listen(e => e.target.closest("[data-do=edit]") ? go("class.html?me=1") : each(e))
}

/* ── Nickname, picture and colour ── */
function showMe() {
  const old = person(S.myUid()), d = old ? { ...old } : { name: "", color: COLORS[Math.floor(Math.random() * COLORS.length)] }
  root.innerHTML = (old ? back("My profile") : "") + `<form novalidate><div class="cl-mid ${old ? "" : "top"}"><span class="cl-faceb"></span><label class="cl-picb">${I.photo}<span></span><input type="file" id="clPic" accept="image/*"></label><button type="button" class="rd-text" data-do="nopic">Remove it</button>${old ? "" : `<h1>How should we show you?</h1>`}</div>
    <label class="cl-lab" for="clName">Nickname</label><div class="cl-field"><input class="cl-in" id="clName" maxlength="40" autocomplete="nickname" value="${esc(d.name)}"></div><p class="cl-hint">Everyone in Class sees your nickname and picture, not your real name.</p>
    <div class="cl-cols"><span class="cl-lab" id="clC">Colour</span><div class="cl-pick" role="group" aria-labelledby="clC">${COLORS.map((c, i) => `<button type="button" data-color="${c}" style="--c:${c}" aria-label="Colour ${i + 1}"></button>`).join("")}</div></div>
    ${old ? line(I.hide, "Your look in the lounge", "Hair, face and what's on your table", `data-do="look"`) : ""}<button class="rd-btn">${old ? "Save" : "Join Class"}</button>${old ? `<button type="button" class="rd-text" data-do="mine">See my posts</button>` : ""}</form>`
  const draw = () => {
    $(".cl-faceb").innerHTML = face({ ...d, name: cleanName($("#clName").value) }, "l")
    $(".cl-picb span").textContent = d.pic ? "Change picture" : "Add a picture"
    $("[data-do=nopic]").hidden = !d.pic; $(".cl-cols").hidden = !!d.pic   // the colour only shows behind initials
    root.querySelectorAll("[data-color]").forEach(b => b.setAttribute("aria-pressed", b.dataset.color === d.color))
  }
  draw()
  $("#clName").oninput = draw
  $("#clPic").onchange = async e => {
    const f = e.target.files[0]
    e.target.value = ""
    if (!f) return
    try { d.pic = (await shrink(f, true)).src; draw() } catch (x) { say("Couldn't open that picture", { sub: "Try a JPEG or PNG.", icon: "alert" }) }
  }
  listen(e => {
    const b = e.target.closest("[data-color],[data-do]")
    if (!b) return
    if (b.dataset.do === "back") return leave()
    if (b.dataset.do === "mine") return go("class.html?who=" + encodeURIComponent(S.myUid()))
    if (b.dataset.do === "look") return openLook(b)
    if (b.dataset.do === "nopic") delete d.pic
    if (b.dataset.color) d.color = b.dataset.color
    draw()
  })
  $("form").onsubmit = async e => {
    e.preventDefault()
    const box = $("#clName"), b = $(".rd-btn"), name = cleanName(box.value), wrong = nameProblem(name)
    if (wrong) return flag(box, wrong)
    let taken = false
    const ok = await trying(b, async () => { taken = await S.nameTaken(name); if (!taken) await S.saveProfile({ ...d, name }, old) })
    if (taken) return flag(box, "Someone already has that nickname.")
    if (!ok) return
    say(old ? "Saved" : "You're in, " + name, { icon: "me" })
    if (old) return leave()
    readSeen(); history.replaceState(null, "", location.search.includes("me=") ? "class.html" : location.href); show()
  }
}

/* ── Moderators ── */
async function modTools(from) {
  const code = await S.getCode().catch(() => ""), n = groupReports(reports).length
  const s = sheet("Moderator tools", `${line(I.people, "Class code", code || "Not set yet, so nobody can join", `data-a="copy"${code ? "" : " disabled"}`, code ? `<em>Copy</em>` : "")}
    ${line(I.fresh, "Make a new code", "People already in stay in", `data-a="new"`)}${line(I.flag, "Reports", n ? `${n} to look at` : "Nothing to look at", `data-a="reports"`, n ? `<em class="cl-mod">${n}</em>` : "")}
    ${line(I.hide, "People", "Remove someone, or let them back in", `data-a="people"`)}`, from)
  s.el.addEventListener("click", async e => {
    const b = e.target.closest("[data-a]"), a = b?.dataset.a
    if (a === "copy") { try { await navigator.clipboard.writeText(code); say("Code copied", { sub: code }) } catch (x) { say(code, { icon: "me" }) } }
    if (a === "new") {
      if (code && !b.dataset.sure) { b.dataset.sure = 1; b.querySelector("b").textContent = "Tap again to replace the code"; return }
      const c = newCode()
      if (await trying(b, () => S.setCode(c))) { await s.shut(); modTools(from) }
    }
    if (a === "reports") { await s.shut(); showReports(from) }
    if (a === "people") { await s.shut(); showPeople(from) }
  })
}
async function showReports(from) {
  const list = await Promise.all(groupReports(reports).map(async g => ({ ...g, it: await (g.skin ? S.skinOf(g.skin) : g.room ? S.reportedLine(g.room, g.line) : S.reported(g.post, g.reply)).catch(() => null) })))
  const s = sheet("Reports", list.map((g, i) => `<div class="cl-rep" data-i="${i}">${g.skin && g.it ? `<p class="cl-tx">${esc(person(g.skin)?.name || "Left Class")}</p><div class="lg-parts">${Object.values(g.it).map(v => `<img src="${esc(v)}" alt="">`).join("")}</div>` : `<p class="cl-tx">${g.it ? words1(g.it) : "Already deleted."}</p>`}<p class="cl-hint">${g.ids.length === 1 ? "1 person" : g.ids.length + " people"} reported this ${g.skin ? "avatar" : g.room ? "lounge message" : g.reply ? "reply" : "post"}</p><div>${g.it && !g.skin ? `<button type="button" class="cl-on" data-a="see">See it</button>` : ""}<button type="button" class="cl-on" data-a="ok">${g.it ? "It's fine" : "Clear"}</button>${g.it ? `<button type="button" class="cl-on bad" data-a="del">Delete</button>` : ""}</div></div>`).join("") || `<p class="cl-hint">Nothing to look at.</p>`, from)
  s.el.addEventListener("click", async e => {
    const b = e.target.closest("[data-a]")
    if (!b) return
    const row = b.closest(".cl-rep"), g = list[row.dataset.i], a = b.dataset.a
    if (a === "see") { await s.shut(); return go(g.room ? roomURL(g.room) : "class.html?post=" + g.post) }
    if (a === "del" && !b.dataset.sure) { b.dataset.sure = 1; b.textContent = "Tap again"; return }
    if (await trying(b, async () => { if (a === "del") await (g.skin ? S.dropSkin(g.skin) : g.room ? S.dropLine(g.room, g.line) : g.reply ? S.removeReply(g.post, g.reply) : S.removePost(g.it)); await S.dropReports(g.ids) })) { row.remove(); say(a === "del" ? "Deleted" : "Cleared", { icon: a === "del" ? "bin" : "check" }) }
  })
}
const words1 = it => esc(it.text.length > 200 ? it.text.slice(0, 200) + "..." : it.text)
async function showPeople(from) {
  let who
  if (!await trying(null, async () => { who = await S.members() }, "Couldn't load the list. Try again.")) return
  const name = id => person(id)?.name || "No nickname yet"
  const row = (id, a, label) => `<div class="cl-row" data-uid="${esc(id)}">${face(person(id), "s")}<span>${esc(name(id))}</span>${a ? `<button type="button" class="cl-on" data-a="${a}">${label}</button>` : `<small>Moderator</small>`}</div>`
  const inside = [...new Set([...who.joined, ...[...everyone().values()].filter(p => p.mod).map(p => p.id)])].filter(id => !who.out.includes(id)).sort((a, b) => name(a).localeCompare(name(b)))
  const s = sheet("People", inside.map(id => row(id, person(id)?.mod ? "" : "out", "Remove")).join("") + (who.out.length ? `<h2 class="cl-n">Removed</h2>` + who.out.map(id => row(id, "in", "Let back in")).join("") : "") || `<p class="cl-hint">Nobody has joined yet.</p>`, from)
  s.el.addEventListener("click", async e => {
    const b = e.target.closest("[data-a]")
    if (!b) return
    const uid = b.closest("[data-uid]").dataset.uid, out = b.dataset.a === "out"
    if (out && !b.dataset.sure) { b.dataset.sure = 1; b.textContent = "Tap again"; b.classList.add("bad"); return }
    who.named = name(uid)
    if (await trying(b, () => out ? S.removePerson(uid, person(uid)?.name) : S.letBack(uid))) { b.closest(".cl-row").remove(); say(out ? who.named + " is out" : "They can join again", { sub: out ? "Their posts stay until you delete them." : "They need to type the code.", icon: "me" }) }
  })
}
