// Collects Google Lighthouse scores for every notices list and sample posting page,
// and writes them into Procurement-Software-Landscape.yaml for the published site.
// The GitHub Actions workflow in .github/workflows/pages.yml runs each step in turn.
//
// The scores live in a JSON file (scores.json on the lighthouse-scores branch, which
// the workflow reads and saves), keyed by URL:
//   { "pages": { "<url>": { performance, accessibility, finalUrl, measured, checked, error, recent, checks } } }
// "recent" lists the page's last RECENT_SCANS successful scans, newest last, and
// "performance" and "accessibility" are their medians.
// "finalUrl" is the page Chrome ended up on in the latest successful scan.
// "checks" explains the latest successful scan's scores: the accessibility checks the
// page failed, and the measurements its performance score is based on. See
// checksFromReport. The apply step publishes them, with a scan log, as lighthouse-checks.json.
// "checked" is when the page was last scanned. "measured" is when the scores were
// last collected successfully. A page is scanned at most once per calendar week
// (Monday to Sunday, UTC), and a failed scan keeps the page's last good scores.
//
// Steps, run from the repository folder:
//   node scripts/lighthouse.js plan <scores.json>
//       List the pages due for a scan, split into groups to scan in parallel.
//   node scripts/lighthouse.js scan <results.json> <url>...
//       Scan each page (URLs can also come from the URLS environment variable,
//       as a JSON list) and write the results. Needs the lighthouse command and Chrome.
//   node scripts/lighthouse.js merge <scores.json> <results.json>...
//       Add scan results to the scores file.
//   node scripts/lighthouse.js apply <scores.json>
//       Replace the Lighthouse scores and the dates they were measured in the data file
//       with the stored ones, then write in every record's points (G1 to P8) and Total,
//       worked out from its answers by assets/js/scoring.js. Pages without a stored
//       score keep the score and date already in the data file, such as a score from an
//       earlier manual test, or "" for not tested. A page whose last scan ended on a
//       sign-in page or a bot check gets "" too, since the scan scored that page instead.
//       Also writes lighthouse-checks.json, each page's scan log and checks, for the landscape
//       page to show how a page got its scores. See checksFile.
//   node scripts/lighthouse.js report <results.json>
//       Report the results of scanning the landscape's own pages, and warn about any
//       score below 90. The workflow runs this after each publish.

const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const yaml = require("../assets/js/js-yaml.min.js");
const { scoreRecord } = require("../assets/js/scoring.js");
const { CRITERIA } = require("../assets/js/metrics.js");
const { isSignInRedirect } = require("./check-links.js");

const ROOT = path.join(__dirname, "..");
const DATA_FILE = path.join(ROOT, "Procurement-Software-Landscape.yaml");
// Written by the apply step, and published with the site. Not stored in the repository.
const CHECKS_FILE = path.join(ROOT, "lighthouse-checks.json");

// Each page's URL field, its two score fields, and the field for the date its scores
// were measured.
const PAGES = [
  { url: "Notices list URL",
    performance: "Lighthouse performance, notices list",
    accessibility: "Lighthouse accessibility, notices list",
    measured: "Lighthouse measured, notices list" },
  { url: "Sample posting URL",
    performance: "Lighthouse performance, posting page",
    accessibility: "Lighthouse accessibility, posting page",
    measured: "Lighthouse measured, posting page" },
];

const RUNS_PER_PAGE = 3;        // the median of these runs is kept
// A page's scores are the median of its last few weekly scans, so one slow or fast week
// doesn't move it between point bands. Each scan's scores are themselves the median of
// RUNS_PER_PAGE runs.
const RECENT_SCANS = 3;
const RUN_TIMEOUT_MS = 180000;  // give up on a single run after 3 minutes
const URLS_PER_GROUP = 6;       // about 6 minutes of scanning per group
const MAX_GROUPS = 15;

