// Tests for scripts/lighthouse.js: writing the stored scores and points into the data
// file, merging scan results, and the scan schedule.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { applyScores, merge, median, weekStart, checksFromReport, medianChecks, checksFile, reportDetails } = require("../scripts/lighthouse.js");
const { check } = require("../scripts/check-data.js");
const { scoreRecord } = require("../assets/js/scoring.js");
const { criteria, data, dataText, yaml, mapTiles, metricsMd } = require("./helpers.js");

const POINTS = [...criteria.map(c => c.key), "Total"];
const field = key => criteria.find(c => c.key === key).field;

test("with no stored scores, apply only adds each record's points", () => {
  const out = applyScores(dataText, {}, criteria);
  const records = yaml.load(out);
  const original = data();
  records.forEach((r, i) => {
    assert.deepEqual(Object.fromEntries(Object.entries(r).filter(([k]) => !POINTS.includes(k))), original[i], r.Government);
    const earned = scoreRecord(original[i], criteria);
    for (const k of POINTS) assert.equal(r[k], earned[k], `${r.Government} ${k}`);
    assert.deepEqual(Object.keys(r).slice(-POINTS.length), POINTS, `${r.Government}: points go last, in order`);
  });
  // Apart from the points lines it adds, and the Lighthouse score and date lines it
  // rewrites (an empty "" date comes back as ''), every line is unchanged and in order.
  const pointsLine = /^\s+(G[12]|N[1-5]|P[1-8]|Total):/;
  const lighthouseLine = /^\s+'Lighthouse /;
  const others = text => text.split("\n").filter(l => !lighthouseLine.test(l));
  assert.deepEqual(others(out).filter(l => !pointsLine.test(l)), others(dataText));
  assert.deepEqual(check(records, criteria, metricsMd, mapTiles).errors, []);
});

test("apply gives the same file when run twice", () => {
  const pages = { [data().find(r => /^https?:/.test(r["Notices list URL"]))["Notices list URL"]]: { performance: 42, accessibility: 97, measured: "2026-11-10T06:30:00Z" } };
  const once = applyScores(dataText, pages, criteria);
  assert.equal(applyScores(once, pages, criteria), once);
});

test("stored scores and dates replace the data file's, and the points follow", () => {
  const original = data();
  const r = original.find(r => r[field("N1")] === "Yes" && /^https?:/.test(r["Notices list URL"]));
  const s = original.find(r => r[field("P1")] === "No" && /^https?:/.test(r["Sample posting URL"]));
  const pages = {
    [r["Notices list URL"]]: { performance: 85, accessibility: 49, measured: "2026-11-10T06:30:00.000Z" },
    ...(s ? { [s["Sample posting URL"]]: { performance: 100, accessibility: 100, measured: "2026-11-10T06:30:00.000Z" } } : {}),
  };
  const records = yaml.load(applyScores(dataText, pages, criteria));

  const rOut = records.find(o => o.Government === r.Government);
  assert.equal(rOut[field("N4")], 85);
  assert.equal(rOut[field("N5")], 49);
  assert.equal(rOut.N4, 4);
  assert.equal(rOut.N5, 0);
  assert.equal(rOut["Lighthouse measured, notices list"], "2026-11-10", "the date stays text");
  assert.equal(rOut.Total, scoreRecord({ ...r, [field("N4")]: 85, [field("N5")]: 49 }, criteria).Total);

  if (s) {
    const sOut = records.find(o => o.Government === s.Government);
    assert.equal(sOut[field("P7")], 100, "the score is recorded");
    assert.equal(sOut.P7, 0, "but earns nothing without a direct URL");
  }
});

test("a page that has never been scanned keeps the data file's score and date", () => {
  const records = yaml.load(applyScores(dataText, { "https://example.gov/never-used": { performance: 1, accessibility: 1 } }, criteria));
  const original = data();
  records.forEach((r, i) => {
    for (const f of [field("N4"), field("N5"), field("P7"), field("P8"), "Lighthouse measured, notices list", "Lighthouse measured, posting page"]) {
      assert.equal(r[f], original[i][f], `${r.Government} ${f}`);
    }
  });
});

test("a failed scan with no earlier scores doesn't replace the data file's", () => {
  const r = data().find(r => /^https?:/.test(r["Notices list URL"]));
  const pages = { [r["Notices list URL"]]: { checked: "2026-11-10T06:30:00Z", error: "timed out" } };
  const out = yaml.load(applyScores(dataText, pages, criteria)).find(o => o.Government === r.Government);
  assert.equal(out[field("N4")], r[field("N4")]);
  assert.equal(out["Lighthouse measured, notices list"], r["Lighthouse measured, notices list"]);
});

