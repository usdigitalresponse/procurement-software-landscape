// The landscape page's script: it loads the data, scores it, and draws the map, the
// summary figures, and the list of sites. On a government's page, such as tx/, it shows
// only that government's details instead. index.html and the government pages load it
// last, after the files it uses (scoring.js, export.js, page-logic.js, metrics.js, and
// map-layout.js).
// Logic that doesn't touch the page belongs in assets/js/page-logic.js, where the tests
// can check it.

// The site's root, found from this script's own URL (assets/js/page.js), so the files
// below load from the same place on the landscape and on a government's page.
const ROOT = new URL("../../", document.currentScript.src).href;
// On a government's page, its code, such as "tx", from the page's #government section.
const GOVERNMENT = document.getElementById("government")?.dataset.code || "";

// The data, as the build publishes it: data.json, written by scripts/export-data.js.
const DATA_URL = ROOT + "data.json";
// The data file itself, for a local preview, where no build has written data.json. Read
// with js-yaml, which is loaded only then. scripts/version-assets.js doesn't version this
// URL, since it isn't in a <script> tag, but the published site never loads it.
const YAML_URL = ROOT + "Procurement-Software-Landscape.yaml";
const YAML_LIB = ROOT + "assets/js/js-yaml.min.js";

// The metrics, from assets/js/metrics.js. Each answer field in the YAML earns points,
// worked out by assets/js/scoring.js under the points field name (key): G = General,
// N = Notices list, P = Individual posting.
const { CRITERIA } = metrics;
const METRICS_URL = ROOT + "Scoring-Metrics.html";
// The correction form (.github/ISSUE_TEMPLATE/correction.yml), with the government filled in.
const correctionUrl = state => "https://github.com/usdigitalresponse/procurement-software-landscape/issues/new?" +
  new URLSearchParams({ template: "correction.yml", title: `Correction: ${state}`, government: state });
const critLink = c => `<a href="${METRICS_URL}#${c.anchor}" title="How this is scored">${c.label}</a>`;
const GROUPS = { general: "General", notice: "Notices list", posting: "Individual posting" };
const groupMax = g => CRITERIA.filter(c => c.group === g).reduce((a, c) => a + c.max, 0);

