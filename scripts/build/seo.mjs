// robots.txt + sitemap
import fs from "node:fs/promises";
import { cfg } from "../lib.mjs";
import { dev, countries, food, mainIssues } from "./core.mjs";
import { total } from "./home.mjs";

export const base = (cfg.siteUrl || "").replace(/\/$/, "");
await fs.writeFile("public/robots.txt", `User-agent: *\nDisallow: /admin\n${base ? `Sitemap: ${base}/sitemap.xml\n` : ""}`);
if (base) await fs.writeFile("public/sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${["/", "/food", ...mainIssues.map(c => "/" + c.slug)].map(u => `  <url><loc>${base}${u}</loc></url>`).join("\n")}\n</urlset>\n`);
console.log(`built ${countries.length} countr${countries.length === 1 ? "y" : "ies"}, ${total} photos${dev ? " (dev)" : ""}`);
