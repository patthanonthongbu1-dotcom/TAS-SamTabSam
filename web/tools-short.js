/* ─────────────────────────────────────────────────────────────
   Short links: saving one. Shared by the Short link page and the QR code
   page. firestore.rules decides what is allowed (links/{code}).
   ───────────────────────────────────────────────────────────── */
import { collection, doc, getDoc, getDocs, setDoc, query, where }
  from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js"
import { customAlphabet } from "https://esm.sh/nanoid@5.0.9"

// No 0/o/1/l/i — these links get read out loud and copied off a screen,
// so ambiguous glyphs cost more than the extra entropy is worth.
const nanoid = customAlphabet("23456789abcdefghjkmnpqrstuvwxyz", 6)
const taken = async (db, code) => (await getDoc(doc(db, "links", code))).exists()

/* Random codes collide roughly never at this scale, but "roughly never"
   silently overwrites someone else's link, so check before writing. */
async function freeCode(db){
  for(let i=0;i<6;i++){
    const code = nanoid()
    if(!await taken(db, code)) return code
  }
  throw new Error("Couldn't find a free code")
}

/** Saves a link and gives back its code, or null when the code they typed is taken. */
export async function saveLink(db, uid, url, code = ""){
  if(code && await taken(db, code)) return null
  code ||= await freeCode(db)
  await setDoc(doc(db, "links", code), { shortCode: code, originalURL: url, createdBy: uid, createdAt: Date.now(), clicks: 0 })
  return code
}

/** The code this person already has for a link, so the same QR code isn't a new link every time. */
export async function myCodeFor(db, uid, url){
  const mine = await getDocs(query(collection(db, "links"), where("createdBy", "==", uid)))
  return mine.docs.find(d => d.data().originalURL === url)?.id || null
}
