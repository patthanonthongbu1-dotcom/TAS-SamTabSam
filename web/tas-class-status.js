/* ─────────────────────────────────────────────────────────────
   Class: "What are you up to?" A short note, a state, and one thing from
   your To Do. The To Do here is the same list as the calendar's (todo/{uid},
   through the same two modules), so changing it here changes it there.

   Your own tasks are private: picking one only copies its name into the
   note, in plain sight, before anything is shared.
   ───────────────────────────────────────────────────────────── */
import { esc } from "./tas-road-parts.js"
import { say } from "./tas-road-toast.js"
import { flag } from "./tas-road-ui.js"
import * as T from "./tas-todo-state.js"
import * as Todo from "./tas-todo-store.js"
import * as S from "./tas-class-store.js"
import { MAX_NOTE, STATES, stateOf, untilWhen } from "./tas-class-state.js"
import { I, coin, sheet, trying, dropdown, asOption, saw } from "./tas-class-ui.js"

const short = s => [...String(s)].slice(0, MAX_NOTE).join("")
const CLEAR = [["1", "1 hour"], ["4", "4 hours"], ["day", "The end of today"]]

/** now: what they share already, if anything. tasks: class tasks they could be on. */
export async function openStatus({ now, tasks = [], from }) {
  let state = stateOf(now), items = null, index = new Map(), done = {}, picked = now?.task || "", filled = "", clear = "1"
  const s = sheet("What are you up to?", `<div class="cl-field"><input class="cl-in" id="clNote" maxlength="${MAX_NOTE}" autocomplete="off" aria-label="Your note" placeholder="Write a short note" value="${esc(now?.note || "")}"></div>
    <div class="cl-states" role="group" aria-label="How is it going">${["work", "help", "rest"].map(k => `<button type="button" data-state="${k}">${I[k]}${STATES[k][0]}</button>`).join("")}</div>
    <p class="cl-hint" id="clHelp">This also asks the class, so people can answer you.</p>
    <h2 class="cl-lab">From my To Do</h2><div class="cl-todo" role="group" aria-label="My To Do"><div class="cl-post wait"></div></div><div id="clAdd"></div>
    <span class="cl-lab">Clear it after</span><div id="clClear"></div>
    <button type="button" class="rd-btn">Share</button>${now ? `<button type="button" class="rd-text mid" data-a="stop">Clear my note now</button>` : ""}`, from)
  const box = s.$("#clNote"), list = s.$(".cl-todo"), go = s.$(".rd-btn"), all = () => [...index.values()]
  dropdown(s.$("#clClear"), { label: "Clear it after", value: clear, options: CLEAR.map(([value, name]) => ({ value, name, icon: " " })), onPick: v => { clear = v } })
  const add = dropdown(s.$("#clAdd"), { label: "Add to my To Do", hint: "Add to my To Do", options: [], onPick: id => {
    const t = index.get(id)
    change(T.addItem(items, T.makeItem({ ref: id, source: t._personal ? "personal" : "shared" })))
  } })

  const rows = () => items ? T.resolveItems(items, index).filter(r => !r.orphan && !done[r.ref]) : []
  const keyOf = r => r.ref || r.id
  function draw() {
    s.el.querySelectorAll("[data-state]").forEach(b => b.setAttribute("aria-pressed", b.dataset.state === state))
    s.$("#clHelp").hidden = state !== "help"
    if (!items) return
    list.innerHTML = rows().map(r => `<div class="cl-td" data-id="${esc(r.id)}"><button type="button" class="cl-tdb" data-key="${esc(keyOf(r))}" aria-pressed="${keyOf(r) === picked}"><i></i>${r.task ? coin(r.task, 32) : I.work}<span><b>${esc(r.title)}</b><small>${r.source === "shared" ? "Class homework" : keyOf(r) === picked ? "Only yours. Classmates will see your note" : "Only yours"}</small></span></button>
      <button type="button" class="cl-ib grip" data-a="grip" aria-label="Move ${esc(r.title)}. Use the up and down arrows">${I.grip}</button><button type="button" class="cl-ib" data-a="off" aria-label="Take ${esc(r.title)} off my To Do">${I.close}</button></div>`).join("") || `<p class="cl-hint">Nothing on your To Do. Add something below.</p>`
    const on = T.refIds(items)
    add.set(all().filter(t => t.name && t.type !== "marker" && !on.has(t.id) && !done[t.id]).sort((a, b) => String(a.end || "9").localeCompare(String(b.end || "9"))).map(asOption))
  }
  /** Shown at once, then saved. Put back if it didn't save. */
  async function change(next) {
    const was = items
    items = next; draw()
    if (await Todo.saveTodo(S.myUid(), next)) return
    if (items === next) items = was
    draw(); say("Couldn't save your To Do", { sub: "It's back the way it was.", icon: "alert" })
  }
  function pick(key) {
    const r = rows().find(x => keyOf(x) === key)
    picked = picked === key ? "" : key
    // Fills the note in only while it's empty or still says what was filled in before
    const text = picked && r.source !== "shared" ? short(r.title) : ""
    if (!box.value.trim() || box.value === filled) { box.value = text; filled = text }
    draw(); list.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true })
  }
  s.el.addEventListener("click", async e => {
    const b = e.target.closest("[data-state],[data-key],[data-a]")
    if (!b) return
    const id = b.closest(".cl-td")?.dataset.id
    if (b.dataset.state) { state = b.dataset.state; draw() }
    else if (b.dataset.key) pick(b.dataset.key)
    else if (b.dataset.a === "off") change(T.removeItem(items, id))
    else if (b.dataset.a === "stop" && await trying(b, S.stopNow)) { s.shut(); say("Note cleared", { icon: "me" }) }
  })
  // Move a row by its grip, or with the arrow keys on it
  list.addEventListener("keydown", e => {
    const step = { ArrowUp: -1, ArrowDown: 1 }[e.key], g = e.target.closest(".grip")
    if (!g || !step) return
    e.preventDefault()
    const id = g.closest(".cl-td").dataset.id, l = rows(), to = l[l.findIndex(r => r.id === id) + step]
    if (!to) return
    change(T.moveItem(items, id, to.id, step < 0)); list.querySelector(`[data-id="${CSS.escape(id)}"] .grip`).focus()
  })
  list.addEventListener("pointerdown", e => {
    const row = e.target.closest(".grip")?.closest(".cl-td")
    if (!row || e.button > 0) return
    e.preventDefault()
    let y0 = e.clientY
    list.setPointerCapture(e.pointerId); row.classList.add("held")
    const move = ev => {
      const at = [...list.children].find(r => { const b = r.getBoundingClientRect(); return r !== row && ev.clientY > b.top && ev.clientY < b.bottom })
      if (at) { const top = row.offsetTop; list.insertBefore(row, row.compareDocumentPosition(at) & 4 ? at.nextSibling : at); y0 += row.offsetTop - top }
      row.style.transform = `translateY(${ev.clientY - y0}px)`
    }
    const end = () => {
      for (const n of ["pointerup", "pointercancel"]) list.removeEventListener(n, end)
      list.removeEventListener("pointermove", move)
      const after = row.nextElementSibling, before = row.previousElementSibling, id = row.dataset.id, l = rows(), i = l.findIndex(r => r.id === id)
      if (after ? l[i + 1]?.id !== after.dataset.id : before && i !== l.length - 1) change(T.moveItem(items, id, (after || before).dataset.id, !!after))
      else draw()
    }
    list.addEventListener("pointermove", move)
    for (const n of ["pointerup", "pointercancel"]) list.addEventListener(n, end)
  })

  go.onclick = async () => {
    const task = tasks.find(t => t.id === picked) || (index.get(picked)?._personal ? null : index.get(picked)), note = box.value.trim()
    if (!note && !task) return flag(box, "Write a note or pick something.")
    if (await trying(go, async () => {
      let post = ""
      if (state === "help") {
        // The same ask keeps its question; a new one asks again
        if (now?.post && now.note === (note || undefined) && (now.task || "") === (task?.id || "")) post = now.post
        else { post = await S.send({ kind: "q", text: note || `Can someone help me with ${task.name}?`, hid: false, task }); saw(post); if (discord) S.tell({ post, discord: true }) }
      }
      await S.goOn(task, { note, state, until: untilWhen(clear), post })
    })) { s.shut(); say(state === "help" ? "Asked the class" : "Shared with Class", { sub: note || task.name, icon: "me" }) }
  }
  let discord = false
  S.hasDiscord().then(y => { discord = y; if (y) s.$("#clHelp").textContent = "This also asks the class, here and on Discord, so people can answer you." })
  draw()
  try {
    const stored = await Todo.loadTodo(S.myUid())
    if (!stored) throw new Error("to do")
    const more = await S.mineToPick(stored.filter(i => i.ref).map(i => i.ref), tasks)
    index = T.buildTaskIndex([...tasks, ...more.older], more.own); done = more.done; items = stored
    draw()
  } catch (e) { list.innerHTML = `<p class="cl-hint">Couldn't load your To Do. You can still write a note.</p>`; s.$("#clAdd").hidden = true }
}
