/* ─────────────────────────────────────────────────────────────
   Class: the parts that are only thinking. No Firebase, no DOM, so node
   can test them (tas-class-state.test.mjs).
   ───────────────────────────────────────────────────────────── */
export const MAX_TEXT = 1000
export const COLORS = ["#FFE4DC", "#FCE1EC", "#E1E8FB", "#DDF3E4", "#FFF1CC", "#ECE3FA"]

/** A Firestore time, a number or nothing yet → milliseconds */
export const ms = t => t?.toMillis?.() ?? (typeof t === "number" ? t : 0)

export const cleanCode = s => String(s ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "")
const LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"   // no I, L, O, 0 or 1: people read this off a chat
export function newCode(random = n => crypto.getRandomValues(new Uint8Array(n))) {
  let out = ""
  while (out.length < 8) for (const b of random(16)) if (b < 248 && out.length < 8) out += LETTERS[b % 31]
  return out
}

/** The nickname as it is saved, and what's wrong with it ("" when nothing is). Same limits as firestore.rules. */
export const cleanName = s => String(s ?? "").normalize("NFC").trim().replace(/\s+/g, " ")
export function nameProblem(name) {
  if (!name) return "Type a nickname."
  if ([...name].length > 20) return "Keep it to 20 letters."
  if (["someone", "moderator", "mod", "admin"].includes(name.toLowerCase())) return "That one is taken. Try another."
  if (!/^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._-]*$/u.test(name)) return "Use letters and numbers only."
  return ""
}

export function ago(at, now = Date.now()) {
  const min = Math.floor((now - at) / 6e4)
  if (min < 1) return "Now"
  if (min < 60) return min + " min"
  if (min < 1440) return Math.floor(min / 60) + " hr"
  const day = t => { const d = new Date(t); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5 }
  const days = day(now) - day(at)
  if (days <= 1) return "Yesterday"
  if (days < 7) return days + " days"
  const d = new Date(at)
  return d.getDate() + " " + d.toLocaleDateString("en-GB", { month: "short" }) + (d.getFullYear() === new Date(now).getFullYear() ? "" : " " + d.getFullYear())
}

/** "2 answers", or what the button says before there are any */
export const repliesWord = (kind, n) => {
  const w = kind === "q" ? ["Answer", "answer"] : ["Reply", "reply"]
  return n < 1 ? w[0] : n + " " + (n === 1 ? w[1] : kind === "q" ? "answers" : "replies")
}

/* What this device has seen: everything up to `at`, plus single posts opened since */
export const isNew = (p, seen) => ms(p.lastAt) > Math.max(seen.at || 0, seen.posts?.[p.id] || 0)
export function sawPost(seen, id, at) {
  const posts = Object.fromEntries(Object.entries(seen.posts || {}).filter(([, t]) => t > (seen.at || 0)))
  return { at: seen.at || 0, posts: { ...posts, [id]: Math.max(at, posts[id] || 0) } }
}

/* What someone is up to */
export const MAX_NOTE = 60
export const STATES = { help: ["Need help", "Needs help"], work: ["Working", "Working"], rest: ["On a break", "Taking a break"] }
export const stateOf = x => STATES[x?.state] ? x.state : "work"
/** What the bubble says: their words, else the homework they are on. */
export const noteOf = x => x?.note || (x && inLounge(x) ? "In the lounge" : x?.taskName) || ""
export const inLounge = (x, now = Date.now()) => ms(x?.seat?.until) > now
/** When a note clears. "day" is the end of today. */
export function untilWhen(choice, now = Date.now()) {
  if (choice !== "day") return now + Number(choice) * 36e5
  const d = new Date(now); d.setHours(24, 0, 0, 0)
  return Math.max(+d, now + 6e4)
}
/** One or two letters for someone with no picture. A Thai vowel written in front isn't the first letter. */
export function initials(name) {
  const w = String(name || "").split(/[\s._-]+/).map(x => [...x.replace(/^[เแโใไ]+/, "")][0]).filter(Boolean)
  return w.slice(0, 2).join("").toUpperCase() || "?"
}
/** Everyone, in groups: the lounge, who needs help, working, on a break, then who else is online. online: a Set of ids. */
export function peopleGroups(people, now, online) {
  const on = new Map(now.map(x => [x.id, x])), all = [...people].sort((a, b) => a.name.localeCompare(b.name, "th"))
  const lounge = p => inLounge(on.get(p.id)), rest = all.filter(p => !on.has(p.id)), here = online ? rest.filter(p => online.has(p.id)) : []
  return [{ title: "In the lounge", list: all.filter(lounge) }, ...Object.entries(STATES).map(([k, [, title]]) => ({ title, list: all.filter(p => on.has(p.id) && !lounge(p) && stateOf(on.get(p.id)) === k) })),
    { title: "Online", list: here }, { title: here.length ? "Offline" : on.size ? "Everyone else" : "Everyone", list: rest.filter(p => !here.includes(p)) }].filter(g => g.list.length)
}

/** Who is on something right now: one row each, whoever has longest left first. */
export const onNow = (list, now = Date.now()) => list.filter(x => ms(x.until) > now).sort((a, b) => ms(b.until) - ms(a.until))
/** The same people by homework, for Today: task id → rows. You first, then whoever needs help.
    people: who is still in Class, so someone who left doesn't show as a blank face. */
export function onByTask(list, people, me, now = Date.now()) {
  const by = new Map(), rank = x => x.id === me ? 0 : stateOf(x) === "help" ? 1 : 2
  for (const x of onNow(list, now)) if (x.task && (x.id === me || people.has(x.id))) by.set(x.task, [...(by.get(x.task) || []), x])
  for (const l of by.values()) l.sort((a, b) => rank(a) - rank(b))
  return by
}
/** "You, Mint and 2 others" */
export function namesOf(rows, people, me, max = 3) {
  const all = rows.map(x => x.id === me ? "You" : people.get(x.id).name)
  const show = all.length > max ? all.slice(0, max - 1) : all, left = all.length - show.length
  const words = left ? [...show, left + " others"] : show
  return words.length < 2 ? words.join("") : words.slice(0, -1).join(", ") + " and " + words.at(-1)
}
/** Which classmates on it need help: "Mint needs help", "2 need help", or "" */
export function helpOf(rows, people, me) {
  const l = rows.filter(x => x.id !== me && stateOf(x) === "help")
  return !l.length ? "" : l.length === 1 ? people.get(l[0].id).name + " needs help" : l.length + " need help"
}

/** Newest first; oldest first for replies. */
export const newest = list => [...list].sort((a, b) => ms(b.at) - ms(a.at))
export const oldest = list => [...list].sort((a, b) => ms(a.at) - ms(b.at))

/** Reports, one row per thing reported, most reported first */
export function groupReports(list) {
  const by = new Map()
  for (const r of list) {
    const key = r.skin ? "skin_" + r.skin : r.room ? r.room + "_" + r.line : r.post + "_" + (r.reply || "")
    const g = by.get(key) || (r.skin ? { skin: r.skin, ids: [] } : r.room ? { room: r.room, line: r.line, ids: [] } : { post: r.post, reply: r.reply || "", ids: [] })
    g.ids.push(r.id); by.set(key, g)
  }
  return [...by.values()].sort((a, b) => b.ids.length - a.ids.length)
}
