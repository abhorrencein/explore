// Generates public/index.html and public/<country>/index.html from content/*.json
import fs from "node:fs/promises";
import path from "node:path";
import { existsSync } from "node:fs";
import sharp from "sharp";
import { cfg, loadCountries, esc, pad, ORIG, vivid, md, spotifyEmbed, youtubeEmbed } from "./lib.mjs";

const dev = process.argv.includes("--dev");
const countries = (await loadCountries()).filter(c => c.photos.length);
// two shelves: numbered Issues (the Nikon) and Back Issues (phone-era trips)
const V = (process.env.VERCEL_GIT_COMMIT_SHA || String(Date.now())).slice(0, 8); // cache-buster for css/js
const isBack = c => c.series === "back";
// Nikon volumes are lettered (1 → A); back issues go by the month of the trip ("2023-03" → Mar 2023)
const vol = n => { let s = ""; for (n = Math.max(1, n); n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; };
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthOf = c => { const m = /^(\d{4})-(\d{2})/.exec(c.month || ""); return m ? `${MON[+m[2] - 1]} ${m[1]}` : ""; };
const short = c => isBack(c) ? (monthOf(c) || `B${pad(c.issue)}`) : `Vol. ${vol(c.issue)}`;
const label = c => isBack(c) ? `Back Issue · ${monthOf(c) || `B${pad(c.issue)}`}` : `Volume ${vol(c.issue)}`;
const mainIssues = countries.filter(c => !isBack(c)), backIssues = countries.filter(isBack).sort((a, b) => (a.month || "").localeCompare(b.month || "") || a.issue - b.issue);

// ---------- static assets from node_modules ----------
const FONTS = {
  "garamond.woff2": "@fontsource-variable/eb-garamond/files/eb-garamond-latin-wght-normal.woff2",
  "garamond-italic.woff2": "@fontsource-variable/eb-garamond/files/eb-garamond-latin-wght-italic.woff2",
  "jost.woff2": "@fontsource-variable/jost/files/jost-latin-wght-normal.woff2",
  "fraunces.woff2": "@fontsource-variable/fraunces/files/fraunces-latin-full-normal.woff2",
  "fraunces-italic.woff2": "@fontsource-variable/fraunces/files/fraunces-latin-full-italic.woff2",
  "newsreader.woff2": "@fontsource-variable/newsreader/files/newsreader-latin-opsz-normal.woff2",
  "newsreader-italic.woff2": "@fontsource-variable/newsreader/files/newsreader-latin-opsz-italic.woff2",
  "dm-mono.woff2": "@fontsource/dm-mono/files/dm-mono-latin-400-normal.woff2",
  "dm-mono-500.woff2": "@fontsource/dm-mono/files/dm-mono-latin-500-normal.woff2",
};
await fs.mkdir("public/assets/fonts", { recursive: true });
for (const [out, src] of Object.entries(FONTS)) await fs.copyFile(path.join("node_modules", src), path.join("public/assets/fonts", out));
await fs.mkdir("public/assets/vendor", { recursive: true });
await fs.copyFile("node_modules/exifr/dist/full.umd.js", "public/assets/vendor/exifr.js");
if (dev && !existsSync("public/_originals")) await fs.symlink(path.resolve(ORIG), "public/_originals", "dir");

// ---------- helpers ----------
const uniq = a => [...new Set(a.filter(Boolean))];
const area = p => (p.location || "").split(",").at(-1).trim();
const src = (c, p, w) => `/img/${c.slug}/${p.id}${p.v ? "-" + p.v : ""}-${w}.${p.ext || "webp"}`;
const srcset = (c, p) => p.widths.map(w => `${src(c, p, w)} ${w}w`).join(", ");
const largest = (c, p) => src(c, p, p.widths.at(-1));
const fullUrl = (c, p) => dev ? `/_originals/${encodeURIComponent(c.folder)}/${encodeURIComponent(p.file)}`
  : cfg.fullResBase ? cfg.fullResBase.replace(/\/?$/, "/") + encodeURIComponent(c.folder) + "/" + encodeURIComponent(p.file) : "";
// per-photo settings only; body/lens shown once per issue unless a frame used different kit
let KIT = { camera: "", lens: "" };
const mostCommon = a => { const m = new Map(); a.filter(Boolean).forEach(v => m.set(v, (m.get(v) || 0) + 1)); return [...m].sort((x, y) => y[1] - x[1])[0]?.[0] || ""; };
const isPhone = p => p.device === "phone";
const RAW = "Untouched · straight off the camera roll";
const devTag = p => isPhone(p) ? `<span class="dev">${p.camera ? `${esc(p.camera)} · ` : "Phone · "}untouched · camera roll</span>` : "";
const phoneLine = p => isPhone(p) ? `${p.camera || "Phone"} · ${RAW}` : "";
const tech = p => [!isPhone(p) && p.camera !== KIT.camera && p.camera, !isPhone(p) && p.lens !== KIT.lens && p.lens, p.focal, p.aperture, p.shutter, p.iso && `ISO ${p.iso}`].filter(Boolean).join("  ·  ");
const ar = p => p.w / p.h;
const abs = u => (cfg.siteUrl || "").replace(/\/$/, "") + u;
await fs.mkdir("public/og", { recursive: true });
async function ogCard(c, p, name) { // JPEG works everywhere link previews do (WhatsApp, iMessage, X, LinkedIn)
  const from = "public" + src(c, p, p.widths[Math.min(1, p.widths.length - 1)]);
  try { await sharp(from).resize(1200, 630, { fit: "cover", position: "attention" }).jpeg({ quality: 82 }).toFile(`public/og/${name}.jpg`); return `/og/${name}.jpg`; }
  catch { return src(c, p, p.widths[Math.min(1, p.widths.length - 1)]); }
}
// 90s colour: every band takes a saturated colour pulled from its photo; greys fall back to a bold palette
const BOLD = ["#C8102E", "#0047AB", "#00875A", "#E2561B", "#6B1FA8", "#C2185B", "#00798C"];
const sat = hex => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)); const mx = Math.max(r, g, b), mn = Math.min(r, g, b); return mx ? (mx - mn) / mx : 0; };
const band = (p, i) => p.color && sat(p.color) > 0.22 ? vivid(p.color, 0.37, 0.8) : BOLD[i % BOLD.length];

