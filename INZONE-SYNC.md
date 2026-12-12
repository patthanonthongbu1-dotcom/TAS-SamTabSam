# In-Zone ⇄ TAS Blocks sync — what In-Zone needs

TAS Blocks v2 (branch `claude/blocks-v2`) gives every day a timed plan.
This file is the hand-off for an In-Zone session (`D:\inzone\InZone`):
it says exactly which TAS fields to read and write, so In-Zone's rule
"don't guess TAS's Firestore fields" is met.

**Goal:** In-Zone shows today's blocks, starts a Zone sized to a block, and
ticks that block in TAS when the Zone finishes. A block ticked in TAS shows
as done in In-Zone. TAS already redraws live when the doc changes (it
watches today and the open day with `onSnapshot`), so the TAS side is done.

## 0. Prerequisite

In-Zone's TAS sign-in (`src-tauri/src/tas.rs`: Google OAuth → Firebase ID
token → Firestore REST) has never run against the real TAS (`PLAN.md`
"nothing here has talked to the real TAS or Google yet"). Get
`tas_login` + `tas_tasks` working first, including the Desktop OAuth client
in the **tas-samtabsam** Google Cloud project. Everything below reuses that
token, so TAS's own `firestore.rules` apply and no admin key is involved.

## 1. The data (TAS side, fixed)

One document per day: `dayPlans/{uid}/days/{YYYY-MM-DD}` (local date, not UTC).

```
{ v: 2, updatedAt: <ms>, start?: "HH:MM", bedtime?: "HH:MM", blocks: [Block] }

Block = {
  id: string,              // stable; match on this, never on text
  text: string,            // ≤ 200
  mins: int,               // 5–480, multiple of 5
  done: bool,
  doneAt?: int (ms),       // set when done
  emoji?: string,
  subject?: string,        // a TAS subject name; colour comes from subjects/list
  fixedAt?: "HH:MM",       // fixed start; others flow around it
  taskId?: string,         // a TAS task (tasks/{id} or userTasks/{uid}/tasks/{id})
  notes?: string, steps?: [{ id, t, done }], cat?: string
}
```

- Order: the `blocks` array order is the plan order. Times are **not
  stored**; they are computed. To show times, port `schedule()` from
  `web/tas-blocks-state.js` (about 25 lines). Day start defaults to 09:00,
  and bedtime defaults to 23:00 or `settings/{uid}.bedtime`.
- A v1 doc (blocks with no `mins`, with `part: morning|afternoon|evening`)
  may still exist for old days. Treat a missing `mins` as 30 and sort
  morning → afternoon → evening. Today's doc will be v2 once TAS has
  opened it.
- `firestore.rules`: the owner may read and write; `blocks` must be a list
  of ≤ 60. Nothing inside a block is checked, so **preserve every field you
  don't understand**.
- TAS writes the doc **whole** (`setDoc`, no merge). In-Zone must do the
  same kind of whole-array write, guarded by `updateTime` (§4).

## 2. Read today's blocks (In-Zone → `tas.rs`)

- New command `tas_day(day: String) -> Option<Day>`:
  `GET {DB}/dayPlans/{uid}/days/{day}`. A 404 means nothing planned.
  Keep the raw `fields.blocks.arrayValue.values` JSON as well as the parsed
  view, because the tick write (§4) must send back untouched values.
- When to call it: when the To-do/Today panel mounts, on focus, and on each
  existing 30 s cloud check-in while the panel is visible. Firestore REST
  has no cheap listen, and 30 s is fine for "ticked in TAS shows here".
- UI: a "Today's blocks" list above the TAS To Do list, showing emoji, name,
  length, subject colour (a dot) and done state. Sort by computed time if
  `schedule()` is ported, otherwise by array order.

## 3. Start a Zone from a block

- Today every Zone uses the one global preset (`session.rs`, `Preset.focus_min`).
  Add an optional per-Zone length to the start command, e.g.
  `start_zone(focus_min: Option<u32>, block: Option<BlockRef>)`, clamped to the
  same 10–480. Breaks and rounds still come from the preset.
- `BlockRef = { day: "YYYY-MM-DD", id: String, title: String }`. Store it on
  the running session JSON (the `session` setting) and in a new nullable
  `block_ref TEXT` column on `zones` (a `db.rs` migration, like the
  `steps` columns). Set `zones.task` to the block's title as now.
- A block with a `taskId` can also set `current_tas` to that task, so the
  existing ZoneDone "Done" card offers to tick the **task** as before.

## 4. Finish → tick the block in TAS

On the counted end of a Zone (`app.rs` zone-end path, the same place
`completed` is decided, including `end_counted`), if the session has a
`block_ref`:

1. `GET` the day doc and keep `updateTime` and the raw `blocks` values.
2. Find the `mapValue` whose `fields.id.stringValue == block_ref.id`. If
   it's missing (deleted in TAS), stop quietly.
3. Set `fields.done = {booleanValue: true}` and
   `fields.doneAt = {integerValue: "<now ms>"}`. Leave every other field
   and every other block byte-for-byte.
4. `PATCH {DB}/dayPlans/{uid}/days/{day}?updateMask.fieldPaths=blocks&updateMask.fieldPaths=updatedAt&currentDocument.updateTime=<updateTime>`
   with `{ fields: { blocks: {arrayValue:{values:[…]}}, updatedAt: {integerValue:"<now ms>"} } }`.
5. On `FAILED_PRECONDITION` (TAS wrote in between), go back to step 1 once,
   then give up with a toast ("Couldn't tick the block in TAS").
6. Run it off the UI thread and queue it if offline. Ticking is idempotent,
   so a retry on the next check-in is safe.

Do **not** tick the linked task here. TAS asks "mark task done, or just this
session?" when a block is ticked in TAS. In-Zone's ZoneDone card already
asks the same thing for the task, so leave that flow as it is.

An early end that doesn't count (< 90 %, no exit test) does not tick.

## 5. Ticked in TAS → In-Zone

There's nothing to write. The next `tas_day` fetch shows `done: true`, and
the list greys the block. A running Zone is **never** ended because its
block was ticked in TAS (In-Zone's rule: a Zone ends early only after the
exit test). If the running Zone's block turns done, show a small note
("ticked in TAS") and let the Zone run out.

## 6. Checklist for the In-Zone session

- [ ] TAS sign-in verified against the real project (§0)
- [ ] `tas_day` command + raw-value round trip (§2)
- [ ] Today's blocks panel, refreshed on mount, focus and check-in (§2)
- [ ] Per-Zone focus length + `block_ref` on session and `zones` (§3)
- [ ] Tick-on-finish with the `updateTime` precondition and one retry (§4)
- [ ] Test: tick in TAS → In-Zone greys it within 30 s; finish a Zone →
      TAS's open Day View ticks it live; edit the day in TAS mid-Zone →
      the tick still lands on the right block (matched by id).
