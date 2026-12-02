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
  let cur = 0, full = false, token = 0;

  const fullLabel = p => `Full resolution${p.mb ? ` · ${p.mb} MB` : ""}`;

  function fit() {
    full = false; token++;
    stage.classList.remove("full");
    const p = D[cur];
    img.src = p.src; load.textContent = "";
    fullBtn.textContent = fullLabel(p);
  }

  function goFull() {
    const p = D[cur]; if (!p.full) return;
    const t = ++token; full = true;
    load.textContent = `Loading original · ${p.w} × ${p.h}${p.mb ? ` · ${p.mb} MB` : ""}…`;
    fullBtn.textContent = "Fit to screen";
    const pre = new Image();
    pre.onload = () => {
      if (t !== token) return;
      img.src = p.full; load.textContent = "";
      stage.classList.add("full");
      requestAnimationFrame(() => {
        stage.scrollLeft = (stage.scrollWidth - stage.clientWidth) / 2;
        stage.scrollTop = (stage.scrollHeight - stage.clientHeight) / 2;
      });
    };
    pre.onerror = () => { if (t === token) { load.textContent = "Original not available"; full = false; fullBtn.textContent = fullLabel(p); } };
    pre.src = p.full;
  }

  function show(i) {
    cur = (i + D.length) % D.length;
    const p = D[cur];
    $(".lb-n").textContent = `${pad(p.n)} / ${pad(D.length)}`;
    $(".lb-cap").innerHTML = `<span class="t">${esc(p.title)}</span>${p.caption ? `<span class="c">${esc(p.caption)}</span>` : ""}<span class="tech">${esc([p.location, p.tech].filter(Boolean).join("  —  "))}</span>`;
    img.alt = p.title;
    fullBtn.hidden = !p.full;
    fit();
    lb.hidden = false; document.body.style.overflow = "hidden";
  }
  const close = () => { token++; lb.hidden = true; document.body.style.overflow = ""; };

  document.addEventListener("click", e => {
    const ph = e.target.closest(".ph[data-id]");
    if (ph && !lb.contains(ph)) { const i = D.findIndex(p => p.id === ph.dataset.id); if (i > -1) show(i); return; }
    const a = e.target.closest("[data-a]")?.dataset.a;
    if (a === "close") close(); if (a === "prev") show(cur - 1); if (a === "next") show(cur + 1);
    if (a === "full") full ? fit() : goFull();
  });
  document.addEventListener("keydown", e => {
    if (lb.hidden) return;
    if (e.key === "Escape") full ? fit() : close();
    if (e.key === "ArrowLeft" && !full) show(cur - 1);
    if (e.key === "ArrowRight" && !full) show(cur + 1);
    if (e.key.toLowerCase() === "f") full ? fit() : goFull();
  });

  // drag to pan at full res
  let drag = null;
  stage.addEventListener("pointerdown", e => { if (!full || e.pointerType === "touch") return; drag = { x: e.clientX, y: e.clientY, l: stage.scrollLeft, t: stage.scrollTop }; stage.classList.add("drag"); e.preventDefault(); });
  addEventListener("pointermove", e => { if (!drag) return; stage.scrollLeft = drag.l - (e.clientX - drag.x); stage.scrollTop = drag.t - (e.clientY - drag.y); });
  addEventListener("pointerup", () => { drag = null; stage.classList.remove("drag"); });

  // swipe between photos on touch
  let sx = null;
  stage.addEventListener("touchstart", e => { if (!full) sx = e.touches[0].clientX; }, { passive: true });
  stage.addEventListener("touchend", e => { if (sx == null) return; const dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 50) show(cur + (dx < 0 ? 1 : -1)); sx = null; });
}
