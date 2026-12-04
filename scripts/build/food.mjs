// Foods from Around the World
import fs from "node:fs/promises";
import { cfg, HI, esc, md } from "../lib.mjs";
import { countries, V, label, isFood, roundish, food, src, largest, fullUrl, L, LB, U, hp_, PT, CT, SITE, tech, ar, pic, LOGO, head, topbar, foot, lightbox } from "./core.mjs";

// ---------- Foods from Around the World: the food shelf. Whatever we ate, all phone, untouched; grouped by country ----------
{
  const flat = [...food.photos].sort((a, b) => a.file.localeCompare(b.file)); // dishes first, in the order we ate them
  const hiName = n => n && (HI.ui?.[`fc_${n}`] || HI.countries?.[countries.find(x => x.name === n && !isFood(x))?.slug]?.name || n);
  // Every plate gets a card: the same dish at a different table is more variety, not a duplicate.
  // Repeats are numbered as helpings (in the order we ate them) and each card names the other tables.
  const uniqD = flat;
  const helpings = p => flat.filter(q => q.title === p.title);
  const ORD = [["1st", "पहली"], ["2nd", "दूसरी"], ["3rd", "तीसरी"], ["4th", "चौथी"], ["5th", "पाँचवीं"]];
  const encore = p => { const g = helpings(p); if (g.length < 2) return ""; const [en, hi] = ORD[g.indexOf(p)] || [`${g.indexOf(p) + 1}th`, `${g.indexOf(p) + 1}वीं`]; return `<span class="fr-encore">${L(`${en} helping`, `${hi} बार`)}</span>`; };
  const elsewhere = p => { const g = helpings(p).filter(q => q !== p); return g.length ? `<p class="mb-w mb-also"><span>${U("also_had", "Also had at")}</span>${g.map(hadAt).join(" · ")}</p>` : ""; };
  const data = uniqD.map((p, i) => ({ id: p.id, n: i + 1, lq: p.lqip, title: p.title, caption: p.caption, location: [p.origin && `Origin: ${p.origin}`, p.location ? `Eaten at ${[p.location, p.country].filter(Boolean).join(", ")}` : `Eaten somewhere in ${p.country || "the world"}`].filter(Boolean).join("  ·  "), hi: { ...hp_(food, p), location: [hp_(food, p).origin && `मूल: ${hp_(food, p).origin}`, `खाया: ${hp_(food, p).location || hiName(p.country) + " में कहीं"}`].filter(Boolean).join("  ·  ") }, tech: "", src: largest(food, p), full: p.crop ? "" : fullUrl(food, p), w: p.w, h: p.h, mb: p.bytes ? +(p.bytes / 1048576).toFixed(1) : null }));
  // "Had at Venue, City (Country)" or "Had somewhere in Country"
  const CANDY = [["#F4EF32", "#111"], ["#20C9C3", "#111"], ["#F5228D", "#111"], ["#F04424", "#fff"], ["#164BFF", "#fff"], ["#A5D928", "#111"]];
  const COURSES = [["starter", "Starters & Snacks", "शुरुआत और चखना"], ["main", "Mains", "मुख्य पकवान"], ["sweet", "Sweets", "मिठाइयाँ"], ["drink", "Drinks", "पेय"]];
  const hadAt = p => p.location ? L(`${esc(p.location)}${p.country && !p.location.includes(p.country) ? `, ${esc(p.country)}` : ""}`, `${hp_(food, p).location ? esc(hp_(food, p).location) : esc(p.location)}${p.country && !p.location.includes(p.country) ? `, ${esc(hiName(p.country))}` : ""}`)
    : L(`somewhere in ${esc(p.country || "the world")}`, `${esc(hiName(p.country) || "दुनिया")} में कहीं`);
  const ctryHi = n => { const c = countries.find(x => x.name === n && !isFood(x)); return c ? CT(c, "name") : L(esc(n), HI.ui?.[`fc_${n}`] && esc(HI.ui[`fc_${n}`])); };
  const html = `${head({ title: `Foods from Around the World — ${cfg.siteName}`, desc: "A culinary journey: whatever we have eaten around the world so far, shot on the phone.", og: "" })}
<body class="foodpage table">
${topbar(U("food_h", "Foods from Around the World"))}
<link href="https://fonts.googleapis.com/css2?family=Monoton&family=Neonderthaw&family=Permanent+Marker&display=swap" rel="stylesheet">
<header class="fr-sign">
  <div class="neon" role="heading" aria-level="1"><span class="n1">${U("food_eats", "Eats")}</span><span class="n2">${U("food_h", "Foods from Around the World")}</span><span class="n3"><i></i>${U("food_open", "Open late")} · ${roundish(uniqD.length)} ${U("food_served", "served")}</span></div>
  <button type="button" class="fr-hungry">${U("hungry", "I'm feeling hungry")} ▸</button>
  <details class="fr-about"><summary>${U("food_what", "What is this?")}</summary>${LB(md(cfg.foodIntro || ""), SITE("foodIntro") && md(SITE("foodIntro")))}</details>
</header>
<nav class="fr-moods" aria-label="Moods">${[["", "Everything", "सब कुछ"], ["sweet", "Sweet tooth", "मीठा"], ["savoury", "Savoury", "नमकीन"], ["spicy", "Fire", "तीखा"], ["tangy", "Sour & tangy", "खट्टा"], ["fried", "Fried & crunchy", "तला-कुरकुरा"], ["creamy", "Creamy", "मलाईदार"], ["boozy", "Boozy", "नशीला"], ["caffeinated", "Caffeinated", "कैफ़ीन"]].map(([k, en, hi]) => `<button type="button" data-mood="${k}" aria-pressed="${k ? "false" : "true"}">${L(en, hi)}</button>`).join("")}</nav>
<main class="fr-wall" id="wall">
${uniqD.map(p => { const k = [...p.id].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7), [c, t] = CANDY[k % CANDY.length];
  return `<figure class="fr-d" data-m="${(p.moods || []).join(" ")}" style="--ar:${ar(p).toFixed(3)};--c:${c};--t:${t};--r:${((k >> 4) % 7 - 3) * .6}deg"><div class="fr-in"><div class="fr-front">${pic(food, p, "(min-width:1200px) 40vw, (min-width:768px) 50vw, 100vw")}${p.origin ? `<span class="fr-stamp">${PT(food, p, "origin")}</span>` : ""}${encore(p)}<figcaption><b>${PT(food, p, "title")}</b></figcaption></div>
<div class="fr-back" aria-hidden="true"><p class="mb-k">${U("menu", "On the plate")}</p><h3>${PT(food, p, "title")}</h3>${p.origin ? `<p class="mb-o">${U("origin", "Origin")}: ${PT(food, p, "origin")}</p>` : ""}${p.how ? `<h4>${U("how", "How it's made")}</h4><p class="mb-how">${PT(food, p, "how")}</p>` : ""}<h4>${U("story", "Beyond the plate")}</h4><p class="mb-d">${PT(food, p, "caption")}</p><p class="mb-w"><span>${U("where_ate", "Where we ate it")}</span>${hadAt(p)}</p>${elsewhere(p)}</div></div><button type="button" class="fr-flip" aria-label="Flip to the menu card">${U("menu_btn", "Menu")}</button></figure>`; }).join("\n") || `<p class="fr-empty">${U("food_empty", "The kitchen's still warming up. First plates land soon.")}</p>`}
</main>
<p class="fr-more" id="more" aria-live="polite">${U("more_plates", "More plates coming out of the kitchen…")}</p>
<script>(function(w){var a=[].slice.call(w.children);for(var i=a.length-1;i>0;i--){var j=Math.random()*(i+1)|0,t=a[i];a[i]=a[j];a[j]=t}a.forEach(function(e,k){if(Math.random()<.17&&+e.style.getPropertyValue("--ar")>.9)e.classList.add("big");w.appendChild(e)})})(document.getElementById("wall"))</script>
<a class="next" href="/">${LOGO}<span><small>${U("back_all", "Back to all issues")}</small><b>${esc(cfg.siteName)}</b></span></a>
${foot}
${lightbox()}
<script type="application/json" id="data">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>
<script src="/assets/site.js?v=${V}" defer></script>
</body></html>`;
  await fs.mkdir("public/food", { recursive: true });
  await fs.writeFile("public/food/index.html", html);
}
