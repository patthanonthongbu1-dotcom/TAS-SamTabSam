/* ─────────────────────────────────────────────────────────────
   Road's small drawn pieces: icons, and the coin (a subject icon in a
   ring that fills with progress). Strings only, no Firebase, no DOM, so
   the calendar and Home draw the same coin and node can test it.
   ───────────────────────────────────────────────────────────── */
import * as Subj from "./tas-subjects.js"

export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]))

export const CHECK = "M5.500 12.500l4.300 4.300 8.700-9.300"
const P = {
  more:   `<g fill="currentColor" stroke="none"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></g>`,
  close:  `<path d="M6 6l12 12M18 6L6 18"/>`,
  plus:   `<path d="M12 5v14M5 12h14"/>`,
  check:  `<path d="${CHECK}"/>`,
  flag:   `<path d="M6 20.500V4M6 4.500h11.500l-2.500 4 2.500 4H6"/>`,
  flagOn: `<path d="M6 20.500V4"/><path d="M6 4.500h12l-2.700 4 2.700 4H6z" fill="currentColor"/>`,
  moon:   `<path d="M19 14.500A7.500 7.500 0 1 1 10 4.800a6 6 0 0 0 9 9.700z"/>`,
  undo:   `<path d="M4 9h10a5 5 0 0 1 0 10H9M4 9l4-4M4 9l4 4"/>`,
  prev:   `<path d="M14.500 5.500L8 12l6.500 6.500"/>`,
  next:   `<path d="M9.500 5.500L16 12l-6.500 6.500"/>`,
  up:     `<path d="M6 14.500L12 8.500l6 6"/>`,
  down:   `<path d="M6 9.500l6 6 6-6"/>`,
  note:   `<path d="M5 4.500h14v11L14.500 20H5zM8.500 9h7M8.500 13h4"/>`,
  swap:   `<path d="M4 8.500h14l-3-3M20 15.500H6l3 3"/>`,
  search: `<circle cx="11" cy="11" r="6"/><path d="M15.500 15.500L20 20"/>`,
  grip:   `<path d="M8 9.500h8M8 14.500h8M12 3.500v3M12 17.500v3M10 5.500l2-2 2 2M10 18.500l2 2 2-2"/>`,
  edit:   `<path d="M4.500 19.500l1-4.200L16.300 4.500a1.800 1.800 0 0 1 2.500 0l.700.700a1.800 1.800 0 0 1 0 2.500L8.700 18.500zM14.500 6.500l3 3"/>`,
  grid:   `<rect x="4" y="4.500" width="16" height="15" rx="1.500"/><path d="M4 9.500h16M9.300 9.500v10M14.700 9.500v10"/>`,
  blocks: `<path d="M4.500 5.500h9v3.500h-9zM7.500 10.500h12v3.500h-12zM4.500 15.500h9V19h-9z"/>`,
  view:   `<path d="M4 7h8M18 7h2M4 17h2M12 17h8"/><circle cx="15" cy="7" r="2.500"/><circle cx="9" cy="17" r="2.500"/>`,
  archive:`<path d="M4 5h16v4H4zM5.500 9v10h13V9M10 13h4"/>`,
  card:   `<rect x="5" y="3.500" width="14" height="17" rx="2"/><path d="M8.500 8h7M8.500 12h7M8.500 16h4"/>`,
  gear:   `<circle cx="12" cy="12" r="3"/><path d="M12 3.500v3M12 17.500v3M3.500 12h3M17.500 12h3M6 6l2 2M16 16l2 2M18 6l-2 2M8 16l-2 2"/>`,
  help:   `<circle cx="12" cy="12" r="8.500"/><path d="M9.700 9.700a2.400 2.400 0 1 1 3.300 2.200c-.700.300-1 .800-1 1.500v.400M12 16.500v.100"/>`,
  me:     `<circle cx="12" cy="8" r="3.700"/><path d="M5 20c.700-4 3.300-6 7-6s6.300 2 7 6"/>`,
  save:   `<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>`,
  here:   `<path d="M12 21c-4.500-5-6.500-8-6.500-11a6.500 6.500 0 0 1 13 0c0 3-2 6-6.500 11z" fill="currentColor"/><circle cx="12" cy="10" r="2.300" fill="#fff" stroke="none"/>`,
  arrow:  `<path d="M12 19V5M6 11l6-6 6 6"/>`,
  alert:  `<path d="M12 6v7M12 17.500v.200"/>`,
  bell:   `<path d="M6 16.500V11a6 6 0 0 1 12 0v5.500l1.500 1.500h-15zM10 20.500h4"/>`,
  bars:   `<path d="M5 19.500V13M12 19.500V5M19 19.500V9.500"/>`,
  phone:  `<rect x="7" y="3.500" width="10" height="17" rx="2"/><path d="M11 17.500h2"/>`,
  book:   `<path d="M12 6.500C10 5 7 4.500 4 5v13.500c3-.5 6 0 8 1.500 2-1.500 5-2 8-1.500V5c-3-.5-6 0-8 1.500zM12 6.500V20"/>`,
  bin:    `<path d="M5 7h14M10 7V4.500h4V7M7 7l1 12.500h8L17 7M10.500 10.500v6M13.500 10.500v6"/>`,
  out:    `<path d="M10 4.500H5v15h5M14.500 8l4 4-4 4M18.500 12H9"/>`,
}
export const icon = (n, cls = "") => `<svg class="rd-ic${cls ? " " + cls : ""}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n] || ""}</svg>`

