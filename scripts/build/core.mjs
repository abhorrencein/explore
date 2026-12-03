// shared state, i18n helpers, page chrome (head, top bar, footer, lightbox), OG cards
import fs from "node:fs/promises";
import path from "node:path";
import { existsSync, readFileSync } from "node:fs";
import sharp from "sharp";
import opentype from "opentype.js";
import { cfg, HI, loadCountries, esc, pad, ORIG, vivid } from "../lib.mjs";


export const dev = process.argv.includes("--dev");
export const countries = (await loadCountries()).filter(c => c.photos.length);
// two shelves: numbered Issues (the Nikon) and Back Issues (phone-era trips)
export const V = (process.env.VERCEL_GIT_COMMIT_SHA || String(Date.now())).slice(0, 8); // cache-buster for css/js
export const isBack = c => c.series === "back";
// Nikon volumes are lettered (1 → A); back issues go by the month of the trip ("2023-03" → Mar 2023)
export const vol = n => { let s = ""; for (n = Math.max(1, n); n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; };
export const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const monthOf = c => { const m = /^(\d{4})-(\d{2})/.exec(c.month || ""); return m ? `${MON[+m[2] - 1]} ${m[1]}` : ""; };
export const short = c => isBack(c) ? (monthOf(c) || `B${pad(c.issue)}`) : `${U("vol", "Vol.")} ${vol(c.issue)}`;
export const label = c => isBack(c) ? `Back Issue · ${monthOf(c) || `B${pad(c.issue)}`}` : `${U("volume", "Volume")} ${vol(c.issue)}`;
export const isFood = c => c.series === "food", food0 = countries.find(isFood) || { slug: "food", name: "Foods from Around the World", folder: "Foods from Around the World", photos: [] };
export const roundish = n => n >= 20 ? Math.floor(n / 10) * 10 + "+" : n; // a growing count, never a precise one: 135 → "130+"
export const food = { ...food0, photos: food0.photos.filter(p => p.reviewed && !p.dup) }; // a dish appears once it's identified: never a filename as a title
export const mainIssues = countries.filter(c => !isBack(c) && !isFood(c)), backIssues = countries.filter(isBack).sort((a, b) => (a.month || "").localeCompare(b.month || "") || a.issue - b.issue);

// ---------- static assets ----------
await fs.mkdir("public/assets/vendor", { recursive: true });
await fs.copyFile("node_modules/exifr/dist/lite.umd.js", "public/assets/vendor/exifr.js");
if (dev && !existsSync("public/_originals")) await fs.symlink(path.resolve(ORIG), "public/_originals", "dir");

// ---------- helpers ----------
export const uniq = a => [...new Set(a.filter(Boolean))];
export const area = p => (p.location || "").split(",").at(-1).trim();
export const areaHi = (c, a) => { const p = c.photos.find(q => area(q) === a), h = p && hp_(c, p).location; return h ? h.split(",").at(-1).trim() : ""; };
export const src = (c, p, w) => `/img/${c.slug}/${p.id}${p.v ? "-" + p.v : ""}-${w}.${p.ext || "webp"}`;
export const srcset = (c, p) => p.widths.map(w => `${src(c, p, w)} ${w}w`).join(", ");
export const largest = (c, p) => src(c, p, p.widths.at(-1));
export const fullUrl = (c, p) => dev ? `/_originals/${encodeURIComponent(c.folder)}/${encodeURIComponent(p.file)}`
  : cfg.fullResBase ? cfg.fullResBase.replace(/\/?$/, "/") + encodeURIComponent(c.folder) + "/" + encodeURIComponent(p.file) : "";
// per-photo settings only; body/lens shown once per issue unless a frame used different kit
export const KIT = { camera: "", lens: "" };
export const mostCommon = a => { const m = new Map(); a.filter(Boolean).forEach(v => m.set(v, (m.get(v) || 0) + 1)); return [...m].sort((x, y) => y[1] - x[1])[0]?.[0] || ""; };
export const isPhone = p => p.device === "phone";
// ---------- Hindi: every visible string is rendered twice, CSS shows one (html[data-lang]) ----------
export const L = (en, hi) => hi && hi !== en ? `<span class="l-en">${en}</span><span class="l-hi" lang="hi">${hi}</span>` : en;
export const LB = (en, hi) => hi && hi !== en ? `<div class="l-en">${en}</div><div class="l-hi" lang="hi">${hi}</div>` : en;
export const U = (k, en) => L(en, HI.ui[k]);
export const hp_ = (c, p) => HI.photos[`${c.slug}/${p.id}`] || {};
export const PT = (c, p, f) => L(esc(p[f] || ""), hp_(c, p)[f] && esc(hp_(c, p)[f]));
export const CT = (c, f) => L(esc(c[f] || ""), HI.countries[c.slug]?.[f] && esc(HI.countries[c.slug][f]));
export const SITE = k => HI.site[k];
export const RAW = "Untouched · straight off the camera roll";
export const devTag = p => isPhone(p) ? `<span class="dev">${p.camera ? `${esc(p.camera)} · ` : "Phone · "}untouched · camera roll</span>` : "";
export const phoneLine = p => isPhone(p) ? `${p.camera || "Phone"} · ${RAW}` : "";
export const tech = p => [!isPhone(p) && p.camera !== KIT.camera && p.camera, !isPhone(p) && p.lens !== KIT.lens && p.lens, p.focal, p.aperture, p.shutter, p.iso && `ISO ${p.iso}`].filter(Boolean).join("  ·  ");
export const ar = p => p.w / p.h;
export const abs = u => (cfg.siteUrl || "").replace(/\/$/, "") + u;
await fs.mkdir("public/og", { recursive: true });
// link previews are generated magazine covers: the photo inside a yellow border, masthead, Volume sticker, the title in Anton.
// Text is drawn as vector paths (opentype.js + the bundled OFL Cormorant Garamond Bold), so the build machine needs no fonts installed.
export const DISPLAY = opentype.parse(readFileSync("assets-src/CormorantGaramond-Bold.ttf").buffer);
export const tpath = (t, x, y, size) => DISPLAY.getPath(t, x, y, size, { kerning: false }).commands.map(c => c.type + (c.type === "Z" ? "" : [c.x1, c.y1, c.x2, c.y2, c.x, c.y].filter(v => v !== undefined).map(v => (+v).toFixed(1)).join(" "))).join(""); // own serialiser: opentype.js path strings trip librsvg
export const twidth = (t, size) => DISPLAY.getAdvanceWidth(t, size, { kerning: false });
export async function ogCard(c, p, name, kicker = `VOLUME ${vol(c.issue)}`, title = c.name) {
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
export const BOLD = ["#C8102E", "#0047AB", "#00875A", "#E2561B", "#6B1FA8", "#C2185B", "#00798C"];
export const sat = hex => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)); const mx = Math.max(r, g, b), mn = Math.min(r, g, b); return mx ? (mx - mn) / mx : 0; };
// ---------- Side A / Side B: photos first, a wink at cassettes. The words stay photographic (frames, contact sheet). ----------
export const SIDES = [["a", "Side A", "Bangers", "धमाकेदार"], ["b", "Side B", "Slow Jams", "धीमी धुन"], ["c", "Side C", "Creature Feature", "जीव-जंतु"], ["hidden", "Hidden Frame", "", "छुपा फ़्रेम"]];
export const sideOf = p => SIDES.some(([k]) => k === p.side) ? p.side : "a";
export const sideName = k => { const [, en, nick, hi] = SIDES.find(x => x[0] === k); return k === "hidden" ? L(en, hi) : `${L(en, en.replace("Side", "साइड"))} <em>${L(nick, hi)}</em>`; };
export const sideBand = (k, c, n) => k === "a" ? `<div class="side-h s-a" id="side-a"><p><b>${sideName("a")}</b><span>${n} ${U("frames", "frames")}</span></p></div>`
  : k === "b" ? `<div class="side-h s-b" id="side-b"><p class="flip">⏏ ${U("flip", "Flip the tape")}</p><p><b>${sideName("b")}</b><span>${n} ${U("frames", "frames")}</span></p></div>`
  : k === "c" ? `<div class="side-h s-c" id="side-c"><p class="flip">⏏ ${U("bonus_side", "Bonus side. Tapes don't have one. This one does.")}</p><p><b>${sideName("c")}</b><span>${n} ${U("frames", "frames")}</span></p></div>`
  : `<div class="side-h s-x"><p class="hush">· · · ${U("silence", "silence")} · · ·</p><p><b>${sideName("hidden")}</b><span>${U("hidden_s", "you stayed till the end. respect.")}</span></p></div>`;
