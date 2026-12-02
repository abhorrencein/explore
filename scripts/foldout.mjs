// Illustrated fold-out maps: a cartoon tourist map per Volume, drawn as SVG at build time.
// Real coastline (Natural Earth, simplified hard so it looks hand-drawn), every photo place as a doodle with a ribbon label,
// a dotted road in running order, fold creases, a compass and a cartouche. Positions are town-level and nudged for legibility.
import { readFileSync } from "node:fs";
import { feature } from "topojson-client";

const T = JSON.parse(readFileSync("node_modules/world-atlas/countries-10m.json", "utf8"));
const WORLD = feature(T, T.objects.countries).features;

const rdp = (pts, eps) => { // Ramer–Douglas–Peucker: fewer points = wobblier, friendlier coast
  if (pts.length < 3) return pts;
  const [a, b] = [pts[0], pts.at(-1)], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
  let i0 = 0, dmax = 0;
  for (let i = 1; i < pts.length - 1; i++) { const d = Math.abs(dy * pts[i][0] - dx * pts[i][1] + b[0] * a[1] - b[1] * a[0]) / L; if (d > dmax) { dmax = d; i0 = i; } }
  return dmax > eps ? [...rdp(pts.slice(0, i0 + 1), eps).slice(0, -1), ...rdp(pts.slice(i0), eps)] : [a, b];
};
const smooth = pts => { // closed Catmull-Rom → cubic Béziers: rounded, cartoon edges
  const n = pts.length; let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d + "Z";
};

// ---------- doodles: tiny original line drawings, centred on 0,0, about 90 px across ----------
const S = 'stroke="#111" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"';
export const DOODLES = {
  dome: `<path d="M-34 30h68v-34h-68z" fill="#F7F3E9" ${S}/><path d="M-22-4a22 22 0 0 1 44 0" fill="#F4EF32" ${S}/><path d="M0-26v-10" ${S}/><path d="M-24 30v-18a6 6 0 0 1 12 0v18M12 30v-18a6 6 0 0 1 12 0v18M-6 30v-14a6 6 0 0 1 12 0v14" fill="#F5228D" ${S}/><path d="M-44 36q22-8 44 0t44 0" fill="none" ${S}/>`,
  fort: `<path d="M-26 34v-44h52v44z" fill="#E9C48A" ${S}/><path d="M-30-10h60v-8h-8v-6h-8v6h-8v-6h-8v6h-8v-6h-8v6h-8v-6h-4z" fill="#E9C48A" ${S}/><path d="M-8 34v-16a8 8 0 0 1 16 0v16" fill="#111"/><circle cx="-14" cy="2" r="3" fill="#111"/><circle cx="14" cy="2" r="3" fill="#111"/><path d="M0-24v-16l14 5-14 5" fill="#F5228D" ${S}/>`,
  pots: `<path d="M-30 30q-12-22 2-34h16q14 12 2 34z" fill="#D9824A" ${S}/><path d="M-26-4v-6h12v6" fill="#D9824A" ${S}/><path d="M4 30q-14-26 4-40h18q18 14 4 40z" fill="#C96A36" ${S}/><path d="M8-10v-8h18v8" fill="#C96A36" ${S}/><path d="M-20-4l-6-26M30-10l8-24" ${S} stroke="#2E8B57"/><path d="M-30 12h22M6 6h28" ${S} stroke-width="2"/>`,
  peaks: `<path d="M-46 32 -14-28 4 2 18-20 46 32z" fill="#B08968" ${S}/><path d="M-22-14-14-28-6-14l-4-2-4 4-4-4z" fill="#F7F3E9" ${S} stroke-width="2"/><path d="M-4 32q6-14 2-26" fill="none" ${S} stroke-width="2"/><circle cx="24" cy="-2" r="3" fill="#111"/><path d="M24 1v9M24 10l-3 6M24 10l3 6M20 5h8" ${S} stroke-width="2"/>`,
  palm: `<path d="M-40 30q40-16 80 0z" fill="#20C9C3" ${S}/><path d="M-12 26q4-28-2-46" fill="none" ${S} stroke-width="4"/><path d="M-14-20q-18-10-30 2M-14-20q-12 2-18 18M-14-20q14-12 30-4M-14-20q14 2 20 18M-14-20q0-14 10-20" fill="none" stroke="#2E8B57" stroke-width="5" stroke-linecap="round"/><path d="M16 22q6-4 12 0M-30 24q6-4 12 0" fill="none" stroke="#F7F3E9" stroke-width="2"/>`,
  dunes: `<path d="M-50 30q20-34 46-18q20-24 54 18z" fill="#F2B45B" ${S}/><path d="M-20 4q10-6 18 2M14-4q10-4 18 6" fill="none" ${S} stroke-width="2"/><g transform="translate(10 18)"><path d="M-18 0h30l4-8h-12l-6-6h-10z" fill="#C8102E" ${S} stroke-width="2.5"/><circle cx="-12" cy="2" r="4" fill="#111"/><circle cx="8" cy="2" r="4" fill="#111"/></g>`,
};
const pickup = (x, y, r = 0) => `<g transform="translate(${x} ${y}) rotate(${r})"><path d="M-22 4h44v-10h-14l-6-8h-12l-4 8h-8z" fill="#E9DCC0" ${S} stroke-width="2.5"/><circle cx="-12" cy="6" r="5" fill="#111"/><circle cx="12" cy="6" r="5" fill="#111"/></g>`;

