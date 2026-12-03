// homepage + 404
import fs from "node:fs/promises";
import path from "node:path";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { regionMap } from "../map.mjs";
import { cfg, esc, pad, md, spotifyEmbed, youtubeEmbed } from "../lib.mjs";
import { dev, countries, V, vol, short, label, roundish, food, mainIssues, backIssues, uniq, area, areaHi, src, srcset, isPhone, L, LB, U, PT, CT, SITE, tech, ar, abs, ogCard, sideOf, sideName, tapeOrder, head, IG, foot } from "./core.mjs";
import { backMags } from "./back.mjs";

// ---------- home: 1994 maximalist travel-magazine cover ----------
export const total = mainIssues.reduce((s, c) => s + c.photos.filter(p => !isPhone(p)).length, 0); // Nikon frames only
export const F = cfg;
export const latest = mainIssues.at(-1) || countries.at(-1);
export const homeOg = latest ? await ogCard(latest, latest.photos.find(p => p.cover && p.w / p.h >= 1.2) || latest.photos.find(p => p.w / p.h >= 1.25) || latest.photos[0], "home", `VOLUMES A–${vol(latest.issue)}`, cfg.siteName) : "";
export const homeHead = `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><script>document.documentElement.classList.add("js");try{if(localStorage.getItem("ig-lang")==="hi")document.documentElement.dataset.lang="hi"}catch(e){}</script>
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="build" content="${process.env.VERCEL_GIT_COMMIT_SHA || "dev"}">
<title>${esc(F.siteName)} — by ${esc(F.author || "")}</title><meta name="description" content="${esc(F.tagline)}">
<meta property="og:type" content="website"><meta property="og:title" content="${esc(F.siteName)} — by ${esc(F.author || "")}"><meta property="og:description" content="${esc(F.tagline)}">
${homeOg ? `<meta property="og:image" content="${abs(homeOg)}"><meta name="twitter:card" content="summary_large_image">` : ""}
<link rel="icon" href="data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 40"><path d="M17 3H3v34h14" fill="none" stroke="#F4EF32" stroke-width="5"/></svg>')}">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@700&family=IBM+Plex+Mono:wght@400;500&family=Libre+Franklin:wght@400;500;700&family=Newsreader:ital,opsz,wght@1,6..72,400;1,6..72,500&family=Oswald:wght@500;600;700&family=Teko:wght@500;600&family=Hind:wght@400;500;600&family=Tiro+Devanagari+Hindi:ital@0;1&display=swap" rel="stylesheet">
<link href="https://fonts.googleapis.com/css2?family=Monoton&family=Neonderthaw&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/site.css?v=${V}"><link rel="stylesheet" href="/assets/home.css?v=${V}">
</head>`;

export const TEASE = (() => { const want = ["Koshari", "Pad Thai", "Kunafa", "Nasi Lemak", "Mapo Tofu", "Omani Halwa", "Bánh Xèo", "Biryani", "Amok", "Thakali Thali", "Black Sugar Boba Milk", "Taameya"]; const ok = food.photos.filter(p => p.reviewed && !p.dup); return want.map(w => ok.find(p => p.title === w)).filter(Boolean); })();
export const hp = (c, p, sizes, cls = "", eager = false) => `<div class="hph ${cls}" style="--ar:${ar(p).toFixed(4)}"><img src="${src(c, p, p.widths[Math.min(1, p.widths.length - 1)])}" srcset="${srcset(c, p)}" sizes="${sizes}" width="${p.w}" height="${p.h}" alt="${esc(p.alt || p.title)}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async"></div>`;
export const settings = p => [p.focal, p.aperture, p.shutter, p.iso && `ISO${p.iso}`].filter(Boolean).join(" &nbsp;");

