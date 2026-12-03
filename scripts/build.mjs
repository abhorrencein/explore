// Generates the site into public/ from content/*.json, i18n/hi.json and site.config.json.
// Each page family lives in scripts/build/*; they run in this order.
import "./build/core.mjs";
import "./build/volumes.mjs";
import "./build/back.mjs";
import "./build/food.mjs";
import "./build/extras.mjs";
import "./build/home.mjs";
import "./build/seo.mjs";
import "./css.mjs";
