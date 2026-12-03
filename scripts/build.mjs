// Generates public/index.html and public/<country>/index.html from content/*.json
import fs from "node:fs/promises";
import path from "node:path";
import { existsSync, readFileSync } from "node:fs";
import sharp from "sharp";
import opentype from "opentype.js";
import { volumeMap, regionMap } from "./map.mjs";
import { foldout } from "./foldout.mjs";
import { cfg, HI, loadCountries, esc, pad, ORIG, vivid, md, spotifyEmbed, youtubeEmbed } from "./lib.mjs";

const dev = process.argv.includes("--dev");
const countries = (await loadCountries()).filter(c => c.photos.length);
// two shelves: numbered Issues (the Nikon) and Back Issues (phone-era trips)
const V = (process.env.VERCEL_GIT_COMMIT_SHA || String(Date.now())).slice(0, 8); // cache-buster for css/js
const isBack = c => c.series === "back";
// Nikon volumes are lettered (1 → A); back issues go by the month of the trip ("2023-03" → Mar 2023)
const vol = n => { let s = ""; for (n = Math.max(1, n); n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; };
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthOf = c => { const m = /^(\d{4})-(\d{2})/.exec(c.month || ""); return m ? `${MON[+m[2] - 1]} ${m[1]}` : ""; };
const short = c => isBack(c) ? (monthOf(c) || `B${pad(c.issue)}`) : `${U("vol", "Vol.")} ${vol(c.issue)}`;
const label = c => isBack(c) ? `Back Issue · ${monthOf(c) || `B${pad(c.issue)}`}` : `${U("volume", "Volume")} ${vol(c.issue)}`;
const isFood = c => c.series === "food", food0 = countries.find(isFood) || { slug: "food", name: "Foods from Around the World", folder: "Foods from Around the World", photos: [] };
const roundish = n => n >= 20 ? Math.floor(n / 10) * 10 + "+" : n; // a growing count, never a precise one: 135 → "130+"
const food = { ...food0, photos: food0.photos.filter(p => p.reviewed && !p.dup) }; // a dish appears once it's identified: never a filename as a title
const mainIssues = countries.filter(c => !isBack(c) && !isFood(c)), backIssues = countries.filter(isBack).sort((a, b) => (a.month || "").localeCompare(b.month || "") || a.issue - b.issue);

// ---------- static assets ----------
await fs.mkdir("public/assets/vendor", { recursive: true });
await fs.copyFile("node_modules/exifr/dist/lite.umd.js", "public/assets/vendor/exifr.js");
if (dev && !existsSync("public/_originals")) await fs.symlink(path.resolve(ORIG), "public/_originals", "dir");

// ---------- helpers ----------
const uniq = a => [...new Set(a.filter(Boolean))];
const area = p => (p.location || "").split(",").at(-1).trim();
const areaHi = (c, a) => { const p = c.photos.find(q => area(q) === a), h = p && hp_(c, p).location; return h ? h.split(",").at(-1).trim() : ""; };
const src = (c, p, w) => `/img/${c.slug}/${p.id}${p.v ? "-" + p.v : ""}-${w}.${p.ext || "webp"}`;
const srcset = (c, p) => p.widths.map(w => `${src(c, p, w)} ${w}w`).join(", ");
const largest = (c, p) => src(c, p, p.widths.at(-1));
const fullUrl = (c, p) => dev ? `/_originals/${encodeURIComponent(c.folder)}/${encodeURIComponent(p.file)}`
  : cfg.fullResBase ? cfg.fullResBase.replace(/\/?$/, "/") + encodeURIComponent(c.folder) + "/" + encodeURIComponent(p.file) : "";
// per-photo settings only; body/lens shown once per issue unless a frame used different kit
let KIT = { camera: "", lens: "" };
const mostCommon = a => { const m = new Map(); a.filter(Boolean).forEach(v => m.set(v, (m.get(v) || 0) + 1)); return [...m].sort((x, y) => y[1] - x[1])[0]?.[0] || ""; };
const isPhone = p => p.device === "phone";
// ---------- Hindi: every visible string is rendered twice, CSS shows one (html[data-lang]) ----------
const L = (en, hi) => hi && hi !== en ? `<span class="l-en">${en}</span><span class="l-hi" lang="hi">${hi}</span>` : en;
const LB = (en, hi) => hi && hi !== en ? `<div class="l-en">${en}</div><div class="l-hi" lang="hi">${hi}</div>` : en;
const U = (k, en) => L(en, HI.ui[k]);
const hp_ = (c, p) => HI.photos[`${c.slug}/${p.id}`] || {};
const PT = (c, p, f) => L(esc(p[f] || ""), hp_(c, p)[f] && esc(hp_(c, p)[f]));
const CT = (c, f) => L(esc(c[f] || ""), HI.countries[c.slug]?.[f] && esc(HI.countries[c.slug][f]));
const SITE = k => HI.site[k];
const RAW = "Untouched · straight off the camera roll";
const devTag = p => isPhone(p) ? `<span class="dev">${p.camera ? `${esc(p.camera)} · ` : "Phone · "}untouched · camera roll</span>` : "";
const phoneLine = p => isPhone(p) ? `${p.camera || "Phone"} · ${RAW}` : "";
const tech = p => [!isPhone(p) && p.camera !== KIT.camera && p.camera, !isPhone(p) && p.lens !== KIT.lens && p.lens, p.focal, p.aperture, p.shutter, p.iso && `ISO ${p.iso}`].filter(Boolean).join("  ·  ");
const ar = p => p.w / p.h;
const abs = u => (cfg.siteUrl || "").replace(/\/$/, "") + u;
await fs.mkdir("public/og", { recursive: true });
// link previews are generated magazine covers: the photo inside a yellow border, masthead, Volume sticker, the title in Anton.
// Text is drawn as vector paths (opentype.js + the bundled OFL Anton), so the build machine needs no fonts installed.
const ANTON = opentype.parse(readFileSync("assets-src/Anton-Regular.ttf").buffer);
const tpath = (t, x, y, size) => ANTON.getPath(t, x, y, size).toPathData(1);
const twidth = (t, size) => ANTON.getAdvanceWidth(t, size);
async function ogCard(c, p, name, kicker = `VOLUME ${vol(c.issue)}`, title = c.name) {
  const from = "public" + src(c, p, p.widths[Math.min(1, p.widths.length - 1)]);
  try {
    const W = 1200, H = 630, B = 18, T = title.toUpperCase(), K = kicker.toUpperCase();
    const ts = Math.min(200, (W - 2 * B - 110) / twidth(T, 1)), kx = 58, ky = H - B - 40 - ts * 0.86;
    const ks = 34, kw = twidth(K, ks) + 36, ms = 44, mw = twidth("INDIVIDUAL GEOGRAPHIC", ms) + 96;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset=".45" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></linearGradient></defs>
<rect width="${W}" height="${H}" fill="url(#g)"/>
<rect x="${B / 2}" y="${B / 2}" width="${W - B}" height="${H - B}" fill="none" stroke="#F4EF32" stroke-width="${B}"/>
<g transform="translate(${B + 22} ${B + 18}) rotate(-2)"><rect width="${mw}" height="74" fill="#F4EF32" stroke="#111" stroke-width="4"/>
<path d="M44 14H22v46h22" fill="none" stroke="#111" stroke-width="7"/><path d="${tpath("INDIVIDUAL GEOGRAPHIC", 62, 56, ms)}" fill="#111"/></g>
<g transform="translate(${kx - 10} ${ky - 62}) rotate(-4)"><rect width="${kw}" height="54" fill="#F04424" stroke="#111" stroke-width="4"/><path d="${tpath(K, 18, 43, ks)}" fill="#111"/></g>
<g transform="rotate(-3 ${kx} ${H - B - 40})">
<path d="${tpath(T, kx + 11, H - B - 29, ts)}" fill="#111"/><path d="${tpath(T, kx + 7, H - B - 33, ts)}" fill="#F4EF32"/>
<path d="${tpath(T, kx, H - B - 40, ts)}" fill="#F5228D" stroke="#111" stroke-width="4" paint-order="stroke"/></g>
</svg>`;
    await sharp(from).resize(W, H, { fit: "cover", position: "attention" }).composite([{ input: Buffer.from(svg) }]).jpeg({ quality: 84 }).toFile(`public/og/${name}.jpg`);
    return `/og/${name}.jpg`;
  } catch (e) { console.warn("og", name, e.message); return src(c, p, p.widths[Math.min(1, p.widths.length - 1)]); }
}
// 90s colour: every band takes a saturated colour pulled from its photo; greys fall back to a bold palette
const BOLD = ["#C8102E", "#0047AB", "#00875A", "#E2561B", "#6B1FA8", "#C2185B", "#00798C"];
const sat = hex => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)); const mx = Math.max(r, g, b), mn = Math.min(r, g, b); return mx ? (mx - mn) / mx : 0; };
// ---------- Side A / Side B: photos first, a wink at cassettes. The words stay photographic (frames, contact sheet). ----------
const SIDES = [["a", "Side A", "Bangers", "धमाकेदार"], ["b", "Side B", "Slow Jams", "धीमी धुन"], ["c", "Side C", "Creature Feature", "जीव-जंतु"], ["hidden", "Hidden Frame", "", "छुपा फ़्रेम"]];
const sideOf = p => SIDES.some(([k]) => k === p.side) ? p.side : "a";
const sideName = k => { const [, en, nick, hi] = SIDES.find(x => x[0] === k); return k === "hidden" ? L(en, hi) : `${L(en, en.replace("Side", "साइड"))} <em>${L(nick, hi)}</em>`; };
const sideBand = (k, c, n) => k === "a" ? `<div class="side-h s-a" id="side-a"><p><b>${sideName("a")}</b><span>${n} ${U("frames", "frames")}</span></p></div>`
  : k === "b" ? `<div class="side-h s-b" id="side-b"><p class="flip">⏏ ${U("flip", "Flip the tape")}</p><p><b>${sideName("b")}</b><span>${n} ${U("frames", "frames")}</span></p></div>`
  : k === "c" ? `<div class="side-h s-c" id="side-c"><p class="flip">⏏ ${U("bonus_side", "Bonus side. Tapes don't have one. This one does.")}</p><p><b>${sideName("c")}</b><span>${n} ${U("frames", "frames")}</span></p></div>`
  : `<div class="side-h s-x"><p class="hush">· · · ${U("silence", "silence")} · · ·</p><p><b>${sideName("hidden")}</b><span>${U("hidden_s", "you stayed till the end. respect.")}</span></p></div>`;
// the contact sheet: every frame in the Volume, by side. base = "" on the Volume itself, "/slug" from the homepage
const jcard = (c, ps, base) => {
  let n = 0;
  const list = SIDES.filter(([k]) => k !== "hidden").map(([k]) => { const xs = ps.filter(p => sideOf(p) === k); return xs.length ? `<div class="jc-side"><h3>${sideName(k)}</h3><ol>${xs.map(p => `<li><a href="${base}#${esc(p.id)}"><span>${pad(++n)}</span><b>${PT(c, p, "title")}</b><i>${esc(p.shutter || "")}</i></a></li>`).join("")}</ol></div>` : ""; }).join("");
  const hid = ps.some(p => sideOf(p) === "hidden");
  return `<div class="jcard"><p class="jc-h"><span>${label(c)} · ${CT(c, "name")}</span><span>${ps.length} ${U("frames", "frames")}</span></p><details open><summary>${U("contact_sheet", "Contact sheet")}</summary>${list}</details>${hid ? `<p class="jc-x">+ ${L("a hidden frame", "एक छुपा फ़्रेम")} · ${L("no spoilers", "राज़ है")}</p>` : ""}</div>`;
};
// a Volume's running order: cover first, then Side A, Side B, the hidden frame. Phone frames never play in a Volume.
const tapeOrder = c => {
  const cam = c.photos.filter(p => !isPhone(p)), ps = cam.length ? cam : c.photos, cover = ps.find(p => p.cover) || ps[0];
  return [cover, ...SIDES.flatMap(([k]) => ps.filter(p => p !== cover && sideOf(p) === k))];
};
// a little cassette in the corner of every Volume: reels turn as you scroll, the label shows the side you're on.
// Sound is off until you ask for it (one synthesised clunk per side change; no audio files).
const reel = x => `<g class="reel" style="transform-origin:${x}px 38px"><circle cx="${x}" cy="38" r="13" fill="#F7F3E9" stroke="#111" stroke-width="3"/><path d="M${x} 27v22M${x - 9.5} 32.5l19 11M${x - 9.5} 43.5l19-11" stroke="#111" stroke-width="3"/><circle cx="${x}" cy="38" r="4" fill="#111"/></g>`;
const DECK = `<div class="deck"><svg viewBox="0 0 140 86" aria-hidden="true"><rect x="2" y="2" width="136" height="82" rx="8" fill="#111"/><rect x="12" y="10" width="116" height="20" fill="#F4EF32"/><text class="deck-side" x="20" y="25" font-family="Anton,Impact,sans-serif" font-size="15" fill="#111">SIDE A</text><rect x="26" y="26" width="88" height="24" rx="12" fill="#2a2a2a"/>${reel(44)}${reel(96)}<path d="M30 84l8-14h64l8 14" fill="#2a2a2a"/></svg><button type="button" class="deck-snd" aria-pressed="false">${L("Sound off", "आवाज़ बंद")}</button></div>`;
const bgOf = (p, i) => p.color && sat(p.color) > 0.22 ? vivid(p.color, 0.37, 0.8) : BOLD[i % BOLD.length];

function pic(c, p, sizes, eager = false) {
  return `<div class="ph" data-id="${esc(p.id)}" style="--ar:${ar(p).toFixed(4)};--lq:url(${p.lqip})">
  <img src="${src(c, p, p.widths[Math.min(1, p.widths.length - 1)])}" srcset="${srcset(c, p)}" sizes="${sizes}" width="${p.w}" height="${p.h}"
   alt="${esc(p.title)}${p.location ? `, ${esc(p.location)}` : ""}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async"></div>`;
}

const LOGO = `<svg class="mark" viewBox="0 0 30 40" aria-hidden="true"><path d="M17 3H3v34h14" fill="none" stroke="currentColor" stroke-width="5"/></svg>`;

const head = ({ title, desc, og }) => `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><script>document.documentElement.classList.add("js");try{if(localStorage.getItem("ig-lang")==="hi")document.documentElement.dataset.lang="hi"}catch(e){}</script>
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="build" content="${process.env.VERCEL_GIT_COMMIT_SHA || "dev"}">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}">
<meta property="og:type" content="article"><meta property="og:site_name" content="${esc(cfg.siteName)}">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">${og ? `<meta property="og:image" content="${abs(og)}"><meta name="twitter:card" content="summary_large_image">` : ""}
<link rel="icon" href="data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 40"><path d="M17 3H3v34h14" fill="none" stroke="#F4EF32" stroke-width="5"/></svg>')}">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@700&family=IBM+Plex+Mono:wght@400;500&family=Libre+Franklin:wght@400;500;700&family=Newsreader:ital,opsz,wght@1,6..72,400;1,6..72,500&family=Oswald:wght@500;600;700&family=Teko:wght@500;600&family=Hind:wght@400;500;600&family=Tiro+Devanagari+Hindi:ital@0;1&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/site.css?v=${V}"><link rel="stylesheet" href="/assets/issue.css?v=${V}">
</head>`;

const MASCOT = `<svg class="masc" viewBox="0 0 120 104" aria-hidden="true">
  <rect x="34" y="6" width="22" height="14" rx="3" fill="#F04424" stroke="#111" stroke-width="4"/>
  <rect x="6" y="16" width="108" height="78" rx="16" fill="#F4EF32" stroke="#111" stroke-width="5"/>
  <rect x="84" y="24" width="18" height="10" rx="3" fill="#fff" stroke="#111" stroke-width="3"/>
  <circle cx="60" cy="56" r="30" fill="#164BFF" stroke="#111" stroke-width="5"/>
  <circle cx="60" cy="56" r="21" fill="#fff" stroke="#111" stroke-width="3"/>
  <circle class="eye" cx="52" cy="50" r="4" fill="#111"/><circle class="eye" cx="68" cy="50" r="4" fill="#111"/>
  <path class="mous" d="M60 60c-6-6-16-6-22 1c5 0 9 3 12 5c4 2 8 1 10-3c2 4 6 5 10 3c3-2 7-5 12-5c-6-7-16-7-22-1z" fill="#111"/>
  <path d="M53 68q7 6 14 0" fill="none" stroke="#111" stroke-width="3" stroke-linecap="round"/>
  <circle cx="24" cy="30" r="4" fill="#F5228D"/>
</svg>`;
const toggle = `<button type="button" class="lang-t" aria-label="हिंदी / English">${MASCOT}<span class="bub"><span class="l-en" lang="hi">${esc(HI.ui.toggle_to_hi || "हिंदी")}</span><span class="l-hi" lang="en">${esc(HI.ui.toggle_to_en || "English")}</span></span></button>`;
const IG = cfg.instagram ? `<a class="ig" href="https://www.instagram.com/${esc(cfg.instagram.replace(/^@/, ""))}/" target="_blank" rel="me noopener" aria-label="Instagram @${esc(cfg.instagram.replace(/^@/, ""))}"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="4.2" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="17.4" cy="6.6" r="1.3" fill="currentColor"/></svg><span>@${esc(cfg.instagram.replace(/^@/, ""))}</span></a>` : "";
const topbar = (right = "") => `<nav class="top"><a href="/" class="brand">${LOGO}<span>${esc(cfg.siteName)}</span></a><span class="right">${right}${IG}</span></nav>`;
const DEVELOPED = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kolkata" }).format(new Date()) + " IST";
const foot = `<footer class="foot"><span>${U("foot_by", `${esc(cfg.siteName)} by ${esc(cfg.author || "")}`)}</span>${IG}<span>${L(esc(cfg.tagline), SITE("tagline"))}</span><span class="copy">© 2023–${new Date().getFullYear()} ${esc(cfg.author || "")} · ${U("copy", "Every photograph here was shot by R., on purpose. All rights reserved. Ask before you lift one.")}</span><a class="ver" href="/#ab-record">${U("version", "Version")} ${esc(String(cfg.version || "1.0"))} — ${U("foot_ver", "officially official")} ▸</a><span class="dev">${U("last_dev", "Last developed")} ${DEVELOPED}</span><button type="button" class="safelight" aria-pressed="false">${U("safelight", "Safelight")} <i></i></button><span class="best">${U("best_viewed", "Best viewed on high-end iPhones (15 series and up) and high-resolution, vibrant screens (OLED recommended).")}</span></footer>${toggle}`;
const lightbox = () => `<div class="lb" hidden>
  <div class="lb-top"><span class="lb-n"></span><div class="lb-btns">
    <button data-a="share">${U("lb_share", "Copy link")}</button><button data-a="full">${U("lb_full", "Full resolution")}</button><button data-a="prev" aria-label="Previous">←</button><button data-a="next" aria-label="Next">→</button><button data-a="close" aria-label="Close">✕</button>
  </div></div>
  <div class="lb-stage"><span class="lb-blur"></span><img alt="" draggable="false"><span class="lb-load"></span></div>
  <div class="lb-cap"></div>
</div>`;

// ---------- country pages ----------
for (const [ci, c] of countries.entries()) {
  if (isFood(c)) continue; // the food shelf has its own page
  if (isBack(c)) { // back-issue countries live inside their month's issue; keep /slug as a pointer
    const key = c.month || "undated";
    await fs.mkdir(`public/${c.slug}`, { recursive: true });
    await fs.writeFile(`public/${c.slug}/index.html`, `<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=/back/${key}#${c.slug}"><link rel="canonical" href="/back/${key}#${c.slug}"><a href="/back/${key}#${c.slug}">${esc(c.name)}</a>`);
    continue;
  }
  const ordered = tapeOrder(c);
  KIT = { camera: mostCommon(ordered.map(p => p.camera)), lens: mostCommon(ordered.map(p => p.lens)) };
  const [cover, ...rest] = ordered;
  const numOf = new Map(ordered.map((p, i) => [p.id, i + 1]));
  const frames = ordered.length;

  const feat = (p) => { // V2.0 feature treatments: a = field report, b = flipped halftone, c = colour block + settings strip
    const n = numOf.get(p.id), fol = `${short(c)} · ${U("frame", "Frame")} ${pad(n)}/${pad(frames)}`, t = tech(p);
    return `<figure class="tile feature f-${p.feature}" id="${esc(p.id)}" style="--ar:${ar(p).toFixed(4)}" data-ar="${ar(p).toFixed(4)}" data-bg="${bgOf(p, n)}">
  <div class="fph">${pic(c, p, "(min-width:768px) 67vw, 100vw")}<i class="crop tl"></i><i class="crop tr"></i><i class="crop bl"></i><i class="crop br"></i></div>
  <figcaption>
    <span class="ftab">${fol}</span>
    ${p.feature === "a" ? `<span class="fstamp">${U("field_report", "Field<br>Report")}</span>` : ""}
    ${p.feature === "c" ? `<span class="reg" aria-hidden="true">⊕</span>` : ""}
    <h3>${PT(c, p, "title")}</h3>
    ${p.caption ? `<p class="sub">${PT(c, p, "caption")}</p>` : ""}
    <hr>
    ${p.location ? `<p class="fwhere"><b>${p.feature === "a" ? U("field_note", "Field note") : U("location", "Location")}</b><span>◉ ${PT(c, p, "location")}</span></p>` : ""}
    ${devTag(p) ? `<p class="fwhere">${devTag(p)}</p>` : ""}
    ${t ? `<p class="fstrip">${t.split("  ·  ").map(x => `<span>${esc(x)}</span>`).join("")}</p>` : ""}
    <span class="folio">P.${pad(n * 2 + 2)}</span>
  </figcaption>
</figure>`; };
  const tileOf = (p, k) => p.feature ? feat(p) : `<figure class="tile${p.hero ? " hero" : ""}" id="${esc(p.id)}" style="--ar:${ar(p).toFixed(4)}" data-ar="${ar(p).toFixed(4)}" data-bg="${bgOf(p, k + 1)}">
  ${pic(c, p, "100vw")}
  <figcaption><h3>${PT(c, p, "title")}</h3>${p.caption ? `<p class="sub">${PT(c, p, "caption")}</p>` : ""}<p class="meta">${p.location ? `<span class="where">${PT(c, p, "location")}</span>` : ""}${devTag(p)}${tech(p) ? `<span class="tech">${esc(tech(p))}</span>` : ""}</p></figcaption>
</figure>`;
  const story = SIDES.map(([k]) => { const ps = rest.map((p, i) => [p, i]).filter(([p]) => sideOf(p) === k); return ps.length ? sideBand(k, c, ps.length + (k === sideOf(cover) ? 1 : 0)) + ps.map(([p, i]) => tileOf(p, i)).join("\n") : ""; }).join("\n");
  const shelf = isBack(c) ? backIssues : mainIssues, next = shelf[(shelf.indexOf(c) + 1) % shelf.length];
  const data = ordered.map(p => ({ id: p.id, n: numOf.get(p.id), lq: p.lqip, title: p.title, caption: p.caption, location: p.location, hi: hp_(c, p), tech: [phoneLine(p), tech(p)].filter(Boolean).join("  ·  "),
    src: largest(c, p), full: fullUrl(c, p), w: p.w, h: p.h, mb: p.bytes ? +(p.bytes / 1048576).toFixed(1) : null }));

  const og = await ogCard(c, cover, c.slug);
  const html = `${head({ title: `${c.name} — ${cfg.siteName}`, desc: c.intro || `Photographs from ${c.name}`, og })}
<body>
${topbar(`${label(c)} &nbsp;·&nbsp; ${CT(c, "name")}`)}

<header class="cover" id="${esc(cover.id)}" style="--bg:${bgOf(cover, 0)};--car:${ar(cover).toFixed(4)}">
  <div class="cv-main">
    <div class="frame" style="--ar:${ar(cover).toFixed(4)};view-transition-name:vt-ph-${c.slug}">${pic(c, cover, "(min-width: 900px) 55vw, 100vw", true)}</div>
    <div class="cv-cap"><h3>${PT(c, cover, "title")}</h3>${cover.caption ? `<p class="sub">${PT(c, cover, "caption")}</p>` : ""}${cover.location ? `<p class="meta"><span class="loc">${PT(c, cover, "location")}</span></p>` : ""}</div>
  </div>
  <div class="cv-side">
    <p class="issue">${label(c)}${isBack(c) ? ` <span class="era">Phone era</span>` : ""}</p>
    <h1 class="cname" style="view-transition-name:vt-t-${c.slug};--n:${Math.max(4,c.name.length)}">${CT(c, "name")}</h1>
    ${c.intro ? `<p class="dek">${CT(c, "intro")}</p>` : ""}
    <p class="by">${U("photos_by", `Photographs by ${esc(cfg.author || "")}`)} &nbsp;·&nbsp; ${frames} ${U("frames", "frames")}${KIT.camera ? `<br>${U("shot_on", "Shot on")} ${esc([KIT.camera, KIT.lens].filter(Boolean).join(", "))}` : ""}</p>
    ${spotifyEmbed(c.spotify) ? `<div class="sound"><p class="sound-lbl">♫ Soundtrack for this ${isBack(c) ? "back issue" : "volume"}</p><iframe src="${spotifyEmbed(c.spotify)}" width="100%" height="80" frameborder="0" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy" title="Issue soundtrack"></iframe></div>` : ""}
    ${jcard(c, ordered, "")}
  </div>
</header>
${(() => { // the fold-out map: every place in this Volume, numbered in running order
  const pl = uniq(ordered.map(area)).filter(a => a && c.map?.[a]).map(a => ({ a, p: ordered.find(q => area(q) === a && sideOf(q) !== "hidden") || ordered.find(q => area(q) === a) }));
  const svg = cfg.showMaps && volumeMap(c, pl); if (!svg) return "";
  return `<details class="foldout"><summary><b>${U("map_open", "Unfold the map")}</b><span class="fo-m">${pl.length} ${U("places_n", "places")} · ${U("map_scale", "not to scale, barely to anything")}</span></summary><div class="fo-in">${svg}<ol class="fo-key">${pl.map((x, i) => `<li><a href="#${esc(x.p.id)}"><span class="fk-n">${i + 1}</span>${L(esc(x.a), esc(areaHi(c, x.a)))}</a></li>`).join("")}</ol></div></details>`;
})()}

<main class="essay">
${story}
</main>
${DECK}

<a class="next" href="${shelf.length > 1 ? `/${next.slug}` : "/"}">${LOGO}<span><small>${shelf.length > 1 ? `${U("next", "Next")} — ${label(next)}` : U("back_all", "Back to all issues")}</small><b>${shelf.length > 1 ? CT(next, "name") : esc(cfg.siteName)}</b></span></a>
${foot}
${lightbox()}
<script type="application/json" id="data">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>
<script src="/assets/site.js?v=${V}" defer></script>
</body></html>`;
  await fs.mkdir(`public/${c.slug}`, { recursive: true });
  await fs.writeFile(`public/${c.slug}/index.html`, html);
}

// ---------- back issues: one magazine per month of travel, every country a short "toastie" (max 10 frames) ----------
const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const monthLong = key => { const m = /^(\d{4})-(\d{2})$/.exec(key); return m ? `${MONTHS_LONG[+m[2] - 1]} ${m[1]}` : "Undated"; };
const TOAST = 10;
// a month with several countries is a digest (Reader's Digest energy); the 10-frame cap is per country
const digest = n => n <= 1 ? "Single Issue" : `${["", "", "Double", "Triple", "Quadruple", "Quintuple", "Sextuple"][n] || n + "×"} Digest`;
const byMonth = new Map();
for (const c of backIssues) { const k = c.month || "undated"; byMonth.set(k, [...(byMonth.get(k) || []), c]); }
const backMags = [...byMonth.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([key, cs]) => {
  const stories = cs.map(c => ({ c, ps: c.photos.slice(0, TOAST) }));
  const flat = stories.flatMap(s => s.ps.map(p => ({ c: s.c, p })));
  const pick = flat.find(x => x.p.cover) || flat.find(x => ar(x.p) <= 1.05) || flat[0];
  return { key, stories, cover: pick, frames: stories.reduce((n, s) => n + s.ps.length, 0) };
});
for (const [mi, m] of backMags.entries()) {
  const { c: cc, p: cp } = m.cover, all = m.stories.flatMap(s => s.ps.map(p => ({ c: s.c, p })));
  const numOf = new Map(all.map((x, i) => [x.p.id + "@" + x.c.slug, i + 1]));
  const phonesUsed = [...new Set(all.map(x => x.p.camera).filter(Boolean))];
  const data = all.map(({ c, p }, i) => ({ id: `${c.slug}--${p.id}`, n: i + 1, title: p.title, caption: p.caption, location: [p.location, c.name].filter(Boolean).join(", "),
    tech: [phoneLine(p), [p.focal, p.aperture, p.shutter, p.iso && `ISO ${p.iso}`].filter(Boolean).join("  ·  ")].filter(Boolean).join("  ·  "),
    src: largest(c, p), full: fullUrl(c, p), w: p.w, h: p.h, mb: p.bytes ? +(p.bytes / 1048576).toFixed(1) : null }));
  const bpic = (c, p, sizes, eager) => pic(c, p, sizes, eager).replace(`data-id="${esc(p.id)}"`, `data-id="${esc(c.slug)}--${esc(p.id)}"`);
  const next = backMags[(mi + 1) % backMags.length];
  const og = await ogCard(cc, cp, `back-${m.key}`, `BACK ISSUE · ${monthLong(m.key)}`, m.stories.map(x => x.c.name).join(" · "));
  const html = `${head({ title: `Back Issue · ${monthLong(m.key)} — ${cfg.siteName}`, desc: `In this issue: ${m.stories.map(s => s.c.name).join(", ")}`, og })}
<body class="backmag">
${topbar(`Back Issue &nbsp;·&nbsp; ${monthLong(m.key)} &nbsp;·&nbsp; ${digest(m.stories.length)}`)}
<header class="bm-cover">
  <div class="bm-frame" style="--car:${ar(cp).toFixed(4)}">
    ${bpic(cc, cp, "(min-width:768px) 60vw, 100vw", true)}
    <div class="bm-mast"><span class="bm-logo">${LOGO}${esc(cfg.siteName)}</span><span class="bm-date">Back Issue · ${monthLong(m.key)} · ${digest(m.stories.length)}</span></div>
    <div class="bm-lines">
      <p class="bm-in">In this issue we go to</p>
      <ul>${m.stories.map(s => `<li><a href="#${esc(s.c.slug)}"><b>${esc(s.c.name)}</b>${s.c.intro ? `<span>${esc(s.c.intro)}</span>` : ""}</a></li>`).join("")}</ul>
    </div>
    <span class="bm-price">${digest(m.stories.length)} · ${m.frames} frames · raw from the roll</span>
  </div>
  <aside class="bm-note">${cfg.backNote ? md(cfg.backNote) : ""}<p class="bm-kit">Shot on ${esc(phonesUsed.join(" & ") || "a phone")} · every frame untouched, straight off the camera roll</p></aside>
</header>
<main class="toasts">
${m.stories.map(({ c, ps }, k) => `<section class="toast t${k % 3}" id="${esc(c.slug)}">
  <div class="toast-h"><p class="tk">${pad(k + 1)} / ${pad(m.stories.length)}</p><h2>${esc(c.name)}</h2>${c.intro ? `<p class="td">${esc(c.intro)}</p>` : ""}<p class="tf">${ps.length} frame${ps.length > 1 ? "s" : ""}</p></div>
  <div class="toast-g">${ps.map(p => `<figure class="tg ${ar(p) >= 1.25 ? "wide" : ar(p) < 0.85 ? "tall" : ""}">${bpic(c, p, "(min-width:768px) 30vw, 50vw")}<figcaption><b>${esc(p.title)}</b>${p.caption ? ` ${esc(p.caption)}` : ""}${p.location ? `<span>${esc(p.location)}</span>` : ""}${devTag(p)}</figcaption></figure>`).join("")}</div>
</section>`).join("\n")}
</main>
<a class="next" href="${backMags.length > 1 ? `/back/${next.key}` : "/back"}">${LOGO}<span><small>${backMags.length > 1 ? `Next — Back Issue · ${monthLong(next.key)}` : "Back to the archive"}</small><b>${esc(backMags.length > 1 ? next.stories.map(s => s.c.name).join(" · ") : cfg.siteName)}</b></span></a>
${foot}
${lightbox()}
<script type="application/json" id="data">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>
<script src="/assets/site.js?v=${V}" defer></script>
</body></html>`;
  await fs.mkdir(`public/back/${m.key}`, { recursive: true });
  await fs.writeFile(`public/back/${m.key}/index.html`, html);
}

{ // the archive: a plain list of back issues, linked only from the bottom of About
  const list = backMags.map(m => `<li><a href="/back/${m.key}"><b>${esc(monthLong(m.key))}</b><span>${m.stories.map(s => esc(s.c.name)).join(" · ")}</span><small>${digest(m.stories.length)} · ${m.frames} frames</small></a></li>`).join("");
  await fs.mkdir("public/back", { recursive: true });
  await fs.writeFile("public/back/index.html", `${head({ title: `The archive — ${cfg.siteName}`, desc: "Phone-era back issues", og: "" })}
<body class="backmag">${topbar("The archive")}
<main class="arch"><p class="ak">Phone era · untouched, straight off the camera roll</p><h1>The archive</h1><p class="ad">Trips from before the Nikon. Filed by month, kept small, not the point.</p><ul>${list}</ul><p><a href="/">← Back to the Volumes</a></p></main>
${foot}<script src="/assets/site.js?v=${V}" defer></script></body></html>`);
}

// ---------- Foods from Around the World: the food shelf. Whatever we ate, all phone, untouched; grouped by country ----------
{
  const flat = [...food.photos].sort((a, b) => a.file.localeCompare(b.file)); // dishes first, in the order we ate them
  const hiName = n => n && (HI.ui?.[`fc_${n}`] || HI.countries?.[countries.find(x => x.name === n && !isFood(x))?.slug]?.name || n);
  const uniqD = flat.filter((p, i) => flat.findIndex(q => q.title === p.title) === i); // one card per dish; repeats live on in the record
  const data = uniqD.map((p, i) => ({ id: p.id, n: i + 1, lq: p.lqip, title: p.title, caption: p.caption, location: [p.origin && `Origin: ${p.origin}`, p.location ? `Eaten at ${[p.location, p.country].filter(Boolean).join(", ")}` : `Eaten somewhere in ${p.country || "the world"}`].filter(Boolean).join("  ·  "), hi: { ...hp_(food, p), location: [hp_(food, p).origin && `मूल: ${hp_(food, p).origin}`, `खाया: ${hp_(food, p).location || hiName(p.country) + " में कहीं"}`].filter(Boolean).join("  ·  ") }, tech: "", src: largest(food, p), full: p.crop ? "" : fullUrl(food, p), w: p.w, h: p.h, mb: p.bytes ? +(p.bytes / 1048576).toFixed(1) : null }));
  // "Had at Venue, City (Country)" or "Had somewhere in Country"
  const CANDY = [["#F4EF32", "#111"], ["#20C9C3", "#111"], ["#F5228D", "#111"], ["#F04424", "#fff"], ["#164BFF", "#fff"], ["#A5D928", "#111"]];
  const COURSES = [["starter", "Starters & Snacks", "शुरुआत और चखना"], ["main", "Mains", "मुख्य पकवान"], ["sweet", "Sweets", "मिठाइयाँ"], ["drink", "Drinks", "पेय"]];
  const hadAt = p => p.location ? L(`${esc(p.location)}${p.country && !p.location.includes(p.country) ? `, ${esc(p.country)}` : ""}`, `${hp_(food, p).location ? esc(hp_(food, p).location) : esc(p.location)}${p.country && !p.location.includes(p.country) ? `, ${esc(hiName(p.country))}` : ""}`)
    : L(`somewhere in ${esc(p.country || "the world")}`, `${esc(hiName(p.country) || "दुनिया")} में कहीं`);
  const ctryHi = n => { const c = countries.find(x => x.name === n && !isFood(x)); return c ? CT(c, "name") : L(esc(n), HI.ui?.[`fc_${n}`] && esc(HI.ui[`fc_${n}`])); };
  const html = `${head({ title: `Foods from Around the World — ${cfg.siteName}`, desc: "A culinary journey: whatever we have eaten around the world so far, shot on the phone.", og: "" })}
<body class="foodpage table">
${topbar(U("food_h", "Foods from Around the World"))}
<link href="https://fonts.googleapis.com/css2?family=Monoton&family=Neonderthaw&family=Permanent+Marker&display=swap" rel="stylesheet">
<header class="fr-sign">
  <div class="neon" role="heading" aria-level="1"><span class="n1">${U("food_eats", "Eats")}</span><span class="n2">${U("food_h", "Foods from Around the World")}</span><span class="n3"><i></i>${U("food_open", "Open late")} · ${roundish(uniqD.length)} ${U("food_served", "served")}</span></div>
  <button type="button" class="fr-hungry">${U("hungry", "I'm feeling hungry")} ▸</button>
  <details class="fr-about"><summary>${U("food_what", "What is this?")}</summary>${LB(md(cfg.foodIntro || ""), SITE("foodIntro") && md(SITE("foodIntro")))}</details>
</header>
<nav class="fr-moods" aria-label="Moods">${[["", "Everything", "सब कुछ"], ["sweet", "Sweet tooth", "मीठा"], ["savoury", "Savoury", "नमकीन"], ["spicy", "Fire", "तीखा"], ["tangy", "Sour & tangy", "खट्टा"], ["fried", "Fried & crunchy", "तला-कुरकुरा"], ["creamy", "Creamy", "मलाईदार"], ["boozy", "Boozy", "नशीला"], ["caffeinated", "Caffeinated", "कैफ़ीन"]].map(([k, en, hi]) => `<button type="button" data-mood="${k}" aria-pressed="${k ? "false" : "true"}">${L(en, hi)}</button>`).join("")}</nav>
<main class="fr-wall" id="wall">
${uniqD.map(p => { const k = [...p.id].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7), [c, t] = CANDY[k % CANDY.length];
  return `<figure class="fr-d" data-m="${(p.moods || []).join(" ")}" style="--ar:${ar(p).toFixed(3)};--c:${c};--t:${t};--r:${((k >> 4) % 7 - 3) * .6}deg"><div class="fr-in"><div class="fr-front">${pic(food, p, "(min-width:1200px) 40vw, (min-width:768px) 50vw, 100vw")}${p.origin ? `<span class="fr-stamp">${PT(food, p, "origin")}</span>` : ""}<figcaption><b>${PT(food, p, "title")}</b></figcaption></div>
<div class="fr-back" aria-hidden="true"><p class="mb-k">${U("menu", "On the plate")}</p><h3>${PT(food, p, "title")}</h3>${p.origin ? `<p class="mb-o">${U("origin", "Origin")}: ${PT(food, p, "origin")}</p>` : ""}${p.how ? `<h4>${U("how", "How it's made")}</h4><p class="mb-how">${PT(food, p, "how")}</p>` : ""}<h4>${U("story", "Beyond the plate")}</h4><p class="mb-d">${PT(food, p, "caption")}</p><p class="mb-w"><span>${U("where_ate", "Where we ate it")}</span>${hadAt(p)}</p></div></div><button type="button" class="fr-flip" aria-label="Flip to the menu card">${U("menu_btn", "Menu")}</button></figure>`; }).join("\n") || `<p class="fr-empty">${U("food_empty", "The kitchen's still warming up. First plates land soon.")}</p>`}
</main>
<p class="fr-more" id="more" aria-live="polite">${U("more_plates", "More plates coming out of the kitchen…")}</p>
<script>(function(w){var a=[].slice.call(w.children);for(var i=a.length-1;i>0;i--){var j=Math.random()*(i+1)|0,t=a[i];a[i]=a[j];a[j]=t}a.forEach(function(e,k){if(Math.random()<.17&&+e.style.getPropertyValue("--ar")>.9)e.classList.add("big");w.appendChild(e)})})(document.getElementById("wall"))</script>
<a class="next" href="/">${LOGO}<span><small>${U("back_all", "Back to all issues")}</small><b>${esc(cfg.siteName)}</b></span></a>
${foot}
${lightbox()}
<script type="application/json" id="data">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>
<script src="/assets/site.js?v=${V}" defer></script>
</body></html>`;
  await fs.mkdir("public/food", { recursive: true });
  await fs.writeFile("public/food/index.html", html);
}

// ---------- Darkroom: a slim shelf list so the upload picker appears instantly (full files load only when needed) ----------
await fs.writeFile("public/admin/shelves.json", JSON.stringify(countries.map(c => ({ slug: c.slug, name: c.name, folder: c.folder, series: c.series || "", month: c.month || "", issue: c.issue, n: c.photos.length }))));

// ---------- lab: unlisted drafts of the illustrated fold-out maps (/lab/maps), not linked, not indexed ----------
{
  const maps = mainIssues.filter(c => c.fold && c.map).map(c => { const F = c.fold, ord = tapeOrder(c);
    const spots = F.order.filter(a => c.map[a]).map((a, i) => { const ph = ord.find(q => area(q) === a && sideOf(q) !== "hidden") || ord.find(q => area(q) === a);
      return { n: i + 1, name: F.spots[a]?.label || a, lat: c.map[a][0], lon: c.map[a][1], icon: F.spots[a]?.icon, dx: F.spots[a]?.dx, dy: F.spots[a]?.dy, href: `/${c.slug}#${ph?.id || ""}` }; });
    return `<section class="lab-m"><h2>${esc(c.name)}</h2>${foldout({ slug: c.slug, title: c.name, kicker: `Volume ${vol(c.issue)} · the fold-out`, box: F.box, spots, seas: F.seas, notes: F.notes })}</section>`; }).join("");
  await fs.mkdir("public/lab/maps", { recursive: true });
  await fs.writeFile("public/lab/maps/index.html", `${head({ title: `Map drafts — ${cfg.siteName}`, desc: "", og: "" }).replace("<head>", '<head><meta name="robots" content="noindex">')}<body class="lab">${topbar("Lab · map drafts")}<main style="padding:2rem var(--gut,1.4rem);display:grid;gap:3rem">${maps}</main><style>.lab-m h2{font:400 2rem/1 var(--display);text-transform:uppercase;margin-bottom:1rem}.fold{width:100%;height:auto;display:block;border:4px solid #111;box-shadow:10px 10px 0 #111}.fo-spot:hover .fo-doodle{transform:scale(1.12)}.fo-doodle{transition:transform .2s}</style></body></html>`);
}