export function coverStory(c, k = 0) {
  // one Volume = a cover photo (shuffled on every visit from its five "pick" frames) + one photo per side + Open.
  const ps = tapeOrder(c), cover0 = ps[0];
  const picks = ps.filter(p => p.pick).length ? ps.filter(p => p.pick) : [cover0];
  const variant = p => `${hp(c, p, "(min-width: 900px) 64vw, 100vw", "big", k === 0)}<span class="cov-cap"><b>${PT(c, p, "title")}</b>${p.location ? `<span>◉ ${PT(c, p, "location")}</span>` : ""}<span class="cs">${settings(p)}</span></span>`;
  const sideTile = key => {
    const xs = ps.filter(p => sideOf(p) === key); if (!xs.length) return "";
    const pool = [...xs].filter(q => !q.pick).sort((a, b) => (b.vib || 0) - (a.vib || 0)).slice(0, 3), top = pool.length ? pool : [xs[0]]; // rotate through the side's liveliest frames
    return `<a class="side-t s-${key}" href="/${c.slug}#side-${key}">${top.map(p => `<template>${hp(c, p, "(min-width: 900px) 28vw, 50vw")}</template>`).join("")}<noscript>${hp(c, top[0], "(min-width: 900px) 28vw, 50vw")}</noscript><span class="st-l"><b>${sideName(key)}</b><small>${xs.length} ${U("frames", "frames")}</small></span></a><script>(function(a){var t=a.querySelectorAll("template");a.prepend(t[Math.random()*t.length|0].content.cloneNode(true))})(document.currentScript.previousElementSibling)</script>`;
  };
  return `
<section class="cov way${k % 2}" id="issue-${pad(c.issue)}">
  <div class="cov-art">
    <span class="tag-issue">${U("volume", "Volume")} ${vol(c.issue)}</span>
    <h2 class="cov-title" style="view-transition-name:vt-t-${c.slug}"><a href="/${c.slug}">${CT(c, "name")}</a></h2>
    <a class="cov-photo" href="/${c.slug}" aria-label="${esc(c.name)}">${picks.map(p => `<template${p === cover0 ? ` data-vt="vt-ph-${c.slug}"` : ""}>${variant(p)}</template>`).join("")}<noscript>${variant(picks[0])}</noscript></a>
    <script>(function(a){var t=a.querySelectorAll("template"),x=t[Math.random()*t.length|0];a.prepend(x.content.cloneNode(true));if(x.dataset.vt)a.style.viewTransitionName=x.dataset.vt})(document.currentScript.previousElementSibling)</script>
    ${c.intro ? `<p class="cov-deck"><span>${CT(c, "intro")}</span></p>` : ""}
  </div>
  <div class="cov-tape">
    <div class="sides">${sideTile("a")}${sideTile("b")}${sideTile("c")}</div>
    <a class="play" href="/${c.slug}">${U("open", "Open")} ${U("volume", "Volume")} ${vol(c.issue)} ▸</a>
  </div>
</section>`;
}

export const places = mainIssues.flatMap(c => uniq(c.photos.map(area)).map(a => ({ a, c, p: c.photos.find(p => area(p) === a && sideOf(p) !== "hidden") || c.photos.find(p => area(p) === a) }))); // never spoil the hidden track
export const tocOf = html => { const xs = [...html.matchAll(/id="(ab-[^"]+)" data-toc="([^"|]*)\|([^"]*)"/g)];
  return xs.length ? `<nav class="toc" aria-label="Contents"><p class="toc-k">${U("toc_k", "Contents")}</p><p class="toc-s">${U("what_tease", "A long story, folded up. Jump to any part, unravel it in order below, or skip it and keep looking at the pictures.")}</p><ol>${xs.map(([, id, en, hi], i) => `<li><a href="#${id}" class="toc-a"><span class="tn">${pad(i + 1)}</span>${L(en, hi)}</a></li>`).join("")}</ol></nav>` : ""; };
