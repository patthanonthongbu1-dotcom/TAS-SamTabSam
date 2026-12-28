/* ─────────────────────────────────────────────────────────────
   TAS Blocks — the month of plans, and the Day View.

   The third calendar layout, beside Timeline and Month grid. It
   renders into the calendar's own #calWrap like the other two, so
   switching layouts needs no extra plumbing. The Day View is a page in
   the same spot: opening a day draws it there instead of the month,
   with a history entry so the browser's Back returns to the month.

   Same split as To Do: tas-blocks-state.js does the maths (the
   schedule, the caution level, push/shrink suggestions),
   tas-blocks-store.js persists it, and this file is the DOM, the
   pointer-driven drag, and the optimistic-update/rollback around
   the store. Tasks are never fetched here — the calendar hands its
   live lists over through helpers, so a linked block shows the same
   colour its task wears on the timeline.
   ───────────────────────────────────────────────────────────── */

import * as S from "./tas-blocks-state.js"
import * as Store from "./tas-blocks-store.js"

let uid = null
let mount = null
let H = {}

let month = null           // first of the month on screen
let data = {}              // dayKey → day, as drawn
let lastSaved = {}         // dayKey → day Firestore confirmed — the rollback target
let loadedRange = null     // "from|to" of the last successful read
let loading = false
let loadFailed = false

let openKey = null         // the day in the Day View, or null
let editingId = null       // the block whose editor is open
let refocusAdd = false     // put the caret back in the add field after a redraw
let justTicked = null      // the one row whose check pops on this redraw, never on later ones
let nowTimer = null        // redraws today's Day View each minute, for the now line
let shrinkOpen = false     // the shrink preview is showing in the caution banner
const watches = new Map()  // dayKey → unsubscribe: the open day, and today
let proposals = []         // Claude's pending suggestions, oldest first
let offProposals = () => {}
const seenProposals = new Set()
let reviewing = null       // the proposal shown in the sheet instead of the day
let panel = null           // "tasks" | "templates" | null — the drawer above the timeline
let enterAnim = false      // stagger the rows in on the next drawn day, then not again

const CHIPS_PER_DAY = 2
// Pixels per minute of a block's length; rows never go below MIN_ROW_PX
const PX_PER_MIN = 1.1
const MIN_ROW_PX = 58
const QUICK_MINS = [15, 30, 45, 60, 90, 120]
const QUICK_EMOJI = ["📚", "✍️", "🧮", "🧪", "💻", "🎨", "☕", "🏃"]
let wired = false

export function initBlocks(opts) {
  uid = opts.uid || null
  mount = opts.mount
  H = opts.helpers
  Store.initBlocksStore(opts.db)
  data = {}; lastSaved = {}; loadedRange = null
  for (const off of watches.values()) off()
  watches.clear()
  if (!month) month = firstOf(H.today())
  wirePage()
  watch(todayKey())
  offProposals(); proposals = []; reviewing = null
  if (uid) offProposals = Store.watchProposals(uid, onProposals, H.onClaudeChanges)
  // Signed in: days planned as a guest, then any write the last visit
  // never confirmed, go up before the month is read — so the read sees them.
  if (uid) {
    const me = uid
    Store.adoptGuest(me).then(n => {
      if (n) H.toast(`Kept the ${n} day${n === 1 ? "" : "s"} you planned before signing in`)
      return Store.replayPending(me)
    }).then(() => { if (uid === me) { loadedRange = null; if (H.isActive()) render() } })
  }
  if (wired) return
  wired = true   // a guest who signs in is initialised a second time
  window.addEventListener("beforeunload", () => { if (Store.hasPendingSave()) Store.flushAll() })
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") { if (Store.hasPendingSave()) Store.flushAll(); return }
    // Back from another device? The days are written whole, so a stale
    // copy here would save over the newer one — read them again first.
    if (uid && !Store.hasPendingSave() && !drag) { loadedRange = null; if (H.isActive()) render(); if (openKey) reloadOpen() }
  })
}

const firstOf = d => new Date(d.getFullYear(), d.getMonth(), 1)

export function goMonth(delta) {
  month = new Date(month.getFullYear(), month.getMonth() + delta, 1)
  render()
}
export function goToday() { month = firstOf(H.today()); render() }

/* The visible grid runs Sunday to Saturday, so it starts before the 1st
   and ends after the last day — those spill-over days get their plans
   drawn too, which is why the read covers the grid, not the month. */
function gridBounds() {
  const start = new Date(month); start.setDate(1 - month.getDay())
  const last = new Date(month.getFullYear(), month.getMonth() + 1, 0)
  const end = new Date(last); end.setDate(last.getDate() + (6 - last.getDay()))
  return { start, end }
}

async function ensureLoaded() {
  const { start, end } = gridBounds()
  const from = S.dayKey(start), to = S.dayKey(end)
  const want = from + "|" + to
  if (loadedRange === want || loading) return
  loading = true
  const got = await Store.loadRange(uid, from, to)
  loading = false
  if (got === null) { loadFailed = true; if (H.isActive()) render(); return }
  loadFailed = false
  // Days written elsewhere replace ours — unless an edit made here is
  // still waiting to go out, in which case the local copy is the newer.
  const busy = Store.hasPendingSave()
  for (const k of Object.keys(data)) if (!busy && k >= from && k <= to && !(k in got)) delete data[k]
  for (const [k, v] of Object.entries(got)) if (!busy || !(k in data)) data[k] = v
  Object.assign(lastSaved, got)
  loadedRange = want
  if (H.isActive()) render()
  if (openKey) renderSheet()
}

/* A day that was never on the month on screen (the arrows in the Day
   View walk past it) is read on its own before it is drawn as empty. */
async function ensureDay(k) {
  if (k in data) return true
  const got = await Store.loadRange(uid, k, k)
  if (got === null) return false
  if (!(k in data)) { data[k] = got[k] || S.emptyDay(); lastSaved[k] = data[k] }
  return true
}
function reloadOpen() {
  const k = openKey
  Store.loadRange(uid, k, k).then(got => {
    if (!got || Store.hasPendingSave() || openKey !== k) return
    data[k] = got[k] || S.emptyDay(); lastSaved[k] = data[k]
    renderSheet()
  })
}

/* Live copies of the open day and today. A change from elsewhere is
   taken unless an edit made here is still on its way out (ours is then
   the newer), and the Day View redraws unless the person is mid-edit or
   mid-drag — then it waits for the next redraw. */
function watch(k) {
  if (!uid || watches.has(k)) return
  watches.set(k, Store.watchDay(uid, k, day => {
    if (Store.isPending(k)) return
    data[k] = day; lastSaved[k] = day
    if (H.isActive()) render()
    if (openKey === k && !editingId && !drag) renderSheet()
  }))
}
function unwatchUnless(k) {
  for (const [key, off] of watches) if (key !== k && key !== todayKey()) { off(); watches.delete(key) }
}

const dayOf = k => data[k] || S.emptyDay()
const blocksOf = k => dayOf(k).blocks
const todayKey = () => S.dayKey(H.today())
const nowMin = () => S.nowMinOf(new Date())
const bedFor = k => S.bedOf(dayOf(k), H.bedtime())

/* The schedule as drawn: on today, `now` moves a missed block along,
   which is what makes the day "run late". */
function scheduleOf(k, day = dayOf(k)) {
  return S.schedule(day, { nowMin: k === todayKey() ? nowMin() : null, bed: S.bedOf(day, H.bedtime()) })
}

/* ── Colours ──────────────────────────────────────────────
   A block linked to a task wears that task's colour; otherwise its
   subject's, then (for a v1 block) its old category's. */
function linkedTask(b) { return b.taskId ? H.findTask(b.taskId) : null }
function blockColor(b) {
  const t = linkedTask(b)
  if (t) return H.taskColor(t)
  if (b.subject) return H.subjectColor(b.subject)
  return `var(--bk-${b.cat || "other"})`
}
const label = b => (b.emoji ? b.emoji + " " : "") + b.text
const dueOf = t => t.end || t.date || null
const quizWord = t => t.markerType === "exam" ? "Exam" : "Quiz"
// Revising for a quiz doesn't sit it, so its block never asks to mark it done.
const asksDone = t => t && !S.isQuiz(t) && !H.isTaskDone(t.id)

