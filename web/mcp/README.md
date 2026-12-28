# TAS-33 MCP Server

Lets Claude read TAS and ask to change it. Nothing Claude asks for is
saved until you approve it. Works against the `tas-samtabsam` Firebase project:

| tool | reads | answers |
|---|---|---|
| `list_tasks` | `tasks` | what the class has been set, and what you've ticked |
| `get_task` | `tasks` | one shared task by id |
| `list_todo` | `todo/{uid}` | what's on *your* To Do list, in your order |
| `list_personal_tasks` | `userTasks/{uid}/tasks` | your own private tasks |
| `add_task` | writes `userTasks/{uid}/tasks` or `tasks` | adds a task — **only after you confirm a form** |
| `save_task_form` | same | app-only: the Desktop form page calls it, Claude can't |
| `plannable_tasks` | `tasks`, `userTasks`, `userDone`, the day | what can go into a day: undone homework due soon plus quizzes/exams to revise for, each with a suggested block (a quiz → "Revise: …", 45 min) |
| `get_day_plan` | `dayPlans/{uid}/days/{day}` | a Blocks day: times, caution level, points, pending proposals |
| `add_block` · `edit_block` · `build_day` · `tick_block` | writes `dayPlans/{uid}/proposals` | suggest changes to a day — **applied only when you approve them** |
| `propose_changes` | same | tick, progress, edit or delete tasks, To Do, Ideas — **applied only when you approve them** |
| `resolve_proposal` · `reject_all_proposals` · `undo_proposal` · `proposal_status` | applies a proposal | app-only: the approval card calls them, Claude can't |

`list_todo` and `list_personal_tasks` are per-person, and `list_tasks`
becomes per-person once it knows who you are — see **Whose data** below.

## The schema, and why `status` is gone

The original `list_tasks(status=...)` didn't match the database. There
is **no `status` field on a task**, and no `todo` / `in_progress` /
`done` values anywhere. Two things replace it:

**1. `type` — what kind of task it is.** Written by `calendar.html`
(the task modal) and `announce.html` (Sync to calendar):

| canonical    | legacy name in live data | shown in the app as |
|--------------|--------------------------|---------------------|
| `normal`     | `send_on`                | Send On             |
| `deadline`   | `send_before`            | Send Before         |
| `prediction` | `estimated`              | Estimated           |
| `marker`     | —                        | Marker              |

`announce.html` still writes the legacy names (`send_on` etc.) and
`calendar.html` maps them on read via `TYPE_ALIASES`, so documents
under both spellings are live in the collection right now. The server
normalises them the same way — this is why it filters in Python
instead of with a Firestore `where()`, which would silently miss every
legacy-named document.

A full task document:

    name       str   required by firestore.rules
    subject    str
    type       str   see table above
    start      str   "YYYY-MM-DD"
    end        str   "YYYY-MM-DD", required by firestore.rules
    note       str
    markerType str   markers only, e.g. "quiz"
    date       str   markers only, mirrors start/end
    difficulty int   optional, 1-999 points (see point 3)
    createdAt  int   epoch ms
    updatedAt  int   epoch ms, edits only

**2. Done is per-user, not a property of the task.** Shared tasks
belong to the whole class, so "done" lives in `userDone/{uid}`:

    { done:         { taskId: true },
      archiveHidden: { taskId: true },
      progress:     { taskId: { mode: "steps"|"percent", value, total } },
      difficulty:   { taskId: points } }

Pass `uid=` to `list_tasks` / `get_task` to fold that person's `done`
and `progress` into each task. Without a uid there is no meaningful
answer to "is this done?", so the field is simply absent.

Personal tasks in `userTasks/{uid}/tasks` are a separate collection,
covered by `list_personal_tasks`.

**3. Every task has a weight, and it may be a guess.** More points
means harder. All four tools return two fields for it:

    points           int   1-7500, or 0 for a marker
    points_estimated bool  true when nobody set it and this is a guess

Three layers, first one that exists wins: the reader's own weight in
`userDone/{uid}.difficulty`, then the author's `difficulty` on the task
itself, then an estimate from the task's type and how many days it runs.
Only that last case sets `points_estimated`. Treat an estimated weight
as rough -- it is the app's arithmetic, not a judgement anyone made.

