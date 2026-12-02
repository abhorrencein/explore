// POST /api/caption — writes a magazine-style caption from a one-line note.
// Only callers holding a GitHub token with push access to this site's repo may use it.
// Needs ANTHROPIC_API_KEY in Vercel env; without it returns 501 and the uploader keeps the note as-is.
export async function POST(request) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return Response.json({ error: "no-key" }, { status: 501 });

  const owner = process.env.VERCEL_GIT_REPO_OWNER, repo = process.env.VERCEL_GIT_REPO_SLUG;
  const auth = request.headers.get("authorization") || "";
  const gh = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
    headers: { Authorization: auth, Accept: "application/vnd.github+json", "User-Agent": "lvx-darkroom" },
  });
  const info = gh.ok ? await gh.json() : null;
  if (!info?.permissions?.push) return Response.json({ error: "unauthorized" }, { status: 401 });

  const { title = "", place = "", note = "", country = "", taken = "" } = await request.json();
  if (!note.trim()) return Response.json({ caption: "" });

  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: process.env.CAPTION_MODEL || "claude-haiku-5-5",
      max_tokens: 200,
      messages: [{ role: "user", content:
`You write photo captions for a vintage travel magazine. Write ONE caption, 1–2 sentences, max 35 words, present tense, concrete and sensory, no clichés, no hashtags, no quotation marks, no emojis. Use only the facts given; do not invent names or events.
Title: ${title}
Place: ${place || "unknown"}, ${country}
Time: ${taken || "unknown"}
Photographer's note: ${note}
Reply with the caption only.` }],
    }),
  });
  const j = await r.json().catch(() => ({}));
  const caption = j.content?.[0]?.text?.trim();
  return caption ? Response.json({ caption }) : Response.json({ error: "caption-failed" }, { status: 502 });
}