/* ── The month ───────────────────────────────────────── */
export function render() {
  if (!mount) return
  const { esc, ico } = H
  // Road goes straight to a day, with its week on top instead of a month
  if (H.road?.()) {
    if (!openKey) { openKey = todayKey(); enterAnim = true; watch(openKey); tickNow() }
    month = firstOf(S.keyToDate(openKey))
  }
  ensureLoaded()
  // A day is open: it is the page. Drawn once here, then redrawn in place
  // by renderSheet, so typing and scrolling survive every change.
  if (openKey) {
    if (!sheet || !mount.contains(sheet)) {
      mount.innerHTML = `<div class="bk-page" role="region" aria-label="Day plan"><div class="bk-day" id="bkModal"></div></div>`
      sheet = mount.firstElementChild
      renderSheet()
    }
    return
  }
  sheet = null

  const today = H.today()
  const tk = S.dayKey(today)
  const { start, end } = gridBounds()
  // Quizzes and exams still to come, by date — the days to revise before
  const quizDays = new Map()
  for (const t of H.linkableTasks()) if (t.quiz) quizDays.set(t.end, [...(quizDays.get(t.end) || []), t])
  let cells = ""
  let planned = 0
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    const k = S.dayKey(d)
    const bl = blocksOf(k)
    const out = d.getMonth() !== month.getMonth()
    if (!out && bl.length) planned++
    const p = S.progress(bl)
    const sched = bl.length ? S.schedule(dayOf(k), { bed: bedFor(k) }).sort((x, y) => x.at - y.at) : []
    const chips = sched.slice(0, CHIPS_PER_DAY).map(b =>
      `<span class="bk-chip${b.done ? " done" : ""}" style="--c:${blockColor(b)}">${esc(label(b))}</span>`).join("")
    const more = bl.length > CHIPS_PER_DAY ? `<span class="bk-more">+${bl.length - CHIPS_PER_DAY} more</span>` : ""
    // The day at a glance: each block's colour, as wide as it is long
    const bar = sched.length ? `<span class="bk-daybar" aria-hidden="true">${sched.map(b =>
      `<i class="${b.done ? "done" : ""}" style="--c:${blockColor(b)};flex:${b.mins}"></i>`).join("")}</span>` : ""
    const c = sched.length && k >= tk ? S.caution(sched, bedFor(k)) : null
    const warn = c && c.level !== "green" ? (c.level === "red" ? "runs past bedtime" : "tight before bedtime") : ""
    const qs = quizDays.get(k) || []
    const qtag = qs.length ? `<span class="bk-qtag">📝<span class="bk-qword"> ${quizWord(qs[0])}${qs.length > 1 ? ` +${qs.length - 1}` : ""}</span></span>` : ""
    const cls = ["bk-cell", out ? "out" : "", k === tk ? "today" : "",
                 d.getDay() === 0 || d.getDay() === 6 ? "weekend" : "",
                 p.total && p.done === p.total ? "all-done" : ""].filter(Boolean).join(" ")
    const aria = [H.longDate(d), bl.length && `${p.done} of ${p.total} done`, warn,
                  ...qs.map(q => `${quizWord(q)}: ${q.name}`)].filter(Boolean).join(", ")
    cells += `<button class="${cls}" data-k="${k}" onclick="bkOpenDay('${k}')" aria-label="${esc(aria)}">
      <span class="bk-cell-top">
        <span class="tl-daynum">${d.getDate()}</span>
        ${warn ? `<span class="bk-cdot ${c.level}" title="${warn}"></span>` : ""}
        ${p.total ? `<span class="bk-prog">${p.done}/${p.total}</span>` : ""}
      </span>
      ${qtag}
      <span class="bk-chips">${chips}${more}</span>
      ${bar}
    </button>`
  }

  const wd = H.EN_DAYS.map((n, i) =>
    `<div class="tl-wd d${i}"><span class="tl-wd-full">${n}</span><span class="tl-wd-abbr">${n.slice(0, 3)}</span></div>`).join("")
  const onThisMonth = month.getFullYear() === today.getFullYear() && month.getMonth() === today.getMonth()
  const foot = loadFailed
    ? `${ico("warning")} Couldn't load your plans — check your connection`
    : loadedRange === null ? "Loading your plans…"
    : planned ? `${planned} day${planned === 1 ? "" : "s"} planned this month · tap a day to open its timeline`
    : `${ico("tap")} Tap any day to plan it`

  mount.innerHTML = `
    <div class="tl-wrap bk-wrap">
      <div class="tl-head">
        <button class="tl-nav prev" onclick="bkMonth(-1)" title="Previous month" aria-label="Previous month">‹</button>
        <div class="tl-title">${H.EN_MONTHS[month.getMonth()]}<span class="tl-yr">${month.getFullYear()}</span></div>
        ${onThisMonth ? "" : `<button class="tl-today-btn" onclick="bkToday()">${ico("back")} Today</button>`}
        <button class="tl-nav next" onclick="bkMonth(1)" title="Next month" aria-label="Next month">›</button>
      </div>
      <div class="bk-legend">
        <button class="modal-save bk-wk-btn" onclick="bkOpenDay('${tk}')">${ico("timer")} Today's plan</button>
      </div>
      ${proposals.map(p => proposalBar(p, true)).join("")}
      <div class="tl-grid bk-grid">
        <div class="tl-wd-row">${wd}</div>
        <div class="bk-days">${cells}</div>
      </div>
      <div class="tl-foot">${foot}</div>
    </div>`
}

/* ── The Day View ────────────────────────────────────── */
let sheet = null     // the day page's element, while it is on screen
let pageWired = false
function wirePage() {
  if (pageWired) return
  pageWired = true
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && openKey && !H.road?.() && H.isActive() && !e.target.closest?.(".bk-edit,input,textarea,select")) closeDay()
  })
  // Back (browser or phone gesture) leaves the day for the month
  window.addEventListener("popstate", () => { if (openKey && !history.state?.bkDay && !H.road?.()) shut() })
}

export async function openDay(k) {
  openKey = k
  unwatchUnless(k); watch(k)
  editingId = null
  shrinkOpen = false
  panel = null
  enterAnim = true
  if (!history.state?.bkDay && !H.road?.()) history.pushState({ ...(history.state || {}), bkDay: true }, "")
  sheet = null
  if (H.isActive()) render()
  else H.showBlocks()          // e.g. Claude's Review toast from another view
  if (mount.getBoundingClientRect().top < 0) mount.scrollIntoView({ block: "start" })
  if (!(await ensureDay(k))) H.toast("Couldn't load that day — check your connection", { error: true })
  else if (openKey === k) renderSheet()
  tickNow()
}
function tickNow() {
  clearInterval(nowTimer)
  // Each minute: the now line moves, and a missed block may slide along.
  // Skipped while an editor is open so typing never loses the caret.
  nowTimer = setInterval(() => { if (openKey === todayKey() && !editingId && !drag) renderSheet() }, 60000)
}
/* Leaving goes through history when the day pushed an entry, so Back and
   the page's own buttons end in the same place. */
export function closeDay() {
  if (!openKey) return
  if (H.road?.()) return H.leave()
  if (history.state?.bkDay) history.back()
  else shut()
}
function shut() {
  openKey = null
  editingId = null
  reviewing = null
  unwatchUnless(null)
  clearInterval(nowTimer)
  sheet = null
  if (H.isActive()) render()
}
export function shiftDay(n) {
  const k = S.addDays(openKey, n)
  unwatchUnless(k); watch(k)
  openKey = k; editingId = null; shrinkOpen = false; panel = null; enterAnim = true
  if (H.road?.()) { month = firstOf(S.keyToDate(k)); ensureLoaded() }
  renderSheet()
  ensureDay(k).then(ok => { if (ok && openKey === k) renderSheet() })
}