function pic(c, p, sizes, eager = false) {
  return `<div class="ph" data-id="${esc(p.id)}" style="--ar:${ar(p).toFixed(4)};--lq:url(${p.lqip})">
  <img src="${src(c, p, p.widths[Math.min(1, p.widths.length - 1)])}" srcset="${srcset(c, p)}" sizes="${sizes}" width="${p.w}" height="${p.h}"
   alt="${esc(p.title)}${p.location ? `, ${esc(p.location)}` : ""}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async"></div>`;
}

const LOGO = `<svg class="mark" viewBox="0 0 30 40" aria-hidden="true"><path d="M17 3H3v34h14" fill="none" stroke="currentColor" stroke-width="5"/></svg>`;

const cap = p => `<figcaption>
  <h3>${esc(p.title)}</h3>
  ${p.caption ? `<p class="sub">${esc(p.caption)}</p>` : ""}
  <p class="meta">${p.location ? `<span class="loc">${esc(p.location)}</span>` : ""}${tech(p) ? `<span class="tech">${esc(tech(p))}</span>` : ""}</p>
</figcaption>`;

// ---------- visual-essay sequencer ----------
// Heroes (p.hero) get their own spread; supporting frames are grouped as solo/pair/trio spreads.
const lead = p => `<p class="cap"><b class="lead">${esc(p.title)}.</b> ${p.caption ? esc(p.caption) : ""}${p.location ? ` <span class="where">${esc(p.location)}</span>` : ""}</p>${tech(p) ? `<p class="tech">${esc(tech(p))}</p>` : ""}`;
const fig = (c, p, sizes, cls = "") => `<figure id="${esc(p.id)}" class="${cls}" style="--ar:${ar(p).toFixed(4)}">${pic(c, p, sizes)}</figure>`;

function sequence(photos) {
  const out = []; let pend = [];
  const flush = () => {
    const g = pend; pend = [];
    if (!g.length) return;
    const sizes = g.length === 4 ? [2, 2] : g.length === 1 ? [1] : g.length === 2 ? [2] : [];
    if (!sizes.length) { let n = g.length; while (n > 0) { const k = n === 4 ? 2 : Math.min(3, n); sizes.push(k); n -= k; } }
    let i = 0; for (const k of sizes) { const set = g.slice(i, i + k); i += k; out.push({ type: k === 1 ? "solo" : k === 2 ? "pair" : "trio", items: set }); }
  };
  for (let i = 0; i < photos.length; i++) {
    const p = photos[i];
    if (!p.hero) { pend.push(p); continue; }
    if (ar(p) >= 1.3) { flush(); out.push({ type: "bleed", items: [p] }); continue; }
    let inset = null;
    if (pend.length === 1) inset = pend.pop();
    else { flush(); const j = photos.findIndex((q, k) => k > i && !q.hero); if (j > -1 && j === i + 1) { inset = photos[j]; i = j; } }
    flush();
    out.push({ type: "hero", items: inset ? [p, inset] : [p] });
  }
  flush();
  return out;
}

