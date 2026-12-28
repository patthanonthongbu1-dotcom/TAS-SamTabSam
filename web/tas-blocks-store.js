/* ─────────────────────────────────────────────────────────────
   TAS Blocks — Firestore layer.

   Owns `dayPlans/{uid}/days/{YYYY-MM-DD}` and nothing else. One
   document per day holding one `blocks` array: a drag rewrites the
   order of every block in the day, and as one document that is one
   write rather than one per block.

   Writes are debounced per day, like the To Do reorder: typing,
   ticking and dragging come in bursts and only the last state of
   the day needs to land. An emptied day is deleted rather than
   left behind as a doc with an empty array.
   ───────────────────────────────────────────────────────────── */

import { collection, doc, getDoc, getDocs, setDoc, deleteDoc, updateDoc, query, where, documentId, limit, onSnapshot }
  from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js"
import { sanitizeDay, emptyDay, sanitizeProposal } from "./tas-blocks-state.js"
import * as Local from "./tas-blocks-local.js"
import { sanitizeIdeas } from "./tas-ideas.js"
import { sanitizeChanges } from "./tas-claude-changes.js"

// Signed out (uid null) every read and write goes to the device instead.
const store = () => globalThis.localStorage

export const SAVE_DEBOUNCE_MS = 500

let _db = null
export function initBlocksStore(db) { _db = db }

const days = uid => collection(_db, "dayPlans", uid, "days")

/* Every day from `fromKey` to `toKey` inclusive, as { key: day }.
   Doc ids are YYYY-MM-DD, which sort the same as the dates they name,
   so a month is one range query on the id. Returns null when the read
   failed, so the caller can tell "nothing planned" from "offline". */
export async function loadRange(uid, fromKey, toKey) {
  if (!uid) return Local.rangeOf(store(), Local.GUEST_KEY, fromKey, toKey)
  if (!_db) return null
  try {
    const snap = await getDocs(query(days(uid),
      where(documentId(), ">=", fromKey), where(documentId(), "<=", toKey)))
    const out = {}
    snap.forEach(d => { out[d.id] = sanitizeDay(d.data()) })
    return out
  } catch (e) {
    console.warn("Could not load day plans:", e)
    return null
  }
}

/* The doc as written: start and bedtime only when set, since Firestore
   refuses undefined and a missing one means "the default". */
export function dayDoc(day) {
  const out = { v: 2, updatedAt: Date.now(), blocks: day.blocks }
  if (day.start) out.start = day.start
  if (day.bedtime) out.bedtime = day.bedtime
  return out
}

/* Whole-document write, no merge: `blocks` is held in full, and a merge
   would keep deleted blocks alive. True only if Firestore accepted it. */
export async function saveDay(uid, key, day) {
  if (!uid) return Local.putDay(store(), Local.GUEST_KEY, key, day)
  if (!_db) return false
  try {
    const ref = doc(_db, "dayPlans", uid, "days", key)
    if (!day.blocks.length) await deleteDoc(ref)
    else await setDoc(ref, dayDoc(day))
    return true
  } catch (e) {
    console.warn("Could not save the day plan:", e)
    return false
  }
}

/* ── Debounced writes, one timer per day ─────────────────── */
const pending = new Map()   // key → { uid, day, onResult, timer }

export function queueSave(uid, key, day, onResult) {
  const was = pending.get(key)
  if (was) clearTimeout(was.timer)
  const timer = setTimeout(() => flushDay(key), SAVE_DEBOUNCE_MS)
  pending.set(key, { uid, day, onResult, timer })
  // Lands synchronously, so it survives a tab closed before the debounce
  // fires; replayPending sends it next visit. Guests write locally anyway.
  if (uid) Local.putDay(store(), Local.PENDING_KEY, key, day.blocks.length ? day : { blocks: [PENDING_EMPTY] })
}

/* An emptied day still has to reach Firestore as a delete, but putDay
   drops empty days — so it is held as one marker block instead. */
const PENDING_EMPTY = { id: "__empty__", text: "__empty__", mins: 5, done: false }
const isEmptyMarker = day => day.blocks.length === 1 && day.blocks[0].id === PENDING_EMPTY.id

async function flushDay(key) {
  const p = pending.get(key)
  if (!p) return
  clearTimeout(p.timer)
  pending.delete(key)
  const ok = await saveDay(p.uid, key, p.day)
  // Only a confirmed write, and only if no newer edit was queued meanwhile.
  if (ok && p.uid && !pending.has(key)) Local.putDay(store(), Local.PENDING_KEY, key, { blocks: [] })
  if (p.onResult) p.onResult(ok, p.day)
}

/* Days whose write never got confirmed last visit, sent now. Each is
   removed from the pending copy only once Firestore takes it. */
export async function replayPending(uid) {
  if (!uid || !_db) return 0
  let n = 0
  for (const [key, day] of Object.entries(Local.readMap(store(), Local.PENDING_KEY))) {
    if (await saveDay(uid, key, isEmptyMarker(day) ? { blocks: [] } : day)) {
      Local.putDay(store(), Local.PENDING_KEY, key, { blocks: [] }); n++
    }
  }
  return n
}

/* Planned some days before signing in? Keep them — but only into an
   account with no plans of its own, the rule calendar.html uses for
   ticks: merging into a used account could resurrect someone else's
   plans from this browser. Cleared only after every write lands. */
