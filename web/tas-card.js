import { sendLabel, LINE_SIZES, DUE_KINDS } from "./tas-hwcard.js"
/* ─────────────────────────────────────────────────────────────
   Homework card painter + font-safe PNG export. The model comes from
   tas-hwcard.js; calendar.html and announce.html both paint it here.
   ───────────────────────────────────────────────────────────── */

const THAI_MONTHS = ["มกราคม","กุมภาพันธ์","มีนาคม","เมษายน","พฤษภาคม","มิถุนายน",
                     "กรกฎาคม","สิงหาคม","กันยายน","ตุลาคม","พฤศจิกายน","ธันวาคม"]

export function thaiDate(dateStr){
  if(!dateStr) return ""
  const d = new Date(dateStr + "T00:00:00")
  if(isNaN(d)) return ""
  return `${d.getDate()} ${THAI_MONTHS[d.getMonth()]} ${d.getFullYear() + 543}`
}

function esc(s){
  return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))
}

const ICO = {
  bell: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15Z"/><path d="M10 20.5a2 2 0 0 0 4 0"/></svg>`,
  scan: `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M4 12h16"/></svg>`,
  user: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="3.4"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/></svg>`,
}

/* ── Font embedding ───────────────────────────────────────────
   The card is Thai text in Kanit. html-to-image can't inline the
   Google Fonts stylesheet itself (cross-origin), and skipping fonts
   would fall back to whatever Thai face the OS happens to have — so
   the exported image wouldn't match the preview. We fetch the CSS and
   the woff2 files ourselves (both send CORS headers) and hand the
   result to html-to-image as fontEmbedCSS. Cached per page load. */
const FONT_CSS_URL = "https://fonts.googleapis.com/css2?family=Kanit:wght@300;400;500;600;700&display=swap"
let fontCSSPromise = null

export function embeddedFontCSS(){
  if(fontCSSPromise) return fontCSSPromise
  fontCSSPromise = (async () => {
    const res = await fetch(FONT_CSS_URL)
    if(!res.ok) throw new Error("font css " + res.status)
    let css = await res.text()
    const urls = [...new Set([...css.matchAll(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g)].map(m => m[1]))]
    const pairs = await Promise.all(urls.map(async u => {
      const r = await fetch(u)
      if(!r.ok) throw new Error("font file " + r.status)
      const buf = new Uint8Array(await r.arrayBuffer())
      let bin = ""
      // Chunked so a large font doesn't blow the argument limit of apply()
      for(let i = 0; i < buf.length; i += 8192) bin += String.fromCharCode(...buf.subarray(i, i + 8192))
      return [u, `data:font/woff2;base64,${btoa(bin)}`]
    }))
    for(const [u, uri] of pairs) css = css.split(u).join(uri)
    return css
  })().catch(e => {
    console.warn("Could not embed Kanit for export:", e)
    return ""   // fall back to system fonts rather than failing the export
  })
  return fontCSSPromise
}

/* ── Homework card, design A ──────────────────────────────────
   Paints a model from tas-hwcard.js (cardModel). Laid out at 540 CSS px
   and exported at pixelRatio 3, so the PNG is 1620 px wide — sharp
   even after chat apps recompress it. The header is the class banner itself (same image the
   Discord embed uses), kept local so html-to-image can read it. Below it,
   the old card's shape: date, name, then sections with numbered rows. */
export const HW_WIDTH = 540
const PILL = { red: ["#fee2e2","#b91c1c"], orange: ["#ffedd5","#c2410c"], grey: ["#eef2f6","#475569"], violet: ["#ede9fe","#6d28d9"] }

/* The picker emoji, drawn. Emoji look different on every phone (Windows
   shows some as letters), so the card draws its own line icons in the
   subject's colour. Anything not here falls back to the emoji as text. */
const svg = d => `<svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`
export const ICONS = {
  "📢": svg(`<path d="M3 10v4a1 1 0 0 0 1 1h3l6 4V5L7 9H4a1 1 0 0 0-1 1Z"/><path d="M17 8.5a5 5 0 0 1 0 7"/><path d="M19.5 6a8.5 8.5 0 0 1 0 12"/>`),
  "📚": svg(`<rect x="3.5" y="4" width="4.5" height="16" rx="1"/><rect x="8" y="4" width="4.5" height="16" rx="1"/><path d="m13.5 5.2 4.3-1.1 3.7 14.6-4.3 1.1Z"/>`),
  "💻": svg(`<rect x="4" y="5" width="16" height="11" rx="1.5"/><path d="M2 19.5h20"/>`),
  "🎨": svg(`<path d="M12 3a9 9 0 0 0 0 18c1.1 0 1.6-.8 1.6-1.6 0-.5-.2-.8-.4-1.1-.3-.3-.4-.6-.4-1.1 0-.9.7-1.6 1.6-1.6H16a5 5 0 0 0 5-5C21 6.6 17 3 12 3Z"/><circle cx="7.5" cy="11.5" r="1"/><circle cx="10" cy="7.5" r="1"/><circle cx="15" cy="7.5" r="1"/>`),
  "🔬": svg(`<path d="M9 3h6"/><path d="M10 3v6l-5.5 9.5A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.5-2.5L14 9V3"/><path d="M7.2 15h9.6"/>`),
  "🏫": svg(`<path d="M3 21h18"/><path d="M5 21V10l7-5 7 5v11"/><path d="M10 21v-5h4v5"/><path d="M12 5V2.5h3"/>`),
  "📌": svg(`<path d="M12 21v-7"/><path d="M8 3h8l-1 6 3 3H6l3-3-1-6Z"/>`),
  "🗓": svg(`<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>`),
  "📝": svg(`<path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8Z"/><path d="M14 3v5h5"/><path d="M8.5 13h7M8.5 17h5"/>`),
  "🏃": svg(`<circle cx="14.5" cy="4.5" r="1.8"/><path d="M6 11.5 9 8.5l4 .8 2.2 3 3.3 1"/><path d="m12.8 9.4-2.3 5.8 3.5 2.3.8 3.5"/><path d="m10.5 15.2-2.3 5.3"/>`),
  "🎵": svg(`<path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>`),
  "📐": svg(`<path d="M4 20V4l16 16Z"/><path d="M8 16v-4.5l4.5 4.5Z"/>`),
  "✏": svg(`<path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/><path d="m14.5 5.5 3 3"/>`),
}
const SEND_ICO = svg(`<path d="M12 15V4"/><path d="m7.5 8.5 4.5-4.5 4.5 4.5"/><path d="M5 14v4.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V14"/>`)
// The drawn icon for a picker emoji ("" when there isn't one) — the
// formatter's own dropdowns use these too.
export const iconSVG = e => ICONS[String(e || "").replace(/️/g, "").trim()] || ""
const iconHTML = e => {
  const key = String(e || "").replace(/️/g, "").trim()
  if(!key) return ""
  return ICONS[key] ? `<span class="hw-ico">${ICONS[key]}</span>` : `<span class="hw-emo">${esc(e)}</span>`
}

