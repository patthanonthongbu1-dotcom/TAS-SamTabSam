"""Changes to TAS that Claude proposes and the user approves.

Pure logic, no Firestore: build() turns what Claude asked for into stored
changes, using TAS's own names and values; apply() works out the writes.
tas33_mcp_server.py does the reading and writing, in one transaction.

A stored change:
    { op:"done",        id, personal, done }
    { op:"progress",    id, personal, next|None, was|None }
    { op:"todo_add",    item }
    { op:"todo_remove", id }        { op:"todo_move", id, beforeId|None }
    { op:"todo_note",   id, notes, was }
    { op:"edit_task",   id, personal, patch, was }
    { op:"delete_task", id, personal, was }
    { op:"add_idea",    idea }
`was` is what TAS held when Claude looked. If it holds something else by the
time of approval, nothing is saved. web/tas-claude-changes.js applies the
same list when the user approves inside TAS instead; keep the two in step.
"""

import secrets
import time
from datetime import date
from typing import Literal

from pydantic import BaseModel, Field

MAX_CHANGES = 20
MAX_TEXT, MAX_NOTES, MAX_IDEA, MAX_IDEAS = 200, 2000, 500, 300
TYPE_LABEL = {"normal": "Send On", "deadline": "Send Before", "prediction": "Estimated"}
TYPE_ALIASES = {"send_on": "normal", "send_before": "deadline", "estimated": "prediction"}
FIELD_LABEL = {"name": "name", "subject": "subject", "type": "type", "start": "start",
               "end": "due", "note": "note", "difficulty": "points"}
MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()


class Stale(Exception):
    """TAS changed since the card was made."""


class ChangeIn(BaseModel):
    """One change. `op` decides which other fields matter."""
    op: Literal["done", "progress", "todo_add", "todo_remove", "todo_move", "todo_note",
                "edit_task", "delete_task", "add_idea"]
    task_id: str | None = Field(None, description="For done, progress, todo_add, edit_task, delete_task")
    done: bool = Field(True, description="done: False marks it not done")
    value: int | None = Field(None, ge=0, description="progress: steps finished, or the percentage")
    total: int | None = Field(None, ge=2, le=20, description="progress: how many steps in all; omit to keep the current setup")
    percent: bool = Field(False, description="progress: value is a percentage instead of steps")
    todo_id: str | None = Field(None, description="todo_remove, todo_move, todo_note: the row's id from list_todo")
    before_todo_id: str | None = Field(None, description="todo_move: put it above this row; omit for the end")
    text: str | None = Field(None, description="todo_note: the note (empty clears it). todo_add without task_id: a free-typed row. add_idea: the idea")
    name: str | None = Field(None, description="edit_task")
    subject: str | None = Field(None, description="edit_task: a TAS subject")
    type: str | None = Field(None, description="edit_task: normal, deadline or prediction")
    start: str | None = Field(None, description="edit_task: YYYY-MM-DD")
    end: str | None = Field(None, description="edit_task: due date YYYY-MM-DD, or the day of a marker")
    note: str | None = Field(None, description="edit_task")
    points: int | None = Field(None, ge=0, le=7500, description="edit_task: 0 clears it")


def new_id() -> str:
    return "c" + secrets.token_hex(6)


def day_text(s) -> str:
    try:
        d = date.fromisoformat(str(s))
        return f"{d.day} {MONTHS[d.month - 1]}" + ("" if d.year == date.today().year else f" {d.year}")
    except ValueError:
        return "no date"


def progress_text(p) -> str:
    if not p:
        return "not set"
    return f"{p['value']}%" if p.get("mode") == "percent" else f"{p['value']} of {p['total']} steps"


def field_text(key, v) -> str:
    if key in ("start", "end"):
        return day_text(v)
    if key == "type":
        return TYPE_LABEL.get(TYPE_ALIASES.get(v, v), "Send On")
    if key == "difficulty":
        return str(v) if v else "estimated"
    return str(v or "empty")


def find_item(items, iid):
    return next((i for i in items if i["id"] == iid), None)


# --- Building: Claude's request -> stored changes + the lines people read ---

