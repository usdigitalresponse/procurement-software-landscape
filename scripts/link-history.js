// Keeps a record of every government's links over time, and of what happens to each link
// after it's replaced, in history/links.json on the lighthouse-scores branch. It's for
// documenting when governments change systems, and how that affects their old links:
// whether they keep working, redirect to the new system, or break. Entries are never
// removed.
//
// The file lists, for each government and each link field, every link it has had,
// oldest first:
//   { "governments": { "<government>": { "<field>": [
//       { url, firstSeen, lastSeen, system: { name, type, vendor }, afterReplaced: [
//           { result, finalUrl, problem, firstChecked, lastChecked } ] } ] } } }
// The fields are "Public site URL", "Notices list URL" and "Sample posting URL".
// "firstSeen" and "lastSeen" are the first and last days (UTC) the link was published.
// "system" is the government's system, type and vendor the last day it was published.
// A link is replaced once it's no longer published, which is when lastSeen is before
// the file's "updated" date. A link that comes back after another one starts a new
// entry.
//
// "afterReplaced" is what the weekly link check found each time it checked the link
// after it was replaced, for CHECK_YEARS years. A new item starts only when the result
// changes; otherwise the latest one's lastChecked moves on. "result" is:
//   works: the page loaded. finalUrl is where it ended up, if it redirected.
//   sign-in: it redirected to a sign-in page, at finalUrl.
//   blocked: the site's bot protection refused the check, so it's unknown.
//   broken: it didn't load. problem says why, such as "HTTP 404 Not Found".
//
// The workflows run it at three points. Run from the repository folder with Node.js 22
// or later:
//   node scripts/link-history.js record <links.json> <data.json> <date>
//       Each time the site is published: add the published data.json's links, as of
//       date ('YYYY-MM-DD', UTC). Dates must be recorded in order. To start the file,
//       record each dated copy of data.json in history/ in turn.
//   node scripts/link-history.js check <links.json> <results.json>
//       Each week, in the link check: check every link replaced in the last CHECK_YEARS
//       years that isn't published anywhere now, and write what it found to results.json.
//   node scripts/link-history.js merge <links.json> <results.json>
//       Then add those results to the history.
// record and merge need only Node.js, since the workflow runs them from a copy, on the
// lighthouse-scores branch. check uses scripts/check-links.js.

const fs = require("fs");

const FIELDS = ["Public site URL", "Notices list URL", "Sample posting URL"];
const CHECK_YEARS = 3;
const PARALLEL = 8;
const ABOUT = "Each government's links over time, oldest first, and what happened to each link after it was replaced. Written by scripts/link-history.js.";

const isUrl = v => /^https?:\/\/\S+$/.test(String(v ?? "").trim());
const text = v => String(v ?? "").trim();

// The history with a published data.json's links added, as of date. history is the
// file's contents, or null for the first run; data is data.json's contents.
function record(history, data, date) {
  const governments = structuredClone(history?.governments || {});
  for (const g of data.governments || []) {
    const name = text(g.Government);
    if (!name) continue;
    const fields = governments[name] || (governments[name] = {});
    const system = { name: text(g["System name"]), type: text(g["System type"]), vendor: text(g.Vendor) };
    for (const field of FIELDS) {
      const url = text(g[field]);
      if (!isUrl(url)) continue;
      const list = fields[field] || (fields[field] = []);
      const last = list[list.length - 1];
      if (last && last.url === url) Object.assign(last, { lastSeen: date, system });
      else list.push({ url, firstSeen: date, lastSeen: date, system, afterReplaced: [] });
    }
  }
  return { about: ABOUT, updated: date, governments };
}

// Every entry, as [government, field, entry].
const entries = history => Object.entries(history?.governments || {})
  .flatMap(([government, fields]) => Object.entries(fields).flatMap(([field, list]) => list.map(e => [government, field, e])));

// The replaced links to check: replaced in the last CHECK_YEARS years, and not published
// anywhere now, for any government or field.
function linksToCheck(history, now = new Date()) {
  const all = entries(history).map(([, , e]) => e);
  const current = new Set(all.filter(e => e.lastSeen === history.updated).map(e => e.url));
  const since = new Date(now);
  since.setUTCFullYear(since.getUTCFullYear() - CHECK_YEARS);
  const cutoff = since.toISOString().slice(0, 10);
  return [...new Set(all.filter(e => e.lastSeen < history.updated && e.lastSeen >= cutoff && !current.has(e.url)).map(e => e.url))];
}

