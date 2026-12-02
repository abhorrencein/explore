// fade images in as they load
document.querySelectorAll(".ph img").forEach(i => {
  const on = () => i.classList.add("in");
  i.complete ? on() : (i.addEventListener("load", on), i.addEventListener("error", on));
});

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
    $(".lb-n").textContent = `${pad(p.n)} / ${pad(D.length)} · scroll, pinch or click to zoom — drag to move`;
    $(".lb-cap").innerHTML = `<span class="t">${esc(p.title)}</span>${p.caption ? `<span class="c">${esc(p.caption)}</span>` : ""}<span class="tech">${esc([p.location, p.tech].filter(Boolean).join("  —  "))}</span>`;
    img.alt = p.title; img.src = p.src; load.textContent = "";
    fullBtn.hidden = !p.full; fullBtn.textContent = `1:1 original${p.mb ? ` · ${p.mb} MB` : ""}`;
    s = 1; apply(false);
    lb.hidden = false; document.body.style.overflow = "hidden";
  }
  const close = () => { token++; lb.hidden = true; document.body.style.overflow = ""; };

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
