// Darkroom — upload & manage photos by committing directly to GitHub.
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const WIDTHS = [960, 2400];
const PALETTE = ["#D9381E", "#1E3FA6", "#0E6B4E", "#C2185B", "#C98A00", "#5B2A86"];
const slug = s => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const isCam = s => /^(img|dsc|dscf|dscn|_dsc|_mg|pxl|gopr|dji|p\d{3}|r\d{3}|l\d{3})[_-]?\d+/i.test(s);
const stem = f => f.replace(/\.[^.]+$/, "");
const titleOf = f => isCam(stem(f)) || /^[\d\s._-]+$/.test(stem(f)) ? "" : stem(f).replace(/^\d+[\s._-]+/, "").replace(/_+/g, " ").replace(/\s+/g, " ").trim();
const sleep = ms => new Promise(r => setTimeout(r, ms));
// image file name; "v" busts the year-long CDN cache if a photo is ever re-uploaded under the same name
const imgName = (p, w) => `${p.id}${p.v ? "-" + p.v : ""}-${w}.${p.ext || "webp"}`;

// tiny markdown: paragraphs, *italic*, **bold**, [text](url)
export const md = t => String(t || "").trim().split(/\n\s*\n/).filter(Boolean).map(par => (par.trim().startsWith(">") ? "<blockquote>" + mdInline(par.trim().replace(/^>\s?/gm, "")) + "</blockquote>" : "<p>" + mdInline(par.trim()) + "</p>")).join("");
const mdInline = par => esc(par)
  .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\*(.+?)\*/g, "<i>$1</i>")
  .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>').replace(/\n/g, "<br>");

// unsaved-changes guard
let dirty = false;
const markDirty = () => { dirty = true; };
addEventListener("beforeunload", e => { if (dirty || items.length) { e.preventDefault(); e.returnValue = ""; } });

// ---------------- settings ----------------
// one-time setup link (#setup=…) from another device: store it, then wipe it from the address bar
try {
  const m = location.hash.match(/^#setup=([A-Za-z0-9_-]+)/);
  if (m) {
    const got = JSON.parse(atob(m[1].replace(/-/g, "+").replace(/_/g, "/")));
    if (got.token && got.repo) localStorage.setItem("darkroom", JSON.stringify({ repo: got.repo, branch: got.branch || "main", token: got.token }));
    history.replaceState(null, "", location.pathname);
    window.__linked = true;
  }
} catch { history.replaceState(null, "", location.pathname); }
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
  if (t.dataset.tab === "site") loadSite();
});

// ---------------- countries ----------------
let countries = [];
// shelves: the slim list ships with the site, so the picker is instant; the full files load quietly behind it
async function loadShelves() {
  try { const r = await fetch(`/admin/shelves.json?t=${Date.now()}`, { cache: "no-store" }); if (r.ok && !countries.length) { countries = (await r.json()).map(c => ({ ...c, photos: [] })); renderShelves(); } } catch {}
}
function renderShelves() {
  const opts = countries.map(c => `<option value="${c.slug}">${esc(c.name)}${c.series === "back" ? ` (Back Issue · ${c.month || "undated"})` : c.series === "food" ? " (food · phone)" : ""}</option>`).join("");
  $("#country").innerHTML = opts + `<option value="__new">+ New country…</option>`;
  $("#mCountry").innerHTML = opts;
  if (!countries.length) $("#country").value = "__new";
  const vols = countries.filter(c => !c.series), food = countries.find(c => c.series === "food"), cur = $("#country").value;
  $("#picker").innerHTML = vols.map(c => `<button type="button" data-v="${c.slug}"><small>Vol. ${String.fromCharCode(64 + c.issue)}</small>${esc(c.name)}</button>`).join("")
    + (food ? `<button type="button" data-v="${food.slug}" class="pk-food"><small>Food · phone</small>${esc(food.name)}</button>` : "")
    + `<button type="button" data-v="__new" class="pk-new"><small>New</small>+ Country</button><button type="button" class="pk-more" title="All shelves, incl. Back Issues">…</button>`;
  $("#picker").querySelectorAll("[data-v]").forEach(b => { b.onclick = () => { $("#country").value = b.dataset.v; $("#country").dispatchEvent(new Event("input")); $("#country").dispatchEvent(new Event("change")); }; });
  $("#picker").querySelector(".pk-more").onclick = () => { $("#countryWrap").hidden = !$("#countryWrap").hidden; };
  toggleNew();
}
async function loadCountries() {
  if (!S.repo || !S.token) return;
  const list = (await ghJSON(`/contents/content?ref=${S.branch}`, { allow404: true })) || [];
  const keep = $("#country").value;
  countries = (await Promise.all(list.filter(f => f.name.endsWith(".json")).map(async f => JSON.parse(await readFile(f.path))))).sort((a, b) => a.issue - b.issue);
  renderShelves(); if (keep && [...$("#country").options].some(o => o.value === keep)) { $("#country").value = keep; toggleNew(); syncCtry(); }
}
const toggleNew = () => { document.querySelectorAll(".newc").forEach(e => e.hidden = $("#country").value !== "__new"); document.querySelectorAll("#picker [data-v]").forEach(b => b.setAttribute("aria-pressed", b.dataset.v === $("#country").value)); };
$("#country").onchange = toggleNew;

