// Ranking, and the rows and CSV of the published data. scripts/export-data.js uses it to
// write data.json and data.csv when the site is built, and the landscape page's optional
// script (assets/js/filters.js) uses it for its Download CSV button, so they all agree.
//
// In the browser this file defines window.dataExport, and needs assets/js/scoring.js
// loaded first. In Node.js, require() it.

(function (dataExport, scoring) {
  // Competition ranking by total score: ties share a rank, and the next rank skips
  // ahead, as in 1, 2, 2, 4. Benchmark sites aren't ranked. Returns a Map from each
  // ranked item to its rank. total and isBenchmark read an item's total score and
  // whether it's a benchmark; by default, a record's Total and Benchmark fields.
  function ranks(items, total = r => r.Total, isBenchmark = r => r.Benchmark === true) {
    const ranked = items.filter(r => !isBenchmark(r)).sort((a, b) => total(b) - total(a));
    const rank = new Map();
    ranked.forEach((r, i) => rank.set(r, i && total(r) === total(ranked[i - 1]) ? rank.get(ranked[i - 1]) : i + 1));
    return rank;
  }

  // The columns, in the data file's order, with Rank first and Benchmark after Abbreviation.
  function columns(data) {
    const seen = [];
    for (const r of data) for (const k of Object.keys(r)) if (!seen.includes(k) && k !== "Benchmark") seen.push(k);
    seen.splice(seen.indexOf("Abbreviation") + 1, 0, "Benchmark");
    return ["Rank", ...seen];
  }

  // Each record with its points (G1 to P8) and Total, worked out from its answers by
  // scoring.js, and its Rank. Every record has every column; a value a record doesn't
  // have is null, and Benchmark is true or false. criteria is the CRITERIA list in
  // assets/js/metrics.js. Returns { cols, records }.
  function exportRows(data, criteria) {
    // The points come after the record's other fields, in metric order.
    const scored = data.map(r => ({ ...r, ...scoring.scoreRecord(r, criteria) }));
    const rank = ranks(scored);
    const cols = columns(scored);
    const records = scored.map(r => Object.fromEntries(cols.map(c =>
      [c, c === "Rank" ? rank.get(r) ?? null : c === "Benchmark" ? r.Benchmark === true : r[c] ?? null])));
    return { cols, records };
  }

  // RFC 4180: every value quoted, quotes doubled, CRLF line endings. Missing values and
  // false are left empty.
  function toCsv(cols, records) {
    const cell = v => `"${String(v === null || v === undefined || v === false ? "" : v).replace(/"/g, '""')}"`;
    return [cols, ...records.map(r => cols.map(c => r[c]))].map(row => row.map(cell).join(",")).join("\r\n") + "\r\n";
  }

  dataExport.ranks = ranks;
  dataExport.columns = columns;
  dataExport.exportRows = exportRows;
  dataExport.toCsv = toCsv;
})(
  typeof module !== "undefined" && module.exports ? module.exports : (window.dataExport = {}),
  typeof module !== "undefined" && module.exports ? require("./scoring.js") : window.scoring,
);
