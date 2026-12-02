// Generates public/index.html and public/<country>/index.html from content/*.json
import fs from "node:fs/promises";
import path from "node:path";
import { existsSync } from "node:fs";
import { cfg, loadCountries, esc, pad, ORIG, vivid } from "./lib.mjs";

const dev = process.argv.includes("--dev");
const countries = (await loadCountries()).filter(c => c.photos.length);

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
const src = (c, p, w) => `/img/${c.slug}/${p.id}-${w}.${p.ext || "webp"}`;
const srcset = (c, p) => p.widths.map(w => `${src(c, p, w)} ${w}w`).join(", ");
const largest = (c, p) => src(c, p, p.widths.at(-1));
const fullUrl = (c, p) => dev ? `/_originals/${encodeURIComponent(c.folder)}/${encodeURIComponent(p.file)}`
  : cfg.fullResBase ? cfg.fullResBase.replace(/\/?$/, "/") + encodeURIComponent(c.folder) + "/" + encodeURIComponent(p.file) : "";
// per-photo settings only; body/lens shown once per issue unless a frame used different kit
let KIT = { camera: "", lens: "" };
const mostCommon = a => { const m = new Map(); a.filter(Boolean).forEach(v => m.set(v, (m.get(v) || 0) + 1)); return [...m].sort((x, y) => y[1] - x[1])[0]?.[0] || ""; };
const tech = p => [p.camera !== KIT.camera && p.camera, p.lens !== KIT.lens && p.lens, p.focal, p.aperture, p.shutter, p.iso && `ISO ${p.iso}`].filter(Boolean).join("  ·  ");
const ar = p => p.w / p.h;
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

// Pack photos into rows of 2–3 (never 1), by aspect ratio
function rows(photos, target = 3.3) {
  const out = []; let row = [];
  for (const p of photos) {
    row.push(p);
    const sum = row.reduce((s, q) => s + ar(q), 0);
    if ((sum >= target && row.length >= 2) || row.length === 4) { out.push(row); row = []; }
  }
  if (row.length) out.length && row.length === 1 ? out.at(-1).push(...row) : out.push(row);
  return out;
}

const renderRow = (c, row, i, numOf) => {
  const sum = row.reduce((s, p) => s + ar(p), 0);
  return `<section class="row r${i % 3}" style="--sum:${sum.toFixed(3)}">${row.map(p =>
    `<figure id="${esc(p.id)}" class="${ar(p) > 1.25 ? "land" : ""}" style="--ar:${ar(p).toFixed(4)}"><span class="no">${pad(numOf.get(p.id))}</span>${pic(c, p, `(min-width: 760px) ${Math.round(100 * ar(p) / sum)}vw, 50vw`)}${cap(p)}</figure>`).join("")}</section>`;
};
// two rows per colour band
const renderBands = (c, rs, numOf) => {
  let out = "";
  for (let i = 0; i < rs.length; i += 2) {
    const pair = rs.slice(i, i + 2), all = pair.flat();
    const lead = [...all].sort((a, b) => sat(b.color || "#000") - sat(a.color || "#000"))[0];
    out += `<div class="band" style="--bg:${band(lead, i / 2 + 1)}">${pair.map((r, k) => renderRow(c, r, i + k, numOf)).join("")}</div>\n`;
  }
  return out;
};

const head = ({ title, desc, og }) => `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><script>document.documentElement.classList.add("js")</script>
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">${og ? `<meta property="og:image" content="${og}">` : ""}
<link rel="icon" href="data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 40"><path d="M17 3H3v34h14" fill="none" stroke="#FFC800" stroke-width="5"/></svg>')}">
<link rel="preload" href="/assets/fonts/garamond.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/assets/site.css">
</head>`;

const topbar = (right = "") => `<nav class="top"><a href="/" class="brand">${LOGO}<span>${esc(cfg.siteName)}</span></a><span class="right">${right}</span></nav>`;
const foot = `<footer class="foot"><span>${esc(cfg.siteName)}</span><span>Photographs by ${esc(cfg.author || "")}</span></footer>`;
const lightbox = `<div class="lb" hidden>
  <div class="lb-top"><span class="lb-n"></span><div class="lb-btns">
    <button data-a="full">Full resolution</button><button data-a="prev" aria-label="Previous">←</button><button data-a="next" aria-label="Next">→</button><button data-a="close" aria-label="Close">✕</button>
  </div></div>
  <div class="lb-stage"><img alt="" draggable="false"><span class="lb-load"></span></div>
  <div class="lb-cap"></div>
</div>`;

