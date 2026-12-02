// Split multi-dish food photos into one entry per dish, and crop faces out of originals.
// node scripts/crop.mjs  (idempotent: skips crops that exist, face-crops parents once)
import fs from "node:fs";
import sharp from "sharp";
const R = new URL("..", import.meta.url).pathname;
const spec = JSON.parse(fs.readFileSync(R + "scripts/crops.json", "utf8"));
const foodF = R + "content/food.json", hiF = R + "i18n/hi.json";
const food = JSON.parse(fs.readFileSync(foodF, "utf8")), hi = JSON.parse(fs.readFileSync(hiF, "utf8"));
const IMG = R + "public/img/food/", ORIG = R + "originals/" + food.folder + "/";
const rid = () => Math.random().toString(36).slice(2, 7);
const byId = id => food.photos.find(p => p.id === id);

async function render(buf, box, id) {
  const base = sharp(buf, { failOn: "none" }).rotate(), m = await base.metadata();
  const [W0, H0] = (m.orientation || 1) >= 5 ? [m.height, m.width] : [m.width, m.height];
  const left = Math.round(box[0] * W0), top = Math.round(box[1] * H0);
  const width = Math.round((box[2] - box[0]) * W0), height = Math.round((box[3] - box[1]) * H0);
  const cut = await sharp(buf, { failOn: "none" }).rotate().extract({ left, top, width, height }).toBuffer();
  const v = rid(), widths = [960, 2400].filter((w, i) => i === 0 || width > 960);
  for (const w of widths) await sharp(cut).resize({ width: Math.min(w, width) }).webp({ quality: 82 }).toFile(`${IMG}${id}-${v}-${w}.webp`);
  const tiny = await sharp(cut).resize(24).webp({ quality: 50 }).toBuffer();
  const { dominant } = await sharp(cut).stats();
  const hex = "#" + [dominant.r, dominant.g, dominant.b].map(n => n.toString(16).padStart(2, "0")).join("");
  return { cut, v, w: width, h: height, widths, color: hex, lqip: "data:image/webp;base64," + tiny.toString("base64") };
}

let made = 0;
for (const c of spec.crops) {
  const id = `${c.p}-${c.k}`; if (byId(id)) continue;
  const P = byId(c.p), r = await render(fs.readFileSync(ORIG + P.file), c.box, id);
  const { lqip, color, w, h, widths, v } = r;
  const e = { ...P, id, v, w, h, widths, color, lqip, bytes: r.cut.length, title: c.title, caption: c.caption, origin: c.origin, course: c.course, crop: c.p, reviewed: true };
  delete e.dup;
  food.photos.splice(food.photos.indexOf(P) + 1 + made % 1, 0, e); made++;
  const ph = hi.photos["food/" + c.p] || {};
  hi.photos["food/" + id] = { ...c.hi, ...(ph.location ? { location: ph.location } : {}) };
}
for (const [pid, o] of Object.entries(spec.parents)) {
  const P = byId(pid); if (o.hide) P.dup = true;
  if (o.face && !P.faceless) {
    const file = ORIG + P.file, r = await render(fs.readFileSync(file), o.face, pid);
    for (const w of P.widths) fs.rmSync(`${IMG}${pid}-${P.v}-${w}.webp`, { force: true });
    await sharp(r.cut).jpeg({ quality: 92 }).toFile(file + ".tmp"); fs.renameSync(file + ".tmp", file);
    Object.assign(P, { v: r.v, w: r.w, h: r.h, widths: r.widths, color: r.color, lqip: r.lqip, bytes: fs.statSync(file).size, faceless: true });
  }
}
fs.writeFileSync(foodF, JSON.stringify(food, null, 2));
fs.writeFileSync(hiF, JSON.stringify(hi, null, 1) + "\n");
console.log("crops added:", made);