// ---------- home: 1994 maximalist travel-magazine cover ----------
const total = mainIssues.reduce((s, c) => s + c.photos.filter(p => !isPhone(p)).length, 0); // Nikon frames only
const F = cfg;
const latest = mainIssues.at(-1) || countries.at(-1);
const homeOg = latest ? await ogCard(latest, latest.photos.find(p => p.cover && p.w / p.h >= 1.2) || latest.photos.find(p => p.w / p.h >= 1.25) || latest.photos[0], "home", `VOLUMES A–${vol(latest.issue)}`, cfg.siteName) : "";
const homeHead = `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><script>document.documentElement.classList.add("js");try{if(localStorage.getItem("ig-lang")==="hi")document.documentElement.dataset.lang="hi"}catch(e){}</script>
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="build" content="${process.env.VERCEL_GIT_COMMIT_SHA || "dev"}">
<title>${esc(F.siteName)} — by ${esc(F.author || "")}</title><meta name="description" content="${esc(F.tagline)}">
<meta property="og:type" content="website"><meta property="og:title" content="${esc(F.siteName)} — by ${esc(F.author || "")}"><meta property="og:description" content="${esc(F.tagline)}">
${homeOg ? `<meta property="og:image" content="${abs(homeOg)}"><meta name="twitter:card" content="summary_large_image">` : ""}
<link rel="icon" href="data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 40"><path d="M17 3H3v34h14" fill="none" stroke="#F4EF32" stroke-width="5"/></svg>')}">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@700&family=IBM+Plex+Mono:wght@400;500&family=Libre+Franklin:wght@400;500;700&family=Newsreader:ital,opsz,wght@1,6..72,400;1,6..72,500&family=Oswald:wght@500;600;700&family=Teko:wght@500;600&family=Hind:wght@400;500;600&family=Tiro+Devanagari+Hindi:ital@0;1&display=swap" rel="stylesheet">
<link href="https://fonts.googleapis.com/css2?family=Monoton&family=Neonderthaw&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/site.css?v=${V}"><link rel="stylesheet" href="/assets/home.css?v=${V}">
</head>`;