const HW_CSS = `
.hw{width:${HW_WIDTH}px;font-family:'Kanit',sans-serif;background:#f6f8fb;color:#0f1d3a;line-height:1.35;overflow:hidden;border-radius:26px}
.hw *{box-sizing:border-box}
.hw-banner{display:block;width:100%;height:auto}
.hw-date{position:relative;padding:18px 24px 16px;background:#fff;border-bottom:1px solid #e6ebf2}
.hw-tabs{display:flex;gap:4px;margin:12px 0 0;padding:4px;border-radius:99px;background:#e8edf6;border:1px solid #dce3ee}
.hw-tab{flex:1;min-width:0;display:flex;align-items:center;justify-content:center;gap:7px;padding:8px 12px;border-radius:99px;font-size:15px;font-weight:600;line-height:1.3;color:#7a879b}
.hw-tab.on{background:#16305e;color:#fff}
.hw-tab .hw-ico{width:17px;height:17px;margin-top:0}
.hw-tab .hw-ico svg{width:100%;height:100%}
.hw-tab-l{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hw-tab-n{flex-shrink:0;min-width:21px;padding:0 6px;border-radius:99px;font-size:12px;line-height:21px;text-align:center;background:#d5dde9;color:#475569;font-variant-numeric:tabular-nums}
.hw-tab.on .hw-tab-n{background:#db2777;color:#fff}
.hw-wd{font-size:14px;font-weight:500;color:#db2777;line-height:1.4}
.hw-big{font-size:30px;font-weight:600;line-height:1.3;letter-spacing:-0.3px}
.hw-name{display:flex;align-items:center;gap:8px;margin-top:8px;font-size:16px;color:#4a5568;line-height:1.4}
.hw-name svg{width:18px;height:18px;flex-shrink:0}
.hw-list{padding:6px 18px 6px}
.hw-sec{margin-top:12px;display:flex;flex-direction:column;gap:10px}
.hw-sec-head{display:flex;align-items:center;gap:8px;font-size:17px;font-weight:600;color:#d92d5e;line-height:1.4;padding:2px 2px 0}
.hw-sec-head .hw-ico{width:20px;height:20px}
.hw-row{display:flex;background:#fff;border-radius:14px;overflow:hidden;border:1px solid #e3e9f1}
.hw-strip{width:6px;flex-shrink:0}
.hw-main{flex:1;min-width:0;padding:11px 14px 12px}
.hw-head{display:flex;align-items:flex-start;gap:10px}
.hw-subj{flex:1;min-width:0;display:flex;align-items:flex-start;gap:7px;font-size:17px;font-weight:600;line-height:1.35}
.hw-num{flex-shrink:0;color:#16305e;font-variant-numeric:tabular-nums}
.hw-ico{display:inline-flex;width:19px;height:19px;flex-shrink:0;margin-top:2px}
.hw-emo{flex-shrink:0}
.hw-subj-t{min-width:0;overflow-wrap:anywhere}
.hw-code{display:inline-block;font-size:12px;font-weight:600;line-height:1.3;padding:1px 8px;border-radius:99px;white-space:nowrap;font-variant-numeric:tabular-nums}
.hw-meta{display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;margin-top:5px;font-size:13px;color:#64748b;line-height:1.35}
.hw-meta>span{display:inline-flex;align-items:center;gap:5px}
.hw-meta svg{width:14px;height:14px;flex-shrink:0}
.hw-send{color:#1d4ed8;font-weight:500}
.hw-pill{flex-shrink:0;font-size:12.5px;font-weight:600;line-height:1.35;padding:3px 11px;border-radius:99px;white-space:nowrap;margin-top:1px}
.hw-lines{margin-top:8px;color:#1e293b;line-height:1.4;display:flex;flex-direction:column;gap:6px}
.hw-lines *{overflow-wrap:anywhere}
.hw-pills{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.hw-chip{padding:.25em .65em;border-radius:8px;background:#f1f5f9;max-width:100%}
.hw-lg{padding:.45em .8em;border-radius:12px;font-weight:500}
.hw-bul{display:flex;gap:.55em}
.hw-bul::before{content:"";flex-shrink:0;width:.42em;height:.42em;border-radius:50%;margin-top:.52em;background:var(--c)}
.hw-photos{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.hw-photo{display:block;border-radius:8px;border:1px solid #e2e8f0;min-width:0}
.hw-more{text-align:center;font-size:13.5px;color:#64748b;padding:10px 0 0}
.hw-empty{text-align:center;padding:30px 0 26px;font-size:19px;font-weight:500;color:#64748b}
.hw-empty .hw-ico{display:flex;width:40px;height:40px;margin:0 auto 6px;color:#16a34a}
.hw-foot{height:18px}
.hw-ft{display:grid;grid-template-columns:minmax(0,1fr) 108px;gap:14px;margin:20px 18px 0;padding:14px 0 16px;border-top:1px solid #e2e8f0;align-items:start}
.hw-ft-noqr{grid-template-columns:1fr}
.hw-rem{margin-top:0;min-width:0;gap:6px}
.hw-ft .hw-sec-head{font-size:13.5px;gap:6px;padding:0 2px}
.hw-ft .hw-sec-head .hw-ico{width:15px;height:15px;margin-top:0}
.hw-sec-head .hw-ico svg{width:100%;height:100%}
.hw-ft .hw-row{border-radius:10px}
.hw-ft .hw-strip{width:4px}
.hw-ft .hw-main{padding:6px 9px 7px}
.hw-ft .hw-head{gap:6px}
.hw-ft .hw-subj{font-size:12px;gap:5px}
.hw-ft .hw-ico{width:13px;height:13px;margin-top:1px}
.hw-ft .hw-code{font-size:9.5px;padding:0 6px}
.hw-ft .hw-pill{font-size:9.5px;padding:1px 7px;margin-top:0}
.hw-ft .hw-meta{font-size:10px;margin-top:1px;gap:3px 8px}
.hw-ft .hw-meta svg{width:10px;height:10px}
.hw-ft .hw-lines{margin-top:4px;gap:4px}
.hw-ft .hw-chip{font-size:11px !important;border-radius:6px}
.hw-rem-more{font-size:10.5px;color:#64748b;padding:0 2px}
.hw-qr{grid-column:2;align-self:end;display:flex;flex-direction:column;align-items:center;text-align:center;gap:4px;min-width:0}
.hw-qr-code{width:68px;height:68px}
.hw-qr-code svg{display:block;width:100%;height:100%}
.hw-qr-t{margin-top:2px;font-size:11.5px;font-weight:600;color:#0f1d3a;line-height:1.25;display:inline-flex;align-items:center;gap:4px;white-space:nowrap}
.hw-qr-t svg{width:11px;height:11px}
.hw-qr-d{font-size:9.5px;color:#64748b;line-height:1.35}
.hw-qr-u{font-size:9px;font-weight:500;color:#16305e;padding:1px 7px;border-radius:99px;background:#e8edf6;white-space:nowrap}
.hw-ft-solo{display:flex;align-items:center;gap:14px;margin:22px 18px 16px;padding:10px 12px 10px 14px;border-radius:12px;background:#fff;border:1px solid #e3e9f1}
.hw-solo-txt{flex:1;min-width:0;display:flex;flex-direction:column;align-items:flex-start;gap:3px}
.hw-ft-solo .hw-qr-t{margin:0}
.hw-ft-solo .hw-qr-d{text-align:left}
.hw-ft-solo .hw-qr-u{margin-top:2px}
.hw-ft-solo .hw-qr-code{width:56px;height:56px;flex-shrink:0}
`

