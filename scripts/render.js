// Writes the pages' HTML when the site is built: the landscape page's map, summary
// figures, filters and list of sites, and each government's details for its own page.
// scripts/build-pages.js puts them into index.html and the government pages, so every
// page works without JavaScript. The landscape page's optional script,
// assets/js/filters.js, only adds search, filters, sorting and a filtered CSV download.
//
// The logic that doesn't write HTML, such as filtering, sorting, the summary figures and
// the map's colors, is in assets/js/page-logic.js, which filters.js shares.

const pageLogic = require("../assets/js/page-logic.js");
const { CRITERIA } = require("../assets/js/metrics.js");
const { MAP_HEX } = require("../assets/js/map-layout.js");
const { LIGHTHOUSE_NEEDS } = require("../assets/js/scoring.js");

const REPO = "https://github.com/usdigitalresponse/procurement-software-landscape";
const GROUPS = { general: "General", notice: "Notices list", posting: "Individual posting" };
const LIGHTHOUSE = new Set(Object.keys(LIGHTHOUSE_NEEDS));
const { MAP_TOTAL } = pageLogic;

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const isUrl = v => /^https?:\/\//i.test(String(v || "").trim());
const groupMax = g => CRITERIA.filter(c => c.group === g).reduce((a, c) => a + c.max, 0);
// A link that opens in a new tab. text is HTML.
const newTab = (url, text) => `<a href="${esc(url)}" target="_blank" rel="noopener">${text}<span class="sr-only"> (opens in a new tab)</span></a>`;
const extLink = u => newTab(u, esc(u));
// A metric's label, linked to its definition. root is the path from the page to the
// site's root: "" on the landscape, "../" on a government's page.
const critLink = (c, root) => `<a href="${root}Scoring-Metrics.html#${c.anchor}" title="How this is scored">${esc(c.label)}</a>`;
// The correction form (.github/ISSUE_TEMPLATE/correction.yml), with the government filled in.
const correctionUrl = state => `${REPO}/issues/new?` + new URLSearchParams({ template: "correction.yml", title: `Correction: ${state}`, government: state });
const brokenLinksUrl = state => `${REPO}/issues?q=` + encodeURIComponent(`is:issue label:"broken links" in:title "Broken links: ${state}"`);
// Note text, escaped, with any bare URLs in it turned into links. Punctuation that ends
// a sentence stays out of the link; see noteParts in assets/js/page-logic.js.
const linkify = s => pageLogic.noteParts(s).map(p => p.url ? extLink(p.url) : esc(p.text)).join("");
// The page's folder name: the Abbreviation in lowercase, such as "tx".
const slug = abbr => String(abbr ?? "").trim().toLowerCase();

// A score and its bar. The bar is an SVG whose filled part's width is the score's share
// of max, since the Content-Security-Policy blocks style attributes. Its color comes
// from its class.
function scoreCell(v, max) {
  const pct = max ? Math.round((v / max) * 1000) / 10 : 0;
  const band = pct >= 75 ? "good" : pct >= 50 ? "mid" : "bad";
  return `<div class="score"><span>${v}<span class="sr-only"> of ${max}</span></span>` +
    `<svg class="bar" viewBox="0 0 100 1" preserveAspectRatio="none" aria-hidden="true" focusable="false"><rect width="100" height="1"/><rect class="${band}" width="${pct}" height="1"/></svg></div>`;
}

// An answer as a colored pill. lighthouse is true for a Lighthouse score, which is a
// whole number, or "" when the page hasn't been tested.
function answerPill(val, pts, max, lighthouse) {
  const v = String(val ?? "").trim();
  if (lighthouse) {
    return Number.isInteger(val)
      ? `<span class="pill ${pts >= max ? "yes" : pts > 0 ? "part" : "no"}">${val}/100</span>`
      : `<span class="pill na">Not tested</span>`;
  }
  const cls = /^yes$/i.test(v) ? "yes" : /^n\/a$/i.test(v) ? "na" : /^no$/i.test(v) || !v ? "no" : "part";
  return `<span class="pill ${cls}">${esc(v || "—")}</span>`;
}

