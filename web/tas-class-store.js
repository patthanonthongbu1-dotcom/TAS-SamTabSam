/* ─────────────────────────────────────────────────────────────
   Class: everything that reads or saves. firestore.rules decides what is
   allowed; the writes here are shaped the way it asks (a post, its author
   and its photo in one go). firestore-class.check.mjs tests the rules.
   ───────────────────────────────────────────────────────────── */
import {
  doc, collection, getDoc, getDocs, setDoc, deleteDoc, onSnapshot, query, where, orderBy, limit,
  writeBatch, serverTimestamp, increment, Timestamp, updateDoc, deleteField, arrayUnion,
} from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js"
import { ms } from "./tas-class-state.js"

let db = null, me = null, mod = false, who = null
export const setClass = (d, user, isMod) => { db = d; who = user; me = user.uid; mod = !!isMod }
export const myUid = () => me
export const amMod = () => mod

const at = (...p) => doc(db, ...p), all = (...p) => collection(db, ...p)
const row = d => ({ ...d.data({ serverTimestamps: "estimate" }), id: d.id })
const rows = s => s.docs.map(row)
const watch = (q, cb, bad) => onSnapshot(q, s => cb(rows(s)), e => { console.warn("Class:", e.code || e); bad?.(e) })

/* ── Getting in ── */
export const isIn = async () => mod || (await getDoc(at("classJoin", me))).exists()
export const isBlocked = async () => { try { return (await getDoc(at("classBlocked", me))).exists() } catch (e) { return false } }
export const join = code => setDoc(at("classJoin", me), { code, at: serverTimestamp() })

/* ── People ── */
export const watchPeople = (cb, bad) => watch(all("classProfiles"), l => cb(new Map(l.map(p => [p.id, p]))), bad)
export async function nameTaken(name) {
  const s = await getDoc(at("classNames", name.toLowerCase()))
  return s.exists() && s.data().uid !== me
}
/** old: the profile being replaced, or nothing the first time. */
export function saveProfile({ name, color, pic, look }, old) {
  const b = writeBatch(db), key = name.toLowerCase(), was = old?.name?.toLowerCase()
  b.set(at("classProfiles", me), { name, color, mod, ...(pic ? { pic } : {}), ...(look ? { look } : {}) })
  if (key !== was) { b.set(at("classNames", key), { uid: me }); if (was) b.delete(at("classNames", was)) }
  return b.commit()
}

/* ── Posts and replies ── */
export const watchFeed = (n, cb, bad) => watch(query(all("classPosts"), orderBy("at", "desc"), limit(n)), cb, bad)
export const watchTask = (task, cb, bad) => watch(query(all("classPosts"), where("task", "==", task)), cb, bad)
export const watchBy = (uid, cb, bad) => watch(query(all("classPosts"), where("uid", "==", uid)), cb, bad)
export const watchPost = (id, cb, bad) => onSnapshot(at("classPosts", id), s => cb(s.exists() ? row(s) : null), e => { console.warn("Class:", e.code); bad?.(e) })
export const watchReplies = (id, cb, bad) => watch(all("classPosts", id, "replies"), cb, bad)
/** Posts that moved since a moment, for the badges. */
export const movedSince = async t => rows(await getDocs(query(all("classPosts"), where("lastAt", ">", Timestamp.fromMillis(t)), orderBy("lastAt", "desc"), limit(50))))

const said = (text, hid) => ({ text, hid, at: serverTimestamp(), ...(hid ? {} : { uid: me }) })
const onTask = t => ({ task: t.id, taskName: t.name, subject: t.subject || "" })

export async function send({ kind, text, hid, task, photo }) {
  const ref = doc(all("classPosts")), b = writeBatch(db)
  b.set(ref, { kind, ...said(text, hid), n: 0, lastAt: serverTimestamp(), photo: !!photo, ...(task ? onTask(task) : {}) })
  b.set(at("classAuthors", ref.id), { uid: me, post: ref.id })
  if (photo) b.set(at("classPhotos", ref.id), photo)
  await b.commit()
  return ref.id
}
export async function reply(post, text, hid) {
  const ref = doc(all("classPosts", post, "replies")), b = writeBatch(db)
  b.set(ref, said(text, hid))
  b.set(at("classAuthors", post + "_" + ref.id), { uid: me, post, reply: ref.id })
  b.update(at("classPosts", post), { n: increment(1), lastId: ref.id, lastAt: serverTimestamp() })
  await b.commit()
  return ref.id
}
/** Who wrote a hidden one: only answers for your own, or for a moderator. */
export const authorOf = async (post, rid) => {
  try { return (await getDoc(at("classAuthors", rid ? post + "_" + rid : post))).data()?.uid || null } catch (e) { return null }
}
// ponytail: one batch holds 500 writes, so a post with more than about 240 replies can't be deleted
export async function removePost(p) {
  const b = writeBatch(db)
  for (const r of (await getDocs(all("classPosts", p.id, "replies"))).docs) { b.delete(r.ref); b.delete(at("classAuthors", p.id + "_" + r.id)) }
  if (p.photo) b.delete(at("classPhotos", p.id))
  b.delete(at("classAuthors", p.id)); b.delete(at("classPosts", p.id))
  return b.commit()
}
export function removeReply(post, rid) {
  const b = writeBatch(db)
  b.delete(at("classPosts", post, "replies", rid)); b.delete(at("classAuthors", post + "_" + rid))
  b.update(at("classPosts", post), { n: increment(-1), goneId: rid })
  return b.commit()
}
const photos = new Map()
export const photoOf = id => {
  if (!photos.has(id)) photos.set(id, getDoc(at("classPhotos", id)).then(s => s.data() || null).catch(() => { photos.delete(id); return null }))
  return photos.get(id)
}

