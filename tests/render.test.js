// Tests for scripts/render.js: the HTML of the landscape page and each government's
// details, written when the site is built.
const test = require("node:test");
const assert = require("node:assert/strict");
const render = require("../scripts/render.js");
const { exportRows } = require("../assets/js/export.js");
const { data, read, criteria } = require("./helpers.js");

const governments = () => exportRows(data(), criteria).records;

test("a score bar's width is the score's share, set in the SVG rather than a style", () => {
  assert.match(render.scoreCell(72, 100), /<rect class="mid" width="72" height="1"\/>/);
  assert.match(render.scoreCell(80, 100), /class="good"/);
  assert.match(render.scoreCell(3, 10), /<rect class="bad" width="30" height="1"\/>/);
  assert.match(render.scoreCell(5, 0), /width="0"/);
  assert.doesNotMatch(render.scoreCell(72, 100), / style="/);
});

test("the rows are in rank order, with the benchmark sites apart", () => {
  const { rows, benchmarks } = render.rowsFrom(governments());
  assert.ok(rows.length > 50);
  assert.deepEqual(benchmarks.map(d => d.state), ["United Kingdom"]);
  rows.slice(1).forEach((d, i) => assert.ok(d.total <= rows[i].total, `${d.state} comes after ${rows[i].state}`));
  assert.equal(rows[0].rank, 1);
});

test("a row links to the government's page and carries what the filters need", () => {
  const { rows } = render.rowsFrom(governments());
  const d = rows.find(r => r.state === "Texas");
  const html = render.tableRow(d);
  assert.match(html, /^<tr data-state="Texas" data-name="[^"]*" data-vendor="[^"]*" data-type="[^"]*" data-rank="\d+" data-total="\d+" data-general="\d+" data-notice="\d+" data-posting="\d+" data-full="[A-Z0-9 ]*">/);
  assert.match(html, /<a class="state-link" href="tx\/">Texas<\/a>/);
  const full = html.match(/data-full="([^"]*)"/)[1].split(" ").filter(Boolean);
  assert.deepEqual(full, criteria.filter(c => d.points[c.key] >= c.max).map(c => c.key));
  const row = render.tableRow({ ...d, state: 'A "quoted" <name>' });
  assert.match(row, /data-state="A &quot;quoted&quot; &lt;name&gt;"/);
});

test("there's a map for the total score and each metric, with a button for each", () => {
  const { rows } = render.rowsFrom(governments());
  const views = render.mapViews(rows);
  const controls = render.mapControls();
  for (const c of render.MAP_CHOICES) {
    assert.ok(views.includes(`<div class="map-view" id="map-view-${c.key}">`), `a map for ${c.key}`);
    assert.ok(controls.includes(`id="map-pick-${c.key}"`), `a button for ${c.key}`);
  }
  assert.match(controls, /id="map-pick-total" checked>/, "the total score is chosen at first");
  assert.match(views, /<a href="tx\/" class="(yes|part|no)" data-state="Texas" aria-label="Texas, \d+ of 100">/);
  assert.doesNotMatch(views, /data-state="United Kingdom"/, "benchmark sites aren't on the map");
});

test("the stylesheet shows the map for each choice", () => {
  // The radio buttons choose a map with CSS alone, so each metric needs its own rule.
  const css = read("assets/css/landscape.css");
  for (const c of criteria) {
    assert.ok(css.includes(`.map-layout:has(#map-pick-${c.key}:checked) #map-view-${c.key}`), `assets/css/landscape.css has a rule for ${c.key}`);
  }
});

test("each map's legend counts every answer", () => {
  const { rows } = render.rowsFrom(governments());
  const views = render.mapViews(rows);
  const total = views.match(/<div class="map-view" id="map-view-total">.*?<\/div><\/div>/)[0];
  const counts = [...total.matchAll(/<span class="n">(\d+)<\/span>/g)].map(m => Number(m[1]));
  assert.equal(counts.reduce((a, b) => a + b, 0), (total.match(/<a href=/g) || []).length);
});

test("the summary figures and the filters' choices come from the rows", () => {
  const { rows } = render.rowsFrom(governments());
  assert.match(render.statsHtml(rows), new RegExp(`<div class="v">${rows.length}</div><div class="l">Sites reviewed</div>`));
  const lists = render.filterLists(rows);
  assert.match(lists.vendors, /<label><input type="checkbox" value="Ivalua"> Ivalua<\/label>/);
  for (const c of criteria) assert.ok(lists.metrics.includes(`data-key="${c.key}" value="yes"`), c.key);
});

test("a government's details are written in full", () => {
  const { rows } = render.rowsFrom(governments());
  const d = rows.find(r => r.state === "New Mexico");
  const html = render.governmentDetail(d, { checks: {}, now: new Date("2026-12-23T00:00:00Z") });
  for (const h of ["Scores", "Links", "System", "Dates", "Lighthouse"]) assert.match(html, new RegExp(`<h2>${h}</h2>`));
  assert.match(html, /href="\.\.\/Scoring-Metrics\.html#/, "metrics link to their definitions from the page's folder");
  assert.match(html, /Report a correction for New Mexico/);
  assert.match(html, /href="https:\/\/generalservices-state-nm-us\.bonfirehub\.com\/portal\/\?tab=openOpportunities"/, "the note's link leaves out the period");
});

test("the sample posting's closing date reads the same before and after it passes", () => {
  // The page is written when the site is built, up to a week before it's read, so the
  // label can't say whether the date has passed.
  const { rows } = render.rowsFrom(governments());
  const d = rows.find(r => r.state === "Texas");
  const withDate = { ...d, raw: { ...d.raw, "Sample posting URL": "https://example.gov/posting", "Sample posting closes": "2027-02-04" } };
  for (const now of ["2027-01-01T00:00:00Z", "2027-03-01T00:00:00Z"]) {
    const html = render.governmentDetail(withDate, { now: new Date(now) });
    assert.match(html, /<dt>Sample posting closing date<\/dt><dd>February 4, 2027<\/dd>/, now);
    assert.doesNotMatch(html, /Sample posting clos(es|ed)</, now);
  }
});

test("the last updated date is the data's", () => {
  assert.equal(render.updatedText("2026-12-23T06:17:00Z"), ", last updated December 23, 2026");
  assert.equal(render.updatedText(""), "");
});