// Links published now, notices lists first, to test that the check can reach the
// internet before checking the replaced links.
const CONTROLS = 6;
function currentLinks(history) {
  const current = entries(history).filter(([, , e]) => e.lastSeen === history.updated);
  const order = f => (f === "Notices list URL" ? 0 : 1);
  return [...new Set(current.sort((a, b) => order(a[1]) - order(b[1])).map(([, , e]) => e.url))];
}

// What a check found, from scripts/check-links.js's inspectTwice, for the history.
function outcome(url, r) {
  const result = r.signIn ? "sign-in" : r.ok ? "works" : r.blocked ? "blocked" : "broken";
  return {
    result,
    ...(r.finalUrl && r.finalUrl !== url ? { finalUrl: r.finalUrl } : {}),
    ...(result === "broken" || result === "blocked" ? { problem: r.problem } : {}),
  };
}

// The history with a week's checks added. results is { checked, links: { url: outcome } }.
function merge(history, results) {
  const out = structuredClone(history);
  const date = String(results.checked).slice(0, 10);
  for (const [, , e] of entries(out)) {
    const o = results.links?.[e.url];
    if (!o || e.lastSeen >= out.updated) continue;
    const list = e.afterReplaced || (e.afterReplaced = []);
    const last = list[list.length - 1];
    if (last && last.result === o.result && last.finalUrl === o.finalUrl && last.problem === o.problem) last.lastChecked = date;
    else list.push({ ...o, firstChecked: date, lastChecked: date });
  }
  return out;
}

// Checks each link with inspect (scripts/check-links.js's inspectTwice), a few at a time.
async function checkLinks(urls, inspect) {
  const links = {};
  const queue = [...urls];
  await Promise.all(Array.from({ length: PARALLEL }, async () => {
    while (queue.length) {
      const url = queue.shift();
      links[url] = outcome(url, await inspect(url));
    }
  }));
  return links;
}

const read = f => (f && fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : null);
const write = (f, v) => fs.writeFileSync(f, JSON.stringify(v, null, 2) + "\n");
const count = history => entries(history).length;

async function main() {
  const [cmd, historyFile, file, date] = process.argv.slice(2);
  if (cmd === "record" && historyFile && file && /^\d{4}-\d{2}-\d{2}$/.test(date || "")) {
    const history = read(historyFile);
    if (history && date < history.updated) throw new Error(`${historyFile} is already updated to ${history.updated}, after ${date}.`);
    const next = record(history, read(file), date);
    write(historyFile, next);
    console.log(`Recorded ${file} as of ${date}: ${count(next)} links for ${Object.keys(next.governments).length} governments.`);
  } else if (cmd === "check" && historyFile && file) {
    const history = read(historyFile);
    const urls = history ? linksToCheck(history) : [];
    console.log(`Checking ${urls.length} replaced links...`);
    const { inspectTwice } = require("./check-links.js");
    // Old links may well all be broken, such as when a system shuts down, so first make
    // sure the check can reach the internet, with a few links that are published now.
    const controls = currentLinks(history).slice(0, CONTROLS);
    if (urls.length && controls.length) {
      const loaded = Object.values(await checkLinks(controls, inspectTwice)).filter(o => o.result !== "broken").length;
      if (loaded < Math.ceil(controls.length / 2)) {
        console.log(`::warning title=Replaced links not checked::Only ${loaded} of ${controls.length} current links loaded, so the check probably couldn't reach the internet, and the replaced links weren't checked this week.`);
        write(file, { checked: new Date().toISOString(), links: {} });
        return;
      }
    }
    const links = await checkLinks(urls, inspectTwice);
    const tally = Object.values(links).reduce((t, o) => ({ ...t, [o.result]: (t[o.result] || 0) + 1 }), {});
    console.log(urls.length ? `Replaced links: ${Object.entries(tally).map(([k, n]) => `${n} ${k}`).join(", ")}.` : "No replaced links to check.");
    write(file, { checked: new Date().toISOString(), links });
  } else if (cmd === "merge" && historyFile && file) {
    const history = read(historyFile);
    const results = read(file);
    if (!history || !results) {
      console.log("Nothing to merge.");
      return;
    }
    write(historyFile, merge(history, results));
    console.log(`Added ${Object.keys(results.links || {}).length} replaced links' checks to ${historyFile}.`);
  } else {
    console.error("Usage:\n  node scripts/link-history.js record <links.json> <data.json> <YYYY-MM-DD>\n  node scripts/link-history.js check <links.json> <results.json>\n  node scripts/link-history.js merge <links.json> <results.json>");
    process.exit(1);
  }
}

if (require.main === module) {
  main().catch(e => {
    console.error(e.message);
    process.exit(1);
  });
}

module.exports = { record, linksToCheck, currentLinks, outcome, merge, checkLinks, FIELDS, CHECK_YEARS };
