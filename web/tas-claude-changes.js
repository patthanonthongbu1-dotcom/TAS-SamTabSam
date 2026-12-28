/* Changes Claude proposed from a chat, for when they are approved here
   instead of on the chat's own card. Pure: the TAS connector wrote the
   list and the lines people read (web/mcp/tas_changes.py), this cleans it
   and says whether it still fits. calendar.html does the saving. */

const OPS = ["done", "progress", "todo_add", "todo_remove", "todo_move", "todo_note", "edit_task", "delete_task", "add_idea"]
const TASK_OPS = ["done", "progress", "edit_task"]

/* A waiting request as { id, createdAt, changes, lines }, or null if it is
   anything else — a Blocks proposal, or a kind this version doesn't know.
   All or nothing: half a list is not what was asked for. */
export function sanitizeChanges(p) {
  if (!p || p.kind !== "changes" || typeof p.id !== "string") return null
  const list = p.changes
  if (!Array.isArray(list) || !list.length || list.length > 20) return null
  if (!list.every(c => c && OPS.includes(c.op))) return null
  if (!Array.isArray(p.lines) || p.lines.length !== list.length) return null
  return { id: p.id, createdAt: Number(p.createdAt) || 0, changes: list, lines: p.lines }
}

export const howMany = p => p.changes.length === 1 ? "a change" : `${p.changes.length} changes`

/* Does it touch something the whole class sees? */
export const forClass = p => p.changes.some(c => ["edit_task", "delete_task"].includes(c.op) && !c.personal)

/* What the review says, one change per paragraph. */
export function reviewText(p) {
  return p.lines.map(l => [l.text, l.detail, l.class ? "Everyone in the class sees this" : ""].filter(Boolean).join("\n")).join("\n\n")
}

// null, "" and a missing field are the same thing; so is key order
const plain = v => v && typeof v === "object"
  ? JSON.stringify(Object.keys(v).sort().map(k => [k, v[k]])) : (v || null)
const same = (a, b) => plain(a) === plain(b)

/* Why the list can't be applied any more, or null when it can. Something
   already the way Claude wanted it is fine, so a second try after a failed
   save picks up where it stopped. state: { task(id), progress(id), todo } */
export function outdated(p, state) {
  for (const c of p.changes) {
    const t = c.id ? state.task(c.id) : null
    if (TASK_OPS.includes(c.op) && !t) return "One of these tasks was deleted."
    if (c.op === "todo_add" && c.item.ref && !state.task(c.item.ref)) return "One of these tasks was deleted."
    if (c.op === "progress") {
      const now = state.progress(c.id)
      if (!same(now, c.was) && !same(now, c.next)) return `The progress on “${t.name}” changed.`
    }
    if (c.op === "edit_task")
      for (const k of Object.keys(c.was)) if (!same(t[k], c.was[k]) && !same(t[k], c.patch[k])) return `“${t.name}” was edited.`
    if (c.op === "delete_task" && t)   // the page gives a daily task today's date
      for (const k of Object.keys(c.was)) if (!(k === "end" && t.daily) && !same(t[k], c.was[k])) return `“${t.name}” was edited.`
    if (c.op === "todo_move" || c.op === "todo_note") {
      const item = state.todo.find(i => i.id === c.id)
      if (!item || (c.beforeId && !state.todo.some(i => i.id === c.beforeId))) return "The To Do list changed."
      if (c.op === "todo_note" && item.notes !== c.was && item.notes !== c.notes) return "That To Do note was edited."
    }
  }
  return null
}

/* The To Do list with its changes made. S is tas-todo-state.js. */
export function todoAfter(items, changes, S) {
  let out = items
  for (const c of changes) {
    if (c.op === "todo_add" && !out.some(i => i.id === c.item.id || (c.item.ref && i.ref === c.item.ref))) out = S.addItem(out, c.item)
    else if (c.op === "todo_remove") out = S.removeItem(out, c.id)
    else if (c.op === "todo_move") out = S.moveItem(out, c.id, c.beforeId, true)
    else if (c.op === "todo_note") out = S.updateItem(out, c.id, { notes: c.notes })
  }
  return out
}
