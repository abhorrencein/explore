// fade images in as they load
document.querySelectorAll(".ph img").forEach(i => {
  const on = () => i.classList.add("in");
  i.complete ? on() : (i.addEventListener("load", on), i.addEventListener("error", on));
});

// ---------- full-screen essay layout ----------
// Packs photos into rows whose combined aspect ratio matches THIS screen, so every row spans
// the full width and fills the height. Heroes get a row (the whole screen) to themselves.
(function essay() {
  const root = document.querySelector(".essay"); if (!root) return;
  const items = [...root.children]; // tiles plus the tape's side breaks, in order
  const RULE = 6;
  let lastW = 0, lastH = 0;
  const arOf = t => +t.dataset.ar;
  const sum = r => r.reduce((s, t) => s + arOf(t), 0);
  function layout(force) {
    const W = root.clientWidth, bar = document.querySelector(".top")?.offsetHeight || 0, H = innerHeight - bar;
    if (!force && W === lastW && Math.abs(H - lastH) < 140) return; // ignore iOS toolbar wobble
    lastW = W; lastH = H;
    const mobile = W < 768, capH = mobile ? 0 : (W < 1100 ? 78 : 86);
    const avail = H - capH - RULE, target = W / avail;
    // greedy packing toward the screen's own aspect ratio
    const rows = []; let cur = [];
    for (const t of items) {
      if (!t.classList.contains("tile")) { if (cur.length) rows.push(cur); rows.push(t); cur = []; continue; }
      t.classList.remove("sideways", "flip"); t.style.width = ""; t.style.removeProperty("--pw"); t.querySelector(".ph").style.removeProperty("height"); t.querySelector(".ph").style.removeProperty("aspect-ratio");
      if (t.classList.contains("feature") || t.classList.contains("hero")) { if (cur.length) rows.push(cur); rows.push([t]); cur = []; continue; }
      cur.push(t);
      const s = sum(cur);
      if (s >= target * 0.92) { rows.push(cur); cur = []; } // overshoot is fine: the row just gets a bit shorter, still full width
    }
    if (cur.length) rows.push(cur);
    root.replaceChildren();
    let heroN = 0;
    rows.forEach(r => {
      if (!Array.isArray(r)) { root.append(r); return; }
      const row = document.createElement("div"); row.className = "erow";
      row.style.setProperty("--bg", (r.find(t => t.classList.contains("hero")) || r[0]).dataset.bg);
      row.style.setProperty("--caph", capH + "px");
      const t0 = r[0];
      if (t0.classList.contains("feature")) { // 8/12 photo + 4/12 panel (5/8 + 3/8 on tablet), stacked on mobile
        row.classList.add("feat-row");
        const a = arOf(t0), pw = mobile ? W : Math.round(W * (W >= 1200 ? 8 / 12 : 5 / 8));
        const ph = Math.min(pw / a, mobile ? H * 0.86 : H - RULE);
        t0.style.width = W + "px"; t0.style.setProperty("--pw", pw + "px"); t0.style.setProperty("--ph", Math.floor(ph) + "px");
        row.append(t0); root.append(row); return;
      }
      if (r.length === 1 && t0.classList.contains("hero")) {
        row.classList.add("solo-hero");
        const a = arOf(t0), full = H - RULE, pw = Math.min(W, full * a);
        if (!mobile && W - pw >= 300) { // photo at full screen height, title in the colour beside it
          t0.classList.add("sideways"); t0.classList.toggle("flip", heroN % 2 === 1);
          t0.style.width = W + "px"; t0.style.setProperty("--pw", pw + "px");
        } else {
          const cap = mobile ? H * 0.92 : avail;
          if (a > 1 && W / a > cap && W / a / cap <= 1.45) { // nearly fits: go full width, trim a sliver top/bottom
            t0.style.width = W + "px"; t0.querySelector(".ph").style.cssText += `;aspect-ratio:auto;height:${Math.floor(cap)}px`;
          } else t0.style.width = Math.min(W, cap * a) + "px";
        }
        heroN++;
      } else {
        const natural = (W - (r.length - 1) * RULE) / sum(r), cap = mobile ? H * 0.86 : avail;
        if (r.length === 1 && natural > cap && natural / cap <= 1.4 && arOf(t0) > 1) {
          // lone landscape a little too tall for the screen: run it full width, trim top/bottom slightly
          t0.style.width = W + "px"; t0.querySelector(".ph").style.cssText += `;aspect-ratio:auto;height:${Math.floor(cap)}px`;
        } else {
          const h = Math.min(cap, natural);
          r.forEach(t => t.style.width = Math.floor(h * arOf(t)) + "px");
        }
      }
      r.forEach(t => row.append(t));
      root.append(row);
    });
  }
  layout(true);
  // deep links (/oman#photo-id) land after the rows are built
  if (location.hash) { const t = document.getElementById(decodeURIComponent(location.hash.slice(1))); if (t) requestAnimationFrame(() => t.scrollIntoView({ block: "start" })); }
  let raf; addEventListener("resize", () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => layout(false)); });
  addEventListener("orientationchange", () => setTimeout(() => layout(true), 250));
})();

