// Tests for scripts/posting-history.js: the record of each government's sample posting
// links over time.
const test = require("node:test");
const assert = require("node:assert/strict");
const { updateHistory } = require("../scripts/posting-history.js");
const { exportData } = require("../scripts/export-data.js");
const { criteria, data } = require("./helpers.js");

const A = "https://a.gov/bids/1", B = "https://a.gov/bids/2";
const published = (url, closes = "") => ({ governments: [
  { Government: "Alpha", "Sample posting URL": url, "Sample posting closes": closes },
  { Government: "Beta", "Sample posting URL": "N/A", "Sample posting closes": "" },
] });

test("the first run records each government's current link", () => {
  const h = updateHistory(null, published(A, "2027-02-04"), {}, "2026-12-03");
  assert.equal(h.updated, "2026-12-03");
  assert.deepEqual(h.governments, { Alpha: [{ url: A, closes: "2027-02-04", firstSeen: "2026-12-03", lastSeen: "2026-12-03", lastScan: null }] });
  assert.ok(!("Beta" in h.governments), "a government without a sample posting has no entry");
});

test("the same link is extended, and a new link starts a new entry", () => {
  let h = updateHistory(null, published(A), {}, "2026-12-03");
  h = updateHistory(h, published(A, "2027-02-04"), {}, "2026-12-10");
  assert.deepEqual(h.governments.Alpha.map(e => [e.url, e.closes, e.firstSeen, e.lastSeen]), [[A, "2027-02-04", "2026-12-03", "2026-12-10"]]);
  h = updateHistory(h, published(B), {}, "2027-02-08");
  assert.deepEqual(h.governments.Alpha.map(e => [e.url, e.firstSeen, e.lastSeen]), [[A, "2026-12-03", "2026-12-10"], [B, "2027-02-08", "2027-02-08"]]);
  // A link that comes back after another one is a new entry; nothing is removed.
  h = updateHistory(h, published(A), {}, "2027-03-01");
  assert.deepEqual(h.governments.Alpha.map(e => e.url), [A, B, A]);
  // A government that loses its link keeps its history.
  h = updateHistory(h, published("N/A"), {}, "2027-03-08");
  assert.equal(h.governments.Alpha.length, 3);
});

test("each entry has its latest scan", () => {
  const pages = { [A]: { performance: 60, accessibility: 100, finalUrl: A + "&", checked: "2026-12-03T23:04:00Z", error: null } };
  assert.deepEqual(updateHistory(null, published(A), pages, "2026-12-03").governments.Alpha[0].lastScan,
    { checked: "2026-12-03T23:04:00Z", finalUrl: A + "&", error: null });
  const failed = { [A]: { checked: "2026-12-10T07:00:00Z", error: "timed out" } };
  assert.deepEqual(updateHistory(null, published(A), failed, "2026-12-10").governments.Alpha[0].lastScan,
    { checked: "2026-12-10T07:00:00Z", finalUrl: null, error: "timed out" });
});

test("it reads the published data.json", () => {
  const json = JSON.parse(exportData(data(), criteria, "https://example.org/landscape", new Date("2026-12-03T12:00:00Z")).json);
  const h = updateHistory(null, json, {}, "2026-12-03");
  const withLinks = data().filter(r => /^https?:/.test(r["Sample posting URL"]));
  assert.equal(Object.keys(h.governments).length, withLinks.length);
  for (const r of withLinks) {
    assert.deepEqual(h.governments[r.Government].map(e => [e.url, e.closes]), [[r["Sample posting URL"], r["Sample posting closes"]]]);
  }
});
