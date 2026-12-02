// Darkroom — upload & manage photos by committing directly to GitHub.
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const WIDTHS = [960, 1600, 2400];
const PALETTE = ["#D9381E", "#1E3FA6", "#0E6B4E", "#C2185B", "#C98A00", "#5B2A86"];
const slug = s => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const isCam = s => /^(img|dsc|dscf|dscn|_dsc|_mg|pxl|gopr|dji|p\d{3}|r\d{3}|l\d{3})[_-]?\d+/i.test(s);
const stem = f => f.replace(/\.[^.]+$/, "");
const titleOf = f => isCam(stem(f)) ? "" : stem(f).replace(/^\d+[\s._-]+/, "").replace(/_+/g, " ").replace(/\s+/g, " ").trim();
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------------- settings ----------------
const S = JSON.parse(localStorage.getItem("darkroom") || "{}");
S.branch ||= "main";
$("#sRepo").value = S.repo || ""; $("#sBranch").value = S.branch; $("#sToken").value = S.token || "";

async function gh(path, opts = {}) {
  const r = await fetch(`https://api.github.com/repos/${S.repo}${path}`, {
    ...opts, cache: "no-store",
    headers: { Authorization: `Bearer ${S.token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", ...(opts.headers || {}) },
  });
  if (!r.ok && !(opts.allow404 && r.status === 404)) throw new Error(`GitHub ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return r.status === 404 ? null : r;
}
const ghJSON = async (p, o) => (await gh(p, o))?.json();
async function readFile(path) {
  const r = await gh(`/contents/${encodeURI(path)}?ref=${S.branch}`, { headers: { Accept: "application/vnd.github.raw+json" }, allow404: true });
  return r ? r.text() : null;
}

$("#sSave").onclick = async () => {
  S.repo = $("#sRepo").value.trim().replace(/^https?:\/\/github.com\//, "").replace(/\.git$/, "");
  S.branch = $("#sBranch").value.trim() || "main"; S.token = $("#sToken").value.replace(/\s+/g, "");
  if (!/^(github_pat_|ghp_)/.test(S.token)) { $("#sMsg").textContent = "✗ That doesn’t look like a token — it should start with github_pat_"; return; }
  localStorage.setItem("darkroom", JSON.stringify(S));
  $("#sMsg").textContent = "Testing…";
  try {
    const j = await ghJSON("");
    $("#sMsg").textContent = j.permissions?.push === false ? "✗ This token can read but not write to the repo." : `✓ Connected to ${j.full_name}`;
    await loadCountries();
  } catch (e) {
    $("#sMsg").textContent = /401/.test(e.message) ? "✗ GitHub rejected the token (expired, revoked, or not fully copied). Generate a new one and paste it again."
      : /404|403/.test(e.message) ? "✗ Token works but can’t see this repo — give it access to “explore” with Contents: Read and write." : "✗ " + e.message;
  }
};

// ---------------- tabs ----------------
document.querySelectorAll(".tab").forEach(t => t.onclick = () => {
  document.querySelectorAll(".tab").forEach(x => x.setAttribute("aria-pressed", x === t));
  document.querySelectorAll(".pane").forEach(p => p.hidden = p.id !== t.dataset.tab);
  if (t.dataset.tab === "manage") renderManage();
});

// ---------------- countries ----------------
let countries = [];
async function loadCountries() {
  if (!S.repo || !S.token) return;
  const list = (await ghJSON(`/contents/content?ref=${S.branch}`, { allow404: true })) || [];
  countries = (await Promise.all(list.filter(f => f.name.endsWith(".json")).map(async f => JSON.parse(await readFile(f.path))))).sort((a, b) => a.issue - b.issue);
  const opts = countries.map(c => `<option value="${c.slug}">${esc(c.name)}</option>`).join("");
  $("#country").innerHTML = opts + `<option value="__new">+ New country…</option>`;
  $("#mCountry").innerHTML = opts;
  if (!countries.length) $("#country").value = "__new";
  toggleNew();
}
const toggleNew = () => document.querySelectorAll(".newc").forEach(e => e.hidden = $("#country").value !== "__new");
$("#country").onchange = toggleNew;

// ---------------- metadata stripping (lossless) ----------------
// Drops EXIF/XMP (APP1) and IPTC (APP13) segments from a JPEG without re-encoding.
// Keeps ICC colour profile. Re-inserts a minimal EXIF holding only Orientation.
async function stripJpeg(file) {
  if (!/jpe?g$/i.test(file.type) && !/\.jpe?g$/i.test(file.name)) return file;
  const b = new Uint8Array(await file.arrayBuffer());
  if (b[0] !== 0xFF || b[1] !== 0xD8) return file;
  const orient = (await window.exifr.orientation(file).catch(() => 1)) || 1;
  const parts = [b.subarray(0, 2)];
  let i = 2, inserted = false;
  const orientSeg = () => new Uint8Array([0xFF, 0xE1, 0x00, 0x22, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4D, 0x4D, 0, 0x2A, 0, 0, 0, 8,
    0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orient, 0, 0, 0, 0, 0, 0]);
  while (i < b.length) {
    if (b[i] !== 0xFF) return file; // not a clean segment stream; leave untouched
    const m = b[i + 1];
    if (m === 0xDA) { if (!inserted && orient !== 1) parts.push(orientSeg()); parts.push(b.subarray(i)); break; }
    const len = (b[i + 2] << 8) | b[i + 3];
    const seg = b.subarray(i, i + 2 + len);
    if (m !== 0xE1 && m !== 0xED) parts.push(seg);
    if (m === 0xE0 && !inserted && orient !== 1) { parts.push(orientSeg()); inserted = true; }
    i += 2 + len;
  }
  return new File(parts, file.name, { type: "image/jpeg" });
}

// ---------------- image processing ----------------
const canvas = (w, h) => Object.assign(document.createElement("canvas"), { width: w, height: h });
function downscale(src, w, h) { // progressive halving keeps it sharp
  let cur = src, cw = src.width, ch = src.height;
  while (cw / 2 >= w) { const c = canvas(Math.round(cw / 2), Math.round(ch / 2)); const x = c.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(cur, 0, 0, c.width, c.height); cur = c; cw = c.width; ch = c.height; }
  const out = canvas(w, h), x = out.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(cur, 0, 0, w, h); return out;
}
const toBlob = (c, type, q) => new Promise(r => c.toBlob(r, type, q));
async function encode(c) {
  let b = await toBlob(c, "image/webp", 0.82);
  if (b && b.type === "image/webp") return { blob: b, ext: "webp" };
  return { blob: await toBlob(c, "image/jpeg", 0.85), ext: "jpg" }; // Safari can't encode WebP
}
async function processImage(file) {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const W = bmp.width, H = bmp.height;
  const widths = [...new Set(WIDTHS.map(w => Math.min(w, W)))];
  const outs = []; let ext = "webp";
  for (const w of widths) { const e = await encode(downscale(bmp, w, Math.round(H * w / W))); ext = e.ext; outs.push({ w, blob: e.blob }); }
  const tiny = downscale(bmp, 24, Math.max(1, Math.round(24 * H / W)));
  const lqip = tiny.toDataURL("image/webp", 0.5);
  const px = downscale(bmp, 8, 8).getContext("2d").getImageData(0, 0, 8, 8).data;
  let r = 0, g = 0, b = 0; for (let i = 0; i < px.length; i += 4) { r += px[i]; g += px[i + 1]; b += px[i + 2]; }
  const n = px.length / 4, color = "#" + [r, g, b].map(v => Math.round(v / n).toString(16).padStart(2, "0")).join("");
  bmp.close?.();
  return { w: W, h: H, widths, ext, color, lqip, outs };
}

async function readExif(file) {
  const x = (await window.exifr.parse(file, { gps: true }).catch(() => null)) || {};
  const make = (x.Make || "").trim(), model = (x.Model || "").trim();
  const d = x.DateTimeOriginal || x.CreateDate;
  const p2 = n => String(n).padStart(2, "0");
  return {
    camera: model.toLowerCase().startsWith(make.toLowerCase().split(" ")[0]) ? model : [make, model].filter(Boolean).join(" "),
    lens: (x.LensModel || "").trim(),
    focal: x.FocalLength ? `${Math.round(x.FocalLength)}mm` : "",
    aperture: x.FNumber ? `ƒ/${x.FNumber}` : "",
    shutter: !x.ExposureTime ? "" : x.ExposureTime >= 1 ? `${+x.ExposureTime.toFixed(1)}s` : `1/${Math.round(1 / x.ExposureTime)}`,
    iso: x.ISO || "",
    taken: d instanceof Date ? `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}` : "",
    coords: x.latitude != null && x.longitude != null ? [+x.latitude.toFixed(5), +x.longitude.toFixed(5)] : null,
  };
}

let geoQueue = Promise.resolve();
const placeName = coords => !coords ? Promise.resolve("") : (geoQueue = geoQueue.then(async () => {
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=17&lat=${coords[0]}&lon=${coords[1]}&accept-language=en`);
    const j = await r.json(), a = j.address || {}; await sleep(1100);
    const spot = j.name || a.tourism || a.attraction || a.amenity || a.road || "";
    const area = a.neighbourhood || a.suburb || a.quarter || a.city_district || a.city || "";
    return [spot, area].filter((v, i, arr) => v && arr.indexOf(v) === i).join(", ");
  } catch { return ""; }
}));

async function writeCaption(item) {
  const note = item.note.trim(); if (!note) return "";
  const country = $("#country").value === "__new" ? $("#newName").value : countries.find(c => c.slug === $("#country").value)?.name;
  try {
    const r = await fetch("/api/caption", { method: "POST", headers: { "content-type": "application/json", Authorization: `Bearer ${S.token}` },
      body: JSON.stringify({ title: item.title, place: item.location, note, country, taken: item.exif.taken }) });
    if (r.ok) { const j = await r.json(); if (j.caption) return j.caption; }
  } catch {}
  return note.charAt(0).toUpperCase() + note.slice(1) + (/[.!?]$/.test(note) ? "" : ".");
}

// ---------------- upload cards ----------------
let items = [];
const drop = $("#drop");
["dragenter", "dragover"].forEach(e => drop.addEventListener(e, ev => { ev.preventDefault(); drop.classList.add("over"); }));
["dragleave", "drop"].forEach(e => drop.addEventListener(e, () => drop.classList.remove("over")));
drop.addEventListener("drop", e => { e.preventDefault(); addFiles(e.dataTransfer.files); });
$("#files").onchange = e => { addFiles(e.target.files); e.target.value = ""; };

async function addFiles(list) {
  for (const file of [...list].filter(f => f.type.startsWith("image/") || /\.(jpe?g|heic)$/i.test(f.name))) {
    if (items.some(i => i.file.name === file.name)) continue;
    const item = { file, title: titleOf(file.name), location: "", note: "", caption: "", exif: {}, url: URL.createObjectURL(file) };
    items.push(item);
    const el = document.createElement("div"); el.className = "card"; item.el = el;
    el.innerHTML = `<div><img src="${item.url}" alt=""><div class="meta">${esc(file.name)}<br>${(file.size / 1048576).toFixed(1)} MB<span class="tech"></span></div></div>
      <div class="f">
        <label>Title <input data-k="title" value="${esc(item.title)}" placeholder="Name this frame"></label>
        <label>Where? <input data-k="location" placeholder="looking up GPS…"></label>
        <label>What's the story? <input data-k="note" placeholder="one line — enter to write the caption"></label>
        <label>Subtitle <span class="capwrap"><textarea data-k="caption" placeholder="a short line under the title — edit freely"></textarea><button class="ghost" data-re>Rewrite</button></span></label>
        <span class="st"></span>
      </div>
      <button class="ghost x" title="Remove">✕</button>`;
    el.querySelectorAll("[data-k]").forEach(inp => inp.oninput = () => item[inp.dataset.k] = inp.value);
    const gen = async () => { const t = el.querySelector("[data-k=caption]"); t.placeholder = "writing…"; item.caption = t.value = await writeCaption(item); t.placeholder = "a short line under the title — edit freely"; };
    el.querySelector("[data-k=note]").addEventListener("change", gen);
    el.querySelector("[data-re]").onclick = e => { e.preventDefault(); gen(); };
    el.querySelector(".x").onclick = () => { items = items.filter(i => i !== item); el.remove(); updateBar(); };
    $("#cards").append(el); updateBar();
    readExif(file).then(async ex => {
      item.exif = ex;
      el.querySelector(".tech").innerHTML = "<br>" + esc([ex.camera, ex.focal, ex.aperture, ex.shutter, ex.iso && `ISO ${ex.iso}`, ex.taken.replace("T", " ").slice(0, 16)].filter(Boolean).join(" · "));
      const loc = el.querySelector("[data-k=location]");
      const guess = await placeName(ex.coords);
      if (!loc.value) { loc.value = item.location = guess; }
      loc.placeholder = "e.g. Tiong Bahru, Singapore";
    });
  }
}
const updateBar = () => { $("#pubBar").hidden = !items.length; $("#pubInfo").textContent = `${items.length} photo${items.length === 1 ? "" : "s"} ready`; };

// ---------------- commit ----------------
const b64 = blob => new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result.split(",")[1]); r.readAsDataURL(blob); });
const jsonBlob = obj => new Blob([JSON.stringify(obj, null, 2) + "\n"], { type: "application/json" });

async function commit(files, deletes, message, log) {
  const tree = [];
  let i = 0;
  for (const f of files) { // upload once, reuse on retry
    log(`  uploading ${f.path.split("/").slice(-2).join("/")} (${++i}/${files.length})`);
    const blob = await ghJSON("/git/blobs", { method: "POST", body: JSON.stringify({ content: await b64(f.blob), encoding: "base64" }) });
    tree.push({ path: f.path, mode: "100644", type: "blob", sha: blob.sha });
  }
  for (const p of deletes) tree.push({ path: p, mode: "100644", type: "blob", sha: null });
  for (let attempt = 1; ; attempt++) {
    const ref = await ghJSON(`/git/ref/heads/${S.branch}`);
    const base = await ghJSON(`/git/commits/${ref.object.sha}`);
    const t = await ghJSON("/git/trees", { method: "POST", body: JSON.stringify({ base_tree: base.tree.sha, tree }) });
    const c = await ghJSON("/git/commits", { method: "POST", body: JSON.stringify({ message, tree: t.sha, parents: [ref.object.sha] }) });
    try { await gh(`/git/refs/heads/${S.branch}`, { method: "PATCH", body: JSON.stringify({ sha: c.sha }) }); return c.sha; }
    catch (e) { if (attempt >= 4 || !/422|409/.test(e.message)) throw e; log("  repo changed meanwhile — retrying…"); await sleep(1500); }
  }
}

async function waitLive(path, needle, log) {
  log("  deploying… (usually under a minute)");
  for (let i = 0; i < 40; i++) {
    await sleep(6000);
    try { const html = await (await fetch(`${path}?t=${Date.now()}`, { cache: "no-store" })).text(); if (html.includes(needle)) return log(`✓ Live → <a href="${path}" target="_blank">${location.origin}${path}</a>`); } catch {}
  }
  log("… still deploying. Check back in a minute.");
}

$("#publish").onclick = async () => {
  if (!S.token) return alert("Add your GitHub token in Settings first.");
  const btn = $("#publish"), logEl = $("#log"); btn.disabled = true; logEl.hidden = false; logEl.innerHTML = "";
  const log = m => { logEl.innerHTML += m + "\n"; logEl.scrollTop = 1e9; };
  try {
    let c, isNew = $("#country").value === "__new";
    if (isNew) {
      const name = $("#newName").value.trim(); if (!name) throw new Error("Give the new country a name.");
      const s = slug(name);
      c = countries.find(x => x.slug === s) || { name, folder: name, slug: s, issue: Math.max(0, ...countries.map(x => x.issue)) + 1, intro: $("#newIntro").value.trim(), photos: [] };
      c.color ||= PALETTE[(c.issue - 1) % PALETTE.length];
    } else c = structuredClone(countries.find(x => x.slug === $("#country").value));

    const files = [], fresh = [];
    items.sort((a, b) => (a.exif.taken || "").localeCompare(b.exif.taken || ""));
    for (const [n, it] of items.entries()) {
      if (c.photos.some(p => p.file === it.file.name)) { log(`  skipped ${it.file.name} (already in ${c.name})`); continue; }
      log(`processing ${n + 1}/${items.length} · ${it.file.name}`);
      it.el.querySelector(".st").textContent = "processing…";
      const img = await processImage(it.file);
      const title = it.title.trim() || stem(it.file.name);
      let id = slug(title) || slug(stem(it.file.name)), k = 2;
      while ([...c.photos, ...fresh].some(p => p.id === id)) id = `${slug(title)}-${k++}`;
      if (!it.caption && it.note) it.caption = await writeCaption(it);
      const { outs, ...meta } = img;
      const clean = await stripJpeg(it.file);
      const { taken, ...exif } = it.exif; // capture time is used for ordering only, never published
      fresh.push({ id, file: it.file.name, title, caption: it.caption.trim(), location: it.location.trim(), note: it.note.trim(), ...exif, ...meta, bytes: clean.size });
      files.push({ path: `originals/${c.folder}/${it.file.name}`, blob: clean });
      for (const o of outs) files.push({ path: `public/img/${c.slug}/${id}-${o.w}.${img.ext}`, blob: o.blob });
      it.el.querySelector(".st").textContent = "ready";
    }
    if (!fresh.length) throw new Error("Nothing new to publish.");
    c.photos.push(...fresh); // new frames go to the end, in capture order — reorder in Manage
    files.push({ path: `content/${c.slug}.json`, blob: jsonBlob(c) });
    log(`committing ${fresh.length} photo${fresh.length > 1 ? "s" : ""} to ${S.repo}…`);
    await commit(files, [], `${c.name}: add ${fresh.map(p => p.title).join(", ")}`.slice(0, 200), log);
    log("✓ committed");
    items.forEach(i => i.el.classList.add("done"));
    await loadCountries(); $("#country").value = c.slug; toggleNew();
    await waitLive(`/${c.slug}`, `data-id="${fresh.at(-1).id}"`, log);
    items.forEach(i => { URL.revokeObjectURL(i.url); i.el.remove(); }); items = []; updateBar();
  } catch (e) { log("✗ " + e.message); }
  btn.disabled = false;
};

// ---------------- manage ----------------
let M = null, deleted = new Set();
$("#mCountry").onchange = renderManage;
function renderManage() {
  const c0 = countries.find(c => c.slug === $("#mCountry").value) || countries[0];
  if (!c0) { $("#mList").innerHTML = `<p class="note">No countries yet — upload some photos first.</p>`; return; }
  $("#mCountry").value = c0.slug;
  M = structuredClone(c0); deleted = new Set();
  $("#mIntro").value = M.intro || ""; $("#mColor").value = M.color || "#D9381E";
  const ext = p => p.ext || "webp";
  $("#mList").innerHTML = M.photos.map(p => `<div class="mrow" draggable="true" data-id="${esc(p.id)}">
    <span class="grip">⋮⋮</span>
    <img src="/img/${M.slug}/${p.id}-${p.widths[0]}.${ext(p)}" alt="" loading="lazy">
    <div class="f">
      <label>Title <input data-k="title" value="${esc(p.title)}"></label>
      <label>Where <input data-k="location" value="${esc(p.location)}"></label>
      <label class="wide">Caption <textarea data-k="caption">${esc(p.caption)}</textarea></label>
    </div>
    <div class="acts"><button class="ghost star" aria-pressed="${!!p.cover}" title="Cover photo">★</button><button class="ghost herob" aria-pressed="${!!p.hero}" title="Hero — gets its own spread">◆</button><button class="ghost delb" title="Delete">✕</button></div>
  </div>`).join("");
  const list = $("#mList");
  list.querySelectorAll(".mrow").forEach(row => {
    const p = () => M.photos.find(x => x.id === row.dataset.id);
    row.querySelectorAll("[data-k]").forEach(i => i.oninput = () => p()[i.dataset.k] = i.value);
    row.querySelector(".star").onclick = () => { M.photos.forEach(x => delete x.cover); p().cover = true; list.querySelectorAll(".star").forEach(s => s.setAttribute("aria-pressed", s.closest(".mrow") === row)); };
    row.querySelector(".herob").onclick = e => { const x = p(); x.hero = !x.hero; e.currentTarget.setAttribute("aria-pressed", x.hero); };
    row.querySelector(".delb").onclick = () => { const id = row.dataset.id; deleted.has(id) ? deleted.delete(id) : deleted.add(id); row.classList.toggle("del"); };
    row.ondragstart = () => row.classList.add("dragging");
    row.ondragend = () => { row.classList.remove("dragging"); const order = [...list.children].map(r => r.dataset.id); M.photos.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)); };
  });
  list.ondragover = e => {
    e.preventDefault(); const drag = list.querySelector(".dragging"); if (!drag) return;
    const after = [...list.querySelectorAll(".mrow:not(.dragging)")].find(r => e.clientY < r.getBoundingClientRect().top + r.offsetHeight / 2);
    after ? list.insertBefore(drag, after) : list.append(drag);
  };
}
$("#mIntro").oninput = e => M && (M.intro = e.target.value);
$("#mColor").oninput = e => M && (M.color = e.target.value);

$("#mSave").onclick = async () => {
  if (!M) return;
  const btn = $("#mSave"), logEl = $("#mLog"); btn.disabled = true; logEl.hidden = false; logEl.innerHTML = "";
  const log = m => { logEl.innerHTML += m + "\n"; };
  try {
    const gone = M.photos.filter(p => deleted.has(p.id));
    if (gone.length && !confirm(`Delete ${gone.length} photo(s) permanently, including the originals?`)) throw new Error("cancelled");
    const dels = gone.flatMap(p => [`originals/${M.folder}/${p.file}`, ...p.widths.map(w => `public/img/${M.slug}/${p.id}-${w}.${p.ext || "webp"}`)]);
    M.photos = M.photos.filter(p => !deleted.has(p.id));
    const files = [{ path: `content/${M.slug}.json`, blob: jsonBlob(M) }];
    log("committing…");
    await commit(files, dels, `${M.name}: edit${gone.length ? `, remove ${gone.length}` : ""}`, log);
    log("✓ saved — live in about a minute");
    await loadCountries(); $("#mCountry").value = M.slug; renderManage();
  } catch (e) { log("✗ " + e.message); }
  btn.disabled = false;
};

// ---------------- boot ----------------
if (!S.token || !S.repo) document.querySelector('[data-tab=settings]').click();
else loadCountries().catch(e => alert(e.message));