/* The drawing inside a coin. The class list decides the subject; its
   course code decides the picture, because the code never varies. */
const ART = {
  thai:   "M7.500 19v-7l-2-1.800C6 7 8.500 5 12 5s5.500 2 5.500 5v9",
  math:   "M5 4.500V19.500H20zM9 14v2h2",
  root:   "M3.500 13.500H6l3 5 4.500-13h7",
  flask:  "M10 4h4M10.800 4v5.500L5.500 18.200c-.5 1 .1 1.800 1.200 1.800h10.600c1.100 0 1.700-.8 1.200-1.800L13.200 9.500V4M8 15h8",
  screen: "M4.500 5.500h15v10h-15zM9 19.500h6M12 15.500v4M9 9l-1.500 1.500L9 12M15 9l1.500 1.500L15 12",
  robot:  "M6 9h12v9H6zM12 9V5.500M10.500 5h3M9.500 13v.8M14.500 13v.8M4 12v3M20 12v3",
  temple: "M4 9.500L12 5l8 4.500zM6.500 12.500V17M12 12.500V17M17.500 12.500V17M4.500 20h15",
  glass:  "M7 4h10M7 20h10M8 4c0 4 8 5 8 9.500V20M16 4c0 4-8 5-8 9.500V20",
  talk:   "M4.500 5.500h15v10.500H12l-4.500 4v-4h-3zM8.500 9.500h7M8.500 12.300h4",
  book:   "M12 7c-1.800-1.500-4-2-7.500-2v13c3.500 0 5.700.5 7.500 2 1.800-1.500 4-2 7.500-2V5c-3.500 0-5.700.5-7.500 2zM12 7v13",
  mic:    "M9.500 5.500a2.500 2.500 0 0 1 5 0v5a2.500 2.500 0 0 1-5 0zM6 10.500a6 6 0 0 0 12 0M12 16.500V20",
  brush:  "M19.500 4.500L10.500 13.500M10.500 13.500c-2.500-.5-4.500 1-4.500 3.500 0 1.200-.8 2-2 2.500 4 1 8-.5 8-4z",
  heart:  "M12 19.500C6 15.500 4 12.500 4 9.500a4 4 0 0 1 8-1.200 4 4 0 0 1 8 1.200c0 3-2 6-8 10z",
  bag:    "M4.500 8.500h15v10.500h-15zM9 8.500V5.500h6v3M4.500 13h15",
  compass:"M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17zM15.500 8.500l-2 5-5 2 2-5z",
  lens:   "M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM15.500 15.500L20 20",
  sun:    "M12 8.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7zM12 3.500V5M12 19v1.500M3.500 12H5M19 12h1.500M6 6l1 1M17 17l1 1M18 6l-1 1M7 17l-1 1",
  clock:  "M12 7.500V12l3 2M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z",
  flag:   "M7 20V5h11l-2.800 4 2.800 4H7",
  page:   "M6.500 4h8L18 7.500V20H6.500zM14 4v4h4M9.500 12h5M9.500 15.500h5",
}
const BY_CODE = { "ค23202": "root", "ว23104": "screen", "ว23206": "robot", "ว23208": "robot", "ส23104": "glass", "อ23212": "book", "อ23204": "mic" }
const BY_LETTER = { "ท": "thai", "ค": "math", "ว": "flask", "ส": "temple", "อ": "talk", "ศ": "brush", "พ": "heart", "ง": "bag", "ก": "compass", "I": "lens" }