// ---------------- metadata stripping (lossless) ----------------
// Drops EXIF/XMP (APP1) and IPTC (APP13) segments from a JPEG without re-encoding.
// Keeps ICC colour profile. Re-inserts a minimal EXIF holding only Orientation.
async function stripMeta(file) {
  const b = new Uint8Array(await file.arrayBuffer());
  const dv = new DataView(b.buffer), str = (o, n) => String.fromCharCode(...b.subarray(o, o + n));
  if (b[0] === 0x89 && str(1, 3) === "PNG") { // drop eXIf/text/time chunks
    const keep = [b.subarray(0, 8)];
    for (let i = 8; i + 8 <= b.length;) {
      const len = dv.getUint32(i), type = str(i + 4, 4), end = i + 12 + len;
      if (!/^(eXIf|tEXt|iTXt|zTXt|tIME)$/.test(type)) keep.push(b.subarray(i, end));
      i = end;
    }
    return new Blob(keep, { type: "image/png" });
  }
  if (str(0, 4) === "RIFF" && str(8, 4) === "WEBP") { // drop EXIF/XMP chunks, clear VP8X flags
    const keep = [];
    for (let i = 12; i + 8 <= b.length;) {
      const id = str(i, 4), len = dv.getUint32(i + 4, true), end = i + 8 + len + (len & 1);
      if (id === "VP8X") { const c = b.slice(i, end); c[8] &= ~0x0C; keep.push(c); }
      else if (id !== "EXIF" && id !== "XMP ") keep.push(b.subarray(i, end));
      i = end;
    }
    const size = keep.reduce((n, c) => n + c.length, 4), head = new Uint8Array(12);
    head.set(b.subarray(0, 12)); new DataView(head.buffer).setUint32(4, size, true);
    return new Blob([head, ...keep], { type: "image/webp" });
  }
  return file;
}
async function stripJpeg(file) {
  if (!/jpe?g$/i.test(file.type) && !/\.jpe?g$/i.test(file.name)) return stripMeta(file);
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

const GALAXY = { "SM-S92": "Galaxy S24", "SM-S93": "Galaxy S25", "SM-S91": "Galaxy S23", "SM-S90": "Galaxy S22", "SM-G99": "Galaxy S21", "SM-F95": "Galaxy Z Fold6", "SM-F94": "Galaxy Z Fold5", "SM-F74": "Galaxy Z Flip6", "SM-F73": "Galaxy Z Flip5", "SM-A55": "Galaxy A55", "SM-A35": "Galaxy A35", "SM-A54": "Galaxy A54", "SM-A56": "Galaxy A56", "SM-A36": "Galaxy A36" };
const PHONE_MAKES = /^(apple|samsung|google|oneplus|xiaomi|redmi|poco|oppo|vivo|realme|motorola|nothing|huawei|honor|iqoo|nokia|asus|sony)$/i;
function phoneName(make, model) {
  const mk = make.split(" ")[0];
  if (/^sm-/i.test(model)) { // Samsung reports codes like SM-S928B
    const k = Object.keys(GALAXY).find(c => model.toUpperCase().startsWith(c));
    if (k) { const d = model.toUpperCase()[k.length]; return "Samsung " + GALAXY[k] + (/^SM-S9/.test(k) ? ({ 6: "+", 7: "+", 8: " Ultra" }[d] || "") : ""); }
    return "Samsung " + model;
  }
  const cap = /^([a-z]+|[A-Z]+)$/.test(mk) ? mk.charAt(0).toUpperCase() + mk.slice(1).toLowerCase() : mk;
  return model.toLowerCase().startsWith(mk.toLowerCase()) ? model : `${{ Apple: "", Google: "" }[cap] ?? cap + " "}${model}`.trim();
}
async function readExif(file) {
  const x = (await window.exifr.parse(file, { gps: true }).catch(() => null)) || {};
  const make = (x.Make || "").trim(), model = (x.Model || "").trim();
  const phone = PHONE_MAKES.test(make.split(" ")[0]) || /^(iphone|pixel|sm-|galaxy)/i.test(model);
  const d = x.DateTimeOriginal || x.CreateDate;
  const p2 = n => String(n).padStart(2, "0");
  const focal = phone && x.FocalLengthIn35mmFormat ? `${Math.round(x.FocalLengthIn35mmFormat)}mm eq.` : x.FocalLength ? `${Math.round(x.FocalLength)}mm` : "";
  return {
    camera: phone ? phoneName(make, model) : (model.toLowerCase().startsWith(make.toLowerCase().split(" ")[0]) ? model : [make, model].filter(Boolean).join(" "))
      .replace(/^NIKON\s+/i, "Nikon ").replace(/_2$/, "II").replace(/_3$/, "III"),
    lens: phone ? "" : (x.LensModel || "").trim().replace(/NIKKOR/g, "Nikkor").replace(/(\d)-(\d)/g, "$1–$2").replace(/\s+VR$/, ""),
    ...(phone ? { device: "phone" } : {}),
    focal,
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

const settingsOf = x => [x.device === "phone" && `📱 ${x.camera}`, x.focal, x.aperture, x.shutter, x.iso && `ISO ${x.iso}`].filter(Boolean).join(" · ");

// ---------------- upload cards ----------------
let items = [];
const drop = $("#drop");
["dragenter", "dragover"].forEach(e => drop.addEventListener(e, ev => { ev.preventDefault(); drop.classList.add("over"); }));
["dragleave", "drop"].forEach(e => drop.addEventListener(e, () => drop.classList.remove("over")));
drop.addEventListener("drop", e => { e.preventDefault(); addFiles(e.dataTransfer.files); });
$("#files").onchange = e => { addFiles(e.target.files); e.target.value = ""; };

const FIELDS = [["title", "Title", "input"], ["caption", "Subtitle (optional)", "textarea"], ["location", "Where (optional)", "input"], ["note", "Notes for Claude — the story, what you want (optional)", "textarea"]];

function card(item) {
  const el = document.createElement("div"); el.className = "card"; item.el = el;
  el.innerHTML = `<div class="thumb"><img src="${item.url}" alt=""><div class="meta">${esc(item.file.name)} · ${(item.file.size / 1048576).toFixed(1)} MB<span class="tech"></span></div></div>
    <div class="f">
      <div class="st"><span class="dot"></span><span class="msg">reading…</span></div>
      <label class="ctry" hidden>Country — for multi-country back issues <input data-k="ctry" list="ctryList"></label>
      ${FIELDS.map(([k, l, t]) => `<label>${l} ${t === "input" ? `<input data-k="${k}">` : `<textarea data-k="${k}" rows="2"></textarea>`}</label>`).join("")}
      <div class="acts">
        <label class="chk"><input type="checkbox" data-k="hero"> Hero — give it its own spread</label>
      </div>
    </div>
    <button class="ghost x" title="Remove">✕</button>`;
  el.querySelectorAll("[data-k]").forEach(inp => inp.oninput = () => { item[inp.dataset.k] = inp.type === "checkbox" ? inp.checked : inp.value; item.touched.add(inp.dataset.k); });
  el.querySelector(".x").onclick = () => { items = items.filter(i => i !== item); el.remove(); updateBar(); };
  return el;
}
const fill = (item, k, v, force) => {
  if (v == null || (!force && item.touched.has(k))) return;
  item[k] = v; const inp = item.el.querySelector(`[data-k="${k}"]`);
  inp.type === "checkbox" ? (inp.checked = !!v) : (inp.value = v);
};
const status = (item, msg, state = "") => { const s = item.el.querySelector(".st"); s.dataset.state = state; s.querySelector(".msg").textContent = msg; };

async function develop(item) {
  if (item.file.size > 95 * 1048576) { item.skip = true; return status(item, "too big for GitHub (max ~95 MB) — export a smaller JPEG", "err"); }
  fill(item, "title", titleOf(item.file.name)); fill(item, "location", item.gps);
  try { await createImageBitmap(item.file); status(item, "ready", "ok"); }
  catch { status(item, /heic|heif/i.test(item.file.type + item.file.name) ? "this browser can’t read HEIC — export as JPEG (or use Safari)" : "can’t read this image", "err"); item.skip = true; }
}
async function addFiles(list) {
  const OK = /^image\/(jpeg|png|webp)$/i, okName = /\.(jpe?g|png|webp)$/i, rejected = [];
  const fresh = [...list].filter(f => {
    if (items.some(i => i.file.name === f.name && i.file.size === f.size)) return false;
    if (OK.test(f.type) || (!f.type && okName.test(f.name))) return true;
    rejected.push(`${f.name} (${/heic|heif/i.test(f.type + f.name) ? "HEIC — export as JPEG" : f.type || "unknown type"})`); return false;
  });
  if (rejected.length) alert("Skipped — only JPEG, PNG or WebP:\n" + rejected.join("\n"));
  for (const file of fresh) {
    const item = { file, ctry: "", title: "", caption: "", location: "", note: "", hero: false, alt: "", gps: "", exif: {}, touched: new Set(), url: URL.createObjectURL(file) };
    items.push(item); $("#cards").append(card(item)); updateBar(); syncCtry();
  }
  // develop a few at a time
  const queue = items.filter(i => fresh.includes(i.file));
  const worker = async () => { for (let it; (it = queue.shift());) {
    it.exif = await readExif(it.file);
    it.el.querySelector(".tech").innerHTML = "<br>" + esc(settingsOf(it.exif));
    it.gps = await placeName(it.exif.coords);
    await develop(it);
  } };
  await Promise.all([worker(), worker(), worker()]);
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
    try { const html = await (await fetch(`${path}?t=${Date.now()}`, { cache: "no-store" })).text(); if (html.includes(`content="${needle}"`)) return log(`✓ Live → <a href="${path}" target="_blank">${location.origin}${path}</a>`); } catch {}
  }
  log("… still deploying. Check back in a minute.");
}

const isBackTarget = () => { const v = $("#country").value; return v === "__new" ? $("#newSeries").value === "back" : countries.find(c => c.slug === v)?.series === "back"; };
const isFoodTarget = () => countries.find(c => c.slug === $("#country").value)?.series === "food";
function syncCtry() { // back issues are months: each photo can belong to a different country of that trip
  const food = isFoodTarget(), on = isBackTarget() || food, v = $("#country").value, base = v === "__new" ? countries.find(() => false) : countries.find(c => c.slug === v);
  const month = v === "__new" ? $("#newMonth").value : base?.month;
  $("#ctryList").innerHTML = [...new Set(countries.filter(c => food ? c.series !== "food" : c.series === "back" && c.month === month).map(c => c.name))].map(n => `<option value="${esc(n)}">`).join("");
  document.querySelectorAll('.card [data-k="location"]').forEach(i => i.placeholder = food ? "Where you ate it: restaurant, city" : "");
  document.querySelectorAll(".card .ctry").forEach(l => { l.hidden = !on; l.querySelector("input").placeholder = food ? "Country of the dish" : v === "__new" ? ($("#newName").value || "Country") : (base?.name || "Country"); });
}
["#country", "#newSeries", "#newMonth", "#newName"].forEach(id => $(id).addEventListener("input", syncCtry));

$("#publish").onclick = async () => {
  if (!S.token) { // nothing lost: photos stay queued
    document.querySelector('[data-tab=settings]').click();
    $("#sMsg").textContent = "This device isn't connected to GitHub yet. Paste your token here (or open a setup link made on your laptop), then go back to Upload — your photos are still waiting.";
    return;
  }
  const btn = $("#publish"), logEl = $("#log"); btn.disabled = true; btn.hidden = true; logEl.hidden = false; logEl.innerHTML = ""; $(".log-k").hidden = false;
  const P = $("#prog"); P.hidden = false; P.className = "prog"; $("#again").hidden = true; let pct = 0, creep = 0;
  const prog = (v, label, step) => { pct = Math.max(pct, Math.min(100, v)); $("#progFill").style.width = pct + "%"; $("#progPct").textContent = Math.round(pct) + "%"; if (label) $("#progLbl").textContent = label;
    if (step != null) P.querySelectorAll("[data-s]").forEach(li => li.className = +li.dataset.s < step ? "done" : +li.dataset.s === step ? "now" : ""); };
  prog(2, "Developing photos…", 0); P.scrollIntoView({ behavior: "smooth", block: "center" });
  const log = m => { logEl.innerHTML += m + "\n"; logEl.scrollTop = 1e9; let x;
    if ((x = /^processing (\d+)\/(\d+)/.exec(m))) prog(4 + 52 * (x[1] - 1) / x[2], `Developing photo ${x[1]} of ${x[2]}…`, 0);
    else if ((x = /uploading .*\((\d+)\/(\d+)\)/.exec(m))) prog(58 + 22 * x[1] / x[2], `Uploading ${x[1]} of ${x[2]} files…`, 1);
    else if (/^committing/.test(m)) prog(57, "Uploading to GitHub…", 1);
    else if (/^✓ committed/.test(m)) prog(82, "Committed. Building the site…", 3);
    else if (/^✓ staged/.test(m)) { prog(100, "Staged ✓ · over to Claude", 4); P.classList.add("ok"); }
    else if (/deploying…/.test(m)) { clearInterval(creep); creep = setInterval(() => prog(pct + (97 - pct) * .04, null), 1000); }
    else if (/^✓ Live/.test(m)) { clearInterval(creep); prog(100, "Live ✓", 5); P.classList.add("ok"); }
    else if (/still deploying/.test(m)) { clearInterval(creep); prog(97, "Committed ✓. Still deploying: check back in a minute.", 4); }
    else if (/^✗/.test(m)) { clearInterval(creep); P.classList.add("err"); $("#progLbl").textContent = "Stopped. Nothing was saved."; }
  };
  try {
    let c, isNew = $("#country").value === "__new";
    if (isNew) {
      const name = $("#newName").value.trim(); if (!name) throw new Error("Give the new country a name.");
      const series = $("#newSeries").value, shelf = countries.filter(x => (x.series || "") === series);
      if (series === "back" && !$("#newMonth").value) throw new Error("Back Issues need the month of travel.");
      c = { name, folder: name, slug: slug(name), issue: Math.max(0, ...shelf.map(x => x.issue)) + 1, ...(series ? { series } : {}), ...(series ? { month: $("#newMonth").value } : {}), intro: $("#newIntro").value.trim(), photos: [] };
      const clash = countries.find(x => x.slug === c.slug);
      if (clash && (clash.series || "") === series && clash.month === c.month) c = JSON.parse(await readFile(`content/${clash.slug}.json`) || "null") || clash;
      else if (clash) { c.slug = `${c.slug}-${c.month || c.issue}`; c.folder = `${name} ${c.month || ""}`.trim(); }
      c.color ||= PALETTE[(c.issue - 1) % PALETTE.length];
    } else {
      if (!countries.length) { await loadCountries(); throw new Error("Issues weren't loaded on this device yet — they are now. Pick the country at the top, then hit Retry."); }
      const slugSel = $("#country").value; // always merge into the latest saved copy, never a stale one
      c = JSON.parse(await readFile(`content/${slugSel}.json`) || "null") || structuredClone(countries.find(x => x.slug === slugSel));
    }

    // group photos by country (only back issues can split; volumes are always one country)
    const back = c.series === "back", food = c.series === "food", groups = new Map([[c.name.toLowerCase(), { c, fresh: [] }]]);
    let nextNo = Math.max(c.issue, ...countries.filter(x => x.series === "back").map(x => x.issue));
    async function groupFor(name) {
      const key = name.toLowerCase(); if (groups.has(key)) return groups.get(key);
      const ex = countries.find(x => x.series === "back" && x.month === c.month && x.name.toLowerCase() === key);
      let g;
      if (ex) g = { c: JSON.parse(await readFile(`content/${ex.slug}.json`) || "null") || structuredClone(ex), fresh: [] };
      else {
        let sl = slug(name); if (countries.some(x => x.slug === sl) || [...groups.values()].some(x => x.c.slug === sl)) sl = `${sl}-${c.month}`;
        g = { c: { name, folder: countries.some(x => x.folder === name) ? `${name} ${c.month}` : name, slug: sl, issue: ++nextNo, series: "back", month: c.month, intro: "", photos: [] }, fresh: [] };
      }
      groups.set(key, g); return g;
    }
    const site = back || food ? JSON.parse(await readFile("site.config.json") || "{}") : {};

    const files = [];
    items.sort((a, b) => (a.exif.taken || "").localeCompare(b.exif.taken || ""));
    for (const [n, it] of items.entries()) {
      if (it.skip) { log(`  skipped ${it.file.name} (too large)`); continue; }
      const g = back && (it.ctry || "").trim() ? await groupFor(it.ctry.trim()) : groups.get(c.name.toLowerCase()), gc = g.c;
      if (gc.photos.some(p => p.file === it.file.name)) { log(`  skipped ${it.file.name} (already in ${gc.name})`); continue; }
      log(`processing ${n + 1}/${items.length} · ${it.file.name}${back ? ` → ${gc.name}` : ""}`);
      status(it, "processing…", "busy");
      const img = await processImage(it.file);
      const title = it.title.trim() || stem(it.file.name);
      let id = slug(title) || slug(stem(it.file.name)), k = 2;
      while ([...gc.photos, ...g.fresh].some(p => p.id === id)) id = `${slug(title)}-${k++}`;
      const { outs, ...meta } = img;
      const clean = await stripJpeg(it.file);
      const { taken, coords, ...exif } = it.exif; // capture time and GPS are used locally only (ordering, place name), never published
      if ((back || food) && !exif.camera) Object.assign(exif, { device: "phone", camera: site.backPhone || "Phone", lens: "" }); // exports often lose EXIF
      const v = Date.now().toString(36).slice(-5);
      g.fresh.push({ id, file: it.file.name, title, caption: it.caption.trim(), location: it.location.trim(), ...(it.note.trim() ? { note: it.note.trim() } : {}), ...(it.hero ? { hero: true } : {}), ...(food && (it.ctry || "").trim() ? { country: it.ctry.trim() } : {}), ...(food ? { device: "phone" } : {}), v, ...(it.alt ? { alt: it.alt } : {}), ...exif, ...meta, bytes: clean.size });
      files.push({ path: `originals/${gc.folder}/${it.file.name}`, blob: clean });
      for (const o of outs) files.push({ path: `public/img/${gc.slug}/${imgName({ id, v, ext: img.ext }, o.w)}`, blob: o.blob });
      status(it, "ready to commit", "ok");
    }
    const touched = [...groups.values()].filter(g => g.fresh.length);
    if (!touched.length) throw new Error("Nothing new to publish.");
    for (const g of touched) if (g.c.series === "back" && g.c.photos.length + g.fresh.length > 10) throw new Error(`Back Issues are toasties: max 10 frames per country. ${g.c.name} has ${g.c.photos.length}, you're adding ${g.fresh.length}. Drop ${g.c.photos.length + g.fresh.length - 10}.`);
    for (const g of touched) { g.c.photos.push(...g.fresh); files.push({ path: `content/${g.c.slug}.json`, blob: jsonBlob(g.c) }); }
    const total = touched.reduce((n, g) => n + g.fresh.length, 0);
    log(`committing ${total} photo${total > 1 ? "s" : ""} to ${S.repo}…`);
    const sha = await commit(files, [], `${touched.map(g => g.c.name).join(", ")}: add ${touched.flatMap(g => g.fresh.map(p => p.title)).join(", ")}`.slice(0, 180) + " [staged]", log);
    log("✓ staged — not deployed yet. Tell Claude \"new maal\": it identifies them, asks you on the Proof Desk, then deploys.");
    items.forEach(i => i.el.classList.add("done"));
    await loadCountries(); $("#country").value = touched[0].c.slug; toggleNew(); syncCtry();
    // uploads are staged: Vercel skips "[staged]" commits, Claude deploys after review
    items.forEach(i => { URL.revokeObjectURL(i.url); i.el.remove(); }); items = []; updateBar();
    $("#again").hidden = false; btn.textContent = "Upload for review →";
  } catch (e) {
    log("✗ " + e.message + " — nothing was saved. Your photos are still here: hit Retry.");
    items.forEach(i => !i.skip && status(i, "not saved — retry", "err"));
    btn.textContent = "Retry →"; btn.hidden = false;
  }
  btn.disabled = false;
};
$("#again").onclick = () => { $("#prog").hidden = true; $("#log").hidden = true; $(".log-k").hidden = true; $("#publish").hidden = false; window.scrollTo({ top: 0, behavior: "smooth" }); };

// ---------------- manage ----------------
let M = null, deleted = new Set();
function renderManage() {
  const c0 = countries.find(c => c.slug === $("#mCountry").value) || countries[0];
  if (!c0) { $("#mList").innerHTML = `<p class="note">No countries yet — upload some photos first.</p>`; return; }
  $("#mCountry").value = c0.slug;
  M = structuredClone(c0); deleted = new Set(); dirty = false;
  $("#mIntro").value = M.intro || ""; $("#mColor").value = M.color || "#D9381E";
  $("#mSpot").value = M.spotify || ""; $("#mName").value = M.name; $("#mIssue").value = M.issue; $("#mSeries").value = M.series || ""; $("#mMonth").value = M.month || ""; $("#mView").href = `/${M.slug}`;
  $("#mCount").textContent = `${M.photos.length} photos · ${M.photos.filter(p => p.hero).length} heroes · ${M.photos.filter(p => !p.caption || !p.location).length} missing subtitle/place`;
  const ext = p => p.ext || "webp";
  $("#mList").innerHTML = M.photos.map(p => `<div class="mrow" draggable="true" data-id="${esc(p.id)}">
    <span class="grip">⋮⋮</span><div class="mv"><button class="ghost up" title="Move up">↑</button><button class="ghost dn" title="Move down">↓</button></div>
    <img src="/img/${M.slug}/${imgName(p, p.widths[0])}" alt="" loading="lazy">
    <div class="f">
      <label>Title <input data-k="title" value="${esc(p.title)}"></label>
      <label>Where <input data-k="location" value="${esc(p.location)}"></label>
      <label class="wide">Subtitle <textarea data-k="caption" rows="2">${esc(p.caption)}</textarea></label>
      <label class="wide">Notes for Claude <input data-k="note" value="${esc(p.note || "")}" placeholder="optional — notes for Claude"></label>
      <span class="wide aimsg"></span>
    </div>
    <div class="acts"><button class="ghost star" aria-pressed="${!!p.cover}" title="Cover photo">★</button><button class="ghost herob" aria-pressed="${!!p.hero}" title="Hero — gets its own spread">◆</button><button class="ghost delb" title="Delete">✕</button></div>
  </div>`).join("");
  const list = $("#mList");
  list.querySelectorAll(".mrow").forEach(row => {
    const p = () => M.photos.find(x => x.id === row.dataset.id);
    row.querySelectorAll("[data-k]").forEach(i => i.oninput = () => { p()[i.dataset.k] = i.value; markDirty(); });
    const move = d => { const sib = d < 0 ? row.previousElementSibling : row.nextElementSibling; if (!sib) return;
      d < 0 ? list.insertBefore(row, sib) : list.insertBefore(sib, row);
      const order = [...list.children].map(r => r.dataset.id); M.photos.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)); markDirty(); row.scrollIntoView({ block: "nearest" }); };
    row.querySelector(".up").onclick = () => move(-1); row.querySelector(".dn").onclick = () => move(1);
    row.querySelector(".star").onclick = () => { M.photos.forEach(x => delete x.cover); p().cover = true; markDirty(); list.querySelectorAll(".star").forEach(s => s.setAttribute("aria-pressed", s.closest(".mrow") === row)); };
    row.querySelector(".herob").onclick = e => { const x = p(); x.hero = !x.hero; markDirty(); e.currentTarget.setAttribute("aria-pressed", x.hero); };
    row.querySelector(".delb").onclick = () => { const id = row.dataset.id; deleted.has(id) ? deleted.delete(id) : deleted.add(id); row.classList.toggle("del"); markDirty(); };
    row.ondragstart = () => row.classList.add("dragging");
    row.ondragend = () => { row.classList.remove("dragging"); const order = [...list.children].map(r => r.dataset.id); M.photos.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)); };
  });
  list.ondragover = e => {
    e.preventDefault(); const drag = list.querySelector(".dragging"); if (!drag) return;
    const after = [...list.querySelectorAll(".mrow:not(.dragging)")].find(r => e.clientY < r.getBoundingClientRect().top + r.offsetHeight / 2);
    after ? list.insertBefore(drag, after) : list.append(drag);
  };
}
$("#mIntro").oninput = e => { if (M) { M.intro = e.target.value; markDirty(); } };
$("#mColor").oninput = e => { if (M) { M.color = e.target.value; markDirty(); } };
$("#mSpot").oninput = e => { if (M) { M.spotify = e.target.value.trim(); markDirty(); } };
$("#mName").oninput = e => { if (M) { M.name = e.target.value; markDirty(); } };
$("#mSeries").onchange = e => { if (M) { e.target.value ? M.series = e.target.value : delete M.series; markDirty(); } };
$("#mMonth").oninput = e => { if (M) { e.target.value ? M.month = e.target.value : delete M.month; markDirty(); } };
$("#mIssue").oninput = e => { if (M) { M.issue = Math.max(1, +e.target.value || 1); markDirty(); } };
$("#mCountry").onchange = () => { if (dirty && !confirm("Discard unsaved changes to this issue?")) { $("#mCountry").value = M.slug; return; } renderManage(); };
$("#mDelIssue").onclick = async () => {
  if (!M) return;
  if (prompt(`This deletes the whole ${M.name} issue — every photo and original. Type the issue name to confirm.`) !== M.name) return;
  const logEl = $("#mLog"); logEl.hidden = false; logEl.innerHTML = ""; const log = m => { logEl.innerHTML += m + "\n"; };
  try {
    const dels = [`content/${M.slug}.json`, ...M.photos.flatMap(p => [`originals/${M.folder}/${p.file}`, ...p.widths.map(w => `public/img/${M.slug}/${imgName(p, w)}`)])];
    await commit([], dels, `Delete issue: ${M.name}`, log); dirty = false;
    log("✓ deleted"); await loadCountries(); renderManage();
  } catch (e) { log("✗ " + e.message); }
};

