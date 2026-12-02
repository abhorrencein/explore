// Build a proofs batch for the review app: node scripts/proofs.mjs drafts.json outDir
// drafts.json: { batch, note?, ask?: [{q, choices?}], photos: [{ key:"slug/id", title, caption, location, hero?, questions?: [{q, choices?}] }] }
import fs from "node:fs/promises";
import path from "node:path";
const [draftsPath, out] = process.argv.slice(2);
const d = JSON.parse(await fs.readFile(draftsPath, "utf8"));
await fs.rm(path.join(out, "img"), { recursive: true, force: true }); // keep the desk page itself
await fs.mkdir(path.join(out, "img"), { recursive: true });
const cache = {};
const load = async s => (cache[s] ||= JSON.parse(await fs.readFile(`content/${s}.json`, "utf8")));
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const queue = [];
for (const p of d.photos) {
  const [s, id] = p.key.split("/"), c = await load(s), ph = c.photos.find(x => x.id === id);
  if (!ph) throw new Error("no photo " + p.key);
  const file = `${s}--${id}.webp`;
  await fs.copyFile((await fs.readdir(`public/img/${s}`)).filter(f => f.startsWith(`${id}${ph.v ? "-" + ph.v : ""}-`)).map(f => `public/img/${s}/${f}`).sort()[0], path.join(out, "img", file));
  const m = /^(\d{4})-(\d{2})/.exec(c.month || "");
  queue.push({
    key: p.key, img: "img/" + file, w: ph.w, h: ph.h, file: ph.file,
    where: c.series === "food" ? `Food · ${ph.title}${ph.origin ? " · origin " + ph.origin : ""} · had ${ph.location ? "at " + ph.location + ", " : "somewhere in "}${ph.country || "?"}` : c.series === "back" ? `Back Issue · ${m ? MON[+m[2] - 1] + " " + m[1] : "undated"} · ${c.name}` : `Volume ${String.fromCharCode(64 + c.issue)} · ${c.name}`,
    camera: ph.camera || "", settings: [ph.focal, ph.aperture, ph.shutter, ph.iso && "ISO " + ph.iso].filter(Boolean).join(" · "),
    draft: { title: p.title ?? ph.title, caption: p.caption ?? ph.caption ?? "", location: p.location ?? ph.location ?? "", hero: p.hero ?? !!ph.hero },
    questions: p.questions || [],
  });
}
await fs.writeFile(path.join(out, "queue.json"), JSON.stringify({ batch: d.batch, note: d.note || "", ask: d.ask || [], photos: queue }, null, 1));
console.log(`proofs: ${queue.length} photos → ${out}`);