const isUrl = v => /^https?:\/\/\S+$/.test(String(v || ""));
const readJson = (file, fallback) => fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : fallback;
const writeJson = (file, value) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + "\n");
};
const loadScores = file => readJson(file, { pages: {} });
// True if the stored scores for url are from a scan that ended on a sign-in page.
const endedOnSignIn = (url, stored) => Number.isInteger(stored?.performance) && !!stored.finalUrl && isSignInRedirect(url, stored.finalUrl);
// A bot check: a page some sites show before the one asked for, such as
// "/page.aspx/en/bas/browser_check", an invisible CAPTCHA some procurement platforms
// use, or Radware Bot Manager's page on validate.perfdrive.com. In a visitor's browser
// it passes them on to the page, but the scan stops on it, so it scores the check instead.
const BOT_CHECK_PATH = /\/browser_check\/?$/i;
const BOT_CHECK_HOST = /(^|\.)perfdrive\.com$/i;
const isBotCheck = u => {
  try { const x = new URL(u); return BOT_CHECK_PATH.test(x.pathname) || BOT_CHECK_HOST.test(x.hostname); } catch { return false; }
};
// True if the stored scores for url are from a scan that ended on a bot check.
const endedOnBotCheck = (url, stored) => Number.isInteger(stored?.performance) && !!stored.finalUrl && isBotCheck(stored.finalUrl) && !isBotCheck(url);

// Start of the current calendar week: Monday 00:00 UTC.
function weekStart(now = new Date()) {
  const day = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return new Date(day - ((now.getUTCDay() + 6) % 7) * 86400000);
}

function dataUrls() {
  const data = yaml.load(fs.readFileSync(DATA_FILE, "utf8"));
  return [...new Set(data.flatMap(r => PAGES.map(p => String(r[p.url] ?? "").trim()).filter(isUrl)))];
}

function plan(scoresFile) {
  const { pages } = loadScores(scoresFile);
  const since = weekStart();
  const due = dataUrls().filter(u => !pages[u] || new Date(pages[u].checked) < since);
  const groupCount = Math.min(MAX_GROUPS, Math.ceil(due.length / URLS_PER_GROUP));
  const groups = Array.from({ length: groupCount }, (_, i) => ({
    group: i + 1,
    urls: due.filter((_, j) => j % groupCount === i),
  }));

  console.log(`${due.length} of ${dataUrls().length} pages are due for a Lighthouse scan, in ${groupCount} groups.`);
  if (process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(process.env.GITHUB_OUTPUT, `count=${due.length}\nmatrix=${JSON.stringify({ include: groups })}\n`);
  }
}