const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const isUrl = v => /^https?:\/\//i.test(String(v || "").trim());
const extLink = u => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(u)}<span class="sr-only"> (opens in a new tab)</span></a>`;
// Escape note text, then turn any bare URLs in it into links.
const linkify = s => esc(s).replace(/https?:\/\/[^\s<]+/g, u => extLink(u.replace(/&amp;/g, "&")));

let rows = [];        // ranked sites
let benchmarks = [];  // shown separately, not ranked
// Why each page got its Lighthouse scores: the "pages" part of lighthouse-checks.json,
// which scripts/lighthouse.js writes when the site is built, keyed by page URL.
const CHECKS_URL = ROOT + "lighthouse-checks.json";
let lighthouseCheckPages = {};
// Whether the government pages exist: only on the published site, not in a local preview,
// where the data comes from the data file instead of data.json.
let governmentPages = true;
let sort = { key: "total", dir: -1 };
const open = new Set();

// The logic that doesn't touch the page (rows, filters, sorting, summary figures, map
// colors, and the page address) is in assets/js/page-logic.js, where it's tested.
const normalize = r => pageLogic.normalize(r, CRITERIA);

// A score and its bar. The bar's color comes from its class; its width is set by sizeBars
// once it's on the page, since the Content-Security-Policy blocks style attributes in HTML.
function scoreCell(v, max) {
  const pct = max ? (v / max) * 100 : 0;
  const band = pct >= 75 ? "good" : pct >= 50 ? "mid" : "bad";
  return `<div class="score"><span>${v}<span class="sr-only"> of ${max}</span></span>` +
    `<span class="bar" aria-hidden="true"><span class="${band}" data-pct="${pct}"></span></span></div>`;
}
const sizeBars = root => root.querySelectorAll(".bar > span[data-pct]").forEach(s => { s.style.width = s.dataset.pct + "%"; });

// lighthouse is true for a Lighthouse score, which is a whole number, or "" when the page
// hasn't been tested.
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

// Dates in the data file are 'YYYY-MM-DD', or "" when not recorded.
const fmtDate = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""))
  ? new Date(s + "T00:00:00Z").toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" })
  : "";
const LIGHTHOUSE_PAGES = [
  { label: "Notices list", measured: "Lighthouse measured, notices list", scores: ["N4", "N5"] },
  { label: "Posting page", measured: "Lighthouse measured, posting page", scores: ["P7", "P8"] },
];

// When the record's two kinds of answers were last checked, and what each date covers:
// the yes-or-no answers are checked by a person, and the Lighthouse scores automatically.
function datesHtml(r) {
  const manual = CRITERIA.filter(c => !LIGHTHOUSE.has(c.key));
  const lighthouse = LIGHTHOUSE_PAGES.map(p => {
    const date = fmtDate(r[p.measured]);
    const scored = p.scores.some(k => Number.isInteger(r[CRITERIA.find(c => c.key === k).field]));
    return `${p.label}: ${date ? date : scored ? "earlier manual test, date not recorded" : "not tested"}`;
  }).join("<br>");
  // Answers checked over a year ago may be out of date (the data check warns about them too).
  const checked = String(r["Answers checked"] || "");
  const old = pageLogic.answersOld(checked);
  return `<h3>Dates</h3><dl class="links dates">
    <dt>Answers checked</dt><dd>${fmtDate(checked) || "Not recorded"}${old ? " (over a year ago, so some answers may be out of date)" : ""}
      <span class="hint">When a person last checked the ${manual.length} yes-or-no answers, worth ${manual.reduce((a, c) => a + c.max, 0)} points. They aren't rechecked automatically.</span></dd>
    <dt>Lighthouse scores measured</dt><dd>${lighthouse}
      <span class="hint">Measured automatically each week when the page can be scanned.</span></dd>
  </dl>`;
}

// When the sample posting closes, if recorded, after its link. A closed one has usually
// stopped working, so it says so.
function postingClosesHtml(r) {
  const closes = String(r["Sample posting closes"] || "");
  if (!fmtDate(closes) || !isUrl(r["Sample posting URL"])) return "";
  if (pageLogic.postingClosed(closes)) {
    const stays = r["Closed postings stay public"] === "Yes";
    return `<dd class="hint">Closed on ${fmtDate(closes)}${stays ? "" : ", so the link may no longer work"}.</dd>`;
  }
  return `<dd class="hint">Open until ${fmtDate(closes)}.</dd>`;
}
const CLOSED_POSTINGS = { Yes: "Stay public", No: "Taken down, or need a sign-in to view" };

// How each of the record's pages got its Lighthouse scores, from lighthouse-checks.json:
// the weekly scans its scores are the median of, why a scan didn't count or failed, and
// the latest scan's failed accessibility checks and performance measurements. Ends with a
// link to the government's broken-link reports. Shows nothing until the file has loaded,
// or if it isn't there (a local preview).
const ENDED = {
  "sign-in": "ended on a sign-in page, so its scores don't count. This usually means the sample posting has closed.",
  "bot check": "ended on a bot check, such as a CAPTCHA, so its scores don't count.",
};
const brokenLinksUrl = state => "https://github.com/usdigitalresponse/procurement-software-landscape/issues?q=" +
  encodeURIComponent(`is:issue label:"broken links" in:title "Broken links: ${state}"`);

function checksHtml(r) {
  const pages = pageLogic.lighthouseChecks(r, lighthouseCheckPages);
  if (!pages.length) return "";
  const link = x => x.url && isUrl(x.url)
    ? `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.title)}<span class="sr-only"> (opens in a new tab)</span></a>`
    : esc(x.title);
  return `<h3>Lighthouse scans</h3>` + pages.map(p => `<div class="checks">
      <h4>${p.label}${fmtDate(p.measured) ? `, scanned ${fmtDate(p.measured)}` : ""}</h4>
      ${p.recent.length ? `<p><strong>Weekly scans behind the scores:</strong></p><ul>${p.recent.map(s => `<li>${fmtDate(s.measured) || "Earlier"}: performance ${esc(s.performance)}, accessibility ${esc(s.accessibility)}</li>`).join("")}</ul>` : ""}
      ${p.ended ? `<p>The last scan ${ENDED[p.ended] || "didn't count."}${p.finalUrl ? ` It ended on ${extLink(p.finalUrl)}.` : ""}</p>` : ""}
      ${p.failed ? `<p>The scan on ${fmtDate(p.failed.date) || esc(p.failed.date)} failed (${esc(p.failed.error)}), so the page keeps its last good scores.</p>` : ""}
      ${p.accessibility ? `<p><strong>Accessibility checks failed:</strong>${p.accessibility.length ? "" : " none"}</p>
      ${p.accessibility.length ? `<ul>${p.accessibility.map(a => `<li>${link(a)}</li>`).join("")}</ul>` : ""}` : ""}
      ${p.performance?.length ? `<p><strong>Performance measurements:</strong></p><ul>${p.performance.map(m => `<li>${link(m)}: ${esc(m.value)}</li>`).join("")}</ul>` : ""}
    </div>`).join("") +
    `<p class="checks-hint">Each score is the median of the weekly scans. The checks and measurements are from the latest scan, so its scores can differ a little. Lighthouse's automated checks find only some accessibility problems. <a href="${esc(brokenLinksUrl(r.Government))}" target="_blank" rel="noopener">Broken link reports for ${esc(r.Government)}<span class="sr-only"> (opens in a new tab)</span></a></p>`;
}