const D = JSON.parse(document.getElementById("data")?.textContent || "[]");
const lb = document.querySelector(".lb");
if (lb && D.length) {
  const $ = s => lb.querySelector(s);
  const stage = $(".lb-stage"), img = stage.querySelector("img"), load = $(".lb-load"), fullBtn = $('[data-a="full"]');
  const pad = n => String(n).padStart(2, "0");
  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  let cur = 0, token = 0, hasFull = false;
  let s = 1, tx = 0, ty = 0; // zoom + pan

  // ---------- zoom / pan maths (transform-origin 0 0) ----------
  const box = () => ({ x: img.offsetLeft, y: img.offsetTop, w: img.offsetWidth, h: img.offsetHeight, W: stage.clientWidth, H: stage.clientHeight });
  const maxScale = () => { const p = D[cur], b = box(); return Math.max(4, b.w ? p.w / b.w * 1.25 : 4); };
  function clamp() {
    const b = box();
    const fit = (len, view, off, t) => len * s <= view ? (view - len * s) / 2 - off : Math.min(-off, Math.max(view - off - len * s, t));
    tx = fit(b.w, b.W, b.x, tx); ty = fit(b.h, b.H, b.y, ty);
  }
  function apply(anim = true) {
    if (s <= 1.001) { s = 1; tx = 0; ty = 0; }
    else clamp();
    img.style.transition = anim ? "transform .25s ease" : "none";
    img.style.transform = s === 1 ? "" : `translate(${tx}px,${ty}px) scale(${s})`;
    stage.classList.toggle("zoomed", s > 1);
    if (s > 1.6) upgrade();
  }
  function zoomAt(cx, cy, next, anim = true) { // cx,cy relative to stage
    const b = box();
    next = Math.min(maxScale(), Math.max(1, next));
    const ux = (cx - b.x - tx) / s, uy = (cy - b.y - ty) / s;
    tx = cx - b.x - ux * next; ty = cy - b.y - uy * next; s = next;
    apply(anim);
  }
  const reset = () => { s = 1; apply(); };

  // swap in the original once you zoom past screen resolution (same layout size, so no jump)
  function upgrade(then) {
    const p = D[cur]; if (!p.full || hasFull) return then?.();
    hasFull = true; const t = token;
    load.textContent = `Loading original${p.mb ? ` · ${p.mb} MB` : ""}…`;
    const pre = new Image();
    pre.onload = () => { if (t !== token) return; img.src = p.full; load.textContent = ""; then?.(); };
    pre.onerror = () => { if (t === token) load.textContent = ""; };
    pre.src = p.full;
  }

  function show(i) {
    cur = (i + D.length) % D.length; token++; hasFull = false;
    const p = D[cur];
    const hi = document.documentElement.dataset.lang === "hi", h = (hi && p.hi) || {}, T = k => h[k] || p[k];
    $(".lb-n").textContent = `${pad(p.n)} / ${pad(D.length)} · ${hi ? "स्क्रॉल, चुटकी या क्लिक से ज़ूम — फिर खींचकर घुमाइए" : "scroll, pinch or click to zoom — drag to move"}`;
    $(".lb-cap").innerHTML = `<span class="t">${esc(T("title"))}</span>${p.caption ? `<span class="c">${esc(T("caption"))}</span>` : ""}<span class="tech">${esc([T("location"), p.tech].filter(Boolean).join("  —  "))}</span>`;
    img.alt = p.title; load.textContent = "";
    // blur-up: the tiny placeholder fills the frame until the real photo has arrived
    stage.style.setProperty("--lq", p.lq ? `url(${p.lq})` : "none");
    stage.classList.add("wait"); const t0 = token;
    img.onload = () => t0 === token && stage.classList.remove("wait");
    img.src = p.src; if (img.complete) stage.classList.remove("wait");
    fullBtn.hidden = !p.full; fullBtn.textContent = `1:1 original${p.mb ? ` · ${p.mb} MB` : ""}`;
    s = 1; apply(false);
    // the open photo lives in the address bar (#!id): share it, reload it, and Back closes it
    const at = `#!${p.id}`;
    if (lb.hidden) history.pushState({ lb: 1 }, "", at); else history.replaceState({ lb: 1 }, "", at);
    lb.hidden = false; document.body.style.overflow = "hidden";
  }
  const shut = () => { token++; lb.hidden = true; document.body.style.overflow = ""; };
  const close = () => { if (history.state?.lb) history.back(); else { shut(); history.replaceState(null, "", `#${D[cur].id}`); } };
  addEventListener("popstate", () => { if (!lb.hidden && !location.hash.startsWith("#!")) shut(); });
  if (location.hash.startsWith("#!")) { const i = D.findIndex(p => p.id === decodeURIComponent(location.hash.slice(2))); if (i > -1) { history.replaceState(null, "", `#${D[i].id}`); show(i); } }
  document.addEventListener("langchange", () => { if (!lb.hidden) show(cur); });

  function oneToOne() {
    const p = D[cur], b = box();
    upgrade(() => zoomAt(b.W / 2, b.H / 2, p.w / box().w));
  }

  document.addEventListener("click", e => {
    const ph = e.target.closest(".ph[data-id]");
    if (ph && !lb.contains(ph)) { const i = D.findIndex(p => p.id === ph.dataset.id); if (i > -1) show(i); return; }
    const a = e.target.closest("[data-a]")?.dataset.a;
    if (a === "close") close(); if (a === "prev") show(cur - 1); if (a === "next") show(cur + 1);
    if (a === "full") s > 1 ? reset() : oneToOne();
    if (a === "share") { const u = location.origin + location.pathname + "#!" + D[cur].id; (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(() => toast(T("Link copied. Forward it like it's a 1998 chain email.", "लिंक कॉपी हो गया। 1998 की चेन-ईमेल की तरह आगे भेजो।")), () => toast(u)); }
  });
  document.addEventListener("keydown", e => {
    if (lb.hidden) return;
    if (e.key === "Escape") s > 1 ? reset() : close();
    if (e.key === "ArrowLeft") show(cur - 1);
    if (e.key === "ArrowRight") show(cur + 1);
    if (e.key === "+" || e.key === "=") zoomAt(box().W / 2, box().H / 2, s * 1.5);
    if (e.key === "-") zoomAt(box().W / 2, box().H / 2, s / 1.5);
    if (e.key === "0") reset();
  });

  // wheel / trackpad zoom
  stage.addEventListener("wheel", e => {
    e.preventDefault();
    const r = stage.getBoundingClientRect();
    zoomAt(e.clientX - r.left, e.clientY - r.top, s * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0022)), false);
  }, { passive: false });

  // pointer: drag to pan, pinch to zoom, tap to toggle zoom, swipe to change photo
  const pts = new Map(); let start = null, pinch = null, moved = false;
  stage.addEventListener("pointerdown", e => {
    if (e.target.closest("button")) return;
    stage.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    moved = false;
    if (pts.size === 1) start = { x: e.clientX, y: e.clientY, tx, ty };
    if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), s }; }
  });
  stage.addEventListener("pointermove", e => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const r = stage.getBoundingClientRect();
    if (pts.size === 2 && pinch) {
      const [a, b] = [...pts.values()];
      zoomAt((a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top, pinch.s * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d, false);
      moved = true; return;
    }
    if (!start) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    if (Math.abs(dx) + Math.abs(dy) > 5) moved = true;
    if (s > 1) { tx = start.tx + dx; ty = start.ty + dy; stage.classList.add("drag"); apply(false); }
  });
  const end = e => {
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId); stage.classList.remove("drag");
    if (pts.size < 2) pinch = null;
    if (pts.size === 0 && start) {
      const dx = e.clientX - start.x, r = stage.getBoundingClientRect();
      if (!moved) s > 1 ? reset() : zoomAt(e.clientX - r.left, e.clientY - r.top, 2.5);
      else if (s === 1 && Math.abs(dx) > 60) show(cur + (dx < 0 ? 1 : -1));
      start = null;
    }
  };
  stage.addEventListener("pointerup", end);
  stage.addEventListener("pointercancel", end);
  addEventListener("resize", () => !lb.hidden && apply(false));
}