// Dates in the data are 'YYYY-MM-DD', or "" when not recorded.
const fmtDate = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""))
  ? new Date(s + "T00:00:00Z").toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" })
  : "";
const LIGHTHOUSE_PAGES = [
  { label: "Notices list", measured: "Lighthouse measured, notices list", scores: ["N4", "N5"] },
  { label: "Posting page", measured: "Lighthouse measured, posting page", scores: ["P7", "P8"] },
];
const CLOSED_POSTINGS = { Yes: "Stay public", No: "Taken down, or need a sign-in to view" };
const row = (label, value) => `<dt>${label}</dt><dd>${value}</dd>`;

// A government's details, on its own page: its scores, then lists of labels and values
// for its links, system and dates, and a table of its Lighthouse scores.

// One section of the record's scores (g: "general", "notice" or "posting"): each metric's
// answer and points, under a heading (h).
function groupHtml(d, g, root, h) {
  const items = CRITERIA.filter(c => c.group === g).map(c => {
    const pts = d.points[c.key];
    return `<li><span>${critLink(c, root)}</span><span>${answerPill(d.raw[c.field], pts, c.max, LIGHTHOUSE.has(c.key))} <strong>${pts}</strong>/${c.max}</span></li>`;
  }).join("");
  return `<${h}>${GROUPS[g]} <small>${d[g + "Score"]} / ${groupMax(g)} pts</small></${h}><ul class="crit">${items}</ul>`;
}

function linksList(r) {
  const link = v => isUrl(v) ? extLink(String(v).trim()) : "None";
  return `<dl class="links">` +
    row("Public site", link(r["Public site URL"])) +
    row("Notices list", link(r["Notices list URL"])) +
    row("Sample posting", link(r["Sample posting URL"])) +
    row("Broken link reports", newTab(brokenLinksUrl(r.Government), "On GitHub")) +
    `</dl>`;
}

function systemList(d) {
  return `<dl class="links">` +
    row("System", esc(d.name || "—")) +
    row("Type", esc(d.type || "—")) +
    row("Vendor", esc(d.vendor || "—")) +
    row("Closed postings", CLOSED_POSTINGS[d.raw["Closed postings stay public"]] || "Not checked yet") +
    `</dl>`;
}

// When the answers were checked, each page was scanned, and the sample posting closes.
// now is when the site is built, which happens at least weekly. The closing date's label
// doesn't say whether it has passed, since the page can be up to a week old.
function datesList(r, now) {
  const checked = String(r["Answers checked"] || "");
  const closes = String(r["Sample posting closes"] || "");
  return `<dl class="links">` +
    row("Answers checked", (fmtDate(checked) || "Not recorded") + (pageLogic.answersOld(checked, now) ? ", over a year ago, so some answers may be out of date" : "")) +
    LIGHTHOUSE_PAGES.map(p => row(`${p.label} last scanned`, fmtDate(r[p.measured]) || "Not recorded")).join("") +
    (fmtDate(closes) && isUrl(r["Sample posting URL"]) ? row("Sample posting closing date", fmtDate(closes)) : "") +
    `</dl>`;
}