function detail(d) {
  const r = d.raw;
  const linkRow = (label, v) => `<dt>${label}</dt><dd>${isUrl(v) ? extLink(String(v).trim()) : esc(v || "N/A")}</dd>`;
  const section = g => {
    const items = CRITERIA.filter(c => c.group === g).map(c => {
      const pts = d.points[c.key];
      return `<li><span>${critLink(c)}</span><span>${answerPill(r[c.field], pts, c.max, LIGHTHOUSE.has(c.key))} <strong>${pts}</strong>/${c.max}</span></li>`;
    }).join("");
    return `<h3>${GROUPS[g]} <small>${d[g + "Score"]} / ${groupMax(g)} pts</small></h3><ul class="crit">${items}</ul>`;
  };
  // General is short, so it shares a column with the notices list.
  const groups = `<div>${section("general")}${section("notice")}</div><div>${section("posting")}</div>`;
  return `<div class="detail-grid">
    <div><p class="system"><strong>Government:</strong> ${esc(d.state)}<br><strong>Total:</strong> ${d.total} / 100 pts<br><strong>System:</strong> ${esc(d.name || "—")}<br><strong>Type:</strong> ${esc(d.type || "—")}<br><strong>Vendor:</strong> ${esc(d.vendor || "—")}</p>
    <h3>Links</h3><dl class="links">
      ${linkRow("Public site", r["Public site URL"])}
      ${linkRow("Notices list", r["Notices list URL"])}
      ${linkRow("Sample posting", r["Sample posting URL"])}${postingClosesHtml(r)}
      <dt>Closed postings</dt><dd>${CLOSED_POSTINGS[r["Closed postings stay public"]] || "Not checked yet"}
        <span class="hint">Whether a posting's page stays public after it closes. Not scored yet.</span></dd>
    </dl>
    ${datesHtml(r)}
    ${checksHtml(r)}
    ${d.notes.map(n => `<div class="note">${linkify(n)}</div>`).join("")}
    ${governmentPages && !GOVERNMENT && /^[A-Za-z]{2}$/.test(d.abbr) ? `<p class="report"><a href="${esc(ROOT + d.abbr.toLowerCase() + "/")}">Open the page for ${esc(d.state)}</a>, to share or bookmark</p>` : ""}
    <p class="report"><a href="${esc(correctionUrl(d.state))}">Report a correction for ${esc(d.state)}</a></p>
    </div>${groups}</div>`;
}