// The measurements Lighthouse bases a performance score on, in the order its report lists them.
const PERFORMANCE_METRICS = ["first-contentful-paint", "largest-contentful-paint", "total-blocking-time", "cumulative-layout-shift", "speed-index"];
// The last "[text](url)" link in an audit's description, which is its "Learn more" link.
const learnMore = description => [...String(description || "").matchAll(/\]\((https?:\/\/[^)\s]+)\)/g)].pop()?.[1] || null;
// An audit's title without the backticks Lighthouse puts around code, such as `[aria-*]`.
const plainTitle = title => String(title || "").replace(/`/g, "");

// Why a Lighthouse report gave its scores, short enough to keep for every page:
//   accessibility: the accessibility checks the page failed, as { id, title, url }
//   performance: the measurements its performance score is based on, as { id, title, value, url }
// url is Lighthouse's "Learn more" link for the check or measurement. Checks that don't
// count toward the score (weight 0) and checks that didn't apply (score null) are left out.
function checksFromReport(lhr) {
  const audit = id => lhr.audits?.[id] || {};
  const accessibility = (lhr.categories?.accessibility?.auditRefs || [])
    .filter(ref => ref.weight > 0 && typeof audit(ref.id).score === "number" && audit(ref.id).score < 1)
    .map(ref => ({ id: ref.id, title: plainTitle(audit(ref.id).title), url: learnMore(audit(ref.id).description) }));
  const performance = PERFORMANCE_METRICS.filter(id => audit(id).displayValue)
    .map(id => ({ id, title: plainTitle(audit(id).title), value: String(audit(id).displayValue), url: learnMore(audit(id).description) }));
  return { accessibility, performance };
}

// Runs Lighthouse once. Returns { performance, accessibility } (0–100) or { error }.
function runOnce(url) {
  const bin = process.env.LIGHTHOUSE_BIN || "lighthouse";
  const res = spawnSync(bin, [
    url,
    "--preset=desktop",
    "--only-categories=performance,accessibility",
    "--output=json",
    "--output-path=stdout",
    "--quiet",
    "--max-wait-for-load=60000",
    "--chrome-flags=--headless=new --no-sandbox --disable-gpu",
  ], { encoding: "utf8", maxBuffer: 256 * 1024 * 1024, timeout: RUN_TIMEOUT_MS, killSignal: "SIGKILL" });

  if (res.error) return { error: res.error.code === "ETIMEDOUT" ? "timed out" : res.error.message };
  let lhr;
  try { lhr = JSON.parse(res.stdout); } catch {
    return { error: (res.stderr || "").trim().split("\n").pop() || `Lighthouse exited with code ${res.status}` };
  }
  if (lhr.runtimeError) return { error: `${lhr.runtimeError.code}: ${lhr.runtimeError.message}` };
  const score = c => lhr.categories?.[c]?.score;
  if (typeof score("performance") !== "number" || typeof score("accessibility") !== "number") {
    return { error: "Lighthouse did not return both scores" };
  }
  return {
    performance: Math.round(score("performance") * 100),
    accessibility: Math.round(score("accessibility") * 100),
    // The page Chrome ended up on, after any redirects, including ones made by scripts.
    // The link check uses this to spot sample postings that now go to a sign-in page.
    finalUrl: lhr.finalDisplayedUrl || lhr.finalUrl || url,
    checks: checksFromReport(lhr),
  };
}

// The checks behind a scan's median scores: for each kind, the checks from the run whose
// score is closest to the median, so they explain the score that's kept.
function medianChecks(runs, performance, accessibility) {
  const nearest = (kind, target) => runs.reduce((best, r) => Math.abs(r[kind] - target) < Math.abs(best[kind] - target) ? r : best);
  return {
    accessibility: nearest("accessibility", accessibility).checks?.accessibility || [],
    performance: nearest("performance", performance).checks?.performance || [],
  };
}

function median(values) {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}

function scan(resultsFile, urls) {
  if (!urls.length && process.env.URLS) urls = JSON.parse(process.env.URLS);
  const results = {};
  for (const url of urls) {
    const runs = [];
    let error;
    for (let i = 0; i < RUNS_PER_PAGE; i++) {
      const r = runOnce(url);
      if (r.error) error = r.error;
      else runs.push(r);
    }
    const checked = new Date().toISOString();
    if (runs.length) {
      const performance = median(runs.map(r => r.performance));
      const accessibility = median(runs.map(r => r.accessibility));
      results[url] = {
        performance,
        accessibility,
        runs: runs.length,
        finalUrl: runs[runs.length - 1].finalUrl,
        checks: medianChecks(runs, performance, accessibility),
        checked,
      };
      console.log(`${url}: performance ${results[url].performance}, accessibility ${results[url].accessibility} (${runs.length} of ${RUNS_PER_PAGE} runs)`);
    } else {
      results[url] = { error, checked };
      console.log(`${url}: could not be scanned. ${error}`);
      if (process.env.GITHUB_ACTIONS) console.log(`::warning::Lighthouse could not scan ${url}: ${error}`);
    }
    writeJson(resultsFile, results); // save as we go, in case the job is stopped
  }
}

// True if two final URLs are the same page: the same site and path. The query and
// fragment are left out, since some sites add a session ID that changes every visit.
function samePage(a, b) {
  const page = u => { try { const x = new URL(u); return x.origin + x.pathname; } catch { return null; } };
  return !!a && !!b && page(a) !== null && page(a) === page(b);
}

function merge(scoresFile, resultsFiles) {
  const scores = loadScores(scoresFile);
  let ok = 0, failed = 0;
  for (const file of resultsFiles) {
    for (const [url, r] of Object.entries(readJson(file, {}))) {
      const prev = scores.pages[url] || {};
      if (r.error) {
        // Keep the last good scores, but record the failed attempt.
        scores.pages[url] = { ...prev, checked: r.checked, error: r.error };
        failed++;
      } else {
        const finalUrl = r.finalUrl || null;
        const scan = { performance: r.performance, accessibility: r.accessibility, measured: r.checked };
        // Earlier scans of the same page, newest last. Scores stored before "recent" was
        // kept count as one scan. A page that now ends somewhere else starts over, so a
        // redirect, such as to a sign-in page, doesn't mix two pages' scores.
        const earlier = !samePage(prev.finalUrl, finalUrl) ? []
          : Array.isArray(prev.recent) ? prev.recent
          : Number.isInteger(prev.performance) && Number.isInteger(prev.accessibility)
            ? [{ performance: prev.performance, accessibility: prev.accessibility, measured: prev.measured }]
            : [];
        const recent = [...earlier, scan].slice(-RECENT_SCANS);
        scores.pages[url] = {
          performance: median(recent.map(s => s.performance)),
          accessibility: median(recent.map(s => s.accessibility)),
          finalUrl, measured: r.checked, checked: r.checked, error: null, recent,
          // The latest scan's checks. Results from before checks were kept have none.
          ...(r.checks ? { checks: r.checks } : {}),
        };
        ok++;
      }
    }
  }
  writeJson(scoresFile, scores);
  console.log(`Merged ${ok} new scores and ${failed} failed scans into ${scoresFile}.`);
}

// Returns the data file's text with the stored scores and dates written in, and each
// record's points. Rewrites only the score and date lines of each record, and adds its
// points lines at the end of the record, so the rest of the file, including its
// formatting, stays as it is. A points line that's already there is rewritten in place.
// pages is the "pages" part of the scores file; criteria is the CRITERIA list in assets/js/metrics.js.
function applyScores(text, pages, criteria) {
  const data = yaml.load(text);

  const updates = data.map(r => {
    const u = {};
    for (const p of PAGES) {
      const url = String(r[p.url] ?? "").trim();
      const stored = pages[url] || {};
      // A scan that ended on a sign-in page scored the sign-in page, not this one, which
      // has usually closed. Its scores don't count, and the page shows as not tested
      // until the link is replaced. The link check reports the link. A scan that ended on
      // a bot check scored the check, so it doesn't count either; the link itself works.
      if (endedOnSignIn(url, stored) || endedOnBotCheck(url, stored)) {
        u[p.performance] = u[p.accessibility] = u[p.measured] = "";
        continue;
      }
      for (const kind of ["performance", "accessibility"]) {
        // A page that has never been scanned keeps the data file's score, or "" for
        // not tested.
        u[p[kind]] = Number.isInteger(stored[kind]) ? stored[kind] : Number.isInteger(r[p[kind]]) ? r[p[kind]] : "";
      }
      // The date (UTC) of the scan that produced the stored scores. A page that has never
      // been scanned keeps the data file's date, which is usually "".
      u[p.measured] = Number.isInteger(stored.performance) && stored.measured
        ? String(stored.measured).slice(0, 10)
        : String(r[p.measured] ?? "");
    }
    return { ...u, ...scoreRecord({ ...r, ...u }, criteria) };
  });

  // Quote text, so a date stays text instead of being read back as a timestamp.
  const yamlValue = value => typeof value === "string" ? `'${value.replace(/'/g, "''")}'` : value;
  // Records start with a line that is just "-"; fields are indented beneath it. Each
  // record's points lines that aren't in the file yet go after its last field.
  const out = [];
  let record = -1, indent = "    ", written = new Set();
  const finishRecord = () => {
    if (record < 0) return;
    for (const [field, value] of Object.entries(updates[record])) {
      if (!written.has(field)) out.push(`${indent}${field}: ${yamlValue(value)}`);
    }
  };
  const lines = text.split("\n");
  const end = lines.length && lines[lines.length - 1] === "" ? lines.length - 1 : lines.length;
  lines.slice(0, end).forEach(line => {
    if (/^-\s*$/.test(line)) { finishRecord(); record++; written = new Set(); out.push(line); return; }
    const m = line.match(/^(\s+)('([^']*)'|[^:'\s][^:]*):(\s*)(.*)$/);
    if (!m || record < 0) { out.push(line); return; }
    indent = m[1];
    const field = m[3] ?? m[2];
    if (!(field in updates[record])) { out.push(line); return; }
    written.add(field);
    out.push(`${m[1]}${m[2]}:${m[4] || " "}${yamlValue(updates[record][field])}`);
  });
  finishRecord();
  const outText = out.join("\n") + (end < lines.length ? "\n" : "");

  // Make sure every update landed and nothing else changed.
  const check = yaml.load(outText);
  check.forEach((r, i) => {
    for (const [f, v] of Object.entries(updates[i])) {
      if (r[f] !== v) throw new Error(`${r.Government}: could not set "${f}" to ${v}.`);
    }
    for (const f of Object.keys(data[i])) {
      if (!(f in updates[i]) && JSON.stringify(r[f]) !== JSON.stringify(data[i][f])) throw new Error(`${r.Government}: "${f}" changed unexpectedly.`);
    }
  });

  return outText;
}