def build(asked: list[ChangeIn], state: dict, match_subject) -> tuple[list[dict], list[dict]]:
    """(changes, lines), or ValueError with a message Claude can act on.

    state: {tasks: {id: task}, done: {}, progress: {}, todo: [items]}.
    match_subject(text) gives the canonical subject or None.
    """
    if not asked:
        raise ValueError("No changes given.")
    if len(asked) > MAX_CHANGES:
        raise ValueError(f"Up to {MAX_CHANGES} changes at a time.")
    tasks, changes, lines, seen = state["tasks"], [], [], set()

    def title(item):
        if item["source"] == "note":
            return item["text"] or "Untitled note"
        return (tasks.get(item["ref"]) or {}).get("name") or "Task removed"

    for a in asked:
        target = a.todo_id if a.op in ("todo_remove", "todo_move", "todo_note") else a.task_id
        if target:
            if (a.op, target) in seen:
                raise ValueError(f"Two {a.op} changes for {target!r}: put them in one.")
            seen.add((a.op, target))
        t = None
        if a.op in ("done", "progress", "edit_task", "delete_task") or (a.op == "todo_add" and a.task_id):
            t = tasks.get(a.task_id or "")
            if not t:
                raise ValueError(f"No task with id {a.task_id!r}. list_tasks and list_personal_tasks give ids.")
        name = (t or {}).get("name") or "Untitled task"
        personal = bool((t or {}).get("personal"))
        line = {"icon": a.op, "text": "", "detail": "", "danger": False, "class": False}

        if a.op == "done":
            c = {"op": "done", "id": t["id"], "personal": personal, "done": a.done}
            line["text"] = f"{'Mark done' if a.done else 'Mark not done'}: {name}"

        elif a.op == "progress":
            was = state["progress"].get(t["id"]) or None
            if a.value is None:
                raise ValueError("progress needs a value.")
            if a.percent:
                nxt = {"mode": "percent", "value": min(100, a.value), "total": 100}
            else:
                keep = was if was and was.get("mode") == "steps" else None
                total = a.total or (keep or {}).get("total")
                if not total:
                    raise ValueError(f"{name!r} has no steps set up yet: pass total, or percent=true.")
                if a.value > total:
                    raise ValueError(f"{a.value} is more than {total} steps.")
                nxt = {"mode": "steps", "value": a.value, "total": total}
                if keep and keep.get("names") and total == keep["total"]:
                    nxt["names"] = keep["names"]
            c = {"op": "progress", "id": t["id"], "personal": personal, "next": nxt, "was": was}
            line.update(text=f"Progress: {name}", detail=f"{progress_text(was)} → {progress_text(nxt)}")

        elif a.op == "todo_add":
            if t:
                if t.get("type") == "marker":
                    raise ValueError(f"{name!r} is a marker, not work, so it can't go on the To Do list.")
                if any(i["ref"] == t["id"] for i in state["todo"]):
                    raise ValueError(f"{name!r} is already on the To Do list.")
            elif not (a.text or "").strip():
                raise ValueError("todo_add needs a task_id, or text for a free-typed row.")
            c = {"op": "todo_add", "item": {
                "id": new_id(), "ref": t["id"] if t else None,
                "source": "note" if not t else "personal" if personal else "shared",
                "text": "" if t else a.text.strip()[:MAX_TEXT], "notes": "",
                "createdAt": int(time.time() * 1000)}}
            line["text"] = f"Add to To Do: {name if t else c['item']['text']}"

        elif a.op in ("todo_remove", "todo_move", "todo_note"):
            item = find_item(state["todo"], a.todo_id)
            if not item:
                raise ValueError(f"No To Do row {a.todo_id!r}. list_todo gives the ids.")
            c = {"op": a.op, "id": item["id"]}
            if a.op == "todo_remove":
                line["text"] = f"Take off To Do: {title(item)}"
            elif a.op == "todo_move":
                before = find_item(state["todo"], a.before_todo_id) if a.before_todo_id else None
                if a.before_todo_id and (not before or before is item):
                    raise ValueError(f"No other To Do row {a.before_todo_id!r}.")
                c["beforeId"] = before["id"] if before else None
                line.update(text=f"Move on To Do: {title(item)}",
                            detail=f"above {title(before)}" if before else "to the end")
            else:
                c.update(notes=(a.text or "").strip()[:MAX_NOTES], was=item["notes"])
                line.update(text=f"To Do note: {title(item)}", detail=c["notes"] or "note removed")

        elif a.op == "edit_task":
            patch = edit_patch(a, t, match_subject)
            c = {"op": "edit_task", "id": t["id"], "personal": personal, "patch": patch,
                 "was": {k: t.get(k) for k in patch if k != "pointsScale"}}
            line.update(text=f"Edit: {name}", detail="\n".join(
                f"{FIELD_LABEL[k]}: {field_text(k, t.get(k))} → {field_text(k, v)}"
                for k, v in patch.items() if k in FIELD_LABEL and not (k == "start" and "date" in patch)))
            line["class"] = not personal

        elif a.op == "delete_task":
            c = {"op": "delete_task", "id": t["id"], "personal": personal,
                 "was": {k: t.get(k) for k in ("name", "end")}}
            line.update(text=f"Delete: {name}", detail=f"due {day_text(t.get('end'))}" if t.get("end") else "",
                        danger=True)
            line["class"] = not personal

        else:
            text = (a.text or "").strip()
            if not text:
                raise ValueError("add_idea needs text.")
            c = {"op": "add_idea", "idea": {"id": new_id(), "text": text[:MAX_IDEA], "at": int(time.time() * 1000)}}
            line.update(text="Save an idea", detail=c["idea"]["text"])
        changes.append(c)
        lines.append(line)

    gone = {c["id"] for c in changes if c["op"] == "delete_task"}
    if any(c["op"] != "delete_task" and (c.get("id") in gone or (c.get("item") or {}).get("ref") in gone) for c in changes):
        raise ValueError("One change deletes a task that another one uses. Pick one.")
    return changes, lines