/* ── Christmas (December cards — see seasonFor in tas-hwcard.js) ──
   A night card: deep pine inside a red tartan frame, warm lights strung
   across the top corners, holly and jingle bells, a little forest of
   decorated trees above the footer. Everything is plain SVG/CSS so the
   PNG export draws it exactly. */
const HW_XMAS_CSS = `
.hw.xmas{box-sizing:border-box;padding:9px;border-radius:30px;color:#fbf3e6;
  background:
    repeating-linear-gradient(90deg,transparent 0 21px,rgba(240,207,122,.6) 21px 22px,transparent 22px 44px),
    repeating-linear-gradient(0deg,transparent 0 21px,rgba(240,207,122,.5) 21px 22px,transparent 22px 44px),
    repeating-linear-gradient(90deg,rgba(20,40,25,.34) 0 11px,transparent 11px 22px),
    repeating-linear-gradient(0deg,rgba(20,40,25,.28) 0 11px,transparent 11px 22px),
    linear-gradient(180deg,#c62a1f,#a81e16)}
.hw.xmas .hw-in{position:relative;border-radius:21px;overflow:hidden;
  background:
    radial-gradient(1.2px 1.2px at 14% 34%,#fff8 99%,transparent),
    radial-gradient(1px 1px at 82% 41%,#fff7 99%,transparent),
    radial-gradient(1.3px 1.3px at 62% 58%,#fff6 99%,transparent),
    radial-gradient(1px 1px at 30% 72%,#fff5 99%,transparent),
    radial-gradient(1.2px 1.2px at 90% 80%,#fff6 99%,transparent),
    linear-gradient(180deg,#14301f 0%,#10261a 45%,#0c1d14 100%)}
.hw.xmas .hw-xcorners{position:absolute;left:0;top:0;width:100%;height:150px;z-index:3;pointer-events:none}
.hw.xmas .hw-xlights{position:relative;height:30px;margin:-15px 0 -15px;z-index:2}
.hw.xmas .hw-xlights svg{display:block;width:100%;height:100%;overflow:visible}
.hw.xmas .hw-date{background:linear-gradient(180deg,rgba(255,255,255,.03),rgba(255,255,255,0));border-bottom-color:rgba(255,240,220,.12);padding-top:24px;overflow:hidden}
.hw.xmas .hw-xflakes{position:absolute;inset:0;pointer-events:none}
.hw.xmas .hw-xbells{position:absolute;right:6px;top:8px;width:104px;height:80px}
.hw.xmas .hw-wd{color:#ff9b8c;display:flex;align-items:center;gap:6px;position:relative}
.hw.xmas .hw-wd svg{width:22px;height:18px;margin-top:-4px}
.hw.xmas .hw-big{color:#fbf3e6;position:relative}
.hw.xmas .hw-name{color:#d7c7b0;position:relative}
.hw.xmas .hw-tabs{background:rgba(255,255,255,.06);border-color:rgba(255,240,220,.12)}
.hw.xmas .hw-tab{color:#bfae96}
.hw.xmas .hw-tab.on{background:linear-gradient(135deg,#c62a1f,#8f1d14);color:#fff7ea;box-shadow:inset 0 0 0 1px rgba(240,207,122,.6)}
.hw.xmas .hw-tab-n{background:rgba(255,255,255,.12);color:#e8dccb}
.hw.xmas .hw-tab.on .hw-tab-n{background:#e5b866;color:#3a2408}
.hw.xmas .hw-sec-head{color:#e5b866}
.hw.xmas .hw-row{border-color:rgba(255,240,220,.13);background:rgba(255,248,235,.06)}
.hw.xmas .hw-strip{width:8px;position:relative}
.hw.xmas .hw-strip::after{content:"";position:absolute;inset:0;background:repeating-linear-gradient(135deg,rgba(255,255,255,.85) 0 4px,transparent 4px 9px)}
.hw.xmas .hw-subj{color:#fbf3e6 !important}
.hw.xmas .hw-num{color:#8fdcae}
.hw.xmas .hw-code{filter:brightness(1.75) saturate(.9)}
.hw.xmas .hw-send{color:#8fdcae}
.hw.xmas .hw-lines{color:#efe4d3}
.hw.xmas .hw-chip{background:rgba(255,255,255,.09);color:#f3e9da}
.hw.xmas .hw-lg{color:#fbf3e6 !important}
.hw.xmas .hw-photo{border-color:rgba(255,240,220,.2)}
.hw.xmas .hw-meta,.hw.xmas .hw-more,.hw.xmas .hw-rem-more,.hw.xmas .hw-qr-d,.hw.xmas .hw-empty{color:#c9b9a6}
.hw.xmas .hw-empty .hw-ico{color:#8fdcae}
.hw.xmas .hw-xforest{display:block;width:100%;height:92px;margin-top:10px}
.hw.xmas .hw-ft{margin-top:0;border-top:none}
.hw.xmas .hw-ft-solo{margin-top:6px;background:rgba(255,248,235,.06);border-color:rgba(255,240,220,.13)}
.hw.xmas .hw-qr-t{color:#fbf3e6}
.hw.xmas .hw-qr-u{background:rgba(255,255,255,.1);color:#ffcfc6}
/* A QR has to stay dark-on-light to scan */
.hw.xmas .hw-qr-code{background:#fff;border-radius:8px;padding:4px;box-sizing:content-box}
.hw.xmas .hw-xbottom{position:relative;height:58px;margin-top:-6px}
.hw.xmas .hw-xbottom svg{position:absolute;bottom:0;width:132px;height:72px}
.hw.xmas .hw-xbottom .l{left:0}
.hw.xmas .hw-xbottom .r{right:0}
`

