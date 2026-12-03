// Darkroom shelf list + unlisted lab map drafts
import fs from "node:fs/promises";
import { foldout } from "../foldout.mjs";
import { cfg, esc } from "../lib.mjs";
import { countries, vol, mainIssues, area, sideOf, tapeOrder, head, topbar } from "./core.mjs";

// ---------- Darkroom: a slim shelf list so the upload picker appears instantly (full files load only when needed) ----------
await fs.writeFile("public/admin/shelves.json", JSON.stringify(countries.map(c => ({ slug: c.slug, name: c.name, folder: c.folder, series: c.series || "", month: c.month || "", issue: c.issue, n: c.photos.length }))));

// ---------- lab: unlisted drafts of the illustrated fold-out maps (/lab/maps), not linked, not indexed ----------
{
  const maps = mainIssues.filter(c => c.fold && c.map).map(c => { const F = c.fold, ord = tapeOrder(c);
    const spots = F.order.filter(a => c.map[a]).map((a, i) => { const ph = ord.find(q => area(q) === a && sideOf(q) !== "hidden") || ord.find(q => area(q) === a);
      return { n: i + 1, name: F.spots[a]?.label || a, lat: c.map[a][0], lon: c.map[a][1], icon: F.spots[a]?.icon, dx: F.spots[a]?.dx, dy: F.spots[a]?.dy, href: `/${c.slug}#${ph?.id || ""}` }; });
    return `<section class="lab-m"><h2>${esc(c.name)}</h2>${foldout({ slug: c.slug, title: c.name, kicker: `Volume ${vol(c.issue)} · the fold-out`, box: F.box, spots, seas: F.seas, notes: F.notes })}</section>`; }).join("");
  await fs.mkdir("public/lab/maps", { recursive: true });
  await fs.writeFile("public/lab/maps/index.html", `${head({ title: `Map drafts — ${cfg.siteName}`, desc: "", og: "" }).replace("<head>", '<head><meta name="robots" content="noindex">')}<body class="lab">${topbar("Lab · map drafts")}<main style="padding:2rem var(--gut,1.4rem);display:grid;gap:3rem">${maps}</main><style>.lab-m h2{font:400 2rem/1 var(--display);text-transform:uppercase;margin-bottom:1rem}.fold{width:100%;height:auto;display:block;border:4px solid #111;box-shadow:10px 10px 0 #111}.fo-spot:hover .fo-doodle{transform:scale(1.12)}.fo-doodle{transition:transform .2s}</style></body></html>`);
}