def edit_patch(a: ChangeIn, t: dict, match_subject) -> dict:
    """The fields that really change, checked like saveTask() does."""
    marker = t.get("type") == "marker"
    new: dict = {}
    if a.name is not None:
        new["name"] = a.name.strip()
        if not new["name"]:
            raise ValueError("The task needs a name.")
    if a.subject is not None:
        new["subject"] = match_subject(a.subject)
        if not new["subject"]:
            raise ValueError(f"{a.subject!r} isn't on the class's subject list.")
    if a.note is not None:
        new["note"] = a.note.strip()
    for k in ("start", "end"):
        v = getattr(a, k)
        if v is not None:
            try:
                new[k] = date.fromisoformat(v).isoformat()
            except ValueError:
                raise ValueError(f"{k} must be YYYY-MM-DD, not {v!r}.") from None
    if t.get("daily") and ("start" in new or "end" in new):
        raise ValueError("A daily task has no dates.")
    if marker:
        if a.type is not None or a.points is not None:
            raise ValueError("A marker has no type or points to change.")
        new.pop("start", None)
        if "end" in new:
            new["start"] = new["date"] = new["end"]   # a marker sits on one day
    else:
        if a.type is not None:
            kind = TYPE_ALIASES.get(a.type, a.type)
            if kind not in TYPE_LABEL:
                raise ValueError("type must be normal, deadline or prediction.")
            new["type"] = kind
        if a.points is not None:
            new["difficulty"] = a.points or None
        start, end = new.get("start", t.get("start")), new.get("end", t.get("end"))
        if start and end and start > end:
            raise ValueError(f"The start date ({start}) has to be on or before the due date ({end}).")
    patch = {k: v for k, v in new.items() if (t.get(k) or None) != (v or None)}
    if not patch:
        raise ValueError(f"{t.get('name')!r} already looks like that: nothing to change.")
    if "difficulty" in patch:
        patch["pointsScale"] = 2
    return patch


def summary_of(changes: list[dict]) -> str:
    n = len(changes)
    return f"{n} change{'' if n == 1 else 's'}"


# --- Applying: stored changes + what TAS holds now -> writes ---

def moved(items, iid, before_id):
    item = find_item(items, iid)
    rest = [i for i in items if i["id"] != iid]
    at = next((n for n, i in enumerate(rest) if i["id"] == before_id), len(rest))
    return rest[:at] + [item] + rest[at:]