function renderSheet() {
  if (!openKey || !sheet?.isConnected) return
  // A redraw mid-drag would pull the row out from under the finger.
  if (drag) { drag.pendingRender = true; return }
  const { esc, ico } = H
  const k = openKey
  if (reviewing) return renderReview(k)
  const day = dayOf(k)
  const bl = day.blocks
  const p = S.progress(bl)
  const pct = p.total ? Math.round(p.done / p.total * 100) : 0
  const isToday = k === todayKey()
  const start = day.start || S.DEFAULT_START
  const bed = S.fmtMin(bedFor(k))
  const load = S.dayLoad(bl, taskPoints)
  const budget = H.dayBudget()
  const tone = budget && load > budget ? "over" : budget && load > budget * 0.8 ? "warn" : ""
  const modal = sheet.querySelector("#bkModal")
  const c = S.caution(scheduleOf(k), bedFor(k))
  // One summary instead of a meter, a stats line and a banner: the ring
  // says how much is done, the line says whether the rest fits.
  const st = !p.total ? { lvl: "idle", msg: "Nothing planned yet", sub: "Add a block, a task or a quiz below" }
    : c.finish == null ? { lvl: "green", pill: "All done", msg: "Everything's ticked off", sub: "Nice work" }
    : c.level === "green" ? { lvl: "green", pill: "On track", msg: `Done by ${S.fmtMin(c.finish)}`, sub: `${S.fmtDur(c.spare)} spare before bed` }
    : c.level === "yellow" ? { lvl: "yellow", pill: "Tight", msg: `Done by ${S.fmtMin(c.finish)}`, sub: `Only ${S.fmtDur(Math.max(0, c.spare))} before bed` }
    : { lvl: "red", pill: "Over", msg: `Runs ${S.fmtDur(c.over)} past bedtime`, sub: "Push something to tomorrow, or shrink" }
  const rel = isToday ? "Today" : k === S.addDays(todayKey(), 1) ? "Tomorrow" : k < todayKey() ? "Past day" : "Day plan"
  let tl = timelineHTML(k)
  if (enterAnim && k in data) { enterAnim = false; tl = tl.replace('class="bk-tl"', 'class="bk-tl enter"') }

  const quizzes = H.linkableTasks().filter(t => t.quiz)
  const road = H.road?.() ? H.week({ day: k, today: todayKey(),
    planned: d => ({ ...S.progress(blocksOf(d)), colors: [...new Set(blocksOf(d).map(blockColor))] }),
    exam: d => { const q = quizzes.find(t => t.end === d); return q ? `${quizWord(q)}: ${q.name}` : "" } }) : ""
  modal.innerHTML = road || `
    <button class="bk-back" onclick="bkCloseDay()">${ico("back")} ${esc(H.EN_MONTHS[S.keyToDate(k).getMonth()])}</button>
    <div class="bk-top">
      <button class="bk-icon-btn" onclick="bkShiftDay(-1)" aria-label="Previous day">‹</button>
      <div class="bk-title">
        <span class="bk-sub">${rel}</span>
        <h2>${esc(H.longDate(S.keyToDate(k)))}</h2>
      </div>
      <button class="bk-icon-btn" onclick="bkShiftDay(1)" aria-label="Next day">›</button>
    </div>`
  modal.innerHTML += `
    <div class="bk-hero ${st.lvl}">
      <div class="bk-ring" style="--p:${pct}" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="${p.done} of ${p.total} blocks done">
        <b>${p.done}<small>/${p.total}</small></b></div>
      <div class="bk-hero-main">
        <div class="bk-hero-msg">${st.pill ? `<span class="bk-pill ${st.lvl}">${ico(st.lvl === "green" ? "check-circle" : "warning")} ${st.pill}</span>` : ""}<b>${st.msg}</b></div>
        <span class="bk-hero-sub">${st.sub}${load ? ` · <span class="bk-load ${tone}" title="Points of the tasks linked to this day">${load.toLocaleString()}${budget ? ` / ${budget.toLocaleString()}` : ""} pts</span>` : ""}</span>
      </div>
      <div class="bk-hero-row">
        <label class="bk-tpill"><span>Start</span><input type="time" class="bk-time bk-start-in" value="${start}" step="300" aria-label="Day starts at"></label>
        <label class="bk-tpill">${ico("moon")}<span>Bed</span><input type="time" class="bk-time bk-bed-in" value="${bed}" step="300" aria-label="Bedtime"></label>
      </div>
    </div>
    ${proposals.filter(p => road || p.day === k).map(p => proposalBar(p, p.day !== k)).join("")}
    ${cautionHTML(k)}
    <div class="bk-body">
      ${panel === "tasks" ? trayHTML(k) : panel === "templates" ? templatesHTML(k) : ""}
      ${tl}
    </div>
    <div class="bk-dock">
      <input class="bk-add" enterkeyhint="done" maxlength="${S.MAX_TEXT}"
        placeholder="Add a block — type, then Enter" aria-label="Add a block" />
      <div class="bk-dock-row" role="group" aria-label="Add from">
        <button class="filter-chip${panel === "tasks" ? " active" : ""}" data-panel="tasks" aria-expanded="${panel === "tasks"}">${ico("tack")} Tasks &amp; quizzes</button>
        <button class="filter-chip${panel === "templates" ? " active" : ""}" data-panel="templates" aria-expanded="${panel === "templates"}">${ico("calendar-grid")} Templates</button>
        <button class="bk-icon-btn bk-copy" onclick="bkCopyTomorrow()" aria-label="Copy to tomorrow" title="Copy to tomorrow" ${bl.length ? "" : "disabled"}>${ico("clipboard")}</button>
        <button class="modal-save bk-done" onclick="bkCloseDay()">Done</button>
      </div>
    </div>`

  wireSheet(modal)
  if (refocusAdd) { modal.querySelector(".bk-add")?.focus(); refocusAdd = false }
}

/* ── Claude's proposals ───────────────────────────────────
   The TAS MCP server never writes a day; it leaves a proposal, and this
   is where it's seen: a bar on the month and on that day, a toast when
   one arrives, and a review that draws the day as it would be. Approve
   applies the change list to the day as it is *now*, so anything edited
   since is kept. */
function onProposals(list) {
  const fresh = list.filter(p => !seenProposals.has(p.id))
  list.forEach(p => seenProposals.add(p.id))
  proposals = list
  if (reviewing && !list.some(p => p.id === reviewing.id)) reviewing = null   // resolved elsewhere
  if (H.isActive()) render()
  if (openKey && !editingId && !drag) renderSheet()
  if (fresh.length === 1 && !reviewing)
    H.toast(`Claude suggests changes to ${H.shortDate(S.keyToDate(fresh[0].day))}`, { action: "Review", duration: 8000, onAction: () => openReview(fresh[0].id) })
  else if (fresh.length > 1 && !reviewing) H.toast(`Claude has ${fresh.length} suggestions for your days — see Blocks`)
}

function proposalBar(p, withDate) {
  const { esc, ico } = H
  return `<div class="bk-prop" role="status">
    <span class="bk-prop-ico" aria-hidden="true">✨</span>
    <span class="bk-prop-text"><b>Claude suggests${withDate ? ` · ${esc(H.shortDate(S.keyToDate(p.day)))}` : ""}</b>
      <span>${esc(p.summary)}</span></span>
    <button class="modal-save bk-prop-btn" onclick="bkReview('${esc(p.id)}')">Review</button>
  </div>`
}

export async function openReview(id) {
  const p = proposals.find(x => x.id === id)
  if (!p) return
  if (openKey !== p.day || !sheet?.isConnected) await openDay(p.day)
  if (!(await ensureDay(p.day))) { H.toast("Couldn't load that day — check your connection", { error: true }); return }
  reviewing = p
  editingId = null
  renderSheet()
}