// Each Lighthouse score and the weekly scans it's the median of, then what each page's
// latest scan found, under a heading (h) for each page. checks is the "pages" part of
// lighthouse-checks.json, which scripts/lighthouse.js writes when the site is built.
function lighthouseHtml(r, checks, h) {
  const scans = pageLogic.lighthouseChecks(r, checks);
  const field = key => CRITERIA.find(c => c.key === key).field;
  const checkLink = x => x.url && isUrl(x.url) ? newTab(x.url, esc(x.title)) : esc(x.title);
  const table = `<table class="lh-table"><thead><tr><th scope="col">Page</th><th scope="col">Metric</th><th scope="col">Score</th><th scope="col">Weekly scans</th></tr></thead><tbody>${
    LIGHTHOUSE_PAGES.flatMap(p => {
      const recent = scans.find(s => s.label === p.label)?.recent || [];
      return [["performance", "Performance", p.scores[0]], ["accessibility", "Accessibility", p.scores[1]]].map(([kind, metric, key]) => {
        const score = r[field(key)];
        return `<tr><th scope="row">${p.label}</th><td>${metric}</td><td>${Number.isInteger(score) ? score : "Not tested"}</td><td>${recent.length ? recent.map(s => esc(s[kind])).join(", ") : "—"}</td></tr>`;
      });
    }).join("")}</tbody></table>`;
  const found = scans.map(s => {
    const rows = [
      s.ended ? row("Latest scan", `Ended on a ${s.ended === "sign-in" ? "sign-in page" : "bot check"}, so its scores don't count`) : "",
      s.failed ? row("Latest scan", `Failed (${esc(s.failed.error)}), so the page keeps its last good scores`) : "",
      s.accessibility ? row("Accessibility checks failed", s.accessibility.length ? `<ul>${s.accessibility.map(a => `<li>${checkLink(a)}</li>`).join("")}</ul>` : "None") : "",
      s.performance?.length ? row("Performance measurements", `<ul>${s.performance.map(m => `<li>${checkLink(m)}: ${esc(m.value)}</li>`).join("")}</ul>`) : "",
    ].join("");
    return rows ? `<${h}>${s.label}</${h}><dl class="links">${rows}</dl>` : "";
  }).join("");
  return table + found;
}

const notesHtml = d => d.notes.map(n => `<div class="note">${linkify(n)}</div>`).join("");

// A government's details, for its own page, such as tx/. d is a row from rowsFrom. The
// page's heading already has its name, rank and score.
function governmentDetail(d, { checks = {}, now = new Date() } = {}) {
  const r = d.raw;
  const card = g => `<div class="gov-group">${groupHtml(d, g, "../", "h3")}</div>`;
  return `<section><h2>Scores</h2>` +
    `<div class="gov-groups"><div>${card("general")}${card("notice")}</div><div>${card("posting")}</div></div>` +
    `${notesHtml(d)}</section>` +
    `<section><h2>Links</h2>${linksList(r)}</section>` +
    `<section><h2>System</h2>${systemList(d)}</section>` +
    `<section><h2>Dates</h2>${datesList(r, now)}</section>` +
    `<section><h2>Lighthouse</h2>${lighthouseHtml(r, checks, "h3")}</section>` +
    `<p class="report"><a href="${esc(correctionUrl(d.state))}">Report a correction for ${esc(d.state)}</a></p>`;
}

// The landscape page.

// data.json's governments as rows of the page, in rank order (ties alphabetically), with
// their ranks, split into the ranked governments and the benchmark sites.
function rowsFrom(governments) {
  const all = governments.map(g => ({ ...pageLogic.normalize(pageLogic.fromExport(g, CRITERIA), CRITERIA), rank: g.Rank ?? null }))
    .filter(d => d.state)
    .sort(pageLogic.compareRows({ key: "total", dir: -1 }));
  return { rows: all.filter(d => !d.benchmark), benchmarks: all.filter(d => d.benchmark) };
}

// A row of the list of sites. Its data attributes are what assets/js/filters.js searches,
// filters and sorts by: full lists the metrics the government earns full points on.
function tableRow(d) {
  const full = CRITERIA.filter(c => d.points[c.key] >= c.max).map(c => c.key).join(" ");
  const data = { state: d.state, name: d.name, vendor: d.vendor, type: d.type, rank: d.rank ?? "", total: d.total,
    general: d.generalScore, notice: d.noticeScore, posting: d.postingScore, full };
  const attrs = Object.entries(data).map(([k, v]) => ` data-${k}="${esc(v)}"`).join("");
  const name = /^[a-z]{2}$/.test(slug(d.abbr)) ? `<a class="state-link" href="${slug(d.abbr)}/">${esc(d.state)}</a>` : esc(d.state);
  return `<tr${attrs}>` +
    `<td class="num">${d.benchmark ? `<span aria-hidden="true">—</span><span class="sr-only">Not ranked</span>` : d.rank}</td>` +
    `<td>${name}</td>` +
    `<td class="hide-sm">${esc(d.name || "—")}</td>` +
    `<td class="hide-sm">${esc(d.vendor)}</td>` +
    `<td class="num hide-sm">${d.generalScore}/${groupMax("general")}</td>` +
    `<td class="num hide-sm">${d.noticeScore}/${groupMax("notice")}</td>` +
    `<td class="num hide-sm">${d.postingScore}/${groupMax("posting")}</td>` +
    `<td class="num">${scoreCell(d.total, 100)}</td></tr>`;
}

