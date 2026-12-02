// Cartoon maps, drawn at build time from Natural Earth (world-atlas, public domain) into plain SVG.
// Wobbly ink outlines come from an SVG displacement filter; pins are numbered stickers; nothing loads at runtime.
import { readFileSync } from "node:fs";
import { feature } from "topojson-client";

const load = res => { const t = JSON.parse(readFileSync(`node_modules/world-atlas/countries-${res}.json`, "utf8")); return feature(t, t.objects.countries).features; };
const W10 = load("10m"), W50 = load("50m");
const ISO = { oman: 512, singapore: 702, egypt: 818, jordan: 400, dubai: 784, nepal: 524, "sri-lanka": 144 };

function projector([lon0, lat0, lon1, lat1], W) { // equirectangular, corrected for latitude
  const k = Math.cos(((lat0 + lat1) / 2) * Math.PI / 180), sx = W / ((lon1 - lon0) * k), H = Math.round((lat1 - lat0) * sx);
  return { H, xy: (lon, lat) => [(lon - lon0) * k * sx, (lat1 - lat) * sx] };
}
function pathOf(f, P, box) {
  const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
  let d = "";
  for (const poly of polys) for (const ring of poly) {
    if (!ring.some(([x, y]) => x >= box[0] - 2 && x <= box[2] + 2 && y >= box[1] - 2 && y <= box[3] + 2)) continue;
    let last = "";
    ring.forEach(([lon, lat], i) => { const [x, y] = P.xy(lon, lat), s = `${x.toFixed(1)} ${y.toFixed(1)}`; if (s !== last) { d += (i ? "L" : "M") + s; last = s; } });
    d += "Z";
  }
  return d;
}
const defs = id => `<defs>
<filter id="ink${id}"><feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="2" seed="7"/><feDisplacementMap in="SourceGraphic" scale="5"/></filter>
<pattern id="sea${id}" width="14" height="14" patternUnits="userSpaceOnUse"><rect width="14" height="14" fill="#20C9C3"/><circle cx="3" cy="3" r="1.2" fill="#111" opacity=".22"/><circle cx="10" cy="10" r="1.2" fill="#111" opacity=".22"/></pattern>
<pattern id="hatch${id}" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><rect width="8" height="8" fill="#F7F3E9"/><path d="M0 0v8" stroke="#111" stroke-width="1.4" opacity=".55"/></pattern>
</defs>`;
const compass = (x, y) => `<g transform="translate(${x} ${y})" class="mp-compass"><circle r="30" fill="#F7F3E9" stroke="#111" stroke-width="3"/><path d="M0-24 7 0 0 24-7 0Z" fill="#F5228D" stroke="#111" stroke-width="2"/><path d="M0-24 7 0H-7Z" fill="#111"/><text y="-34" text-anchor="middle" font-family="Anton,Impact,sans-serif" font-size="20" fill="#111">N</text></g>`;

// a Volume's fold-out: its country in acid yellow among pale neighbours, numbered stickers for every place, a dotted route in running order
export function volumeMap(c, places) {
  const pts = places.filter(p => c.map?.[p.a]); if (!pts.length || !ISO[c.slug]) return "";
  const lats = pts.map(p => c.map[p.a][0]), lons = pts.map(p => c.map[p.a][1]);
  const home = W10.find(f => +f.id === ISO[c.slug]);
  const [[a0, b0], [a1, b1]] = bounds(home);
  let box = [Math.min(a0, ...lons), Math.min(b0, ...lats), Math.max(a1, ...lons), Math.max(b1, ...lats)];
  const pad = Math.max(box[2] - box[0], box[3] - box[1]) * .14; box = [box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad];
  const W = 1000, P = projector(box, W), H = P.H;
  const land = W10.filter(f => f !== home).map(f => pathOf(f, P, box)).filter(Boolean).map(d => `<path d="${d}" fill="#F7F3E9" stroke="#111" stroke-width="2.5" stroke-linejoin="round"/>`).join("");
  // stickers: start at the true spot, then push apart so a dense city doesn't become one blob; leader lines show where they came from
  const R = 22, S = pts.map((p, i) => { const [x, y] = P.xy(c.map[p.a][1], c.map[p.a][0]); return { ...p, n: i + 1, x0: x, y0: y, x, y }; });
  for (let it = 0; it < 220; it++) for (const a of S) for (const b of S) {
    if (a === b) continue; const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || .01, min = R * 2.3;
    if (d < min) { const m = (min - d) / 2 / d; a.x -= dx * m; a.y -= dy * m; b.x += dx * m; b.y += dy * m; }
  }
  S.forEach(s => { s.x = Math.min(W - R - 4, Math.max(R + 4, s.x)); s.y = Math.min(H - R - 4, Math.max(R + 4, s.y)); });
  const route = S.map((s, i) => `${i ? "L" : "M"}${s.x0.toFixed(1)} ${s.y0.toFixed(1)}`).join("");
  return `<svg class="mp" viewBox="0 0 ${W} ${H}" role="img" aria-label="Map of ${c.name} with ${S.length} places">${defs(c.slug)}
<rect width="${W}" height="${H}" fill="url(#sea${c.slug})"/>
<g filter="url(#ink${c.slug})">${land}<path d="${pathOf(home, P, box)}" fill="#F4EF32" stroke="#111" stroke-width="4" stroke-linejoin="round"/></g>
${S.length > 1 ? `<path d="${route}" fill="none" stroke="#111" stroke-width="3" stroke-dasharray="2 9" stroke-linecap="round"/>` : ""}
${S.map(s => `<a href="#${s.p.id}" class="mp-pin"><line x1="${s.x0.toFixed(1)}" y1="${s.y0.toFixed(1)}" x2="${s.x.toFixed(1)}" y2="${s.y.toFixed(1)}" stroke="#111" stroke-width="2"/><circle cx="${s.x0.toFixed(1)}" cy="${s.y0.toFixed(1)}" r="4" fill="#111"/><g transform="translate(${s.x.toFixed(1)} ${s.y.toFixed(1)})"><circle r="${R}" fill="#F5228D" stroke="#111" stroke-width="3"/><text y="8" text-anchor="middle" font-family="Anton,Impact,sans-serif" font-size="24" fill="#111">${s.n}</text></g></a>`).join("")}
${compass(W - 54, 54)}
<g transform="translate(24 ${H - 26})"><rect width="210" height="10" fill="#111"/><rect x="0" width="70" height="10" fill="#F7F3E9" stroke="#111" stroke-width="2"/><rect x="140" width="70" height="10" fill="#F7F3E9" stroke="#111" stroke-width="2"/><text y="-8" font-family="IBM Plex Mono,monospace" font-size="15" fill="#111">SCALE: APPROX. DON'T SUE.</text></g>
</svg>`;
}
function bounds(f) {
  let a0 = 180, b0 = 90, a1 = -180, b1 = -90;
  const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
  for (const poly of polys) for (const [x, y] of poly[0]) { a0 = Math.min(a0, x); a1 = Math.max(a1, x); b0 = Math.min(b0, y); b1 = Math.max(b1, y); }
  return [[a0, b0], [a1, b1]];
}

