# Proof Desk routine (runs hourly as a scheduled task)

Site: Individual Geographic (repo `abhorrencein/explore`, live at https://lvx-explore.vercel.app).
Proof Desk artifact: slug `bb5061c6-b57e-4737-bb62-bfe1d299a248` (https://claude.ai/artifact/Q8ZS1Bas5fGuoFhfNRi8DD).
Commit as `abhorrencein <88615300+abhorrencein@users.noreply.github.com>`, ending messages with the Co-Authored-By / Claude-Session lines your session gives you.

Do the steps in order. If neither step finds work, stop: say nothing, change nothing.

## 1. Apply sign-offs

1. `db_query` the artifact, collection `batches`, where `status == "final"`.
2. For each such batch, `db_query` collection `proofs` where `batch == <batch>`.
3. For every proof with `approved: true`:
   - Find the photo by its `key` (`<slug>/<id>`) in `content/<slug>.json`.
   - Set `title`, `caption` and `location` from the proof, and set `hero` only when the proof's hero is true.
   - Use the proof's `answers` (paired with `questions`) to fill gaps, e.g. a "where" answer becomes `location`.
   - Read the editor's `note` and act on it if it asks for a change to that photo.
   - Set `reviewed: true`.
4. Leave unapproved proofs untouched.
5. Run `npm run build`, then commit and push.
6. `db_write` `batches/<batch>` with the same body plus `status: "applied"`.
7. If that batch is what the desk is currently showing, clear the desk: publish `queue.json` = `{"batch":"clear","note":"","ask":[],"photos":[]}` and remove its images (see step 2.4).

## 2. Queue new uploads

1. New photos are any in `content/*.json` without `reviewed: true`.
   - Skip any whose key is already in the desk's current `queue.json` (`read_file` it from the artifact).
   - If nothing is new, stop.
2. Look at each new photo (`public/img/<slug>/<id>[-v]-960.webp`) and write a draft:
   - **Title:** 2–5 words, witty, built from the filename hint when there is one.
   - **Caption:** one concrete sentence, dry humour, British spelling.
   - **Location:** only if certain.
   - **Hero:** flag one if a frame is special.
   - House style: "The Toyota Rebels", "Alley Diplomacy", "Lion Rock, Rain Check".
   - Write the drafts straight into the content JSON (keep `reviewed` false), rebuild, commit and push, so the site shows decent titles meanwhile.
3. **Questions:**
   - Ask only about Nikon frames (Volumes), and only where you genuinely can't tell: a place, a story.
   - Phone frames (`device: "phone"`: Back Issues, Cliff Notes) are an afterthought. Draft them yourself and ask nothing, apart from a missing country in a multi-country Back Issue.
   - Phones without EXIF are the Samsung Galaxy S22 Ultra.
4. Build the batch:
   - Write `/tmp/drafts.json` (format at the top of `scripts/proofs.mjs`; batch id `YYYY-MM-DD-HHMM`).
   - Run `node scripts/proofs.mjs /tmp/drafts.json /tmp/proofs`.
   - `list_files` the artifact.
   - Then `publish_files` with `slug`, `base_version` = the live version, mode patch: send `queue.json` plus every `img/*.webp` from `/tmp/proofs`, and `remove` the artifact's old `img/*` files not in this batch.
   - Never send or touch `index.html`.
5. Send the owner a push notification: "N new frames on the Proof Desk".

## Notes
- **Volumes** (Nikon) are lettered: issue 1 = Vol. A. **Back Issues** (phone era, `series: "back"`) are grouped by `month`, with a maximum of 10 frames per country.
- Never invent places. Never touch originals, image files or photo order, except to set a cover or hero when asked.