// ---------- homepage intro: folded by default, unravelled one step at a time ----------
(function unravel() {
  const root = document.getElementById("intro"); if (!root) return;
  const steps = [...root.querySelectorAll("[data-step]")], later = root.querySelector("[data-later]");
  const next = root.querySelector(".ur-next"), all = root.querySelector(".ur-all"), fold = root.querySelector(".ur-fold"), count = root.querySelector(".ur-n");
  let n = 0;
  function render(scrollTo) {
    steps.forEach((s, i) => s.classList.toggle("shown", i < n));
    if (later) later.classList.toggle("on", steps.some((s, i) => i < n && later.contains(s)));
    root.classList.toggle("open", n > 0);
    next.hidden = n >= steps.length; all.hidden = n >= steps.length; fold.hidden = n === 0;
    next.querySelector(".u-first").hidden = n > 0; next.querySelector(".u-more").hidden = n === 0;
    count.textContent = n ? `${n} / ${steps.length}` : "";
    if (scrollTo) scrollTo.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  next.onclick = () => { n = Math.min(steps.length, n + 1); render(steps[n - 1]); };
  all.onclick = () => { n = steps.length; render(); };
  fold.onclick = () => { n = 0; render(root); };
  document.querySelectorAll(".ur-open").forEach(a => a.addEventListener("click", e => { e.preventDefault(); if (!n) n = 1; render(root); }));
  // contents: jump to any part, unfolding everything up to it
  const jump = id => { const el = document.getElementById(id), i = steps.indexOf(el); if (i < 0) return false; n = Math.max(n, i + 1); render(el); el.tabIndex = -1; el.focus({ preventScroll: true }); return true; };
  // every part ends with a way back up to the contents
  const toc = root.querySelector(".toc");
  if (toc) { toc.id = "contents"; steps.forEach(st => { const a = document.createElement("a"); a.href = "#contents"; a.className = "to-toc"; a.innerHTML = '<span class="l-en">↑ Contents</span><span class="l-hi" lang="hi">↑ फ़ेहरिस्त</span>'; a.onclick = e => { e.preventDefault(); toc.scrollIntoView({ behavior: "smooth", block: "start" }); }; st.append(a); }); }
  root.querySelectorAll(".toc-a").forEach(a => a.addEventListener("click", e => { if (jump(a.hash.slice(1))) { e.preventDefault(); history.replaceState(null, "", a.hash); } }));
  if (location.hash === "#intro" || location.hash === "#about") { n = 1; render(root); }
  else if (!(location.hash.startsWith("#ab-") && jump(location.hash.slice(1)))) render();
  addEventListener("hashchange", () => location.hash.startsWith("#ab-") && jump(location.hash.slice(1)));
})();

// ---------- English ⇄ हिंदी: both languages are in the page; this just flips which one shows ----------
document.querySelectorAll(".lang-t").forEach(b => b.addEventListener("click", () => {
  const root = document.documentElement, hi = root.dataset.lang !== "hi";
  if (hi) root.dataset.lang = "hi"; else delete root.dataset.lang;
  root.lang = hi ? "hi" : "en";
  try { localStorage.setItem("ig-lang", hi ? "hi" : "en"); } catch {}
  document.dispatchEvent(new Event("langchange"));
}));
if (document.documentElement.dataset.lang === "hi") document.documentElement.lang = "hi";

// the contact sheet folds away on phones
if (matchMedia("(max-width:767px)").matches) document.querySelectorAll(".jcard details").forEach(d => d.open = false);

// ---------- stickers lean toward the cursor, a few pixels at most ----------
if (matchMedia("(hover:hover) and (prefers-reduced-motion:no-preference)").matches) {
  const st = [...document.querySelectorAll(".tag-issue,.cov-deck span,.logo,.side-h .flip,.jc-h")];
  let raf = 0, mx = 0, my = 0;
  addEventListener("pointermove", e => { mx = e.clientX; my = e.clientY; raf ||= requestAnimationFrame(() => {
    raf = 0;
    for (const el of st) {
      const r = el.getBoundingClientRect(); if (r.bottom < -200 || r.top > innerHeight + 200) continue;
      const dx = mx - (r.left + r.width / 2), dy = my - (r.top + r.height / 2), d = Math.hypot(dx, dy), k = Math.max(0, 1 - d / 700) * 7 / (d || 1);
      el.style.setProperty("--dx", (dx * k).toFixed(1) + "px"); el.style.setProperty("--dy", (dy * k).toFixed(1) + "px");
    }
  }); }, { passive: true });
}

// ---------- the deck: shows which side is playing; optional clunk on every side change ----------
(function deck() {
  const dk = document.querySelector(".deck"); if (!dk) return;
  const label = dk.querySelector(".deck-side"), btn = dk.querySelector(".deck-snd"), bands = [...document.querySelectorAll(".side-h")];
  let on = false, ac = null, side = "";
  try { on = localStorage.getItem("ig-sound") === "on"; } catch {}
  const paint = () => { btn.setAttribute("aria-pressed", on); btn.innerHTML = on ? '<span class="l-en">Sound on</span><span class="l-hi" lang="hi">आवाज़ चालू</span>' : '<span class="l-en">Sound off</span><span class="l-hi" lang="hi">आवाज़ बंद</span>'; };
  function clunk() { // a tape deck's mechanical clunk: a falling thump plus a burst of hiss
    if (!on) return;
    ac ||= new (window.AudioContext || window.webkitAudioContext)();
    const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
    o.type = "square"; o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(38, t + .12);
    g.gain.setValueAtTime(.18, t); g.gain.exponentialRampToValueAtTime(.001, t + .16); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + .17);
    const n = ac.createBufferSource(), buf = ac.createBuffer(1, ac.sampleRate * .08, ac.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const f = ac.createBiquadFilter(), ng = ac.createGain(); f.type = "highpass"; f.frequency.value = 2400; ng.gain.value = .12;
    n.buffer = buf; n.connect(f).connect(ng).connect(ac.destination); n.start(t + .01);
  }
  btn.onclick = () => { on = !on; try { localStorage.setItem("ig-sound", on ? "on" : "off"); } catch {} paint(); clunk(); };
  const check = () => {
    let s = "SIDE A";
    for (const b of bands) if (b.getBoundingClientRect().top < innerHeight * .5) s = b.classList.contains("s-b") ? "SIDE B" : b.classList.contains("s-c") ? "SIDE C" : b.classList.contains("s-x") ? "HIDDEN" : "SIDE A";
    if (s !== side) { if (side) clunk(); side = s; label.textContent = s; }
  };
  paint(); check(); addEventListener("scroll", () => requestAnimationFrame(check), { passive: true });
})();

// food wall: size each tile's grid rows from its photo shape (dense masonry), and flip tiles to their menu card
(function wall() {
  const w = document.getElementById("wall"); if (!w || !w.classList.contains("fr-wall")) return;
  const fit = () => { const col = w.querySelector(".fr-d:not(.big)")?.getBoundingClientRect().width || 200;
    w.querySelectorAll(".fr-d").forEach(d => { const width = d.offsetWidth || col, pad = parseFloat(getComputedStyle(d).paddingTop) || 0, gap = parseFloat(getComputedStyle(d).marginBottom) || 3, h = Math.max((width - 2 * pad) / (+d.style.getPropertyValue("--ar") || 1) + 2 * pad, 150); d.style.gridRowEnd = "span " + Math.ceil((h + gap) / 6); }); };
  // service in courses: a few plates at a time, more as you reach the end; moods filter the whole menu
  const BATCH = 24, cards = [...w.querySelectorAll(".fr-d")], more = document.getElementById("more");
  let mood = "", shown = BATCH;
  const match = d => !mood || (d.dataset.m || "").split(" ").includes(mood);
  const apply = () => { let n = 0; cards.forEach(d => { const ok = match(d); d.hidden = !ok || n >= shown; if (ok) n++; });
    if (more) more.hidden = n <= shown; fit(); };
  window.__serve = d => { if (!match(d)) { mood = ""; document.querySelectorAll(".fr-moods button").forEach(x => x.setAttribute("aria-pressed", !x.dataset.mood)); }
    const i = cards.filter(match).indexOf(d); if (i >= shown) shown = i + 1; apply(); };
  document.querySelectorAll(".fr-moods button").forEach(b => b.addEventListener("click", () => {
    mood = b.dataset.mood; shown = BATCH; document.querySelectorAll(".fr-moods button").forEach(x => x.setAttribute("aria-pressed", x === b));
    apply(); w.scrollIntoView({ behavior: "smooth", block: "start" }); }));
  const near = () => more && !more.hidden && more.getBoundingClientRect().top < innerHeight + 600;
  const feed = () => { if (near()) { shown += BATCH; apply(); requestAnimationFrame(() => setTimeout(feed, 120)); } }; // keep serving until the kitchen door is off-screen
  if (more && "IntersectionObserver" in window) new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) feed(); }, { rootMargin: "600px 0px" }).observe(more);
  else shown = cards.length;
  addEventListener("scroll", () => { if (near()) feed(); }, { passive: true });
  apply(); addEventListener("resize", () => requestAnimationFrame(fit));
  w.addEventListener("click", e => { const b = e.target.closest(".fr-flip"); if (!b) return; e.stopPropagation(); const d = b.closest(".fr-d"); d.classList.toggle("flipped"); d.querySelector(".fr-back").setAttribute("aria-hidden", !d.classList.contains("flipped")); });
})();