// The filters as set on the page.
const currentFilters = () => ({ q: $("#q").value, types: checkedValues("type-list"), vendors: checkedValues("vendor-list"), metrics: checkedMetrics() });

function filtered() {
  const filters = currentFilters();
  return rows.filter(d => pageLogic.matches(d, filters));
}

const checkedValues = id => [...document.querySelectorAll(`#${id} input:checked`)].map(i => i.value);

function fillChecks(id, values) {
  $("#" + id).innerHTML = [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b))
    .map(v => `<label><input type="checkbox" value="${esc(v)}"> ${esc(v)}</label>`).join("");
}

function updateSummaries() {
  const label = (id, all) => { const v = checkedValues(id); return v.length === 1 ? v[0] : v.length ? `${v.length} selected` : all; };
  $("#type-summary").textContent = label("type-list", "All types");
  $("#vendor-summary").textContent = label("vendor-list", "All vendors");
  const n = checkedMetrics().length;
  $("#metrics-summary").textContent = n ? `${n} selected` : "Any";
}

// Checked metric boxes as { c: criterion, yes: true for "Yes" or false for "No" }.
const checkedMetrics = () => [...document.querySelectorAll("#metric-list input:checked")]
  .map(i => ({ c: CRITERIA.find(c => c.key === i.dataset.key), yes: i.value === "yes" }));

function fillMetrics() {
  const box = (c, v) => `<input type="checkbox" data-key="${c.key}" value="${v}" aria-label="${esc(c.label)}: ${v === "yes" ? "Yes" : "No"}">`;
  $("#metric-list").innerHTML = Object.keys(GROUPS).map(g =>
    `<fieldset><legend>${GROUPS[g]}</legend>` +
    CRITERIA.filter(c => c.group === g).map(c =>
      `<div class="metric-row"><span>${esc(c.label)}${/lighthouse/i.test(c.field) ? " (90+)" : ""}</span>${box(c, "yes")}${box(c, "no")}</div>`).join("") +
    `</fieldset>`).join("");
}

// Yes and No for the same metric can't both be checked.
function exclusiveYesNo(e) {
  const i = e.target;
  if (i.checked) document.querySelector(`#metric-list input[data-key="${i.dataset.key}"]:not([value="${i.value}"])`).checked = false;
}

function render() {
  const list = filtered().sort(pageLogic.compareRows(sort));
  document.querySelectorAll("th[data-key]").forEach(th =>
    th.setAttribute("aria-sort", th.dataset.key === sort.key ? (sort.dir > 0 ? "ascending" : "descending") : "none"));
  $("#count").textContent = `Showing ${list.length} of ${rows.length} sites`;
  $("#tbl tbody").innerHTML = list.map(rowHtml).join("") || `<tr><td colspan="8">No sites match these filters.</td></tr>`;
  $("#benchmark tbody").innerHTML = benchmarks.map(rowHtml).join("");
  sizeBars($("#tbl"));
  sizeBars($("#benchmark"));
  $("#expand-all").textContent = list.length && list.every(d => open.has(d.state)) ? "Collapse all" : "Expand all";
  updateMap();
}

function rowHtml(d) {
    const id = "d-" + d.state.replace(/\W+/g, "-");
    const isOpen = open.has(d.state);
    return `<tr class="row">
      <td class="num">${d.benchmark ? `<span aria-hidden="true">—</span><span class="sr-only">Not ranked</span>` : d.rank}</td>
      <td><button type="button" class="state-btn" aria-expanded="${isOpen}" aria-controls="${id}" data-state="${esc(d.state)}">${esc(d.state)}</button></td>
      <td class="hide-sm">${esc(d.name || "—")}</td>
      <td class="hide-sm">${esc(d.vendor)}</td>
      <td class="num hide-sm">${d.generalScore}/${groupMax("general")}</td>
      <td class="num hide-sm">${d.noticeScore}/${groupMax("notice")}</td>
      <td class="num hide-sm">${d.postingScore}/${groupMax("posting")}</td>
      <td class="num">${scoreCell(d.total, 100)}</td>
    </tr>` + (isOpen ? `<tr class="detail" id="${id}"><td colspan="8">${detail(d)}</td></tr>` : "");
}

