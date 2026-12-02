// Generates public/index.html and public/<country>/index.html from content/*.json
import fs from "node:fs/promises";
import path from "node:path";
import { existsSync } from "node:fs";
import { cfg, loadCountries, esc, pad, roman, wall, vivid, ORIG } from "./lib.mjs";

const dev = process.argv.includes("--dev");
const countries = (await loadCountries()).filter(c => c.photos.length);

// ---------- fonts (self-hosted from @fontsource) ----------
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

// dev: serve originals locally for the full-res view
if (dev) {
  const link = "public/_originals";
  if (!existsSync(link)) await fs.symlink(path.resolve(ORIG), link, "dir");
}

// ---------- helpers ----------
const fmtDay = d => d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
const fmtMonth = d => d.toLocaleDateString("en-GB", { month: "long", year: "numeric" });
function dateRange(c) {
  const ds = c.photos.map(p => wall(p.taken)).filter(Boolean).sort((a, b) => a - b);
  if (!ds.length) return "";
  const a = ds[0], b = ds.at(-1);
  if (a.toDateString() === b.toDateString()) return a.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  return a.getMonth() === b.getMonth()
    ? `${a.getDate()}–${b.getDate()} ${fmtMonth(b)}`
    : `${a.getDate()} ${a.toLocaleDateString("en-GB", { month: "short" })} – ${b.getDate()} ${b.toLocaleDateString("en-GB", { month: "short", year: "numeric" })}`;
}
const monthOf = c => { const d = wall(c.photos.find(p => p.taken)?.taken); return d ? fmtMonth(d) : ""; };
const uniq = a => [...new Set(a.filter(Boolean))];

const src = (c, p, w) => `/img/${c.slug}/${p.id}-${w}.${p.ext || "webp"}`;
const srcset = (c, p) => p.widths.map(w => `${src(c, p, w)} ${w}w`).join(", ");
const largest = (c, p) => src(c, p, p.widths.at(-1));
const fullUrl = (c, p) => dev ? `/_originals/${encodeURIComponent(c.folder)}/${encodeURIComponent(p.file)}`
  : cfg.fullResBase ? cfg.fullResBase.replace(/\/?$/, "/") + encodeURIComponent(c.folder) + "/" + encodeURIComponent(p.file) : "";
const tech = p => [p.camera, p.lens, p.lens?.includes(p.focal) ? "" : p.focal, p.aperture, p.shutter, p.iso && `ISO ${p.iso}`].filter(Boolean).join("  ·  ");

function pic(c, p, sizes, { eager = false, n } = {}) {
  return `<div class="ph" data-id="${esc(p.id)}" style="--ar:${(p.w / p.h).toFixed(4)};--lq:url(${p.lqip})">
  <img src="${src(c, p, p.widths[Math.min(1, p.widths.length - 1)])}" srcset="${srcset(c, p)}" sizes="${sizes}" width="${p.w}" height="${p.h}"
   alt="${esc(p.title)}${p.location ? `, ${esc(p.location)}` : ""}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async"></div>`;
}

function cap(p, n, cls = "") {
  const map = p.coords ? ` <a class="pin" href="https://www.google.com/maps?q=${p.coords[0]},${p.coords[1]}" target="_blank" rel="noopener" aria-label="Open in maps">↗</a>` : "";
  return `<div class="cap ${cls}">
  <span class="num">${pad(n)}</span>
  <h3 class="t">${esc(p.title)}</h3>
  ${p.caption ? `<p class="c">${esc(p.caption)}</p>` : ""}
  ${p.location ? `<p class="loc">${esc(p.location)}${map}</p>` : ""}
  ${tech(p) ? `<p class="tech">${esc(tech(p))}</p>` : ""}
</div>`;
}

// Pick a layout for each photo from its aspect ratio
function plan(photos) {
  const blocks = []; let land = 0;
  const kind = p => { const ar = p.w / p.h; return ar >= 2 ? "pano" : ar < 0.9 ? "portrait" : ar < 1.15 ? "square" : "land"; };
  for (let i = 0; i < photos.length; i++) {
    const p = photos[i], k = kind(p);
    if (k === "portrait" && photos[i + 1] && kind(photos[i + 1]) === "portrait" && (i + 2 >= photos.length || blocks.length % 3 !== 2)) {
      blocks.push({ type: "pair", items: [p, photos[++i]] });
    } else if (k === "land") {
      blocks.push({ type: ["bleed", "wide", "wide-r"][land++ % 3], items: [p] });
    } else blocks.push({ type: k, items: [p] });
  }
  return blocks;
}