The ladder the app offers is 100 (Trivial), 250 (Easy), 500 (Normal),
1000 (Hard), 2000 (Brutal), and a student sets a personal point target
in `settings/{uid}.pointTarget` that their To Do list measures against.
The arithmetic is mirrored from `web/tas-points.js`, which is the
version of record.

## Whose data

Set `TAS33_UID` in the MCP config (see below) and every tool defaults
to that person — no uid needs passing. Without it, `list_tasks` still
works but can't say what's done, and the two personal tools return an
error asking for a uid.

To find a uid: it's the Firebase auth uid, and it's the document id
under `userDone/` and `todo/` for that person.

### The To Do list is not "tasks due today"

`todo/{uid}` is a hand-ordered shortlist the user built by picking
tasks out of the calendar — membership is a deliberate choice, not a
date filter. So "what's on my list" is `list_todo`, while "what's due
this week" is `list_tasks`. They overlap only by coincidence.

An item is a **view** over a task, never a copy: it stores a `ref` and
nothing else, and the name, subject and due date are resolved fresh
against the live task every time. That's why `list_todo` reads both
task collections to build an index. Items are one of three sources:

    shared     ref -> a doc in `tasks`
    personal   ref -> a doc in `userTasks/{uid}/tasks`
    note       free-typed text, no task behind it, never "done"

An item whose task was since deleted comes back as `orphan: true`
rather than vanishing, matching how the app draws a "Task removed" row.
The retired Focus Deck is handled too: a stored doc that still carries
the old `deck` flag has those items lifted to the top, which is what
the app shows until the list is next saved.

## Adding tasks: `add_task` always asks you first

`add_task` never writes on Claude's say-so. Every call shows you a form
(MCP *elicitation*) pre-filled with whatever Claude already knew; you
fill in what's missing, change anything, and accept — or decline, and
nothing is saved. Claude is told not to invent values, so a field it
wasn't given arrives empty for you to fill.

The form asks for:

| field | notes |
|---|---|
| Task name | required |
| Subject | a dropdown of `subjects/list`, so it can't invent one. Claude's guess is pre-selected only when it exactly matches a subject's name, short name or alias |
| Kind of task | Send on / Send before / Estimated / Marker |
| Start date | required unless it's a marker |
| Due date | required; for a marker, the day it happens |
| Marker kind | quiz / exam / event / date — markers only |
| How much work | 100–2000 points, or let the app estimate |
| Note | optional |
| Add it to | **My tasks (only me)** — the default — or **Class list (everyone sees it)** |

The saved document has the same shape `calendar.html` writes
(`saveTask()` / `savePtTask()`). A class-list task also gets
`by: "Claude (TAS-33 MCP)"` and a `taskHistory` entry, so moderators see
where it came from. Note the service-account key bypasses
`firestore.rules`, so the moderator check the app enforces for the class
list doesn't apply here — the form is the gate.

If the form comes back invalid (start after due date, say), nothing is
saved; the result says why and echoes what you entered, so Claude can
call again with it corrected.

**Which form you get depends on the client:**

| client | form | how it saves |
|---|---|---|
| Claude Code | a pop-up form (MCP *elicitation*) | `add_task` writes when you accept |
| Claude Desktop chat | a form drawn inside the chat (an MCP App, `add_task_form.html`) | the page calls `save_task_form` when you press **Save task** |
| neither | none | MCP error `-32021`, nothing written |

Desktop doesn't offer elicitation to servers from its config file, but it
does render MCP Apps, so `add_task` opens the in-chat page there instead.
`save_task_form` is the only way that page writes, and it's locked two
ways: its `_meta.ui.visibility` is `["app"]`, so Desktop keeps it out of
Claude's tool list; it needs a signed key that `add_task` hands the
page in the result's `_meta`, which Claude doesn't see; and the key holds
the new task's id, so one form can only ever save one task. A key expires
after 24 hours and survives a restart of the hosted server.

The SDK's `Resolve`/`Elicit` API carries the pop-up form over both
protocol generations — a mid-call request on 2025-11-25 clients, an
`InputRequiredResult` round trip on 2026-07-28+. (Plain `ctx.elicit()`
fails on the newer one with `NoBackChannelError`.)

## Approving changes: the card in the chat

