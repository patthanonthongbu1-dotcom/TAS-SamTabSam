/* Checks the Class rules in firestore.rules against the Firestore emulator.
   Needs Java 25 and the emulator jar (Google's cloud-firestore-emulator):
     java -jar cloud-firestore-emulator.jar --port 8099
     node firestore-class.check.mjs
   It only ever talks to localhost. */
import fs from "node:fs"
const HOST = "http://localhost:" + (process.env.PORT || 8099), P = "demo-tas", DB = `projects/${P}/databases/(default)`
const b64 = o => Buffer.from(JSON.stringify(o)).toString("base64url")
const as = uid => uid === "owner" ? "owner" : uid && `${b64({ alg: "none", typ: "JWT" })}.${b64({ iss: "https://securetoken.google.com/" + P, aud: P, sub: uid, user_id: uid, iat: 1, exp: 9999999999, email: uid + "@x.co", email_verified: true, firebase: { sign_in_provider: "google.com" } })}.`
const NOW = Symbol("server time")
const enc = v => v === null ? { nullValue: null } : typeof v === "string" ? { stringValue: v } : typeof v === "boolean" ? { booleanValue: v } : v instanceof Date ? { timestampValue: v.toISOString() }
  : typeof v === "number" ? { integerValue: String(v) } : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } } : { mapValue: { fields: fields(v) } }
const fields = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== NOW).map(([k, v]) => [k, enc(v)]))
const req = (uid, path, init = {}) => fetch(`${HOST}/v1/${path}`, { ...init, headers: { "content-type": "application/json", ...(uid ? { authorization: "Bearer " + as(uid) } : {}) } })
const name = p => `${DB}/documents/${p}`
const set = (p, d, only) => ({ update: { name: name(p), fields: fields(d) }, ...(only ? { updateMask: { fieldPaths: Object.keys(d).filter(k => d[k] !== NOW) } } : {}), updateTransforms: Object.keys(d).filter(k => d[k] === NOW).map(k => ({ fieldPath: k, setToServerValue: "REQUEST_TIME" })) })
const del = p => ({ delete: name(p) })
const write = async (uid, ...writes) => { const r = await req(uid, `${DB}/documents:commit`, { method: "POST", body: JSON.stringify({ writes }) }); if (!r.ok && r.status !== 403) throw new Error(await r.text()); return r.ok }
const get = async (uid, p) => { const r = await req(uid, name(p)); return r.status === 404 ? "none" : r.ok }
const list = async (uid, col, field, value) => { const r = await req(uid, `${DB}/documents:runQuery`, { method: "POST", body: JSON.stringify({ structuredQuery: { from: [{ collectionId: col }], ...(field ? { where: { fieldFilter: { field: { fieldPath: field }, op: "EQUAL", value: enc(value) } } } : {}) } }) }); return r.ok }

let bad = 0
const yes = async (what, p) => { const r = await p; if (!r) bad++; console.log((r ? "ok   " : "FAIL ") + "can: " + what) }
const no = async (what, p) => { const r = await p; if (r) bad++; console.log((r ? "FAIL " : "ok   ") + "can't: " + what) }

const rules = await fetch(`${HOST}/emulator/v1/projects/${P}:securityRules`, { method: "PUT", body: JSON.stringify({ rules: { files: [{ name: "firestore.rules", content: fs.readFileSync(new URL("./firestore.rules", import.meta.url), "utf8") }] } }) })
if (!rules.ok) { console.log(await rules.text()); process.exit(1) }
const issues = (await rules.json()).issues
if (issues) console.log("rule warnings:", JSON.stringify(issues))
await fetch(`${HOST}/emulator/v1/${DB}/documents`, { method: "DELETE" })
await write("owner", set("config/modWhitelist", { emails: ["mod@x.co"] }), set("tasks/t1", { name: "ใบงาน 1", subject: "คณิต", end: "2026-12-30" }), set("tasks/t2", { name: "No subject", end: "2026-12-30" }))

