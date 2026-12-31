import { test } from "node:test"
import assert from "node:assert/strict"
import { clockAt, seatUntil, fullZones, mmss, seatsIn, roomClock, openRooms, staleRooms, mayEnter, hostOf, lookOf, GRACE } from "./tas-lounge-state.js"
const M = 6e4, S0 = new Date(2026, 11, 31, 23, 40).getTime(), R = { start: S0, focus: 25 }, at = m => clockAt(R, S0 + m * M)

test("Zones and breaks, over midnight and past the long break", () => {
  assert.deepEqual([0, 24.9, 25, 29.9, 30].map(m => [at(m).zone, at(m).rest]), [[1, false], [1, false], [1, true], [1, true], [2, false]])
  assert.deepEqual([at(115).rest, (at(115).to - at(115).from) / M], [true, 15])   // after the 4th
  assert.deepEqual([at(129.9).zone, at(130).zone, at(130).rest], [4, 5, false])
  const b = clockAt({ start: 0, focus: 50 }, 231 * M)
  assert.deepEqual([b.zone, b.rest, (b.to - b.from) / M], [4, true, 20])
})
test("a clock that's a little behind doesn't go negative", () => { assert.equal(at(-1).zone, 1); assert.equal(at(-1).rest, false) })
test("only whole Zones count", () => {
  const z = (a, b) => fullZones(R, S0 + a * M, S0 + b * M)
  assert.deepEqual([z(0, 25), z(0, 24.9), z(10, 25), z(10, 55), z(27, 55), z(0, 155), z(0, 0)], [1, 0, 0, 1, 1, 5, 0])
})
test("a seat lasts to the next Zone and a bit", () => { assert.equal(seatUntil(R, S0 + 3 * M), S0 + 30 * M + GRACE); assert.equal(seatUntil(R, S0 + 31 * M), S0 + 60 * M + GRACE) })
test("the time left", () => assert.deepEqual([mmss(0), mmss(-5), mmss(999), mmss(18 * M + 24000), mmss(50 * M)], ["00:00", "00:00", "00:01", "18:24", "50:00"]))
test("rooms: earliest start wins, first to sit is host, old seats are gone", () => {
  const row = (id, start, sat, o = {}) => ({ id, seat: { room: "t1", focus: 25, start, sat, until: 1000, ...o } })
  const l = [row("b", 50, 60, { focus: 50 }), row("a", 40, 70), row("old", 1, 1, { until: 9 }), { id: "note", note: "hi" }, row("c", 5, 5, { room: "common" })]
  assert.deepEqual(seatsIn(l, "t1", 100).map(s => s.id), ["b", "a"])
  assert.deepEqual([roomClock(seatsIn(l, "t1", 100)).start, roomClock(seatsIn(l, "t1", 100)).focus, roomClock([])], [40, 25, null])
  const H = 60 * M, r = (id, ago, o = {}) => ({ id, used: 5 * H - ago * M, by: "a", ...o }), live = l.map(x => x.seat ? { ...x, seat: { ...x.seat, until: 6 * H } } : x)
  const all = [r("new", 3), r("dead", 90), r("kept", 90, { keep: true }), r("t1", 90), r("gone", 30)]
  assert.deepEqual(openRooms(all, live, 5 * H).map(x => x.id), ["t1", "new", "kept"])
  assert.deepEqual(staleRooms(all, live, 5 * H).map(x => x.id), ["dead"])
  assert.deepEqual([hostOf(r("x", 0), seatsIn(l, "t1", 100)), hostOf({ by: "zed" }, seatsIn(l, "t1", 100)), hostOf({ by: "a" }, [])], ["a", "b", undefined])
  assert.deepEqual([mayEnter({ open: true }, "x"), mayEnter({ by: "a", guests: ["b"] }, "b"), mayEnter({ by: "a", guests: [] }, "b"), mayEnter({ by: "a" }, "b", true)], [true, true, false, true])
})
test("looks", () => {
  assert.deepEqual(lookOf({ id: "x", look: "524" }), [5, 2, 4])
  assert.deepEqual(lookOf({ id: "x", look: "999" }), lookOf({ id: "x" }))
  assert.deepEqual(lookOf({ id: "x" }), lookOf({ id: "x" }))
})