const TEASE = (() => { const want = ["Koshari", "Pad Thai", "Kunafa", "Nasi Lemak", "Mapo Tofu", "Omani Halwa", "Bánh Xèo", "Biryani", "Amok", "Thakali Thali", "Black Sugar Boba Milk", "Taameya"]; const ok = food.photos.filter(p => p.reviewed && !p.dup); return want.map(w => ok.find(p => p.title === w)).filter(Boolean); })();
const hp = (c, p, sizes, cls = "", eager = false) => `<div class="hph ${cls}" style="--ar:${ar(p).toFixed(4)}"><img src="${src(c, p, p.widths[Math.min(1, p.widths.length - 1)])}" srcset="${srcset(c, p)}" sizes="${sizes}" width="${p.w}" height="${p.h}" alt="${esc(p.alt || p.title)}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async"></div>`;
const settings = p => [p.focal, p.aperture, p.shutter, p.iso && `ISO${p.iso}`].filter(Boolean).join(" &nbsp;");

function coverStory(c, k = 0) {
  // one Volume = a cover photo (shuffled on every visit from its five "pick" frames) + one photo per side + Open.
  const ps = tapeOrder(c), cover0 = ps[0];
  const picks = ps.filter(p => p.pick).length ? ps.filter(p => p.pick) : [cover0];
  const variant = p => `${hp(c, p, "(min-width: 900px) 64vw, 100vw", "big", k === 0)}<span class="cov-cap"><b>${PT(c, p, "title")}</b>${p.location ? `<span>◉ ${PT(c, p, "location")}</span>` : ""}<span class="cs">${settings(p)}</span></span>`;
  const sideTile = key => {
    const xs = ps.filter(p => sideOf(p) === key); if (!xs.length) return "";
    const pool = [...xs].filter(q => !q.pick).sort((a, b) => (b.vib || 0) - (a.vib || 0)).slice(0, 3), top = pool.length ? pool : [xs[0]]; // rotate through the side's liveliest frames
    return `<a class="side-t s-${key}" href="/${c.slug}#side-${key}">${top.map(p => `<template>${hp(c, p, "(min-width: 900px) 28vw, 50vw")}</template>`).join("")}<noscript>${hp(c, top[0], "(min-width: 900px) 28vw, 50vw")}</noscript><span class="st-l"><b>${sideName(key)}</b><small>${xs.length} ${U("frames", "frames")}</small></span></a><script>(function(a){var t=a.querySelectorAll("template");a.prepend(t[Math.random()*t.length|0].content.cloneNode(true))})(document.currentScript.previousElementSibling)</script>`;
  };
  return `
<section class="cov way${k % 2}" id="issue-${pad(c.issue)}">
  <div class="cov-art">
    <span class="tag-issue">${U("volume", "Volume")} ${vol(c.issue)}</span>
    <h2 class="cov-title" style="view-transition-name:vt-t-${c.slug}"><a href="/${c.slug}">${CT(c, "name")}</a></h2>
    <a class="cov-photo" href="/${c.slug}" aria-label="${esc(c.name)}">${picks.map(p => `<template${p === cover0 ? ` data-vt="vt-ph-${c.slug}"` : ""}>${variant(p)}</template>`).join("")}<noscript>${variant(picks[0])}</noscript></a>
    <script>(function(a){var t=a.querySelectorAll("template"),x=t[Math.random()*t.length|0];a.prepend(x.content.cloneNode(true));if(x.dataset.vt)a.style.viewTransitionName=x.dataset.vt})(document.currentScript.previousElementSibling)</script>
    ${c.intro ? `<p class="cov-deck"><span>${CT(c, "intro")}</span></p>` : ""}
  </div>
  <div class="cov-tape">
    <div class="sides">${sideTile("a")}${sideTile("b")}${sideTile("c")}</div>
    <a class="play" href="/${c.slug}">${U("open", "Open")} ${U("volume", "Volume")} ${vol(c.issue)} ▸</a>
  </div>
</section>`;
}