const profile = (uid, nick, o = {}) => [set("classProfiles/" + uid, { name: nick, emoji: "🐰", color: "#FCE1EC", mod: false, ...o }), set("classNames/" + nick.toLowerCase(), { uid })]
const post = (id, uid, o = {}, who = uid) => { const { hid = false, ...rest } = o; return [set("classPosts/" + id, { kind: "q", text: "hi", hid, ...(hid ? {} : { uid }), at: NOW, n: 0, lastAt: NOW, photo: false, ...rest }), set("classAuthors/" + id, { uid: who, post: id })] }
const reply = (id, rid, uid, n, o = {}) => { const { hid = false, ...rest } = o; return [set(`classPosts/${id}/replies/${rid}`, { text: "yo", hid, ...(hid ? {} : { uid }), at: NOW, ...rest }), set(`classAuthors/${id}_${rid}`, { uid, post: id, reply: rid }), set("classPosts/" + id, { n, lastId: rid, lastAt: NOW }, true)] }
const later = m => new Date(Date.now() + m * 6e4)

// Getting in
await no("join before there is a code", write("ann", set("classJoin/ann", { code: "MANGO77X", at: NOW })))
await no("set the code as a student", write("ann", set("classSecret/code", { code: "MANGO77X" })))
await no("set a code that is too short", write("mod", set("classSecret/code", { code: "AB" })))
await yes("set the code as a moderator", write("mod", set("classSecret/code", { code: "MANGO77X" })))
await no("read the code as a student", get("ann", "classSecret/code"))
await no("join with a wrong code", write("ann", set("classJoin/ann", { code: "MANGO77Y", at: NOW })))
await no("join as someone else", write("ann", set("classJoin/bob", { code: "MANGO77X", at: NOW })))
await no("join signed out", write(null, set("classJoin/ann", { code: "MANGO77X", at: NOW })))
for (const u of ["ann", "bob"]) await yes("join with the code: " + u, write(u, set("classJoin/" + u, { code: "MANGO77X", at: NOW })))
await no("list who joined as a student", list("ann", "classJoin"))
await yes("list who joined as a moderator", list("mod", "classJoin"))

// Nicknames
await yes("pick a nickname", write("ann", ...profile("ann", "Ann แอน")))
await no("take a nickname someone has, in other letters", write("bob", ...profile("bob", "ANN แอน")))
await no("take it without claiming it", write("bob", profile("bob", "Ann แอน")[0]))
await no("wear the moderator label", write("bob", ...profile("bob", "Bob", { mod: true })))
for (const n of ["Moderator", " Bob", "Bob ", "B  b", "a/b", "<b>x", "x\u200bx", "aaaaaaaaaaaaaaaaaaaaa"]) await no("be called " + JSON.stringify(n), write("bob", set("classProfiles/bob", { name: n, emoji: "🐰", color: "#FCE1EC", mod: false }), ...(n.includes("/") ? [] : [set("classNames/" + n.toLowerCase(), { uid: "bob" })])).catch(() => false))
await yes("pick one as Bob", write("bob", ...profile("bob", "Bob")))
await yes("moderator wears the label, no code needed", write("mod", ...profile("mod", "Boss", { mod: true })))
await no("hoard a second nickname", write("bob", set("classNames/spare", { uid: "bob" })))
await yes("change it and let the old one go", write("bob", ...profile("bob", "Bobby"), del("classNames/bob")))
await no("free someone else's nickname", write("bob", del("classNames/ann แอน")))
await no("edit someone else's profile", write("bob", set("classProfiles/ann", { name: "Ann แอน", emoji: "x", color: "#FFFFFF", mod: false })))

// Strangers
await yes("write a question", write("ann", ...post("p1", "ann", { task: "t1", taskName: "ใบงาน 1", subject: "คณิต" })))
for (const [w, u] of [["a stranger", "eve"], ["signed out", null]]) {
  await no("read the feed as " + w, list(u, "classPosts")); await no("read a post as " + w, get(u, "classPosts/p1"))
  await no("read profiles as " + w, list(u, "classProfiles")); await no("see who's on it as " + w, list(u, "classNow"))
}
await no("post as a stranger", write("eve", ...post("p9", "eve")))
await yes("read the feed as a member", list("bob", "classPosts"))