// The scan log to publish, keyed by page URL: for each notices list and sample posting
// page in the data file that has been scanned,
//   measured: the date of the latest successful scan
//   recent: the weekly scans its published scores are the median of, as
//     { performance, accessibility, measured }
//   ended: "sign-in" or "bot check" if the last scan ended on one, so its scores don't
//     count, with finalUrl, where it ended; otherwise null
//   failed: { date, error } if the latest attempt failed after the last good scan,
//     otherwise null
//   accessibility and performance: the latest scan's checks, if it has any and its
//     scores count.
// data is the data file's records; pages is the "pages" part of the scores file.
function checksFile(data, pages, generated) {
  const day = s => String(s || "").slice(0, 10);
  const out = {};
  for (const r of data) {
    for (const p of PAGES) {
      const url = String(r[p.url] ?? "").trim();
      const stored = pages[url];
      if (!isUrl(url) || out[url] || !stored || !(Number.isInteger(stored.performance) || stored.error)) continue;
      const ended = endedOnSignIn(url, stored) ? "sign-in" : endedOnBotCheck(url, stored) ? "bot check" : null;
      const failed = stored.error && String(stored.checked || "") > String(stored.measured || "")
        ? { date: day(stored.checked), error: String(stored.error).slice(0, 200) } : null;
      out[url] = {
        measured: day(stored.measured),
        recent: (stored.recent || []).map(s => ({ performance: s.performance, accessibility: s.accessibility, measured: day(s.measured) })),
        ended, ...(ended ? { finalUrl: stored.finalUrl } : {}),
        failed,
        ...(stored.checks && !ended ? stored.checks : {}),
      };
    }
  }
  return { generated, pages: out };
}

