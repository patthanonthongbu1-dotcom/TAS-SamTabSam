/* ─────────────────────────────────────────────────────────────
   The lounge: the parts that are only thinking. No Firebase, no DOM
   (tas-lounge-state.test.mjs).

   Nobody runs the timer. A room is the people whose seat says so, and its
   clock is worked out from when the earliest of them started. Everyone
   copies that start, so the clock lives on when the first one leaves.
   ───────────────────────────────────────────────────────────── */
import { ms } from "./tas-class-state.js"

const MIN = 6e4
export const LENGTHS = { 25: { rest: 5, long: 15 }, 50: { rest: 10, long: 20 } }   // minutes; long: after every 4th Zone
export const GRACE = 5 * MIN   // how long a seat stays warm after its round, for a phone that was locked

/** Where the clock is at a moment: { zone, rest, from, to, next }. next: when the next Zone starts. */
export function clockAt({ start, focus }, now) {
  const { rest, long } = LENGTHS[focus], round = (focus + rest) * MIN, four = round * 4 + (long - rest) * MIN
  const past = Math.max(0, now - start), sets = Math.floor(past / four), i = Math.min(3, Math.floor((past - sets * four) / round))
  const from = start + sets * four + i * round, stop = from + focus * MIN, next = stop + (i === 3 ? long : rest) * MIN
  return now < stop ? { zone: sets * 4 + i + 1, rest: false, from, to: stop, next } : { zone: sets * 4 + i + 1, rest: true, from: stop, to: next, next }
}
/** How long to keep a seat for. It is saved again once a round. */
export const seatUntil = (room, now) => clockAt(room, now).next + GRACE

/** Zones someone sat through from the first minute to the last. */
export function fullZones(room, sat, end) {
  let n = 0
  for (let c = clockAt(room, sat); c.from < end; c = clockAt(room, c.next)) if (!c.rest && c.from >= sat - 2000 && c.to <= end) n++
  return n
}
export function mmss(left) {
  const s = Math.max(0, Math.ceil(left / 1000))
  return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0")
}

/** Who sits in a room, first in first. The first one is the host. list: rows of classNow. */
export const seatsIn = (list, room, now) => list.filter(x => x.seat?.room === room && ms(x.seat.until) > now)
  .map(x => ({ id: x.id, room, focus: x.seat.focus, start: ms(x.seat.start), sat: ms(x.seat.sat), until: ms(x.seat.until) }))
  .sort((a, b) => a.sat - b.sat || (a.id < b.id ? -1 : 1))
/** The room's clock: the earliest start wins, so two people opening it at once end up together. */
export const roomClock = seats => seats.length ? seats.reduce((a, b) => b.start < a.start || (b.start === a.start && b.id < a.id) ? b : a) : null

const EMPTY = 10 * MIN
/** The rooms to show: with people, kept, or empty for only a moment. Fullest first. */
export const openRooms = (rooms, list, now) => rooms.map(r => ({ ...r, seats: seatsIn(list, r.id, now) }))
  .filter(r => r.seats.length || r.keep || now - ms(r.used) < EMPTY).sort((a, b) => b.seats.length - a.seats.length || ms(b.used) - ms(a.used))
/** Empty for over an hour: nobody is coming back. Same limit as firestore.rules. */
export const staleRooms = (rooms, list, now) => rooms.filter(r => !r.keep && now - ms(r.used) > 61 * MIN && !seatsIn(list, r.id, now).length)
export const mayEnter = (r, uid, mod) => !!(r.open || r.by === uid || r.guests?.includes(uid) || mod)
/** The crown: whoever made the room, or the first to sit down when they aren't in it. */
export const hostOf = (r, seats) => (seats.find(s => s.id === r.by) || seats[0])?.id

/* How someone looks: three digits, for what's on their head, their eyes and what's on the table */
export const LOOK = { top: ["None", "Sprout", "Spiky hair", "Bear ears", "Bow", "Cat ears"], eyes: ["Dots", "Tall", "Glasses", "Shiny", "My picture"], thing: ["Mug", "Book", "Homework", "Boba", "Phone"] }
const PARTS = Object.values(LOOK).map(l => l.length)
export function hash(s) {
  let h = [...String(s)].reduce((h, c) => (h * 31 + c.codePointAt(0)) >>> 0, 7)
  h = Math.imul(h ^ h >>> 16, 0x45d9f3b); return (h ^ h >>> 15) >>> 0   // stirred, so ids that look alike don't come out alike
}
export const shapeOf = uid => hash(uid) % 4
/** Their own pick, or one made from their id so nobody starts out the same. */
export function lookOf(p) {
  const l = String(p?.look || "")
  if (/^\d{3}$/.test(l) && PARTS.every((n, i) => +l[i] < n)) return [...l].map(Number)
  const h = hash(p?.id)
  return [h % PARTS[0], (h >>> 4) % 4, (h >>> 8) % PARTS[2]]
}