const X_BULBS = ["#ffe2a8","#ffb54d","#ff7262","#ffe2a8","#ffd36b","#9fe0b8"]
const xGlowDefs = X_BULBS.map((c, i) => `<radialGradient id="xg${i}"><stop offset="0" stop-color="${c}" stop-opacity=".95"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`).join("")
// One strand along a sagging curve from p0 to p2 (control c), n bulbs
function xStrand(p0, c, p2, n, seed = 0){
  const at = t => [(1-t)*(1-t)*p0[0] + 2*(1-t)*t*c[0] + t*t*p2[0], (1-t)*(1-t)*p0[1] + 2*(1-t)*t*c[1] + t*t*p2[1]]
  let out = `<path d="M${p0} Q${c} ${p2}" fill="none" stroke="#4f6b52" stroke-width="1.6"/>`
  for(let k = 1; k <= n; k++){
    const t = k / (n + 1), [x, y] = at(t), i = (k + seed) % X_BULBS.length
    out += `<circle cx="${x.toFixed(1)}" cy="${(y + 6).toFixed(1)}" r="10" fill="url(#xg${i})" opacity=".6"/>` +
      `<rect x="${(x - 2).toFixed(1)}" y="${(y - 1).toFixed(1)}" width="4" height="3" rx="1" fill="#2b3b2c"/>` +
      `<ellipse cx="${x.toFixed(1)}" cy="${(y + 6).toFixed(1)}" rx="3.5" ry="4.7" fill="${X_BULBS[i]}"/>`
  }
  return out
}
// Warm fairy lights across the bottom of the banner
function xmasLights(){
  const W = 522, hooks = 4, seg = W / hooks
  let strands = ""
  for(let h = 0; h < hooks; h++) strands += xStrand([h * seg, 2], [h * seg + seg / 2, 26], [(h + 1) * seg, 2], 5, h * 2)
  return `<div class="hw-xlights"><svg viewBox="0 0 ${W} 30" aria-hidden="true"><defs>${xGlowDefs}</defs>${strands}</svg></div>`
}
// Strands draped diagonally across both top corners, over the banner
const XMAS_CORNERS = (() => {
  const L = xStrand([0, 118], [62, 92], [128, 0], 6, 0) + xStrand([0, 58], [34, 44], [62, 0], 3, 3)
  const R = xStrand([522, 118], [460, 92], [394, 0], 6, 2) + xStrand([522, 58], [488, 44], [460, 0], 3, 5)
  return `<svg class="hw-xcorners" viewBox="0 0 522 150" aria-hidden="true"><defs>${xGlowDefs}</defs>${L}${R}</svg>`
})()
const XMAS_HAT = `<svg viewBox="0 0 34 28" aria-hidden="true"><path d="M4 21 C8 9 16 3 25 4 C29 5 31 9 30 13 C27 10 23 10 20 12 C15 15 12 19 12 22 Z" fill="#c62a1f"/><rect x="1.5" y="19.5" width="16" height="6.5" rx="3.2" fill="#fff"/><circle cx="30.5" cy="14" r="3.4" fill="#fff"/></svg>`

