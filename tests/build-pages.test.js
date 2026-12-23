// Tests for scripts/build-pages.js: the landscape page, a page for each government, the
// sitemap, and the government menu in every page's header.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { slug, pickerOptions, summary, siteHeader, headerFor, governmentPage, landscapePage, sitemap, buildPages, MARK, HEADER_MARK } = require("../scripts/build-pages.js");
const { exportData } = require("../scripts/export-data.js");
const { data, read, criteria } = require("./helpers.js");

const SITE = "https://example.org/landscape/";
const governments = [
  { Government: "Texas", Abbreviation: "TX", Rank: 12, Total: 72, "System name": "ESBD", Vendor: "Custom" },
  { Government: "Alabama", Abbreviation: "AL", Rank: 3, Total: 81, "System name": "", Vendor: "" },
  { Government: "United Kingdom", Abbreviation: "UK", Benchmark: true, Total: 95, "System name": "Find a Tender", Vendor: "Government owned" },
];

test("each government's page is named by its abbreviation, in lowercase", () => {
  assert.equal(slug({ Abbreviation: " TX " }), "tx");
  assert.equal(slug({}), "");
});

test("the government menu links to every government alphabetically, marking the current one", () => {
  assert.equal(pickerOptions(governments, "tx", "/landscape/"),
    '<li><a href="/landscape/al/">Alabama</a></li><li><a href="/landscape/tx/" aria-current="page">Texas</a></li><li><a href="/landscape/uk/">United Kingdom (benchmark)</a></li>');
  assert.match(pickerOptions(governments), /<a href="al\/">Alabama<\/a>/, "on the landscape, the links are relative");
  assert.match(pickerOptions([{ Government: "A & B <C>", Abbreviation: "AB" }]), /A &amp; B &lt;C&gt;/);
});

test("the summary gives the rank and score", () => {
  assert.equal(summary(governments[0], 56), "Ranked 12 of 56, with 72 of 100 points.");
  assert.equal(summary(governments[1], 56), "Ranked 3 of 56, with 81 of 100 points.");
  assert.equal(summary(governments[2], 56), "An international benchmark, not ranked, with 95 of 100 points.");
});

test("a page fills in every value in the template, including its details, and gets the site header", () => {
  const header = siteHeader(read("index.html"));
  const html = governmentPage(read("_government.html"), governments[0], { ranked: 56, site: SITE, governments, header, details: "<p>The details</p>" });
  assert.doesNotMatch(html, /\{\{\w+\}\}/, "no values left to fill in");
  assert.match(html, /<title>Texas \| Procurement Software Landscape<\/title>/);
  assert.match(html, /<link rel="canonical" href="https:\/\/example\.org\/landscape\/tx\/">/);
  assert.match(html, /<div class="government-detail"><p>The details<\/p><\/div>/);
  assert.match(html, /<a href="\/landscape\/tx\/" aria-current="page">Texas<\/a>/);
  assert.ok(!html.includes(HEADER_MARK), "the header is filled in");
  assert.match(html, /<a href="\/landscape\/">Landscape<\/a>/);
  assert.doesNotMatch(html, /<script\b/, "the page has no scripts");
  assert.throws(() => governmentPage("{{nope}}", governments[0], { ranked: 56, site: SITE, governments, header }), /unknown value \{\{nope\}\}/);
});

test("the header is written once, in index.html, with the government menu", () => {
  const nav = siteHeader(read("index.html"));
  assert.ok(nav.includes(`<details class="gov-pick"><summary>Governments</summary><ul class="gov-list">${MARK}</ul></details>`), "index.html has the menu");
  assert.match(nav, /<a href="\.\/" aria-current="page">Landscape<\/a>/);
  for (const file of ["_layouts/default.html", "_government.html"]) {
    const html = read(file);
    assert.ok(html.includes(HEADER_MARK), `${file} gets the header copied in`);
    assert.doesNotMatch(html, /class="topbar"/, `${file} has no header of its own`);
  }
  assert.throws(() => siteHeader("<p>no header</p>"), /has no <nav class="topbar">/);
});

test("the copied header's links work from any address", () => {
  const nav = siteHeader(read("index.html"));
  const html = headerFor(nav, { root: "/landscape/", governments });
  assert.doesNotMatch(html, /aria-current/, "no link is the current page");
  assert.match(html, /src="\/landscape\/assets\/usdr-logo\.svg"/);
  assert.match(html, /href="\/landscape\/">Landscape/);
  assert.match(html, /href="\/landscape\/Scoring-Metrics\.html">Scoring metrics/);
  assert.match(html, /href="https:\/\/github\.com\/usdigitalresponse\/procurement-software-landscape"/, "links to other sites are left alone");
  assert.match(html, /<a href="\/landscape\/al\/">Alabama<\/a>/);
  assert.match(headerFor(nav, { root: "/landscape/", governments, current: "tx" }), /<a href="\/landscape\/tx\/" aria-current="page">Texas<\/a>/);
  assert.match(headerFor(nav, { root: "/landscape/", governments, liquid: true }),
    /href="\/landscape\/Scoring-Metrics\.html"\{% if page\.url == '\/Scoring-Metrics\.html' %\} aria-current="page"\{% endif %\}>Scoring metrics/);
});

