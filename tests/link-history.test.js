// Tests for scripts/link-history.js: each government's links over time, and what
// happened to each after it was replaced. These don't make network requests.
const test = require("node:test");
const assert = require("node:assert/strict");
const { record, linksToCheck, currentLinks, outcome, merge, checkLinks } = require("../scripts/link-history.js");

const OLD = "https://old.gov/bids", NEW = "https://new.gov/bids", SITE = "https://a.gov/";
const published = (notices, system = "Old System", vendor = "Old Co") => ({ governments: [
  { Government: "Alpha", "System name": system, "System type": "ERP", Vendor: vendor, "Public site URL": SITE, "Notices list URL": notices, "Sample posting URL": "N/A" },
] });

test("the first record lists each government's links, with its system", () => {
  const h = record(null, published(OLD), "2026-12-03");
  assert.equal(h.updated, "2026-12-03");
  assert.deepEqual(h.governments.Alpha["Notices list URL"], [
    { url: OLD, firstSeen: "2026-12-03", lastSeen: "2026-12-03", system: { name: "Old System", type: "ERP", vendor: "Old Co" }, afterReplaced: [] },
  ]);
  assert.equal(h.governments.Alpha["Public site URL"][0].url, SITE);
  assert.ok(!("Sample posting URL" in h.governments.Alpha), "a field that isn't a link has no entry");
});

test("a system change shows as a new link with the new system, and the old one keeps its own", () => {
  let h = record(null, published(OLD), "2026-12-03");
  h = record(h, published(OLD), "2026-12-10");
  h = record(h, published(NEW, "New System", "New Co"), "2027-03-01");
  const list = h.governments.Alpha["Notices list URL"];
  assert.deepEqual(list.map(e => [e.url, e.firstSeen, e.lastSeen, e.system.vendor]), [
    [OLD, "2026-12-03", "2026-12-10", "Old Co"],
    [NEW, "2027-03-01", "2027-03-01", "New Co"],
  ]);
  assert.equal(h.governments.Alpha["Public site URL"].length, 1, "an unchanged link stays one entry");
  // A link that comes back after another one is a new entry; nothing is removed.
  h = record(h, published(OLD), "2027-04-01");
  assert.deepEqual(h.governments.Alpha["Notices list URL"].map(e => e.url), [OLD, NEW, OLD]);
});

test("only links that aren't published anywhere now, replaced in the last three years, are checked", () => {
  let h = record(null, published(OLD), "2026-12-03");
  h = record(h, published(NEW), "2027-03-01");
  assert.deepEqual(linksToCheck(h, new Date("2027-03-02")), [OLD]);
  assert.deepEqual(linksToCheck(h, new Date("2029-12-04")), [], "more than three years after it was replaced");
  // An old link that another government still publishes isn't replaced.
  const both = { governments: [...published(NEW).governments, { Government: "Beta", "Notices list URL": OLD }] };
  assert.deepEqual(linksToCheck(record(h, both, "2027-03-08"), new Date("2027-03-09")), []);
  assert.deepEqual(currentLinks(h), [NEW, SITE], "current links, notices lists first");
});

test("a check's result is recorded as works, sign-in, blocked or broken", () => {
  assert.deepEqual(outcome(OLD, { ok: true, finalUrl: OLD }), { result: "works" });
  assert.deepEqual(outcome(OLD, { ok: true, finalUrl: NEW }), { result: "works", finalUrl: NEW }, "a redirect to the new system");
  assert.deepEqual(outcome(OLD, { ok: true, signIn: true, finalUrl: "https://old.gov/login", problem: "goes to a sign-in page (/login)" }), { result: "sign-in", finalUrl: "https://old.gov/login" });
  assert.deepEqual(outcome(OLD, { ok: false, finalUrl: OLD, problem: "HTTP 403 Forbidden", blocked: true }), { result: "blocked", problem: "HTTP 403 Forbidden" });
  assert.deepEqual(outcome(OLD, { ok: false, finalUrl: OLD, problem: "domain name not found" }), { result: "broken", problem: "domain name not found" });
});

test("each week's check extends the last result, or starts a new one when it changes", () => {
  let h = record(record(null, published(OLD), "2026-12-03"), published(NEW), "2027-03-01");
  h = merge(h, { checked: "2027-03-08T07:00:00Z", links: { [OLD]: { result: "works", finalUrl: NEW } } });
  h = merge(h, { checked: "2027-03-15T07:00:00Z", links: { [OLD]: { result: "works", finalUrl: NEW } } });
  h = merge(h, { checked: "2027-06-07T07:00:00Z", links: { [OLD]: { result: "broken", problem: "domain name not found" } } });
  assert.deepEqual(h.governments.Alpha["Notices list URL"][0].afterReplaced, [
    { result: "works", finalUrl: NEW, firstChecked: "2027-03-08", lastChecked: "2027-03-15" },
    { result: "broken", problem: "domain name not found", firstChecked: "2027-06-07", lastChecked: "2027-06-07" },
  ]);
  assert.deepEqual(h.governments.Alpha["Notices list URL"][1].afterReplaced, [], "the current link isn't touched");
});

test("checking runs each link through the checker", async () => {
  const links = await checkLinks([OLD, NEW], async url => (url === OLD ? { ok: true, finalUrl: NEW } : { ok: false, problem: "HTTP 404 Not Found" }));
  assert.deepEqual(links, { [OLD]: { result: "works", finalUrl: NEW }, [NEW]: { result: "broken", problem: "HTTP 404 Not Found" } });
});