export async function adoptGuest(uid) {
  if (!uid || !_db) return 0
  const guest = Local.readMap(store(), Local.GUEST_KEY)
  const keys = Object.keys(guest)
  if (!keys.length) return 0
  let accountEmpty
  try { accountEmpty = (await getDocs(query(days(uid), limit(1)))).empty }
  catch (e) { return 0 }   // offline: leave the local copy for next time
  if (!accountEmpty) { Local.clearKey(store(), Local.GUEST_KEY); return 0 }
  // A day that fails goes to the pending copy, which replayPending retries
  // whatever the account holds — left here, the next sign-in would see a
  // no-longer-empty account and throw it away.
  let n = 0
  for (const k of keys) {
    if (await saveDay(uid, k, guest[k])) n++
    else Local.putDay(store(), Local.PENDING_KEY, k, guest[k])
  }
  Local.clearKey(store(), Local.GUEST_KEY)
  return n
}

/* Exposed so the page can push the writes out when the tab is hidden or
   closed — a debounce that never fires loses the last edit. */
export function flushAll() { return Promise.all([...pending.keys()].map(flushDay)) }
export const hasPendingSave = () => pending.size > 0
export const isPending = key => pending.has(key)

/* One day, live. Another device — or In-Zone ticking a block when a
   Zone finishes — writes the doc whole; this hands the new day over so
   the open Day View redraws. Our own writes echo back with pending
   writes set, and are skipped. Returns the unsubscribe. */
export function watchDay(uid, key, cb) {
  if (!uid || !_db) return () => {}
  return onSnapshot(doc(_db, "dayPlans", uid, "days", key), snap => {
    if (snap.metadata.hasPendingWrites) return
    cb(snap.exists() ? sanitizeDay(snap.data()) : emptyDay())
  }, e => console.warn("Could not watch the day plan:", e))
}

/* ── Claude's proposals: dayPlans/{uid}/proposals/{id} ────────
   Written by the TAS MCP server; the page only lists the pending ones
   and marks each applied or rejected (all the rules allow). Those for a
   day go to cb; the ones about tasks and lists go to onChanges. */
export function watchProposals(uid, cb, onChanges = () => {}) {
  if (!uid || !_db) return () => {}
  return onSnapshot(query(collection(_db, "dayPlans", uid, "proposals"), where("status", "==", "pending")), snap => {
    const out = [], changes = [], oldest = (a, b) => a.createdAt - b.createdAt
    snap.forEach(d => {
      const raw = { id: d.id, ...d.data() }, p = sanitizeProposal(raw), c = sanitizeChanges(raw)
      if (p) out.push(p)
      else if (c) changes.push(c)
    })
    waiting = [...out, ...changes].map(p => p.id)
    cb(out.sort(oldest))
    onChanges(changes.sort(oldest))
  }, e => console.warn("Could not watch Claude's proposals:", e))
}
// Every request still waiting, for a day or not: what "Reject all" covers.
let waiting = []
export const waitingIds = () => waiting

export async function rejectProposals(uid, ids) {
  const saved = await Promise.all(ids.map(id => resolveProposal(uid, id, "rejected")))
  return saved.every(Boolean)
}

export async function resolveProposal(uid, id, status) {
  if (!uid || !_db) return false
  try {
    await updateDoc(doc(_db, "dayPlans", uid, "proposals", id), { status, resolvedAt: Date.now() })
    return true
  } catch (e) {
    console.warn("Could not mark the proposal:", e)
    return false
  }
}

/* ── Ideas: one doc, dayPlans/{uid}/ideas/inbox ──────────────
   The whole list in one array, written whole like a day. Signed out it
   lives on the device under tas_ideas_guest instead. */
const inbox = uid => doc(_db, "dayPlans", uid, "ideas", "inbox")

// null when the read failed, so "no ideas yet" and "offline" differ.
export async function loadIdeas(uid) {
  if (!uid) return sanitizeIdeas(Local.readList(store(), Local.IDEAS_GUEST_KEY))
  if (!_db) return null
  try {
    const snap = await getDoc(inbox(uid))
    return snap.exists() ? sanitizeIdeas(snap.data().ideas) : []
  } catch (e) {
    console.warn("Could not load ideas:", e)
    return null
  }
}

export async function saveIdeas(uid, ideas) {
  if (!uid) return Local.writeList(store(), Local.IDEAS_GUEST_KEY, ideas)
  if (!_db) return false
  try {
    if (!ideas.length) await deleteDoc(inbox(uid))
    else await setDoc(inbox(uid), { v: 1, updatedAt: Date.now(), ideas })
    return true
  } catch (e) {
    console.warn("Could not save ideas:", e)
    return false
  }
}

/* Same rule as adoptGuest: only into an account with no ideas of its
   own, and the device copy goes only once the write has landed. */
export async function adoptGuestIdeas(uid) {
  if (!uid || !_db) return 0
  const guest = sanitizeIdeas(Local.readList(store(), Local.IDEAS_GUEST_KEY))
  if (!guest.length) return 0
  const mine = await loadIdeas(uid)
  if (mine === null) return 0   // offline: try again next sign-in
  if (mine.length) { Local.clearKey(store(), Local.IDEAS_GUEST_KEY); return 0 }
  if (!(await saveIdeas(uid, guest))) return 0
  Local.clearKey(store(), Local.IDEAS_GUEST_KEY)
  return guest.length
}
