// npm run add            → process new photos in originals/<Country>/, ask 2 quick questions each
// npm run add -- --quick → no questions (filename = title, caption left blank)
import fs from "node:fs/promises";
import path from "node:path";
import { existsSync } from "node:fs";
import readline from "node:readline/promises";
import sharp from "sharp";
import exifr from "exifr";
import { ORIG, CONTENT, IMG, WIDTHS, PALETTE, cfg, slug, titleOf, loadCountries, saveCountry } from "./lib.mjs";

const quick = process.argv.includes("--quick");
const rl = quick ? null : readline.createInterface({ input: process.stdin, terminal: process.stdin.isTTY });
const lines = rl?.[Symbol.asyncIterator]();
const ask = async (q, def = "") => {
  if (quick) return def;
  process.stdout.write(`   ${q}${def ? ` \x1b[2m[${def}]\x1b[0m` : ""} › `);
  const { value, done } = await lines.next();
  if (done) { process.stdout.write("\n"); return def; }
  return value.trim() || def;
};
const dim = s => `\x1b[2m${s}\x1b[0m`, bold = s => `\x1b[1m${s}\x1b[0m`;
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------- helpers ----------
const fmtShutter = t => !t ? "" : t >= 1 ? `${+t.toFixed(1)}s` : `1/${Math.round(1 / t)}`;
const iso = d => d instanceof Date ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}T${d.toTimeString().slice(0, 8)}` : "";

async function readExif(file) {
  const x = (await exifr.parse(file, { gps: true }).catch(() => null)) || {};
  const make = (x.Make || "").trim(), model = (x.Model || "").trim();
  return {
    camera: model.toLowerCase().startsWith(make.toLowerCase().split(" ")[0]) ? model : [make, model].filter(Boolean).join(" "),
    lens: (x.LensModel || "").trim(),
    focal: x.FocalLength ? `${Math.round(x.FocalLength)}mm` : "",
    aperture: x.FNumber ? `ƒ/${x.FNumber}` : "",
    shutter: fmtShutter(x.ExposureTime),
    iso: x.ISO || "",
    taken: iso(x.DateTimeOriginal || x.CreateDate),
    coords: x.latitude != null && x.longitude != null ? [+x.latitude.toFixed(5), +x.longitude.toFixed(5)] : null,
  };
}

async function placeName(coords) {
  if (!coords) return "";
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=17&lat=${coords[0]}&lon=${coords[1]}`,
      { headers: { "User-Agent": "lvx-photo-portfolio/1.0", "Accept-Language": "en" }, signal: AbortSignal.timeout(5000) });
    const j = await r.json(); const a = j.address || {};
    await sleep(1100); // Nominatim fair-use: 1 req/sec
    const spot = j.name || a.tourism || a.attraction || a.amenity || a.road || "";
    const area = a.neighbourhood || a.suburb || a.quarter || a.city_district || a.city || "";
    return [spot, area].filter((v, i, arr) => v && arr.indexOf(v) === i).join(", ");
  } catch { return ""; }
}

async function writeCaption({ title, place, note, country, exif }) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!note) return "";
  if (!key) return note.charAt(0).toUpperCase() + note.slice(1) + (/[.!?]$/.test(note) ? "" : ".");
  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model: cfg.captionModel || "claude-haiku-5-5", max_tokens: 200,
        messages: [{ role: "user", content:
`You write photo captions for a vintage travel magazine. Write ONE caption, 1–2 sentences, max 35 words, present tense, concrete and sensory, no clichés, no hashtags, no quotation marks, no emojis. Use only the facts given; do not invent names or events.
Title: ${title}
Place: ${place || "unknown"}, ${country}
Time: ${exif.taken || "unknown"}
Photographer's note: ${note}
Reply with the caption only.` }],
      }),
    });
    const j = await r.json();
    return j.content?.[0]?.text?.trim() || note;
  } catch { return note; }
}

