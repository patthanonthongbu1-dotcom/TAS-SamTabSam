"""python test_tas33.py -- the approval flow, against a pretend Firestore.

Nothing here can reach the real one: db() and the signing key are replaced
before anything runs. Also compares apply_ops() with the app's applyOps(),
which needs node.
"""
import asyncio
import copy
import json
import os
import subprocess

import tas33_mcp_server as m
import tas_changes as lib
from google.api_core.exceptions import AlreadyExists
from mcp.client import Client

ME = "me"
DEL = m.firestore.DELETE_FIELD


class Snap:
    def __init__(self, ref): self.id, self.d = ref.id, copy.deepcopy(STORE.get(ref.path))
    exists = property(lambda s: s.d is not None)
    def to_dict(self): return copy.deepcopy(self.d)


def merged(old, new):
    out = dict(old or {})
    for k, v in new.items():
        if v is DEL: out.pop(k, None)
        elif isinstance(v, dict): out[k] = merged(out.get(k) if isinstance(out.get(k), dict) else {}, v)
        else: out[k] = v
    return out


class Doc:
    def __init__(self, path): self.path, self.id = path, path.split("/")[-1]
    def collection(self, n): return Col(f"{self.path}/{n}")
    def get(self, transaction=None):
        if transaction: assert not transaction.w, "Firestore needs reads before writes"
        return Snap(self)
    def set(self, d, merge=False): STORE[self.path] = merged(STORE.get(self.path), d) if merge else copy.deepcopy(d)
    def update(self, d): assert self.path in STORE; STORE[self.path].update(copy.deepcopy(d))
    def create(self, d):
        if self.path in STORE: raise AlreadyExists("exists")
        self.set(d)
    def delete(self): STORE.pop(self.path, None)


class Col:
    n = 0
    def __init__(self, path): self.path = path
    def document(self, i=None):
        if not i: Col.n += 1; i = f"auto{Col.n}"
        return Doc(f"{self.path}/{i}")
    def add(self, d): r = self.document(); r.set(d); return None, r
    def where(self, filter):
        docs = self.stream()
        return type("Q", (), {"stream": lambda q: [s for s in docs if s.d.get(filter.field_path) == filter.value]})()
    def stream(self): return [Snap(Doc(p)) for p in list(STORE) if p.rpartition("/")[0] == self.path]


class Tx:
    def __init__(self): self.w = []
    def set(self, r, d, merge=False): self.w.append(lambda: r.set(d, merge))
    def update(self, r, d): self.w.append(lambda: r.update(d))
    def delete(self, r): self.w.append(r.delete)


def in_transaction(fn):
    tx = Tx(); out = fn(tx)
    for w in tx.w: w()
    return out


class Db:
    collection = staticmethod(Col)


m.db, m.in_transaction, m.signing_key, m.DEFAULT_UID = Db, in_transaction, lambda: b"test", ME
STORE = {}


def reset():
    STORE.clear()
    STORE.update(copy.deepcopy({
        "tasks/hw": {"name": "ทำใบงาน 1.4 - 1.8", "subject": "ประวัติศาสตร์", "type": "send_on", "start": "2026-12-20", "end": "2026-12-31", "note": ""},
        "tasks/quiz": {"name": "Ch.3", "subject": "ศิลปะ", "type": "marker", "markerType": "quiz", "date": "2027-01-05", "start": "2027-01-05", "end": "2027-01-05"},
        f"userTasks/{ME}/tasks/art": {"name": "Art collab", "subject": "ศิลปะ", "type": "deadline", "start": "2026-12-20", "end": "2026-12-31", "difficulty": 500, "pointsScale": 2},
        "subjects/list": {"items": [{"name": "ศิลปะ", "short": "Art"}, {"name": "ประวัติศาสตร์"}]},
        f"userDone/{ME}": {"done": {"old": 5}, "progress": {"art": {"mode": "steps", "value": 1, "total": 3, "names": ["a", "b", "c"]}}, "difficulty": {"x": 9}, "ptsScale": 2},
        f"todo/{ME}": {"items": [{"id": "t1", "ref": "hw", "source": "shared", "text": "", "notes": "", "order": 0, "createdAt": 1},
                                 {"id": "t2", "ref": None, "source": "note", "text": "Buy glue", "notes": "", "order": 1, "createdAt": 2}]},
    }))