function renderReview(k) {
  const { esc, ico } = H
  const p = reviewing
  const cur = dayOf(k)
  const { day: after, skipped } = S.applyOps(cur, p.ops)
  const diff = S.diffDays(cur, after)
  const c = S.caution(scheduleOf(k, after), S.bedOf(after, H.bedtime()))
  const msg = c.level === "red" ? `Would run ${S.fmtDur(c.over)} past bedtime`
    : c.finish == null ? "Nothing left to do" : `Done by ${S.fmtMin(c.finish)}${c.level === "yellow" ? " — tight" : ""}`
  const ticks = p.ops.filter(o => o.op === "tick").map(o => after.blocks.find(b => b.id === o.id)).filter(Boolean)
  const counts = [diff.added.size && `${diff.added.size} added`, diff.changed.size && `${diff.changed.size} changed`,
    diff.removed.length && `${diff.removed.length} removed`, diff.start && `starts ${after.start}`].filter(Boolean).join(" · ")
  const all = Store.waitingIds()
  const modal = sheet.querySelector("#bkModal")
  modal.innerHTML = `
    <div class="bk-top">
      <div class="bk-title">
        <h2>✨ Claude's suggestion</h2>
        <span class="bk-sub">${esc(H.longDate(S.keyToDate(k)))}</span>
      </div>
      <button class="bk-icon-btn close" onclick="bkCloseReview()" aria-label="Close">&#10005;</button>
    </div>
    <div class="bk-prop-sum">${esc(p.summary)}${counts ? `<span>${counts}</span>` : ""}</div>
    <div class="bk-caution ${c.level}" role="status">${ico(c.level === "green" ? "check-circle" : "warning")} ${msg}</div>
    ${skipped ? `<div class="bk-caution yellow">${ico("warning")} ${skipped} change${skipped === 1 ? "" : "s"} no longer appl${skipped === 1 ? "ies" : "y"} — the day changed since Claude looked</div>` : ""}
    <div class="bk-body bk-review">
      ${timelineHTML(k, after, diff)}
      ${diff.removed.length ? `<div class="bk-over-head removed">Removed</div>${diff.removed.map(b => `<div class="bk-removed">${esc(label(b))} · ${S.fmtDur(b.mins)}</div>`).join("")}` : ""}
    </div>
    <div class="modal-actions bk-actions">
      <button class="modal-cancel" data-review="reject">Reject</button>
      <button class="modal-save" data-review="approve">Approve</button>
      ${all.length > 1 ? `<button class="modal-cancel reject-all" data-review="all">Reject all ${all.length} waiting</button>` : ""}
    </div>`
  modal.querySelector('[data-review="reject"]').addEventListener("click", () => resolveReview(false))
  modal.querySelector('[data-review="approve"]').addEventListener("click", () => resolveReview(true))
  modal.querySelector('[data-review="all"]')?.addEventListener("click", async () => {
    closeReview()
    H.toast(...(await Store.rejectProposals(uid, all) ? [`Rejected all ${all.length}. Nothing was changed`]
      : ["Couldn't reject them all. Check your connection", { error: true }]))
  })
}

async function resolveReview(approve) {
  const p = reviewing
  if (!p) return
  const k = p.day
  if (approve) {
    const was = dayOf(k)
    const { day, skipped } = S.applyOps(was, p.ops)
    // A tick on a block that is a session of a task asks the same
    // question as ticking it by hand.
    for (const o of p.ops.filter(o => o.op === "tick" && o.done !== false)) {
      const b = day.blocks.find(x => x.id === o.id)
      const t = b && linkedTask(b)
      if (asksDone(t)) {
        const whole = await H.ask({ title: "Mark the task done too?", message: `“${t.name}” — is the whole task finished, or was this just one session?`,
          confirmLabel: "Mark task done", cancelLabel: "Just this session", icon: "check-circle", safe: true })
        if (whole) H.markTaskDone(t.id)
      }
    }
    reviewing = null
    setDay(k, day)
    Store.resolveProposal(uid, p.id, "applied")
    H.toast(`Applied Claude's changes${skipped ? ` (${skipped} skipped)` : ""}`, { action: "Undo", onAction: () => setDay(k, was) })
  } else {
    reviewing = null
    renderSheet()
    Store.resolveProposal(uid, p.id, "rejected")
    H.toast("Rejected Claude's suggestion")
  }
  proposals = proposals.filter(x => x.id !== p.id)
  if (H.isActive()) render()
  renderSheet()
}

function closeReview() { reviewing = null; renderSheet() }

/* ── Running late ─────────────────────────────────────────
   Green / yellow / red from what is left of the day against bedtime.
   Shown on today, and on any other day that doesn't fit. Red offers
   the blocks to push to tomorrow (one tap each) and a shrink whose
   result is previewed before anything changes. */
const planOpts = k => ({ nowMin: k === todayKey() ? nowMin() : null, bed: bedFor(k) })

function cautionHTML(k) {
  const { esc, ico } = H
  if (!blocksOf(k).length) return ""
  const c = S.caution(scheduleOf(k), bedFor(k))
  if (c.level !== "red") return ""   // the summary card says green and yellow

  const push = S.suggestPush(dayOf(k), { ...planOpts(k), dueOf: id => { const t = H.findTask(id); return t ? dueOf(t) : null } })
  const byId = new Map(blocksOf(k).map(b => [b.id, b]))
  const chips = push.map(id => { const b = byId.get(id)
    return `<button class="bk-push" data-push="${id}" style="--c:${blockColor(b)}">${esc(label(b))} · ${S.fmtDur(b.mins)} <b>→ Tomorrow</b></button>` }).join("")
  let shrink = ""
  if (shrinkOpen) {
    const plan = S.shrinkPlan(dayOf(k), planOpts(k))
    shrink = plan.changes.length ? `<div class="bk-shrink" role="group" aria-label="Shrink preview">
        <div class="bk-shrink-lab">Shrink flexible blocks — preview</div>
        ${plan.changes.map(ch => `<div class="bk-shrink-row"><span>${esc(label(byId.get(ch.id)))}</span>
          <span><s>${S.fmtDur(ch.from)}</s> → <b>${S.fmtDur(ch.to)}</b></span></div>`).join("")}
        <div class="bk-shrink-after ${plan.after.level}">Then: ${plan.after.level === "red"
          ? `still ${S.fmtDur(plan.after.over)} past bedtime` : `done by ${S.fmtMin(plan.after.finish)}`}</div>
        <div class="bk-shrink-btns"><button class="modal-cancel" data-shrink="cancel">Cancel</button>
          <button class="modal-save" data-shrink="apply">Apply</button></div>
      </div>` : `<div class="bk-shrink"><div class="bk-shrink-lab">Nothing left that can shrink — every block is at its shortest, fixed, or started.</div>
        <div class="bk-shrink-btns"><button class="modal-cancel" data-shrink="cancel">OK</button></div></div>`
  }
  return `<div class="bk-caution red" role="alert">
    ${push.length ? `<div class="bk-caution-sub">Push to tomorrow:</div><div class="bk-push-list">${chips}
      ${push.length > 1 ? `<button class="bk-push all" data-push-all="1">Move all ${push.length}</button>` : ""}</div>` : ""}
    ${shrinkOpen ? shrink : `<button class="bk-shrink-btn" data-shrink="open">Shrink flexible blocks instead…</button>`}
  </div>`
}

/* ── The task tray ────────────────────────────────────────
   Work due within a week of this day that no block of it is linked to
   yet. Drag one into the timeline, or tap + to put it at the end. */
function trayTasks(k) {
  const linked = new Set(blocksOf(k).map(b => b.taskId).filter(Boolean))
  const until = S.addDays(k, 7)
  return H.linkableTasks().filter(t => t.end >= k && t.end <= until && !linked.has(t.id))
}
function trayHTML(k) {
  const { esc, ico } = H
  const item = t => {
    const task = H.findTask(t.id)
    const quiz = !!task && S.isQuiz(task)
    const pts = task ? H.pointsOf(task) : 0
    const mins = task ? S.taskBlock(task, pts).mins : S.minsForPoints(pts)
    const n = Math.round((S.keyToDate(t.end) - S.keyToDate(k)) / 864e5)
    const when = quiz ? `${quizWord(task)} ${n === 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`}` : `Due ${esc(t.due)}`
    const name = quiz ? `Revise: ${t.name}` : t.name
    return `<div class="bk-row bk-tray-item${quiz ? " quiz" : ""}" data-task="${esc(t.id)}" style="--c:${task ? H.taskColor(task) : "var(--bk-study)"}">
      <div class="bk-card"><div class="bk-row-main">
        <span class="bk-grip" aria-label="Drag into the day">${ico("grip")}</span>
        <span class="bk-text"><span class="bk-text-line">${quiz ? "📝 " : ""}${esc(name)}</span>
          <span class="bk-meta">${t.subject ? `<span class="bk-subj">${esc(t.subject)}</span>` : ""}<span class="${quiz ? "bk-quiz" : ""}">${when}</span>
            ${quiz ? "" : `<span class="bk-pts">${pts} pts</span>`}<span>~${S.fmtDur(mins)}</span></span></span>
        <button class="bk-tray-add" data-add-task="${esc(t.id)}" aria-label="Add ${esc(name)} to the day">${ico("plus")}</button>
      </div></div></div>`
  }
  const list = trayTasks(k)
  const group = (title, rows) => rows.length ? `<div class="bk-panel-sub">${title}</div>${rows.map(item).join("")}` : ""
  return `<div class="bk-panel"><div class="bk-panel-head">Next 7 days · drag into the day or tap +</div>
    ${group("Quizzes &amp; exams", list.filter(t => t.quiz))}${group("Homework", list.filter(t => !t.quiz))}
    ${list.length ? "" : `<div class="bk-empty">Nothing due in the next week that isn't already planned here.</div>`}</div>`
}

/* ── Templates ─────────────────────────────────────────── */
function templatesHTML(k) {
  const { esc, ico } = H
  const list = H.templates()
  const rows = list.map(t => `<div class="bk-tpl">
      <span class="bk-tpl-emo">${esc(t.emoji || "🗓️")}</span>
      <span class="bk-tpl-main"><b>${esc(t.name)}</b>
        <span>${t.blocks.length} blocks${t.start ? ` · from ${t.start}` : ""} · ${S.fmtDur(t.blocks.reduce((n, b) => n + b.mins, 0))}</span></span>
      ${t.id.startsWith("starter-") ? "" : `<button class="bk-tpl-del" data-tpl-del="${esc(t.id)}" aria-label="Delete template ${esc(t.name)}">${ico("trash")}</button>`}
      <button class="modal-save bk-tpl-use" data-tpl-use="${esc(t.id)}">Use</button>
    </div>`).join("")
  return `<div class="bk-panel">
    ${rows}
    ${blocksOf(k).length ? `<div class="bk-tpl-save">
      <input class="bk-tpl-emoji" maxlength="8" placeholder="🗓️" aria-label="Template emoji">
      <input class="bk-tpl-name" maxlength="60" placeholder="Save this day as… (e.g. Exam week)" aria-label="Template name" enterkeyhint="done">
      <button class="modal-cancel" data-tpl-save="1">Save</button></div>` : ""}
  </div>`
}

async function useTemplate(k, id) {
  const tpl = H.templates().find(t => t.id === id)
  if (!tpl) return
  let replace = true
  if (blocksOf(k).length) {
    const ans = await H.ask({
      title: `Use “${tpl.name}”?`,
      message: `This day already has ${blocksOf(k).length} block${blocksOf(k).length === 1 ? "" : "s"}. Replace them, or add the template's ${tpl.blocks.length} after them?`,
      confirmLabel: "Replace day", cancelLabel: "Add to day", icon: "clipboard", safe: true
    })
    if (ans === null) return
    replace = ans
  }
  const was = dayOf(k)
  const { day } = S.applyOps(was, S.templateOps(tpl, { replace }))
  panel = null
  setDay(k, day)
  H.toast(`${replace ? "Planned" : "Added"} “${tpl.name}”`, { action: "Undo", onAction: () => setDay(k, was) })
}