// Posting
await no("post as someone else", write("bob", ...post("p2", "ann", {}, "bob")))
await no("say someone else wrote it", write("bob", ...post("p2", "bob", {}, "ann")))
await no("post without saying who wrote it", write("bob", post("p2", "bob")[0]))
await no("hide the name but keep the id in it", write("bob", ...post("p2", "bob", { hid: true, uid: "bob" })))
await no("post too much text", write("bob", ...post("p2", "bob", { text: "x".repeat(1001) })))
await no("post nothing", write("bob", ...post("p2", "bob", { text: "" })))
await no("post with a made-up time", write("bob", ...post("p2", "bob", { at: later(-60) })))
await no("post with a head start on replies", write("bob", ...post("p2", "bob", { n: 5 })))
await no("link a task that isn't the class's", write("bob", ...post("p2", "bob", { task: "mine", taskName: "secret", subject: "" })))
await no("link a class task under another name", write("bob", ...post("p2", "bob", { task: "t1", taskName: "rude", subject: "คณิต" })))
await yes("link a task that has no subject", write("bob", ...post("p3", "bob", { kind: "p", task: "t2", taskName: "No subject", subject: "" })))
await yes("post with the name hidden", write("bob", ...post("h1", "bob", { hid: true })))
await no("find out who wrote it", get("ann", "classAuthors/h1")); await no("list who wrote what", list("ann", "classAuthors"))
await no("look for a classmate's hidden posts", list("ann", "classAuthors", "uid", "bob"))
await yes("see which ones are yours", list("bob", "classAuthors", "uid", "bob"))
await yes("find out who wrote it as a moderator", get("mod", "classAuthors/h1"))
await no("change who wrote it", write("bob", set("classAuthors/h1", { uid: "ann", post: "h1" })))
await no("wipe who wrote it", write("bob", del("classAuthors/h1")))
await no("edit a post", write("ann", set("classPosts/p1", { text: "changed" }, true)))

// Replies
await yes("reply", write("bob", ...reply("p1", "r1", "bob", 1)))
await yes("reply with the name hidden", write("ann", ...reply("p1", "r2", "ann", 2, { hid: true })))
await no("find out who replied", get("bob", "classAuthors/p1_r2"))
await no("reply without counting it", write("bob", ...reply("p1", "r3", "bob", 3).slice(0, 2)))
await no("count a reply that isn't there", write("bob", set("classPosts/p1", { n: 3, lastId: "zz", lastAt: NOW }, true)))
await no("count one reply twice", write("bob", set("classPosts/p1", { n: 3, lastId: "r1", lastAt: NOW }, true)))
await no("jump the count", write("bob", ...reply("p1", "r3", "bob", 9)))
await no("reply as someone else", write("bob", ...reply("p1", "r3", "bob", 3, { uid: "ann" })))
await no("reply to a post that's gone", write("bob", ...reply("nope", "r3", "bob", 1)))
const unreply = (id, rid, n) => [del(`classPosts/${id}/replies/${rid}`), del(`classAuthors/${id}_${rid}`), set("classPosts/" + id, { n, goneId: rid }, true)]
await no("delete someone else's reply", write("ann", ...unreply("p1", "r1", 1)))
await no("delete a reply without counting it off", write("bob", ...unreply("p1", "r1", 1).slice(0, 2)))
await yes("delete your own reply", write("bob", ...unreply("p1", "r1", 1)))
await yes("delete any reply as a moderator", write("mod", ...unreply("p1", "r2", 0)))

// Photos
const pic = (id, src = "data:image/jpeg;base64,AAAA") => set("classPhotos/" + id, { src, w: 10, h: 10 })
await yes("post with a photo", write("ann", ...post("ph", "ann", { photo: true }), pic("ph")))
await no("say there's a photo when there isn't", write("ann", ...post("ph2", "ann", { photo: true })))
await no("send something that isn't a JPEG", write("ann", ...post("ph2", "ann", { photo: true }), pic("ph2", "data:text/html;base64,AAAA")))
await no("send a photo that's too big", write("ann", ...post("ph2", "ann", { photo: true }), pic("ph2", "data:image/jpeg;base64," + "A".repeat(400000))))
await no("add a photo to someone's post later", write("bob", pic("p1")))
await no("swap someone's photo", write("bob", pic("ph")))
await no("see a photo as a stranger", get("eve", "classPhotos/ph"))
await yes("see a photo as a member", get("bob", "classPhotos/ph"))