// ---------- the spit-shine: toasts, keys, safelight, tab-away titles, film strip, loupe, the hungry button ----------
const T = (en, hi) => document.documentElement.dataset.lang === "hi" ? hi : en;
function toast(msg) {
  let t = document.querySelector(".toast"); if (!t) { t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status"); document.body.append(t); }
  t.textContent = msg; t.classList.add("on"); clearTimeout(toast.k); toast.k = setTimeout(() => t.classList.remove("on"), 2600);
}
(function polish() {
  const root = document.documentElement, food = document.body.classList.contains("foodpage"), vol = !!document.querySelector(".side-h");
  // safelight: a darkroom's red lamp, remembered per browser
  const sl = document.querySelectorAll(".safelight"), lamp = on => { root.classList.toggle("darkroom", on); sl.forEach(b => b.setAttribute("aria-pressed", on)); try { localStorage.setItem("ig-safelight", on ? "on" : "off"); } catch {} };
  try { if (localStorage.getItem("ig-safelight") === "on") lamp(true); } catch {}
  sl.forEach(b => b.addEventListener("click", () => lamp(!root.classList.contains("darkroom"))));
  // the cord: hangs from the masthead on every page; pull it down to switch the safelight
  const cord = document.createElement("button"); cord.type = "button"; cord.className = "cord"; cord.setAttribute("aria-label", "Pull the safelight cord"); cord.title = "Safelight: pull";
  cord.innerHTML = '<span class="cord-line"></span><span class="cord-bead"></span>'; document.body.append(cord);
  const pull = () => { lamp(!root.classList.contains("darkroom")); cord.setAttribute("aria-pressed", root.classList.contains("darkroom")); };
  cord.setAttribute("aria-pressed", root.classList.contains("darkroom"));
  let y0 = null, dy = 0, dragged = false;
  cord.addEventListener("pointerdown", e => { y0 = e.clientY; dy = 0; dragged = false; cord.setPointerCapture(e.pointerId); cord.classList.add("held"); });
  cord.addEventListener("pointermove", e => { if (y0 == null) return; dy = Math.max(0, Math.min(70, e.clientY - y0)); if (dy > 4) dragged = true; cord.style.setProperty("--pull", dy + "px"); });
  cord.addEventListener("pointerup", () => { if (y0 == null) return; if (!dragged || dy > 24) pull(); y0 = null; cord.classList.remove("held"); cord.style.setProperty("--pull", "0px"); cord.classList.add("snap"); setTimeout(() => cord.classList.remove("snap"), 450); });
  cord.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pull(); cord.classList.add("snap"); setTimeout(() => cord.classList.remove("snap"), 450); } });
  // a section's own tab icon, and a plea when you wander off
  const ico = food ? '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="#111"/><path d="M10 5v9a3 3 0 0 0 3 3v10M10 5v7M13 5v7M16 5v9a3 3 0 0 1-3 3M23 5c-3 3-3 9 0 11v11" fill="none" stroke="#F4EF32" stroke-width="2.4" stroke-linecap="round"/></svg>'
    : vol ? '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect x="2" y="6" width="28" height="20" rx="3" fill="#111"/><rect x="5" y="9" width="22" height="6" fill="#F4EF32"/><circle cx="11" cy="20" r="3" fill="#F7F3E9"/><circle cx="21" cy="20" r="3" fill="#F7F3E9"/></svg>' : null;
  if (ico) { const l = document.querySelector('link[rel="icon"]'); if (l) l.href = "data:image/svg+xml," + encodeURIComponent(ico); }
  const title = document.title, away = food ? ["Come back, the kunafa's getting cold.", "लौट आओ, कुनाफ़ा ठंडा हो रहा है।"] : vol ? ["Come back, the tape's still rolling.", "लौट आओ, टेप अब भी चल रहा है।"] : ["Come back, we were just getting to the good frames.", "लौट आओ, अच्छे फ़्रेम अभी आने वाले थे।"];
  document.addEventListener("visibilitychange", () => { document.title = document.hidden ? T(...away) : title; });
  // the film strip: sprockets fill as you read a Volume
  if (vol) { const bar = document.createElement("div"); bar.className = "strip"; bar.innerHTML = "<i></i>"; document.body.append(bar);
    const fill = () => { const h = document.documentElement.scrollHeight - innerHeight; bar.firstChild.style.width = (h > 0 ? scrollY / h * 100 : 0) + "%"; };
    fill(); addEventListener("scroll", () => requestAnimationFrame(fill), { passive: true }); }
  // the loupe: check the negative, desktop only
  if (vol && matchMedia("(hover:hover) and (pointer:fine)").matches) {
    const lp = document.createElement("div"); lp.className = "loupe"; document.body.append(lp);
    const big = img => { const ss = (img.getAttribute("srcset") || "").split(",").map(x => x.trim().split(" ")); return (ss.sort((a, b) => parseInt(b[1]) - parseInt(a[1]))[0] || [img.currentSrc])[0]; };
    document.querySelectorAll(".tile .ph").forEach(ph => {
      const img = ph.querySelector("img"); if (!img) return;
      ph.addEventListener("mouseenter", () => { lp.style.backgroundImage = `url("${big(img)}")`; lp.classList.add("on"); });
      ph.addEventListener("mouseleave", () => lp.classList.remove("on"));
      ph.addEventListener("mousemove", e => { const r = img.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height, z = 3;
        lp.style.left = e.clientX + "px"; lp.style.top = e.clientY + "px"; lp.style.backgroundSize = `${r.width * z}px ${r.height * z}px`; lp.style.backgroundPosition = `${x * 100}% ${y * 100}%`; });
    });
  }
  // the hungry button: one random dish, served flipped
  document.querySelectorAll(".fr-hungry").forEach(b => b.addEventListener("click", () => {
    const on = document.querySelector(".fr-moods [aria-pressed=true]")?.dataset.mood || "", all = [...document.querySelectorAll(".fr-d")], ds = all.filter(d => !on || (d.dataset.m || "").split(" ").includes(on)); if (!ds.length) return; all.forEach(d => d.classList.remove("flipped", "served"));
    const d = ds[Math.random() * ds.length | 0]; window.__serve?.(d); d.scrollIntoView({ behavior: "smooth", block: "center" });
    setTimeout(() => { d.classList.add("flipped", "served"); d.querySelector(".fr-back")?.setAttribute("aria-hidden", "false"); }, 650);
  }));
  // keys, and a DOS-style help screen behind "?"
  const help = document.createElement("div"); help.className = "keys"; help.hidden = true;
  help.innerHTML = `<div class="keys-box"><p class="keys-h">C:\\INDIVIDUAL-GEOGRAPHIC&gt; HELP</p><dl>
    <dt>← →</dt><dd>${T("previous / next photo", "पिछली / अगली फ़ोटो")}</dd><dt>Esc</dt><dd>${T("close the photo", "फ़ोटो बंद करो")}</dd>
    <dt>+ − 0</dt><dd>${T("zoom in / out / reset", "ज़ूम इन / आउट / रीसेट")}</dd><dt>F</dt><dd>${T("flip the dish under the cursor", "कर्सर वाली डिश पलटो")}</dd>
    <dt>R</dt><dd>${T("I'm feeling hungry", "भूख लगी है")}</dd><dt>H</dt><dd>${T("English ⇄ हिंदी", "English ⇄ हिंदी")}</dd>
    <dt>D</dt><dd>${T("safelight on / off", "सेफ़लाइट चालू / बंद")}</dd><dt>?</dt><dd>${T("this screen", "यही स्क्रीन")}</dd></dl><p class="keys-f">${T("Press any key to continue_", "आगे बढ़ने के लिए कोई भी बटन दबाओ_")}</p></div>`;
  document.body.append(help);
  let hover = null; document.addEventListener("mouseover", e => { hover = e.target.closest?.(".fr-d") || hover; });
  document.addEventListener("keydown", e => {
    if (e.metaKey || e.ctrlKey || e.altKey || /input|textarea|select/i.test(e.target.tagName)) return;
    if (!help.hidden) { help.hidden = true; e.preventDefault(); return; }
    const lbx = document.querySelector(".lb"); if (lbx && !lbx.hidden) return;
    const k = e.key.toLowerCase();
    if (e.key === "?") { help.hidden = false; }
    else if (k === "h") document.querySelector(".lang-t")?.click();
    else if (k === "d") lamp(!root.classList.contains("darkroom"));
    else if (k === "r") document.querySelector(".fr-hungry")?.click();
    else if (k === "f" && hover) hover.querySelector(".fr-flip")?.click();
  });
  help.addEventListener("click", () => help.hidden = true);
})();