`propose_changes(changes=[…])` takes up to 20 changes and saves nothing. It
stores a request in `dayPlans/{uid}/proposals/{id}` (`kind: "changes"`) and
opens a card (`approval_card.html`, an MCP App) listing each change with the
names and values TAS holds, and **Approve** / **Reject**. The Blocks tools
open the same card.

| `op` | needs | changes |
|---|---|---|
| `done` | `task_id`, `done` | your tick |
| `progress` | `task_id`, `value`, `total` or `percent` | your progress |
| `todo_add` · `todo_remove` · `todo_move` · `todo_note` | a `task_id`, `text` or `todo_id` | your To Do list |
| `edit_task` · `delete_task` | `task_id` | your own task, or the class's for everyone |
| `add_idea` | `text` | your Ideas |

- **Only the card can approve.** It needs a key signed by the server, sent in
  the result's `_meta`, which the page gets and Claude doesn't.
- **All or nothing.** Approving is one Firestore transaction. If a task was
  edited since Claude looked, nothing is saved.
- **Class changes** say so in red and are logged in `taskHistory`. Like
  `add_task`, they skip `firestore.rules`: the card is the gate.
- **Reject all** shows up, here and in TAS, when more than one request waits.
- **Undo** puts deleted tasks back for 24 hours. A deleted class task's photos
  are left in `taskPhotos` for that.
- **No card in this app?** The request waits in TAS: the calendar shows
  "Claude wants to make…" with the same Approve and Reject.
- The writing tools act on `TAS33_UID` only.

The hosted address (`/mcp/<secret>`) is a password to all of this. Don't
share it.

`python test_tas33.py` runs the whole flow against a pretend Firestore, and
compares the Python Blocks code with the app's (needs node).

## Planning days: the Blocks tools never change a day themselves

`get_day_plan(day)` reads one day of Calendar → Blocks (`"today"`,
`"tomorrow"` or `YYYY-MM-DD`). Times are computed the way the app does it:
fixed blocks stay at their time, the rest flow around them in order, and
on today a missed block moves to start now. The result also has the
caution level (green; yellow when under 30 min spare; red when past
bedtime) and the total points of linked tasks.

The four write tools leave a **proposal** in
`dayPlans/{uid}/proposals/{id}` and return `{proposal_id, status:
"pending", summary}`:

- `add_block(day, name?, mins?, emoji?, subject?, fixed_at?, notes?, steps?, task_id?, before_block_id?)`
- `edit_block(day, block_id, …fields, remove=False)`. Only the fields you
  pass change; `"none"` clears `fixed_at`, `subject` or `task_id`.
- `build_day(day, blocks=[…], start?, replace=True)`. Pick blocks from
  `list_todo` or `list_tasks`; a `task_id` fills in the name, the subject and
  a length (500 pts ≈ 45 min).
- `tick_block(day, block_id, done=True)`

Approve it on the card in the chat, or in TAS, which shows a **Claude suggests** bar on the month and on that day. **Review**
draws the day as it would be, with new and changed blocks marked and
removed ones struck out. **Approve** applies the change list to the day as it
is *then*, so edits made in the meantime survive. A change whose block has
gone since is skipped and counted. **Reject** discards it. Bedtime is a hard
wall: a write that would push the day further past bedtime is refused
before any proposal is made, with the blocks that run over.

The page may only set a proposal's `status` (`applied`/`rejected`). That
needs the `dayPlans/{uid}/proposals` rule in `firestore.rules` to be
published. `python tas33_mcp_server.py --selftest` checks the
Python copy of the scheduler against the app's test cases.

## Setup

### 1. Install dependencies

Already done, into `.venv/` next to this file:

    python -m venv .venv
    .venv\Scripts\python.exe -m pip install -r requirements.txt

A venv rather than a global install, because Claude Desktop needs one
fixed interpreter path that won't change under it.

### 2. Get a Firebase service account key

1. Open <https://console.firebase.google.com/project/tas-samtabsam/settings/serviceaccounts/adminsdk>
   (signed in as the account that owns the project).
2. Confirm the project name reads **tas-samtabsam** at the top.
3. Click **Generate new private key**, then **Generate key** in the
   dialog. A `.json` file downloads.