test("scores from a scan that ended on a sign-in page don't count", () => {
  const original = data();
  const r = original.find(r => r[field("P1")] === "Yes" && /^https?:/.test(r["Sample posting URL"]));
  const n = original.find(o => o !== r && o[field("N1")] === "Yes" && /^https?:/.test(o["Notices list URL"]));
  const posting = r["Sample posting URL"];
  const list = n["Notices list URL"];
  const pages = {
    // The posting closed and now goes to a sign-in page.
    [posting]: { performance: 95, accessibility: 98, finalUrl: new URL("/login", posting).href, measured: "2026-11-10T06:30:00.000Z" },
    // A redirect that doesn't go to a sign-in page still counts.
    [list]: { performance: 95, accessibility: 98, finalUrl: new URL("/bids/current", list).href, measured: "2026-11-10T06:30:00.000Z" },
  };
  const out = yaml.load(applyScores(dataText, pages, criteria));

  const rOut = out.find(o => o.Government === r.Government);
  assert.equal(rOut[field("P7")], "", "shows as not tested");
  assert.equal(rOut[field("P8")], "");
  assert.equal(rOut["Lighthouse measured, posting page"], "");
  assert.deepEqual([rOut.P7, rOut.P8], [0, 0]);
  assert.equal(rOut.Total, scoreRecord({ ...r, [field("P7")]: "", [field("P8")]: "" }, criteria).Total);

  const nOut = out.find(o => o.Government === n.Government);
  assert.equal(nOut[field("N4")], 95);
  assert.equal(nOut.N4, 5);
  assert.deepEqual(check(out, criteria, metricsMd, mapTiles).errors, []);
});

test("scores from a scan that ended on a bot check or a PeopleSoft sign-in page don't count", () => {
  const original = data();
  const r = original.find(r => r[field("P1")] === "Yes" && /^https?:/.test(r["Sample posting URL"]));
  const n = original.find(o => o !== r && o[field("N1")] === "Yes" && /^https?:/.test(o["Notices list URL"]));
  const posting = r["Sample posting URL"];
  const list = n["Notices list URL"];
  const pages = {
    // The site showed its invisible CAPTCHA check, and the scan stopped on it.
    [posting]: { performance: 81, accessibility: 100, finalUrl: new URL("/page.aspx/en/bas/browser_check", posting).href, measured: "2026-11-10T06:30:00.000Z" },
    // PeopleSoft's sign-in page keeps the path and adds ?cmd=login.
    [list]: { performance: 100, accessibility: 98, finalUrl: new URL("/psc/prd/?cmd=login&errorPg=ckreq", list).href, measured: "2026-11-10T06:30:00.000Z" },
  };
  const out = yaml.load(applyScores(dataText, pages, criteria));

  const rOut = out.find(o => o.Government === r.Government);
  assert.deepEqual([rOut[field("P7")], rOut[field("P8")], rOut["Lighthouse measured, posting page"]], ["", "", ""]);
  assert.deepEqual([rOut.P7, rOut.P8], [0, 0]);
  const nOut = out.find(o => o.Government === n.Government);
  assert.deepEqual([nOut[field("N4")], nOut[field("N5")], nOut["Lighthouse measured, notices list"]], ["", "", ""]);
  assert.deepEqual([nOut.N4, nOut.N5], [0, 0]);
  assert.deepEqual(check(out, criteria, metricsMd, mapTiles).errors, []);

  // A page whose path only contains the words still counts.
  const elsewhere = { [posting]: { ...pages[posting], finalUrl: new URL("/browser_check/help/bids", posting).href } };
  assert.equal(yaml.load(applyScores(dataText, elsewhere, criteria)).find(o => o.Government === r.Government)[field("P7")], 81);

  // Radware Bot Manager's check is on its own site.
  const radware = { [posting]: { ...pages[posting], finalUrl: `https://validate.perfdrive.com/?ssa=1&ssc=${encodeURIComponent(posting)}` } };
  assert.equal(yaml.load(applyScores(dataText, radware, criteria)).find(o => o.Government === r.Government)[field("P7")], "");
  const lookalike = { [posting]: { ...pages[posting], finalUrl: "https://notperfdrive.com/bids" } };
  assert.equal(yaml.load(applyScores(dataText, lookalike, criteria)).find(o => o.Government === r.Government)[field("P7")], 81, "only perfdrive.com and its subdomains");
});