const ribbon = (x, y, text, n, color) => {
  const w = text.length * 13 + 56;
  return `<g transform="translate(${x} ${y}) rotate(-3)"><path d="M${-w / 2 - 14} 2l14-16v32zM${w / 2 + 14} 2l-14-16v32z" fill="#111"/><rect x="${-w / 2}" y="-16" width="${w}" height="34" fill="${color}" stroke="#111" stroke-width="3"/>
<circle cx="${-w / 2 + 18}" cy="1" r="13" fill="#111"/><text x="${-w / 2 + 18}" y="8" text-anchor="middle" font-family="Anton,Impact,sans-serif" font-size="19" fill="#F4EF32">${n}</text>
<text x="${-w / 2 + 40}" y="9" font-family="Anton,Impact,sans-serif" font-size="23" fill="#111" letter-spacing=".5">${text.toUpperCase()}</text></g>`;
};

// spots: [{ n, name, lat, lon, icon, dx, dy, href }] — dx/dy nudge the doodle off the true point (a dot + leader marks the real spot)
export function foldout({ slug, title, kicker, box, spots, seas = [], notes = [], route = true }) {
  const [lon0, lat0, lon1, lat1] = box, W = 1200, k = Math.cos(((lat0 + lat1) / 2) * Math.PI / 180), sx = W / ((lon1 - lon0) * k), H = Math.round((lat1 - lat0) * sx);
  const xy = (lon, lat) => [(lon - lon0) * k * sx, (lat1 - lat) * sx];
  const land = WORLD.map(f => {
    const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
    return polys.map(poly => poly[0]).filter(r => r.some(([x, y]) => x > lon0 - 3 && x < lon1 + 3 && y > lat0 - 3 && y < lat1 + 3))
      .map(r => { const q = r.map(([x, y]) => xy(x, y)), h = q.length >> 1; return [...rdp(q.slice(0, h + 1), 7).slice(0, -1), ...rdp(q.slice(h), 7).slice(0, -1)]; }) // split the closed ring so RDP has two distinct ends
      .filter(r => r.length > 3).map(smooth).join("");
  }).join("");
  const P = spots.map(s => { const [x, y] = xy(s.lon, s.lat); return { ...s, x, y, ix: x + (s.dx || 0), iy: y + (s.dy || 0) }; });
  const road = P.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join("");
  const colors = ["#F5228D", "#F4EF32", "#20C9C3", "#A5D928", "#F04424", "#F7F3E9"];
  const mid = P.length > 1 ? P[Math.floor(P.length / 2) - 1] : null, mid2 = mid && P[P.indexOf(mid) + 1];
  return `<svg class="fold" viewBox="0 0 ${W} ${H}" role="img" aria-label="${title}: illustrated map">
<defs>
<filter id="w-${slug}"><feTurbulence type="fractalNoise" baseFrequency=".03" numOctaves="2" seed="3"/><feDisplacementMap in="SourceGraphic" scale="6"/></filter>
<pattern id="wave-${slug}" width="60" height="28" patternUnits="userSpaceOnUse"><rect width="60" height="28" fill="#5FD3CF"/><path d="M4 16q7-7 14 0t14 0" fill="none" stroke="#111" stroke-width="2" opacity=".35"/></pattern>
<pattern id="sand-${slug}" width="16" height="16" patternUnits="userSpaceOnUse"><rect width="16" height="16" fill="#F6E3B4"/><circle cx="4" cy="5" r="1" fill="#111" opacity=".18"/><circle cx="12" cy="12" r="1" fill="#111" opacity=".18"/></pattern>
<linearGradient id="crease-${slug}" x1="0" x2="1"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset=".48" stop-color="#000" stop-opacity=".16"/><stop offset=".5" stop-color="#fff" stop-opacity=".35"/><stop offset=".52" stop-color="#000" stop-opacity=".1"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient>
</defs>
<rect width="${W}" height="${H}" fill="url(#wave-${slug})"/>
<path d="${land}" fill="url(#sand-${slug})" stroke="#111" stroke-width="4" stroke-linejoin="round" filter="url(#w-${slug})"/>
${seas.map(s => { const [x, y] = xy(s.lon, s.lat); return `<text x="${x.toFixed(0)}" y="${y.toFixed(0)}" text-anchor="middle" font-family="Newsreader,Georgia,serif" font-style="italic" font-size="30" fill="#111" opacity=".7" transform="rotate(${s.r || 0} ${x.toFixed(0)} ${y.toFixed(0)})">${s.name}</text>`; }).join("")}
${notes.map(s => { const [x, y] = xy(s.lon, s.lat); return `<text x="${x.toFixed(0)}" y="${y.toFixed(0)}" text-anchor="middle" font-family="IBM Plex Mono,monospace" font-size="17" fill="#111" transform="rotate(${s.r || 0} ${x.toFixed(0)} ${y.toFixed(0)})">${s.text}</text>`; }).join("")}
${route && P.length > 1 ? `<path d="${road}" fill="none" stroke="#F7F3E9" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/><path d="${road}" fill="none" stroke="#111" stroke-width="4" stroke-dasharray="3 12" stroke-linecap="round" stroke-linejoin="round"/>${mid ? pickup((mid.x + mid2.x) / 2, (mid.y + mid2.y) / 2 - 14, Math.atan2(mid2.y - mid.y, mid2.x - mid.x) * 57.3 % 30) : ""}` : ""}
${P.map((p, i) => `<a href="${p.href || "#"}" class="fo-spot"><line x1="${p.x.toFixed(1)}" y1="${p.y.toFixed(1)}" x2="${p.ix.toFixed(1)}" y2="${p.iy.toFixed(1)}" stroke="#111" stroke-width="2.5" stroke-dasharray="1 5" stroke-linecap="round"/><circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="7" fill="#F5228D" stroke="#111" stroke-width="3"/>
<g transform="translate(${p.ix.toFixed(1)} ${p.iy.toFixed(1)})"><g class="fo-doodle">${DOODLES[p.icon] || ""}</g></g>${ribbon(p.ix, p.iy + 62, p.name, p.n, colors[i % colors.length])}</a>`).join("\n")}
<g transform="translate(${W - 96} 100)"><circle r="62" fill="#F7F3E9" stroke="#111" stroke-width="4"/><path d="M0-52 14 0 0 52-14 0Z" fill="#F5228D" ${S}/><path d="M0-52 14 0H-14Z" fill="#111"/><path d="M-52 0 0-10 52 0 0 10Z" fill="#F4EF32" ${S} opacity=".9"/><text y="-68" text-anchor="middle" font-family="Anton,Impact,sans-serif" font-size="26" fill="#111">N</text></g>
<g transform="translate(36 ${H - 150}) rotate(-2)"><rect width="390" height="118" fill="#F7F3E9" stroke="#111" stroke-width="4"/><rect x="8" y="8" width="374" height="102" fill="none" stroke="#111" stroke-width="1.5"/>
<text x="24" y="40" font-family="IBM Plex Mono,monospace" font-size="16" letter-spacing="2" fill="#111">${kicker.toUpperCase()}</text><text x="24" y="92" font-family="Anton,Impact,sans-serif" font-size="50" fill="#111">${title.toUpperCase()}</text></g>
<g transform="translate(${W - 330} ${H - 46})"><rect width="240" height="12" fill="#111"/><rect width="80" height="12" fill="#F7F3E9" stroke="#111" stroke-width="2"/><rect x="160" width="80" height="12" fill="#F7F3E9" stroke="#111" stroke-width="2"/><text y="-10" font-family="IBM Plex Mono,monospace" font-size="15" fill="#111">SCALE: APPROX. DON'T SUE.</text></g>
<rect x="${W / 3 - 40}" width="80" height="${H}" fill="url(#crease-${slug})" pointer-events="none"/><rect x="${2 * W / 3 - 40}" width="80" height="${H}" fill="url(#crease-${slug})" pointer-events="none"/>
</svg>`;
}