def apply(changes: list[dict], state: dict) -> dict:
    """What to write, or Stale if TAS no longer matches. All or nothing.

    A change that is already true counts as fine, so approving twice from
    two places can't fail halfway. state also has ideas: [..].
    """
    tasks = state["tasks"]
    out = {"done": {}, "progress": {}, "edits": [], "deletes": [], "todo": None, "ideas": None}
    todo, ideas = list(state["todo"]), list(state["ideas"])
    for c in changes:
        op = c["op"]
        if op in ("done", "progress", "edit_task"):
            t = tasks.get(c["id"])
            if not t or bool(t.get("personal")) != c["personal"]:
                raise Stale("One of these tasks was deleted.")
        if op == "done":
            if bool(state["done"].get(c["id"])) != c["done"]:
                out["done"][c["id"]] = c["done"]
        elif op == "progress":
            now = state["progress"].get(c["id"]) or None
            if now == c["next"]:
                continue
            if now != c["was"]:
                raise Stale(f"The progress on “{t.get('name')}” changed.")
            out["progress"][c["id"]] = c["next"]
        elif op == "edit_task":
            for k, was in c["was"].items():
                if (t.get(k) or None) not in ((was or None), (c["patch"][k] or None)):
                    raise Stale(f"“{t.get('name')}” was edited.")
            out["edits"].append(c)
        elif op == "delete_task":
            t = tasks.get(c["id"])
            if not t:
                continue
            if any((t.get(k) or None) != (v or None) for k, v in c["was"].items()):
                raise Stale(f"“{t.get('name')}” was edited.")
            out["deletes"].append(c)
        elif op == "todo_add":
            item = c["item"]
            if item["ref"] and item["ref"] not in tasks:
                raise Stale("One of these tasks was deleted.")
            if not any(i["id"] == item["id"] or (item["ref"] and i["ref"] == item["ref"]) for i in todo):
                todo.append(dict(item))
        elif op == "todo_remove":
            todo = [i for i in todo if i["id"] != c["id"]]
        elif op in ("todo_move", "todo_note"):
            item = find_item(todo, c["id"])
            if not item or (c.get("beforeId") and not find_item(todo, c["beforeId"])):
                raise Stale("The To Do list changed.")
            if op == "todo_move":
                todo = moved(todo, c["id"], c["beforeId"])
            else:
                if item["notes"] not in (c["was"], c["notes"]):
                    raise Stale("That To Do note was edited.")
                todo = [{**i, "notes": c["notes"]} if i is item else i for i in todo]
        elif op == "add_idea":
            if len(ideas) >= MAX_IDEAS:
                raise Stale("Your Ideas list is full.")
            if not find_item(ideas, c["idea"]["id"]):
                ideas = [c["idea"], *ideas]
    if any(c["op"].startswith("todo_") for c in changes):
        keys = ("id", "ref", "source", "text", "notes", "order", "createdAt")
        out["todo"] = [{k: {**i, "order": n}[k] for k in keys} for n, i in enumerate(todo)]
    if any(c["op"] == "add_idea" for c in changes):
        out["ideas"] = ideas
    return out


# --- Blocks: applyOps() from web/tas-blocks-state.js ---

PATCHABLE = ("text", "emoji", "mins", "subject", "notes", "steps", "fixedAt", "taskId")


def apply_ops(day: dict, ops: list, clean, is_time) -> tuple[dict, int]:
    """(day, skipped). clean(list) cleans blocks like sanitizeBlocks()."""
    d, skipped = {**day, "blocks": clean(day.get("blocks"))}, 0

    def one(b):
        if b.get("steps"):
            b = {**b, "steps": [{"id": s.get("id") or new_id(), "t": s.get("t"), "done": s.get("done") is True}
                                for s in b["steps"] if isinstance(s, dict) and s.get("t")]}
        got = clean([{"mins": 30, **b}])
        return got[0] if got else None

    for o in ops if isinstance(ops, list) else []:
        op, blocks = (o.get("op"), d["blocks"]) if isinstance(o, dict) else (None, d["blocks"])
        at = next((n for n, b in enumerate(blocks) if op in ("update", "remove", "tick") and b["id"] == o.get("id")), None)
        if op == "add":
            raw = o.get("block") or {}
            taken = any(b["id"] == raw.get("id") for b in blocks)
            b = one({**raw, "done": False, "id": new_id() if taken or not raw.get("id") else raw["id"]})
            if not b or len(blocks) >= 60:
                skipped += 1
                continue
            i = next((n for n, x in enumerate(blocks) if x["id"] == o.get("beforeId")), len(blocks))
            d["blocks"] = blocks[:i] + [b] + blocks[i:]
        elif op == "update" and at is not None:
            nb = {**blocks[at], **{k: v for k, v in (o.get("patch") or {}).items() if k in PATCHABLE}}
            nb = one({k: v for k, v in nb.items() if v not in (None, "")}) or blocks[at]
            d["blocks"] = blocks[:at] + [nb] + blocks[at + 1:]
        elif op == "remove" and at is not None:
            d["blocks"] = blocks[:at] + blocks[at + 1:]
        elif op == "tick" and at is not None:
            b = {k: v for k, v in blocks[at].items() if k != "doneAt"}
            b["done"] = o.get("done") is not False
            if b["done"]:
                b["doneAt"] = o.get("at") or int(time.time() * 1000)
            d["blocks"] = blocks[:at] + [b] + blocks[at + 1:]
        elif op == "set_start" and is_time(o.get("start")):
            d["start"] = o["start"]
        elif op == "set_bedtime" and is_time(o.get("bedtime")):
            d["bedtime"] = o["bedtime"]
        elif op == "replace" and isinstance(o.get("blocks"), list):
            made = [one({**b, "done": False, "id": b.get("id") or new_id()}) for b in o["blocks"] if isinstance(b, dict)]
            d["blocks"] = [b for b in made if b][:60]
        else:
            skipped += 1
    return d, skipped
