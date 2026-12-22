// Checks Procurement-Software-Landscape.yaml against the rules in the README.
// Run from the repository folder with: node scripts/check-data.js
// The metric list (fields, points fields, maximums and heading anchors) comes from
// assets/js/metrics.js, and the map positions from assets/js/map-layout.js, which the
// landscape page also uses, so the site and this check always agree.
//
// The data file holds only the answers. The points are worked out from them, by
// assets/js/scoring.js, when the site is built and when the page loads. The published
// copy of the data file has the points written in, so when a record has points fields,
// this checks that they match its answers.

const { LIGHTHOUSE_NEEDS, scoreRecord } = require("../assets/js/scoring.js");
const { CRITERIA } = require("../assets/js/metrics.js");
const { MAP_HEX } = require("../assets/js/map-layout.js");

const ANSWERS = ["Yes", "No", "N/A"];
// The only metrics that can be answered N/A, by key: local listings, for DC and the
// territories, which have no local governments of that kind to list.
const NA_KEYS = ["N2"];
const TEXT_FIELDS = ["Government", "Abbreviation", "System name", "System type", "Vendor"];
const URL_FIELDS = ["Public site URL", "Notices list URL", "Sample posting URL"];
// Dates, as 'YYYY-MM-DD' or "" when not recorded. "Answers checked" is entered by hand;
// the Lighthouse dates are written when the site is built. None can be in the future.
const DATE_FIELDS = ["Answers checked", "Lighthouse measured, notices list", "Lighthouse measured, posting page"];
// When the sample posting closes, entered by hand: a date, which can be in the future, or
// "" when it isn't known. Once it has passed, the data check warns, so the link can be
// replaced with an open posting.
const CLOSES_FIELD = "Sample posting closes";
// Answers that aren't scored yet, so they can be filled in before deciding their points:
// Yes, No, or "" when not checked.
const UNSCORED_FIELDS = ["Closed postings stay public"];
const UNSCORED_ANSWERS = ["Yes", "No", ""];
// When a page has a direct URL, the record should include it. This is only a warning,
// because a link can be missing for a while, such as when a government changes systems.
const DIRECT_URL_LINKS = { N1: "Notices list URL", P1: "Sample posting URL" };

const METRICS_FILE = "assets/js/metrics.js";
const GROUPS = ["general", "notice", "posting"];

// What's wrong with the metric list in assets/js/metrics.js: each metric needs a group,
// a key, a field, a label, an anchor, and a whole number of points, and no key or field
// can repeat.
function checkCriteria(criteria) {
  if (!Array.isArray(criteria) || !criteria.length) return [`${METRICS_FILE}: CRITERIA should be a list of metrics.`];
  const errors = [];
  const keys = new Set(), fields = new Set();
  criteria.forEach((c, i) => {
    const name = c && c.key ? c.key : `metric ${i + 1}`;
    for (const k of ["key", "field", "label", "anchor"]) {
      if (!c || typeof c[k] !== "string" || !c[k].trim()) errors.push(`${METRICS_FILE}: ${name} needs a "${k}".`);
    }
    if (!c) return;
    if (!GROUPS.includes(c.group)) errors.push(`${METRICS_FILE}: ${name} has group ${JSON.stringify(c.group)}; it should be one of ${GROUPS.join(", ")}.`);
    if (!Number.isInteger(c.max) || c.max <= 0) errors.push(`${METRICS_FILE}: ${name} has max ${JSON.stringify(c.max)}; it should be a whole number of points.`);
    if (keys.has(c.key)) errors.push(`${METRICS_FILE}: the key ${c.key} is used more than once.`);
    if (fields.has(c.field)) errors.push(`${METRICS_FILE}: the field "${c.field}" is used more than once.`);
    keys.add(c.key);
    fields.add(c.field);
  });
  return errors;
}

// The heading IDs GitHub Pages gives Scoring-Metrics.md headings.
const slug = s => s.trim().toLowerCase().replace(/[^a-z0-9 -]/g, "").replace(/ /g, "-");

// What's wrong with a date field's value, or null if nothing is. Dates must be quoted,
// because YAML reads an unquoted 2026-11-12 as a timestamp rather than text.
// future is true for a date that can be in the future, such as a closing date.
function dateProblem(value, present, today = new Date(), future = false) {
  if (!present) return `is missing. Use "" when there is no date.`;
  if (value instanceof Date) return `should be in quotes, like '${value.toISOString().slice(0, 10)}'.`;
  if (value === "") return null;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return `is ${JSON.stringify(value)}; it should be a date like '2026-11-12', or "".`;
  const d = new Date(value + "T00:00:00Z");
  if (isNaN(d) || d.toISOString().slice(0, 10) !== value) return `is ${value}, which isn't a real date.`;
  // Allow a day's leeway, since the person entering it may be ahead of UTC.
  if (!future && d - today > 86400000) return `is ${value}, which is in the future.`;
  return null;
}