function apply(scoresFile) {
  const { pages } = loadScores(scoresFile);
  const criteria = CRITERIA;
  const text = fs.readFileSync(DATA_FILE, "utf8");
  fs.writeFileSync(DATA_FILE, applyScores(text, pages, criteria));
  const checks = checksFile(yaml.load(text), pages, new Date().toISOString());
  writeJson(CHECKS_FILE, checks);
  console.log(`Wrote the Lighthouse scan log for ${Object.keys(checks.pages).length} pages to ${path.basename(CHECKS_FILE)}.`);
  const records = yaml.load(text).length;
  const scored = new Set(Object.entries(pages).filter(([, p]) => Number.isInteger(p.performance)).map(([u]) => u));
  const missing = dataUrls().filter(u => !scored.has(u));
  const signIn = dataUrls().filter(u => endedOnSignIn(u, pages[u]));
  console.log(`Wrote Lighthouse scores for ${records} records.`);
  if (missing.length) console.log(`${missing.length} pages have no Lighthouse scan yet and kept the scores in the data file:\n${missing.map(u => `- ${u}`).join("\n")}`);
  if (signIn.length) console.log(`${signIn.length} pages ended on a sign-in page in their last scan, so they show as not tested:\n${signIn.map(u => `- ${u} (${pages[u].finalUrl})`).join("\n")}`);
  const botCheck = dataUrls().filter(u => endedOnBotCheck(u, pages[u]));
  if (botCheck.length) console.log(`${botCheck.length} pages ended on a bot check in their last scan, so they show as not tested:\n${botCheck.map(u => `- ${u} (${pages[u].finalUrl})`).join("\n")}`);
}