export const home0 = `${homeHead}
<body class="mag">
<header class="mast">
  <a class="logo" href="/"><svg class="mark" viewBox="0 0 30 40" aria-hidden="true"><path d="M17 3H3v34h14" fill="none" stroke="currentColor" stroke-width="5"/></svg><span><b>${esc(F.siteName)}</b><small>by ${esc(F.author || "")} — ${L(esc(F.tagline), SITE("tagline"))}</small></span></a>
  <nav><a href="#issues">${U("nav_volumes", "Volumes")}</a><i>/</i><a href="#intro" class="ur-open">${U("nav_about", "About")}</a><i>/</i><a href="/food">${U("nav_food", "Food")}</a><i>/</i><a href="#places">${U("nav_places", "Places")}</a>${IG ? `<i>/</i>${IG}` : ""}</nav>
</header>
<div class="teaser"><p>${U("teaser", `<b>${esc(F.siteName)}</b> is a photo journal by ${esc(F.author || "")}, one country at a time.`)}</p><a href="#intro" class="ur-open">${U("teaser_btn", "What on earth is this? ▸")}</a></div>
<main>
<h1 class="vh">${esc(F.siteName)} — a visual diary by ${esc(F.author || "")}</h1>
<div id="issues">
${mainIssues.map((c, k) => coverStory(c, k)).join("\n") || `<p class="empty">Nothing developed yet.</p>`}
</div>
${(() => { const svg = cfg.showMaps && regionMap(mainIssues, backIssues); return svg ? `<section class="mapsec" id="map"><h2 class="sec">${U("map_h", "The map")}<span>.</span></h2><p class="map-s">${U("map_s", "Everywhere so far, roughly. Yellow: the Volumes, click to go. Pencil hatching: been there before the Nikon. Not to scale, barely to anything.")}</p>${svg}</section>` : ""; })()}
<section class="food-tease ft-neon"><a class="ft-sign" href="/food"><span class="neon"><span class="n1">${U("food_eats", "Eats")}</span><span class="n2">${U("food_h", "Foods from Around the World")}</span><span class="n3"><i></i>${U("food_open", "Open late")} · ${roundish(new Set(food.photos.map(p => p.title)).size)} ${U("food_served", "served")}</span></span><span class="ft-go">${U("food_go", "Pull up a chair")} ▸</span></a><div class="ft-rail-w" aria-hidden="true"><div class="ft-rail">${(r => r + r)(TEASE.map((p, i) => `<a class="ft-t" href="/food" tabindex="-1" style="--c:${["#F4EF32", "#20C9C3", "#F5228D", "#A5D928"][i % 4]}">${hp(food, p, "240px")}<b>${PT(food, p, "title")}</b></a>`).join(""))}</div></div></section>
<section class="issues next-up"><div class="iss next"><span class="no">${U("vol", "Vol.")} ${vol((mainIssues.at(-1)?.issue || 0) + 1)}</span><b>${U("darkroom", "In the darkroom")}</b><small>${U("next_volume", "Next volume developing")}</small></div></section>