// Deleting a whole post, with more replies than the rules can look up one by one
for (let i = 1; i <= 25; i++) if (!await write(i % 2 ? "bob" : "mod", ...reply("ph", "x" + i, i % 2 ? "bob" : "mod", i))) { bad++; console.log("FAIL reply " + i) }
const whole = [del("classPosts/ph"), del("classAuthors/ph"), del("classPhotos/ph"), ...Array.from({ length: 25 }, (_, i) => [del("classPosts/ph/replies/x" + (i + 1)), del("classAuthors/ph_x" + (i + 1))]).flat()]
await no("delete someone else's post", write("bob", ...whole))
await yes("delete your own post with 25 replies", write("ann", ...whole))
await yes("delete any post as a moderator", write("mod", del("classPosts/h1"), del("classAuthors/h1")))

// I'm on this
const on = (o = {}) => ({ task: "t1", taskName: "ใบงาน 1", subject: "คณิต", until: later(60), ...o })
await yes("say you're on a task", write("ann", set("classNow/ann", on())))
await no("stay on it for two days", write("ann", set("classNow/ann", on({ until: later(2880) }))))
const note = (o = {}) => ({ note: "Sketching", state: "work", until: later(240), ...o })
await yes("share only a note", write("ann", set("classNow/ann", note())))
await yes("ask for help on a task", write("ann", set("classNow/ann", { ...on(), note: "ข้อ 7", state: "help", post: "p1" })))
await no("share nothing", write("ann", set("classNow/ann", { state: "work", until: later(60) }))); await no("share an empty note", write("ann", set("classNow/ann", note({ note: "" }))))
await no("write a very long note", write("ann", set("classNow/ann", note({ note: "a".repeat(61) })))); await no("make up a state", write("ann", set("classNow/ann", note({ state: "boss" }))))
await no("slip in a task's name without the task", write("ann", set("classNow/ann", note({ taskName: "secret" }))))
const face = "data:image/jpeg;base64,"
await yes("have a picture and no emoji", write("ann", set("classProfiles/ann", { name: "Ann แอน", color: "#FFFFFF", mod: false, pic: face + "AAAA" })))
await no("have a huge picture", write("ann", set("classProfiles/ann", { name: "Ann แอน", color: "#FFFFFF", mod: false, pic: face + "A".repeat(16000) })))
await no("have a picture from somewhere else", write("ann", set("classProfiles/ann", { name: "Ann แอน", color: "#FFFFFF", mod: false, pic: "https://x.co/a.jpg" })))
await no("share one of your own tasks", write("ann", set("classNow/ann", on({ task: "mine" }))))
await no("say someone else is on it", write("bob", set("classNow/ann", on())))
await yes("see who's on it", list("bob", "classNow"))