test("the landscape page gets every part where its markers are", () => {
  const html = '<nav class="topbar"><ul class="gov-list"><!-- government options --></ul></nav>' +
    '<section id="benchmark" hidden><tbody><!-- build: benchmarks --></tbody></section><p><!-- build: count --></p>';
  const out = landscapePage(html, { benchmarks: "<tr></tr>", count: "Showing all 2 sites" }, governments);
  assert.match(out, /<a href="al\/">Alabama<\/a>/);
  assert.match(out, /<section id="benchmark"><tbody><tr><\/tr><\/tbody>/, "the benchmark section shows when there are benchmarks");
  assert.match(out, /<p>Showing all 2 sites<\/p>/);
  assert.match(landscapePage(html, { benchmarks: "", count: "" }, governments), /<section id="benchmark" hidden>/);
  assert.throws(() => landscapePage(html, { benchmarks: "", count: "", stats: "" }, governments), /has no <!-- build: stats -->/);
  assert.throws(() => landscapePage(html, { benchmarks: "" }, governments), /nothing to put at <!-- build: count -->/);
  assert.ok(landscapePage(html, { benchmarks: "$&", count: "$1" }, governments).includes("<tbody>$&</tbody>"), "a part is put in as it is");
});

test("the page not found page uses the layout, so it gets the header", () => {
  const html = read("404.html");
  assert.match(html, /^---\r?\nlayout: default\r?\n/);
  assert.match(html, /permalink: \/404\.html/);
});

test("every government gets its own page folder, which no folder in the repository uses", () => {
  // Leaving out government pages already written by an earlier run of the script.
  const root = path.join(__dirname, "..");
  const folders = new Set(fs.readdirSync(root).filter(f => !(/^[a-z]{2}$/.test(f) && fs.existsSync(path.join(root, f, "index.html")))).map(f => f.toLowerCase()));
  const slugs = data().map(slug);
  assert.ok(slugs.every(s => /^[a-z]{2}$/.test(s)), "every record has a two-letter abbreviation");
  assert.equal(new Set(slugs).size, slugs.length, "no two share a page");
  assert.deepEqual(slugs.filter(s => folders.has(s)), []);
});

test("the sitemap lists the landscape, the scoring metrics page, and each government's page", () => {
  assert.equal(sitemap(SITE, governments),
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    "  <url><loc>https://example.org/landscape/</loc></url>\n" +
    "  <url><loc>https://example.org/landscape/Scoring-Metrics.html</loc></url>\n" +
    "  <url><loc>https://example.org/landscape/al/</loc></url>\n" +
    "  <url><loc>https://example.org/landscape/tx/</loc></url>\n" +
    "  <url><loc>https://example.org/landscape/uk/</loc></url>\n" +
    "</urlset>\n");
});

test("building a copy of the site writes every page as plain HTML", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "landscape-"));
  try {
    for (const f of ["index.html", "_government.html", "_layouts"]) fs.cpSync(path.join(__dirname, "..", f), path.join(dir, f), { recursive: true });
    fs.writeFileSync(path.join(dir, "data.json"), exportData(data(), criteria, SITE).json);
    buildPages(dir);
    const index = fs.readFileSync(path.join(dir, "index.html"), "utf8");
    assert.doesNotMatch(index, /<!-- build: /, "every marker is filled in");
    assert.match(index, /<tr data-state="Texas"[^>]*>.*?<a class="state-link" href="tx\/">Texas<\/a>/);
    assert.match(index, /<div class="map-view" id="map-view-total">/);
    assert.match(index, /<section id="benchmark" aria-labelledby="benchmark-heading">/, "the United Kingdom is a benchmark");
    const tx = fs.readFileSync(path.join(dir, "tx", "index.html"), "utf8");
    assert.match(tx, /<h1>Texas<\/h1>/);
    assert.match(tx, /Report a correction for Texas/);
    // assets/js/filters.js loads this box into the landscape's list.
    assert.match(tx, /<div class="government-detail"><section><h2>Scores<\/h2>/);
    assert.match(fs.readFileSync(path.join(dir, "sitemap.xml"), "utf8"), /<loc>https:\/\/example\.org\/landscape\/tx\/<\/loc>/);
    assert.match(fs.readFileSync(path.join(dir, "_layouts", "default.html"), "utf8"), /<a href="\/landscape\/tx\/">Texas<\/a>/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a government the landscape leaves out stops the build with a clear message", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "landscape-"));
  try {
    for (const f of ["index.html", "_government.html", "_layouts"]) fs.cpSync(path.join(__dirname, "..", f), path.join(dir, f), { recursive: true });
    const json = JSON.parse(exportData(data(), criteria, SITE).json);
    // A record with no name, which the landscape's rows leave out.
    json.governments.push({ ...json.governments[0], Government: " ", Abbreviation: "ZZ" });
    fs.writeFileSync(path.join(dir, "data.json"), JSON.stringify(json));
    assert.throws(() => buildPages(dir), /not among the landscape's rows/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
