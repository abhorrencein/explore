# Notes for Claude (read first)

Individual Geographic: R.'s 90s-NatGeo-homage photo journal. Public repo, deployed by Vercel on push. README.md has the structure; this file has the working rules.

## Where things live
- Copy & data: `content/<slug>.json` (Volumes, Back Issues, `food.json`), Hindi in `i18n/<slug>.json` + `i18n/ui.json`, site text in `site.config.json`.
- Pages: `scripts/build/<family>.mjs` (core → volumes → back → food → extras → home → seo).
- Styling: `src/css/tokens.css` (fonts, palette) + `src/css/<bundle>/NN-*.css`. Never edit `public/assets/` (generated, gitignored).
- Food cuts/grades: `scripts/crops.json` + `node scripts/crop.mjs`. Vibrancy: `node scripts/vibe.mjs`. Proof Desk batches: `node scripts/proofs.mjs drafts.json outDir`.

## Workflow
- The user uploads in the Darkroom (/admin); those commits say "[staged]" and don't deploy (vercel.json ignoreCommand).
- "new maal" / "pan" = review the batch: identify dishes from visual evidence (logos, receipts, placemats), split multi-dish photos, crop out faces, grade, tag `moods`, write Hindi. Ask only what can't be verified, via the Proof Desk artifact.
- Then `npm run pan` (crop → vibe → build → QA) and push once. `git pull --rebase` first.

## Rules
- Headline type is the serif (Cormorant Garamond, after the 1997 channel wordmark); kickers Oswald; body Libre Franklin.
- Counts are shown rounded down to the ten ("130+"), never exact.
- Voice: curious, irreverent, honest; a Bourdain worldview, not his prose. Never invent memories, reactions, venues, branches, addresses or dishes; mark uncertain things as uncertain. The author is vegetarian. Keep the user's venue spellings.
- Homepage keeps the yellow NatGeo palette (not SaaS); the food page is 90s, cleaned up (not comic-book). No autoplay sound. No copyrighted covers/characters.
- No secrets in the repo (the GitHub token lives only in the Darkroom's localStorage), no API keys, no CI or scheduled jobs. The repo stays public (the lightbox loads originals from raw.githubusercontent.com).
- Before pushing a visual change: `npm run qa` must print "QA clean".