test("an untested page stays \"\", and a real 0 stays 0", () => {
  const original = data();
  const untested = original.find(r => r[field("P7")] === "");
  assert.ok(untested, "the data file has an untested page");
  const scanned = original.find(r => /^https?:/.test(r["Notices list URL"]));
  const out = yaml.load(applyScores(dataText, { [scanned["Notices list URL"]]: { performance: 0, accessibility: 0, measured: "2026-11-10T06:30:00.000Z" } }, criteria));
  assert.equal(out.find(o => o.Government === untested.Government)[field("P7")], "");
  const sOut = out.find(o => o.Government === scanned.Government);
  assert.deepEqual([sOut[field("N4")], sOut[field("N5")]], [0, 0]);
  assert.equal(sOut["Lighthouse measured, notices list"], "2026-11-10");
});

test("merge keeps the last good scores when a scan fails", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lighthouse-test-"));
  try {
    const scoresFile = path.join(dir, "scores.json");
    const results = path.join(dir, "results.json");
    const write = (file, value) => fs.writeFileSync(file, JSON.stringify(value));
    write(scoresFile, { pages: { "https://a.gov/": { performance: 70, accessibility: 80, measured: "2026-11-03T06:00:00Z", checked: "2026-11-03T06:00:00Z", error: null } } });
    write(results, {
      "https://a.gov/": { error: "timed out", checked: "2026-11-10T06:00:00Z" },
      "https://b.gov/": { performance: 91, accessibility: 88, runs: 3, finalUrl: "https://b.gov/login", checked: "2026-11-10T06:00:00Z" },
    });
    const log = console.log;
    console.log = () => {};
    try { merge(scoresFile, [results]); } finally { console.log = log; }
    const { pages } = JSON.parse(fs.readFileSync(scoresFile, "utf8"));
    assert.deepEqual(pages["https://a.gov/"], { performance: 70, accessibility: 80, measured: "2026-11-03T06:00:00Z", checked: "2026-11-10T06:00:00Z", error: "timed out" });
    assert.deepEqual(pages["https://b.gov/"], {
      performance: 91, accessibility: 88, finalUrl: "https://b.gov/login", measured: "2026-11-10T06:00:00Z", checked: "2026-11-10T06:00:00Z", error: null,
      recent: [{ performance: 91, accessibility: 88, measured: "2026-11-10T06:00:00Z" }],
    });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// Merges each week's results for one page in turn, and returns the stored entry after
// each week. A week is [performance, accessibility, finalUrl], or an error message.
function mergeWeeks(weeks, start = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lighthouse-test-"));
  const log = console.log;
  console.log = () => {};
  try {
    const scoresFile = path.join(dir, "scores.json");
    fs.writeFileSync(scoresFile, JSON.stringify({ pages: start }));
    return weeks.map((w, i) => {
      const checked = `2026-11-${String(2 + 7 * i).padStart(2, "0")}T06:00:00Z`;
      const result = typeof w === "string" ? { error: w, checked } : { performance: w[0], accessibility: w[1], finalUrl: w[2] || "https://a.gov/bids", checked };
      const results = path.join(dir, `week-${i}.json`);
      fs.writeFileSync(results, JSON.stringify({ "https://a.gov/bids": result }));
      merge(scoresFile, [results]);
      return JSON.parse(fs.readFileSync(scoresFile, "utf8")).pages["https://a.gov/bids"];
    });
  } finally {
    console.log = log;
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test("a page's scores are the median of its last three scans", () => {
  const after = mergeWeeks([[90, 100], [70, 80], [95, 85], [60, 90]]);
  assert.deepEqual(after.map(p => [p.performance, p.accessibility]), [[90, 100], [80, 90], [90, 85], [70, 85]]);
  assert.equal(after[3].recent.length, 3, "only the last three are kept");
  assert.equal(after[3].measured, "2026-11-23T06:00:00Z", "the date is the latest scan's");
});

test("a failed scan doesn't change the recent scans", () => {
  const after = mergeWeeks([[90, 100], [70, 80], "timed out"]);
  assert.deepEqual([after[2].performance, after[2].accessibility], [80, 90]);
  assert.deepEqual(after[2].recent, after[1].recent);
  assert.equal(after[2].error, "timed out");
});

test("a page that ends somewhere new starts its recent scans over", () => {
  const after = mergeWeeks([[90, 100], [88, 98], [40, 60, "https://a.gov/login"]]);
  assert.deepEqual([after[2].performance, after[2].accessibility], [40, 60]);
  assert.equal(after[2].recent.length, 1);
});

test("a final URL that only changes its query is the same page", () => {
  const after = mergeWeeks([[90, 100, "https://a.gov/bids?session=1"], [70, 80, "https://a.gov/bids?session=2"]]);
  assert.deepEqual([after[1].performance, after[1].accessibility], [80, 90]);
  assert.equal(after[1].recent.length, 2);
});

test("scores stored before recent scans were kept count as one scan", () => {
  const start = { "https://a.gov/bids": { performance: 90, accessibility: 100, finalUrl: "https://a.gov/bids", measured: "2026-10-26T06:00:00Z", checked: "2026-10-26T06:00:00Z", error: null } };
  const [p] = mergeWeeks([[70, 80]], start);
  assert.deepEqual([p.performance, p.accessibility], [80, 90]);
  assert.equal(p.recent.length, 2);
});

test("median of the runs", () => {
  assert.equal(median([70, 90, 80]), 80);
  assert.equal(median([71, 80]), 76);
  assert.equal(median([5]), 5);
});

test("the scan week starts on Monday, UTC", () => {
  assert.equal(weekStart(new Date("2026-11-13T12:00:00Z")).toISOString(), "2026-11-09T00:00:00.000Z");  // a Friday
  assert.equal(weekStart(new Date("2026-11-09T00:00:00Z")).toISOString(), "2026-11-09T00:00:00.000Z");  // Monday
  assert.equal(weekStart(new Date("2026-11-15T23:59:59Z")).toISOString(), "2026-11-09T00:00:00.000Z");  // Sunday
});

// A small stand-in for a Lighthouse report: only the parts checksFromReport reads.
const report = {
  categories: { accessibility: { auditRefs: [
    { id: "color-contrast", weight: 7 },
    { id: "image-alt", weight: 10 },
    { id: "tabindex", weight: 0 },
    { id: "label", weight: 10 },
  ] } },
  audits: {
    "color-contrast": { score: 0, title: "Background and foreground colors do not have a sufficient contrast ratio.", description: "Low-contrast text is hard to read. [Learn how](https://dequeuniversity.com/rules/axe/4.10/color-contrast)." },
    "image-alt": { score: 1, title: "Image elements have `[alt]` attributes" },
    "tabindex": { score: 0, title: "Some elements have a `[tabindex]` value greater than 0" },
    "label": { score: null, title: "Form elements have associated labels" },
    "first-contentful-paint": { displayValue: "1.2 s", title: "First Contentful Paint", description: "See [the docs](https://developer.chrome.com/docs/lighthouse/performance/first-contentful-paint/)." },
    "largest-contentful-paint": { displayValue: "3.4 s", title: "Largest Contentful Paint" },
  },
};

test("a scan keeps the failed accessibility checks and the main performance measurements", () => {
  assert.deepEqual(checksFromReport(report), {
    // Passed, unweighted, and not-applicable checks are left out.
    accessibility: [{ id: "color-contrast", title: "Background and foreground colors do not have a sufficient contrast ratio.", url: "https://dequeuniversity.com/rules/axe/4.10/color-contrast" }],
    performance: [
      { id: "first-contentful-paint", title: "First Contentful Paint", value: "1.2 s", url: "https://developer.chrome.com/docs/lighthouse/performance/first-contentful-paint/" },
      { id: "largest-contentful-paint", title: "Largest Contentful Paint", value: "3.4 s", url: null },
    ],
  });
  assert.deepEqual(checksFromReport({}), { accessibility: [], performance: [] });
});

test("a scan's checks come from the run nearest each median score", () => {
  const run = (performance, accessibility, name) => ({ performance, accessibility, checks: { performance: [name], accessibility: [name] } });
  const runs = [run(50, 90, "a"), run(70, 80, "b"), run(90, 85, "c")];
  assert.deepEqual(medianChecks(runs, 70, 85), { performance: ["b"], accessibility: ["c"] });
  assert.deepEqual(medianChecks([{ performance: 70, accessibility: 80 }], 70, 80), { performance: [], accessibility: [] });
});

test("merge stores the latest scan's checks", () => {
  const checks = { accessibility: [{ id: "color-contrast", title: "Contrast", url: null }], performance: [] };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lighthouse-test-"));
  const log = console.log;
  console.log = () => {};
  try {
    const scoresFile = path.join(dir, "scores.json");
    const results = path.join(dir, "results.json");
    fs.writeFileSync(scoresFile, JSON.stringify({ pages: {} }));
    fs.writeFileSync(results, JSON.stringify({ "https://a.gov/": { performance: 70, accessibility: 80, finalUrl: "https://a.gov/", checked: "2026-11-10T06:00:00Z", checks } }));
    merge(scoresFile, [results]);
    fs.writeFileSync(results, JSON.stringify({ "https://a.gov/": { error: "timed out", checked: "2026-11-17T06:00:00Z" } }));
    merge(scoresFile, [results]);
    // A failed scan keeps the last good scan's checks with its scores.
    assert.deepEqual(JSON.parse(fs.readFileSync(scoresFile, "utf8")).pages["https://a.gov/"].checks, checks);
  } finally {
    console.log = log;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the published scan log covers each scanned page in the data once", () => {
  const checks = { accessibility: [], performance: [{ id: "speed-index", title: "Speed Index", value: "2.0 s", url: null }] };
  const recent = [{ performance: 70, accessibility: 80, measured: "2026-11-10T06:00:00Z" }];
  const data = [
    { "Notices list URL": "https://a.gov/bids", "Sample posting URL": "https://a.gov/bids/1" },
    { "Notices list URL": "https://a.gov/bids", "Sample posting URL": "N/A" },
    { "Notices list URL": "https://b.gov/bids", "Sample posting URL": "https://c.gov/bids/1" },
    { "Notices list URL": "https://e.gov/bids", "Sample posting URL": "https://f.gov/bids/1" },
  ];
  const pages = {
    "https://a.gov/bids": { performance: 70, accessibility: 80, finalUrl: "https://a.gov/bids", measured: "2026-11-10T06:00:00Z", checked: "2026-11-10T06:00:00Z", error: null, recent, checks },
    "https://a.gov/bids/1": { performance: 70, accessibility: 80, finalUrl: "https://a.gov/bids/1", measured: "2026-11-10T06:00:00Z", checked: "2026-11-17T06:00:00Z", error: "timed out", recent },
    "https://b.gov/bids": { performance: 60, accessibility: 70, finalUrl: "https://b.gov/page.aspx/en/bas/browser_check", measured: "2026-11-10T06:00:00Z", recent, checks },
    "https://c.gov/bids/1": { performance: 60, accessibility: 70, finalUrl: "https://c.gov/login", measured: "2026-11-10T06:00:00Z", recent, checks },
    "https://d.gov/": { performance: 60, accessibility: 70, finalUrl: "https://d.gov/", measured: "2026-11-10T06:00:00Z", recent, checks },
    "https://e.gov/bids": { checked: "2026-11-10T06:00:00Z", error: "timed out" },
  };
  const day = [{ performance: 70, accessibility: 80, measured: "2026-11-10" }];
  assert.deepEqual(checksFile(data, pages, "2026-11-10T07:00:00Z"), {
    generated: "2026-11-10T07:00:00Z",
    pages: {
      "https://a.gov/bids": { measured: "2026-11-10", recent: day, ended: null, failed: null, ...checks },
      // A failed scan after the last good one is shown, with the last good scan.
      "https://a.gov/bids/1": { measured: "2026-11-10", recent: day, ended: null, failed: { date: "2026-11-17", error: "timed out" } },
      // Scans that don't count are shown with where they ended, and without checks.
      "https://b.gov/bids": { measured: "2026-11-10", recent: day, ended: "bot check", finalUrl: "https://b.gov/page.aspx/en/bas/browser_check", failed: null },
      "https://c.gov/bids/1": { measured: "2026-11-10", recent: day, ended: "sign-in", finalUrl: "https://c.gov/login", failed: null },
      // A page that has never been scanned successfully shows its failed scan.
      "https://e.gov/bids": { measured: "", recent: [], ended: null, failed: { date: "2026-11-10", error: "timed out" } },
    },
  });
});

test("the self-scan report says why each page got its scores", () => {
  const lines = reportDetails({
    "https://example.org/": {
      performance: 85,
      accessibility: 100,
      checks: {
        performance: [{ id: "cumulative-layout-shift", title: "Cumulative Layout Shift", value: "0.288", url: "https://example.org/cls" }],
        accessibility: [],
      },
    },
    "https://example.org/b": { performance: 70, accessibility: 80, checks: { performance: [], accessibility: [{ id: "color-contrast", title: "Low contrast", url: null }] } },
    "https://example.org/down": { error: "timed out" },
  });
  const text = lines.join("\n");
  assert.match(text, /### https:\/\/example\.org\/\n\nPerformance measurements: \[Cumulative Layout Shift\]\(https:\/\/example\.org\/cls\) 0\.288\.\n\nNo failed accessibility checks\./);
  assert.match(text, /Failed accessibility checks: Low contrast\./);
  assert.doesNotMatch(text, /down/, "pages that couldn't be scanned are left out");
});