const places = mainIssues.flatMap(c => uniq(c.photos.map(area)).map(a => ({ a, c, p: c.photos.find(p => area(p) === a && sideOf(p) !== "hidden") || c.photos.find(p => area(p) === a) }))); // never spoil the hidden track
const tocOf = html => { const xs = [...html.matchAll(/id="(ab-[^"]+)" data-toc="([^"|]*)\|([^"]*)"/g)];
  return xs.length ? `<nav class="toc" aria-label="Contents"><p class="toc-k">${U("toc_k", "Contents")}</p><p class="toc-s">${U("what_tease", "A long story, folded up. Jump to any part, unravel it in order below, or skip it and keep looking at the pictures.")}</p><ol>${xs.map(([, id, en, hi], i) => `<li><a href="#${id}" class="toc-a"><span class="tn">${pad(i + 1)}</span>${L(en, hi)}</a></li>`).join("")}</ol></nav>` : ""; };
const home0 = `${homeHead}
<body class="mag">
<header class="mast">
  <a class="logo" href="/"><svg class="mark" viewBox="0 0 30 40" aria-hidden="true"><path d="M17 3H3v34h14" fill="none" stroke="currentColor" stroke-width="5"/></svg><span><b>${esc(F.siteName)}</b><small>by ${esc(F.author || "")} — ${L(esc(F.tagline), SITE("tagline"))}</small></span></a>
  <nav><a href="#issues">${U("nav_volumes", "Volumes")}</a><i>/</i><a href="#intro" class="ur-open">${U("nav_about", "About")}</a><i>/</i><a href="/food">${U("nav_food", "Food")}</a><i>/</i><a href="#places">${U("nav_places", "Places")}</a>${IG ? `<i>/</i>${IG}` : ""}</nav>
</header>
<div class="teaser"><p>${U("teaser", `<b>${esc(F.siteName)}</b> is a photo journal by ${esc(F.author || "")}, one country at a time.`)}</p><a href="#intro" class="ur-open">${U("teaser_btn", "What on earth is this? ▸")}</a></div>
<main>
<h1 class="vh">${esc(F.siteName)} — a visual diary by ${esc(F.author || "")}</h1>
<div id="issues">
${mainIssues.map((c, k) => coverStory(c, k)).join("\n") || `<p class="empty">Nothing developed yet.</p>`}
</div>
${(() => { const svg = cfg.showMaps && regionMap(mainIssues, backIssues); return svg ? `<section class="mapsec" id="map"><h2 class="sec">${U("map_h", "The map")}<span>.</span></h2><p class="map-s">${U("map_s", "Everywhere so far, roughly. Yellow: the Volumes, click to go. Pencil hatching: been there before the Nikon. Not to scale, barely to anything.")}</p>${svg}</section>` : ""; })()}
<section class="food-tease ft-neon"><a class="ft-sign" href="/food"><span class="neon"><span class="n1">${U("food_eats", "Eats")}</span><span class="n2">${U("food_h", "Foods from Around the World")}</span><span class="n3"><i></i>${U("food_open", "Open late")} · ${roundish(new Set(food.photos.map(p => p.title)).size)} ${U("food_served", "served")}</span></span><span class="ft-go">${U("food_go", "Pull up a chair")} ▸</span></a><div class="ft-rail-w" aria-hidden="true"><div class="ft-rail">${(r => r + r)(TEASE.map((p, i) => `<a class="ft-t" href="/food" tabindex="-1" style="--c:${["#F4EF32", "#20C9C3", "#F5228D", "#A5D928"][i % 4]}">${hp(food, p, "240px")}<b>${PT(food, p, "title")}</b></a>`).join(""))}</div></div></section>
<section class="issues next-up"><div class="iss next"><span class="no">${U("vol", "Vol.")} ${vol((mainIssues.at(-1)?.issue || 0) + 1)}</span><b>${U("darkroom", "In the darkroom")}</b><small>${U("next_volume", "Next volume developing")}</small></div></section>