// Pieces for the plant-and-bell clusters
const xGold = id => `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fbe39a"/><stop offset=".5" stop-color="#d9a648"/><stop offset="1" stop-color="#a8762a"/></linearGradient>`
const xBell = (x, y, r, g) => `<g transform="translate(${x} ${y}) rotate(${r})">` +
  `<path d="M0 0 C-7 0 -10 6 -10 13 C-10 19 -12 22 -15 24 H15 C12 22 10 19 10 13 C10 6 7 0 0 0Z" fill="url(#${g})" stroke="#8a5e1c" stroke-width=".8"/>` +
  `<rect x="-15.5" y="23" width="31" height="3.4" rx="1.7" fill="#c8943e"/><circle cx="0" cy="28.5" r="3.4" fill="#a8762a"/>` +
  `<path d="M-5 5 C-7 9 -7 14 -6 18" stroke="#fff6" stroke-width="2" fill="none" stroke-linecap="round"/></g>`
const xHolly = (x, y, r, s = 1) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})">` +
  `<path d="M0 0 C-4 -3 -8 -2 -12 -6 C-11 -8 -13 -10 -15 -10 C-12 -12 -10 -14 -11 -17 C-7 -15 -4 -16 -2 -19 C-1 -15 1 -12 4 -11 C1 -8 1 -4 0 0Z" fill="#2f8a5c"/>` +
  `<path d="M0 0 C-4 -6 -8 -11 -10 -14" stroke="#174d33" stroke-width=".9" fill="none"/></g>`
const xBerries = (x, y) => `<circle cx="${x}" cy="${y}" r="3.6" fill="#d6453a"/><circle cx="${x + 5}" cy="${y + 2}" r="3.3" fill="#b42318"/><circle cx="${x + 1.5}" cy="${y + 5.5}" r="3.1" fill="#e0574b"/><circle cx="${x - 1}" cy="${y - 1}" r="1" fill="#fff9"/>`
const xBow = (x, y) => `<g transform="translate(${x} ${y})"><path d="M0 0 C-8 -10 -20 -9 -19 -1 C-18 6 -8 4 0 0Z" fill="#c62a1f"/><path d="M0 0 C8 -10 20 -9 19 -1 C18 6 8 4 0 0Z" fill="#c62a1f"/>` +
  `<path d="M-1 1 L-8 15 L-4 13 L-2 17 L1 2Z" fill="#9b1c13"/><path d="M1 1 L8 15 L4 13 L2 17 L-1 2Z" fill="#9b1c13"/><rect x="-4" y="-4" width="8" height="8" rx="3" fill="#d6453a"/></g>`
const xNeedles = (x, y, r, len) => { let p = `<g transform="translate(${x} ${y}) rotate(${r})"><path d="M0 0 L${len} 0" stroke="#5a3a22" stroke-width="1.6"/>`
  for(let i = 4; i < len; i += 4) p += `<path d="M${i} 0 l5 -6 M${i} 0 l5 6" stroke="${i % 8 ? "#1f6b45" : "#2f8a5c"}" stroke-width="1.6" stroke-linecap="round"/>`
  return p + `</g>` }
