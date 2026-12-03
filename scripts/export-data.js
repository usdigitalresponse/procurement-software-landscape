// Writes the landscape's data as data.json and data.csv, so it can be downloaded or
// linked to at fixed URLs. The GitHub Actions workflow in .github/workflows/pages.yml
// runs this after the Lighthouse scores and dates are written into the data file, so
// the files match the published site.
//
// Run from the repository folder with Node.js 22 or later:
//   node scripts/export-data.js [site URL]
// The site URL, such as https://usdigitalresponse.github.io/procurement-software-landscape/,
// is used for the links in data.json. The files are written to the repository folder,
// and aren't committed (see .gitignore).
//
// Both files use the data file's own field names, explained in the README, plus Rank,
// and the points (G1 to P8) and Total, worked out from the answers by
// assets/js/scoring.js. Benchmark sites, such as the United Kingdom, are included with
// "Benchmark" set to true and no rank, so they're easy to leave out.
//
// The rows, ranks, and CSV come from assets/js/export.js, which the landscape page's
// Download CSV button also uses.

const { exportRows, toCsv, ranks, columns } = require("../assets/js/export.js");

const DEFAULT_SITE = "https://usdigitalresponse.github.io/procurement-software-landscape/";

function exportData(data, criteria, siteUrl = DEFAULT_SITE, now = new Date()) {
  const site = siteUrl.endsWith("/") ? siteUrl : siteUrl + "/";
  const { cols, records } = exportRows(data, criteria);

  const json = {
    name: "Procurement Software Landscape",
    description: "Scores the public solicitation websites of U.S. states, territories, and DC out of 100 points.",
    site,
    methodology: `${site}Scoring-Metrics.html`,
    source: "https://github.com/usdigitalresponse/procurement-software-landscape",
    generated: now.toISOString(),
    metrics: criteria.map(c => ({ points: c.key, answer: c.field, max: c.max, definition: `${site}Scoring-Metrics.html#${c.anchor}` })),
    governments: records,
  };

  return { json: JSON.stringify(json, null, 2) + "\n", csv: toCsv(cols, records) };
}

function main() {
  const fs = require("fs");
  const path = require("path");
  const yaml = require("../assets/js/js-yaml.min.js");
  const { CRITERIA } = require("../assets/js/metrics.js");
  const root = path.join(__dirname, "..");
  const read = f => fs.readFileSync(path.join(root, f), "utf8");

  const data = yaml.load(read("Procurement-Software-Landscape.yaml"));
  const { json, csv } = exportData(data, CRITERIA, process.argv[2] || DEFAULT_SITE);
  fs.writeFileSync(path.join(root, "data.json"), json);
  fs.writeFileSync(path.join(root, "data.csv"), csv);
  console.log(`Wrote data.json and data.csv with ${data.length} records.`);
}

if (typeof require !== "undefined" && require.main === module) main();
if (typeof module !== "undefined") module.exports = { exportData, ranks, columns };