<div class="unravel" id="intro">
${F.intro ? `<section class="what" id="what">
  <h2 class="what-h">${L(esc(F.introTitle || "What on earth is this?"), SITE("introTitle") && esc(SITE("introTitle")))}</h2>
  <!--TOC-->
  <div class="what-body">${(() => {
    // "[[claude]]" in the intro = where Claude barges in; without it the box sits at the end
    const box = F.sidebar ? `<aside class="artdept" id="ab-claude" data-toc="Claude barges in|Claude बीच में कूदे" data-step><p class="scratch">${L(esc(F.sidebarTitle || "Record scratch"), SITE("sidebarTitle") && esc(SITE("sidebarTitle")))}</p>${LB(md(F.sidebar), SITE("sidebar") && md(SITE("sidebar")))}</aside>` : "";
    const cut = t => String(t || "").split(/\n*\[\[claude\]\]\n*/);
    const [a, b] = cut(F.intro), [ah, bh] = cut(SITE("intro"));
    return `<div id="ab-what" data-toc="What on earth is this|यह क्या बला है" data-step>${LB(md(a), ah && md(ah))}</div>` + box + (b === undefined ? "" : `<div class="resume" id="ab-verdict" data-toc="The verdict|फ़ैसला" data-step>${LB(md(b), bh && md(bh))}</div>`);
  })()}</div>
</section>` : ""}
<section class="about" id="about" data-later>
  <h2 class="sec">${U("hello", "Hello")}<span>.</span></h2>
  <p class="hello-stat"><b>${mainIssues.length}</b> ${U("volumes", mainIssues.length === 1 ? "volume" : "volumes")} · <b>${total}</b> ${U("frames", "frames")}</p>
  ${(() => { // editor's note in segments: "## Heading" starts one; [[picture]] [[youtube]] [[spotify]] [[gear]] [[shelves]] drop the props in place
    const props = {
      picture: () => { const e = F.editorPic; if (!e) return ""; const big = e.src.replace("{w}", e.widths.at(-1)); return `<figure class="pinned"><a href="${big}" target="_blank" rel="noopener"><span class="tape"></span><span class="ybox"><img src="${e.src.replace("{w}", e.widths[0])}" srcset="${e.widths.map(w => `${e.src.replace("{w}", w)} ${w}w`).join(", ")}" sizes="(max-width:767px) 80vw, 30vw" width="${e.w}" height="${e.h}" alt="${esc(e.caption || "From the editor's shelf")}" loading="lazy" style="background:${e.color} url(${e.lqip}) center/cover"></span></a><span class="stamp-s">Where it started</span>${e.caption ? `<figcaption>${md(e.caption).replace(/<\/?p>/g, "")}</figcaption>` : ""}</figure>`; },
      youtube: () => youtubeEmbed(F.youtube) ? `<div class="vid"><iframe src="${youtubeEmbed(F.youtube)}" title="${esc(F.youtubeLabel || "Video")}" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen loading="lazy"></iframe></div>` : "",
      spotify: () => spotifyEmbed(F.spotify) ? `<iframe class="spot" src="${spotifyEmbed(F.spotify)}" width="100%" height="152" frameborder="0" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy" title="${esc(F.spotifyLabel || "Travel soundtrack")}"></iframe>` : "",
      gear: () => (F.gear || []).length ? `<ul class="gear">${F.gear.map((g, i) => { const h = SITE("gear")?.[i] || {}; return `<li><b>${L(esc(g.name), h.name && esc(h.name))}</b>${g.detail ? `<span>${L(esc(g.detail), h.detail && esc(h.detail))}</span>` : ""}${g.role ? `<i>${L(esc(g.role), h.role && esc(h.role))}</i>` : ""}</li>`; }).join("")}</ul>` : "",
      shelves: () => `<ul class="shelves"><li><i>Vol. A, B…</i><b>Volumes</b><span>Nikon trips. Full photo essays.</span></li><li><i>By month</i><b>Back Issues</b><span>Before the Nikon. Phone frames, max 10 a country.</span></li><li><i>CN.01…</i><b>Cliff Notes</b><span>Phone frames inside a Volume, kept at the back.</span></li></ul>`,
    };
    const split = t => String(t || "").split(/^##\s+/m).map(x => x.trim()).filter(Boolean);
    if (!/^##\s/m.test(F.bio || "")) return `<div class="bio">${md(F.bio)}</div>`; // plain note, old style
    const segsHi = split(SITE("bio"));
    return `<div class="segs">${split(F.bio).map((x, i) => {
      const [h, ...rest] = x.split("\n"), used = [];
      const [hh, ...restH] = (segsHi[i] || "").split("\n");
      // text and [[props]] alternate; the Hindi note keeps the same props in the same order, so text is paired chunk by chunk
      const en = rest.join("\n").split(/\[\[(\w+)\]\]/), hi = restH.join("\n").split(/\[\[(\w+)\]\]/);
      const body = en.map((part, j) => {
        if (j % 2) { const out = props[part] ? props[part]() : ""; if (out) used.push(part); return out; }
        return part.trim() ? LB(md(part), hi.length === en.length && hi[j].trim() && md(hi[j])) : "";
      }).join("");
      return `<section data-step id="ab-${h.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}" data-toc="${esc(h.trim())}|${esc((hh || h).trim())}" class="seg s${i + 1}${used.length ? " has-" + used.join(" has-") : ""}"><p class="seg-n">${pad(i + 1)}</p><h3>${L(esc(h.trim()), hh && esc(hh.trim()))}</h3>${body}</section>`;
    }).join("")}</div>`;
  })()}
  ${(() => { // "It took all this": stats.json (git history, refreshed by scripts/stats.mjs) + live counts from content and code
    if (!existsSync("stats.json")) return "";
    const st = JSON.parse(readFileSync("stats.json", "utf8")), n = x => Number(x).toLocaleString("en-IN");
    const all = countries.flatMap(c => c.photos), nikon = all.filter(p => !isPhone(p)).length, phone = all.length - nikon;
    const gb = all.reduce((a, p) => a + (p.bytes || 0), 0) / 1e9;
    const code = ["scripts/build.mjs", "scripts/lib.mjs", "public/assets/site.js", "public/assets/admin.js", "public/assets/site.css", "public/assets/home.css", "public/assets/issue.css", "public/assets/admin.css", "public/admin/index.html"]
      .filter(f => existsSync(f)).reduce((a, f) => a + readFileSync(f, "utf8").split("\n").length, 0);
    const when = new Date(st.updated).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
    const tiles = [
      [st.hours, "hours of work", "घंटे की मेहनत", st.days === 1 ? "in one very long day" : `across ${st.days} days`, st.days === 1 ? "एक बहुत लंबे दिन में" : `${st.days} दिनों में`],
      [n(st.commits), "commits", "कमिट", `${st.byClaude} by Claude, ${st.byYou} by R.`, `${st.byClaude} Claude के, ${st.byYou} R. के`],
      [n(st.deploys), "deployments", "डिप्लॉयमेंट", "every push went live", "हर पुश सीधा लाइव"],
      [n(st.linesAdded), "lines written", "लाइनें लिखी गईं", `${n(st.linesDeleted)} deleted; the deleting was the good part`, `${n(st.linesDeleted)} मिटाई गईं; असली मज़ा मिटाने में था`],
      [st.redesigns, "redesigns", "बार नया रूप", "beige was never one of them", "बेज रंग एक बार भी नहीं"],
      [st.binned, "features built, then binned", "फ़ीचर बने, फिर कूड़ेदान", "RIP Cliff Notes", "क्लिफ़ नोट्स को श्रद्धांजलि"],
      [nikon, "Nikon frames", "Nikon तस्वीरें", `+ ${phone} phone frames in the bottom drawer`, `+ ${phone} फ़ोन वाली, सबसे नीचे की दराज़ में`],
      [gb.toFixed(2) + " GB", "of full-res originals", "असली साइज़ की तस्वीरें", "untouched, zoomable to 1:1", "बिना छेड़छाड़, 1:1 तक ज़ूम"],
      [n(code), "lines of code today", "लाइनें कोड, आज की तारीख़ में", "after the janitor came through", "सफ़ाई वाले के आने के बाद"],
      [2, "languages", "भाषाएँ", "+ 1 moustached mascot", "+ 1 मूँछों वाला शुभंकर"],
    ];
    return `<section class="tally" id="ab-tally" data-toc="It took all this|इतना सब लगा" data-step>
    <p class="tk">${U("tally_k", "The making of")}</p>
    <h3>${U("tally_h", "It took all this")}</h3>
    <ul>${tiles.map(([v, l, lh, s, sh]) => `<li><b>${esc(String(v))}</b><span>${L(esc(l), esc(lh))}</span><small>${L(esc(s), esc(sh))}</small></li>`).join("")}</ul>
    ${st.kwh ? `<div class="fuel">
      <p class="tk">${U("fuel_k", "The fuel bill (napkin maths)")}</p>
      <ul>
        <li><b>~${n(st.calls)}</b><span>${U("fuel_calls", "AI model calls")}</span><small>${U("fuel_calls_s", "every read, build, test and screenshot")}</small></li>
        <li><b>${st.kwh[0]}–${st.kwh[1]} kWh</b><span>${U("fuel_kwh", "of electricity")}</span><small>${U("fuel_kwh_s", "roughly a geyser running for one to three hours")}</small></li>
        <li><b>${st.litres[0]}–${st.litres[1]} L</b><span>${U("fuel_l", "of cooling water")}</span><small>${U("fuel_l_s", "a few bottles' worth, evaporated for vanity. Worth it.")}</small></li>
      </ul>
      <p class="fn">${U("fuel_fn", `Estimate, not a meter reading: model calls × 1–5 Wh each (a short chatbot prompt is ~0.24–0.34 Wh per <a href="https://cloud.google.com/blog/products/infrastructure/measuring-the-environmental-impact-of-ai-inference" target="_blank" rel="noopener">Google</a> and <a href="https://epoch.ai/gradient-updates/how-much-energy-does-chatgpt-use" target="_blank" rel="noopener">Epoch AI</a>; long agentic contexts cost more), water at Google's ~1.1 mL per Wh for data-centre cooling. Vercel builds are a rounding error.`)}</p>
    </div>` : ""}
    <p class="tu">${U("tally_u", "Last updated")} ${esc(when)} IST</p>
  </section>`;
  })()}
  ${F.links?.length ? `<p class="links">${F.links.map(l => `<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)} ↗</a>`).join("")}</p>` : ""}
  ${F.tech?.length ? `<section class="tech" id="ab-tech" data-toc="The tech, all of it|पूरा तकनीकी ब्योरा" data-step>
    <p class="tk">${U("tech_k", "Under the hood")}</p>
    <h3>${U("tech_h", "The tech, all of it, for no reason")}</h3>
    <p class="tech-s">${U("tech_s", "Everything that makes this site run, by name. Skip freely.")}</p>
    <dl>${F.tech.map(([a, b], i) => { const [ha, hb] = SITE("tech")?.[i] || []; return `<div><dt>${L(esc(a), ha && esc(ha))}</dt><dd>${L(esc(b), hb && esc(hb))}</dd></div>`; }).join("")}</dl>
  </section>` : ""}
  ${F.versions?.length ? `<div class="colophon" id="ab-record" data-toc="Production record|छपाई का रोज़नामचा" data-step>
    <p class="colo-h">${U("prod_record", "Production record")}</p>
    ${F.versions.map((v, i) => { const h = SITE("versions")?.[i] || {}; return `<div class="ver-e${v.current ? " cur" : ""}"><p class="ver-l"><span>${U("version", "Version")} ${esc(v.v)}</span><b>${L(esc(v.name), h.name && esc(h.name))}</b>${v.current ? `<em>${U("status_current", "Status: current edition")}</em>` : ""}</p>${v.when ? `<p class="ver-w">${L(esc(v.when), h.when && esc(h.when))}</p>` : ""}<div class="ver-t">${LB(md(v.text), h.text && md(h.text))}</div></div>`; }).join("")}
    ${F.changelog?.length ? `<details class="clog"><summary>${U("view_log", "View change log")}</summary><ol>${F.changelog.map(([a, b], i) => { const [ha, hb] = SITE("changelog")?.[i] || []; return `<li><span>${pad(i + 1)}</span><p>${L(`<b>${esc(a)}:</b> ${esc(b)}`, ha && `<b>${esc(ha)}:</b> ${esc(hb)}`)}</p></li>`; }).join("")}</ol></details>` : ""}
  </div>` : ""}
