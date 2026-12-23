// Tests for scripts/government-pages.js: a page for each government, and the government
// picker in every page's header.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { slug, pickerOptions, summary, siteHeader, headerFor, governmentPage, sitemap, MARK, HEADER_MARK } = require("../scripts/government-pages.js");
const { data, read } = require("./helpers.js");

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

test("the picker lists every government alphabetically, with the current one selected", () => {
  assert.equal(pickerOptions(governments, "tx"),
    '<option value="al">Alabama</option><option value="tx" selected>Texas</option><option value="uk">United Kingdom (benchmark)</option>');
  assert.match(pickerOptions([{ Government: "A & B <C>", Abbreviation: "AB" }]), /A &amp; B &lt;C&gt;/);
});

test("the summary gives the rank and score", () => {
  assert.equal(summary(governments[0], 56), "Ranked 12 of 56, with 72 of 100 points.");
  assert.equal(summary(governments[1], 56), "Ranked 3 of 56, with 81 of 100 points.");
  assert.equal(summary(governments[2], 56), "An international benchmark, not ranked, with 95 of 100 points.");
});

test("a page fills in every value in the template, and gets the site header", () => {
  const header = siteHeader(read("index.html"));
  const html = governmentPage(read("_government.html"), governments[0], { ranked: 56, site: SITE, governments, header });
  assert.doesNotMatch(html, /\{\{\w+\}\}/, "no values left to fill in");
  assert.match(html, /<title>Texas \| Procurement Software Landscape<\/title>/);
  assert.match(html, /<link rel="canonical" href="https:\/\/example\.org\/landscape\/tx\/">/);
  assert.match(html, /data-code="tx"/);
  assert.match(html, /<option value="tx" selected>Texas<\/option>/);
  assert.ok(!html.includes(HEADER_MARK), "the header is filled in");
  assert.match(html, /<a href="\/landscape\/">Landscape<\/a>/);
  assert.throws(() => governmentPage("{{nope}}", governments[0], { ranked: 56, site: SITE, governments, header }), /unknown value \{\{nope\}\}/);
});

test("the government page template loads the landscape's scripts, with page.js last", () => {
  const html = read("_government.html");
  const scripts = [...html.matchAll(/<script\b[^>]*>/g)].map(m => m[0]);
  assert.equal(scripts.at(-1), '<script src="../assets/js/page.js">');
  for (const src of ["nav.js", "scoring.js", "export.js", "page-logic.js", "metrics.js", "map-layout.js"]) {
    assert.ok(scripts.includes(`<script src="../assets/js/${src}">`), src);
  }
  assert.doesNotMatch(html, / on[a-z]+="/, "no inline event handlers");
});

test("the header is written once, in index.html, with the government picker", () => {
  const nav = siteHeader(read("index.html"));
  assert.ok(nav.includes(`<select id="government-picker"><option value="">Choose one</option>${MARK}</select>`), "index.html has the picker");
  assert.match(nav, /<a href="\.\/" aria-current="page">Landscape<\/a>/);
  for (const file of ["_layouts/default.html", "_government.html"]) {
    const html = read(file);
    assert.ok(html.includes(HEADER_MARK), `${file} gets the header copied in`);
    assert.doesNotMatch(html, /class="topbar"/, `${file} has no header of its own`);
  }
  for (const file of ["index.html", "_layouts/default.html", "_government.html"]) {
    assert.match(read(file), /assets\/js\/nav\.js/, `${file} loads nav.js`);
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
  assert.match(html, /<option value="al">Alabama<\/option>/);
  assert.match(headerFor(nav, { root: "/landscape/", governments, current: "tx" }), /<option value="tx" selected>Texas<\/option>/);
  assert.match(headerFor(nav, { root: "/landscape/", governments, liquid: true }),
    /href="\/landscape\/Scoring-Metrics\.html"\{% if page\.url == '\/Scoring-Metrics\.html' %\} aria-current="page"\{% endif %\}>Scoring metrics/);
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