function stats() {
  const s = pageLogic.summary(rows);
  $("#stats").innerHTML = [
    [s.count, "Sites reviewed"],
    [s.average.toFixed(1), "Average score"],
    [s.median, "Median score"],
    [`${s.top}`, `Top score (${s.leaders.map(esc).join(", ")})`],
  ].map(([v, l]) => `<div class="stat"><div class="v">${v}</div><div class="l">${l}</div></div>`).join("");
}

// Map: one equal circle per government on a hex grid. Each government's position is in
// assets/js/map-layout.js, keyed by its Abbreviation, as [x, row].
const { MAP_HEX } = mapLayout;
const HEX_ROW = Math.sqrt(3) / 2;  // row spacing that makes every neighbor equidistant

function map() {
  const tiles = Object.values(MAP_HEX);
  const minX = Math.min(...tiles.map(t => t[0])), maxX = Math.max(...tiles.map(t => t[0]));
  const maxRow = Math.max(...tiles.map(t => t[1]));
  const f = v => Math.round(v * 1000) / 1000;
  const dots = rows.filter(d => MAP_HEX[d.abbr]).map(d => {
    const [x, row] = MAP_HEX[d.abbr];
    const cx = f(x - minX + .5), cy = f(row * HEX_ROW + .5);
    return `<a href="#state=${encodeURIComponent(d.state)}" data-state="${esc(d.state)}" aria-label="${esc(d.state)}, ${d.total} of 100">` +
      `<title></title><circle cx="${cx}" cy="${cy}" r=".46"/><text x="${cx}" y="${cy}" aria-hidden="true">${esc(d.abbr)}</text></a>`;
  });
  $("#map").innerHTML = `<svg viewBox="0 0 ${f(maxX - minX + 1)} ${f(maxRow * HEX_ROW + 1)}" role="group" aria-label="Map of the governments in the landscape">${dots.join("")}</svg>`;
  // When the map scrolls sideways on a phone, start with its middle in view.
  const box = $("#map");
  box.scrollLeft = (box.scrollWidth - box.clientWidth) / 2;
}

// Fade the circles of governments that the current filters hide.
let mapMetric = "total";  // key of what the map is colored by: "total" or a metric
const LIGHTHOUSE = new Set(Object.keys(scoring.LIGHTHOUSE_NEEDS));
const MAP_CLASSES = ["yes", "part", "no", "na"];
// The total score, colored with the same bands as the list's score bars.
const { MAP_TOTAL } = pageLogic;
const mapChoice = key => key === MAP_TOTAL.key ? MAP_TOTAL : CRITERIA.find(c => c.key === key);

// A button for the total score, then one per metric, grouped like the scoring metrics.
// Narrow screens get the same choices as a dropdown instead (see the CSS).
function mapControls() {
  const option = c => `<option value="${c.key}">${esc(c.label)}</option>`;
  $("#map-controls").innerHTML =
    `<label class="map-select">Color the map by <select id="map-metric">` +
    `<optgroup label="Overall">${option(MAP_TOTAL)}</optgroup>` +
    Object.keys(GROUPS).map(g => `<optgroup label="${GROUPS[g]}">${CRITERIA.filter(c => c.group === g).map(option).join("")}</optgroup>`).join("") +
    `</select></label>` +
    `<section><h3>Overall</h3><div><button type="button" data-key="${MAP_TOTAL.key}" aria-pressed="false">${MAP_TOTAL.label}</button></div></section>` +
    Object.keys(GROUPS).map(g =>
    `<section><h3>${GROUPS[g]}</h3><div>` +
    CRITERIA.filter(c => c.group === g).map(c =>
      `<button type="button" data-key="${c.key}" aria-pressed="false">${esc(c.label)}</button>`).join("") +
    `</div></section>`).join("");
}