const SIZES = {
  bleed: "100vw", pano: "100vw", wide: "(min-width: 900px) 68vw, 100vw", "wide-r": "(min-width: 900px) 68vw, 100vw",
  portrait: "(min-width: 900px) 42vw, 100vw", pair: "(min-width: 700px) 48vw, 100vw", square: "(min-width: 900px) 52vw, 100vw",
};

function renderBlock(c, b, num) {
  const [p, q] = b.items;
  switch (b.type) {
    case "pair":
      return `<section class="b pair"><div>${pic(c, p, SIZES.pair)}${cap(p, num(p))}</div><div>${pic(c, q, SIZES.pair)}${cap(q, num(q))}</div></section>`;
    case "portrait":
      return `<section class="b portrait" style="--plate:${vivid(p.color, 0.34)}">${pic(c, p, SIZES.portrait)}${cap(p, num(p), "big")}</section>`;
    case "bleed": case "pano":
      return `<section class="b ${b.type}">${pic(c, p, SIZES[b.type])}${cap(p, num(p), "row")}</section>`;
    default:
      return `<section class="b ${b.type}">${pic(c, p, SIZES[b.type])}${cap(p, num(p))}</section>`;
  }
}

const head = ({ title, desc, theme, og }) => `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><script>document.documentElement.classList.add("js")</script><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">${og ? `<meta property="og:image" content="${og}">` : ""}
<meta name="theme-color" content="${theme}">
<link rel="preload" href="/assets/fonts/fraunces.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/assets/fonts/fraunces-italic.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/assets/site.css">
</head>`;

const foot = `<footer class="foot"><span>${esc(cfg.siteName)} — ${esc(cfg.tagline)}</span><span>Vol. ${esc(cfg.volume)} · ${new Date().getFullYear()}</span></footer>`;

const lightbox = `<div class="lb" hidden>
  <div class="lb-top"><span class="lb-n"></span><div class="lb-btns">
    <button data-a="full">Full resolution</button><button data-a="prev" aria-label="Previous">←</button><button data-a="next" aria-label="Next">→</button><button data-a="close" aria-label="Close">✕</button>
  </div></div>
  <div class="lb-stage"><img alt=""><span class="lb-load"></span></div>
  <div class="lb-cap"></div>
</div>`;

