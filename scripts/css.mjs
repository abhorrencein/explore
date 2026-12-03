// Bundles src/css/<bundle>/*.css (in file-name order, tokens first) and src/js/*.js into minified public/assets/*.
// Edit the partials, never public/assets: it is regenerated on every build.
import fs from "node:fs/promises";
import { transform } from "esbuild";
const BUNDLES = { site: ["tokens.css", "site"], home: ["home"], issue: ["issue"], admin: ["tokens.css", "admin"] };
const read = async p => (await fs.stat(`src/css/${p}`)).isDirectory()
  ? (await Promise.all((await fs.readdir(`src/css/${p}`)).filter(f => f.endsWith(".css")).sort().map(f => fs.readFile(`src/css/${p}/${f}`, "utf8")))).join("")
  : fs.readFile(`src/css/${p}`, "utf8");
const min = process.argv.includes("--dev") ? false : true;
await fs.mkdir("public/assets", { recursive: true });
for (const [name, parts] of Object.entries(BUNDLES)) {
  const css = (await Promise.all(parts.map(read))).join("\n");
  await fs.writeFile(`public/assets/${name}.css`, min ? (await transform(css, { loader: "css", minify: true })).code : css);
}
for (const f of await fs.readdir("src/js")) {
  const js = await fs.readFile(`src/js/${f}`, "utf8");
  await fs.writeFile(`public/assets/${f}`, min ? (await transform(js, { loader: "js", minify: true, legalComments: "none" })).code : js);
}
