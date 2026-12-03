// one page per Volume / country
import fs from "node:fs/promises";
import { volumeMap } from "../map.mjs";
import { foldout } from "../foldout.mjs";
import { cfg, esc, pad, spotifyEmbed } from "../lib.mjs";
import { countries, V, isBack, short, label, isFood, food, mainIssues, backIssues, uniq, area, areaHi, src, largest, fullUrl, KIT, mostCommon, L, U, hp_, PT, CT, devTag, phoneLine, tech, ar, ogCard, SIDES, sideOf, sideBand, jcard, tapeOrder, DECK, bgOf, pic, LOGO, head, topbar, foot, lightbox } from "./core.mjs";

// ---------- country pages ----------
for (const [ci, c] of countries.entries()) {
  if (isFood(c)) continue; // the food shelf has its own page
  if (isBack(c)) { // back-issue countries live inside their month's issue; keep /slug as a pointer
    const key = c.month || "undated";
    await fs.mkdir(`public/${c.slug}`, { recursive: true });
    await fs.writeFile(`public/${c.slug}/index.html`, `<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=/back/${key}#${c.slug}"><link rel="canonical" href="/back/${key}#${c.slug}"><a href="/back/${key}#${c.slug}">${esc(c.name)}</a>`);
    continue;
  }
  const ordered = tapeOrder(c);
  Object.assign(KIT, { camera: mostCommon(ordered.map(p => p.camera)), lens: mostCommon(ordered.map(p => p.lens)) });
  const [cover, ...rest] = ordered;
  const numOf = new Map(ordered.map((p, i) => [p.id, i + 1]));
  const frames = ordered.length;

  const feat = (p) => { // V2.0 feature treatments: a = field report, b = flipped halftone, c = colour block + settings strip
    const n = numOf.get(p.id), fol = `${short(c)} · ${U("frame", "Frame")} ${pad(n)}/${pad(frames)}`, t = tech(p);
    return `<figure class="tile feature f-${p.feature}" id="${esc(p.id)}" style="--ar:${ar(p).toFixed(4)}" data-ar="${ar(p).toFixed(4)}" data-bg="${bgOf(p, n)}">
  <div class="fph">${pic(c, p, "(min-width:768px) 67vw, 100vw")}<i class="crop tl"></i><i class="crop tr"></i><i class="crop bl"></i><i class="crop br"></i></div>
  <figcaption>
    <span class="ftab">${fol}</span>
    ${p.feature === "a" ? `<span class="fstamp">${U("field_report", "Field<br>Report")}</span>` : ""}
    ${p.feature === "c" ? `<span class="reg" aria-hidden="true">⊕</span>` : ""}
    <h3>${PT(c, p, "title")}</h3>
    ${p.caption ? `<p class="sub">${PT(c, p, "caption")}</p>` : ""}
    <hr>
    ${p.location ? `<p class="fwhere"><b>${p.feature === "a" ? U("field_note", "Field note") : U("location", "Location")}</b><span>◉ ${PT(c, p, "location")}</span></p>` : ""}
    ${devTag(p) ? `<p class="fwhere">${devTag(p)}</p>` : ""}
    ${t ? `<p class="fstrip">${t.split("  ·  ").map(x => `<span>${esc(x)}</span>`).join("")}</p>` : ""}
    <span class="folio">P.${pad(n * 2 + 2)}</span>
  </figcaption>
</figure>`; };
  const tileOf = (p, k) => p.feature ? feat(p) : `<figure class="tile${p.hero ? " hero" : ""}" id="${esc(p.id)}" style="--ar:${ar(p).toFixed(4)}" data-ar="${ar(p).toFixed(4)}" data-bg="${bgOf(p, k + 1)}">
  ${pic(c, p, "100vw")}
  <figcaption><h3>${PT(c, p, "title")}</h3>${p.caption ? `<p class="sub">${PT(c, p, "caption")}</p>` : ""}<p class="meta">${p.location ? `<span class="where">${PT(c, p, "location")}</span>` : ""}${devTag(p)}${tech(p) ? `<span class="tech">${esc(tech(p))}</span>` : ""}</p></figcaption>
</figure>`;
  const story = SIDES.map(([k]) => { const ps = rest.map((p, i) => [p, i]).filter(([p]) => sideOf(p) === k); return ps.length ? sideBand(k, c, ps.length + (k === sideOf(cover) ? 1 : 0)) + ps.map(([p, i]) => tileOf(p, i)).join("\n") : ""; }).join("\n");
  const shelf = isBack(c) ? backIssues : mainIssues, next = shelf[(shelf.indexOf(c) + 1) % shelf.length];
  const data = ordered.map(p => ({ id: p.id, n: numOf.get(p.id), lq: p.lqip, title: p.title, caption: p.caption, location: p.location, hi: hp_(c, p), tech: [phoneLine(p), tech(p)].filter(Boolean).join("  ·  "),
    src: largest(c, p), full: fullUrl(c, p), w: p.w, h: p.h, mb: p.bytes ? +(p.bytes / 1048576).toFixed(1) : null }));

  const og = await ogCard(c, cover, c.slug);
  const html = `${head({ title: `${c.name} — ${cfg.siteName}`, desc: c.intro || `Photographs from ${c.name}`, og })}
<body>
${topbar(`${label(c)} &nbsp;·&nbsp; ${CT(c, "name")}`)}

<header class="cover" id="${esc(cover.id)}" style="--bg:${bgOf(cover, 0)};--car:${ar(cover).toFixed(4)}">
  <div class="cv-main">
    <div class="frame" style="--ar:${ar(cover).toFixed(4)};view-transition-name:vt-ph-${c.slug}">${pic(c, cover, "(min-width: 900px) 55vw, 100vw", true)}</div>
    <div class="cv-cap"><h3>${PT(c, cover, "title")}</h3>${cover.caption ? `<p class="sub">${PT(c, cover, "caption")}</p>` : ""}${cover.location ? `<p class="meta"><span class="loc">${PT(c, cover, "location")}</span></p>` : ""}</div>
  </div>
  <div class="cv-side">
    <p class="issue">${label(c)}${isBack(c) ? ` <span class="era">Phone era</span>` : ""}</p>
    <h1 class="cname" style="view-transition-name:vt-t-${c.slug};--n:${Math.max(4,c.name.length)}">${CT(c, "name")}</h1>
    ${c.intro ? `<p class="dek">${CT(c, "intro")}</p>` : ""}
    <p class="by">${U("photos_by", `Photographs by ${esc(cfg.author || "")}`)} &nbsp;·&nbsp; ${frames} ${U("frames", "frames")}${KIT.camera ? `<br>${U("shot_on", "Shot on")} ${esc([KIT.camera, KIT.lens].filter(Boolean).join(", "))}` : ""}</p>
    ${spotifyEmbed(c.spotify) ? `<div class="sound"><p class="sound-lbl">♫ Soundtrack for this ${isBack(c) ? "back issue" : "volume"}</p><iframe src="${spotifyEmbed(c.spotify)}" width="100%" height="80" frameborder="0" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy" title="Issue soundtrack"></iframe></div>` : ""}
    ${jcard(c, ordered, "")}
  </div>
</header>
${(() => { // the fold-out map: every place in this Volume, numbered in running order
  const pl = uniq(ordered.map(area)).filter(a => a && c.map?.[a]).map(a => ({ a, p: ordered.find(q => area(q) === a && sideOf(q) !== "hidden") || ordered.find(q => area(q) === a) }));
  const svg = cfg.showMaps && volumeMap(c, pl); if (!svg) return "";
  return `<details class="foldout"><summary><b>${U("map_open", "Unfold the map")}</b><span class="fo-m">${pl.length} ${U("places_n", "places")} · ${U("map_scale", "not to scale, barely to anything")}</span></summary><div class="fo-in">${svg}<ol class="fo-key">${pl.map((x, i) => `<li><a href="#${esc(x.p.id)}"><span class="fk-n">${i + 1}</span>${L(esc(x.a), esc(areaHi(c, x.a)))}</a></li>`).join("")}</ol></div></details>`;
})()}

<main class="essay">
${story}
</main>
${DECK}

<a class="next" href="${shelf.length > 1 ? `/${next.slug}` : "/"}">${LOGO}<span><small>${shelf.length > 1 ? `${U("next", "Next")} — ${label(next)}` : U("back_all", "Back to all issues")}</small><b>${shelf.length > 1 ? CT(next, "name") : esc(cfg.siteName)}</b></span></a>
${foot}
${lightbox()}
<script type="application/json" id="data">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>
<script src="/assets/site.js?v=${V}" defer></script>
</body></html>`;
  await fs.mkdir(`public/${c.slug}`, { recursive: true });
  await fs.writeFile(`public/${c.slug}/index.html`, html);
}
