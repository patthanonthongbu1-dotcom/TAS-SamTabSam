/* ─────────────────────────────────────────────────────────────
   Tools: the parts that are only thinking. No Firebase, no DOM, so node
   can test them (tools-state.test.mjs).
   ───────────────────────────────────────────────────────────── */

/* ── Short links ── */
const CODE_RE = /^[a-z0-9-]{3,24}$/
// Codes that would collide with a real page or the redirect route itself
const RESERVED = new Set(["r","index","tools","calendar","announce","admin","api","new","login","static"])

/** What's wrong with a code someone typed ("" when nothing is) */
export function codeProblem(code){
  if(!CODE_RE.test(code)) return "Custom codes use 3–24 letters, numbers or dashes."
  if(RESERVED.has(code)) return `"${code}" is reserved — pick another code.`
  return ""
}

/* Accept what a student will realistically paste: bare domains get https://,
   anything that isn't http(s) is rejected so we never store a javascript: URL. */
export function normalizeUrl(raw){
  let v = raw.trim()
  if(!v) return { error:"Paste a link first." }
  if(!/^[a-z][a-z0-9+.-]*:\/\//i.test(v)) v = "https://" + v
  let u
  try{ u = new URL(v) }catch(e){ return { error:"That doesn't look like a valid link." } }
  if(u.protocol !== "http:" && u.protocol !== "https:") return { error:"Only http:// and https:// links can be shortened." }
  if(!u.hostname.includes(".")) return { error:"That doesn't look like a valid link." }
  if(v.length > 2000) return { error:"That link is too long to store (2000 characters max)." }
  return { url: u.href }
}

/** Is this a web link worth shortening? Plain words, and links that are already ours, aren't.
    base: where our short links live, like "https://tas-33.netlify.app/r/" */
export function canShorten(text, base){
  const t = text.trim()
  if(!/^(https?:\/\/|([a-z0-9-]+\.)+[a-z]{2,}([/?#]|$))/i.test(t) || /\s/.test(t)) return false
  const { url } = normalizeUrl(t)
  return !!url && !url.startsWith(base)
}

/* ── Recent tools ── */
/** The list to save after opening `key`: newest first, each tool once. */
export const usedNow = (recent, key) => [key, ...cleanRecent(recent).filter(k => k !== key)].slice(0, 8)
export const cleanRecent = v => Array.isArray(v) ? v.filter(k => typeof k === "string") : []
/** The tools split in two: the last few used, then the rest in their usual order. */
export function splitRecent(keys, recent, max = 3){
  const lately = [...new Set(cleanRecent(recent))].filter(k => keys.includes(k)).slice(0, max)
  return { lately, rest: keys.filter(k => !lately.includes(k)) }
}

/* ── Photos to one PDF ── */
const A4 = [595.28, 841.89], EDGE = 18   // points; 18 is a quarter of an inch
/** The page for a photo, and where the photo sits on it. A wide photo gets a wide page.
    size: "a4", or "photo" for a page exactly the photo's shape. */
export function pageFor(w, h, size = "a4"){
  if(size === "photo") return { page: [w, h], x: 0, y: 0, w, h }
  const page = w > h ? [A4[1], A4[0]] : [...A4]
  const k = Math.min((page[0] - EDGE * 2) / w, (page[1] - EDGE * 2) / h)
  return { page, x: (page[0] - w * k) / 2, y: (page[1] - h * k) / 2, w: w * k, h: h * k }
}
/** The list with the item at `from` moved to `to` */
export function moved(list, from, to){
  const out = [...list], at = Math.max(0, Math.min(list.length - 1, to))
  if(from < 0 || from >= list.length) return out
  out.splice(at, 0, out.splice(from, 1)[0])
  return out
}
/** A file name that every phone and computer accepts. Thai is fine. */
export const pdfName = s => (String(s ?? "").replace(/\.pdf$/i, "").replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "photos") + ".pdf"
