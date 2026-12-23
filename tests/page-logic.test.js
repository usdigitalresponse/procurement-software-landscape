// Tests for assets/js/page-logic.js: the landscape page's rows, filters, sorting,
// summary figures, map colors, and page address.
const test = require("node:test");
const assert = require("node:assert/strict");
const page = require("../assets/js/page-logic.js");
const { criteria, data } = require("./helpers.js");

const metric = key => criteria.find(c => c.key === key);
const rows = () => data().filter(r => r.Benchmark !== true).map(r => page.normalize(r, criteria));
const row = (fields, points = {}) => ({ state: "", name: "", vendor: "", type: "", total: 0, points, raw: {}, ...fields });

test("a record becomes a row with its points and section totals", () => {
  for (const d of data().map(r => page.normalize(r, criteria))) {
    assert.equal(d.generalScore + d.noticeScore + d.postingScore, d.total, d.state);
    assert.equal(d.total, d.points.Total, d.state);
  }
  const d = page.normalize({ Government: " Alabama ", Vendor: "Ivalua ", Note: "  ", Benchmark: true }, criteria);
  assert.deepEqual([d.state, d.vendor, d.benchmark, d.notes], ["Alabama", "Ivalua", true, []]);
  assert.equal(page.normalize({ Note: "Checked." }, criteria).notes[0], "Checked.");
});

test("a record from data.json goes back to the data file's shape, so the page and its CSV match", () => {
  const { exportData } = require("../scripts/export-data.js");
  const { exportRows, toCsv } = require("../assets/js/export.js");
  const source = data();
  const published = JSON.parse(exportData(source, criteria).json).governments;
  const records = published.map(r => page.fromExport(r, criteria));
  // Every field the data file has, with the same values, and nothing the export added.
  assert.deepEqual(records, source);
  // The page's Download CSV, made from these records, is the same as from the data file.
  const csv = rs => { const { cols, records } = exportRows(rs, criteria); return toCsv(cols, records); };
  assert.equal(csv(records), csv(source));
  // A benchmark keeps Benchmark: true.
  assert.equal(page.fromExport({ Government: "United Kingdom", Benchmark: true, Rank: null, Total: 90 }, criteria).Benchmark, true);
});

test("the search matches the government, system, vendor, or type, in any case", () => {
  const d = row({ state: "New York", name: "NYSCR", vendor: "Periscope", type: "eProcurement" });
  for (const q of ["new york", "nyscr", "PERISCOPE", "eprocure", "  york "]) assert.ok(page.matches(d, { q }), q);
  assert.ok(!page.matches(d, { q: "Ohio" }));
  assert.ok(page.matches(d, {}), "no filters match everything");
});

test("types and vendors match any checked value, including one of several", () => {
  const d = row({ type: "eProcurement, ERP", vendor: "Oracle; Bonfire" });
  assert.ok(page.matches(d, { types: ["ERP"] }));
  assert.ok(page.matches(d, { vendors: ["Custom", "Bonfire"] }));
  assert.ok(!page.matches(d, { vendors: ["Custom"] }));
  assert.ok(!page.matches(d, { types: ["ERP"], vendors: ["Custom"] }), "both filters must match");
});

test("a metric filter matches full points for Yes, and anything less for No", () => {
  const d = row({}, { P1: 25, P7: 4 });
  assert.ok(page.matches(d, { metrics: [{ c: metric("P1"), yes: true }] }));
  assert.ok(!page.matches(d, { metrics: [{ c: metric("P1"), yes: false }] }));
  assert.ok(page.matches(d, { metrics: [{ c: metric("P7"), yes: false }] }), "4 of 5 isn't full points");
  assert.ok(!page.matches(d, { metrics: [{ c: metric("P1"), yes: true }, { c: metric("P7"), yes: true }] }), "every metric must match");
});

test("filtering the real data by a vendor finds only that vendor's sites", () => {
  const all = rows();
  const ivalua = all.filter(d => page.matches(d, { vendors: ["Ivalua"] }));
  assert.ok(ivalua.length > 0);
  assert.ok(ivalua.every(d => d.vendor.split(/;\s*/).includes("Ivalua")));
});

test("rows sort by the chosen column, with ties in alphabetical order", () => {
  const list = [row({ state: "B", total: 50 }), row({ state: "A", total: 50 }), row({ state: "C", total: 90 })];
  assert.deepEqual([...list].sort(page.compareRows({ key: "total", dir: -1 })).map(d => d.state), ["C", "A", "B"]);
  assert.deepEqual([...list].sort(page.compareRows({ key: "total", dir: 1 })).map(d => d.state), ["A", "B", "C"]);
  assert.deepEqual([...list].sort(page.compareRows({ key: "state", dir: -1 })).map(d => d.state), ["C", "B", "A"]);
});

test("the summary figures", () => {
  const s = page.summary([row({ state: "B", total: 80 }), row({ state: "A", total: 80 }), row({ state: "C", total: 50 }), row({ state: "D", total: 30 })]);
  assert.deepEqual(s, { count: 4, average: 60, median: 65, top: 80, leaders: ["A", "B"] });
  assert.equal(page.summary([row({ total: 10 }), row({ total: 70 }), row({ total: 20 })]).median, 20, "odd count");
});

test("the map colors the total score by the list's bands", () => {
  const band = total => page.mapAnswer(row({ total }), page.MAP_TOTAL);
  assert.deepEqual(band(75), ["yes", "75–100", "75 of 100"]);
  assert.deepEqual(band(74).slice(0, 2), ["part", "50–74"]);
  assert.deepEqual(band(50).slice(0, 2), ["part", "50–74"]);
  assert.deepEqual(band(49).slice(0, 2), ["no", "0–49"]);
});