// The lounge
const cut = m => new Date(Date.now() - m * 6e4)
const room = (by, o = {}) => ({ name: "ติวเลข", subject: "คณิต", focus: 25, open: true, keep: false, guests: [], by, at: NOW, used: NOW, ...o }), inv = (r, to, by, byName, o = {}) => set(`classInvites/${r}_${to}`, { room: r, roomName: "ติวเลข", to, by, byName, at: NOW, ...o })
await yes("make a room", write("ann", set("classRooms/r1", room("ann", { task: "t1", taskName: "ใบงาน 1" }))))
await yes("make a locked room and invite in one go", write("ann", set("classRooms/lock", room("ann", { open: false })), inv("lock", "mod", "ann", "Ann แอน")))
await no("make a room as someone else", write("bob", set("classRooms/r2", room("ann")))); await no("make a room as a stranger", write("zed", set("classRooms/r2", room("zed"))))
for (const [w, o] of Object.entries({ "no name": { name: "" }, "a long name": { name: "a".repeat(31) }, "a made-up task": { task: "t1", taskName: "nope" }, "an odd timer": { focus: 5 }, "an extra field": { x: 1 }, "an old date": { used: cut(5) } })) await no("make a room with " + w, write("ann", set("classRooms/r2", room("ann", o))))
await yes("see the rooms", list("bob", "classRooms")); await no("see the rooms as a stranger", list("zed", "classRooms"))
await yes("keep a room fresh", write("bob", set("classRooms/r1", { used: NOW }, true))); await no("rename someone's room", write("bob", set("classRooms/r1", { name: "x" }, true)))
await yes("rename your own", write("ann", set("classRooms/r1", { name: "ติวเลข", keep: true }, true))); await no("give your room away", write("ann", set("classRooms/r1", { by: "bob" }, true)))
await no("close someone's room", write("bob", del("classRooms/r1")))
await yes("talk in a room", write("bob", set("classRooms/r1/talk/l1", { text: "hi", uid: "bob", at: NOW }))); await no("talk as someone else", write("bob", set("classRooms/r1/talk/l2", { text: "hi", uid: "ann", at: NOW }))); await no("say too much", write("bob", set("classRooms/r1/talk/l2", { text: "a".repeat(201), uid: "bob", at: NOW })))
await no("change what you said", write("bob", set("classRooms/r1/talk/l1", { text: "yo", uid: "bob", at: NOW })))
await no("read a locked room's chat", get("bob", "classRooms/lock/talk/x")); await no("talk in a locked room", write("bob", set("classRooms/lock/talk/l1", { text: "hi", uid: "bob", at: NOW }))); await yes("read it as a moderator", get("mod", "classRooms/lock/talk/x"))
await no("invite people to someone's locked room", write("bob", inv("lock", "ann", "bob", "Bobby"))); await yes("invite someone to an open room", write("ann", inv("r1", "bob", "ann", "Ann แอน")))
await no("invite as someone else", write("bob", inv("r1", "ann", "bob", "Boss"))); await no("invite twice in a row", write("ann", inv("r1", "bob", "ann", "Ann แอน"))); await no("invite with your own words", write("bob", inv("r1", "ann", "bob", "Bobby", { roomName: "free money" })))
await no("read someone else's invite", get("mod", "classInvites/r1_bob")); await yes("say no", write("bob", set("classInvites/r1_bob", { no: true }, true))); await no("say no for someone", write("bob", set("classInvites/lock_mod", { no: true }, true)))
await yes("report a line", write("ann", set("classReports/r1_l1_ann", { room: "r1", line: "l1", by: "ann", at: NOW }))); await no("report a line that isn't there", write("ann", set("classReports/r1_zz_ann", { room: "r1", line: "zz", by: "ann", at: NOW })))
await no("delete someone's line", write("mod2", del("classRooms/r1/talk/l1"))); await yes("delete a line in your room", write("ann", del("classRooms/r1/talk/l1")))
await write("owner", set("classRooms/old", room("ann", { at: cut(200), used: cut(70) })), set("classRooms/kept", room("ann", { at: cut(200), used: cut(70), keep: true })))
await yes("clear away an old empty room", write("bob", del("classRooms/old"))); await no("clear away one that's kept", write("bob", del("classRooms/kept")))
await yes("be online", write("ann", set("classOnline/ann", { until: later(7) }))); await no("be online all day", write("ann", set("classOnline/ann", { until: later(600) }))); await no("say where you are", write("ann", set("classOnline/ann", { until: later(7), page: "home" }))); await no("put someone online", write("bob", set("classOnline/ann", { until: later(7) }))); await yes("go offline", write("ann", del("classOnline/ann")))
await yes("see who's online", list("bob", "classOnline")); await no("see who's online as a stranger", list("zed", "classOnline"))
await no("sit in a locked room", write("bob", set("classNow/bob", { state: "work", until: later(30.1), seat: { room: "lock", start: later(-1), focus: 25, sat: later(0), until: later(30) } })))
await yes("let them in", write("ann", set("classRooms/lock", { guests: ["bob"] }, true))); await yes("then sit", write("bob", set("classNow/bob", { state: "work", until: later(30.1), seat: { room: "lock", start: later(-1), focus: 25, sat: later(0), until: later(30) } })))
const seat = (o = {}) => ({ room: "r1", start: later(-10), focus: 25, sat: later(-3), until: later(30), ...o }), sit = (o, more = {}) => write("ann", set("classNow/ann", { state: "work", until: later(30.1), seat: seat(o), ...more }))
await yes("sit down with a homework", sit({}, on({ until: later(30.1) }))); await yes("sit with no note", sit()); await yes("sit with a note that lasts longer", sit({}, note()))
await no("sit in a room that isn't there", sit({ room: "zz" })); await no("sit for a made-up time", sit({ focus: 1 })); await no("keep a seat for hours", sit({ until: later(200) }, { until: later(200) }))
await no("start a room in the future", sit({ start: later(20) })); await no("sit without a start", write("ann", set("classNow/ann", { until: later(30), seat: { room: "t1", focus: 25, sat: later(0), until: later(20) } })))
await no("have a seat outlive its row", sit({}, { until: later(5) })); await no("put more in a seat", sit({ extra: "x" }))
await no("take a seat for someone else", write("bob", set("classNow/ann", { state: "work", until: later(30.1), seat: seat() }))); await no("sit down as a stranger", write("zed", set("classNow/zed", { state: "work", until: later(30.1), seat: seat() })))
await yes("pick a look", write("ann", set("classProfiles/ann", { name: "Ann แอน", color: "#FFFFFF", mod: false, look: "214" }))); await no("have a strange look", write("ann", set("classProfiles/ann", { name: "Ann แอน", color: "#FFFFFF", mod: false, look: "<b>" })))
await yes("stop", write("ann", del("classNow/ann")))