4. Move it to this folder and rename it exactly `serviceAccountKey.json`:

       move "%USERPROFILE%\Downloads\tas-samtabsam-firebase-adminsdk-*.json" ^
            "d:\tas-samtabsam\web\mcp\serviceAccountKey.json"

Take the *Service accounts* tab specifically — a key from *General* is
a Web app config (apiKey/authDomain) and won't work.

**This key is a full admin credential.** It bypasses
`firestore.rules` entirely and can read and write every collection in
the project, including `userDone`, `todo` and `links`. So:

- It is gitignored here (`serviceAccountKey.json`, `*serviceAccount*.json`,
  `*-firebase-adminsdk-*.json`). Don't move it somewhere that isn't.
- Don't paste it into a chat, an issue, or a deployed site.
- If it leaks, revoke it: same console page → **Manage service account
  permissions** → Keys → delete the key, then generate a new one.

To keep the key outside the repo entirely, put it anywhere you like
and point `TAS33_SERVICE_ACCOUNT` at it instead (see the config below).

### 3. Verify it works

    .venv\Scripts\python.exe verify_setup.py

Checks the key is a real service account key for the right project,
connects, and reports how many tasks it read and which fields they
carry. Prints no task text, so the output is safe to share.

### 4. Wire it into Claude Desktop

Claude Desktop has two builds, and they read **different files**:

| build | config path |
|---|---|
| Microsoft Store (MSIX) — *this machine* | `%LOCALAPPDATA%\Packages\Claude_pzs8sxrjxfjjc\LocalCache\Roaming\Claude\claude_desktop_config.json` |
| standalone .exe installer | `%APPDATA%\Claude\claude_desktop_config.json` |

The Store build is packaged, so its writes to `%APPDATA%` are redirected
into that container. Putting the config in `%APPDATA%\Claude\` there
does nothing at all — the app never reads it. To check which you have:

    powershell -c "Get-Process claude | Select-Object -Expand Path -Unique"

A path under `Program Files\WindowsApps\` means the Store build.

Merge this into that file — it already holds your Desktop preferences,
so add the `mcpServers` key rather than replacing the whole file:

```json
{
  "mcpServers": {
    "tas-33": {
      "command": "d:\\tas-samtabsam\\web\\mcp\\.venv\\Scripts\\python.exe",
      "args": ["d:\\tas-samtabsam\\web\\mcp\\tas33_mcp_server.py"],
      "env": {
        "TAS33_SERVICE_ACCOUNT": "d:\\tas-samtabsam\\web\\mcp\\serviceAccountKey.json",
        "TAS33_UID": "<your firebase uid>"
      }
    }
  }
}
```

Backslashes must be doubled — it's JSON. If you already have an
`mcpServers` block, add `"tas-33"` inside it rather than adding a
second block. Restart Claude Desktop fully (quit from the tray, not
just close the window); `tas-33` then appears under the tools icon.

Edit it while Desktop is **closed**. It rewrites this file to persist
preferences, so an edit made while it is running can be overwritten on
exit.

The `env` line is optional while the key sits next to the script, but
it is what lets you move the key out of the repo — point it anywhere.

### Claude Code instead

    claude mcp add tas-33 --scope local -e TAS33_SERVICE_ACCOUNT=d:\tas-samtabsam\web\mcp\serviceAccountKey.json -- d:\tas-samtabsam\web\mcp\.venv\Scripts\python.exe d:\tas-samtabsam\web\mcp\tas33_mcp_server.py

Then `/mcp` to check it connected.

## Troubleshooting

The tools return their real error as a normal result, so ask Claude
what it got back rather than digging through logs.

| message | meaning |
|---|---|
| `FileNotFoundError: No Firebase service account key at ...` | step 2 not done, or the file is named wrong |
| `DefaultCredentialsError` / `invalid_grant` | key was revoked or is malformed — generate a new one |
| `PermissionDenied` | key is for the wrong project; check `verify_setup.py` output |
| server won't start in Claude Desktop | bad path, single backslashes in the JSON, or the config edited in the wrong one of the two paths above |

Logs: `%LOCALAPPDATA%\Packages\Claude_pzs8sxrjxfjjc\LocalCache\Roaming\Claude\logs\mcp-server-tas-33.log`
on the Store build, or `%APPDATA%\Claude\logs\...` on the standalone one.