$("#mSave").onclick = async () => {
  if (!M) return;
  const btn = $("#mSave"), logEl = $("#mLog"); btn.disabled = true; logEl.hidden = false; logEl.innerHTML = "";
  const log = m => { logEl.innerHTML += m + "\n"; };
  try {
    const gone = M.photos.filter(p => deleted.has(p.id));
    if (gone.length && !confirm(`Delete ${gone.length} photo(s) permanently, including the originals?`)) throw new Error("cancelled");
    const dels = gone.flatMap(p => [`originals/${M.folder}/${p.file}`, ...p.widths.map(w => `public/img/${M.slug}/${imgName(p, w)}`)]);
    M.photos = M.photos.filter(p => !deleted.has(p.id));
    // merge your edits onto the latest saved copy, so photos published meanwhile (another tab, another device) aren't lost
    const F = JSON.parse(await readFile(`content/${M.slug}.json`) || "null") || M;
    const mine = new Map(M.photos.map(p => [p.id, p]));
    const EDIT = ["title", "caption", "location", "note", "hero", "cover"];
    const merged = M.photos.map(p => { const f = F.photos.find(q => q.id === p.id) || p; const out = { ...f }; EDIT.forEach(k => { if (p[k] === undefined || p[k] === false) delete out[k]; else out[k] = p[k]; }); return out; });
    const added = F.photos.filter(q => !mine.has(q.id) && !deleted.has(q.id));
    if (added.length) log(`  kept ${added.length} photo(s) published meanwhile`);
    const out = { ...F, name: M.name, intro: M.intro, color: M.color, issue: M.issue, spotify: M.spotify, photos: [...merged, ...added] };
    if (M.series) out.series = M.series; else delete out.series;
    if (M.month) out.month = M.month; else delete out.month;
    if (!out.spotify) delete out.spotify;
    const files = [{ path: `content/${M.slug}.json`, blob: jsonBlob(out) }];
    log("committing…");
    const sha = await commit(files, dels, `${M.name}: edit${gone.length ? `, remove ${gone.length}` : ""}`, log);
    log("✓ saved"); dirty = false;
    const slugNow = M.slug;
    await loadCountries(); $("#mCountry").value = slugNow; renderManage();
    await waitLive(`/${slugNow}`, sha, log);
    btn.textContent = "Publish →";
  } catch (e) {
    log("✗ " + e.message + " — nothing was saved. Your photos are still here: hit Retry.");
    items.forEach(i => !i.skip && status(i, "not saved — retry", "err"));
    btn.textContent = "Retry publish →";
  }
  btn.disabled = false;
};

