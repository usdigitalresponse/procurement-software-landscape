// Tests for scripts/version-assets.js: versioned script and stylesheet URLs on the
// published pages.
const test = require("node:test");
const assert = require("node:assert/strict");
const { versionAssets, versionUrl, FILES } = require("../scripts/version-assets.js");
const { read } = require("./helpers.js");

const V = "1a2b3c4";
const tags = (html, re) => [...html.matchAll(re)].map(m => m[0]);

test("the landscape page's scripts and stylesheet get the version", () => {
  const source = read("index.html");
  const { html, count } = versionAssets(source, V);
  const scripts = tags(html, /<script\b[^>]*>/g);
  assert.ok(scripts.length > 0);
  assert.ok(scripts.every(s => s.includes(`.js?v=${V}"`)), "every script is versioned");
  assert.equal(scripts.at(-1), `<script src="assets/js/filters.js?v=${V}">`);
  assert.deepEqual(tags(html, /<link rel="stylesheet"[^>]*>/g), [`<link rel="stylesheet" href="assets/css/landscape.css?v=${V}">`]);
  assert.equal(count, scripts.length + 1);
  // Nothing else changes.
  assert.equal(html.replaceAll(`?v=${V}`, ""), source);
});

test("the scoring metrics layout's stylesheet gets the version after its Liquid tag", () => {
  const { html, count } = versionAssets(read("_layouts/default.html"), V);
  assert.ok(count > 0);
  assert.match(html, new RegExp(`<link rel="stylesheet" href="\\{\\{ '/assets/css/scoring-metrics\\.css' \\| relative_url \\}\\}\\?v=${V}">`));
});

test("font preloads keep the exact URL the stylesheet's @font-face asks for", () => {
  const css = { "index.html": "assets/css/landscape.css", "_layouts/default.html": "assets/css/scoring-metrics.css" };
  for (const file of FILES) {
    const { html } = versionAssets(read(file), V);
    const preloads = tags(html, /<link rel="preload"[^>]*>/g);
    assert.ok(preloads.length > 0, `${file} preloads its fonts`);
    const fontUrls = [...read(css[file]).matchAll(/url\("\.\.\/fonts\/([^"]+)"\)/g)].map(m => m[1]);
    for (const tag of preloads) {
      const name = tag.match(/fonts\/([^"' ]+?)['"]/)[1];
      assert.ok(fontUrls.includes(name), `${file}: ${name} is a font the stylesheet uses, with no version`);
    }
    // Icons aren't versioned either.
    assert.doesNotMatch(tags(html, /<link rel="(?:icon|apple-touch-icon)"[^>]*>/g).join(""), /\?v=/);
  }
});

test("only local URLs without a query string are versioned", () => {
  assert.equal(versionUrl("assets/js/filters.js", V), `assets/js/filters.js?v=${V}`);
  assert.equal(versionUrl("/assets/js/filters.js", V), `/assets/js/filters.js?v=${V}`);
  for (const url of ["https://example.org/x.js", "//cdn.example.org/x.js", "data:text/css,x", "x.js?v=old", "x.css#a", ""]) {
    assert.equal(versionUrl(url, V), url);
  }
  const { html, count } = versionAssets(`<script src="https://example.org/x.js"></script><link rel="stylesheet" href="a.css?v=old">`, V);
  assert.equal(count, 0);
  assert.doesNotMatch(html, new RegExp(V));
});

test("running it again changes nothing more", () => {
  const once = versionAssets(read("index.html"), V).html;
  assert.deepEqual(versionAssets(once, "other"), { html: once, count: 0 });
});

test("the version must be safe to put in a URL", () => {
  for (const bad of ["", "a b", 'x"', "a&b", undefined]) {
    assert.throws(() => versionAssets("<script src=\"a.js\"></script>", bad), /Not a usable version/);
  }
});