function renderSpread(c, sp, k, page, head) {
  const [p, q] = sp.items, flip = (k % 2 ? "flip" : "") + (p && ar(p) < 0.95 ? " tall" : "");
  const folio = `<span class="folio ${page % 2 ? "r" : "l"}">${page % 2 ? `${esc(head)} &nbsp; ${page}` : `${page} &nbsp; ${esc(cfg.siteName)}`}</span>`;
  switch (sp.type) {
    case "hero": return `<section class="spread hero ${flip}" style="--bg:${band(p, k)};--ar:${ar(p).toFixed(4)}">
  ${fig(c, p, "(min-width: 900px) 62vw, 100vw", "main")}
  <div class="col">
    ${p.location ? `<p class="kicker">${esc(p.location)}</p>` : ""}
    <h2>${esc(p.title)}</h2>
    ${p.caption ? `<p class="dek">${esc(p.caption)}</p>` : ""}
    ${tech(p) ? `<p class="tech">${esc(tech(p))}</p>` : ""}
    ${q ? `<div class="inset">${fig(c, q, "(min-width: 900px) 20vw, 50vw")}<div class="txt">${lead(q)}</div></div>` : ""}
  </div>${folio}</section>`;
    case "bleed": return `<section class="spread bleed">
  ${fig(c, p, "100vw", "main")}
  <div class="box"><h2>${esc(p.title)}</h2>${p.caption ? `<p class="dek">${esc(p.caption)}</p>` : ""}<p class="meta">${p.location ? `<span class="where">${esc(p.location)}</span>` : ""}${devTag(p)}${tech(p) ? `<span class="tech">${esc(tech(p))}</span>` : ""}</p></div>${folio}</section>`;
    case "solo": return `<section class="spread solo ${flip}" style="--ar:${ar(p).toFixed(4)};background:${band(p, k + 3)}">
  ${fig(c, p, "(min-width: 900px) 58vw, 100vw", "main")}
  <div class="col"><h3>${esc(p.title)}</h3>${p.caption ? `<p class="dek">${esc(p.caption)}</p>` : ""}${p.location ? `<p class="kicker">${esc(p.location)}</p>` : ""}${tech(p) ? `<p class="tech">${esc(tech(p))}</p>` : ""}</div>${folio}</section>`;
    default: { // pair / trio: equal heights, captions set in columns beneath
      const sum = sp.items.reduce((s, x) => s + ar(x), 0);
      return `<section class="spread ${sp.type}" style="--sum:${sum.toFixed(3)}">
  <div class="set">${sp.items.map(x => `<div class="cell" style="--ar:${ar(x).toFixed(4)}">${fig(c, x, `(min-width: 900px) ${Math.round(100 * ar(x) / sum)}vw, 100vw`)}${lead(x)}</div>`).join("")}</div>${folio}</section>`;
    }
  }
}

const head = ({ title, desc, og }) => `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><script>document.documentElement.classList.add("js")</script>
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="build" content="${process.env.VERCEL_GIT_COMMIT_SHA || "dev"}">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}">
<meta property="og:type" content="article"><meta property="og:site_name" content="${esc(cfg.siteName)}">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">${og ? `<meta property="og:image" content="${abs(og)}"><meta name="twitter:card" content="summary_large_image">` : ""}
<link rel="icon" href="data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 40"><path d="M17 3H3v34h14" fill="none" stroke="#F4EF32" stroke-width="5"/></svg>')}">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Anton&family=IBM+Plex+Mono:wght@400;500&family=Libre+Franklin:wght@400;500;700&family=Newsreader:ital,opsz,wght@1,6..72,400;1,6..72,500&family=Oswald:wght@500;600;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/site.css?v=${V}"><link rel="stylesheet" href="/assets/issue.css?v=${V}">
</head>`;

const topbar = (right = "") => `<nav class="top"><a href="/" class="brand">${LOGO}<span>${esc(cfg.siteName)}</span></a><span class="right">${right}</span></nav>`;
const foot = `<footer class="foot"><span>${esc(cfg.siteName)} by ${esc(cfg.author || "")}</span><span>${esc(cfg.tagline)}</span><span class="ver">Version ${esc(String(cfg.version || "1.0"))} — officially official</span></footer>`;
const lightbox = `<div class="lb" hidden>
  <div class="lb-top"><span class="lb-n"></span><div class="lb-btns">
    <button data-a="full">Full resolution</button><button data-a="prev" aria-label="Previous">←</button><button data-a="next" aria-label="Next">→</button><button data-a="close" aria-label="Close">✕</button>
  </div></div>
  <div class="lb-stage"><img alt="" draggable="false"><span class="lb-load"></span></div>
  <div class="lb-cap"></div>
</div>`;