// ---------------- homepage ----------------
let CFG = null;
async function loadSite() {
  if (!S.token) return;
  CFG = JSON.parse(await readFile("site.config.json") || "{}");
  $("#hName").value = CFG.siteName || ""; $("#hAuthor").value = CFG.author || ""; $("#hTag").value = CFG.tagline || "";
  $("#hIntroT").value = CFG.introTitle || ""; $("#hIntro").value = CFG.intro || ""; $("#hSideT").value = CFG.sidebarTitle || ""; $("#hSide").value = CFG.sidebar || "";
  $("#hBio").value = CFG.bio || ""; $("#hBack").value = CFG.backNote || ""; $("#hSpot").value = CFG.spotify || ""; $("#hYt").value = CFG.youtube || ""; $("#hSpotL").value = CFG.spotifyLabel || ""; $("#hYtL").value = CFG.youtubeLabel || ""; $("#hLinks").value = (CFG.links || []).map(l => `${l.label} | ${l.url}`).join("\n");
  $("#hPrev").innerHTML = md(CFG.bio);
  PIC = { file: null, remove: false }; $("#hPic").value = ""; $("#hPicCap").value = CFG.editorPic?.caption || ""; showPic();
}
let PIC = { file: null, remove: false };
function showPic() {
  const im = $("#hPicPrev"), ep = CFG?.editorPic;
  if (PIC.file) { im.src = URL.createObjectURL(PIC.file); im.hidden = false; }
  else if (ep && !PIC.remove) { im.src = ep.src.replace("{w}", ep.widths[0]); im.hidden = false; }
  else im.hidden = true;
  $("#hPicDel").hidden = im.hidden;
}
$("#hPic").addEventListener("change", e => {
  const f = e.target.files[0]; if (!f) return;
  if (/heic|heif/i.test(f.type + f.name)) { alert("HEIC can't be read in the browser — export as JPEG first."); e.target.value = ""; return; }
  PIC = { file: f, remove: false }; showPic(); savePic();
});
$("#hPicDel").onclick = () => { if (!confirm("Remove the editor's picture?")) return; PIC = { file: null, remove: true }; $("#hPic").value = ""; showPic(); savePic(); };
async function picChanges(fresh, log) { // mutates fresh, returns files + deletes
  const files = [], dels = [], old = fresh.editorPic;
  const oldPaths = old ? old.widths.map(w => "public" + old.src.replace("{w}", w)) : [];
  if (PIC.file) {
    log("  developing picture…");
    const im = await processImage(PIC.file), v = Date.now().toString(36);
    const src = `/img/home/editor-${v}-{w}.${im.ext}`;
    im.outs.forEach(o => files.push({ path: "public" + src.replace("{w}", o.w), blob: o.blob }));
    fresh.editorPic = { src, widths: im.widths, w: im.w, h: im.h, color: im.color, lqip: im.lqip };
    dels.push(...oldPaths);
  } else if (PIC.remove) { delete fresh.editorPic; dels.push(...oldPaths); }
  if (fresh.editorPic) fresh.editorPic.caption = $("#hPicCap").value.trim();
  return { files, dels };
}
async function savePic() {
  const logEl = $("#hPicLog"); logEl.hidden = false; logEl.innerHTML = ""; const log = m => { logEl.innerHTML += m + "\n"; };
  $("#hPic").disabled = true;
  try {
    const fresh = JSON.parse(await readFile("site.config.json") || "{}");
    const { files, dels } = await picChanges(fresh, log);
    files.push({ path: "site.config.json", blob: new Blob([JSON.stringify(fresh, null, 2) + "\n"]) });
    const sha = await commit(files, dels, PIC.remove ? "Homepage: remove editor's picture" : "Homepage: editor's picture", log);
    CFG.editorPic = fresh.editorPic; PIC = { file: null, remove: false }; $("#hPic").value = ""; showPic();
    $("#hPicRetry").hidden = true; log("✓ uploaded"); await waitLive("/", sha, log);
  } catch (e) {
    log("✗ " + (e?.message || e) + " — not saved; the current picture stays on the site.");
    $("#hPicRetry").hidden = false; console.error(e);
  }
  finally { $("#hPic").disabled = false; }
}
$("#hPicCap").addEventListener("input", markDirty);
$("#hPicRetry").onclick = () => savePic();
["hName", "hAuthor", "hTag", "hBio", "hBack", "hLinks", "hSpot", "hYt", "hSpotL", "hYtL", "hIntroT", "hIntro", "hSideT", "hSide"].forEach(id => $("#" + id).addEventListener("input", () => { markDirty(); if (id === "hBio") $("#hPrev").innerHTML = md($("#hBio").value); }));
$("#hSave").onclick = async () => {
  const logEl = $("#hLog"); logEl.hidden = false; logEl.innerHTML = ""; const log = m => { logEl.innerHTML += m + "\n"; };
  try {
    const fresh = JSON.parse(await readFile("site.config.json") || "{}"); // keep keys this form doesn't touch
    Object.assign(fresh, { siteName: $("#hName").value.trim() || fresh.siteName, author: $("#hAuthor").value.trim(), tagline: $("#hTag").value.trim(), bio: $("#hBio").value.trim(), backNote: $("#hBack").value.trim(), introTitle: $("#hIntroT").value.trim(), intro: $("#hIntro").value.trim(), sidebarTitle: $("#hSideT").value.trim(), sidebar: $("#hSide").value.trim(), spotify: $("#hSpot").value.trim(), youtube: $("#hYt").value.trim(), spotifyLabel: $("#hSpotL").value.trim(), youtubeLabel: $("#hYtL").value.trim(),
      links: $("#hLinks").value.split("\n").map(l => l.split("|").map(x => x.trim())).filter(([a, b]) => a && /^https?:\/\//.test(b || "")).map(([label, url]) => ({ label, url })) });
    const { files, dels } = await picChanges(fresh, log);
    files.push({ path: "site.config.json", blob: new Blob([JSON.stringify(fresh, null, 2) + "\n"]) });
    const sha = await commit(files, dels, "Homepage: update bio & details", log);
    CFG = fresh; PIC = { file: null, remove: false }; $("#hPic").value = ""; showPic();
    dirty = false; log("✓ saved"); await waitLive("/", sha, log);
  } catch (e) { log("✗ " + e.message); }
};

// ---------------- boot ----------------
$("#sLink").onclick = async () => {
  if (!S.token) { $("#sMsg").textContent = "Connect this device first, then make the link."; return; }
  const code = btoa(JSON.stringify({ repo: S.repo, branch: S.branch, token: S.token })).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const url = `${location.origin}/admin#setup=${code}`;
  const out = $("#sLinkOut"); out.hidden = false; out.value = url; out.select();
  if (navigator.share) { try { await navigator.share({ title: "Darkroom setup", url }); return; } catch {} }
  try { await navigator.clipboard.writeText(url); $("#sMsg").textContent = "✓ Setup link copied. Open it on the other device."; } catch { $("#sMsg").textContent = "Copy the link below and open it on the other device."; }
};
loadShelves(); // instant, no token needed
if (window.__linked) {
  document.querySelector('[data-tab=settings]').click();
  $("#sMsg").textContent = S.token ? `✓ This device is now connected to ${S.repo}. Head to Upload.` : "✗ That setup link didn't work.";
  if (S.token) loadCountries().catch(e => alert(e.message));
}
else if (!S.token || !S.repo) document.querySelector('[data-tab=settings]').click();
else loadCountries().catch(e => alert(e.message));
