import fs from "node:fs/promises";
import path from "node:path";
import { existsSync, readdirSync, readFileSync } from "node:fs";

export const ORIG = "originals";

export const cfg = JSON.parse(await fs.readFile("site.config.json", "utf8"));
// Hindi lives next to the content it translates: i18n/ui.json (interface + site copy) and i18n/<slug>.json
// ({ country, photos: { <photo id>: {...} } }). Reassembled here into the shape the build uses.
export const readHi = () => {
  const hi = { ui: {}, site: {}, countries: {}, photos: {} };
  if (!existsSync("i18n")) return hi;
  for (const f of readdirSync("i18n").filter(f => f.endsWith(".json"))) {
    const j = JSON.parse(readFileSync(`i18n/${f}`, "utf8")), slug = f.slice(0, -5);
    if (slug === "ui") Object.assign(hi, { ui: j.ui || {}, site: j.site || {} });
    else { if (j.country && Object.keys(j.country).length) hi.countries[slug] = j.country; for (const [id, v] of Object.entries(j.photos || {})) hi.photos[`${slug}/${id}`] = v; }
  }
  return hi;
};
export const HI = readHi();

export async function loadCountries() {
  if (!existsSync("content")) return [];
  const files = (await fs.readdir("content")).filter(f => f.endsWith(".json"));
  const all = await Promise.all(files.map(async f => JSON.parse(await fs.readFile(path.join("content", f), "utf8"))));
  return all.sort((a, b) => a.issue - b.issue);
}

export const esc = (s = "") => String(s ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
export const pad = n => String(n).padStart(2, "0");
export function vivid(hex, light = 0.38, minSat = 0.5) {
  if (!hex) return null;
  let [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l0 = (max + min) / 2, d = max - min;
  let h = 0, s = d === 0 ? 0 : d / (1 - Math.abs(2 * l0 - 1));
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  s = s < 0.08 ? 0.12 : Math.max(s, minSat); // near-greys stay muted, everything else gets juice
  const c = (1 - Math.abs(2 * light - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = light - c / 2;
  const [R, G, B] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return "#" + [R, G, B].map(v => Math.round((v + m) * 255).toString(16).padStart(2, "0")).join("");
}

// tiny markdown for the bio: paragraphs, *italic*, **bold**, [text](url)
export const md = t => String(t || "").trim().split(/\n\s*\n/).filter(Boolean).map(par => (par.trim().startsWith(">") ? "<blockquote>" + mdInline(par.trim().replace(/^>\s?/gm, "")) + "</blockquote>" : "<p>" + mdInline(par.trim()) + "</p>")).join("");
const mdInline = par => esc(par)
  .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\*(.+?)\*/g, "<i>$1</i>")
  .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>').replace(/\n/g, "<br>");

// any open.spotify.com track/album/playlist/episode link → embed URL
export const spotifyEmbed = url => { const m = String(url || "").match(/open\.spotify\.com\/(?:intl-[a-z-]+\/)?(track|album|playlist|episode|show)\/([A-Za-z0-9]+)/); return m ? `https://open.spotify.com/embed/${m[1]}/${m[2]}?utm_source=generator` : ""; };

// youtube.com/watch?v=ID, youtu.be/ID, /shorts/ID → privacy-friendly embed URL
export const youtubeEmbed = url => { const m = String(url || "").match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/))([A-Za-z0-9_-]{11})/); return m ? `https://www.youtube-nocookie.com/embed/${m[1]}?rel=0` : ""; };
