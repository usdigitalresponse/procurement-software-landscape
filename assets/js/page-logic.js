// The landscape page's logic that doesn't touch the page itself: turning a record into a
// row, filtering and sorting, the summary figures, the map's colors, and the filters
// saved in the page address. assets/js/page.js calls these, and tests/page-logic.test.js
// tests them, since the page's own code can't run outside a browser.
//
// In the browser this file defines window.pageLogic, and needs assets/js/scoring.js
// loaded first. In Node.js, require() it.

(function (pageLogic, scoring) {
  const LIGHTHOUSE = new Set(Object.keys(scoring.LIGHTHOUSE_NEEDS));
  const DAY = 86400000;

  // A record from the data file as a row of the page: its text fields trimmed, its
  // points worked out by scoring.js, and its total for each section. criteria is the
  // CRITERIA list in assets/js/metrics.js.
  function normalize(r, criteria) {
    const points = scoring.scoreRecord(r, criteria);
    const sum = g => criteria.filter(c => c.group === g).reduce((a, c) => a + points[c.key], 0);
    const text = v => String(v ?? "").trim();
    return {
      raw: r,
      state: text(r.Government),
      abbr: text(r.Abbreviation),
      name: text(r["System name"]),
      type: text(r["System type"]),
      vendor: text(r.Vendor),
      benchmark: r.Benchmark === true,
      points,
      total: points.Total,
      generalScore: sum("general"),
      noticeScore: sum("notice"),
      postingScore: sum("posting"),
      notes: [r.Note].map(text).filter(Boolean),
    };
  }

  // A record from data.json's governments list, back in the data file's own shape: without
  // the fields the export adds (Rank, the points fields, and Total), and without
  // Benchmark unless it's true. The page works out the points and ranks itself, and its
  // Download CSV button exports these records the same way the build exports the data file.
  function fromExport(record, criteria) {
    const added = new Set(["Rank", "Total", ...criteria.map(c => c.key)]);
    const r = Object.fromEntries(Object.entries(record).filter(([k]) => !added.has(k)));
    if (r.Benchmark !== true) delete r.Benchmark;
    return r;
  }

  // The page's filters: q, the search text; types and vendors, lists of checked values;
  // and metrics, a list of { c, yes }, where c is a metric and yes is true to show sites
  // that earn its full points or false for sites that don't. A row matches if the search
  // text is in its government, system, vendor, or type; it has any checked type and any
  // checked vendor (a record can list several, separated by commas and semicolons); and
  // it matches every checked metric.
  function matches(d, { q = "", types = [], vendors = [], metrics = [] } = {}) {
    const query = q.trim().toLowerCase();
    return (!query || [d.state, d.name, d.vendor, d.type].join(" ").toLowerCase().includes(query)) &&
      (!types.length || d.type.split(/,\s*/).some(t => types.includes(t))) &&
      (!vendors.length || d.vendor.split(/;\s*/).some(v => vendors.includes(v))) &&
      metrics.every(({ c, yes }) => (d.points[c.key] >= c.max) === yes);
  }

  // A sort function for rows. sort is { key, dir }: the row field to sort by, and 1 for
  // ascending or -1 for descending. Ties are in alphabetical order by government.
  function compareRows({ key, dir }) {
    return (a, b) => {
      const x = a[key], y = b[key];
      const c = typeof x === "number" ? x - y : String(x).localeCompare(String(y));
      return (c || a.state.localeCompare(b.state)) * (c ? dir : 1);
    };
  }

  // The summary figures for the ranked rows: how many, the average and median total,
  // the top total, and the governments with it, in alphabetical order.
  function summary(rows) {
    const totals = rows.map(d => d.total).sort((a, b) => a - b);
    const n = totals.length;
    const top = totals[n - 1];
    return {
      count: n,
      average: totals.reduce((a, b) => a + b, 0) / n,
      median: n % 2 ? totals[(n - 1) / 2] : (totals[n / 2 - 1] + totals[n / 2]) / 2,
      top,
      leaders: rows.filter(d => d.total === top).map(d => d.state).sort(),
    };
  }

  // The map's choice for the total score. The rest of its choices are the metrics.
  const MAP_TOTAL = { key: "total", label: "Total score" };

  // A row's answer to the map's chosen metric c (a metric, or MAP_TOTAL), as
  // [color class, legend text, spoken text]. The spoken text, for screen readers, is the
  // legend text unless given. Lighthouse scores use Lighthouse's own bands: 90–100 good,
  // 50–89 fair, 0–49 poor. The total uses the list's bands: 75–100, 50–74 and 0–49.
  function mapAnswer(d, c) {
    if (c.key === MAP_TOTAL.key) {
      const band = d.total >= 75 ? ["yes", "75–100"] : d.total >= 50 ? ["part", "50–74"] : ["no", "0–49"];
      return [band[0], band[1], `${d.total} of 100`];
    }
    const v = d.raw[c.field];
    if (LIGHTHOUSE.has(c.key)) {
      if (!Number.isInteger(v)) return ["na", "Not tested"];
      return v >= 90 ? ["yes", "90–100"] : v >= 50 ? ["part", "50–89"] : ["no", "0–49"];
    }
    if (/^yes$/i.test(v)) return ["yes", "Yes"];
    if (/^no$/i.test(v)) return ["no", "No"];
    return ["na", "N/A"];
  }

  // Links made before the points fields were renamed use the old letters (I, j..w).
  const OLD_KEYS = { I: "G1", j: "G2", k: "N1", l: "N2", m: "N3", n: "N4", o: "N5",
    p: "P1", q: "P2", r: "P3", s: "P4", t: "P5", u: "P6", v: "P7", w: "P8" };

  // The page address's hash for the page's state, such as
  // "#vendor=Ivalua&metrics=P1,-P8&map=P1&state=Alabama", or "" when nothing is set.
  // state has the filters (as for matches, but each metric as { key, yes }), map (the
  // key of the map's chosen metric; the total is the default, so it's left out), and
  // open (the governments whose details are open; saved only when there's one).
  function encodeHash({ q = "", types = [], vendors = [], metrics = [], map = MAP_TOTAL.key, open = [] } = {}) {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    types.forEach(v => p.append("type", v));
    vendors.forEach(v => p.append("vendor", v));
    // e.g. metrics=P1,P6,-P8: full points on P1 and P6, not on P8.
    if (metrics.length) p.set("metrics", metrics.map(({ key, yes }) => (yes ? "" : "-") + key).join(","));
    if (map !== MAP_TOTAL.key) p.set("map", map);
    if (open.length === 1) p.set("state", open[0]);
    const s = p.toString();
    return s ? "#" + s : "";
  }

  // The page's state from a hash made by encodeHash, or by older versions of the page.
  // Metrics and a map choice that aren't in criteria are left out; the map falls back
  // to the total. state is the government whose details to open, or null.
  function decodeHash(hash, criteria) {
    const p = new URLSearchParams(String(hash || "").replace(/^#/, ""));
    const keys = new Set(criteria.map(c => c.key));
    const metrics = (p.get("metrics") || "").split(",").filter(Boolean)
      .map(k => k.replace(/^(-?)(\w)$/, (m, neg, old) => OLD_KEYS[old] ? neg + OLD_KEYS[old] : m))
      .map(k => ({ key: k.replace(/^-/, ""), yes: !k.startsWith("-") }))
      .filter(m => keys.has(m.key));
    const map = p.get("map");
    return {
      q: p.get("q") || "",
      types: p.getAll("type"),
      vendors: p.getAll("vendor"),
      metrics,
      map: keys.has(map) ? map : MAP_TOTAL.key,
      state: p.get("state") || null,
    };
  }

  // True if a record's answers were checked more than a year ago. checked is its
  // "Answers checked" date, 'YYYY-MM-DD' or "".
  function answersOld(checked, now = new Date()) {
    return /^\d{4}-\d{2}-\d{2}$/.test(String(checked || "")) && now - new Date(checked + "T00:00:00Z") > 365 * DAY;
  }

  // True if a sample posting's closing date, 'YYYY-MM-DD' or "", has passed. A posting
  // closes during its last day, so it counts as closed from the day after.
  function postingClosed(closes, now = new Date()) {
    return /^\d{4}-\d{2}-\d{2}$/.test(String(closes || "")) && now - new Date(closes + "T00:00:00Z") > DAY;
  }

  // Each Lighthouse-scored page of a record: its label and its URL field.
  const LIGHTHOUSE_PAGES = [
    { label: "Notices list", url: "Notices list URL" },
    { label: "Posting page", url: "Sample posting URL" },
  ];

  // The Lighthouse scan log to show in a record's details: for each of its pages in
  // lighthouse-checks.json, { label, measured, recent, ended, finalUrl, failed,
  // accessibility, performance }. checks is that file's "pages" part, keyed by page URL;
  // see checksFile in scripts/lighthouse.js. accessibility and performance are null when
  // the scan has no checks to show, such as one that ended on a sign-in page.
  function lighthouseChecks(r, checks) {
    return LIGHTHOUSE_PAGES.flatMap(p => {
      const c = checks?.[String(r[p.url] ?? "").trim()];
      if (!c) return [];
      const has = Array.isArray(c.accessibility) || Array.isArray(c.performance);
      return [{
        label: p.label, measured: String(c.measured || ""), recent: c.recent || [],
        ended: c.ended || null, finalUrl: c.finalUrl || null, failed: c.failed || null,
        accessibility: has ? c.accessibility || [] : null, performance: has ? c.performance || [] : null,
      }];
    });
  }

  // A note's text split into plain text and links, as a list of { text } and { url }
  // parts, in order. Punctuation at the end of a link, such as the period that ends a
  // sentence, stays in the text, so "see https://example.gov/bids." links to
  // https://example.gov/bids. The landscape page links the notes this way, and the link
  // check (scripts/check-links.js) checks the same links.
  function noteParts(note) {
    const parts = [];
    const text = s => { if (s) parts.push({ text: s }); };
    String(note ?? "").split(/(https?:\/\/[^\s<>"']+)/).forEach((s, i) => {
      if (i % 2 === 0) return text(s);
      const [, url, trailing] = s.match(/^(.*?)([.,;:)\]]*)$/);
      parts.push({ url });
      text(trailing);
    });
    // Join neighboring text parts, such as a link's trailing period and the text after it.
    return parts.reduce((out, p) => {
      const last = out[out.length - 1];
      if (p.text !== undefined && last?.text !== undefined) last.text += p.text;
      else out.push(p);
      return out;
    }, []);
  }

  Object.assign(pageLogic, { normalize, fromExport, matches, compareRows, summary, MAP_TOTAL, mapAnswer, OLD_KEYS, encodeHash, decodeHash, answersOld, postingClosed, lighthouseChecks, noteParts });
})(
  typeof module !== "undefined" && module.exports ? module.exports : (window.pageLogic = {}),
  typeof module !== "undefined" && module.exports ? require("./scoring.js") : window.scoring,
);
