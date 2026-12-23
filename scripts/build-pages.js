// Writes the site's pages as plain HTML when the site is built, so they work without
// JavaScript:
// - the landscape page, index.html: its map, summary figures, filters and list of sites,
//   where it has <!-- build: name --> markers;
// - a page for each government, such as tx/index.html, from _government.html, with its
//   name, rank and score, its own title, description and link preview, and its details;
// - sitemap.xml, listing the landscape, the scoring metrics page, and every government's
//   page, so search engines can find them. GitHub Pages serves this project from a folder,
//   where search engines don't look for robots.txt, so submit the sitemap's address to
//   them, such as in Google Search Console.
// The HTML itself comes from scripts/render.js.
//
// It also copies the site header into every page. The header is written once, in
// index.html, so the pages can't drift apart. This script copies its <nav class="topbar">
// to where _layouts/default.html (the layout of the scoring metrics page and the "page
// not found" page) and _government.html have <!-- site header -->, with its links made to
// work from any address, and fills in the government menu's links where the header has
// <!-- government options -->.
//
// Both workflows run this in their copy of the repository when the site is built, after
// scripts/lighthouse.js apply, which writes lighthouse-checks.json, and
// scripts/export-data.js, which writes data.json, since it reads both, and before
// scripts/version-assets.js, which versions the pages' script and stylesheet URLs. None
// of the files it writes or changes are stored in the repository. For a local preview,
// scripts/preview.js runs it on a copy of the site instead. Run from the repository
// folder with Node.js 22 or later:
//   node scripts/build-pages.js [folder]
// folder is the copy of the site to build, by default the repository folder.

const fs = require("fs");
const path = require("path");
const render = require("./render.js");

const MARK = "<!-- government options -->";
const HEADER_MARK = "<!-- site header -->";
const DETAILS_KEY = "details";

const { esc } = render;

// The page's folder name: the record's Abbreviation in lowercase, such as "tx".
const slug = r => render.slug(r.Abbreviation);

// The government menu's links: every government, in alphabetical order, with the current
// one, if any, marked as the current page. Benchmark sites are named as such. root is the
// path from the page to the site's root.
function pickerOptions(governments, current = "", root = "") {
  return [...governments]
    .filter(r => /^[a-z]{2}$/.test(slug(r)))
    .sort((a, b) => String(a.Government).localeCompare(String(b.Government)))
    .map(r => `<li><a href="${root}${slug(r)}/"${slug(r) === current ? ' aria-current="page"' : ""}>${esc(r.Government)}${r.Benchmark === true ? " (benchmark)" : ""}</a></li>`)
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
  if (!m[0].includes(MARK)) throw new Error(`index.html: the header has no ${MARK} for the government menu.`);
  return m[0];
}

// The header for another page. root is the site's path, such as "/landscape/": links
// within the site are made to start with it, so they work from any address, including
// the "page not found" page, which can be shown at any address. No header link is marked
// as the current page, except the Scoring metrics link on the scoring metrics page, which
// Jekyll works out when it builds the layout (liquid: true). current is the government
// whose page this is, if any, marked in the government menu.
function headerFor(nav, { root, governments, current = "", liquid = false }) {
  let html = nav
    .replace(/ aria-current="page"/g, "")
    .replace(/ (href|src)="(?!https?:|#|\/)(?:\.\/)?([^"]*)"/g, (m, attr, url) => ` ${attr}="${root}${url}"`)
    .replace(MARK, pickerOptions(governments, current, root));
  if (liquid) {
    html = html.replace(`href="${root}Scoring-Metrics.html"`,
      `href="${root}Scoring-Metrics.html"{% if page.url == '/Scoring-Metrics.html' %} aria-current="page"{% endif %}`);
  }
  return html;
}

