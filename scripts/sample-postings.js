// Lists the sample postings that have closed or close soon, so they can be replaced
// before they go out of date.
//
// Run from the repository folder with Node.js 22 or later:
//   node scripts/sample-postings.js
//
// In GitHub Actions it also writes the list to the run summary, and keeps one GitHub
// issue (labeled "sample postings") up to date: it opens the issue when a sample posting
// is due for replacing, updates the list each week and comments when more come due, and
// closes it once none are. That needs GITHUB_TOKEN, with permission to write issues, and
// GITHUB_REPOSITORY. Like the link check, it never fails the run.

const fs = require("fs");
const path = require("path");
const yaml = require("../assets/js/js-yaml.min.js");
const { syncIssues, mdEscape, dataFileLink } = require("./issues.js");

const DATA_FILE = path.join(__dirname, "..", "Procurement-Software-Landscape.yaml");
// How far ahead to list sample postings: two weeks, so there's time to replace them.
const DAYS_AHEAD = 14;
const LABEL = "sample postings";
const TITLE = "Sample postings to replace";
const MARKER = "<!-- sample-postings -->";
const DAY_MS = 86400000;

const isoDay = d => d.toISOString().slice(0, 10);

// The sample postings that closed before today, or close within DAYS_AHEAD days, soonest
// first. Records without a close date or a sample posting link are left out.
function due(data, today = new Date(), daysAhead = DAYS_AHEAD) {
  const now = isoDay(today);
  const until = isoDay(new Date(today.getTime() + daysAhead * DAY_MS));
  return data
    .filter(r => /^https?:\/\//.test(String(r["Sample posting URL"])))
    .map(r => ({ government: String(r.Government), url: String(r["Sample posting URL"]), closes: String(r["Sample posting closes"] ?? "") }))
    .filter(p => /^\d{4}-\d{2}-\d{2}$/.test(p.closes) && p.closes <= until)
    .map(p => ({ ...p, closed: p.closes < now }))
    .sort((a, b) => a.closes.localeCompare(b.closes) || a.government.localeCompare(b.government));
}

const table = list => [
  "| Government | Closes | Sample posting |",
  "| --- | --- | --- |",
  ...list.map(p => `| ${mdEscape(p.government)} | ${p.closes}${p.closed ? " (closed)" : ""} | <${p.url}> |`),
].join("\n");

function issueBody(list, today = new Date()) {
  return [
    MARKER,
    `As of ${isoDay(today)}, ${list.length === 1 ? "this sample posting has" : `these ${list.length} sample postings have`} closed or ${list.length === 1 ? "closes" : "close"} within ${DAYS_AHEAD} days, according to "Sample posting closes" in ${dataFileLink()}.`,
    "",
    table(list),
    "",
    "For each one, pick a current posting from the central purchasing office that stays open for at least a few weeks and opens without signing in. Update `Sample posting URL` and `Sample posting closes`, and record whether the old posting still opens in `Closed postings stay public`. If a posting's deadline was extended, just update `Sample posting closes`.",
    "",
    "This list is updated every Monday, and the issue is closed once no sample postings are due.",
  ].join("\n");
}

// Keep one open issue in step with the list (see scripts/issues.js), or close it once
// the list is empty.
async function updateIssue(list, today = new Date()) {
  const items = new Map(list.length ? [[MARKER, {
    title: TITLE,
    body: issueBody(list, today),
    added: oldBody => {
      const added = list.filter(p => !oldBody.includes(`<${p.url}>`));
      return added.length
        ? `${added.length === 1 ? "Another sample posting is" : `${added.length} more sample postings are`} due for replacing: ${added.map(p => `${p.government} (${p.closes})`).join(", ")}.`
        : null;
    },
  }]] : []);
  await syncIssues({
    label: { name: LABEL, color: "fbca04", description: "Sample postings that have closed or close soon" },
    keyOf: body => (body.includes(MARKER) ? MARKER : null),
    items,
    closing: () => "No sample postings are due for replacing now.",
  });
}

async function main() {
  const data = yaml.load(fs.readFileSync(DATA_FILE, "utf8"));
  const list = due(data);
  const line = p => `- ${p.government}: ${p.closes}${p.closed ? " (closed)" : ""} ${p.url}`;
  console.log(list.length ? `Sample postings due for replacing:\n${list.map(line).join("\n")}` : "No sample postings are due for replacing.");
  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Sample postings\n\n${list.length
      ? `${list.length} sample postings have closed or close within ${DAYS_AHEAD} days:\n\n${table(list)}`
      : `No sample postings have closed or close within ${DAYS_AHEAD} days.`}\n`);
  }
  if (process.env.GITHUB_TOKEN && process.env.GITHUB_REPOSITORY) await updateIssue(list);
}

if (require.main === module) {
  main().catch(e => {
    // Report the problem without failing the run.
    console.log(`::warning title=Sample posting list didn't finish::${e.message}`);
    console.error(e);
  });
}

module.exports = { due, issueBody, DAYS_AHEAD };