def rest():
    """Everything except the waiting requests."""
    return {k: v for k, v in STORE.items() if "/proposals/" not in k}


async def main():
    async with Client(m.mcp) as c:
        async def call(name, /, **a):
            r = await c.call_tool(name, a)
            assert not r.is_error, (name, r.content)
            if r.structured_content is None:   # a plain dict comes back as text
                r.structured_content = json.loads(r.content[0].text)
            return r

        async def ask(*changes):
            """Propose, and prove that proposing alone changes nothing."""
            before = copy.deepcopy(rest())
            r = await call("propose_changes", changes=list(changes))
            assert rest() == before, "a proposal changed something"
            return r

        async def press(r, tool="resolve_proposal", **a):
            if tool == "resolve_proposal": a.setdefault("approve", True)
            out = await call(tool, proposal_id=r.structured_content["proposal_id"], key=r.meta["tas33/key"], **a)
            return out.structured_content

        tools = {t.name: t for t in (await c.list_tools()).tools}
        for n in ("resolve_proposal", "reject_all_proposals", "undo_proposal", "proposal_status", "save_task_form"):
            assert tools[n].meta["ui"]["visibility"] == ["app"], n
        for n in ("propose_changes", "add_block", "edit_block", "build_day", "tick_block"):
            assert tools[n].meta["ui"]["resourceUri"] == m.CARD_URI and "uid" not in tools[n].input_schema["properties"], n

        # Every kind at once
        reset()
        r = await ask({"op": "done", "task_id": "hw"}, {"op": "progress", "task_id": "art", "value": 2},
                      {"op": "todo_add", "task_id": "art"}, {"op": "todo_move", "todo_id": "t2", "before_todo_id": "t1"},
                      {"op": "todo_note", "todo_id": "t1", "text": "page 4"},
                      {"op": "edit_task", "task_id": "art", "end": "2027-01-01", "points": 1000},
                      {"op": "edit_task", "task_id": "quiz", "end": "2027-01-06"}, {"op": "add_idea", "text": "#art zine"})
        assert "key" not in json.dumps(r.structured_content) and r.meta["tas33/key"] not in r.content[0].text
        lines = r.structured_content["lines"]
        assert lines[1]["detail"] == "1 of 3 steps → 2 of 3 steps" and "due: 31 Dec → 1 Jan" in lines[5]["detail"], lines
        assert [l["class"] for l in lines] == [False] * 6 + [True, False]
        out = await press(r)
        assert out["status"] == "applied" and not out["can_undo"], out
        mine = STORE[f"userDone/{ME}"]
        assert mine["done"]["old"] == 5 and mine["done"]["hw"] > 1e12 and mine["difficulty"] == {"x": 9}
        assert mine["progress"]["art"] == {"mode": "steps", "value": 2, "total": 3, "names": ["a", "b", "c"]}
        todo = STORE[f"todo/{ME}"]["items"]
        assert [(i["ref"] or i["text"], i["order"], i["notes"]) for i in todo] == [("Buy glue", 0, ""), ("hw", 1, "page 4"), ("art", 2, "")]
        art = STORE[f"userTasks/{ME}/tasks/art"]
        assert (art["end"], art["difficulty"], art["pointsScale"]) == ("2027-01-01", 1000, 2) and "editedBy" not in art
        quiz = STORE["tasks/quiz"]
        assert quiz["date"] == quiz["start"] == quiz["end"] == "2027-01-06" and quiz["editedBy"] == m.BY
        assert [v["action"] for k, v in STORE.items() if k.startswith("taskHistory/")] == ["edited"]
        assert STORE[f"dayPlans/{ME}/ideas/inbox"]["ideas"][0]["text"] == "#art zine"
        # Double tap: nothing more happens
        before = copy.deepcopy(STORE)
        assert (await press(r))["status"] == "applied" and STORE == before
        assert (await press(r, approve=False))["status"] == "applied" and STORE == before

        # Untick, percent
        r = await ask({"op": "done", "task_id": "hw", "done": False}, {"op": "progress", "task_id": "hw", "value": 40, "percent": True})
        await press(r)
        assert "hw" not in STORE[f"userDone/{ME}"]["done"] and STORE[f"userDone/{ME}"]["progress"]["hw"]["value"] == 40

        # Reject, wrong key, another proposal's key
        reset(); r = await ask({"op": "done", "task_id": "hw"}); r2 = await ask({"op": "done", "task_id": "art"})
        before = copy.deepcopy(STORE); pid = r.structured_content["proposal_id"]
        for bad in ("", "x", r2.meta["tas33/key"]):
            assert "error" in (await call("resolve_proposal", proposal_id=pid, key=bad, approve=True)).structured_content
        assert STORE == before
        assert (await press(r, approve=False))["status"] == "rejected" and (await press(r))["status"] == "rejected"
        assert "hw" not in STORE[f"userDone/{ME}"]["done"]

        # Reject all: everything waiting, and nothing already answered
        reset(); done = await ask({"op": "done", "task_id": "art"}); await press(done)
        r = await ask({"op": "done", "task_id": "hw"}); assert (await press(r, "proposal_status"))["waiting"] == 1
        await call("add_block", day="2030-01-01", name="Read"); before = copy.deepcopy(rest())
        assert (await press(r, "proposal_status"))["waiting"] == 2
        assert "error" in (await call("reject_all_proposals", proposal_id=r.structured_content["proposal_id"], key="x")).structured_content
        assert (await press(r, "reject_all_proposals"))["rejected_all"] and rest() == before
        assert sorted(v["status"] for k, v in STORE.items() if "/proposals/" in k) == ["applied", "rejected", "rejected"]

        # Changed since: nothing at all is saved, not even the good half
        reset(); r = await ask({"op": "done", "task_id": "hw"}, {"op": "edit_task", "task_id": "art", "name": "New"})
        STORE[f"userTasks/{ME}/tasks/art"]["name"] = "Edited meanwhile"; before = copy.deepcopy(STORE)
        assert "Nothing was saved" in (await press(r))["error"] and STORE == before
        assert (await press(r, "proposal_status"))["status"] == "pending"

        # Delete and undo, own and class
        reset(); r = await ask({"op": "delete_task", "task_id": "hw"}, {"op": "delete_task", "task_id": "art"})
        assert all(l["danger"] for l in r.structured_content["lines"])
        was = copy.deepcopy({k: STORE[k] for k in ("tasks/hw", f"userTasks/{ME}/tasks/art")})
        assert (await press(r))["can_undo"] and not any(k in STORE for k in was)
        assert (await press(r, "undo_proposal"))["status"] == "undone" and all(STORE[k] == v for k, v in was.items())
        assert not (await press(r, "undo_proposal"))["can_undo"]
        assert sorted(v["action"] for k, v in STORE.items() if k.startswith("taskHistory/")) == ["deleted", "restored"]

        # Refused before any card exists
        reset(); before = copy.deepcopy(STORE)
        for bad in ({"op": "done", "task_id": "nope"}, {"op": "edit_task", "task_id": "art", "name": " "},
                    {"op": "edit_task", "task_id": "art", "start": "2027-02-01"}, {"op": "edit_task", "task_id": "art", "subject": "Magic"},
                    {"op": "edit_task", "task_id": "art", "end": "Friday"}, {"op": "edit_task", "task_id": "art", "name": "Art collab"},
                    {"op": "todo_add", "task_id": "hw"}, {"op": "todo_add", "task_id": "quiz"}, {"op": "todo_note", "todo_id": "zz", "text": "x"},
                    {"op": "progress", "task_id": "hw", "value": 1}, {"op": "add_idea", "text": " "}):
            assert "error" in (await call("propose_changes", changes=[bad])).structured_content, bad
        for two in ([{"op": "done", "task_id": "hw"}] * 2, [{"op": "delete_task", "task_id": "hw"}, {"op": "done", "task_id": "hw"}], []):
            assert "error" in (await call("propose_changes", changes=two)).structured_content
        assert STORE == before

        # Blocks
        r = await call("build_day", day="2030-01-01", start="10:00", blocks=[{"name": "Read", "steps": ["one"]}, {"task_id": "art"}])
        assert f"dayPlans/{ME}/days/2030-01-01" not in STORE and "10:00-10:30 Read" in r.structured_content["lines"][0]["detail"]
        assert (await press(r))["status"] == "applied"
        day = STORE[f"dayPlans/{ME}/days/2030-01-01"]
        assert day["v"] == 2 and day["start"] == "10:00" and [b["text"] for b in day["blocks"]] == ["Read", "Art collab"]
        r = await call("tick_block", day="2030-01-01", block_id=day["blocks"][0]["id"])
        await press(r)
        assert STORE[f"dayPlans/{ME}/days/2030-01-01"]["blocks"][0]["done"]
        r = await call("edit_block", day="2030-01-01", block_id=day["blocks"][0]["id"], remove=True)
        STORE[f"dayPlans/{ME}/days/2030-01-01"]["blocks"].pop(0)
        assert "Nothing was saved" in (await press(r))["error"]

        # The add-task form: signed, one save each
        form = dict(name="New", subject="ศิลปะ", kind="Send before (due by the date)", start="2026-12-28", end="2026-12-30", points="500 - Normal")
        key = m.issue_form_key()
        assert (await call("save_task_form", form_key=key, **form)).structured_content["saved"]
        assert "already saved" in (await call("save_task_form", form_key=key, **form)).structured_content["reason"]
        assert "expired" in (await call("save_task_form", form_key=key[:-1] + "x", **form)).structured_content["reason"]
        new = [v for k, v in STORE.items() if v.get("name") == "New"]
        assert len(new) == 1 and (new[0]["difficulty"], new[0]["pointsScale"]) == (500, 2)
        assert "approval-card" in m.CARD_URI and "Approve" in (await c.read_resource(m.CARD_URI)).contents[0].text