// Color the circles by the chosen metric, fade those the filters hide, and update
// the buttons and the legend.
function updateMap() {
  const shown = new Set(filtered().map(d => d.state));
  const c = mapChoice(mapMetric);
  const counts = new Map();  // legend counts, for the circles the filters show
  const circles = document.querySelectorAll("#map a");
  let showing = 0;
  circles.forEach(a => {
    const d = rows.find(r => r.state === a.dataset.state);
    const isShown = shown.has(d.state);
    a.classList.remove(...MAP_CLASSES);
    a.classList.toggle("out", !isShown);
    let label = `${d.state}, ${d.total} of 100`;
    if (c) {
      const [cls, text, spoken = text] = pageLogic.mapAnswer(d, c);
      a.classList.add(cls);
      if (isShown) counts.set(text, { cls, n: (counts.get(text)?.n || 0) + 1 });
      label = `${d.state}, ${c.label}: ${spoken}`;
    }
    if (isShown) showing++;
    // The same text for screen readers and, as a tooltip, for mouse users.
    a.setAttribute("aria-label", label);
    a.querySelector("title").textContent = label;
  });
  document.querySelectorAll("#map-controls button").forEach(b => b.setAttribute("aria-pressed", b.dataset.key === mapMetric));
  $("#map-metric").value = mapMetric;
  const order = ["Yes", "90–100", "75–100", "50–89", "50–74", "No", "0–49", "N/A", "Not tested"];
  $("#map-legend").innerHTML = c
    ? `<strong>${c === MAP_TOTAL ? c.label : `${esc(GROUPS[c.group])}: ${critLink(c)}`}</strong>` +
      [...counts].sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]))
        .map(([text, { cls, n }]) => `<span><span class="swatch ${cls}" aria-hidden="true"></span>${text} (${n})</span>`).join("") +
      (showing < circles.length ? `<span>Showing ${showing} of ${circles.length} that match the filters</span>` : "")
    : "";
}

function methodology() {
  $("#method").innerHTML = `<table><thead><tr><th>Section</th><th>Metric</th><th class="num">Max points</th></tr></thead><tbody>` +
    CRITERIA.map(c => `<tr><td>${GROUPS[c.group]}</td><td>${critLink(c)}</td><td class="num">${c.max}</td></tr>`).join("") +
    `<tr><th colspan="2">Total</th><th class="num">${CRITERIA.reduce((a, c) => a + c.max, 0)}</th></tr></tbody></table>` +
    `<p>Lighthouse metrics earn points on a sliding scale based on the page's Lighthouse score. See the <a href="${METRICS_URL}">full scoring metrics</a> for what each metric means and why it matters.</p>`;
}

// Downloads the governments that match the filters, with the same columns and format as
// the published data.csv, from assets/js/export.js. Benchmark sites aren't included.
function toCsv() {
  const shown = new Set(filtered());
  const { cols, records } = dataExport.exportRows(rows.map(d => d.raw), CRITERIA);
  const blob = new Blob([dataExport.toCsv(cols, records.filter((r, i) => shown.has(rows[i])))], { type: "text/csv" });
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: "procurement-software-landscape.csv" });
  a.click();
  URL.revokeObjectURL(a.href);
}

// Saves the filters, the map's metric, and an open government in the page address.
function syncHash() {
  const f = currentFilters();
  const hash = pageLogic.encodeHash({ ...f, metrics: f.metrics.map(({ c, yes }) => ({ key: c.key, yes })), map: mapMetric, open: [...open] });
  history.replaceState(null, "", hash || location.pathname);
}

// Sets the filters, the map's metric, and an open government from the page address.
function readHash() {
  const s = pageLogic.decodeHash(location.hash, CRITERIA);
  $("#q").value = s.q;
  document.querySelectorAll("#type-list input").forEach(i => i.checked = s.types.includes(i.value));
  document.querySelectorAll("#vendor-list input").forEach(i => i.checked = s.vendors.includes(i.value));
  document.querySelectorAll("#metric-list input").forEach(i =>
    i.checked = s.metrics.some(m => m.key === i.dataset.key && m.yes === (i.value === "yes")));
  updateSummaries();
  mapMetric = s.map;
  if (s.state) open.add(s.state);
}

