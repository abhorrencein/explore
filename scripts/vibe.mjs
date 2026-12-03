// Score every Volume frame for "pop" (brightness + colour), so covers and side tiles rotate through the liveliest frames.
// node scripts/vibe.mjs  → writes p.vib (0–100) into each content/<slug>.json. Side tiles rotate through each side's top 3; cover picks stay hand-chosen (use this list to choose).
import fs from "node:fs";
import sharp from "sharp";
const R = new URL("..", import.meta.url).pathname;
for (const slug of ["oman", "singapore"]) {
  const F = R + `content/${slug}.json`, c = JSON.parse(fs.readFileSync(F, "utf8"));
  for (const p of c.photos.filter(p => p.reviewed)) {
    const file = fs.readdirSync(R + `public/img/${slug}`).find(f => f.startsWith(`${p.id}-`) && f.endsWith("-960.webp"));
    if (!file) continue;
    const { data, info } = await sharp(R + `public/img/${slug}/${file}`).resize(160).raw().toBuffer({ resolveWithObject: true });
    let L = 0, S = 0, n = 0;
    for (let i = 0; i < data.length; i += info.channels) {
      const r = data[i] / 255, g = data[i + 1] / 255, b = data[i + 2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      L += .2126 * r + .7152 * g + .0722 * b; S += mx ? (mx - mn) / mx : 0; n++;
    }
    L /= n; S /= n;
    p.vib = Math.round(100 * (0.55 * Math.min(L / 0.5, 1) + 0.45 * Math.min(S / 0.6, 1)) * (L < 0.22 ? 0.6 : 1));
  }
  const ranked = c.photos.filter(p => p.reviewed && p.side !== "hidden" && p.vib != null).sort((a, b) => b.vib - a.vib);
  fs.writeFileSync(F, JSON.stringify(c, null, 2));
  console.log(slug, ranked.map(p => `${p.vib} ${p.side} ${p.title}`).join("\n  "));
}
