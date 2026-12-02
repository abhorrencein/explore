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
fs.writeFileSync("stats.json", JSON.stringify(s, null, 2) + "\n");
console.log(s);