// the contact sheet: every frame in the Volume, by side. base = "" on the Volume itself, "/slug" from the homepage
export const jcard = (c, ps, base) => {
  let n = 0;
  const list = SIDES.filter(([k]) => k !== "hidden").map(([k]) => { const xs = ps.filter(p => sideOf(p) === k); return xs.length ? `<div class="jc-side"><h3>${sideName(k)}</h3><ol>${xs.map(p => `<li><a href="${base}#${esc(p.id)}"><span>${pad(++n)}</span><b>${PT(c, p, "title")}</b><i>${esc(p.shutter || "")}</i></a></li>`).join("")}</ol></div>` : ""; }).join("");
  const hid = ps.some(p => sideOf(p) === "hidden");
  return `<div class="jcard"><p class="jc-h"><span>${label(c)} · ${CT(c, "name")}</span><span>${ps.length} ${U("frames", "frames")}</span></p><details open><summary>${U("contact_sheet", "Contact sheet")}</summary>${list}</details>${hid ? `<p class="jc-x">+ ${L("a hidden frame", "एक छुपा फ़्रेम")} · ${L("no spoilers", "राज़ है")}</p>` : ""}</div>`;
};
// a Volume's running order: cover first, then Side A, Side B, the hidden frame. Phone frames never play in a Volume.
export const tapeOrder = c => {
  const cam = c.photos.filter(p => !isPhone(p)), ps = cam.length ? cam : c.photos, cover = ps.find(p => p.cover) || ps[0];
  return [cover, ...SIDES.flatMap(([k]) => ps.filter(p => p !== cover && sideOf(p) === k))];
};
// a little cassette in the corner of every Volume: reels turn as you scroll, the label shows the side you're on.
// Sound is off until you ask for it (one synthesised clunk per side change; no audio files).
export const reel = x => `<g class="reel" style="transform-origin:${x}px 38px"><circle cx="${x}" cy="38" r="13" fill="#F7F3E9" stroke="#111" stroke-width="3"/><path d="M${x} 27v22M${x - 9.5} 32.5l19 11M${x - 9.5} 43.5l19-11" stroke="#111" stroke-width="3"/><circle cx="${x}" cy="38" r="4" fill="#111"/></g>`;
export const DECK = `<div class="deck"><svg viewBox="0 0 140 86" aria-hidden="true"><rect x="2" y="2" width="136" height="82" rx="8" fill="#111"/><rect x="12" y="10" width="116" height="20" fill="#F4EF32"/><text class="deck-side" x="20" y="25" font-family="Anton,Impact,sans-serif" font-size="15" fill="#111">SIDE A</text><rect x="26" y="26" width="88" height="24" rx="12" fill="#2a2a2a"/>${reel(44)}${reel(96)}<path d="M30 84l8-14h64l8 14" fill="#2a2a2a"/></svg><button type="button" class="deck-snd" aria-pressed="false">${L("Sound off", "आवाज़ बंद")}</button></div>`;
export const bgOf = (p, i) => p.color && sat(p.color) > 0.22 ? vivid(p.color, 0.37, 0.8) : BOLD[i % BOLD.length];