// The summary figures for the ranked rows.
function statsHtml(rows) {
  const s = pageLogic.summary(rows);
  return [
    [s.count, "Sites reviewed"],
    [s.average.toFixed(1), "Average score"],
    [s.median, "Median score"],
    [s.top, `Top score (${s.leaders.map(esc).join(", ")})`],
  ].map(([v, l]) => `<div class="stat"><div class="v">${v}</div><div class="l">${l}</div></div>`).join("");
}

// The map's choices: the total score, then each metric.
const MAP_CHOICES = [MAP_TOTAL, ...CRITERIA];
const LEGEND_ORDER = ["yes", "part", "no", "na"];

// The radio buttons that choose what the map is colored by, grouped like the scoring
// metrics. CSS shows the matching map (see .map-layout in assets/css/landscape.css), so
// they work without JavaScript.
function mapControls() {
  const choice = c => `<label><input type="radio" name="map" value="${c.key}" id="map-pick-${c.key}"${c === MAP_TOTAL ? " checked" : ""}><span>${esc(c.label)}</span></label>`;
  return `<fieldset class="map-controls"><legend class="sr-only">Color the map by</legend>` +
    `<section><h3>Overall</h3><div>${choice(MAP_TOTAL)}</div></section>` +
    Object.keys(GROUPS).map(g => `<section><h3>${GROUPS[g]}</h3><div>${CRITERIA.filter(c => c.group === g).map(choice).join("")}</div></section>`).join("") +
    `</fieldset>`;
}

// One map for each choice: an equal circle per government on a hex grid, colored by its
// answer, linking to its page, with a legend that counts each answer. Only the chosen
// map is shown. Each government's position is in assets/js/map-layout.js, as [x, row].
const HEX_ROW = Math.sqrt(3) / 2;  // row spacing that makes every neighbor equidistant
function mapViews(rows) {
  const tiles = Object.values(MAP_HEX);
  const minX = Math.min(...tiles.map(t => t[0])), maxX = Math.max(...tiles.map(t => t[0]));
  const maxRow = Math.max(...tiles.map(t => t[1]));
  const f = v => Math.round(v * 1000) / 1000;
  const placed = rows.filter(d => MAP_HEX[d.abbr]);
  return MAP_CHOICES.map(c => {
    const counts = new Map();  // color class: [legend text, count]
    const dots = placed.map(d => {
      const [x, r] = MAP_HEX[d.abbr];
      const cx = f(x - minX + .5), cy = f(r * HEX_ROW + .5);
      const [cls, text, spoken = text] = pageLogic.mapAnswer(d, c);
      counts.set(cls, [text, (counts.get(cls)?.[1] || 0) + 1]);
      const label = c === MAP_TOTAL ? `${d.state}, ${spoken}` : `${d.state}, ${c.label}: ${spoken}`;
      return `<a href="${slug(d.abbr)}/" class="${cls}" data-state="${esc(d.state)}" aria-label="${esc(label)}">` +
        `<title>${esc(label)}</title><circle cx="${cx}" cy="${cy}" r=".46"/><text x="${cx}" y="${cy}" aria-hidden="true">${esc(d.abbr)}</text></a>`;
    }).join("");
    const heading = c === MAP_TOTAL ? c.label : `${esc(GROUPS[c.group])}: ${critLink(c, "")}`;
    const legend = [...counts].sort((a, b) => LEGEND_ORDER.indexOf(a[0]) - LEGEND_ORDER.indexOf(b[0]))
      .map(([cls, [text, n]]) => `<span data-cls="${cls}"><span class="swatch ${cls}" aria-hidden="true"></span>${text} (<span class="n">${n}</span>)</span>`).join("");
    return `<div class="map-view" id="map-view-${c.key}">` +
      `<div class="map"><svg viewBox="0 0 ${f(maxX - minX + 1)} ${f(maxRow * HEX_ROW + 1)}" role="group" aria-label="Map of the governments, colored by ${esc(c.label)}">${dots}</svg></div>` +
      `<div class="map-legend"><strong>${heading}</strong>${legend}<span class="map-showing" hidden></span></div></div>`;
  }).join("");
}