<div class="unravel" id="intro">
${F.intro ? `<section class="what" id="what">
  <h2 class="what-h">${L(esc(F.introTitle || "What on earth is this?"), SITE("introTitle") && esc(SITE("introTitle")))}</h2>
  <!--TOC-->
  <div class="what-body">${(() => {
    // "[[claude]]" in the intro = where Claude barges in; without it the box sits at the end
    const box = F.sidebar ? `<aside class="artdept" id="ab-claude" data-toc="Claude barges in|Claude बीच में कूदे" data-step><p class="scratch">${L(esc(F.sidebarTitle || "Record scratch"), SITE("sidebarTitle") && esc(SITE("sidebarTitle")))}</p>${LB(md(F.sidebar), SITE("sidebar") && md(SITE("sidebar")))}</aside>` : "";
    const cut = t => String(t || "").split(/\n*\[\[claude\]\]\n*/);
    const [a, b] = cut(F.intro), [ah, bh] = cut(SITE("intro"));
    return `<div id="ab-what" data-toc="What on earth is this|यह क्या बला है" data-step>${LB(md(a), ah && md(ah))}</div>` + box + (b === undefined ? "" : `<div class="resume" id="ab-verdict" data-toc="The verdict|फ़ैसला" data-step>${LB(md(b), bh && md(bh))}</div>`);
  })()}</div>
</section>` : ""}
<section class="about" id="about" data-later>
  <h2 class="sec">${U("hello", "Hello")}<span>.</span></h2>
  <p class="hello-stat"><b>${mainIssues.length}</b> ${U("volumes", mainIssues.length === 1 ? "volume" : "volumes")} · <b>${total}</b> ${U("frames", "frames")}</p>
  ${(() => { // editor's note in segments: "## Heading" starts one; [[picture]] [[youtube]] [[spotify]] [[gear]] [[shelves]] drop the props in place
    const props = {
      picture: () => { const e = F.editorPic; if (!e) return ""; const big = e.src.replace("{w}", e.widths.at(-1)); return `<figure class="pinned"><a href="${big}" target="_blank" rel="noopener"><span class="tape"></span><span class="ybox"><img src="${e.src.replace("{w}", e.widths[0])}" srcset="${e.widths.map(w => `${e.src.replace("{w}", w)} ${w}w`).join(", ")}" sizes="(max-width:767px) 80vw, 30vw" width="${e.w}" height="${e.h}" alt="${esc(e.caption || "From the editor's shelf")}" loading="lazy" style="background:${e.color} url(${e.lqip}) center/cover"></span></a><span class="stamp-s">Where it started</span>${e.caption ? `<figcaption>${md(e.caption).replace(/<\/?p>/g, "")}</figcaption>` : ""}</figure>`; },
      youtube: () => youtubeEmbed(F.youtube) ? `<div class="vid"><iframe src="${youtubeEmbed(F.youtube)}" title="${esc(F.youtubeLabel || "Video")}" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen loading="lazy"></iframe></div>` : "",
      spotify: () => spotifyEmbed(F.spotify) ? `<iframe class="spot" src="${spotifyEmbed(F.spotify)}" width="100%" height="152" frameborder="0" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy" title="${esc(F.spotifyLabel || "Travel soundtrack")}"></iframe>` : "",
      gear: () => (F.gear || []).length ? `<ul class="gear">${F.gear.map((g, i) => { const h = SITE("gear")?.[i] || {}; return `<li><b>${L(esc(g.name), h.name && esc(h.name))}</b>${g.detail ? `<span>${L(esc(g.detail), h.detail && esc(h.detail))}</span>` : ""}${g.role ? `<i>${L(esc(g.role), h.role && esc(h.role))}</i>` : ""}</li>`; }).join("")}</ul>` : "",
      shelves: () => `<ul class="shelves"><li><i>Vol. A, B…</i><b>Volumes</b><span>Nikon trips. Full photo essays.</span></li><li><i>By month</i><b>Back Issues</b><span>Before the Nikon. Phone frames, max 10 a country.</span></li><li><i>CN.01…</i><b>Cliff Notes</b><span>Phone frames inside a Volume, kept at the back.</span></li></ul>`,
    };
    const split = t => String(t || "").split(/^##\s+/m).map(x => x.trim()).filter(Boolean);
    if (!/^##\s/m.test(F.bio || "")) return `<div class="bio">${md(F.bio)}</div>`; // plain note, old style
    const segsHi = split(SITE("bio"));
    return `<div class="segs">${split(F.bio).map((x, i) => {
      const [h, ...rest] = x.split("\n"), used = [];
      const [hh, ...restH] = (segsHi[i] || "").split("\n");
      // text and [[props]] alternate; the Hindi note keeps the same props in the same order, so text is paired chunk by chunk
      const en = rest.join("\n").split(/\[\[(\w+)\]\]/), hi = restH.join("\n").split(/\[\[(\w+)\]\]/);
      const body = en.map((part, j) => {
        if (j % 2) { const out = props[part] ? props[part]() : ""; if (out) used.push(part); return out; }
        return part.trim() ? LB(md(part), hi.length === en.length && hi[j].trim() && md(hi[j])) : "";
      }).join("");
      return `<section data-step id="ab-${h.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}" data-toc="${esc(h.trim())}|${esc((hh || h).trim())}" class="seg s${i + 1}${used.length ? " has-" + used.join(" has-") : ""}"><p class="seg-n">${pad(i + 1)}</p><h3>${L(esc(h.trim()), hh && esc(hh.trim()))}</h3>${body}</section>`;
    }).join("")}</div>`;
  })()}
  ${(() => { // "It took all this": stats.json (git history, refreshed by scripts/stats.mjs) + live counts from content and code
    if (!existsSync("stats.json")) return "";
    const st = JSON.parse(readFileSync("stats.json", "utf8")), n = x => Number(x).toLocaleString("en-IN");
    const all = countries.flatMap(c => c.photos), nikon = all.filter(p => !isPhone(p)).length, phone = all.length - nikon;
    const gb = all.reduce((a, p) => a + (p.bytes || 0), 0) / 1e9;
    const code = ["scripts", "src", "public/admin/index.html"].flatMap(function ls(p) { return statSync(p).isDirectory() ? readdirSync(p).flatMap(f => ls(`${p}/${f}`)) : /\.(mjs|js|css|html)$/.test(p) ? [p] : []; }).reduce((a, f) => a + readFileSync(f, "utf8").split("\n").length, 0);
    const when = new Date(st.updated).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
    const tiles = [
      [st.hours, "hours of work", "घंटे की मेहनत", st.days === 1 ? "in one very long day" : `across ${st.days} days`, st.days === 1 ? "एक बहुत लंबे दिन में" : `${st.days} दिनों में`],
      [n(st.commits), "commits", "कमिट", `${st.byClaude} by Claude, ${st.byYou} by R.`, `${st.byClaude} Claude के, ${st.byYou} R. के`],
      [n(st.deploys), "deployments", "डिप्लॉयमेंट", "every push went live", "हर पुश सीधा लाइव"],
      [n(st.linesAdded), "lines written", "लाइनें लिखी गईं", `${n(st.linesDeleted)} deleted; the deleting was the good part`, `${n(st.linesDeleted)} मिटाई गईं; असली मज़ा मिटाने में था`],
      [st.redesigns, "redesigns", "बार नया रूप", "beige was never one of them", "बेज रंग एक बार भी नहीं"],
      [st.binned, "features built, then binned", "फ़ीचर बने, फिर कूड़ेदान", "RIP Cliff Notes", "क्लिफ़ नोट्स को श्रद्धांजलि"],
      [nikon, "Nikon frames", "Nikon तस्वीरें", `+ ${phone} phone frames in the bottom drawer`, `+ ${phone} फ़ोन वाली, सबसे नीचे की दराज़ में`],
      [gb.toFixed(2) + " GB", "of full-res originals", "असली साइज़ की तस्वीरें", "untouched, zoomable to 1:1", "बिना छेड़छाड़, 1:1 तक ज़ूम"],
      [n(code), "lines of code today", "लाइनें कोड, आज की तारीख़ में", "after the janitor came through", "सफ़ाई वाले के आने के बाद"],
      [2, "languages", "भाषाएँ", "+ 1 moustached mascot", "+ 1 मूँछों वाला शुभंकर"],
    ];
    return `<section class="tally" id="ab-tally" data-toc="It took all this|इतना सब लगा" data-step>
    <p class="tk">${U("tally_k", "The making of")}</p>
    <h3>${U("tally_h", "It took all this")}</h3>
    <ul>${tiles.map(([v, l, lh, s, sh]) => `<li><b>${esc(String(v))}</b><span>${L(esc(l), esc(lh))}</span><small>${L(esc(s), esc(sh))}</small></li>`).join("")}</ul>
    ${st.kwh ? `<div class="fuel">
      <p class="tk">${U("fuel_k", "The fuel bill (napkin maths)")}</p>
      <ul>
        <li><b>~${n(st.calls)}</b><span>${U("fuel_calls", "AI model calls")}</span><small>${U("fuel_calls_s", "every read, build, test and screenshot")}</small></li>
        <li><b>${st.kwh[0]}–${st.kwh[1]} kWh</b><span>${U("fuel_kwh", "of electricity")}</span><small>${U("fuel_kwh_s", "roughly a geyser running for one to three hours")}</small></li>
        <li><b>${st.litres[0]}–${st.litres[1]} L</b><span>${U("fuel_l", "of cooling water")}</span><small>${U("fuel_l_s", "a few bottles' worth, evaporated for vanity. Worth it.")}</small></li>
      </ul>
      <p class="fn">${U("fuel_fn", `Estimate, not a meter reading: model calls × 1–5 Wh each (a short chatbot prompt is ~0.24–0.34 Wh per <a href="https://cloud.google.com/blog/products/infrastructure/measuring-the-environmental-impact-of-ai-inference" target="_blank" rel="noopener">Google</a> and <a href="https://epoch.ai/gradient-updates/how-much-energy-does-chatgpt-use" target="_blank" rel="noopener">Epoch AI</a>; long agentic contexts cost more), water at Google's ~1.1 mL per Wh for data-centre cooling. Vercel builds are a rounding error.`)}</p>
    </div>` : ""}
    <p class="tu">${U("tally_u", "Last updated")} ${esc(when)} IST</p>
  </section>`;
  })()}
  ${F.links?.length ? `<p class="links">${F.links.map(l => `<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)} ↗</a>`).join("")}</p>` : ""}
  ${F.tech?.length ? `<section class="tech" id="ab-tech" data-toc="The tech, all of it|पूरा तकनीकी ब्योरा" data-step>
    <p class="tk">${U("tech_k", "Under the hood")}</p>
    <h3>${U("tech_h", "The tech, all of it, for no reason")}</h3>
    <p class="tech-s">${U("tech_s", "Everything that makes this site run, by name. Skip freely.")}</p>
    <dl>${F.tech.map(([a, b], i) => { const [ha, hb] = SITE("tech")?.[i] || []; return `<div><dt>${L(esc(a), ha && esc(ha))}</dt><dd>${L(esc(b), hb && esc(hb))}</dd></div>`; }).join("")}</dl>
  </section>` : ""}
  ${F.versions?.length ? `<div class="colophon" id="ab-record" data-toc="Production record|छपाई का रोज़नामचा" data-step>
    <p class="colo-h">${U("prod_record", "Production record")}</p>
    ${F.versions.map((v, i) => { const h = SITE("versions")?.[i] || {}; return `<div class="ver-e${v.current ? " cur" : ""}"><p class="ver-l"><span>${U("version", "Version")} ${esc(v.v)}</span><b>${L(esc(v.name), h.name && esc(h.name))}</b>${v.current ? `<em>${U("status_current", "Status: current edition")}</em>` : ""}</p>${v.when ? `<p class="ver-w">${L(esc(v.when), h.when && esc(h.when))}</p>` : ""}<div class="ver-t">${LB(md(v.text), h.text && md(h.text))}</div></div>`; }).join("")}
    ${F.changelog?.length ? `<details class="clog"><summary>${U("view_log", "View change log")}</summary><ol>${F.changelog.map(([a, b], i) => { const [ha, hb] = SITE("changelog")?.[i] || []; return `<li><span>${pad(i + 1)}</span><p>${L(`<b>${esc(a)}:</b> ${esc(b)}`, ha && `<b>${esc(ha)}:</b> ${esc(hb)}`)}</p></li>`; }).join("")}</ol></details>` : ""}
  </div>` : ""}