// When the data was last published: data.json's generated time, which the build sets
// each time it writes fresh Lighthouse scores, even without a commit. In a local
// preview, the data file's Last-Modified header. Shows nothing if there's no date.
function showLastUpdated(when) {
  const date = new Date(when || "");
  if (!isNaN(date)) $("#updated").textContent = `, last updated ${date.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}`;
}

const loadScript = src => new Promise((resolve, reject) =>
  document.head.append(Object.assign(document.createElement("script"), { src, onload: resolve, onerror: () => reject(new Error(`Could not load ${src}`)) })));

// The records, in the data file's shape, and when they were published. Reads data.json,
// or, when it isn't there (a local preview), the data file itself.
async function loadData() {
  const res = await fetch(DATA_URL, { cache: "no-cache" });
  if (res.ok) {
    const json = await res.json();
    return { records: (json.governments || []).map(r => pageLogic.fromExport(r, CRITERIA)), updated: json.generated };
  }
  if (res.status !== 404) throw new Error(`HTTP ${res.status} loading ${DATA_URL}`);
  governmentPages = false;
  const [yamlRes] = await Promise.all([fetch(YAML_URL, { cache: "no-cache" }), loadScript(YAML_LIB)]);
  if (!yamlRes.ok) throw new Error(`HTTP ${yamlRes.status} loading ${YAML_URL}`);
  const data = jsyaml.load(await yamlRes.text());
  return { records: Array.isArray(data) ? data : [], updated: yamlRes.headers.get("Last-Modified") };
}