// ---------- country pages ----------
for (const [ci, c] of countries.entries()) {
  const ordered = [...c.photos];
  KIT = { camera: mostCommon(ordered.map(p => p.camera)), lens: mostCommon(ordered.map(p => p.lens)) };
  const ci0 = ordered.findIndex(p => p.cover);
  if (ci0 > 0) ordered.unshift(...ordered.splice(ci0, 1));
  const numOf = new Map(ordered.map((p, i) => [p.id, i + 1]));
  const [cover, ...rest] = ordered;
  const teaser = rest.slice(0, 6);
  const story = renderBands(c, rows(rest), numOf);
  const next = countries[(ci + 1) % countries.length];
  const data = ordered.map(p => ({ id: p.id, n: numOf.get(p.id), title: p.title, caption: p.caption, location: p.location, tech: tech(p),
    src: largest(c, p), full: fullUrl(c, p), w: p.w, h: p.h, mb: p.bytes ? +(p.bytes / 1048576).toFixed(1) : null }));

  const html = `${head({ title: `${c.name} — ${cfg.siteName}`, desc: c.intro || `Photographs from ${c.name}`, og: src(c, cover, cover.widths[Math.min(1, cover.widths.length - 1)]) })}
<body>
${topbar(`Issue ${pad(c.issue)} &nbsp;·&nbsp; ${esc(c.name)}`)}

<header class="cover" style="--bg:${band(cover, 0)}">
  <div class="cv-main">
    <div class="frame" style="--ar:${ar(cover).toFixed(4)}">${pic(c, cover, "(min-width: 900px) 55vw, 100vw", true)}</div>
    <div class="cv-cap"><h3>${esc(cover.title)}</h3>${cover.caption ? `<p class="sub">${esc(cover.caption)}</p>` : ""}${cover.location ? `<p class="meta"><span class="loc">${esc(cover.location)}</span></p>` : ""}</div>
  </div>
  <div class="cv-side">
    <p class="issue">Issue ${pad(c.issue)}</p>
    <h1 class="cname">${esc(c.name)}</h1>
    ${c.intro ? `<p class="dek">${esc(c.intro)}</p>` : ""}
    <p class="by">Photographs by ${esc(cfg.author || "")} &nbsp;·&nbsp; ${ordered.length} frames${KIT.camera ? `<br>Shot on ${esc([KIT.camera, KIT.lens].filter(Boolean).join(", "))}` : ""}</p>
    <div class="inside">${teaser.map(p => `<a href="#${esc(p.id)}" style="--ar:${ar(p).toFixed(4)}"><img src="${src(c, p, p.widths[0])}" alt="" loading="lazy"><span>${esc(p.title)}</span></a>`).join("")}</div>
  </div>
</header>

<main class="story">
${story}
</main>

<a class="next" href="${countries.length > 1 ? `/${next.slug}` : "/"}">${LOGO}<span><small>${countries.length > 1 ? `Next — Issue ${pad(next.issue)}` : "Back to all issues"}</small><b>${esc(countries.length > 1 ? next.name : cfg.siteName)}</b></span></a>
${foot}
${lightbox}
<script type="application/json" id="data">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>
<script src="/assets/site.js" defer></script>
</body></html>`;
  await fs.mkdir(`public/${c.slug}`, { recursive: true });
  await fs.writeFile(`public/${c.slug}/index.html`, html);
}

// ---------- home ----------
const total = countries.reduce((s, c) => s + c.photos.length, 0);
const issues = countries.map((c, i) => {
  const ordered = [...c.photos.filter(p => p.cover), ...c.photos.filter(p => !p.cover)];
  const [cover, ...more] = ordered; const strip = more.slice(0, 3);
  const sum = strip.reduce((s, p) => s + ar(p), 0);
  return `<a class="issue-card" href="/${c.slug}" style="--bg:${band(cover, i)}">
  <div class="frame" style="--ar:${ar(cover).toFixed(4)}">${pic(c, cover, "(min-width: 900px) 45vw, 100vw", i === 0)}</div>
  <div class="ic-txt">
    <p class="issue">Issue ${pad(c.issue)} &nbsp;·&nbsp; ${c.photos.length} frames</p>
    <h2 class="cname">${esc(c.name)}</h2>
    ${c.intro ? `<p class="dek">${esc(c.intro)}</p>` : ""}
    <div class="strip" style="--sum:${sum.toFixed(3)}">${strip.map(p => `<figure style="--ar:${ar(p).toFixed(4)}">${pic(c, p, "20vw")}<figcaption><h3>${esc(p.title)}</h3></figcaption></figure>`).join("")}</div>
    <span class="go">Read the issue →</span>
  </div>
</a>`;
}).join("\n");

const home = `${head({ title: cfg.siteName, desc: cfg.tagline })}
<body class="home">
<header class="masthead">
  ${LOGO}
  <div><h1 class="mh">${esc(cfg.siteName).replace(" ", "<br>")}</h1>
  <p class="tag">${esc(cfg.tagline)} &nbsp;—&nbsp; photographs by ${esc(cfg.author || "")}</p></div>
</header>
<main class="contents">
  ${issues || `<p class="empty">Nothing developed yet.</p>`}
</main>
${foot}
<script src="/assets/site.js" defer></script>
</body></html>`;
await fs.writeFile("public/index.html", home);
console.log(`built ${countries.length} countr${countries.length === 1 ? "y" : "ies"}, ${total} photos${dev ? " (dev)" : ""}`);