// Drawn avatars
const PNG = "data:image/png;base64,AAAA", skin = (who, d) => write(who, set("classSkins/ann", d))
await yes("save a drawn avatar", skin("ann", { head: PNG, talk: PNG })); await yes("see someone's avatar", get("bob", "classSkins/ann")); await no("see it as a stranger", get("zed", "classSkins/ann"))
await no("draw someone else's avatar", skin("bob", { head: PNG })); await no("save an avatar as a stranger", write("zed", set("classSkins/zed", { head: PNG })))
await no("use a link as a part", skin("ann", { head: "https://example.com/a.png" })); await no("save a huge part", skin("ann", { head: PNG + "A".repeat(60000) })); await no("add another part", skin("ann", { tail: PNG }))
await no("load everyone's avatars at once", list("bob", "classSkins")); await no("remove someone else's avatar", write("bob", del("classSkins/ann")))
await yes("report an avatar", write("bob", set("classReports/skin_ann_bob", { skin: "ann", by: "bob", at: NOW }))); await no("report an avatar that isn't there", write("bob", set("classReports/skin_zed_bob", { skin: "zed", by: "bob", at: NOW }))); await no("report an avatar as someone else", write("bob", set("classReports/skin_ann_ann", { skin: "ann", by: "ann", at: NOW })))
await yes("remove an avatar as a moderator", write("mod", del("classSkins/ann"))); await yes("save it again", skin("ann", { body: PNG })); await yes("remove your own avatar", write("ann", del("classSkins/ann")))

// Reports, and removing someone
await yes("report a post", write("bob", set("classReports/p1__bob", { post: "p1", by: "bob", at: NOW })))
await no("report as someone else", write("bob", set("classReports/p1__ann", { post: "p1", by: "ann", at: NOW })))
await no("read reports as a student", list("bob", "classReports")); await yes("read reports as a moderator", list("mod", "classReports"))
await no("remove someone as a student", write("ann", del("classJoin/bob"))); await no("delete a profile as a student", write("ann", del("classProfiles/bob")))
await yes("remove someone as a moderator", write("mod", del("classJoin/bob"), set("classBlocked/bob", { at: NOW }), del("classNow/bob"), del("classProfiles/bob"), del("classNames/bobby")))
await no("read after being removed", list("bob", "classPosts")); await no("post after being removed", write("bob", ...post("p5", "bob")))
await no("come back with the code", write("bob", set("classJoin/bob", { code: "MANGO77X", at: NOW })))
await no("unblock yourself", write("bob", del("classBlocked/bob")))
await yes("change the code as a moderator", write("mod", set("classSecret/code", { code: "PAPAYA88" })))
await yes("stay in after the code changes", list("ann", "classPosts"))

// What was there before still works the same
await yes("read class tasks signed out", get(null, "tasks/t1")); await no("edit a class task as a student", write("ann", set("tasks/t1", { name: "x" }, true)))
await no("read someone's own tasks", get("bob", "userTasks/ann/tasks/x"))
console.log(bad + " failures"); process.exitCode = bad ? 1 : 0