function saveTemplate(k, name, emoji) {
  const tpl = S.templateFromDay(dayOf(k), name, emoji || "🗓️")
  if (!tpl) return
  const mine = H.templates().filter(t => !t.id.startsWith("starter-"))
  if (mine.length >= S.MAX_TEMPLATES) { H.toast(`Up to ${S.MAX_TEMPLATES} templates — delete one first`, { error: true }); return }
  H.saveTemplates([...mine, tpl])
  H.toast(`Saved “${tpl.name}” as a template`)
  renderSheet()
}

/* Blocks go to the start of tomorrow's list, unticked — tomorrow is
   when they'll be done first. One Undo puts both days back. */
async function pushToTomorrow(k, ids) {
  const t = S.addDays(k, 1)
  if (!(await ensureDay(t))) { H.toast("Couldn't load tomorrow — check your connection", { error: true }); return }
  const moving = blocksOf(k).filter(b => ids.includes(b.id))
  if (!moving.length) return
  const room = S.MAX_BLOCKS - blocksOf(t).length
  if (room < moving.length) { H.toast(`Tomorrow is full — ${S.MAX_BLOCKS} blocks at most`, { error: true }); return }
  const was = { [k]: dayOf(k), [t]: dayOf(t) }
  const firstFlex = blocksOf(t).find(b => !b.fixedAt)?.id || null
  let next = blocksOf(t)
  for (const b of moving) next = S.reorder([...next, { ...b, done: false }], b.id, firstFlex)
  setBlocks(t, next, { quiet: true })
  shrinkOpen = false
  setBlocks(k, blocksOf(k).filter(b => !ids.includes(b.id)))
  H.toast(`Moved ${moving.length === 1 ? `“${moving[0].text}”` : `${moving.length} blocks`} to ${H.shortDate(S.keyToDate(t))}`, {
    action: "Undo", onAction: () => { setDay(t, was[t], { quiet: true }); setDay(k, was[k]) }
  })
}

function applyShrinkNow(k) {
  const plan = S.shrinkPlan(dayOf(k), planOpts(k))
  shrinkOpen = false
  if (!plan.changes.length) { renderSheet(); return }
  const was = dayOf(k)
  setDay(k, S.applyShrink(was, plan.changes))
  H.toast(`Shrank ${plan.changes.length} block${plan.changes.length === 1 ? "" : "s"}`, { action: "Undo", onAction: () => setDay(k, was) })
}

/* The timeline: blocks in time order with a time gutter, free gaps
   between them, the bedtime wall, and anything past it below. */
function timelineHTML(k, day = dayOf(k), marks = null) {
  const { ico } = H
  const sched = scheduleOf(k, day).sort((x, y) => x.at - y.at)
  if (!sched.length) return `<div class="bk-empty">Nothing planned yet — add a block below.</div>`
  const bed = S.bedOf(day, H.bedtime())
  const now = k === todayKey() ? nowMin() : null
  const fits = sched.filter(b => !b.over), over = sched.filter(b => b.over)
  const mark = b => !marks ? "" : marks.added.has(b.id) ? "added" : marks.changed.has(b.id) ? "changed" : ""
  let html = "", prevEnd = S.startOf(day), nowPlaced = now == null, i = 0
  const nowLine = pctTop => `<div class="bk-now" style="top:${pctTop}%" aria-label="Now ${S.fmtMin(now)}"><span>${S.fmtMin(now)}</span></div>`
  for (const b of fits) {
    if (b.at - prevEnd >= 5) {
      const inGap = !nowPlaced && now >= prevEnd && now < b.at
      html += `<div class="bk-gap"><span class="bk-gutter">${S.fmtMin(prevEnd)}</span><span class="bk-gap-lab">Free · ${S.fmtDur(b.at - prevEnd)}</span>${inGap ? nowLine(50) : ""}</div>`
      if (inGap) nowPlaced = true
    }
    let line = ""
    if (!nowPlaced && now < b.at) { html += `<div class="bk-gap thin">${nowLine(50)}</div>`; nowPlaced = true }
    if (!nowPlaced && now >= b.at && now < b.end) { line = nowLine((now - b.at) / b.mins * 100); nowPlaced = true }
    html += rowHTML(b, line, mark(b), i++)
    prevEnd = Math.max(prevEnd, b.end)
  }
  if (!nowPlaced && now < bed) html += `<div class="bk-gap thin">${nowLine(50)}</div>`
  html += `<div class="bk-wall"><span>${ico("moon")} Bedtime ${S.fmtMin(bed)}</span></div>`
  if (over.length) {
    html += `<div class="bk-over-head">${ico("warning")} Doesn't fit tonight</div>` + over.map(b => rowHTML(b, "", mark(b))).join("")
  }
  return `<div class="bk-tl">${html}</div>`
}

const taskPoints = id => { const t = H.findTask(id); return t ? H.pointsOf(t) : 0 }

function rowHTML(b, nowLine, mark = "", i = 0) {
  const { esc, ico } = H
  const t = linkedTask(b)
  const editing = editingId === b.id
  const steps = b.steps ? `<span>${ico("check-square")} ${b.steps.filter(s => s.done).length}/${b.steps.length}</span>` : ""
  const meta = [
    `<span class="bk-when">${S.fmtMin(b.at)}–${S.fmtMin(b.end)}</span>`,
    `<span>${S.fmtDur(b.mins)}</span>`,
    b.fixedAt ? `<span class="bk-fixed" title="Fixed time — doesn't move">${ico("pin")} Fixed</span>` : "",
    b.subject ? `<span class="bk-subj">${esc(b.subject)}</span>` : "",
    !t ? "" : S.isQuiz(t)
      ? `<span class="bk-quiz">📝 ${quizWord(t)}${dueOf(t) ? " " + esc(H.shortDate(S.keyToDate(dueOf(t)))) : ""}</span>`
      : `<span class="bk-link">${ico(t._personal && t.sideQuest ? "moon" : "tack")} ${esc(t.name)}</span><span class="bk-pts">${H.pointsOf(t)} pts</span>`,
    steps
  ].join("")
  const h = Math.max(MIN_ROW_PX, Math.round(b.mins * PX_PER_MIN))
  return `<div class="bk-row${b.done ? " done" : ""}${b.id === justTicked ? " pop" : ""}${editing ? " editing" : ""}${b.over ? " over" : ""}${mark ? " mark-" + mark : ""}"
      data-id="${b.id}" data-flex="${b.fixedAt ? 0 : 1}" style="--c:${blockColor(b)};--i:${i}">
    <span class="bk-gutter">${S.fmtMin(b.at)}</span>
    <div class="bk-card" style="min-height:${h}px">
      ${nowLine}
      <div class="bk-row-main">
        ${b.fixedAt ? `<span class="bk-grip fixed" aria-hidden="true">${ico("pin")}</span>` : `<span class="bk-grip" aria-label="Drag to move">${ico("grip")}</span>`}
        <button class="bk-check" data-act="tick" aria-label="${b.done ? "Mark not done" : "Mark done"}" aria-pressed="${b.done}">
          ${ico("check-circle")}</button>
        <button class="bk-text" data-act="edit" aria-expanded="${editing}">
          <span class="bk-text-line">${esc(label(b))}</span>
          <span class="bk-meta">${meta}</span>
          ${b.notes && !editing ? `<span class="bk-notes">${esc(b.notes)}</span>` : ""}
        </button>
      </div>
      ${editing ? editorHTML(b) : ""}
    </div>
  </div>`
}

