# LVX — photographs, filed by country

## Adding photos (the whole workflow)

1. Make a folder per country and drop in full-res JPEGs. **The filename is the title.**
   ```
   originals/Singapore/Marina Bay at blue hour.jpg
   originals/Singapore/Hawker steam.jpg
   ```
   Want a fixed order? Prefix numbers: `01 Marina Bay.jpg` (the number is stripped from the title). Otherwise photos are ordered by capture time.

2. Run:
   ```
   npm run add
   ```
   For each new photo it asks two things:
   - **Where exactly?** — pre-filled from the photo's GPS when available (just press Enter)
   - **What's the story?** — one line, or Enter to skip

   With `ANTHROPIC_API_KEY` set, that line gets written up into a magazine-style caption. Without it, your line is used as-is.
   It also makes web-sized copies (960 / 1600 / 2400 px WebP) and reads the camera, lens and settings from EXIF.

3. Preview locally: `npm run dev` → http://localhost:3000
4. Publish: `git add -A && git commit -m "photos" && git push`

To fix a caption or title later, edit `content/<country>.json`. To set the cover photo, add `"cover": true` to that photo. To change a country's accent colour, edit `"color"`. To remove a photo, delete it from `originals/` and run `npm run add` again.

## Layouts
The layout is picked from each photo's shape. Landscapes alternate between full-bleed, left and right. Two portraits in a row are paired. A single portrait gets a colour plate taken from the photo. Squares are centred and panoramas span the full width. When the date changes, a new day section starts.

## Full resolution
Vercel's free plan allows 100 MB per deployment, so the originals are **not** deployed. They stay in the GitHub repo and the "Full resolution" button loads them from there. Set this once in `site.config.json`:
```
"fullResBase": "https://raw.githubusercontent.com/<github-user>/<repo>/main/originals/"
```
(This needs a public repo. With it left blank, the button is hidden. Files must be under 100 MB each.)

## First-time setup
1. `npm install`
2. Create a public GitHub repo and push this folder to it.
3. On vercel.com: **Add New → Project → import the repo**. The settings are already in `vercel.json`, so just click Deploy.

## Review workflow (no AI key)
1. Upload in `/admin` → filename becomes the title; add subtitle / place / **Notes for Claude** if you like → Publish.
2. Tell Claude in chat. Claude pulls this repo, finds photos **without `"reviewed": true`** in `content/*.json`,
   looks at each original, reads your notes, and proposes title / subtitle / place / hero picks in one batch.
3. Approve or tweak in one reply → Claude commits the edits and sets `"reviewed": true`.

## Proof Desk (review app)
After an upload, Claude writes a drafts file and runs `node scripts/proofs.mjs drafts.json /home/claude/proofs`,
then republishes the Proof Desk artifact (https://claude.ai/artifact/Q8ZS1Bas5fGuoFhfNRi8DD, slug bb5061c6-b57e-4737-bb62-bfe1d299a248)
with the new queue.json + 960px images. R. answers and signs off there; "Send to Claude" stores everything in the artifact's db
(`proofs/<batch>__<slug>__<id>`, `batches/<batch>`). Claude reads it with db_query and commits the final titles/captions/places.