// Why each scanned page got its scores, as Markdown lines for the run summary: the
// measurements behind its performance score, and the accessibility checks it failed,
// each linked to Lighthouse's explanation. Pages that couldn't be scanned are left out.
function reportDetails(results) {
  const named = c => c.url ? `[${c.title}](${c.url})` : c.title;
  return Object.entries(results).filter(([, r]) => !r.error && r.checks).flatMap(([url, r]) => {
    const performance = r.checks.performance || [];
    const accessibility = r.checks.accessibility || [];
    return [
      `### ${url}`,
      "",
      performance.length ? `Performance measurements: ${performance.map(m => `${named(m)} ${m.value}`).join(", ")}.` : "No performance measurements.",
      "",
      accessibility.length ? `Failed accessibility checks: ${accessibility.map(named).join("; ")}.` : "No failed accessibility checks.",
      "",
    ];
  });
}

// Reports scan results for the landscape's own pages: prints each page's scores, adds a
// table to the GitHub Actions run summary, with why each page got its scores, and warns
// about any score below 90, the score this landscape counts as good. It never fails, so
// it can't hold anything up.
function report(resultsFile) {
  const results = readJson(resultsFile, {});
  const warn = msg => {
    console.log(msg);
    if (process.env.GITHUB_ACTIONS) console.log(`::warning::${msg}`);
  };
  const rows = Object.entries(results).map(([url, r]) => {
    if (r.error) {
      // The scan step has already warned about this.
      console.log(`${url}: could not be scanned. ${r.error}`);
      return `| ${url} | Not tested | Not tested |`;
    }
    console.log(`${url}: performance ${r.performance}, accessibility ${r.accessibility}`);
    for (const m of r.checks?.performance || []) console.log(`  ${m.title}: ${m.value}`);
    for (const c of r.checks?.accessibility || []) console.log(`  Failed: ${c.title}`);
    for (const kind of ["performance", "accessibility"]) {
      if (r[kind] < 90) warn(`${url} scored ${r[kind]} for Lighthouse ${kind}, below 90.`);
    }
    return `| ${url} | ${r.performance} | ${r.accessibility} |`;
  });
  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, [
      "## Lighthouse scores for this site",
      "",
      "Desktop settings, median of three runs. 90 or more counts as good.",
      "",
      "| Page | Performance | Accessibility |",
      "|---|---|---|",
      ...rows,
      "",
      ...reportDetails(results),
    ].join("\n"));
  }
}

if (require.main === module) {
  const [cmd, file, ...rest] = process.argv.slice(2);
  const steps = { plan, scan, merge, apply, report };
  if (!steps[cmd] || !file) {
    console.error("Usage: node scripts/lighthouse.js plan|scan|merge|apply|report <file> [...]");
    process.exit(2);
  }
  steps[cmd](file, rest);
}
module.exports = { applyScores, merge, median, weekStart, checksFromReport, medianChecks, checksFile, reportDetails };