</section>
${backMags.length ? `<section class="archive" id="ab-drawer" data-toc="The bottom drawer|सबसे नीचे की दराज़" data-step><p class="ak">${U("drawer_k", "The very bottom drawer")}</p><p>${U("drawer", `Before the Nikon there was a phone and a few trips. They're filed, untouched, in <a href="/back">the archive</a>. Not the point of this place. Just kept.`)}</p></section>` : ""}
<div class="unravel-ctl"><button type="button" class="ur-next"><span class="u-first">${U("ur_first", "Unravel it ▸")}</span><span class="u-more" hidden>${U("ur_next", "Read on ▸")}</span></button><button type="button" class="ur-all">${U("ur_all", "Show everything")}</button><button type="button" class="ur-fold" hidden>${U("ur_fold", "Fold it back up")}</button><span class="ur-n"></span></div>
</div>



<section class="places" id="places">
  <h2 class="sec">${U("places", "Places")}<span>.</span></h2>
  <ul>${places.map(({ a, c, p }, i) => `<li style="--c:${["#F5228D", "#164BFF", "#20C9C3", "#F04424", "#A5D928", "#F4EF32"][i % 6]}"><a href="/${c.slug}#${esc(p.id)}">${L(esc(a), esc(areaHi(c, a)))}<small>${CT(c, "name")}</small></a></li>`).join("")}</ul>
</section>
</main>
${foot}
<script src="/assets/site.js?v=${V}" defer></script>
</body></html>`;
// segment cards carry the same number as their line in the contents, so "06" means the same thing everywhere
export let tocN = 0;
export const home = home0.replace(/id="ab-[^"]+" data-toc="[^"]*"[^>]*>(?:<p class="seg-n">\d+<\/p>)?/g, m => { tocN++; return m.replace(/(<p class="seg-n">)\d+/, (_, x) => x + pad(tocN)); })
  .replace("<!--TOC-->", tocOf(home0));
await fs.writeFile("public/index.html", home);

await fs.writeFile("public/404.html", `${homeHead}
<body class="mag lost">
<header class="mast"><a class="logo" href="/"><svg class="mark" viewBox="0 0 30 40" aria-hidden="true"><path d="M17 3H3v34h14" fill="none" stroke="currentColor" stroke-width="5"/></svg><span><b>${esc(F.siteName)}</b><small>by ${esc(F.author || "")}</small></span></a></header>
<main class="lost-main"><p class="tag-issue">${U("lost_tag", "Error No.404")}</p><h1 class="cov-title">${U("lost_h", "Wrong alley")}</h1>
<div class="lost-ph">${mainIssues.flatMap(c => c.photos.filter(p => p.pick).map(p => `<template>${hp(c, p, "(min-width: 900px) 50vw, 100vw")}<p class="lost-cap">${PT(c, p, "title")}${p.location ? ` · ${PT(c, p, "location")}` : ""}</p></template>`)).join("")}</div><script>(function(a){var t=a.querySelectorAll("template");if(t.length)a.prepend(t[Math.random()*t.length|0].content.cloneNode(true))})(document.currentScript.previousElementSibling)</script>
<p class="lost-txt">${U("lost_txt", `You've wandered into the wrong alley of Muttrah Souq. It happens; the cats will not help. Here's a frame to make up for it. Back to the <a href="/">front cover</a>`)}${mainIssues.length ? ` · ${mainIssues.map(c => `<a href="/${c.slug}">${CT(c, "name")}</a>`).join(", ")}` : ""}.</p></main>
${foot}
<script src="/assets/site.js?v=${V}" defer></script>
</body></html>`);