// The page's HTML: the template with its {{ }} values filled in, and the site header.
// site is the published site's address, ending in "/". header is the landscape page's
// header, from siteHeader. details is the government's details, from
// render.governmentDetail.
function governmentPage(template, r, { ranked, site, governments, header, details = "" }) {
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
    [DETAILS_KEY]: details,
  };
  const html = template.replace(/\{\{(\w+)\}\}/g, (m, key) => {
    if (!(key in values)) throw new Error(`_government.html: unknown value {{${key}}}.`);
    return values[key];
  });
  if (!html.includes(HEADER_MARK)) throw new Error(`_government.html: has no ${HEADER_MARK}.`);
  return html.replace(HEADER_MARK, headerFor(header, { root: new URL(site).pathname, governments, current: code }));
}

// The landscape page with each <!-- build: name --> marker replaced by its part, from
// render.landscapeParts, and its government menu filled in. The benchmark section is
// shown if there are benchmark sites.
function landscapePage(html, parts, governments) {
  const header = siteHeader(html);
  let out = html.replace(header, header.replace(MARK, pickerOptions(governments)));
  for (const [name, part] of Object.entries(parts)) {
    const marker = `<!-- build: ${name} -->`;
    if (!out.includes(marker)) throw new Error(`index.html: has no ${marker}.`);
    out = out.replace(marker, () => part);
  }
  const left = out.match(/<!-- build: [\w-]+ -->/);
  if (left) throw new Error(`index.html: nothing to put at ${left[0]}.`);
  if (parts.benchmarks) out = out.replace(/(<section id="benchmark"[^>]*?) hidden>/, "$1>");
  return out;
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

// Builds the pages in root, a copy of the site with data.json, and, if the build has
// one, lighthouse-checks.json.
function buildPages(root, now = new Date()) {
  const file = (...p) => path.join(root, ...p);
  const read = f => fs.readFileSync(file(f), "utf8");
  if (!fs.existsSync(file("data.json"))) throw new Error("data.json is missing. Run scripts/export-data.js first.");
  const json = JSON.parse(read("data.json"));
  const { site, governments } = json;
  const checks = fs.existsSync(file("lighthouse-checks.json")) ? JSON.parse(read("lighthouse-checks.json")).pages || {} : {};
  const template = read("_government.html");
  const landscape = read("index.html");
  const header = siteHeader(landscape);
  const ranked = governments.filter(r => r.Benchmark !== true).length;
  const { rows, benchmarks } = render.rowsFrom(governments);
  const byState = new Map([...rows, ...benchmarks].map(d => [d.state, d]));
  for (const r of governments) {
    const code = slug(r);
    if (!/^[a-z]{2}$/.test(code)) throw new Error(`${r.Government}: no two-letter Abbreviation for its page.`);
    const d = byState.get(String(r.Government).trim());
    if (!d) throw new Error(`${r.Government}: not among the landscape's rows, so its page can't be written. Check its Government field in Procurement-Software-Landscape.yaml.`);
    const details = render.governmentDetail(d, { checks, now });
    fs.mkdirSync(file(code), { recursive: true });
    fs.writeFileSync(file(code, "index.html"), governmentPage(template, r, { ranked, site, governments, header, details }));
  }
  console.log(`Wrote ${governments.length} government pages.`);
  fs.writeFileSync(file("sitemap.xml"), sitemap(site, governments));
  console.log("Wrote sitemap.xml.");
  fs.writeFileSync(file("index.html"), landscapePage(landscape, render.landscapeParts(json), governments));
  console.log("index.html: wrote the map, the summary figures, the filters, and the list of sites.");
  const layout = read(path.join("_layouts", "default.html"));
  if (!layout.includes(HEADER_MARK)) throw new Error(`_layouts/default.html: has no ${HEADER_MARK}.`);
  fs.writeFileSync(file("_layouts", "default.html"), layout.replace(HEADER_MARK, headerFor(header, { root: new URL(site).pathname, governments, liquid: true })));
  console.log("_layouts/default.html: copied in the header.");
}

if (require.main === module) {
  try {
    buildPages(path.resolve(process.argv[2] || path.join(__dirname, "..")));
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}

module.exports = { slug, pickerOptions, summary, siteHeader, headerFor, governmentPage, landscapePage, sitemap, buildPages, MARK, HEADER_MARK };