const xPoinsettia = (x, y, s) => { let p = `<g transform="translate(${x} ${y}) scale(${s})">`
  for(let i = 0; i < 6; i++) p += `<path d="M0 0 C4 -5 4 -13 0 -18 C-4 -13 -4 -5 0 0Z" fill="${i % 2 ? "#b42318" : "#d6453a"}" transform="rotate(${i * 60})"/>`
  for(let i = 0; i < 6; i++) p += `<path d="M0 0 C3 -4 3 -9 0 -12 C-3 -9 -3 -4 0 0Z" fill="#e0574b" transform="rotate(${i * 60 + 30})"/>`
  return p + `<circle r="2" fill="#f6d36b"/><circle cx="3" cy="1" r="1.4" fill="#e5b866"/><circle cx="-2" cy="2.5" r="1.4" fill="#e5b866"/></g>` }

// Holly with jingle bells and a red bow, top right of the date block
const XMAS_BELLS = `<svg class="hw-xbells" viewBox="0 0 104 80" aria-hidden="true"><defs>${xGold("xgb1")}</defs>` +
  xHolly(52, 30, -60) + xHolly(52, 30, 40) + xHolly(54, 32, -150, .9) + xHolly(50, 30, 120, .85) +
  xBell(40, 30, 18, "xgb1") + xBell(64, 31, -16, "xgb1") + xBerries(50, 26) + xBow(52, 22) + `</svg>`
// A few snowflakes scattered over the date block
const XMAS_FLAKES = (() => {
  const flake = (x, y, r, o) => `<g transform="translate(${x} ${y})" stroke="#e9eef0" stroke-width="1.2" stroke-linecap="round" opacity="${o}">` +
    [0, 60, 120].map(a => `<line x1="${-r}" y1="0" x2="${r}" y2="0" transform="rotate(${a})"/>`).join("") + `</g>`
  return `<svg class="hw-xflakes" viewBox="0 0 522 120" preserveAspectRatio="none" aria-hidden="true">` +
    flake(300, 24, 6, .45) + flake(352, 78, 4, .35) + flake(250, 96, 3.5, .3) + flake(205, 30, 3, .3) + `</svg>`
})()
// A little forest above the footer: decorated trees with stars, plain
// snowy pines behind, all on a snow drift. No houses.
const XMAS_FOREST = (() => {
  const tiers = (x, base, h, w, c1, c2) => { let p = ""
    for(let i = 0; i < 4; i++){ const ty = base - h + i * h * .2, by = ty + h * .36, hw = w * (.3 + i * .18)
      p += `<path d="M${x} ${ty} Q${x + hw * .5} ${by - h * .1} ${x + hw} ${by} Q${x} ${by - h * .06} ${x - hw} ${by} Q${x - hw * .5} ${by - h * .1} ${x} ${ty}Z" fill="${i % 2 ? c2 : c1}"/>` }
    return p }
  const snowPine = (x, h) => { const b = 78
    return `<rect x="${x - 2}" y="${b - 4}" width="4" height="6" fill="#3a2a1e"/>` + tiers(x, b, h, h * .7, "#1b4a31", "#163f2a") +
      `<path d="M${x} ${b - h} l${h * .1} ${h * .1} q${-h * .1} ${-h * .03} ${-h * .2} 0z" fill="#e9eef0" opacity=".9"/>` }
  const star = (x, y, r) => { let d = ""
    for(let i = 0; i < 10; i++){ const a = Math.PI / 5 * i - Math.PI / 2, rr = i % 2 ? r * .45 : r; d += `${i ? "L" : "M"}${(x + rr * Math.cos(a)).toFixed(1)} ${(y + rr * Math.sin(a)).toFixed(1)} ` }
    return `<circle cx="${x}" cy="${y}" r="${r * 2.4}" fill="url(#xg4)" opacity=".7"/><path d="${d}Z" fill="#f6d36b" stroke="#c8943e" stroke-width=".6"/>` }
  const decoTree = (x, h) => { const b = 80, w = h * .74
    let p = `<rect x="${x - 3}" y="${b - 5}" width="6" height="7" fill="#4a2e1c"/>` + tiers(x, b, h, w, "#2f8a5c", "#21734a")
    // a gold garland swag and baubles
    for(let i = 1; i < 4; i++){ const y = b - h + i * h * .22, hw = w * (.18 + i * .16)
      p += `<path d="M${x - hw} ${y} Q${x} ${y + h * .1} ${x + hw} ${y - h * .03}" stroke="#e5b866" stroke-width="1.4" fill="none" opacity=".9"/>` }
    const balls = [[-.18, .42, "#d6453a"], [.2, .5, "#f6d36b"], [-.05, .64, "#7fb7ff"], [.3, .74, "#d6453a"], [-.32, .8, "#f6d36b"], [.08, .86, "#ff9b8c"]]
    balls.forEach(([dx, dy, c]) => { p += `<circle cx="${(x + dx * w).toFixed(1)}" cy="${(b - h + dy * h).toFixed(1)}" r="${(h * .045).toFixed(1)}" fill="${c}"/>` })
    return p + star(x, b - h - 2, h * .085) }
  return `<svg class="hw-xforest" viewBox="0 0 522 92" preserveAspectRatio="xMidYMax meet" aria-hidden="true"><defs>${xGlowDefs}</defs>` +
    `<path d="M0 66 Q100 52 220 62 T430 58 T522 62 V92 H0Z" fill="#1a3828"/>` +
    snowPine(24, 40) + snowPine(120, 48) + snowPine(214, 36) + snowPine(318, 46) + snowPine(410, 40) + snowPine(500, 50) +
    decoTree(66, 62) + decoTree(170, 50) + decoTree(268, 70) + decoTree(366, 54) + decoTree(458, 64) +
    `<linearGradient id="xsnow" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#eef3f4"/><stop offset=".55" stop-color="#eef3f4" stop-opacity=".55"/><stop offset="1" stop-color="#eef3f4" stop-opacity="0"/></linearGradient>` +
    `<path d="M0 79 Q120 69 260 77 T522 75 V92 H0Z" fill="url(#xsnow)"/><path d="M0 79 Q120 69 260 77 T522 75" fill="none" stroke="#fff" stroke-width="1.5" opacity=".8"/></svg>`
})()
// Greenery, a poinsettia and a bell tucked into both bottom corners
const XMAS_BOTTOM = (() => {
  const corner = cls => `<svg class="${cls}" viewBox="0 0 132 72" aria-hidden="true"><defs>${xGold("xgb" + cls)}</defs>` +
    xNeedles(0, 66, -28, 70) + xNeedles(0, 70, -8, 84) + xNeedles(4, 72, -50, 50) +
    xHolly(40, 56, -40) + xHolly(40, 56, 30) + xPoinsettia(30, 52, 1.05) + xBerries(52, 52) +
    xBell(70, 34, -12, "xgb" + cls) + xBow(70, 32) + `</svg>`
  return `<div class="hw-xbottom">${corner("l")}<span style="position:absolute;right:0;bottom:0;transform:scaleX(-1);width:132px;height:72px">${corner("r").replace('class="r"', 'class="r" style="right:auto;left:0"')}</span></div>`
})()