// ---------- country pages ----------
const backMonths = [];
for (const [ci, c] of countries.entries()) {
  if (isBack(c)) { // back-issue countries live inside their month's issue; keep /slug as a pointer
    const key = c.month || "undated";
    await fs.mkdir(`public/${c.slug}`, { recursive: true });
    await fs.writeFile(`public/${c.slug}/index.html`, `<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=/back/${key}#${c.slug}"><link rel="canonical" href="/back/${key}#${c.slug}"><a href="/back/${key}#${c.slug}">${esc(c.name)}</a>`);
    continue;
  }
  const camFrames = c.photos.filter(p => !isPhone(p)), notes = []; // phone frames stay in the data but never show in a Volume
  const ordered = [...(camFrames.length ? camFrames : c.photos)];
  const kitPool = ordered.filter(p => !isPhone(p)).length ? ordered.filter(p => !isPhone(p)) : ordered;
  KIT = { camera: mostCommon(kitPool.map(p => p.camera)), lens: mostCommon(kitPool.map(p => p.lens)) };
  const phones = [...new Set(ordered.filter(isPhone).map(p => p.camera).filter(Boolean))], nPhone = ordered.filter(isPhone).length;
  const ci0 = ordered.findIndex(p => p.cover);
  if (ci0 > 0) ordered.unshift(...ordered.splice(ci0, 1));
  const [cover, ...rest] = ordered;
  ordered.push(...notes); // cliff notes ride along in the lightbox, after the main frames
  const numOf = new Map(ordered.map((p, i) => [p.id, i + 1]));
  const frames = ordered.length - notes.length;
  const cliff = notes.length ? `<section class="cliff" id="cliff-notes">
  <div class="cliff-h"><p class="ck">Cliff Notes</p><h2>Off the phone</h2><p class="cd">Marginalia to the main frames: ${notes.length} shot on ${esc([...new Set(notes.map(p => p.camera).filter(Boolean))].join(" & ") || "a phone")}, untouched, straight off the camera roll, kept small on purpose.</p></div>
  <ol>${notes.map((p, i) => `<li id="${esc(p.id)}">${pic(c, p, "(min-width:768px) 20vw, 45vw")}<p class="cn-n">CN.${pad(i + 1)}</p><h3>${esc(p.title)}</h3>${devTag(p)}${p.caption ? `<p class="cn-c">${esc(p.caption)}</p>` : ""}${p.location ? `<p class="cn-w">${esc(p.location)}</p>` : ""}</li>`).join("")}</ol>
</section>` : "";
  const teaser = rest.slice(0, 6);
  const feat = (p) => { // V2.0 feature treatments: a = field report, b = flipped halftone, c = colour block + settings strip
    const n = numOf.get(p.id), fol = `${short(c)} · Frame ${pad(n)}/${pad(frames)}`, t = tech(p);
    return `<figure class="tile feature f-${p.feature}" id="${esc(p.id)}" style="--ar:${ar(p).toFixed(4)}" data-ar="${ar(p).toFixed(4)}" data-bg="${band(p, n)}">
  <div class="fph">${pic(c, p, "(min-width:768px) 67vw, 100vw")}<i class="crop tl"></i><i class="crop tr"></i><i class="crop bl"></i><i class="crop br"></i></div>
  <figcaption>
    <span class="ftab">${fol}</span>
    ${p.feature === "a" ? `<span class="fstamp">Field<br>Report</span>` : ""}
    ${p.feature === "c" ? `<span class="reg" aria-hidden="true">⊕</span>` : ""}
    <h3>${esc(p.title)}</h3>
    ${p.caption ? `<p class="sub">${esc(p.caption)}</p>` : ""}
    <hr>
    ${p.location ? `<p class="fwhere"><b>${p.feature === "a" ? "Field note" : "Location"}</b><span>◉ ${esc(p.location)}</span></p>` : ""}
    ${devTag(p) ? `<p class="fwhere">${devTag(p)}</p>` : ""}
    ${t ? `<p class="fstrip">${t.split("  ·  ").map(x => `<span>${esc(x)}</span>`).join("")}</p>` : ""}
    <span class="folio">P.${pad(n * 2 + 2)}</span>
  </figcaption>
</figure>`; };
  const story = rest.map((p, k) => p.feature ? feat(p) : `<figure class="tile${p.hero ? " hero" : ""}" id="${esc(p.id)}" style="--ar:${ar(p).toFixed(4)}" data-ar="${ar(p).toFixed(4)}" data-bg="${band(p, k + 1)}">
  ${pic(c, p, "100vw")}
  <figcaption><h3>${esc(p.title)}</h3>${p.caption ? `<p class="sub">${esc(p.caption)}</p>` : ""}<p class="meta">${p.location ? `<span class="where">${esc(p.location)}</span>` : ""}${devTag(p)}${tech(p) ? `<span class="tech">${esc(tech(p))}</span>` : ""}</p></figcaption>
</figure>`).join("\n");
  const shelf = isBack(c) ? backIssues : mainIssues, next = shelf[(shelf.indexOf(c) + 1) % shelf.length];
  const data = ordered.map(p => ({ id: p.id, n: numOf.get(p.id), title: p.title, caption: p.caption, location: p.location, tech: [phoneLine(p), tech(p)].filter(Boolean).join("  ·  "),
    src: largest(c, p), full: fullUrl(c, p), w: p.w, h: p.h, mb: p.bytes ? +(p.bytes / 1048576).toFixed(1) : null }));

  const og = await ogCard(c, cover, c.slug);
  const html = `${head({ title: `${c.name} — ${cfg.siteName}`, desc: c.intro || `Photographs from ${c.name}`, og })}
<body>
${topbar(`${label(c)} &nbsp;·&nbsp; ${esc(c.name)}`)}

<header class="cover" style="--bg:${band(cover, 0)};--car:${ar(cover).toFixed(4)}">
  <div class="cv-main">
    <div class="frame" style="--ar:${ar(cover).toFixed(4)}">${pic(c, cover, "(min-width: 900px) 55vw, 100vw", true)}</div>
    <div class="cv-cap"><h3>${esc(cover.title)}</h3>${cover.caption ? `<p class="sub">${esc(cover.caption)}</p>` : ""}${cover.location ? `<p class="meta"><span class="loc">${esc(cover.location)}</span></p>` : ""}</div>
  </div>
  <div class="cv-side">
    <p class="issue">${label(c)}${isBack(c) ? ` <span class="era">Phone era</span>` : ""}</p>
    <h1 class="cname">${esc(c.name)}</h1>
    ${c.intro ? `<p class="dek">${esc(c.intro)}</p>` : ""}
    <p class="by">Photographs by ${esc(cfg.author || "")} &nbsp;·&nbsp; ${frames} frames${KIT.camera ? `<br>Shot on ${esc([KIT.camera, KIT.lens].filter(Boolean).join(", "))}` : ""}${notes.length ? `<br>+ <a href="#cliff-notes">${notes.length} cliff note${notes.length > 1 ? "s" : ""}</a> on ${esc([...new Set(notes.map(p => p.camera).filter(Boolean))].join(" & ") || "a phone")}` : ""}</p>
    ${spotifyEmbed(c.spotify) ? `<div class="sound"><p class="sound-lbl">♫ Soundtrack for this ${isBack(c) ? "back issue" : "volume"}</p><iframe src="${spotifyEmbed(c.spotify)}" width="100%" height="80" frameborder="0" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy" title="Issue soundtrack"></iframe></div>` : ""}
    <div class="inside">${teaser.map(p => `<a href="#${esc(p.id)}" style="--ar:${ar(p).toFixed(4)}"><img src="${src(c, p, p.widths[0])}" alt="" loading="lazy"><span>${esc(p.title)}</span></a>`).join("")}</div>
  </div>
</header>

<main class="essay">
${story}
</main>
${cliff}

<a class="next" href="${shelf.length > 1 ? `/${next.slug}` : "/"}">${LOGO}<span><small>${shelf.length > 1 ? `Next — ${label(next)}` : "Back to all issues"}</small><b>${esc(shelf.length > 1 ? next.name : cfg.siteName)}</b></span></a>
${foot}
${lightbox}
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
  const og = await ogCard(cc, cp, `back-${m.key}`);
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
${lightbox}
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
${foot}</body></html>`);
}

// ---------- home: 1994 maximalist travel-magazine cover ----------
const total = mainIssues.reduce((s, c) => s + c.photos.filter(p => !isPhone(p)).length, 0); // Nikon frames only
const F = cfg;
const latest = mainIssues.at(-1) || countries.at(-1);
const homeOg = latest ? await ogCard(latest, latest.photos.find(p => p.cover && p.w / p.h >= 1.2) || latest.photos.find(p => p.w / p.h >= 1.25) || latest.photos[0], "home") : "";
const homeHead = `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><script>document.documentElement.classList.add("js")</script>
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="build" content="${process.env.VERCEL_GIT_COMMIT_SHA || "dev"}">
<title>${esc(F.siteName)} — by ${esc(F.author || "")}</title><meta name="description" content="${esc(F.tagline)}">
<meta property="og:type" content="website"><meta property="og:title" content="${esc(F.siteName)} — by ${esc(F.author || "")}"><meta property="og:description" content="${esc(F.tagline)}">
${homeOg ? `<meta property="og:image" content="${abs(homeOg)}"><meta name="twitter:card" content="summary_large_image">` : ""}
<link rel="icon" href="data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 40"><path d="M17 3H3v34h14" fill="none" stroke="#F4EF32" stroke-width="5"/></svg>')}">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Anton&family=IBM+Plex+Mono:wght@400;500&family=Libre+Franklin:wght@400;500;700&family=Newsreader:ital,opsz,wght@1,6..72,400;1,6..72,500&family=Oswald:wght@500;600;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/site.css?v=${V}"><link rel="stylesheet" href="/assets/home.css?v=${V}">
</head>`;

const hp = (c, p, sizes, cls = "") => `<div class="hph ${cls}" style="--ar:${ar(p).toFixed(4)}"><img src="${src(c, p, p.widths[Math.min(1, p.widths.length - 1)])}" srcset="${srcset(c, p)}" sizes="${sizes}" width="${p.w}" height="${p.h}" alt="${esc(p.alt || p.title)}" loading="lazy" decoding="async"></div>`;
const settings = p => [p.focal, p.aperture, p.shutter, p.iso && `ISO${p.iso}`].filter(Boolean).join(" &nbsp;");

function coverStory(c, k = 0) {
  const ps = c.photos.filter(p => !isPhone(p)).length ? c.photos.filter(p => !isPhone(p)) : c.photos, used = new Set();
  const take = (...tests) => { for (const t of tests) { const p = ps.find(q => !used.has(q.id) && t(q)); if (p) { used.add(p.id); return p; } } return null; };
  const bg = take(p => p.cover && ar(p) >= 1.2, p => p.hero && ar(p) >= 1.25, p => ar(p) >= 1.25, () => true);
  const feature = take(p => p.hero && ar(p) >= 0.9, p => p.hero, () => true);
  const film = [take(p => p.hero && ar(p) < 0.95, p => ar(p) < 0.95, () => true), take(p => ar(p) < 1.05 && ar(p) >= 0.95, p => ar(p) < 1.3, () => true)].filter(Boolean);
  const essay = ps.filter(p => !used.has(p.id)).slice(0, 4);
  const areas = uniq(ps.map(area)).slice(0, 5);
  const heroes = ps.map((p, i) => ({ p, n: i + 1 })).filter(x => x.p.hero).slice(0, 5);
  const cam = mostCommon(ps.map(p => p.camera));
  const deck = c.intro || areas.slice(0, 3).join(" · ");
  return `
<section class="cov way${k % 2}" id="issue-${pad(c.issue)}">
  <a class="cov-photo" href="/${c.slug}">${hp(c, bg, "(min-width: 900px) 70vw, 100vw", "big")}</a>
  <span class="tag-issue">Volume ${vol(c.issue)}</span>
  <h2 class="cov-title"><a href="/${c.slug}">${esc(c.name)}</a></h2>
  ${deck ? `<p class="cov-deck"><span>${esc(deck)}</span></p>` : ""}
  <div class="burst"><span>${ps.length}<br>Frames</span></div>
  ${feature ? `<a class="feature" href="/${c.slug}#${esc(feature.id)}">
    <span class="lbl">Feature</span>
    <b>${esc(feature.title)}</b>
    ${feature.caption ? `<i>${esc(feature.caption)}</i>` : ""}
  </a>` : ""}
  <p class="exifbar"><span>◉ ${esc(bg.location || c.name)}</span><span>${esc(bg.title)}</span>${cam ? `<span>${esc(cam)}</span>` : ""}<span>${settings(bg)}</span></p>
  <span class="stamp">Field<br>Report</span>
  <div class="film">${film.map(p => `<a href="/${c.slug}#${esc(p.id)}">${hp(c, p, "18vw")}</a>`).join("")}</div>
  ${areas.length ? `<ul class="checks">${areas.map(a => `<li>${esc(a)}</li>`).join("")}</ul>` : ""}
</section>
<section class="essay-strip way${k % 2}">
  <p class="lbl-big">The Photo Essay <span class="arrow">⟶</span></p>
  <div class="prints">${essay.map((p, i) => `<a href="/${c.slug}#${esc(p.id)}" style="--r:${[-3, 2, -1.5, 3][i % 4]}deg">${hp(c, p, "22vw")}<span>${esc(p.title)}</span></a>`).join("")}</div>
  <div class="index">
    <h3>In this issue</h3>
    <ol>${heroes.map(({ p, n }) => `<li><a href="/${c.slug}#${esc(p.id)}"><span>P.${pad(n * 2 + 2)}</span>${esc(p.title)}</a></li>`).join("")}</ol>
    <a class="read" href="/${c.slug}">Read Volume ${vol(c.issue)} →</a>
  </div>
</section>`;
}

const places = countries.flatMap(c => uniq(c.photos.map(area)).map(a => ({ a, c, p: c.photos.find(p => area(p) === a) })));
const home = `${homeHead}
<body class="mag">
<header class="mast">
  <a class="logo" href="/"><svg class="mark" viewBox="0 0 30 40" aria-hidden="true"><path d="M17 3H3v34h14" fill="none" stroke="currentColor" stroke-width="5"/></svg><span><b>${esc(F.siteName)}</b><small>by ${esc(F.author || "")} — ${esc(F.tagline)}</small></span></a>
  <nav><a href="#issues">Volumes</a><i>/</i><a href="#intro" class="ur-open">About</a><i>/</i><a href="#places">Places</a></nav>
</header>
<div class="teaser"><p><b>${esc(F.siteName)}</b> is a photo journal by ${esc(F.author || "")}, one country at a time.</p><a href="#intro" class="ur-open">What on earth is this? ▸</a></div>
<main>
<h1 class="vh">${esc(F.siteName)} — a visual diary by ${esc(F.author || "")}</h1>
<div id="issues">
${mainIssues.map((c, k) => coverStory(c, k)).join("\n") || `<p class="empty">Nothing developed yet.</p>`}
</div>
<section class="issues next-up"><div class="iss next"><span class="no">Vol. ${vol((mainIssues.at(-1)?.issue || 0) + 1)}</span><b>In the darkroom</b><small>Next volume developing</small></div></section>

<div class="unravel" id="intro">
${F.intro ? `<section class="what" id="what">
  <h2 class="what-h">${esc(F.introTitle || "What on earth is this?")}</h2>
  <p class="what-tease">A long story, folded up. Open it a bit at a time, or skip it and keep looking at the pictures.</p>
  <div class="what-body">${(() => {
    // "[[claude]]" in the intro = where Claude barges in; without it the box sits at the end
    const box = F.sidebar ? `<aside class="artdept"><p class="scratch">${esc(F.sidebarTitle || "Record scratch")}</p>${md(F.sidebar)}</aside>` : "";
    const [a, b] = String(F.intro).split(/\n*\[\[claude\]\]\n*/);
    const stepBox = box.replace('<aside class="artdept"', '<aside class="artdept" data-step');
    return `<div data-step>${md(a)}</div>` + stepBox + (b === undefined ? "" : `<div class="resume" data-step>${md(b)}</div>`);
  })()}</div>
</section>` : ""}
<section class="about" id="about" data-later>
  <h2 class="sec">Hello<span>.</span></h2>
  <p class="hello-stat"><b>${mainIssues.length}</b> ${mainIssues.length === 1 ? "volume" : "volumes"} · <b>${total}</b> frames</p>
  ${(() => { // editor's note in segments: "## Heading" starts one; [[picture]] [[youtube]] [[spotify]] [[gear]] [[shelves]] drop the props in place
    const props = {
      picture: () => { const e = F.editorPic; if (!e) return ""; const big = e.src.replace("{w}", e.widths.at(-1)); return `<figure class="pinned"><a href="${big}" target="_blank" rel="noopener"><span class="tape"></span><span class="ybox"><img src="${e.src.replace("{w}", e.widths[0])}" srcset="${e.widths.map(w => `${e.src.replace("{w}", w)} ${w}w`).join(", ")}" sizes="(max-width:767px) 80vw, 30vw" width="${e.w}" height="${e.h}" alt="${esc(e.caption || "From the editor's shelf")}" loading="lazy" style="background:${e.color} url(${e.lqip}) center/cover"></span></a><span class="stamp-s">Where it started</span>${e.caption ? `<figcaption>${md(e.caption).replace(/<\/?p>/g, "")}</figcaption>` : ""}</figure>`; },
      youtube: () => youtubeEmbed(F.youtube) ? `<div class="vid"><iframe src="${youtubeEmbed(F.youtube)}" title="${esc(F.youtubeLabel || "Video")}" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen loading="lazy"></iframe></div>` : "",
      spotify: () => spotifyEmbed(F.spotify) ? `<iframe class="spot" src="${spotifyEmbed(F.spotify)}" width="100%" height="152" frameborder="0" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy" title="${esc(F.spotifyLabel || "Travel soundtrack")}"></iframe>` : "",
      gear: () => (F.gear || []).length ? `<ul class="gear">${F.gear.map(g => `<li><b>${esc(g.name)}</b>${g.detail ? `<span>${esc(g.detail)}</span>` : ""}${g.role ? `<i>${esc(g.role)}</i>` : ""}</li>`).join("")}</ul>` : "",
      shelves: () => `<ul class="shelves"><li><i>Vol. A, B…</i><b>Volumes</b><span>Nikon trips. Full photo essays.</span></li><li><i>By month</i><b>Back Issues</b><span>Before the Nikon. Phone frames, max 10 a country.</span></li><li><i>CN.01…</i><b>Cliff Notes</b><span>Phone frames inside a Volume, kept at the back.</span></li></ul>`,
    };
    const segs = String(F.bio || "").split(/^##\s+/m).map(x => x.trim()).filter(Boolean);
    if (!/^##\s/m.test(F.bio || "")) return `<div class="bio">${md(F.bio)}</div>`; // plain note, old style
    return `<div class="segs">${segs.map((x, i) => {
      const [h, ...rest] = x.split("\n"), used = [];
      const body = md(rest.join("\n").replace(/\[\[(\w+)\]\]/g, "\n\n[[$1]]\n\n")).replace(/<p>\[\[(\w+)\]\]<\/p>/g, (m, k) => { const out = props[k] ? props[k]() : ""; if (out) used.push(k); return out; });
      return `<section data-step class="seg s${i + 1}${used.length ? " has-" + used.join(" has-") : ""}"><p class="seg-n">${pad(i + 1)}</p><h3>${esc(h.trim())}</h3>${body}</section>`;
    }).join("")}</div>`;
  })()}
  ${F.links?.length ? `<p class="links">${F.links.map(l => `<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)} ↗</a>`).join("")}</p>` : ""}
  ${F.versions?.length ? `<div class="colophon" data-step>
    <p class="colo-h">Production record</p>
    ${F.versions.map(v => `<div class="ver-e${v.current ? " cur" : ""}"><p class="ver-l"><span>Version ${esc(v.v)}</span><b>${esc(v.name)}</b>${v.current ? `<em>Status: current edition</em>` : ""}</p><div class="ver-t">${md(v.text)}</div></div>`).join("")}
    ${F.changelog?.length ? `<details class="clog"><summary>View change log</summary><ol>${F.changelog.map(([a, b], i) => `<li><span>${pad(i + 1)}</span><p><b>${esc(a)}:</b> ${esc(b)}</p></li>`).join("")}</ol></details>` : ""}
  </div>` : ""}
</section>
${backMags.length ? `<section class="archive" data-step><p class="ak">The very bottom drawer</p><p>Before the Nikon there was a phone and a few trips. They're filed, untouched, in <a href="/back">the archive</a>. Not the point of this place. Just kept.</p></section>` : ""}
<div class="unravel-ctl"><button type="button" class="ur-next">Unravel it ▸</button><button type="button" class="ur-all">Show everything</button><button type="button" class="ur-fold" hidden>Fold it back up</button><span class="ur-n"></span></div>
</div>



<section class="places" id="places">
  <h2 class="sec">Places<span>.</span></h2>
  <ul>${places.map(({ a, c, p }, i) => `<li style="--c:${["#F5228D", "#164BFF", "#20C9C3", "#F04424", "#A5D928", "#F4EF32"][i % 6]}"><a href="/${c.slug}#${esc(p.id)}">${esc(a)}<small>${esc(c.name)}</small></a></li>`).join("")}</ul>
</section>
</main>
<footer class="foot"><span>${esc(F.siteName)} by ${esc(F.author || "")}</span><span>${esc(F.tagline)}</span><span class="ver">Version ${esc(String(F.version || "1.0"))} — officially official</span></footer>
<script src="/assets/site.js?v=${V}" defer></script>
</body></html>`;
await fs.writeFile("public/index.html", home);

await fs.writeFile("public/404.html", `${homeHead}
<body class="mag lost">
<header class="mast"><a class="logo" href="/"><svg class="mark" viewBox="0 0 30 40" aria-hidden="true"><path d="M17 3H3v34h14" fill="none" stroke="currentColor" stroke-width="5"/></svg><span><b>${esc(F.siteName)}</b><small>by ${esc(F.author || "")}</small></span></a></header>
<main class="lost-main"><p class="tag-issue">Error No.404</p><h1 class="cov-title">Off the map</h1>
<p class="lost-txt">This page has wandered off without a guide. Mostly harmless. Try the <a href="/">latest issue</a>${countries.length ? ` or ${countries.map(c => `<a href="/${c.slug}">${esc(c.name)}</a>`).join(", ")}` : ""}.</p></main>
</body></html>`);
const base = (cfg.siteUrl || "").replace(/\/$/, "");
await fs.writeFile("public/robots.txt", `User-agent: *\nDisallow: /admin\n${base ? `Sitemap: ${base}/sitemap.xml\n` : ""}`);
if (base) await fs.writeFile("public/sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${["/", ...mainIssues.map(c => "/" + c.slug)].map(u => `  <url><loc>${base}${u}</loc></url>`).join("\n")}\n</urlset>\n`);
console.log(`built ${countries.length} countr${countries.length === 1 ? "y" : "ies"}, ${total} photos${dev ? " (dev)" : ""}`);