async function processImage(src, outDir, id) {
  await fs.mkdir(outDir, { recursive: true });
  const base = sharp(src, { failOn: "none" }).rotate();
  const meta = await sharp(src).metadata();
  const swap = (meta.orientation || 1) >= 5;
  const W = swap ? meta.height : meta.width, H = swap ? meta.width : meta.height;
  const widths = [...new Set(WIDTHS.map(w => Math.min(w, W)))];
  await Promise.all(widths.map(w => base.clone().resize({ width: w }).webp({ quality: 80, effort: 5 }).toFile(path.join(outDir, `${id}-${w}.webp`))));
  const { dominant } = await base.clone().resize(64).stats();
  const lq = await base.clone().resize(24).webp({ quality: 45 }).toBuffer();
  return {
    w: W, h: H, widths,
    color: "#" + [dominant.r, dominant.g, dominant.b].map(v => v.toString(16).padStart(2, "0")).join(""),
    lqip: `data:image/webp;base64,${lq.toString("base64")}`,
  };
}

// ---------- main ----------
await fs.mkdir(CONTENT, { recursive: true });
const existing = await loadCountries();
const folders = existsSync(ORIG) ? (await fs.readdir(ORIG, { withFileTypes: true })).filter(d => d.isDirectory()).map(d => d.name) : [];
if (!folders.length) { console.log("No folders in originals/. Create e.g. originals/Singapore/ and drop JPEGs in."); process.exit(0); }

let added = 0;
for (const folder of folders) {
  const s = slug(folder);
  let c = existing.find(x => x.slug === s);
  const files = (await fs.readdir(path.join(ORIG, folder))).filter(f => /\.(jpe?g|png|tiff?|webp|heic)$/i.test(f)).sort();

  if (!c) {
    if (!files.length) continue;
    console.log(`\n${bold(`New country: ${folder}`)}`);
    const intro = await ask("Intro — a line or two about the trip (enter to skip)");
    c = { name: folder, folder, slug: s, issue: Math.max(0, ...existing.map(x => x.issue)) + 1, intro, color: "", photos: [] };
    c.color = PALETTE[(c.issue - 1) % PALETTE.length];
    existing.push(c);
  }

  // drop entries whose original was deleted
  for (const p of c.photos.filter(p => !files.includes(p.file))) {
    for (const w of p.widths || []) await fs.rm(path.join(IMG, c.slug, `${p.id}-${w}.webp`), { force: true });
    console.log(dim(`   removed ${p.file}`));
  }
  c.photos = c.photos.filter(p => files.includes(p.file));

  const fresh = files.filter(f => !c.photos.some(p => p.file === f));
  if (fresh.length) console.log(`\n${bold(c.name)} ${dim(`— ${fresh.length} new`)}`);

  for (const [i, file] of fresh.entries()) {
    const src = path.join(ORIG, folder, file);
    const exif = await readExif(src);
    const techLine = [exif.camera, exif.focal, exif.aperture, exif.shutter, exif.iso && `ISO ${exif.iso}`].filter(Boolean).join(" · ");
    console.log(`\n ${bold(`[${i + 1}/${fresh.length}] ${file}`)}  ${dim(techLine)}`);

    let title = titleOf(file);
    if (!title) title = await ask("Title? (filename looks like a camera default)", path.parse(file).name);
    const guess = quick ? "" : await placeName(exif.coords);
    const location = await ask("Where exactly?", guess);
    const note = await ask("What's the story? one line, enter to skip");
    const caption = await writeCaption({ title, place: location, note, country: c.name, exif });
    if (caption && !quick) console.log(`   ${dim("caption:")} ${caption}`);

    let id = slug(title) || slug(path.parse(file).name), n = 2;
    while (c.photos.some(p => p.id === id)) id = `${slug(title)}-${n++}`;

    const img = await processImage(src, path.join(IMG, c.slug), id);
    const { size } = await fs.stat(src);
    c.photos.push({ id, file, title, caption, location, note, ...exif, ...img, bytes: size });
    added++;
  }

  // order: numeric filename prefixes win, otherwise capture time
  const numbered = c.photos.every(p => /^\d/.test(p.file));
  c.photos.sort((a, b) => numbered ? a.file.localeCompare(b.file, undefined, { numeric: true }) : (a.taken || "").localeCompare(b.taken || ""));
  await saveCountry(c);
}
rl?.close();
console.log(`\n✓ ${added} photo${added === 1 ? "" : "s"} added. Edit captions any time in content/*.json`);
console.log(dim("  Preview: npm run dev   ·   Publish: git add -A && git commit -m photos && git push"));
