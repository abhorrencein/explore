// Generates public/index.html and public/<country>/index.html from content/*.json
import fs from "node:fs/promises";
import path from "node:path";
import { existsSync } from "node:fs";
import { cfg, loadCountries, esc, pad, roman, ORIG } from "./lib.mjs";

const dev = process.argv.includes("--dev");
const countries = (await loadCountries()).filter(c => c.photos.length);

// ---------- static assets from node_modules ----------
const FONTS = {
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
const tech = p => [p.camera, p.lens, p.lens?.includes(p.focal) ? "" : p.focal, p.aperture, p.shutter, p.iso && `ISO ${p.iso}`].filter(Boolean).join("  ·  ");
const ar = p => p.w / p.h;

function pic(c, p, sizes, eager = false) {
  return `<div class="ph" data-id="${esc(p.id)}" style="--ar:${ar(p).toFixed(4)};--lq:url(${p.lqip})">
  <img src="${src(c, p, p.widths[Math.min(1, p.widths.length - 1)])}" srcset="${srcset(c, p)}" sizes="${sizes}" width="${p.w}" height="${p.h}"
   alt="${esc(p.title)}${p.location ? `, ${esc(p.location)}` : ""}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async"></div>`;
}

const cap = (p, n) => `<figcaption>
  <p><b>${pad(n)} · ${esc(p.title)}.</b> ${p.caption ? esc(p.caption) : ""}${p.location ? ` <span class="loc">${esc(p.location)}</span>` : ""}</p>
  ${tech(p) ? `<p class="tech">${esc(tech(p))}</p>` : ""}
</figcaption>`;

// Pack photos into justified rows of 2–3 (never 1), by aspect ratio
function rows(photos, target = 2.7) {
  const out = []; let row = [];
  for (const p of photos) {
    row.push(p);
    const sum = row.reduce((s, q) => s + ar(q), 0);
    if ((sum >= target && row.length >= 2) || row.length === 3) { out.push(row); row = []; }
  }
  if (row.length) out.length && row.length === 1 ? out.at(-1).push(...row) : out.push(row);
  return out;
}

function renderRow(c, row, num, cls = "") {
  const sum = row.reduce((s, p) => s + ar(p), 0);
  return `<section class="row ${cls}" style="--sum:${sum.toFixed(3)}">${row.map(p =>
    `<figure style="--ar:${ar(p).toFixed(4)}">${pic(c, p, `(min-width: 760px) ${Math.round(100 * ar(p) / sum)}vw, 100vw`, cls === "lead")}${cap(p, num(p))}</figure>`).join("")}</section>`;
}

const head = ({ title, desc, og }) => `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><script>document.documentElement.classList.add("js")</script>
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">${og ? `<meta property="og:image" content="${og}">` : ""}
<link rel="preload" href="/assets/fonts/fraunces.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/assets/site.css">
</head>`;

const topbar = (right = "") => `<nav class="top"><a href="/" class="brand">${esc(cfg.siteName)}</a><span>${right}</span></nav>`;
const foot = `<footer class="foot"><span>${esc(cfg.siteName)} — ${esc(cfg.tagline)}</span><span>Vol. ${esc(cfg.volume)}</span></footer>`;
const lightbox = `<div class="lb" hidden>
  <div class="lb-top"><span class="lb-n"></span><div class="lb-btns">
    <button data-a="full">Full resolution</button><button data-a="prev" aria-label="Previous">←</button><button data-a="next" aria-label="Next">→</button><button data-a="close" aria-label="Close">✕</button>
  </div></div>
  <div class="lb-stage"><img alt=""><span class="lb-load"></span></div>
  <div class="lb-cap"></div>
</div>`;

// ---------- country pages ----------
for (const [ci, c] of countries.entries()) {
  const ordered = [...c.photos];
  const ci0 = ordered.findIndex(p => p.cover);
  if (ci0 > 0) ordered.unshift(...ordered.splice(ci0, 1)); // cover opens the story
  const numOf = new Map(ordered.map((p, i) => [p.id, i + 1]));
  const num = p => numOf.get(p.id);

  const lead = ordered.slice(0, Math.min(2, ordered.length));
  const body = rows(ordered.slice(lead.length));
  const places = uniq(ordered.map(area));

  // giant place headers every two rows
  let story = "";
  body.forEach((r, i) => {
    if (i % 2 === 0) {
      const names = uniq([...r, ...(body[i + 1] || [])].map(area));
      if (names.length) story += `<h2 class="chapter"><span class="rn">${roman(i / 2 + 1)}</span>${names.map(esc).join(" <i>·</i> ")}</h2>`;
    }
    story += renderRow(c, r, num);
  });

  const next = countries[(ci + 1) % countries.length];
  const data = ordered.map(p => ({ id: p.id, n: num(p), title: p.title, caption: p.caption, location: p.location, tech: tech(p),
    src: largest(c, p), full: fullUrl(c, p), w: p.w, h: p.h, mb: p.bytes ? +(p.bytes / 1048576).toFixed(1) : null }));
  const cams = uniq(ordered.map(p => p.camera)), lenses = uniq(ordered.map(p => p.lens));

  const html = `${head({ title: `${c.name} — ${cfg.siteName}`, desc: c.intro || `Photographs from ${c.name}`, og: src(c, lead[0], lead[0].widths[Math.min(1, lead[0].widths.length - 1)]) })}
<body>
${topbar(`No. ${pad(c.issue)} · ${ordered.length} frames`)}

<header class="opener">
  <div class="spread" style="--sum:${lead.reduce((s, p) => s + ar(p), 0).toFixed(3)}">
    ${lead.map(p => `<figure style="--ar:${ar(p).toFixed(4)}">${pic(c, p, `${Math.round(100 / lead.length)}vw`, true)}</figure>`).join("")}
  </div>
  <h1 class="title" style="--len:${c.name.length}">${esc(c.name)}</h1>
</header>

<section class="dek">
  <p class="kicker">No. ${pad(c.issue)} — ${places.slice(0, 4).map(esc).join(", ") || esc(cfg.tagline)}</p>
  ${c.intro ? `<p class="lede">${esc(c.intro)}</p>` : ""}
  <p class="byline">Photographs by ${esc(cfg.siteName)}${cams.length ? ` <span>· ${esc(cams.join(", "))}${lenses.length ? `, ${esc(lenses.join(", "))}` : ""}</span>` : ""}</p>
  <div class="leadcaps">${lead.map(p => cap(p, num(p))).join("")}</div>
</section>

<main class="story">
${story}
</main>

<a class="next" href="${countries.length > 1 ? `/${next.slug}` : "/"}"><span>${countries.length > 1 ? `Next — No. ${pad(next.issue)}` : "Back to"}</span><b>${esc(countries.length > 1 ? next.name : "Contents")} →</b></a>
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
const entries = countries.map((c, i) => {
  const picks = [...c.photos.filter(p => p.cover), ...c.photos.filter(p => !p.cover)].slice(0, 3);
  const sum = picks.reduce((s, p) => s + ar(p), 0);
  return `<a class="entry" href="/${c.slug}">
  <h2 class="title" style="--len:${c.name.length}">${esc(c.name)}</h2>
  <div class="strip" style="--sum:${sum.toFixed(3)}">${picks.map(p => `<figure style="--ar:${ar(p).toFixed(4)}">${pic(c, p, `${Math.round(100 * ar(p) / sum)}vw`, i === 0)}</figure>`).join("")}</div>
  <p class="e-meta"><span>No. ${pad(c.issue)}</span><span>${c.photos.length} frames</span><span class="go">Open the roll →</span></p>
</a>`;
}).join("\n");

const home = `${head({ title: `${cfg.siteName} — ${cfg.tagline}`, desc: cfg.tagline })}
<body class="home">
${topbar(`Vol. ${esc(cfg.volume)} · ${countries.length} ${countries.length === 1 ? "country" : "countries"} · ${total} frames`)}
<header class="masthead">
  <h1 class="mh">${esc(cfg.siteName)}</h1>
  <p class="tag">${esc(cfg.tagline)}</p>
</header>
<main class="contents">
  ${entries || `<p class="empty">Nothing developed yet.</p>`}
</main>
${foot}
<script src="/assets/site.js" defer></script>
</body></html>`;
await fs.writeFile("public/index.html", home);
console.log(`built ${countries.length} countr${countries.length === 1 ? "y" : "ies"}, ${total} photos${dev ? " (dev)" : ""}`);
