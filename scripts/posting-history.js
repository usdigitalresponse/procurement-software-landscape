// Keeps a record of each government's sample posting links over time, in
// history/sample-postings.json on the lighthouse-scores branch. The "Build and publish
// site" workflow runs it each time the site is published, after it saves the scores.
//
// The file lists, for each government, every sample posting link it has had, oldest
// first:
//   { "governments": { "<government>": [ { url, closes, firstSeen, lastSeen, lastScan } ] } }
// "firstSeen" and "lastSeen" are the first and last days (UTC) the link was published.
// "closes" is its "Sample posting closes" date, or "". "lastScan" is its latest Lighthouse
// scan: when it ran (checked), the page it ended on (finalUrl), and its error, or null
// if it worked; it's null if the link hasn't been scanned. A link that comes back after
// another one starts a new entry. Entries are never removed.
//
// Run it with:
//   node scripts/posting-history.js <sample-postings.json> <data.json> [<scores.json>] [<date>]
// It reads the published data.json and, if given, the scores file, and updates the
// history file. date is 'YYYY-MM-DD', and defaults to today (UTC). It needs only Node.js,
// since the workflow runs it from a copy, on the lighthouse-scores branch.

const fs = require("fs");

const ABOUT = "Each government's sample posting links over time, oldest first. Written by scripts/posting-history.js each time the site is published.";

// The history with today's links added. history is the file's contents, or null for
// the first run; data is data.json's contents; pages is the scores file's "pages".
function updateHistory(history, data, pages = {}, date) {
  const governments = { ...(history && history.governments) };
  for (const g of data.governments || []) {
    const url = String(g["Sample posting URL"] ?? "").trim();
    if (!/^https?:\/\/\S+$/.test(url)) continue;
    const list = [...(governments[g.Government] || [])];
    const last = list[list.length - 1];
    const same = !!last && last.url === url;
    const page = pages[url];
    const entry = {
      url,
      closes: String(g["Sample posting closes"] ?? ""),
      firstSeen: same ? last.firstSeen : date,
      lastSeen: date,
      lastScan: page ? { checked: page.checked ?? null, finalUrl: page.finalUrl ?? null, error: page.error ?? null } : null,
    };
    if (same) list[list.length - 1] = entry;
    else list.push(entry);
    governments[g.Government] = list;
  }
  return { about: ABOUT, updated: date, governments };
}

if (require.main === module) {
  const [historyFile, dataFile, scoresFile, date = new Date().toISOString().slice(0, 10)] = process.argv.slice(2);
  if (!historyFile || !dataFile) {
    console.error("Usage: node scripts/posting-history.js <sample-postings.json> <data.json> [<scores.json>] [<date>]");
    process.exit(1);
  }
  const read = f => f && fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : null;
  const history = updateHistory(read(historyFile), read(dataFile), (read(scoresFile) || {}).pages || {}, date);
  fs.writeFileSync(historyFile, JSON.stringify(history, null, 2) + "\n");
  const links = Object.values(history.governments).reduce((n, l) => n + l.length, 0);
  console.log(`Wrote ${historyFile}: ${links} sample posting links for ${Object.keys(history.governments).length} governments.`);
}

module.exports = { updateHistory };
