// Food photo cuts: split multi-dish photos into one entry per dish, reframe cluttered or face-bearing shots,
// and give every cut the house "film" grade (warm, lifted, a touch more colour). See scripts/crops.json.
// node scripts/crop.mjs            add what's new (idempotent)
// node scripts/crop.mjs --regrade  re-render every crop with the current grade
import fs from "node:fs";
import sharp from "sharp";
const R = new URL("..", import.meta.url).pathname, regrade = process.argv.includes("--regrade");
const spec = JSON.parse(fs.readFileSync(R + "scripts/crops.json", "utf8"));
const foodF = R + "content/food.json", hiF = R + "i18n/food.json";
const food = JSON.parse(fs.readFileSync(foodF, "utf8")), hi = JSON.parse(fs.readFileSync(hiF, "utf8")); // { country, photos: { <id>: {...} } }
const IMG = R + "public/img/food/", ORIG = R + "originals/" + food.folder + "/";
const rid = () => Math.random().toString(36).slice(2, 7);
const byId = id => food.photos.find(p => p.id === id);
const S = b => sharp(b, { failOn: "none" });
const grade = img => img.modulate({ saturation: 1.12, brightness: 1.02 }).linear([1.04, 1.0, 0.93], [6, 3, 4]).gamma(1.06); // 90s print film: warm, soft blacks

async function cut(buf, box) { // box: fractions, or "auto" for an attention-led square
  const up = await S(buf).rotate().toBuffer({ resolveWithObject: true }), W = up.info.width, H = up.info.height;
  if (box === "auto") { // attention picks the square, then we step in a little for a tighter, plated frame
    const s = Math.min(W, H), sq = await S(up.data).resize(s, s, { fit: "cover", position: sharp.strategy.attention }).toBuffer(), i = Math.round(s * .12);
    return S(sq).extract({ left: i, top: i, width: s - 2 * i, height: s - 2 * i }).toBuffer(); }
  return S(up.data).extract({ left: Math.round(box[0] * W), top: Math.round(box[1] * H), width: Math.round((box[2] - box[0]) * W), height: Math.round((box[3] - box[1]) * H) }).toBuffer();
}
async function render(raw, id, old) {
  const c = await grade(S(raw)).toBuffer({ resolveWithObject: true }), { width, height } = c.info, v = rid();
  const widths = [960, 2400].filter((w, i) => i === 0 || width > 960);
  for (const w of widths) await S(c.data).resize({ width: Math.min(w, width) }).webp({ quality: 82 }).toFile(`${IMG}${id}-${v}-${w}.webp`);
  if (old) for (const w of old.widths || []) fs.rmSync(`${IMG}${id}-${old.v}-${w}.webp`, { force: true });
  const tiny = await S(c.data).resize(24).webp({ quality: 50 }).toBuffer(), { dominant } = await S(c.data).stats();
  return { v, w: width, h: height, widths, bytes: c.data.length, color: "#" + [dominant.r, dominant.g, dominant.b].map(n => n.toString(16).padStart(2, "0")).join(""), lqip: "data:image/webp;base64," + tiny.toString("base64"), raw };
}
const original = P => fs.readFileSync(ORIG + P.file);
let made = 0;
for (const c of spec.crops) {
  const id = `${c.p}-${c.k}`, ex = byId(id), P = byId(c.p);
  if (ex && !regrade) continue;
  const r = await render(await cut(original(P), c.box), id, ex);
  const words = c.inherit ? { title: P.title, caption: P.caption, how: P.how, origin: P.origin, course: P.course } : { title: c.title, caption: c.caption, how: c.how, origin: c.origin, course: c.course };
  const meta = { v: r.v, w: r.w, h: r.h, widths: r.widths, color: r.color, lqip: r.lqip, bytes: r.bytes };
  if (ex) { Object.assign(ex, meta); continue; }
  const e = { ...P, id, ...meta, ...words, crop: c.p, reviewed: true }; delete e.dup; delete e.faceless; delete e.reframed;
  food.photos.splice(food.photos.indexOf(P) + 1, 0, e); made++;
  const ph = hi.photos[c.p] || {};
  hi.photos[id] = c.inherit ? { ...ph } : { ...c.hi, ...(ph.location ? { location: ph.location } : {}) };
}
for (const [pid, o] of Object.entries(spec.parents)) { const P = byId(pid); if (o.hide) P.dup = true; if (o.face && !P.faceless) spec.reframe[pid] = o.face, (spec.faceless ||= []).push(pid); }
const reframes = [...Object.entries(spec.reframe || {}), ...(spec.auto || []).map(id => [id, "auto"])];
for (const [pid, box] of reframes) {
  const P = byId(pid); if (P.reframed && !regrade) continue;
  const src = P.reframed ? null : original(P); if (!src) continue; // regrade of an already-reframed photo would double-cut; skip
  const r = await render(await cut(src, box), pid, P);
  if ((spec.faceless || []).includes(pid)) { const f = ORIG + P.file; await S(await cut(src, box)).jpeg({ quality: 92 }).toFile(f + ".tmp"); fs.renameSync(f + ".tmp", f); P.faceless = true; }
  Object.assign(P, { v: r.v, w: r.w, h: r.h, widths: r.widths, color: r.color, lqip: r.lqip, bytes: r.bytes, reframed: box === "auto" ? "auto" : true });
}
// everything else on the wall: same grade, same frame
for (const P of food.photos.filter(p => p.reviewed && !p.dup && !p.crop && !p.reframed && (!p.graded || regrade))) {
  const r = await render(await cut(original(P), [0, 0, 1, 1]), P.id, P);
  Object.assign(P, { v: r.v, w: r.w, h: r.h, widths: r.widths, color: r.color, lqip: r.lqip, graded: true });
}
fs.writeFileSync(foodF, JSON.stringify(food, null, 2));
fs.writeFileSync(hiF, JSON.stringify(hi, null, 1) + "\n");
console.log("new crops:", made, regrade ? "(regraded all)" : "");
