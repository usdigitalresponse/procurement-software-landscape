// Adds a version to the scripts and stylesheets the published pages load, such as
// assets/js/page.js?v=1a2b3c4, so each deploy's pages load that deploy's files.
//
// GitHub Pages lets browsers keep every file for 10 minutes. Without a version, a
// visitor who loaded the site just before a deploy can get the new index.html with the
// old, cached page.js or stylesheet, which may not work with it (or may be blocked by
// its Content-Security-Policy). With the version in the URL, a new deploy's pages ask
// for new URLs, which the browser hasn't cached.
//
// Both workflows run this in their copy of the repository just before the site is
// built, so the published index.html, _layouts/default.html (the scoring metrics
// page's layout), and government pages have versioned URLs. The repository's own
// files keep plain paths, so they work when previewed locally. Run from the repository
// folder with Node.js 22 or later:
//   node scripts/version-assets.js <version>
// The workflows use the commit's short SHA as the version.
//
// It versions <script src> and <link rel="stylesheet"> URLs on this site. It leaves
// out the font <link rel="preload"> tags: a preload is only used if its URL is exactly
// the one the stylesheet's @font-face asks for (url("../fonts/…"), with no version), and
// the fonts don't change from one deploy to the next. A changed font should get a new
// file name instead. It also leaves out icons and images, which work with any version
// of the page. A URL that already has a query string is left as it is, so running it
// twice changes nothing more.

const fs = require("fs");
const path = require("path");

const FILES = ["index.html", "_layouts/default.html"];

// The government pages, such as tx/index.html, which scripts/government-pages.js writes
// before this runs: every two-letter folder with an index.html.
const governmentPages = root => fs.readdirSync(root)
  .filter(d => /^[a-z]{2}$/.test(d) && fs.existsSync(path.join(root, d, "index.html")))
  .map(d => `${d}/index.html`);

// Whether a URL is on this site: not http(s), protocol-relative, data:, and so on.
const isLocal = url => !/^([a-z][a-z0-9+.-]*:|\/\/)/i.test(url);

// The URL with ?v=<version> added, or as it is if it isn't local or has a query.
// Liquid tags such as {{ '/assets/css/x.css' | relative_url }} are left whole, with
// the version after them.
function versionUrl(url, version) {
  if (!url || !isLocal(url) || url.includes("?") || url.includes("#")) return url;
  return `${url}?v=${version}`;
}

// The tag's attribute (src or href) with the version added.
const withVersion = (tag, attr, version) =>
  tag.replace(new RegExp(`(\\s${attr}=")([^"]*)(")`), (_, before, url, after) => before + versionUrl(url, version) + after);

// The HTML with its scripts' and stylesheets' URLs versioned, and how many it changed.
function versionAssets(html, version) {
  if (typeof version !== "string" || !/^[0-9A-Za-z._-]+$/.test(version)) throw new Error(`Not a usable version: '${version}'`);
  let count = 0;
  const changed = html.replace(/<(script|link)\b[^>]*>/gi, tag => {
    let out = tag;
    if (/^<script/i.test(tag)) out = withVersion(tag, "src", version);
    else if (/\srel="stylesheet"/i.test(tag)) out = withVersion(tag, "href", version);
    if (out !== tag) count++;
    return out;
  });
  return { html: changed, count };
}

function main() {
  const version = process.argv[2];
  if (!version) {
    console.error("Usage: node scripts/version-assets.js <version>");
    process.exit(2);
  }
  const root = path.join(__dirname, "..");
  for (const file of [...FILES, ...governmentPages(root)]) {
    const full = path.join(root, file);
    const { html, count } = versionAssets(fs.readFileSync(full, "utf8"), version);
    // Every page loads at least a stylesheet, so none changed means something's wrong.
    if (count === 0) {
      console.error(`${file}: found no scripts or stylesheets to version.`);
      process.exit(1);
    }
    fs.writeFileSync(full, html);
    console.log(`${file}: versioned ${count} URLs with ?v=${version}.`);
  }
}

if (require.main === module) main();
module.exports = { versionAssets, versionUrl, FILES };