// A row's lines, each in its own style and size. Neighbouring pills
// share one wrapping row; every other style is a line of its own.
function linesHTML(r, c){
  if(!r.lines.length) return ""
  const out = []
  for(const l of r.lines){
    const fs = `font-size:${LINE_SIZES[l.size] || LINE_SIZES.m}px`
    if(l.style === "pills"){
      const chip = `<span class="hw-chip" style="${fs}">${esc(l.text)}</span>`
      if(out.at(-1)?.pills) out.at(-1).html.push(chip)
      else out.push({ pills: true, html: [chip] })
      continue
    }
    out.push({ html: [l.style === "big"
      ? `<div class="hw-lg" style="${fs};background:${c}1a;color:${c}">${esc(l.text)}</div>`
      : `<div class="hw-${l.style === "bullets" ? "bul" : "plain"}" style="${fs}">${esc(l.text)}</div>`] })
  }
  return `<div class="hw-lines" style="--c:${c}">${out.map(g => g.pills ? `<div class="hw-pills">${g.html.join("")}</div>` : g.html[0]).join("")}</div>`
}

// One numbered row: the main list and the footer reminders both paint with it
const pillHTML = p => p ? `<span class="hw-pill" style="background:${PILL[p.tone][0]};color:${PILL[p.tone][1]}">${esc(p.label)}</span>` : ""
const colorOf = c => /^#[0-9a-f]{6}$/i.test(c || "") ? c : "#64748b"
function rowHTML(r){ return  `<div class="hw-row"${r.id ? ` data-tid="${esc(r.id)}"` : ""}>
      <div class="hw-strip" style="background:${colorOf(r.color)}"></div>
      <div class="hw-main">
        <div class="hw-head">
          <div class="hw-subj" style="color:#0f1d3a"><span class="hw-num">${r.n}.</span><span style="color:${colorOf(r.color)};display:contents">${iconHTML(r.icon)}</span><span class="hw-subj-t">${esc(r.subject || "")}</span></div>
          ${pillHTML(r.pill)}
        </div>
        ${r.code || r.teacher || sendLabel(r.send) ? `<div class="hw-meta">${r.code ? `<span class="hw-code" style="background:${colorOf(r.color)}1a;color:${colorOf(r.color)}">${esc(r.code)}</span>` : ""}${r.teacher ? `<span>${ICO.user}${esc(r.teacher)}</span>` : ""}${sendLabel(r.send) ? `<span class="hw-send">${SEND_ICO}${esc(sendLabel(r.send))}</span>` : ""}</div>` : ""}
        ${linesHTML(r, colorOf(r.color))}
        ${(r.photos || []).length ? `<div class="hw-photos">${r.photos.map(ph =>
          `<img class="hw-photo" src="${esc(ph.src)}" alt="" style="width:calc(${Math.min(100, Math.max(10, Number(ph.size) || 100))}% - 4px)">`).join("")}</div>` : ""}
      </div>
    </div>` }

// A split card's two lists as a toggle; the side this card shows is lit.
// It's a picture of a toggle — the card is an image, nothing to tap.
function tabsHTML(p){
  if(!p?.tabs) return ""
  return `<div class="hw-tabs">${p.tabs.map((t, i) => `<div class="hw-tab${i === p.n - 1 ? " on" : ""}">
      ${iconHTML(t.icon)}<span class="hw-tab-l">${esc(t.label)}</span><span class="hw-tab-n">${t.count}</span></div>`).join("")}</div>`
}