</section>
${backMags.length ? `<section class="archive" id="ab-drawer" data-toc="The bottom drawer|सबसे नीचे की दराज़" data-step><p class="ak">${U("drawer_k", "The very bottom drawer")}</p><p>${U("drawer", `Before the Nikon there was a phone and a few trips. They're filed, untouched, in <a href="/back">the archive</a>. Not the point of this place. Just kept.`)}</p></section>` : ""}
<div class="unravel-ctl"><button type="button" class="ur-next"><span class="u-first">${U("ur_first", "Unravel it ▸")}</span><span class="u-more" hidden>${U("ur_next", "Read on ▸")}</span></button><button type="button" class="ur-all">${U("ur_all", "Show everything")}</button><button type="button" class="ur-fold" hidden>${U("ur_fold", "Fold it back up")}</button><span class="ur-n"></span></div>
</div>



<section class="places" id="places">
  <h2 class="sec">${U("places", "Places")}<span>.</span></h2>
  <ul>${places.map(({ a, c, p }, i) => `<li style="--c:${["#F5228D", "#164BFF", "#20C9C3", "#F04424", "#A5D928", "#F4EF32"][i % 6]}"><a href="/${c.slug}#${esc(p.id)}">${L(esc(a), esc(areaHi(c, a)))}<small>${CT(c, "name")}</small></a></li>`).join("")}</ul>
</section>
</main>
${foot}
<script src="/assets/site.js?v=${V}" defer></script>
</body></html>`;
// segment cards carry the same number as their line in the contents, so "06" means the same thing everywhere
let tocN = 0;
const home = home0.replace(/id="ab-[^"]+" data-toc="[^"]*"[^>]*>(?:<p class="seg-n">\d+<\/p>)?/g, m => { tocN++; return m.replace(/(<p class="seg-n">)\d+/, (_, x) => x + pad(tocN)); })
  .replace("<!--TOC-->", tocOf(home0));
await fs.writeFile("public/index.html", home);

await fs.writeFile("public/404.html", `${homeHead}
<body class="mag lost">
<header class="mast"><a class="logo" href="/"><svg class="mark" viewBox="0 0 30 40" aria-hidden="true"><path d="M17 3H3v34h14" fill="none" stroke="currentColor" stroke-width="5"/></svg><span><b>${esc(F.siteName)}</b><small>by ${esc(F.author || "")}</small></span></a></header>
<main class="lost-main"><p class="tag-issue">${U("lost_tag", "Error No.404")}</p><h1 class="cov-title">${U("lost_h", "Wrong alley")}</h1>
<div class="lost-ph">${mainIssues.flatMap(c => c.photos.filter(p => p.pick).map(p => `<template>${hp(c, p, "(min-width: 900px) 50vw, 100vw")}<p class="lost-cap">${PT(c, p, "title")}${p.location ? ` · ${PT(c, p, "location")}` : ""}</p></template>`)).join("")}</div><script>(function(a){var t=a.querySelectorAll("template");if(t.length)a.prepend(t[Math.random()*t.length|0].content.cloneNode(true))})(document.currentScript.previousElementSibling)</script>
<p class="lost-txt">${U("lost_txt", `You've wandered into the wrong alley of Muttrah Souq. It happens; the cats will not help. Here's a frame to make up for it. Back to the <a href="/">front cover</a>`)}${mainIssues.length ? ` · ${mainIssues.map(c => `<a href="/${c.slug}">${CT(c, "name")}</a>`).join(", ")}` : ""}.</p></main>
${foot}
<script src="/assets/site.js?v=${V}" defer></script>
</body></html>`);
const base = (cfg.siteUrl || "").replace(/\/$/, "");
await fs.writeFile("public/robots.txt", `User-agent: *\nDisallow: /admin\n${base ? `Sitemap: ${base}/sitemap.xml\n` : ""}`);
if (base) await fs.writeFile("public/sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${["/", "/food", ...mainIssues.map(c => "/" + c.slug)].map(u => `  <url><loc>${base}${u}</loc></url>`).join("\n")}\n</urlset>\n`);
console.log(`built ${countries.length} countr${countries.length === 1 ? "y" : "ies"}, ${total} photos${dev ? " (dev)" : ""}`);
