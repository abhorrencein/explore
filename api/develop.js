// POST /api/develop — the AI photo editor behind the Darkroom uploader.
//   mode "develop": { image (base64 JPEG), filename, country, settings, gpsPlace, story? } → { title, subtitle, location, location_confidence, hero, alt }
//   mode "rewrite": { title, place, story, country }                                    → { subtitle }
// Only callers holding a GitHub token with push access to this site's repo may use it.
// Needs ANTHROPIC_API_KEY in the Vercel project's environment variables.
const MODEL = process.env.DEVELOP_MODEL || "claude-sonnet-5-5";

const EDITOR = `You are the photo editor of "Individual Geographic", a personal travel photo journal styled as a tongue-in-cheek homage to 1990s National Geographic. Titles are short and evocative (2–4 words), never clichéd or generic ("Urban Life", "Hustle and Bustle" are banned). Subtitles are one plain, concrete sentence in present tense, max 16 words, describing what is actually in the frame — no hype, no emojis, no quotation marks, no invented facts.`;

async function authorised(request) {
  const owner = process.env.VERCEL_GIT_REPO_OWNER, repo = process.env.VERCEL_GIT_REPO_SLUG;
  const r = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
    headers: { Authorization: request.headers.get("authorization") || "", Accept: "application/vnd.github+json", "User-Agent": "individual-geographic" },
  });
  return r.ok && (await r.json()).permissions?.push === true;
}

async function claude(content, maxTokens = 400) {
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: MODEL, max_tokens: maxTokens, system: EDITOR, messages: [{ role: "user", content }] }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error?.message || `Anthropic ${r.status}`);
  return j.content?.map(b => b.text || "").join("").trim();
}

const json = text => { const m = text.match(/\{[\s\S]*\}/); return m ? JSON.parse(m[0]) : null; };

export async function POST(request) {
  if (!process.env.ANTHROPIC_API_KEY) return Response.json({ error: "no-key" }, { status: 501 });
  if (!(await authorised(request))) return Response.json({ error: "unauthorized" }, { status: 401 });
  const b = await request.json();

  try {
    if (b.mode === "rewrite") {
      const text = await claude([{ type: "text", text:
`Write the subtitle for this photo from the photographer's own note. Keep their meaning and any facts they give; add nothing else.
Title: ${b.title || ""}
Place: ${b.place || "unknown"}, ${b.country || ""}
Photographer's note: ${b.story}
Reply with the subtitle only.` }], 150);
      return Response.json({ subtitle: text.replace(/^["']|["']$/g, "") });
    }

    const text = await claude([
      { type: "image", source: { type: "base64", media_type: "image/jpeg", data: b.image } },
      { type: "text", text:
`Develop this frame for the ${b.country || "travel"} issue.
Photographer's filename: "${b.filename || ""}" — if it reads like a real title (not a camera default like DSC_0042), keep its spirit and refine it; otherwise invent one.
Camera settings: ${b.settings || "unknown"}
GPS reverse-geocode: ${b.gpsPlace || "none"}
${b.story ? `Photographer's note: ${b.story}` : ""}
Return ONLY a JSON object:
{"title": "...", "subtitle": "...", "location": "most specific place you can identify (landmark, street or neighbourhood, then city area) — empty string if you are not reasonably sure", "location_confidence": "high|medium|low", "hero": true/false (true only if the frame is striking enough to anchor a full-page spread), "alt": "plain description for screen readers, max 20 words"}` },
    ], 500);
    const out = json(text);
    if (!out) throw new Error("unreadable reply");
    return Response.json(out);
  } catch (e) {
    return Response.json({ error: String(e.message || e) }, { status: 502 });
  }
}