export function hwCardHTML(m){
  const xmas = m.season === "xmas"
  const sections = m.sections.map(s => `<div class="hw-sec">
      ${s.title ? `<div class="hw-sec-head">${iconHTML(s.icon)}<span>${esc(s.title)}</span></div>` : ""}
      ${s.rows.map(rowHTML).join("")}
    </div>`).join("")
  const inner = `
    <img class="hw-banner" src="img/hw-banner.png" alt="การบ้านประจำวัน HOMEWORK">
    ${xmas ? XMAS_CORNERS + xmasLights() : ""}
    <div class="hw-date">
      ${xmas ? XMAS_FLAKES + XMAS_BELLS : ""}
      <div class="hw-wd">${xmas ? XMAS_HAT : ""}วัน${esc(m.weekday)}</div>
      <div class="hw-big">${esc(thaiDate(m.date))}</div>
      ${m.name ? `<div class="hw-name">${ICO.user}<span>${esc(m.name)}</span></div>` : ""}
    </div>
    <div class="hw-list">
      ${tabsHTML(m.page)}
      ${sections || `<div class="hw-empty"><span class="hw-ico">${svg(`<circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.8 2.8L16.5 9.5"/>`)}</span>ไม่มีการบ้านวันนี้</div>`}
      ${m.more > 0 ? `<div class="hw-more">+${m.more} รายการ</div>` : ""}
    </div>
    ${xmas ? XMAS_FOREST : ""}
    ${footerHTML(m.footer)}
    ${xmas ? XMAS_BOTTOM : ""}`
  return xmas
    ? `<div class="hw xmas"><div class="hw-in">${inner}</div></div>`
    : `<div class="hw">${inner}</div>`
}

// Footer: "due tomorrow" reminders on the left 60%, the TAS QR on the right 40%
function footerHTML(f){
  if(!f) return `<div class="hw-foot"></div>`
  const rem = f.reminders.length ? `<div class="hw-sec hw-rem">
      <div class="hw-sec-head"><span class="hw-ico">${ICO.bell}</span><span>${esc(f.title || "Due tomorrow")}</span></div>
      ${f.reminders.map(rowHTML).join("")}
      ${f.moreReminders > 0 ? `<div class="hw-rem-more">+${f.moreReminders} more on the calendar</div>` : ""}
    </div>` : ""
  const qr = f.qr ? `<div class="hw-qr">
      <div class="hw-qr-code">${f.qr.svg}</div>
      <div class="hw-qr-t">${ICO.scan}Scan to view</div>
      <div class="hw-qr-d">This day's homework<br>report on TAS</div>
      ${f.qr.url ? `<div class="hw-qr-u">${esc(f.qr.url.replace(/^https?:\/\/|\/.*$/g, ""))}</div>` : ""}
    </div>` : ""
  // Nothing due tomorrow: a slim strip, words left and the QR right
  if(!rem && f.qr) return `<div class="hw-ft-solo">
      <div class="hw-solo-txt">
        <div class="hw-qr-t">${ICO.scan}Scan to view</div>
        <div class="hw-qr-d">This day's homework report, live on TAS</div>
        ${f.qr.url ? `<div class="hw-qr-u">${esc(f.qr.url.replace(/^https?:\/\/|\/.*$/g, ""))}</div>` : ""}
      </div>
      <div class="hw-qr-code">${f.qr.svg}</div>
    </div>`
  return `<div class="hw-ft${qr ? "" : " hw-ft-noqr"}">${rem}${qr}</div>`
}

export function mountHwCard(container, model){
  const doc = container.ownerDocument || document
  if(!doc.getElementById("tasHwStyles")){
    const el = doc.createElement("style"); el.id = "tasHwStyles"; el.textContent = HW_CSS + HW_XMAS_CSS; doc.head.appendChild(el)
  }
  container.innerHTML = hwCardHTML(model)
  return container.firstElementChild
}

/* Font-safe export. The first html-to-image pass on a page often comes out
   in a fallback face — Kanit and the banner aren't decoded yet when it
   clones the node. So: wait for the fonts and every image in the card,
   run one throwaway pass, then the real one. toBlob is passed in so this
   file stays importable without a bundler. */
let warmed = false
export async function exportHwCard(node, toBlob){
  const fonts = node.ownerDocument.fonts
  if(fonts){
    await Promise.all(["400 16px Kanit", "500 16px Kanit", "600 16px Kanit"].map(f => fonts.load(f, "กขค").catch(() => {})))
    await fonts.ready
  }
  await Promise.all([...node.querySelectorAll("img")].map(i => i.decode ? i.decode().catch(() => {}) : null))
  const fontEmbedCSS = await embeddedFontCSS()
  // 3× = a 1620 px PNG: crisp text even after LINE/Discord recompress it
  // The Christmas card's frame is red tartan to its rounded edge
  const bg = node.classList.contains("xmas") ? "#a81e16" : "#f6f8fb"
  const opts = { pixelRatio: 3, backgroundColor: bg, ...(fontEmbedCSS ? { fontEmbedCSS } : { skipFonts: true }) }
  if(!warmed){ await toBlob(node, opts).catch(() => {}); warmed = true }
  const blob = await toBlob(node, opts)
  if(!blob) throw new Error("empty card image")
  return blob
}