/* ── Telling people: netlify/functions/class-notify.js ──
   Only ids are sent. If it fails, the post is still saved and the badge
   inside TAS still shows, so nobody is bothered with an error. */
const ALERTS = "/.netlify/functions/class-notify"
let discord = null
export const hasDiscord = () => discord ||= fetch(ALERTS).then(r => r.json()).then(r => r.discord === true).catch(() => false)
export const tell = async what => {
  try { await fetch(ALERTS, { method: "POST", keepalive: true, headers: { "Content-Type": "application/json", Authorization: "Bearer " + await who.getIdToken() }, body: JSON.stringify(what) }) } catch (e) {}
}

/* ── On it now ── */
let mine = null   // your own row, so a note never takes your seat away and a seat never takes your note
export const watchNow = (cb, bad) => watch(query(all("classNow"), where("until", ">", Timestamp.now())), l => { mine = l.find(x => x.id === me) || null; cb(l) }, bad)
const seated = () => ms(mine?.seat?.until) > Date.now() ? mine.seat : null
const when = n => Timestamp.fromMillis(n)
/** note, a class task, or both. post: the question asked along with it. */
export const goOn = (task, { note = "", state = "work", until = Date.now() + 36e5, post = "" } = {}) =>
  setDoc(at("classNow", me), { ...(task ? onTask(task) : {}), ...(note ? { note } : {}), ...(post ? { post } : {}), state, until: when(Math.max(until, ms(seated()?.until))), ...(seated() ? { seat: seated() } : {}) })
export const stopNow = () => seated() ? setDoc(at("classNow", me), { state: "work", until: seated().until, seat: seated() }) : deleteDoc(at("classNow", me))

/* ── The lounge ── */
export const watchRooms = (cb, bad) => watch(all("classRooms"), cb, bad)
export const watchRoom = (id, cb, bad) => onSnapshot(at("classRooms", id), s => cb(s.exists() ? row(s) : null), e => { console.warn("Class:", e.code); bad?.(e) })
const noted = () => { const { task, taskName, subject, note, state, post, until } = mine || {}; return ms(until) > Date.now() && (note || task) ? { ...(task ? { task, taskName, subject } : {}), ...(note ? { note } : {}), ...(post ? { post } : {}), state: state || "work" } : null }
/** Take a seat, or keep it. seat: { start, focus, sat, until } in ms. */
export async function sit(room, seat) {
  const save = keep => {
    const b = writeBatch(db)
    b.set(at("classNow", me), { ...(keep || { state: "work" }), until: when(Math.max(keep ? ms(mine.until) : 0, seat.until)), seat: { room, focus: seat.focus, start: when(seat.start), sat: when(seat.sat), until: when(seat.until) } })
    b.update(at("classRooms", room), { used: serverTimestamp() })
    return b.commit()
  }
  const keep = noted()
  // The homework in their note may have been renamed since; the seat matters more
  try { await save(keep) } catch (e) { if (!keep?.task || e.code !== "permission-denied") throw e; await save(null) }
}
export async function stand(room) {
  const keep = noted()
  await (keep ? setDoc(at("classNow", me), { ...keep, until: mine.until }) : deleteDoc(at("classNow", me)))
  updateDoc(at("classRooms", room), { used: serverTimestamp() }).catch(() => {})   // it may be closed already
}
const asked = (b, room, roomName, to) => b.set(at("classInvites", room + "_" + to), { room, roomName, to, by: me, byName: myName, at: serverTimestamp() })
let myName = ""
export const setMyName = n => { myName = n }
/** r: { name, subject, task, focus, open, keep }. invited: who to ask along; a locked room lets them in too. */
export async function makeRoom({ name, subject, task, focus, open, keep }, invited) {
  const ref = doc(all("classRooms")), b = writeBatch(db)
  b.set(ref, { name, subject, ...(task ? { task: task.id, taskName: task.name } : {}), focus, open, keep, guests: open ? [] : invited, by: me, at: serverTimestamp(), used: serverTimestamp() })
  invited.forEach(to => asked(b, ref.id, name, to))
  await b.commit()
  return ref.id
}
/** inside: who is sitting there now. Locking the room mustn't lock them out. */
export const editRoom = (id, { name, subject, task, focus, open, keep }, inside) => updateDoc(at("classRooms", id), { name, subject, focus, open, keep, task: task?.id || deleteField(), taskName: task?.name || deleteField(), ...(!open && inside.length ? { guests: arrayUnion(...inside) } : {}) })
export async function closeRoom(id) {
  const lines = await getDocs(all("classRooms", id, "talk"))
  for (let i = 0; i < lines.docs.length; i += 400) { const b = writeBatch(db); lines.docs.slice(i, i + 400).forEach(d => b.delete(d.ref)); await b.commit() }
  return deleteDoc(at("classRooms", id))
}
/** False when they were already asked in the last hour. */
export async function invite(r, to) {
  try {
    const b = writeBatch(db)
    asked(b, r.id, r.name, to)
    if (!r.open && !r.guests.includes(to)) b.update(at("classRooms", r.id), { guests: arrayUnion(to) })
    await b.commit(); return true
  } catch (e) { if (e.code === "permission-denied") return false; throw e }
}
export const watchInvites = (cb, bad) => watch(query(all("classInvites"), where("to", "==", me)), cb, bad)
export const sayNo = id => updateDoc(at("classInvites", id), { no: true })
export const watchTalk = (room, cb, bad) => watch(query(all("classRooms", room, "talk"), orderBy("at", "desc"), limit(50)), cb, bad)
export const sayIn = (room, text) => setDoc(doc(all("classRooms", room, "talk")), { text, uid: me, at: serverTimestamp() })
export const dropLine = (room, line) => deleteDoc(at("classRooms", room, "talk", line))
export const reportLine = (room, line) => setDoc(at("classReports", room + "_" + line + "_" + me), { room, line, by: me, at: serverTimestamp() })
export const reportedLine = async (room, line) => { const s = await getDoc(at("classRooms", room, "talk", line)); return s.exists() ? row(s) : null }
export const watchOnline = (cb, bad) => watch(query(all("classOnline"), where("until", ">", Timestamp.now())), cb, bad)