test("the map colors Lighthouse scores by Lighthouse's bands, and yes-or-no answers by answer", () => {
  const answer = (key, v) => page.mapAnswer(row({ raw: { [metric(key).field]: v } }), metric(key));
  assert.deepEqual(answer("N4", 90), ["yes", "90–100"]);
  assert.deepEqual(answer("N4", 89), ["part", "50–89"]);
  assert.deepEqual(answer("N4", 50), ["part", "50–89"]);
  assert.deepEqual(answer("N4", 0), ["no", "0–49"], "0 is a real score");
  assert.deepEqual(answer("N4", ""), ["na", "Not tested"]);
  assert.deepEqual(answer("P5", "Yes"), ["yes", "Yes"]);
  assert.deepEqual(answer("P5", "No"), ["no", "No"]);
  assert.deepEqual(answer("N2", "N/A"), ["na", "N/A"]);
});

test("the page address saves the filters, map, and one open government", () => {
  const state = { q: "new york", types: ["ERP"], vendors: ["Oracle", "Bonfire"], metrics: [{ key: "P1", yes: true }, { key: "P8", yes: false }], map: "P1", open: ["Alabama"] };
  const hash = page.encodeHash(state);
  assert.equal(hash, "#q=new+york&type=ERP&vendor=Oracle&vendor=Bonfire&metrics=P1%2C-P8&map=P1&state=Alabama");
  assert.deepEqual(page.decodeHash(hash, criteria), { q: "new york", types: ["ERP"], vendors: ["Oracle", "Bonfire"], metrics: state.metrics, map: "P1", state: "Alabama" });
});

test("the page address leaves out the defaults", () => {
  assert.equal(page.encodeHash({}), "");
  assert.equal(page.encodeHash({ map: "total", open: ["Alabama", "Alaska"] }), "", "the total map and several open governments aren't saved");
  assert.deepEqual(page.decodeHash("", criteria), { q: "", types: [], vendors: [], metrics: [], map: "total", state: null });
});

test("old links, unknown metrics, and unknown map choices still open", () => {
  // Before the points fields were renamed, P1 was p and P8 was w.
  assert.deepEqual(page.decodeHash("#metrics=p,-w", criteria).metrics, [{ key: "P1", yes: true }, { key: "P8", yes: false }]);
  assert.deepEqual(page.decodeHash("#metrics=P1,Z9,-x", criteria).metrics, [{ key: "P1", yes: true }]);
  assert.equal(page.decodeHash("#map=Z9", criteria).map, "total");
  for (const old of Object.keys(page.OLD_KEYS)) assert.ok(metric(page.OLD_KEYS[old]), `${old} maps to a metric`);
});

test("a sample posting counts as closed from the day after its closing date", () => {
  const now = new Date("2027-02-05T12:00:00Z");
  assert.equal(page.postingClosed("2027-02-04", now), true);
  assert.equal(page.postingClosed("2027-02-05", now), false, "closes today");
  assert.equal(page.postingClosed("2027-03-01", now), false);
  assert.equal(page.postingClosed("", now), false);
});

test("answers checked over a year ago are old", () => {
  const now = new Date("2027-12-01T12:00:00Z");
  assert.equal(page.answersOld("2026-11-12", now), true);
  assert.equal(page.answersOld("2027-01-15", now), false);
  assert.equal(page.answersOld("", now), false);
});

test("a record's Lighthouse scan log lists each of its pages in the published file", () => {
  const accessibility = [{ id: "color-contrast", title: "Contrast", url: null }];
  const recent = [{ performance: 70, accessibility: 80, measured: "2026-11-10" }];
  const checks = {
    "https://a.gov/bids": { measured: "2026-11-10", recent, ended: null, failed: null, accessibility, performance: [] },
    "https://a.gov/bids/1": { measured: "2026-11-10", recent, ended: "sign-in", finalUrl: "https://a.gov/login", failed: null },
  };
  const r = { "Notices list URL": " https://a.gov/bids ", "Sample posting URL": "https://a.gov/bids/1" };
  assert.deepEqual(page.lighthouseChecks(r, checks), [
    { label: "Notices list", measured: "2026-11-10", recent, ended: null, finalUrl: null, failed: null, accessibility, performance: [] },
    { label: "Posting page", measured: "2026-11-10", recent, ended: "sign-in", finalUrl: "https://a.gov/login", failed: null, accessibility: null, performance: null },
  ]);
  assert.deepEqual(page.lighthouseChecks(r, {}), []);
  assert.deepEqual(page.lighthouseChecks(r, undefined), []);
});

test("a note's links leave out the punctuation that ends a sentence", () => {
  assert.deepEqual(page.noteParts("Bids move to https://a.gov/bids?tab=open. (checked November 2026)"), [
    { text: "Bids move to " }, { url: "https://a.gov/bids?tab=open" }, { text: ". (checked November 2026)" },
  ]);
  assert.deepEqual(page.noteParts("(see https://a.gov/x), then https://b.gov/y"), [
    { text: "(see " }, { url: "https://a.gov/x" }, { text: "), then " }, { url: "https://b.gov/y" },
  ]);
  assert.deepEqual(page.noteParts("Links stop at quotes: 'https://a.gov/q'"), [
    { text: "Links stop at quotes: '" }, { url: "https://a.gov/q" }, { text: "'" },
  ]);
  assert.deepEqual(page.noteParts("No links here."), [{ text: "No links here." }]);
  assert.deepEqual(page.noteParts(""), []);
  assert.deepEqual(page.noteParts(undefined), []);
});