function editorHTML(b) {
  const { esc, ico } = H
  const opts = H.linkableTasks().map(t =>
    `<option value="${esc(t.id)}"${t.id === b.taskId ? " selected" : ""}>${t.quiz ? (t.quiz === "exam" ? "Exam · " : "Quiz · ") : ""}${esc(t.name)}${t.subject ? " · " + esc(t.subject) : ""} · ${esc(t.due)}</option>`).join("")
  // A link to a task that has since finished or gone still shows, so
  // saving the editor never quietly drops it.
  const stale = b.taskId && !H.linkableTasks().some(t => t.id === b.taskId)
  const staleT = stale ? linkedTask(b) : null
  const subjects = H.subjects()
  const subjOpts = [...new Set([...(b.subject ? [b.subject] : []), ...subjects])]
    .map(s => `<option${s === b.subject ? " selected" : ""}>${esc(s)}</option>`).join("")
  const steps = (b.steps || []).map(s => `<div class="bk-step" data-step="${s.id}">
      <button class="bk-step-check${s.done ? " on" : ""}" data-act="step" aria-pressed="${s.done}" aria-label="${s.done ? "Untick" : "Tick"} ${esc(s.t)}">${ico("check-circle")}</button>
      <span class="bk-step-t${s.done ? " done" : ""}">${esc(s.t)}</span>
      <button class="bk-step-del" data-act="step-del" aria-label="Remove step">&#10005;</button></div>`).join("")
  return `<div class="bk-edit">
    <div class="bk-edit-row">
      <input class="bk-edit-emoji" value="${esc(b.emoji || "")}" maxlength="8" aria-label="Emoji" placeholder="🙂">
      <input class="bk-edit-text" value="${esc(b.text)}" maxlength="${S.MAX_TEXT}" enterkeyhint="done" aria-label="Block name" />
    </div>
    <div class="bk-emojis">${QUICK_EMOJI.map(e => `<button class="bk-emo${e === b.emoji ? " active" : ""}" data-act="emoji" data-emoji="${e}" aria-label="Use ${e}">${e}</button>`).join("")}</div>
    <div class="bk-field"><span>Length</span>
      <div class="bk-mins">
        <button class="bk-step-btn" data-act="mins" data-d="-5" aria-label="5 minutes shorter">−</button>
        <b>${S.fmtDur(b.mins)}</b>
        <button class="bk-step-btn" data-act="mins" data-d="5" aria-label="5 minutes longer">+</button>
        ${QUICK_MINS.map(m => `<button class="filter-chip${m === b.mins ? " active" : ""}" data-act="mins-set" data-m="${m}">${S.fmtDur(m)}</button>`).join("")}
      </div>
    </div>
    <label class="bk-field"><span>Subject</span>
      <select class="bk-subj-sel"><option value="">None</option>${subjOpts}</select></label>
    <div class="bk-field"><span>${ico("pin")} Fixed time — it stays put and the rest flow around it</span>
      <div class="bk-fix-row">
        <button class="set-switch${b.fixedAt ? " on" : ""}" data-act="fix" role="switch" aria-checked="${!!b.fixedAt}" aria-label="Fixed time"></button>
        <input type="time" class="bk-time bk-fix-in" value="${b.fixedAt || S.fmtMin(b.at)}" step="300" ${b.fixedAt ? "" : "disabled"} aria-label="Fixed at">
      </div>
    </div>
    <label class="bk-field"><span>${ico("tack")} Link to a task or quest</span>
      <select class="bk-link-sel">
        <option value="">None</option>
        ${stale ? `<option value="${esc(b.taskId)}" selected>${staleT ? esc(staleT.name) : "A task that's gone"}</option>` : ""}
        ${opts}
      </select>
    </label>
    <label class="bk-field"><span>Notes</span>
      <textarea class="bk-notes-in" maxlength="${S.MAX_NOTES}" rows="2" placeholder="Anything to remember">${esc(b.notes || "")}</textarea></label>
    <div class="bk-field"><span>Steps</span>
      <div class="bk-steps">${steps}
        ${(b.steps || []).length < S.MAX_STEPS ? `<input class="bk-step-add" maxlength="${S.MAX_TEXT}" enterkeyhint="done" placeholder="Add a step — Enter">` : ""}
      </div>
    </div>
    <div class="bk-edit-actions">
      <button class="modal-delete" data-act="delete">${ico("trash")} Delete</button>
      <button class="modal-save" data-act="close-edit">Done</button>
    </div>
  </div>`
}

/* Delegated once per redraw: the sheet's markup is rebuilt on every change,
   and inline handlers can't reach these module functions. */
