// Refresh stats.json from git history (run locally, where the full history exists):
//   node scripts/stats.mjs --deploys 77 [--redesigns 6 --binned 5]
import { execSync } from "node:child_process";
import fs from "node:fs";
const arg = k => { const i = process.argv.indexOf("--" + k); return i > -1 ? +process.argv[i + 1] : undefined; };
const sh = c => execSync(c, { encoding: "utf8" }).trim();
const old = fs.existsSync("stats.json") ? JSON.parse(fs.readFileSync("stats.json", "utf8")) : {};
const msgs = sh("git log --format=%B%x00").split("\0").filter(s => s.trim());
const times = sh("git log --format=%at").split("\n").map(Number).sort((a, b) => a - b);
// working time = sum of gaps between consecutive commits, ignoring breaks longer than 90 minutes
const minutes = times.slice(1).reduce((m, t, i) => { const gap = (t - times[i]) / 60; return m + (gap <= 90 ? gap : 0); }, 0);
const [added, deleted] = sh("git log --numstat --format=").split("\n").reduce(([a, d], l) => { const [x, y] = l.split("\t"); return [a + (+x || 0), d + (+y || 0)]; }, [0, 0]);
const byClaude = msgs.filter(m => /Co-Authored-By: Claude/.test(m)).length;
const s = {
  updated: new Date().toISOString(),
  days: new Set(times.map(t => new Date(t * 1000).toISOString().slice(0, 10))).size,
  hours: +(minutes / 60).toFixed(1),
  commits: msgs.length, byClaude, byYou: msgs.length - byClaude,
  deploys: arg("deploys") ?? old.deploys ?? msgs.length,
  linesAdded: added, linesDeleted: deleted,
  redesigns: arg("redesigns") ?? old.redesigns ?? 6,
  binned: arg("binned") ?? old.binned ?? 5,
};
// napkin maths for the "fuel bill": ~11 model calls behind every Claude commit (reading, building, testing, screenshotting),
// each a long, mostly cached agentic context at ~1–5 Wh (public per-query estimates are ~0.24–0.34 Wh for a short chat,
// ~2.5 Wh at 10k input tokens). Water: Google's disclosed 0.26 mL per 0.24 Wh of data-centre cooling, ≈1.1 mL per Wh.
s.calls = Math.round(byClaude * 11);
s.kwh = [+(s.calls * 1 / 1000).toFixed(1), +(s.calls * 5 / 1000).toFixed(1)];
s.litres = [+(s.kwh[0] * 1.1).toFixed(1), +(s.kwh[1] * 1.1).toFixed(1)];
fs.writeFileSync("stats.json", JSON.stringify(s, null, 2) + "\n");
console.log(s);