// Answers checked longer ago than this get a warning, so old records get rechecked.
const STALE_DAYS = 365;

// mapTiles is optional: when given, every government except a benchmark needs a map position.
// today is for the tests; it defaults to now.
function check(data, criteria, metricsMd, mapTiles, today = new Date()) {
  const errors = [];
  const warnings = [];
  const isLighthouse = c => c.key in LIGHTHOUSE_NEEDS;

  // The rest of the checks rely on the metric list, so stop if it's broken.
  const criteriaErrors = checkCriteria(criteria);
  if (criteriaErrors.length) return { errors: criteriaErrors, warnings };

  const maxTotal = criteria.reduce((a, c) => a + c.max, 0);
  if (maxTotal !== 100) errors.push(`${METRICS_FILE}: the CRITERIA maximums add up to ${maxTotal}, not 100.`);

  const anchors = new Set([...metricsMd.matchAll(/^#{1,6} +(.+?) *$/gm)].map(m => slug(m[1])));
  for (const c of criteria) {
    if (!anchors.has(c.anchor)) errors.push(`${METRICS_FILE}: the ${c.key} anchor "${c.anchor}" doesn't match any heading in Scoring-Metrics.md.`);
  }

  if (!Array.isArray(data)) return { errors: errors.concat("The data file should be a list of records."), warnings };

  const known = new Set([...TEXT_FIELDS, ...URL_FIELDS, ...DATE_FIELDS, CLOSES_FIELD, ...UNSCORED_FIELDS, "Note", "Benchmark", "Total", ...criteria.flatMap(c => [c.field, c.key])]);
  const seen = new Set();
  const seenAbbr = new Map();

  data.forEach((r, i) => {
    if (!r || typeof r !== "object" || Array.isArray(r)) { errors.push(`Record ${i + 1}: should be a set of fields.`); return; }
    const name = typeof r.Government === "string" && r.Government.trim() ? r.Government.trim() : `Record ${i + 1}`;
    const err = msg => errors.push(`${name}: ${msg}`);
    const warn = msg => warnings.push(`${name}: ${msg}`);

    for (const f of Object.keys(r)) if (!known.has(f)) err(`unknown field "${f}".`);

    for (const f of TEXT_FIELDS) {
      if (typeof r[f] !== "string" || !r[f].trim()) err(`"${f}" should be filled in.`);
    }
    if (seen.has(name)) err("appears more than once.");
    seen.add(name);
    if (typeof r.Abbreviation === "string" && r.Abbreviation.trim()) {
      const abbr = r.Abbreviation.trim();
      if (!/^[A-Z]{2}$/.test(abbr)) err(`"Abbreviation" is "${abbr}"; it should be two capital letters, such as AL.`);
      else if (seenAbbr.has(abbr)) err(`"Abbreviation" ${abbr} is also used by ${seenAbbr.get(abbr)}.`);
      else seenAbbr.set(abbr, name);
      if (mapTiles && r.Benchmark !== true && /^[A-Z]{2}$/.test(abbr) && !mapTiles.has(abbr)) {
        err(`has no position on the map. Add ${abbr} to MAP_HEX in assets/js/map-layout.js.`);
      }
    }

    for (const f of URL_FIELDS) {
      if (!(f in r)) err(`"${f}" is missing.`);
      else if (r[f] !== "N/A" && !/^https?:\/\/\S+$/.test(String(r[f]))) err(`"${f}" should be a link starting with http:// or https://, or N/A.`);
    }
    if (!("Note" in r)) err(`"Note" is missing. Use "" when there is no note.`);
    else if (typeof r.Note !== "string") err(`"Note" should be text.`);
    for (const f of DATE_FIELDS) {
      const problem = dateProblem(r[f], f in r, today);
      if (problem) err(`"${f}" ${problem}`);
    }
    // The yes-or-no answers aren't rechecked on a schedule, so flag the ones to recheck.
    const checkedOn = r["Answers checked"];
    if (checkedOn === "") warn(`"Answers checked" isn't recorded. Recheck the answers and add the date.`);
    else if (typeof checkedOn === "string" && !dateProblem(checkedOn, true, today) &&
      (today - new Date(checkedOn + "T00:00:00Z")) / 86400000 > STALE_DAYS) {
      warn(`the answers were last checked on ${checkedOn}, over a year ago. Recheck them and update "Answers checked".`);
    }
    // Warn once the sample posting's date passes, so it gets replaced: a closed posting
    // often stops working without the link breaking (some sites show an error at the same
    // address), and even where closed postings stay public, its Lighthouse scores are no
    // longer for a current posting.
    const closes = r[CLOSES_FIELD];
    const closesProblem = dateProblem(closes, CLOSES_FIELD in r, today, true);
    if (closesProblem) err(`"${CLOSES_FIELD}" ${closesProblem}`);
    else if (closes !== "" && !/^https?:\/\//.test(String(r["Sample posting URL"]))) {
      err(`"${CLOSES_FIELD}" is ${closes}, but there's no "Sample posting URL". Use "" when there's no sample posting.`);
    } else if (closes !== "" && today - new Date(closes + "T00:00:00Z") > 86400000) {
      warn(`the sample posting closed on ${closes}. Replace "Sample posting URL" with an open posting, and update "${CLOSES_FIELD}".`);
    }
    for (const f of UNSCORED_FIELDS) {
      if (!(f in r)) err(`"${f}" is missing. Use "" when it hasn't been checked.`);
      else if (!UNSCORED_ANSWERS.includes(r[f])) err(`"${f}" is ${JSON.stringify(r[f])}; it should be Yes, No, or "" when it hasn't been checked.`);
    }
    if ("Benchmark" in r && r.Benchmark !== true) err(`"Benchmark" should be true, or left out.`);

    let answersOk = true;
    for (const c of criteria) {
      const answer = r[c.field];
      if (!(c.field in r)) { err(`"${c.field}" is missing.`); answersOk = false; }
      else if (isLighthouse(c)) {
        // "" means the page hasn't been tested. 0 is a real score.
        if (answer !== "" && (!Number.isInteger(answer) || answer < 0 || answer > 100)) { err(`"${c.field}" is ${JSON.stringify(answer)}; it should be a whole number from 0 to 100, or "" when the page hasn't been tested.`); answersOk = false; }
      } else if (!ANSWERS.includes(answer)) { err(`"${c.field}" is ${JSON.stringify(answer)}; it should be one of ${ANSWERS.join(", ")}.`); answersOk = false; }
      else if (answer === "N/A" && !NA_KEYS.includes(c.key)) {
        const naFields = criteria.filter(d => NA_KEYS.includes(d.key)).map(d => `"${d.field}"`).join(", ");
        err(`"${c.field}" is N/A, but only ${naFields} can be N/A. Use Yes or No.`); answersOk = false;
      }
    }

    // Points fields are left out of the data file in the repository, and written into
    // the published copy when the site is built. Where they're present, they must match.
    if (answersOk) {
      const earned = scoreRecord(r, criteria);
      for (const k of [...criteria.map(c => c.key), "Total"]) {
        if (k in r && r[k] !== earned[k]) err(`${k} is ${JSON.stringify(r[k])}, but the answers earn ${earned[k]}. Points are worked out from the answers, so leave ${k} out of the data file.`);
      }
    }

    for (const [key, f] of Object.entries(DIRECT_URL_LINKS)) {
      const c = criteria.find(d => d.key === key);
      if (r[c.field] === "Yes" && !/^https?:\/\//.test(String(r[f]))) warn(`"${c.field}" is Yes, but "${f}" has no link.`);
    }
  });

  return { errors, warnings };
}

// The correction form lists every metric, by its answer field name, as an option of its
// "problem" dropdown. Returns a problem for each metric that's missing from it.
const FORM_FILE = ".github/ISSUE_TEMPLATE/correction.yml";
function checkForm(form, criteria) {
  const problem = (form && Array.isArray(form.body) ? form.body : []).find(f => f && f.id === "problem");
  const options = problem && problem.attributes && Array.isArray(problem.attributes.options) ? problem.attributes.options : null;
  if (!options) return [`${FORM_FILE}: could not find the "problem" dropdown's options.`];
  return criteria.filter(c => !options.includes(c.field))
    .map(c => `${FORM_FILE}: the "problem" dropdown has no option for the ${c.key} metric. Add "${c.field}".`);
}

function main() {
  const fs = require("fs");
  const path = require("path");
  const yaml = require("../assets/js/js-yaml.min.js");
  const root = path.join(__dirname, "..");
  const read = f => fs.readFileSync(path.join(root, f), "utf8");

  let errors, warnings = [];
  try {
    const data = yaml.load(read("Procurement-Software-Landscape.yaml"));
    const criteria = CRITERIA;
    ({ errors, warnings } = check(data, criteria, read("Scoring-Metrics.md"), new Set(Object.keys(MAP_HEX))));
    errors.push(...checkForm(yaml.load(read(FORM_FILE)), criteria));
  } catch (e) {
    errors = [e.message];
  }

  // In GitHub Actions, also show each problem and warning in the run summary.
  const annotate = (level, list) => {
    if (process.env.GITHUB_ACTIONS) for (const m of list) console.log(`::${level} file=Procurement-Software-Landscape.yaml::${m}`);
  };
  const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

  if (warnings.length) {
    console.warn(`${plural(warnings.length, "warning")}:`);
    for (const w of warnings) console.warn(`- ${w}`);
    annotate("warning", warnings);
  }
  if (errors.length) {
    console.error(`Found ${plural(errors.length, "problem")}:`);
    for (const e of errors) console.error(`- ${e}`);
    annotate("error", errors);
    process.exit(1);
  }
  console.log("The data file passed every check.");
}

if (typeof require !== "undefined" && require.main === module) main();
if (typeof module !== "undefined") module.exports = { check, checkCriteria, slug, dateProblem, checkForm };