function wireSheet(modal) {
  const k = openKey
  modal.querySelector(".bk-start-in").addEventListener("change", e => { if (S.isHHMM(e.target.value)) setStart(k, e.target.value) })
  modal.querySelector(".bk-bed-in").addEventListener("change", e => setBed(k, e.target.value))

  modal.querySelectorAll("[data-push]").forEach(btn => btn.addEventListener("click", () => pushToTomorrow(k, [btn.dataset.push])))
  modal.querySelector("[data-push-all]")?.addEventListener("click", () =>
    pushToTomorrow(k, [...modal.querySelectorAll("[data-push]")].map(b => b.dataset.push)))
  modal.querySelectorAll("[data-shrink]").forEach(btn => btn.addEventListener("click", () => {
    const a = btn.dataset.shrink
    if (a === "apply") applyShrinkNow(k)
    else { shrinkOpen = a === "open"; renderSheet() }
  }))

  modal.querySelectorAll("[data-panel]").forEach(btn => btn.addEventListener("click", () => {
    panel = panel === btn.dataset.panel ? null : btn.dataset.panel
    renderSheet()
    if (panel) sheet.querySelector(".bk-panel")?.scrollIntoView({ block: "nearest", behavior: "smooth" })
  }))
  modal.querySelectorAll(".bk-tray-item .bk-grip").forEach(g => g.addEventListener("pointerdown", e => startDrag(e, g.closest(".bk-tray-item"))))
  modal.querySelectorAll("[data-add-task]").forEach(btn => btn.addEventListener("click", () => dropTask(k, btn.dataset.addTask, null)))
  modal.querySelectorAll("[data-tpl-use]").forEach(btn => btn.addEventListener("click", () => useTemplate(k, btn.dataset.tplUse)))
  modal.querySelectorAll("[data-tpl-del]").forEach(btn => btn.addEventListener("click", () => {
    const all = H.templates(), gone = all.find(t => t.id === btn.dataset.tplDel)
    H.saveTemplates(all.filter(t => t !== gone && !t.id.startsWith("starter-")))
    renderSheet()
    H.toast(`Deleted “${gone.name}”`, { action: "Undo", onAction: () => { H.saveTemplates(all.filter(t => !t.id.startsWith("starter-"))); renderSheet() } })
  }))
  const tplName = modal.querySelector(".bk-tpl-name")
  const doSave = () => { const n = tplName.value.trim(); if (n) saveTemplate(k, n, modal.querySelector(".bk-tpl-emoji").value.trim()) }
  modal.querySelector("[data-tpl-save]")?.addEventListener("click", doSave)
  tplName?.addEventListener("keydown", e => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); doSave() } })

  const add = modal.querySelector(".bk-add")
  add.addEventListener("keydown", e => {
    if (e.key !== "Enter" || e.isComposing) return
    e.preventDefault()
    const text = add.value.trim().slice(0, S.MAX_TEXT)
    if (!text) return
    refocusAdd = true
    addTyped(k, text)
  })

  modal.querySelectorAll(".bk-tl .bk-row").forEach(row => {
    const id = row.dataset.id
    row.querySelector(".bk-grip:not(.fixed)")?.addEventListener("pointerdown", e => startDrag(e, row))
    row.addEventListener("click", e => {
      const el = e.target.closest("[data-act]")
      const act = el?.dataset.act
      if (!act) return
      const b = blocksOf(k).find(x => x.id === id)
      if (!b) return
      if (act === "tick") tick(k, b)
      else if (act === "edit") {
        if (editingId && editingId !== id) commitEditor(k, editingId)
        editingId = editingId === id ? null : id
        renderSheet()
        if (editingId) sheet.querySelector(".bk-edit-text")?.focus()
      } else if (act === "emoji") patch(k, id, { emoji: el.dataset.emoji })
      else if (act === "mins") patch(k, id, { mins: Math.min(S.MAX_MINS, Math.max(S.MIN_MINS, b.mins + Number(el.dataset.d))) })
      else if (act === "mins-set") patch(k, id, { mins: Number(el.dataset.m) })
      else if (act === "fix") {
        const at = scheduleOf(k).find(x => x.id === id)?.at ?? S.startOf(dayOf(k))
        patch(k, id, { fixedAt: b.fixedAt ? null : S.fmtMin(at) })
      } else if (act === "step") {
        const sid = el.closest("[data-step]").dataset.step
        patch(k, id, { steps: b.steps.map(s => s.id === sid ? { ...s, done: !s.done } : s) })
      } else if (act === "step-del") {
        const sid = el.closest("[data-step]").dataset.step
        patch(k, id, { steps: b.steps.filter(s => s.id !== sid) })
      } else if (act === "delete") {
        const was = blocksOf(k)
        editingId = null
        setBlocks(k, S.removeBlock(was, id))
        H.toast("Block deleted", { action: "Undo", onAction: () => setBlocks(k, was) })
      } else if (act === "close-edit") {
        commitEditor(k, id)
        editingId = null
        renderSheet()
      }
    })
    const txt = row.querySelector(".bk-edit-text")
    if (!txt) return
    txt.addEventListener("keydown", e => {
      if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); commitEditor(k, id); editingId = null; renderSheet() }
      else if (e.key === "Escape") { editingId = null; renderSheet() }
    })
    row.querySelector(".bk-edit-emoji").addEventListener("change", () => commitEditor(k, id))
    txt.addEventListener("change", () => commitEditor(k, id))
    row.querySelector(".bk-notes-in").addEventListener("change", () => commitEditor(k, id))
    row.querySelector(".bk-subj-sel").addEventListener("change", e => patch(k, id, { subject: e.target.value || null }))
    row.querySelector(".bk-link-sel").addEventListener("change", e => patch(k, id, { taskId: e.target.value || null }))
    row.querySelector(".bk-fix-in").addEventListener("change", e => {
      const v = e.target.value
      if (!S.isHHMM(v)) return
      if (S.toMin(v) + (blocksOf(k).find(x => x.id === id)?.mins || 0) > bedFor(k)) {
        H.toast(`That would run past bedtime (${S.fmtMin(bedFor(k))})`, { error: true }); renderSheet(); return
      }
      patch(k, id, { fixedAt: v })
    })
    const stepAdd = row.querySelector(".bk-step-add")
    stepAdd?.addEventListener("keydown", e => {
      if (e.key !== "Enter" || e.isComposing) return
      e.preventDefault()
      const t = stepAdd.value.trim().slice(0, S.MAX_TEXT)
      const b = blocksOf(k).find(x => x.id === id)
      if (!t || !b) return
      patch(k, id, { steps: [...(b.steps || []), { id: Date.now().toString(36), t, done: false }] })
      sheet.querySelector(`.bk-row[data-id="${id}"] .bk-step-add`)?.focus()
    })
  })
}

/* The editor's free-text fields are read whenever it closes or one of
   them changes, so a half-typed name is never lost to a redraw. */
function commitEditor(k, id) {
  const row = sheet.querySelector(`.bk-row[data-id="${id}"]`)
  const b = blocksOf(k).find(x => x.id === id)
  if (!row || !b) return
  const text = row.querySelector(".bk-edit-text")?.value.trim().slice(0, S.MAX_TEXT)
  const emoji = row.querySelector(".bk-edit-emoji")?.value.trim() || null
  const notes = row.querySelector(".bk-notes-in")?.value.trim() || null
  const p = {}
  if (text && text !== b.text) p.text = text
  if ((emoji || null) !== (b.emoji || null)) p.emoji = emoji
  if ((notes || null) !== (b.notes || null)) p.notes = notes
  if (!Object.keys(p).length) return
  setBlocks(k, S.updateBlock(blocksOf(k), id, p), { quiet: true })
}

function patch(k, id, p) { setBlocks(k, S.updateBlock(blocksOf(k), id, p)) }

/* Ticking a block that is a session of a task asks whether the task as a
   whole is finished too — most sessions aren't the last one. */
async function tick(k, b) {
  if (b.done) { patch(k, b.id, { done: false, doneAt: null }); return }
  const t = linkedTask(b)
  if (asksDone(t)) {
    const whole = await H.ask({
      title: "Mark the task done too?",
      message: `“${t.name}” — is the whole task finished, or was this just one session?`,
      confirmLabel: "Mark task done", cancelLabel: "Just this session", icon: "check-circle", safe: true
    })
    if (whole === null) return
    if (whole) H.markTaskDone(t.id)
  }
  const now = blocksOf(k).find(x => x.id === b.id)
  if (!now || now.done) return
  justTicked = b.id
  patch(k, b.id, { done: true, doneAt: Date.now() })
  justTicked = null
  const all = blocksOf(k)
  H.say?.(`${label(b)} done`, { sub: `${all.filter(x => x.done).length} of ${all.length} blocks`, action: "Undo", onAction: () => patch(k, b.id, { done: false, doneAt: null }) })
  navigator.vibrate?.(6)
}

/* A first guess at the emoji from the words typed, so most blocks need
   no second tap. Anything it gets wrong is one tap away. */
function guessEmoji(text) {
  const s = text.toLowerCase()
  if (/\b(rest|break|nap|chill|relax)\b|พัก/.test(s)) return "☕"
  if (/\b(lunch|dinner|breakfast|eat)\b|กินข้าว/.test(s)) return "🍜"
  if (/\b(gym|walk|run|sport|swim|football)\b/.test(s)) return "🏃"
  if (/\b(code|coding|app|website|build)\b/.test(s)) return "💻"
  if (/\b(draw|design|sketch|art)\b/.test(s)) return "🎨"
  if (/\b(essay|write|writing|report)\b/.test(s)) return "✍️"
  if (/\b(math|maths|calc)\b|คณิต/.test(s)) return "🧮"
  if (/\b(science|chem|physics|bio|lab)\b/.test(s)) return "🧪"
  return "📚"
}

/* A typed block is refused rather than placed past bedtime — the wall is
   hard. The toast offers tomorrow instead. */
function addTyped(k, text) {
  const subj = H.matchSubject(text)
  const b = S.makeBlock({ text, emoji: guessEmoji(text), subject: subj || undefined })
  const bl = blocksOf(k)
  if (bl.length >= S.MAX_BLOCKS) { H.toast(`A day holds up to ${S.MAX_BLOCKS} blocks`, { error: true }); return }
  const opts = { nowMin: k === todayKey() ? nowMin() : null, bed: bedFor(k) }
  if (!S.fitsBeforeBed(dayOf(k), b, opts)) {
    H.toast(`“${text}” doesn't fit before bedtime (${S.fmtMin(bedFor(k))})`, {
      error: true, action: "Add to tomorrow", duration: 6000,
      onAction: async () => {
        const t = S.addDays(k, 1)
        if (!(await ensureDay(t))) return
        setBlocks(t, S.addBlock(blocksOf(t), b))
        H.toast(`Added to ${H.shortDate(S.keyToDate(t))}`)
      }
    })
    refocusAdd = false
    return
  }
  setBlocks(k, S.addBlock(bl, b))
  H.say?.("Block added", { sub: text, icon: "blocks" })
}

