# Individual Geographic

R.'s photo journal, built as a 1990s National Geographic homage. It's a static site: `scripts/build.mjs` turns `content/*.json` into `public/`, and Vercel deploys it on every push.

## Adding photos
1. Open **/admin** (the Darkroom) and pick a Volume or + New country. Then drop in full-res photos.
   - The filename becomes the title. Add a subtitle, place or "Notes for Claude" if you like, then hit **Publish**.
   - The browser does all the processing:
     - makes 960 and 2400 px WebP copies;
     - reads the camera settings from EXIF;
     - strips metadata (GPS, dates) from the original;
     - commits everything to GitHub.
2. Tell Claude in chat. Claude reviews the photos without `"reviewed": true`, writes titles, captions and places, puts each on a side of the tape, and commits them.
3. For edits, use the Darkroom's **Issues** tab (reorder, ★ cover, ◆ hero, delete) and **Homepage** tab (intro, editor's note, embeds).

## Structure
- `content/<slug>.json`: one country, with its photos in display order.
  - Nikon trips are **Volumes** (issue 1 = Vol. A).
  - Phone-era trips are archived **Back Issues** (`"series": "back"`, `"month": "YYYY-MM"`), reachable only from the bottom of About at `/back`.
  - Phone frames (`"device": "phone"`) never appear in Volumes.
  - Each Volume has sides, a wink at cassettes (the wording stays photographic: frames, contact sheet): `"side": "a"` (Bangers: loud, busy, colour), `"b"` (Slow Jams: quiet, empty, wide) or `"hidden"` (one oddball, shown after a silence). No side = Side A. Five frames per Volume carry `"pick": true`: the home page shuffles its cover from those on every visit (the Volume page keeps its fixed `cover`). The cover photo comes first; the contact sheet on the home page and the Volume lists every frame with its shutter speed.
- `"map"` in a country file: `{ "Place": [lat, lon] }` for each place (the last part of a photo's location). Town-level only, set by hand. The fold-out map shows every place that has coordinates.
- `content/food.json`: **Foods from Around the World**, the food shelf at `/food`. Phone shots only, whatever we ate, filed by country; each photo carries `"country"`. Upload by picking "Foods from Around the World (food · phone)" in the Darkroom and filling in the dish's country.
- `site.config.json`: name, intro, editor's note (`## Heading` segments, `[[youtube]]`-style props), embeds, gear, version history.
- `originals/`: full-res files. They're not deployed (Vercel's 100 MB limit); the lightbox's 1:1 button loads them from raw.githubusercontent.com, so the repo must stay public.
- `i18n/ui.json` (interface + site copy) and `i18n/<slug>.json` (`{ country, photos: { <id>: {...} } }`): the Hindi, filed next to the content it translates.
- Link previews (`public/og/`) are generated magazine covers. Their text is drawn from `assets-src/CormorantGaramond-Bold.ttf` (SIL OFL, licence alongside) via opentype.js, so the build needs no system fonts.
- `public/img/<slug>/`: web copies. `public/admin/`: the Darkroom. `public/assets/` is generated: never edit it (see Code).

## Code
- `scripts/build.mjs` runs the page families in `scripts/build/` in order: `core` (shared helpers, Hindi `L()/U()/PT()`, page chrome, OG cards) → `volumes` → `back` → `food` → `extras` (Darkroom shelf list, lab maps) → `home` (+ 404) → `seo`, then `scripts/css.mjs`.
- `src/css/tokens.css`: fonts and the house palette, the one place to change type or colour. `src/css/<bundle>/NN-*.css`: partials, concatenated in file-name order and minified into `public/assets/<bundle>.css` (`site` on every page, `home` on the homepage, `issue` on Volumes/food/Back Issues, `admin`). Order is the cascade: later files win.
- `src/js/site.js`, `src/js/admin.js`: minified into `public/assets/`.
- `npm run pan`: grade new food cuts → score Volume frames → build → QA. `npm run qa [/page/ …]`: the sweep alone (`scripts/qa.py`, needs Playwright).

## Local
`npm install`, then `npm run dev` → http://localhost:3000 (serves originals locally too).

## Proof Desk (optional)
For a big batch, Claude can load new photos onto the Proof Desk artifact (`scripts/proofs.mjs`) for sign-off. Otherwise, review happens in chat. There are no scheduled jobs and no CI.

### Splitting, reframing and grading food photos
`scripts/crops.json` holds every cut: `crops` (one entry per dish, box = fractions of the upright photo; `inherit` reuses the parent's words), `parents` (hide once split, or face-crop), `reframe` (re-cut a photo in place; `faceless` ones also replace the original), `auto` (attention-led square, stepped in). Every cut gets the house film grade (warm, soft blacks, a touch more colour). `node scripts/crop.mjs` adds what's new; `--regrade` re-renders all crops. The counts round down to the ten, "130+", never a precise number.