async function init() {
  // The filters update the list as they change, so pressing Enter in the search box
  // shouldn't submit the form and reload the page. Set up before the data loads.
  $("form.controls").addEventListener("submit", e => e.preventDefault());
  try {
    const { records, updated } = await loadData();
    const all = records.map(normalize).filter(d => d.state);
    rows = all.filter(d => !d.benchmark);
    benchmarks = all.filter(d => d.benchmark);
    showLastUpdated(updated);
  } catch (e) {
    $("#main").innerHTML = `<div class="error" role="alert"><strong>Could not load the landscape.</strong> ${esc(e.message)}</div>`;
    return;
  }
  // Competition ranking, as in data.json and data.csv: ties share a rank. Benchmark
  // sites are already left out of rows.
  const rank = dataExport.ranks(rows, d => d.total, () => false);
  rows.forEach(d => d.rank = rank.get(d));

  fillChecks("type-list", rows.flatMap(d => d.type.split(/,\s*/)));
  fillChecks("vendor-list", rows.flatMap(d => d.vendor.split(/;\s*/)));
  fillMetrics();
  $("#benchmark").hidden = !benchmarks.length;
  readHash();
  stats();
  mapControls();
  map();
  methodology();
  render();
  if (open.size) document.getElementById("d-" + [...open][0].replace(/\W+/g, "-"))?.scrollIntoView();
  // The Lighthouse checks only add to the details, so they load after the list is drawn,
  // and the page works without them. Once they load, only the open details are redrawn,
  // so keyboard focus in the list isn't lost; details opened later include them anyway.
  fetch(CHECKS_URL, { cache: "no-cache" })
    .then(res => res.ok ? res.json() : null)
    .then(json => {
      if (!json?.pages) return;
      lighthouseCheckPages = json.pages;
      [...rows, ...benchmarks].filter(d => open.has(d.state)).forEach(d => {
        const cell = document.getElementById("d-" + d.state.replace(/\W+/g, "-"))?.querySelector("td");
        if (cell) cell.innerHTML = detail(d);
      });
    })
    .catch(() => {});

  $("#metric-list").addEventListener("input", exclusiveYesNo);
  ["#q", "#type-list", "#vendor-list", "#metric-list"].forEach(s => $(s).addEventListener("input", () => { updateSummaries(); render(); syncHash(); }));
  const menus = document.querySelectorAll(".menu");
  menus.forEach(menu => {
    menu.querySelector(".menu-clear").addEventListener("click", () => {
      menu.querySelectorAll("input").forEach(i => i.checked = false);
      updateSummaries();
      render();
      syncHash();
    });
    // Only one menu open at a time; close on Escape or a click outside it.
    menu.addEventListener("toggle", () => { if (menu.open) menus.forEach(m => m !== menu && (m.open = false)); });
    menu.addEventListener("keydown", e => {
      if (e.key === "Escape" && menu.open) { menu.open = false; menu.querySelector("summary").focus(); }
    });
  });
  document.addEventListener("click", e => menus.forEach(m => { if (m.open && !m.contains(e.target)) m.open = false; }));
  document.querySelectorAll("th[data-key] button").forEach(b => b.addEventListener("click", () => {
    const key = b.parentElement.dataset.key;
    sort = { key, dir: sort.key === key ? -sort.dir : (["state", "name", "vendor", "rank"].includes(key) ? 1 : -1) };
    render();
  }));
  $("#main").addEventListener("click", e => {
    const b = e.target.closest(".state-btn");
    if (!b) return;
    const s = b.dataset.state;
    open.has(s) ? open.delete(s) : open.add(s);
    render();
    syncHash();
    document.querySelector(`.state-btn[data-state="${CSS.escape(s)}"]`)?.focus();
  });
  // A button colors the map by the total score or that metric.
  $("#map-controls").addEventListener("click", e => {
    const b = e.target.closest("button[data-key]");
    if (!b) return;
    mapMetric = b.dataset.key;
    updateMap();
    syncHash();
  });
  $("#map-metric").addEventListener("change", e => {
    mapMetric = e.target.value;
    updateMap();
    syncHash();
  });
  // A map circle opens that government's details in the table and scrolls to them,
  // clearing the filters first if they hide it.
  $("#map").addEventListener("click", e => {
    const a = e.target.closest("a[data-state]");
    if (!a) return;
    e.preventDefault();
    const s = a.dataset.state;
    if (!filtered().some(d => d.state === s)) {
      $("#q").value = "";
      document.querySelectorAll(".menu input").forEach(i => i.checked = false);
      updateSummaries();
    }
    open.add(s);
    render();
    syncHash();
    const id = "d-" + s.replace(/\W+/g, "-");
    document.getElementById(id)?.scrollIntoView({ block: "center" });
    document.querySelector(`.state-btn[data-state="${CSS.escape(s)}"]`)?.focus({ preventScroll: true });
  });
  $("#expand-all").addEventListener("click", () => {
    const list = filtered();
    const all = list.every(d => open.has(d.state));
    list.forEach(d => all ? open.delete(d.state) : open.add(d.state));
    render();
    syncHash();
  });
  $("#csv").addEventListener("click", toCsv);
  window.addEventListener("hashchange", () => {
    open.clear();
    readHash();
    render();
    if (open.size) document.getElementById("d-" + [...open][0].replace(/\W+/g, "-"))?.scrollIntoView();
  });
}

// A government's page: only its details, the same as its row's on the landscape.
async function initGovernment() {
  const box = $("#government-detail");
  try {
    const { records } = await loadData();
    const d = records.map(normalize).find(x => x.abbr.toLowerCase() === GOVERNMENT);
    if (!d) throw new Error(`No government has the code ${GOVERNMENT.toUpperCase()}.`);
    const show = () => { box.innerHTML = detail(d); sizeBars(box); };
    show();
    // As on the landscape, the Lighthouse scan log only adds to the details.
    fetch(CHECKS_URL, { cache: "no-cache" })
      .then(res => res.ok ? res.json() : null)
      .then(json => { if (json?.pages) { lighthouseCheckPages = json.pages; show(); } })
      .catch(() => {});
  } catch (e) {
    box.innerHTML = `<div class="error" role="alert"><strong>Could not load the scores.</strong> ${esc(e.message)}</div>`;
  }
}

if (GOVERNMENT) initGovernment(); else init();
