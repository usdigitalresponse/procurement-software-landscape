// Writes a page for each government, such as tx/index.html, and copies the site header
// into every page, with the government picker filled in.
//
// Each page comes from _government.html. It has the government's name, rank, and score,
// and its own title, description, and link preview, so a shared link or a search result
// names the government. The page loads the same scripts as the landscape page, and
// assets/js/page.js shows the same details as the government's row on the landscape.
//
// The header is written once, in index.html (the landscape page), so the pages can't
// drift apart. This script copies its <nav class="topbar"> to where _layouts/default.html
// (the layout of the scoring metrics page and the "page not found" page) and
// _government.html have <!-- site header -->, with its links made to work from any
// address, and fills in the picker's choices where the header has
// <!-- government options -->. index.html keeps its own header, so a local preview of the
// landscape still shows it.
//
// It also writes sitemap.xml, listing the landscape, the scoring metrics page, and every
// government's page, so search engines can find the government pages. GitHub Pages
// serves this project from a folder, where search engines don't look for robots.txt, so
// submit the sitemap's address to them, such as in Google Search Console.
//
// Both workflows run this in their copy of the repository when the site is built, after
// scripts/export-data.js, since it reads data.json, and before scripts/version-assets.js,
// which versions the pages' script and stylesheet URLs. None of the files it writes or
// changes are stored in the repository. Run from the repository folder with Node.js 22 or
// later:
//   node scripts/government-pages.js

const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const TEMPLATE = path.join(ROOT, "_government.html");
const DATA = path.join(ROOT, "data.json");
const LANDSCAPE = path.join(ROOT, "index.html");
const LAYOUT = path.join(ROOT, "_layouts", "default.html");
const SITEMAP = path.join(ROOT, "sitemap.xml");
const MARK = "<!-- government options -->";
const HEADER_MARK = "<!-- site header -->";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// The page's folder name: the record's Abbreviation in lowercase, such as "tx".
const slug = r => String(r.Abbreviation ?? "").trim().toLowerCase();

// The picker's <option>s: every government, in alphabetical order, with the current one,
// if any, selected. Benchmark sites are named as such.
function pickerOptions(governments, current = "") {
  return [...governments]
    .filter(r => /^[a-z]{2}$/.test(slug(r)))
    .sort((a, b) => String(a.Government).localeCompare(String(b.Government)))
    .map(r => `<option value="${slug(r)}"${slug(r) === current ? " selected" : ""}>${esc(r.Government)}${r.Benchmark === true ? " (benchmark)" : ""}</option>`)
    .join("");
}

// The government's rank and score, in one sentence.
function summary(r, ranked) {
  const score = `${r.Total} of 100 points`;
  return r.Benchmark === true ? `An international benchmark, not ranked, with ${score}.` : `Ranked ${r.Rank} of ${ranked}, with ${score}.`;
}

// The landscape page's header, as written in index.html.
function siteHeader(landscape) {
  const m = landscape.match(/<nav class="topbar"[\s\S]*?<\/nav>/);
  if (!m) throw new Error('index.html: has no <nav class="topbar"> header.');
  if (!m[0].includes(MARK)) throw new Error(`index.html: the header has no ${MARK} for the government picker.`);
  return m[0];
}

// The header for another page. root is the site's path, such as "/landscape/": links
// within the site are made to start with it, so they work from any address, including
// the "page not found" page, which can be shown at any address. No link is marked as the
// current page, except the Scoring metrics link on the scoring metrics page, which
// Jekyll works out when it builds the layout (liquid: true). current is the government
// whose page this is, if any, selected in the picker.
function headerFor(nav, { root, governments, current = "", liquid = false }) {
  let html = nav
    .replace(/ aria-current="page"/g, "")
    .replace(/ (href|src)="(?!https?:|#|\/)(?:\.\/)?([^"]*)"/g, (m, attr, url) => ` ${attr}="${root}${url}"`)
    .replace(MARK, pickerOptions(governments, current));
  if (liquid) {
    html = html.replace(`href="${root}Scoring-Metrics.html"`,
      `href="${root}Scoring-Metrics.html"{% if page.url == '/Scoring-Metrics.html' %} aria-current="page"{% endif %}`);
  }
  return html;
}

// The page's HTML: the template with its {{ }} values filled in, and the site header.
// site is the published site's address, ending in "/". header is the landscape page's
// header, from siteHeader.
function governmentPage(template, r, { ranked, site, governments, header }) {
  const code = slug(r);
  const name = String(r.Government);
  const values = {
    title: esc(name),
    description: esc(`How ${name}'s public solicitation website scores in the Procurement Software Landscape: ${r.Total} of 100 points.`),
    url: esc(`${site}${code}/`),
    image: esc(`${site}assets/preview.png`),
    name: esc(name),
    summary: summary(r, ranked),
    code,
  };
  const html = template.replace(/\{\{(\w+)\}\}/g, (m, key) => {
    if (!(key in values)) throw new Error(`_government.html: unknown value {{${key}}}.`);
    return values[key];
  });
  if (!html.includes(HEADER_MARK)) throw new Error(`_government.html: has no ${HEADER_MARK}.`);
  return html.replace(HEADER_MARK, headerFor(header, { root: new URL(site).pathname, governments, current: code }));
}

// The sitemap: the landscape, the scoring metrics page, and each government's page, in
// alphabetical order. site is the published site's address, ending in "/".
function sitemap(site, governments) {
  const urls = [site, `${site}Scoring-Metrics.html`, ...[...governments]
    .filter(r => /^[a-z]{2}$/.test(slug(r)))
    .sort((a, b) => String(a.Government).localeCompare(String(b.Government)))
    .map(r => `${site}${slug(r)}/`)];
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls.map(u => `  <url><loc>${esc(u)}</loc></url>\n`).join("") + "</urlset>\n";
}

function main() {
  if (!fs.existsSync(DATA)) {
    console.error("data.json is missing. Run scripts/export-data.js first.");
    process.exit(1);
  }
  const { site, governments } = JSON.parse(fs.readFileSync(DATA, "utf8"));
  const template = fs.readFileSync(TEMPLATE, "utf8");
  const landscape = fs.readFileSync(LANDSCAPE, "utf8");
  const header = siteHeader(landscape);
  const ranked = governments.filter(r => r.Benchmark !== true).length;
  let count = 0;
  for (const r of governments) {
    const code = slug(r);
    if (!/^[a-z]{2}$/.test(code)) throw new Error(`${r.Government}: no two-letter Abbreviation for its page.`);
    const dir = path.join(ROOT, code);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "index.html"), governmentPage(template, r, { ranked, site, governments, header }));
    count++;
  }
  console.log(`Wrote ${count} government pages.`);
  fs.writeFileSync(SITEMAP, sitemap(site, governments));
  console.log("Wrote sitemap.xml.");
  fs.writeFileSync(LANDSCAPE, landscape.replace(header, header.replace(MARK, pickerOptions(governments))));
  console.log("index.html: filled in the government picker.");
  const layout = fs.readFileSync(LAYOUT, "utf8");
  if (!layout.includes(HEADER_MARK)) throw new Error(`_layouts/default.html: has no ${HEADER_MARK}.`);
  fs.writeFileSync(LAYOUT, layout.replace(HEADER_MARK, headerFor(header, { root: new URL(site).pathname, governments, liquid: true })));
  console.log("_layouts/default.html: copied in the header.");
}

if (require.main === module) main();

module.exports = { slug, pickerOptions, summary, siteHeader, headerFor, governmentPage, sitemap, MARK, HEADER_MARK };