// The filters' choices, for assets/js/filters.js: each system type and vendor (a record
// can list several, separated by commas and semicolons), and a Yes and No box for each
// metric.
function filterLists(rows) {
  const checks = values => [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b))
    .map(v => `<label><input type="checkbox" value="${esc(v)}"> ${esc(v)}</label>`).join("");
  const box = (c, v) => `<input type="checkbox" data-key="${c.key}" value="${v}" aria-label="${esc(GROUPS[c.group])}, ${esc(c.label)}: ${v === "yes" ? "Yes" : "No"}">`;
  return {
    types: checks(rows.flatMap(d => d.type.split(/,\s*/))),
    vendors: checks(rows.flatMap(d => d.vendor.split(/;\s*/))),
    metrics: Object.keys(GROUPS).map(g =>
      `<fieldset><legend>${GROUPS[g]}</legend>` +
      CRITERIA.filter(c => c.group === g).map(c =>
        `<div class="metric-row"><span>${esc(c.label)}${LIGHTHOUSE.has(c.key) ? " (90+)" : ""}</span>${box(c, "yes")}${box(c, "no")}</div>`).join("") +
      `</fieldset>`).join(""),
  };
}

// The table of metrics in "How sites are scored".
function methodHtml() {
  return `<table><thead><tr><th>Section</th><th>Metric</th><th class="num">Max points</th></tr></thead><tbody>` +
    CRITERIA.map(c => `<tr><td>${GROUPS[c.group]}</td><td>${critLink(c, "")}</td><td class="num">${c.max}</td></tr>`).join("") +
    `<tr><th colspan="2">Total</th><th class="num">${CRITERIA.reduce((a, c) => a + c.max, 0)}</th></tr></tbody></table>` +
    `<p>Lighthouse metrics earn points on a sliding scale based on the page's Lighthouse score. See the <a href="Scoring-Metrics.html">full scoring metrics</a> for what each metric means and why it matters.</p>`;
}

// When the data was published, as ", last updated December 23, 2026", or "".
function updatedText(generated) {
  const date = new Date(generated || "");
  return isNaN(date) ? "" : `, last updated ${date.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" })}`;
}

// Each part of the landscape page, keyed by the name of its <!-- build: name --> marker
// in index.html. json is data.json's contents.
function landscapeParts(json) {
  const { rows, benchmarks } = rowsFrom(json.governments || []);
  const lists = filterLists(rows);
  return {
    "map-controls": mapControls(),
    "map-views": mapViews(rows),
    stats: statsHtml(rows),
    benchmarks: benchmarks.map(tableRow).join(""),
    "type-list": lists.types,
    "vendor-list": lists.vendors,
    "metric-list": lists.metrics,
    count: `Showing all ${rows.length} sites`,
    sites: rows.map(tableRow).join(""),
    method: methodHtml(),
    updated: updatedText(json.generated),
  };
}

module.exports = { esc, slug, scoreCell, answerPill, rowsFrom, tableRow, statsHtml, mapControls, mapViews, filterLists, methodHtml, updatedText, landscapeParts, governmentDetail, MAP_CHOICES };