// ---------- country pages ----------
for (const [ci, c] of countries.entries()) {
  const theme = c.color;
  const cover = c.photos.find(p => p.cover) || c.photos.find(p => p.w / p.h >= 1.15) || c.photos[0];
  const rest = c.photos.filter(p => p !== cover);
  const numOf = new Map(c.photos.map((p, i) => [p.id, i + 1]));
  // story: blocks grouped by day with a dateline when the day changes
  const days = [];
  for (const p of rest) {
    const d = wall(p.taken), key = d ? d.toDateString() : "undated";
    if (!days.length || days.at(-1).key !== key) days.push({ key, date: d, photos: [] });
    days.at(-1).photos.push(p);
  }
  const showDays = days.length > 1;
  const story = days.map((d, i) => `${showDays && d.date ? `<div class="dayline"><span class="rn">${roman(i + 1)}.</span><span class="d">${fmtDay(d.date)}</span><span class="pl">${esc(uniq(d.photos.map(p => p.location?.split(",").at(-1).trim())).slice(0, 4).join(" · "))}</span></div>` : ""}
${plan(d.photos).map(b => renderBlock(c, b, p => numOf.get(p.id))).join("\n")}`).join("\n");

  const cams = uniq(c.photos.map(p => p.camera)), lenses = uniq(c.photos.map(p => p.lens));
  const places = uniq(c.photos.map(p => p.location?.split(",").at(-1).trim()));
  const colophon = [["Frames", pad(c.photos.length)], ["Dates", dateRange(c)], ["Camera", cams.join(", ")], ["Lens", lenses.join(", ")], ["Places", places.slice(0, 6).join(", ")]]
    .filter(r => r[1]).map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join("");
  const next = countries[(ci + 1) % countries.length];

  const data = c.photos.map(p => ({ id: p.id, n: numOf.get(p.id), title: p.title, caption: p.caption, location: p.location, tech: tech(p),
    src: largest(c, p), srcset: srcset(c, p), full: fullUrl(c, p), w: p.w, h: p.h, mb: p.bytes ? +(p.bytes / 1048576).toFixed(1) : null }));

  const html = `${head({ title: `${c.name} — ${cfg.siteName}`, desc: c.intro || `Photographs from ${c.name}`, theme, og: src(c, cover, cover.widths[Math.min(1, cover.widths.length - 1)]) })}
<body style="--theme:${theme}">
<nav class="mini"><a href="/" class="brand">${esc(cfg.siteName)}</a><span>No. ${pad(c.issue)}</span><span class="hide-sm">${esc(monthOf(c))}</span></nav>

<header class="cover">
  <p class="issue"><span>No. ${pad(c.issue)}</span><span>${esc(cfg.tagline)}</span><span>${esc(monthOf(c))}</span></p>
  <h1 class="cname" style="--len:${c.name.length}">${esc(c.name)}</h1>
  <div class="cover-img">${pic(c, cover, "100vw", { eager: true })}</div>
  <p class="cover-cap"><b>${pad(numOf.get(cover.id))}</b> <i>${esc(cover.title)}</i>${cover.caption ? ` — ${esc(cover.caption)}` : ""}${cover.location ? ` <span>${esc(cover.location)}</span>` : ""}</p>
  <div class="dek">
    ${c.intro ? `<p class="lede">${esc(c.intro)}</p>` : "<p></p>"}
    <dl class="colophon">${colophon}</dl>
  </div>
</header>

<main class="story">
${story}
</main>

${countries.length > 1 ? `<a class="next" href="/${next.slug}" style="--theme:${next.color}"><span>Next — No. ${pad(next.issue)}</span><b>${esc(next.name)} →</b></a>` : `<a class="next" href="/"><span>Back to</span><b>Contents →</b></a>`}
${foot}
${lightbox}
<script type="application/json" id="data">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>
<script src="/assets/site.js" defer></script>
</body></html>`;
  await fs.mkdir(`public/${c.slug}`, { recursive: true });
  await fs.writeFile(`public/${c.slug}/index.html`, html);
}

// ---------- home / contents ----------
const total = countries.reduce((s, c) => s + c.photos.length, 0);
const entries = countries.map((c, i) => {
  const cover = c.photos.find(p => p.cover) || c.photos.find(p => p.w / p.h >= 1.15) || c.photos[0];
  return `<a class="entry ${i % 2 ? "flip" : ""}" href="/${c.slug}" style="--theme:${c.color}">
  <div class="e-img">${pic(c, cover, "(min-width: 900px) 58vw, 100vw", { eager: i === 0 })}</div>
  <div class="e-txt">
    <span class="e-no">No. ${pad(c.issue)}</span>
    <h2>${esc(c.name)}</h2>
    ${c.intro ? `<p class="e-dek">${esc(c.intro)}</p>` : ""}
    <p class="e-meta">${esc(dateRange(c))} · ${c.photos.length} frames</p>
    <span class="e-go">Read the roll →</span>
  </div>
</a>`;
}).join("\n");

const home = `${head({ title: `${cfg.siteName} — ${cfg.tagline}`, desc: cfg.tagline, theme: countries[0]?.color || "#D9381E" })}
<body style="--theme:${countries[0]?.color || "#D9381E"}">
<header class="masthead">
  <p class="issue"><span>Vol. ${esc(cfg.volume)}</span><span>${countries.length} ${countries.length === 1 ? "country" : "countries"} · ${total} frames</span><span>${new Date().toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</span></p>
  <h1 class="mh">${esc(cfg.siteName)}</h1>
  <p class="tag">${esc(cfg.tagline)}</p>
</header>
<main class="contents">
  <h2 class="kicker"><span>In this edition</span></h2>
  ${entries || `<p class="empty">Nothing developed yet.</p>`}
</main>
${foot}
<script src="/assets/site.js" defer></script>
</body></html>`;
await fs.writeFile("public/index.html", home);
console.log(`built ${countries.length} countr${countries.length === 1 ? "y" : "ies"}, ${total} photos${dev ? " (dev)" : ""}`);