const artFor = h => ART[BY_CODE[h.code] || BY_LETTER[(h.code || "")[0]]]

/**
 * What subject a task is, even when nobody picked one from the list. Old
 * homework says "การบ้าน" in the subject box and the real subject in its
 * name, so a subject that means nothing falls back to the name.
 * "Math" fits two subjects: hit is empty, but the picture is still maths.
 */
export function subjectFor(task, subjects) {
  const text = String(task?.subject || "").trim()
  let c = Subj.candidates(text, subjects)
  if (!c.length && text) c = Subj.candidates(String(task.name || "").trim(), subjects)
  if (c.length === 1) return { hit: c[0], art: artFor(c[0]), color: c[0].color }
  const same = c.length && c.every(h => (h.code || "")[0] === (c[0].code || " ")[0])
  return { hit: null, art: same ? ART[BY_LETTER[c[0].code[0]]] : undefined, color: same ? c[0].color : "" }
}

/** The path for a task's coin: its subject's, else a clock (side quest), a sun (daily), a flag (marker) or a page. */
export function artOf(task, subjects) {
  const known = subjectFor(task, subjects).art
  if (known) return known
  if (task?.type === "marker") return ART.flag
  if (task?.daily) return ART.sun
  if (task?.sideQuest) return ART.clock
  return ART.page
}

/* A ring of radius r in a 50-wide box. The track is a pale tint of the
   subject's own colour. Estimated work gets a dashed track, so a date
   nobody has fixed looks like one. */
export function coinSVG({ color, art, pct = 0, done = false, dashed = false, size = 50 }) {
  const p = done ? 100 : Math.max(0, Math.min(100, pct))
  return `<svg class="rd-coin-svg${done ? " done" : ""}" width="${size}" height="${size}" viewBox="0 0 50 50" aria-hidden="true" style="color:${esc(color)}">` +
    `<circle class="rd-track" cx="25" cy="25" r="22" fill="${done ? "currentColor" : "#fff"}" stroke="currentColor" stroke-opacity="${dashed ? ".55" : ".22"}" stroke-width="${dashed ? 2.5 : 4}"${dashed ? ` stroke-dasharray="5.300 3.910"` : ""}/>` +
    (p && !done ? `<circle class="rd-arc" cx="25" cy="25" r="22" pathLength="100" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="${p >= 100 ? "butt" : "round"}" stroke-dasharray="${p} 200" transform="rotate(-90 25 25)"/>` : "") +
    `<g transform="translate(13 13)" fill="none" stroke="${done ? "#fff" : "currentColor"}" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round"><path d="${art}"/></g>` +
    // Finished: the logo stays, and a small tick says so
    (done ? `<circle cx="41" cy="41" r="8.500" fill="#17203A" stroke="#fff" stroke-width="2"/><g transform="translate(34.400 34.400) scale(.55)" fill="none" stroke="#fff" stroke-width="3.200" stroke-linecap="round" stroke-linejoin="round"><path d="${CHECK}"/></g>` : "") + `</svg>`
}
