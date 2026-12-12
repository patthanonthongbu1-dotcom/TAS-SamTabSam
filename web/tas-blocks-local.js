/* ─────────────────────────────────────────────────────────────
   TAS Blocks — the on-device copy.

   Signed out, a day plan lives in localStorage instead of Firestore,
   the same trade calendar.html makes for ticks (tas_guest_state): per
   device, no sync, gone with a cleared browser. Signed in, the same
   shape holds the days whose write hasn't been confirmed yet, so a
   tab closed mid-debounce doesn't take the last edit with it.

   No Firestore import, so this loads under node: every function takes
   the storage object, and the test hands it an in-memory stand-in.
   ───────────────────────────────────────────────────────────── */

import { sanitizeDay } from "./tas-blocks-state.js"

export const GUEST_KEY = "tas_blocks_guest"
export const PENDING_KEY = "tas_blocks_pending"
export const IDEAS_GUEST_KEY = "tas_ideas_guest"

/* { "YYYY-MM-DD": day } under `key`, or {} when absent or unreadable —
   a private window can throw on access, and that must read as "nothing".
   A v1 entry is a bare blocks array; sanitizeDay reads both. */
export function readMap(storage, key) {
  try {
    const raw = JSON.parse(storage.getItem(key) || "null")
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {}
    const out = {}
    for (const [k, v] of Object.entries(raw)) {
      const day = sanitizeDay(v)
      if (day.blocks.length) out[k] = day
    }
    return out
  } catch (e) { return {} }
}

function writeMap(storage, key, map) {
  try {
    if (Object.keys(map).length) storage.setItem(key, JSON.stringify(map))
    else storage.removeItem(key)
    return true
  } catch (e) { return false }
}

/* Every day from fromKey to toKey inclusive. Keys are YYYY-MM-DD, which
   compare the same as the dates they name — the same trick the Firestore
   range query leans on. */
export function rangeOf(storage, key, fromKey, toKey) {
  const out = {}
  for (const [k, v] of Object.entries(readMap(storage, key)))
    if (k >= fromKey && k <= toKey) out[k] = v
  return out
}

/* An emptied day is removed rather than kept as [], matching saveDay's
   delete. True only if the write landed. */
export function putDay(storage, key, dayKey, day) {
  const map = readMap(storage, key)
  if (day.blocks.length) map[dayKey] = day
  else delete map[dayKey]
  return writeMap(storage, key, map)
}

/* A plain array under `key` (the Ideas list), unsanitised — the caller
   knows the shape. [] when absent or unreadable. */
export function readList(storage, key) {
  try {
    const raw = JSON.parse(storage.getItem(key) || "null")
    return Array.isArray(raw) ? raw : []
  } catch (e) { return [] }
}
export function writeList(storage, key, list) {
  try {
    if (list.length) storage.setItem(key, JSON.stringify(list))
    else storage.removeItem(key)
    return true
  } catch (e) { return false }
}

export function clearKey(storage, key) {
  try { storage.removeItem(key) } catch (e) {}
}