/* ── Keeping it safe ── */
export const report = (post, rid) => setDoc(at("classReports", post + "_" + (rid || "") + "_" + me), { post, ...(rid ? { reply: rid } : {}), by: me, at: serverTimestamp() })
export const getCode = async () => (await getDoc(at("classSecret", "code"))).data()?.code || ""
export const setCode = code => setDoc(at("classSecret", "code"), { code })
export const watchReports = (cb, bad) => watch(all("classReports"), cb, bad)
export const reported = async (post, rid) => { const s = await getDoc(rid ? at("classPosts", post, "replies", rid) : at("classPosts", post)); return s.exists() ? row(s) : null }
export function dropReports(ids) { const b = writeBatch(db); ids.forEach(i => b.delete(at("classReports", i))); return b.commit() }
export const members = async () => { const [i, o] = await Promise.all([getDocs(all("classJoin")), getDocs(all("classBlocked"))]); return { joined: i.docs.map(d => d.id), out: o.docs.map(d => d.id) } }
/* ── Avatars drawn by hand: { head, body, hand, thing, awake, shut, talk, happy }, whichever they made ── */
export const watchSkin = (uid, cb) => onSnapshot(at("classSkins", uid), s => cb(s.data() || null), e => { console.warn("Class:", e.code); cb(null) })
export const skinOf = async uid => { try { return (await getDoc(at("classSkins", uid))).data() || null } catch (e) { return null } }
export const saveSkin = s => setDoc(at("classSkins", me), s)
export const dropSkin = uid => deleteDoc(at("classSkins", uid))
export const reportSkin = uid => setDoc(at("classReports", "skin_" + uid + "_" + me), { skin: uid, by: me, at: serverTimestamp() })

export function removePerson(uid, name) {
  const b = writeBatch(db)
  b.set(at("classBlocked", uid), { at: serverTimestamp() }); b.delete(at("classJoin", uid)); b.delete(at("classNow", uid)); b.delete(at("classOnline", uid)); b.delete(at("classSkins", uid))
  b.delete(at("classProfiles", uid)); if (name) b.delete(at("classNames", name.toLowerCase()))
  return b.commit()
}
export const letBack = uid => deleteDoc(at("classBlocked", uid))

/* ── What the page needs from the rest of TAS ── */
export const subjectList = async () => { try { return (await getDoc(at("subjects", "list"))).data()?.items || [] } catch (e) { return [] } }
/** Class tasks worth asking about: due in the last two weeks or later. */
export const classTasks = async from => rows(await getDocs(query(all("tasks"), where("end", ">=", from))))
export const taskById = async id => { const s = await getDoc(at("tasks", id)); return s.exists() ? row(s) : null }
/** What this person's To Do points at: their own tasks, any older class ones, and what's ticked. */
export async function mineToPick(refs, known) {
  const [own, done] = await Promise.all([getDocs(all("userTasks", me, "tasks")), getDoc(at("userDone", me))])
  const have = new Set([...known.map(t => t.id), ...own.docs.map(d => d.id)])
  const older = await Promise.all(refs.filter(r => !have.has(r)).map(taskById))
  return { own: rows(own).map(t => ({ ...t, _personal: true })), older: older.filter(Boolean), done: done.data()?.done || {} }
}