// the homepage map: Egypt to Singapore. Volumes in acid yellow with stickers; pre-Nikon trips hatched in pencil.
export function regionMap(vols, backs) {
  const box = [24, -4, 108, 36], W = 1200, P = projector(box, W), H = P.H;
  const vIds = new Map(vols.map(c => [ISO[c.slug], c])), bIds = new Set(backs.map(c => ISO[c.slug]).filter(Boolean));
  const paths = W50.map(f => { const d = pathOf(f, P, box); if (!d) return ""; const v = vIds.get(+f.id);
    return v ? "" : `<path d="${d}" fill="${bIds.has(+f.id) ? "url(#hatchR)" : "#F7F3E9"}" stroke="#111" stroke-width="${bIds.has(+f.id) ? 2.5 : 1.6}" stroke-linejoin="round"${bIds.has(+f.id) ? ' stroke-dasharray="5 4"' : ""}/>`; }).join("");
  const volsSvg = vols.map(c => { const f = W50.find(g => +g.id === ISO[c.slug]); if (!f) return ""; const [[a0, b0], [a1, b1]] = bounds(f), [x, y] = P.xy((a0 + a1) / 2, (b0 + b1) / 2);
    return { c, d: pathOf(f, P, box), x, y }; }).filter(Boolean);
  return `<svg class="mp mp-region" viewBox="0 0 ${W} ${H}" role="img" aria-label="Map from Egypt to Singapore">${defs("R")}
<rect width="${W}" height="${H}" fill="url(#seaR)"/>
<g filter="url(#inkR)">${paths}${volsSvg.map(v => `<path d="${v.d}" fill="#F4EF32" stroke="#111" stroke-width="4"/>`).join("")}</g>
${volsSvg.map((v, i) => `<a href="/${v.c.slug}" class="mp-vol"><circle cx="${v.x.toFixed(1)}" cy="${v.y.toFixed(1)}" r="7" fill="#111"/><line x1="${v.x.toFixed(1)}" y1="${v.y.toFixed(1)}" x2="${(v.x + (i % 2 ? -110 : 60)).toFixed(1)}" y2="${(v.y - 75).toFixed(1)}" stroke="#111" stroke-width="3"/><g transform="translate(${(v.x + (i % 2 ? -110 : 60)).toFixed(1)} ${(v.y - 75).toFixed(1)}) rotate(${i % 2 ? 4 : -5})"><rect x="-80" y="-30" width="160" height="60" fill="#F5228D" stroke="#111" stroke-width="4"/><text y="-6" text-anchor="middle" font-family="IBM Plex Mono,monospace" font-size="15" fill="#111">VOL. ${String.fromCharCode(64 + v.c.issue)}</text><text y="22" text-anchor="middle" font-family="Anton,Impact,sans-serif" font-size="26" fill="#111">${v.c.name.toUpperCase()}</text></g></a>`).join("")}
${compass(W - 54, 54)}
</svg>`;
}