export function pic(c, p, sizes, eager = false) {
  return `<div class="ph" data-id="${esc(p.id)}" style="--ar:${ar(p).toFixed(4)};--lq:url(${p.lqip})">
  <img src="${src(c, p, p.widths[Math.min(1, p.widths.length - 1)])}" srcset="${srcset(c, p)}" sizes="${sizes}" width="${p.w}" height="${p.h}"
   alt="${esc(p.title)}${p.location ? `, ${esc(p.location)}` : ""}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async"></div>`;
}

export const LOGO = `<svg class="mark" viewBox="0 0 30 40" aria-hidden="true"><path d="M17 3H3v34h14" fill="none" stroke="currentColor" stroke-width="5"/></svg>`;

export const head = ({ title, desc, og }) => `<!doctype html>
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

export const MASCOT = `<svg class="masc" viewBox="0 0 120 104" aria-hidden="true">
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
export const toggle = `<button type="button" class="lang-t" aria-label="हिंदी / English">${MASCOT}<span class="bub"><span class="l-en" lang="hi">${esc(HI.ui.toggle_to_hi || "हिंदी")}</span><span class="l-hi" lang="en">${esc(HI.ui.toggle_to_en || "English")}</span></span></button>`;
export const IG = cfg.instagram ? `<a class="ig" href="https://www.instagram.com/${esc(cfg.instagram.replace(/^@/, ""))}/" target="_blank" rel="me noopener" aria-label="Instagram @${esc(cfg.instagram.replace(/^@/, ""))}"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="4.2" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="17.4" cy="6.6" r="1.3" fill="currentColor"/></svg><span>@${esc(cfg.instagram.replace(/^@/, ""))}</span></a>` : "";
export const topbar = (right = "") => `<nav class="top"><a href="/" class="brand">${LOGO}<span>${esc(cfg.siteName)}</span></a><span class="right">${right}${IG}</span></nav>`;
export const DEVELOPED = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kolkata" }).format(new Date()) + " IST";
export const foot = `<footer class="foot"><span>${U("foot_by", `${esc(cfg.siteName)} by ${esc(cfg.author || "")}`)}</span>${IG}<span>${L(esc(cfg.tagline), SITE("tagline"))}</span><span class="copy">© 2023–${new Date().getFullYear()} ${esc(cfg.author || "")} · ${U("copy", "Every photograph here was shot by R., on purpose. All rights reserved. Ask before you lift one.")}</span><a class="ver" href="/#ab-record">${U("version", "Version")} ${esc(String(cfg.version || "1.0"))} — ${U("foot_ver", "officially official")} ▸</a><span class="dev">${U("last_dev", "Last developed")} ${DEVELOPED}</span><button type="button" class="safelight" aria-pressed="false">${U("safelight", "Safelight")} <i></i></button><span class="best">${U("best_viewed", "Best viewed on high-end iPhones (15 series and up) and high-resolution, vibrant screens (OLED recommended).")}</span></footer>${toggle}`;
export const lightbox = () => `<div class="lb" hidden>
  <div class="lb-top"><span class="lb-n"></span><div class="lb-btns">
    <button data-a="share">${U("lb_share", "Copy link")}</button><button data-a="full">${U("lb_full", "Full resolution")}</button><button data-a="prev" aria-label="Previous">←</button><button data-a="next" aria-label="Next">→</button><button data-a="close" aria-label="Close">✕</button>
  </div></div>
  <div class="lb-stage"><span class="lb-blur"></span><img alt="" draggable="false"><span class="lb-load"></span></div>
  <div class="lb-cap"></div>
</div>`;