function setStart(k, start) {
  const day = dayOf(k)
  if (day.start === start || (!day.start && start === S.DEFAULT_START)) return
  setDay(k, { ...day, start })
}
function setBed(k, v) {
  if (!S.isHHMM(v)) { renderSheet(); return }
  const day = { ...dayOf(k) }
  if (v === H.bedtime()) delete day.bedtime
  else day.bedtime = v
  setDay(k, day)
  if (v !== H.bedtime()) H.toast(`Bedtime ${v} for this day`, { action: "Every day", onAction: () => { H.setBedtime(v); renderSheet() } })
}

/* ── Persisting ─────────────────────────────────────────── */
function setBlocks(k, blocks, { quiet = false } = {}) { setDay(k, { ...dayOf(k), blocks }, { quiet }) }

function setDay(k, day, { quiet = false } = {}) {
  data[k] = day
  if (!quiet) renderSheet()
  if (H.isActive()) render()
  persist(k)
}

function persist(k) {
  Store.queueSave(uid, k, dayOf(k), (ok, written) => {
    if (ok) { lastSaved[k] = written; return }
    data[k] = lastSaved[k] || S.emptyDay()
    renderSheet()
    if (H.isActive()) render()
    H.toast("Couldn't save that — put back", { error: true })
  })
}

/* For the Ideas tab: drop one line into a day that may never have been
   on screen, so read that day first if it isn't held. A typed
   "evening: …" prefix is dropped — days are timed now. Returns the new
   block's id (for Undo), or null if it couldn't be placed. */
export async function addToDay(k, raw) {
  if (!(await ensureDay(k))) return null
  const { text } = S.parseEntry(raw, "morning")
  if (!text || blocksOf(k).length >= S.MAX_BLOCKS) return null
  const b = S.makeBlock({ text, emoji: guessEmoji(text) })
  data[k] = { ...dayOf(k), blocks: S.addBlock(blocksOf(k), b) }
  persist(k)
  if (H.isActive()) render()
  if (openKey === k) renderSheet()
  return b.id
}
export function removeFromDay(k, id) {
  data[k] = { ...dayOf(k), blocks: S.removeBlock(blocksOf(k), id) }
  persist(k)
  if (H.isActive()) render()
  if (openKey === k) renderSheet()
}

export async function copyToTomorrow() {
  if (!openKey) return
  const from = blocksOf(openKey)
  if (!from.length) return
  const to = S.addDays(openKey, 1)
  if (!(await ensureDay(to))) { H.toast("Couldn't load tomorrow — check your connection", { error: true }); return }
  const { blocks, copied } = S.copyInto(from, blocksOf(to))
  if (!copied) { H.toast(`Tomorrow is full — ${S.MAX_BLOCKS} blocks at most`, { error: true }); return }
  const before = dayOf(to)
  data[to] = { ...before, blocks, ...(dayOf(openKey).start && !before.start ? { start: dayOf(openKey).start } : {}) }
  persist(to)
  if (H.isActive()) render()
  H.toast(`Copied ${copied} block${copied === 1 ? "" : "s"} to ${H.shortDate(S.keyToDate(to))}`, {
    action: "Undo", onAction: () => { data[to] = before; persist(to); if (H.isActive()) render() }
  })
}

/* ── Drag and drop ──────────────────────────────────────
   Pointer Events, as in To Do — HTML5 drag never fires on a touchscreen.
   A drag only starts from the grip: the rest of the row is for ticking
   and editing, and on a phone the list must still scroll under a finger
   that lands on a block. The grip is touch-action:none, so pressing it
   never scrolls and the drag can start at once.

   Only flexible blocks move: a fixed block's place is its time. Dropping
   between rows puts the block before the next flexible one in the day's
   order, and the schedule does the rest. */
let drag = null

function startDrag(e, row) {
  if (e.button !== 0 && e.pointerType === "mouse") return
  e.preventDefault()
  const r = row.getBoundingClientRect()
  const ghost = row.cloneNode(true)
  ghost.classList.add("bk-ghost")
  ghost.style.width = r.width + "px"
  document.body.appendChild(ghost)
  row.classList.add("dragging")
  drag = { id: row.dataset.id, taskId: row.dataset.task || null,
           row, ghost, offX: e.clientX - r.left, offY: e.clientY - r.top,
           pointerId: e.pointerId, target: null, pendingRender: false }
  navigator.vibrate?.(8)
  moveDrag(e.clientX, e.clientY)

  const move = ev => { if (ev.pointerId === drag?.pointerId) { ev.preventDefault(); moveDrag(ev.clientX, ev.clientY) } }
  const done = commit => ev => {
    if (ev.pointerId !== drag?.pointerId) return
    window.removeEventListener("pointermove", move)
    window.removeEventListener("pointerup", up)
    window.removeEventListener("pointercancel", cancel)
    endDrag(commit)
  }
  const up = done(true), cancel = done(false)
  window.addEventListener("pointermove", move, { passive: false })
  window.addEventListener("pointerup", up)
  window.addEventListener("pointercancel", cancel)
}

function moveDrag(x, y) {
  drag.ghost.style.transform = `translate(${x - drag.offX}px, ${y - drag.offY}px)`
  clearDropChrome()
  drag.target = null
  const body = sheet.querySelector(".bk-body")
  // The page scrolls while the finger sits near either edge of the screen
  // (the bottom one sits above the dock).
  const br = body.getBoundingClientRect()
  const dockTop = sheet.querySelector(".bk-dock")?.getBoundingClientRect().top ?? innerHeight
  if (y < 60) scrollBy(0, -12)
  else if (y > dockTop - 44) scrollBy(0, 12)
  if (x < br.left || x > br.right || y < br.top || y > br.bottom) return
  const rows = [...body.querySelectorAll(".bk-tl .bk-row[data-flex='1']")].filter(r => r !== drag.row)
  // The first row whose middle is below the finger is the one to land
  // before; past the last, the block goes to the end of the day.
  const before = rows.find(r => { const rr = r.getBoundingClientRect(); return y < rr.top + rr.height / 2 })
  if (before) before.classList.add("drop-before")
  else if (rows.length) rows[rows.length - 1].classList.add("drop-after")
  body.querySelector(".bk-tl")?.classList.add("drag-over")
  drag.target = { beforeId: before ? before.dataset.id : null }
}

function clearDropChrome() {
  sheet.querySelectorAll(".drop-before,.drop-after,.drag-over")
    .forEach(el => el.classList.remove("drop-before", "drop-after", "drag-over"))
}

function endDrag(commit) {
  const was = drag
  drag = null
  was.ghost.remove()
  was.row.classList.remove("dragging")
  clearDropChrome()
  const tg = commit && was.target
  const k = openKey
  if (tg && was.taskId) { if (dropTask(k, was.taskId, tg.beforeId)) return }
  else if (tg) {
    const next = S.reorder(blocksOf(k), was.id, tg.beforeId)
    if (next !== blocksOf(k)) { setBlocks(k, next); return }
  }
  if (was.pendingRender) renderSheet()
}

// A task dropped into the day becomes a block of it: its name, subject and
// a length guessed from its points — or, for a quiz, a revision session.
function dropTask(k, taskId, beforeId) {
  const t = H.findTask(taskId)
  if (!t) return false
  const bl = blocksOf(k)
  if (bl.length >= S.MAX_BLOCKS) { H.toast(`A day holds up to ${S.MAX_BLOCKS} blocks`, { error: true }); return false }
  const tb = S.taskBlock(t, H.pointsOf(t))
  const b = S.makeBlock({ emoji: guessEmoji(t.name), ...tb })
  setBlocks(k, S.reorder(S.addBlock(bl, b), b.id, beforeId))
  return true
}

/* For the page's day alert: today's caution level, or null when today
   has no plan or couldn't be read. */
export async function todayStatus() {
  const k = todayKey()
  if (!(await ensureDay(k)) || !blocksOf(k).length) return null
  return { ...S.caution(scheduleOf(k), bedFor(k)), key: k, bedHHMM: S.fmtMin(bedFor(k)) }
}

/* Inline handlers in the markup resolve against window. */
Object.assign(window, {
  bkOpenDay: openDay, bkCloseDay: closeDay, bkShiftDay: shiftDay,
  bkMonth: goMonth, bkToday: goToday, bkCopyTomorrow: copyToTomorrow,
  bkReview: openReview, bkCloseReview: closeReview
})