def parity():
    """apply_ops() against applyOps() on the same lists."""
    v = lambda i, mins=30, **k: {"id": i, "text": i, "mins": mins, "done": False, **k}
    day = {"start": "09:00", "blocks": [v("a"), v("b", 45, emoji="📚"), v("c", done=True, doneAt=7)]}
    cases = [
        [{"op": "add", "block": v("n", 47), "beforeId": "b"}, {"op": "add", "block": v("z"), "beforeId": "gone"}],
        [{"op": "update", "id": "a", "patch": {"mins": 60, "fixedAt": "10:00", "done": True}}, {"op": "update", "id": "b", "patch": {"emoji": None}}],
        [{"op": "tick", "id": "b", "done": True, "at": 5}, {"op": "tick", "id": "c", "done": False}],
        [{"op": "remove", "id": "gone"}, {"op": "remove", "id": "a"}, {"op": "nonsense"}, None],
        [{"op": "set_start", "start": "11:00"}, {"op": "set_start", "start": "25:00"}, {"op": "set_bedtime", "bedtime": "22:00"}],
        [{"op": "replace", "blocks": [v("x", 20, done=True), {"id": "y", "text": " "}]}],
    ]
    js = ("import {applyOps} from './tas-blocks-state.js';let s='';for await(const c of process.stdin)s+=c;"
          "const {day,cases}=JSON.parse(s);console.log(JSON.stringify(cases.map(o=>applyOps(day,o))))")
    out = subprocess.run(["node", "--input-type=module", "-e", js], input=json.dumps({"day": day, "cases": cases}),
                         capture_output=True, text=True, encoding="utf-8", check=True,
                         cwd=os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
    is_time = lambda s: isinstance(s, str) and bool(m.HHMM.match(s))
    for ops, want in zip(cases, json.loads(out.stdout)):
        d, skipped = lib.apply_ops(day, ops, m.clean_blocks, is_time)
        assert {"day": d, "skipped": skipped} == want, (ops, d, skipped, want)


if __name__ == "__main__":
    parity()
    asyncio.run(main())
    print("approval tests ok")
