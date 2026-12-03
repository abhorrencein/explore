// Back Issues: one magazine per month of phone-era travel
import fs from "node:fs/promises";
import { cfg, esc, pad, md } from "../lib.mjs";
import { countries, V, short, backIssues, src, largest, fullUrl, devTag, phoneLine, tech, ar, ogCard, pic, LOGO, head, topbar, foot, lightbox } from "./core.mjs";

// ---------- back issues: one magazine per month of travel, every country a short "toastie" (max 10 frames) ----------
export const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const monthLong = key => { const m = /^(\d{4})-(\d{2})$/.exec(key); return m ? `${MONTHS_LONG[+m[2] - 1]} ${m[1]}` : "Undated"; };
export const TOAST = 10;
// a month with several countries is a digest (Reader's Digest energy); the 10-frame cap is per country
export const digest = n => n <= 1 ? "Single Issue" : `${["", "", "Double", "Triple", "Quadruple", "Quintuple", "Sextuple"][n] || n + "×"} Digest`;
export const byMonth = new Map();
for (const c of backIssues) { const k = c.month || "undated"; byMonth.set(k, [...(byMonth.get(k) || []), c]); }
export const backMags = [...byMonth.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([key, cs]) => {
  const stories = cs.map(c => ({ c, ps: c.photos.slice(0, TOAST) }));
  const flat = stories.flatMap(s => s.ps.map(p => ({ c: s.c, p })));
  const pick = flat.find(x => x.p.cover) || flat.find(x => ar(x.p) <= 1.05) || flat[0];
  return { key, stories, cover: pick, frames: stories.reduce((n, s) => n + s.ps.length, 0) };
});
for (const [mi, m] of backMags.entries()) {
  const { c: cc, p: cp } = m.cover, all = m.stories.flatMap(s => s.ps.map(p => ({ c: s.c, p })));
  const numOf = new Map(all.map((x, i) => [x.p.id + "@" + x.c.slug, i + 1]));
  const phonesUsed = [...new Set(all.map(x => x.p.camera).filter(Boolean))];
  const data = all.map(({ c, p }, i) => ({ id: `${c.slug}--${p.id}`, n: i + 1, title: p.title, caption: p.caption, location: [p.location, c.name].filter(Boolean).join(", "),
    tech: [phoneLine(p), [p.focal, p.aperture, p.shutter, p.iso && `ISO ${p.iso}`].filter(Boolean).join("  ·  ")].filter(Boolean).join("  ·  "),
    src: largest(c, p), full: fullUrl(c, p), w: p.w, h: p.h, mb: p.bytes ? +(p.bytes / 1048576).toFixed(1) : null }));
  const bpic = (c, p, sizes, eager) => pic(c, p, sizes, eager).replace(`data-id="${esc(p.id)}"`, `data-id="${esc(c.slug)}--${esc(p.id)}"`);
  const next = backMags[(mi + 1) % backMags.length];
  const og = await ogCard(cc, cp, `back-${m.key}`, `BACK ISSUE · ${monthLong(m.key)}`, m.stories.map(x => x.c.name).join(" · "));
  const html = `${head({ title: `Back Issue · ${monthLong(m.key)} — ${cfg.siteName}`, desc: `In this issue: ${m.stories.map(s => s.c.name).join(", ")}`, og })}
<body class="backmag">
${topbar(`Back Issue &nbsp;·&nbsp; ${monthLong(m.key)} &nbsp;·&nbsp; ${digest(m.stories.length)}`)}
<header class="bm-cover">
  <div class="bm-frame" style="--car:${ar(cp).toFixed(4)}">
    ${bpic(cc, cp, "(min-width:768px) 60vw, 100vw", true)}
    <div class="bm-mast"><span class="bm-logo">${LOGO}${esc(cfg.siteName)}</span><span class="bm-date">Back Issue · ${monthLong(m.key)} · ${digest(m.stories.length)}</span></div>
    <div class="bm-lines">
      <p class="bm-in">In this issue we go to</p>
      <ul>${m.stories.map(s => `<li><a href="#${esc(s.c.slug)}"><b>${esc(s.c.name)}</b>${s.c.intro ? `<span>${esc(s.c.intro)}</span>` : ""}</a></li>`).join("")}</ul>
    </div>
    <span class="bm-price">${digest(m.stories.length)} · ${m.frames} frames · raw from the roll</span>
  </div>
  <aside class="bm-note">${cfg.backNote ? md(cfg.backNote) : ""}<p class="bm-kit">Shot on ${esc(phonesUsed.join(" & ") || "a phone")} · every frame untouched, straight off the camera roll</p></aside>
</header>
<main class="toasts">
${m.stories.map(({ c, ps }, k) => `<section class="toast t${k % 3}" id="${esc(c.slug)}">
  <div class="toast-h"><p class="tk">${pad(k + 1)} / ${pad(m.stories.length)}</p><h2>${esc(c.name)}</h2>${c.intro ? `<p class="td">${esc(c.intro)}</p>` : ""}<p class="tf">${ps.length} frame${ps.length > 1 ? "s" : ""}</p></div>
  <div class="toast-g">${ps.map(p => `<figure class="tg ${ar(p) >= 1.25 ? "wide" : ar(p) < 0.85 ? "tall" : ""}">${bpic(c, p, "(min-width:768px) 30vw, 50vw")}<figcaption><b>${esc(p.title)}</b>${p.caption ? ` ${esc(p.caption)}` : ""}${p.location ? `<span>${esc(p.location)}</span>` : ""}${devTag(p)}</figcaption></figure>`).join("")}</div>
</section>`).join("\n")}
</main>
<a class="next" href="${backMags.length > 1 ? `/back/${next.key}` : "/back"}">${LOGO}<span><small>${backMags.length > 1 ? `Next — Back Issue · ${monthLong(next.key)}` : "Back to the archive"}</small><b>${esc(backMags.length > 1 ? next.stories.map(s => s.c.name).join(" · ") : cfg.siteName)}</b></span></a>
${foot}
${lightbox()}
<script type="application/json" id="data">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>
<script src="/assets/site.js?v=${V}" defer></script>
</body></html>`;
  await fs.mkdir(`public/back/${m.key}`, { recursive: true });
  await fs.writeFile(`public/back/${m.key}/index.html`, html);
}

{ // the archive: a plain list of back issues, linked only from the bottom of About
  const list = backMags.map(m => `<li><a href="/back/${m.key}"><b>${esc(monthLong(m.key))}</b><span>${m.stories.map(s => esc(s.c.name)).join(" · ")}</span><small>${digest(m.stories.length)} · ${m.frames} frames</small></a></li>`).join("");
  await fs.mkdir("public/back", { recursive: true });
  await fs.writeFile("public/back/index.html", `${head({ title: `The archive — ${cfg.siteName}`, desc: "Phone-era back issues", og: "" })}
<body class="backmag">${topbar("The archive")}
<main class="arch"><p class="ak">Phone era · untouched, straight off the camera roll</p><h1>The archive</h1><p class="ad">Trips from before the Nikon. Filed by month, kept small, not the point.</p><ul>${list}</ul><p><a href="/">← Back to the Volumes</a></p></main>
${foot}<script src="/assets/site.js?v=${V}" defer></script></body></html>`);
}
