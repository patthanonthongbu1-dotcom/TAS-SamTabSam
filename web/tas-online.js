/* ─────────────────────────────────────────────────────────────
   For people in Class, on every TAS page: says TAS is open (never which
   page), and shows a lounge invite when one comes. Anyone who never joined
   Class costs nothing here.

   classOnline/{uid}.until runs out by itself, so closing the tab is enough.
   "Appear offline" is settings/{uid}.classHide, which only they can read.
   ───────────────────────────────────────────────────────────── */
import { doc, collection, getDoc, setDoc, updateDoc, deleteDoc, onSnapshot, query, where, Timestamp } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js"

const EVERY = 10 * 6e4, LAST = 13 * 6e4, FRESH = 2 * 36e5   // an invite is worth showing for two hours
let db, me, hide = null, timer = null, stopAsk = null
const read = k => { try { return localStorage.getItem(k) } catch (e) { return null } }
const write = (k, v) => { try { localStorage.setItem(k, v) } catch (e) {} }
const mine = () => doc(db, "classOnline", me), ms = t => t?.toMillis?.() ?? (+t || 0)

async function beat(now) {
  if (hide !== false || document.visibilityState === "hidden") return
  const key = "tas_online_" + me
  if (!now && Date.now() - read(key) < EVERY - 5000) return   // another page or tab just did
  write(key, Date.now())
  try { await setDoc(mine(), { until: Timestamp.fromMillis(Date.now() + LAST) }) } catch (e) {}
}
export async function startOnline(firestore, uid) {
  if (me === uid || read("tas_class_member") !== uid) return
  stopOnline()
  db = firestore; me = uid
  try { hide = (await getDoc(doc(db, "settings", uid))).data()?.classHide === true } catch (e) { return }
  if (me !== uid) return
  beat()
  timer = setInterval(beat, 6e4)
  document.addEventListener("visibilitychange", look)
  stopAsk = onSnapshot(query(collection(db, "classInvites"), where("to", "==", uid)), s => s.docs.forEach(d => ask({ ...d.data({ serverTimestamps: "estimate" }), id: d.id })), () => {})
}
const look = () => beat()
export function stopOnline() {
  clearInterval(timer); stopAsk?.(); stopAsk = null; me = null; hide = null
  document.removeEventListener("visibilitychange", look)
  document.getElementById("tasAsk")?.remove()
}
export const isHidden = () => hide === true
export async function setHidden(yes) {
  await setDoc(doc(db, "settings", me), { classHide: yes }, { merge: true })
  hide = yes
  if (yes) await deleteDoc(mine()).catch(() => {}); else await beat(true)
}

/** The banner. Each invite shows once on this device; after that it waits in the lobby. */
function ask(x) {
  const at = ms(x.at), key = "tas_asked_" + x.id, q = new URLSearchParams(location.search)
  if (x.no || Date.now() - at > FRESH || +read(key) >= at || q.get("room") === x.room || q.has("lounge")) return
  write(key, at)
  document.getElementById("tasAsk")?.remove()
  const el = document.createElement("div"), room = "class.html?room=" + encodeURIComponent(x.room)
  el.id = "tasAsk"; el.setAttribute("role", "status")
  el.innerHTML = `<style>#tasAsk{position:fixed;z-index:100000;top:max(14px,env(safe-area-inset-top));left:50%;translate:-50% 0;width:min(400px,calc(100vw - 28px));box-sizing:border-box;padding:14px 16px 8px;background:#fff;color:#111;border:2.5px solid #111;border-radius:18px 14px 20px 13px;font:400 16px/23px Kanit,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.16);animation:tasAsk .32s cubic-bezier(.22,.9,.3,1)}#tasAsk b{font-weight:500;overflow-wrap:anywhere}#tasAsk div{display:flex;gap:22px;justify-content:flex-end}#tasAsk :is(a,button){font:500 16px/44px Kanit,sans-serif;min-width:44px;min-height:44px;padding:0;border:0;background:none;color:#111;cursor:pointer;text-align:center;text-decoration:none}#tasAsk a{text-decoration:underline;text-decoration-thickness:2px;text-underline-offset:5px}@keyframes tasAsk{from{opacity:0;transform:translateY(-24px)}}@media(prefers-reduced-motion:reduce){#tasAsk{animation:none}}</style><b></b> invited you to <b></b><div><button type="button">Not now</button><a href="${room}">Join</a></div>`
  const [who, where] = el.querySelectorAll("b")
  who.textContent = x.byName; where.textContent = x.roomName
  el.querySelector("button").onclick = () => { el.remove(); updateDoc(doc(db, "classInvites", x.id), { no: true }).catch(() => {}) }
  document.body.append(el)
  // It sits over the page, so it goes by itself unless someone is on it
  const go = () => el.matches(":hover,:focus-within") ? setTimeout(go, 3000) : el.remove()
  setTimeout(go, 12000)
}
