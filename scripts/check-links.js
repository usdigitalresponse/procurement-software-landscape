// Checks that every link in Procurement-Software-Landscape.yaml still works, and
// reports the ones that don't. It never fails because of a broken link, so it can't
// stop the site from being published.
//
// Run from the repository folder with Node.js 22 or later:
//   node scripts/check-links.js
//
// In GitHub Actions it also adds a warning to the run for each broken link, writes a
// table to the run summary, and keeps one GitHub issue (labeled "broken links") up to
// date for each government with broken links: it opens the issue when that
// government's links break, comments on it when more break, and closes it once they
// all work again. That needs GITHUB_TOKEN, with permission to write issues, and
// GITHUB_REPOSITORY. If more than half the links fail, the check has probably lost its
// internet connection, so it warns and leaves the issues as they are.
//
// Links that a site's bot protection blocks (such as a Cloudflare challenge) can't be
// checked automatically. They're listed in the run summary, but don't count as broken.
//
// Neither does a notices list or sample posting that fails this check but loaded in
// Chrome in a recent Lighthouse scan (see SCORES_FILE below). Some sites refuse plain
// requests in ways that don't look like bot protection, or send a certificate that
// browsers accept but this check can't verify.
//
// A notices list or sample posting also counts as broken if it now goes to a sign-in
// page, which usually means the posting has closed. That's caught two ways: when the
// link redirects to a sign-in page, and, if SCORES_FILE points to the Lighthouse scores
// file (see scripts/lighthouse.js), when the last Lighthouse scan of the page ended on
// one, which catches sites that only redirect after a script runs.

const fs = require("fs");
const path = require("path");
const yaml = require("../assets/js/js-yaml.min.js");
const { noteParts } = require("../assets/js/page-logic.js");

const DATA_FILE = path.join(__dirname, "..", "Procurement-Software-Landscape.yaml");
const URL_FIELDS = ["Public site URL", "Notices list URL", "Sample posting URL"];
const TIMEOUT_MS = 30000;
const RETRY_DELAY_MS = 10000;
const MAX_REDIRECTS = 20;
const PARALLEL = 8;
// How recent a Lighthouse scan must be to show that a page loads in a browser. Pages are
// scanned weekly, so this allows for a scan that ran a little late.
const SCAN_MAX_AGE_DAYS = 10;
const LABEL = "broken links";
// Some sites refuse requests that don't look like they come from a browser.
const HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36",
  "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9",
};
const ERROR_NAMES = {
  ENOTFOUND: "domain name not found",
  EAI_AGAIN: "domain name lookup failed",
  ECONNREFUSED: "connection refused",
  ECONNRESET: "connection reset",
  UND_ERR_CONNECT_TIMEOUT: "connection timed out",
  CERT_HAS_EXPIRED: "security certificate has expired",
  ERR_TLS_CERT_ALTNAME_INVALID: "security certificate is for a different domain",
  DEPTH_ZERO_SELF_SIGNED_CERT: "security certificate is self-signed",
  UNABLE_TO_VERIFY_LEAF_SIGNATURE: "security certificate can't be verified (browsers may still open the page)",
};

const sleep = ms => new Promise(r => setTimeout(r, ms));
const DATA_LINK = process.env.GITHUB_REPOSITORY
  ? `[the data file](https://github.com/${process.env.GITHUB_REPOSITORY}/blob/main/Procurement-Software-Landscape.yaml)`
  : "the data file";
const mdEscape = s => String(s).replace(/\|/g, "\\|");

// Every link in the data file, with where it appears: the three link fields, and any
// link written in a note.
function collectLinks() {
  const data = yaml.load(fs.readFileSync(DATA_FILE, "utf8"));
  const links = new Map();
  const add = (url, government, field) => {
    url = url.replace(/[.,;:)\]]+$/, "");
    if (!links.has(url)) links.set(url, []);
    links.get(url).push({ government, field });
  };
  for (const r of data) {
    for (const f of URL_FIELDS) {
      const v = String(r[f] ?? "").trim();
      if (/^https?:\/\//.test(v)) add(v, r.Government, f);
    }
    // The same links the landscape page makes from the note.
    for (const p of noteParts(r.Note)) if (p.url) add(p.url, r.Government, "Note");
  }
  return links;
}

// A notices list or sample posting that now sends visitors to a sign-in page has usually
// closed or moved, even though the link still "works". Other links, such as a public
// site that is itself a sign-in page, aren't checked for this.
const SIGN_IN_FIELDS = ["Notices list URL", "Sample posting URL"];
// A sign-in page's path has "login", "signin" or "logon" as a word, such as /login,
// /Account/SignIn, /user/log-on, or /UserLogin.aspx. Each part of the path is split into
// words at punctuation and where a lowercase letter meets a capital, so the letters
// inside a longer word, such as /catalogonline or /blogin, don't count.
const SIGN_IN_WORDS = new Set(["login", "signin", "logon"]);
function signInPath(pathname) {
  let path = pathname;
  try {
    path = decodeURIComponent(pathname);
  } catch {
    // Keep it as it is.
  }
  const words = path.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/([A-Z])([A-Z][a-z])/g, "$1 $2").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  return words.some((w, i) => SIGN_IN_WORDS.has(w) || SIGN_IN_WORDS.has(w + (words[i + 1] || "")));
}
// A PeopleSoft sign-in page keeps the site's path and adds "?cmd=login", as when a link
// into the site needs a session the visitor doesn't have yet.
const signInQuery = u => /^log-?in$/i.test(u.searchParams.get("cmd") || "");
const isSignInPage = u => signInPath(u.pathname) || signInQuery(u);
// True if a link that wasn't a sign-in page ended up on one.
function isSignInRedirect(original, final) {
  try {
    const a = new URL(original), b = new URL(final);
    return a.href !== b.href && !isSignInPage(a) && isSignInPage(b);
  } catch {
    return false;
  }
}
// Names the sign-in page by its path, and its query when that's what makes it one.
const signInProblem = final => {
  const u = new URL(final);
  return `goes to a sign-in page (${signInPath(u.pathname) ? u.pathname : u.pathname + u.search})`;
};

// A refusal from bot protection, rather than from the page itself.
function isBotBlock(res) {
  if (![403, 429, 503].includes(res.status)) return false;
  return res.headers.has("cf-mitigated") || /cloudflare|akamai|incapsula|sucuri/i.test(res.headers.get("server") || "");
}

// Loads a page, following redirects and keeping any cookies they set, as a browser
// does. Some sites redirect in a loop to a client that doesn't send cookies back.
// Returns { ok, finalUrl, problem, blocked, signIn }: ok is true if the page loaded,
// finalUrl is where the redirects ended, if they got that far, and signIn marks a page
// that loaded but is a sign-in page the link redirected to.
async function inspect(url) {
  const start = url;
  const cookies = new Map();
  try {
    for (let hops = 0; hops <= MAX_REDIRECTS; hops++) {
      const cookie = [...cookies].map(([k, v]) => `${k}=${v}`).join("; ");
      const res = await fetch(url, {
        headers: cookie ? { ...HEADERS, Cookie: cookie } : HEADERS,
        redirect: "manual",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      await res.body?.cancel().catch(() => {});
      for (const c of res.headers.getSetCookie()) {
        const [pair] = c.split(";");
        const i = pair.indexOf("=");
        if (i > 0) cookies.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
      }
      const location = res.headers.get("location");
      if (res.status >= 300 && res.status < 400 && location) {
        url = new URL(location, url).href;
        continue;
      }
      if (res.ok) return isSignInRedirect(start, url) ? { ok: true, finalUrl: url, problem: signInProblem(url), signIn: true } : { ok: true, finalUrl: url };
      return { ok: false, finalUrl: url, problem: `HTTP ${res.status}${res.statusText ? ` ${res.statusText}` : ""}`, blocked: isBotBlock(res) };
    }
    return { ok: false, finalUrl: url, problem: `more than ${MAX_REDIRECTS} redirects` };
  } catch (e) {
    if (e.name === "TimeoutError") return { ok: false, finalUrl: url, problem: `no response in ${TIMEOUT_MS / 1000} seconds` };
    const code = e.cause?.code;
    return { ok: false, finalUrl: url, problem: ERROR_NAMES[code] || (code ? `${code}: ${e.cause.message}` : e.cause?.message || e.message) };
  }
}

// null if the link works, or { problem, blocked, signIn }. signIn only counts for
// SIGN_IN_FIELDS.
async function checkOnce(url) {
  const r = await inspect(url);
  if (r.ok && !r.signIn) return null;
  return r.signIn ? { problem: r.problem, signIn: true } : { problem: r.problem, blocked: r.blocked };
}

// Like inspect, but tries a page that didn't load, or loaded a sign-in page, a second
// time before giving that result, since sites have brief outages.
async function inspectTwice(url) {
  const first = await inspect(url);
  if (first.ok && !first.signIn) return first;
  await sleep(RETRY_DELAY_MS);
  return await inspect(url);
}

// Check twice before calling a link broken, since sites have brief outages.
async function check(url) {
  if (!(await checkOnce(url))) return null;
  await sleep(RETRY_DELAY_MS);
  return await checkOnce(url);
}

async function checkAll(urls) {
  const problems = new Map();
  const queue = [...urls];
  await Promise.all(Array.from({ length: PARALLEL }, async () => {
    while (queue.length) {
      const url = queue.shift();
      const result = await check(url);
      if (result) problems.set(url, result);
    }
  }));
  return problems;
}

const table = list => [
  "| Government | Field | Link | Problem |",
  "|---|---|---|---|",
  ...list.map(b => `| ${mdEscape(b.government)} | ${b.field} | <${b.url}> | ${mdEscape(b.problem)} |`),
].join("\n");

// Each issue carries a hidden marker naming its government, so the check can find it
// again even if someone edits the title.
const marker = government => `<!-- broken-links: ${government} -->`;
const MARKER_RE = /<!-- broken-links: (.+?) -->/;

function issueBody(government, list) {
  return [
    marker(government),
    `${list.length === 1 ? "This link" : `These ${list.length} links`} for ${government} in ${DATA_LINK} didn't work when they were last checked, on ${new Date().toUTCString()}.`,
    "",
    table(list),
    "",
    ...(list.some(b => b.signIn)
      ? ["A notices list or sample posting that goes to a sign-in page has usually closed or moved. Replace it with a current one that opens without signing in, and recheck the answers that depend on it.", ""]
      : []),
    `Some sites block automated checks, so a link listed here may still open in a browser. The links are checked every Monday. This issue is updated then, and closed once none of the links for ${government} are broken.`,
  ].join("\n");
}

async function github(method, endpoint, body) {
  const res = await fetch(`https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}${endpoint}`, {
    method,
    headers: {
      Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    },
    body: body && JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`GitHub API ${method} ${endpoint}: HTTP ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}

// Keep one open issue per government in step with its broken links. People watching
// the repository are notified when an issue is opened, when more of that government's
// links break, and when the issue is closed.
async function updateIssues(broken) {
  const open = [];
  for (let page = 1; ; page++) {
    const batch = await github("GET", `/issues?state=open&labels=${encodeURIComponent(LABEL)}&per_page=100&page=${page}`);
    open.push(...batch.filter(i => !i.pull_request));
    if (batch.length < 100) break;
  }
  const issues = new Map();
  for (const issue of open) {
    const m = (issue.body || "").match(MARKER_RE);
    if (m) issues.set(m[1], issue);
  }
  const byGovernment = new Map();
  for (const b of broken) {
    if (!byGovernment.has(b.government)) byGovernment.set(b.government, []);
    byGovernment.get(b.government).push(b);
  }

  for (const [government, issue] of issues) {
    if (byGovernment.has(government)) continue;
    await github("POST", `/issues/${issue.number}/comments`, { body: `None of the links for ${government} are broken now.` });
    await github("PATCH", `/issues/${issue.number}`, { state: "closed", state_reason: "completed" });
    console.log(`Closed issue #${issue.number} (${government}).`);
  }

  if ([...byGovernment.keys()].some(g => !issues.has(g))) {
    // Make sure the label exists. GitHub answers 422 if it already does.
    await github("POST", "/labels", { name: LABEL, color: "d93f0b", description: "Links in the data file that stopped working" })
      .catch(e => { if (!/HTTP 422/.test(e.message)) throw e; });
  }

  for (const [government, list] of byGovernment) {
    const body = issueBody(government, list);
    const issue = issues.get(government);
    if (!issue) {
      const created = await github("POST", "/issues", { title: `Broken links: ${government}`, body, labels: [LABEL] });
      console.log(`Opened issue #${created.number} (${government}).`);
      continue;
    }
    const added = list.filter(b => !(issue.body || "").includes(`<${b.url}>`));
    await github("PATCH", `/issues/${issue.number}`, { body });
    if (added.length) {
      const lines = added.map(b => `- ${b.field}: <${b.url}> (${b.problem})`).join("\n");
      await github("POST", `/issues/${issue.number}/comments`, {
        body: `${added.length === 1 ? "Another link has" : `${added.length} more links have`} stopped working:\n\n${lines}`,
      });
    }
    console.log(`Updated issue #${issue.number} (${government})${added.length ? `, noting ${added.length} newly broken links` : ""}.`);
  }
}

// Some sites only send visitors to sign-in after a script runs, which a plain request
// can't see. The weekly Lighthouse scan loads each notices list and sample posting in
// Chrome and records the page it ended on, so use that too. scoresFile is the scores
// file from scripts/lighthouse.js; links it doesn't cover are left as they are.
const readScans = scoresFile => scoresFile && fs.existsSync(scoresFile)
  ? JSON.parse(fs.readFileSync(scoresFile, "utf8")).pages || {}
  : null;

function addSignInFromScans(problems, links, scoresFile) {
  const pages = readScans(scoresFile);
  if (!pages) return 0;
  let added = 0;
  for (const [url, uses] of links) {
    const page = pages[url];
    if (problems.has(url) || !page || !page.finalUrl || !uses.some(w => SIGN_IN_FIELDS.includes(w.field))) continue;
    if (!isSignInRedirect(url, page.finalUrl)) continue;
    const when = page.measured ? `, in the Lighthouse scan on ${String(page.measured).slice(0, 10)}` : "";
    problems.set(url, { problem: `${signInProblem(page.finalUrl)} in a browser${when}`, signIn: true });
    added++;
  }
  return added;
}

// A notices list or sample posting that failed this check, but loaded in Chrome in a
// recent Lighthouse scan without ending on a sign-in page, works in a browser. Some sites
// refuse plain requests in ways that don't look like bot protection, or send a
// certificate chain that browsers complete but this check can't verify. Those links are
// marked as not checked, like ones blocked by bot protection, instead of broken.
// Returns how many links were marked.
function excuseLoadedInScans(problems, links, scoresFile, now = new Date()) {
  const pages = readScans(scoresFile);
  if (!pages) return 0;
  let excused = 0;
  for (const [url, r] of problems) {
    if (r.blocked || r.signIn || !links.get(url)?.some(w => SIGN_IN_FIELDS.includes(w.field))) continue;
    const page = pages[url];
    // The latest scan must have worked, recently, and not ended on a sign-in page.
    if (!page || page.error || !page.finalUrl || !page.measured) continue;
    if (!((now - new Date(page.measured)) / 86400000 <= SCAN_MAX_AGE_DAYS)) continue;
    if (isSignInRedirect(url, page.finalUrl)) continue;
    problems.set(url, { problem: `${r.problem}, but it loaded in Chrome in the Lighthouse scan on ${String(page.measured).slice(0, 10)}`, blocked: true });
    excused++;
  }
  return excused;
}

// Each place a link with a problem appears. A sign-in redirect only counts for the
// notices list and sample posting.
function whereProblems(problems, links, blocked) {
  return [...problems]
    .filter(([, r]) => !!r.blocked === blocked)
    .flatMap(([url, r]) => links.get(url)
      .filter(w => !r.signIn || SIGN_IN_FIELDS.includes(w.field))
      .map(w => ({ url, problem: r.problem, signIn: !!r.signIn, ...w })))
    .sort((a, b) => a.government.localeCompare(b.government) || URL_FIELDS.indexOf(a.field) - URL_FIELDS.indexOf(b.field));
}

async function main() {
  const links = collectLinks();
  console.log(`Checking ${links.size} links...`);
  const problems = await checkAll(links.keys());
  const fromScans = addSignInFromScans(problems, links, process.env.SCORES_FILE);
  if (fromScans) console.log(`${fromScans} more links went to a sign-in page in the last Lighthouse scan.`);
  const loaded = excuseLoadedInScans(problems, links, process.env.SCORES_FILE);
  if (loaded) console.log(`${loaded} links failed the check but loaded in Chrome in a recent Lighthouse scan, so they don't count as broken.`);

  const where = blocked => whereProblems(problems, links, blocked);
  const broken = where(false);
  const blocked = where(true);
  const line = b => `- ${b.government}, ${b.field}: ${b.url} (${b.problem})`;

  console.log(broken.length ? `Broken links:\n${broken.map(line).join("\n")}` : "No broken links.");
  if (blocked.length) console.log(`Not checked, because of bot protection or because the page loaded in a browser:\n${blocked.map(line).join("\n")}`);

  if (process.env.GITHUB_ACTIONS) {
    for (const b of broken) console.log(`::warning file=Procurement-Software-Landscape.yaml,title=Broken link::${b.government}, ${b.field}: ${b.url} (${b.problem})`);
    if (process.env.GITHUB_STEP_SUMMARY) {
      let summary = `## Link check\n\n${broken.length ? `${new Set(broken.map(b => b.url)).size} of ${links.size} links didn't work:\n\n${table(broken)}` : `None of the ${links.size} links are broken.`}\n`;
      if (blocked.length) summary += `\n### Not checked\n\nThese links failed the automated check, but don't count as broken: either the site's bot protection refused the check, or the page loaded in Chrome in a recent Lighthouse scan.\n\n${table(blocked)}\n`;
      fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
    }
  }
  const brokenCount = new Set(broken.map(b => b.url)).size;
  if (tooManyBroken(brokenCount, links.size)) {
    const msg = `${brokenCount} of ${links.size} links didn't work, which more likely means the check couldn't reach the internet than that the sites broke, so the broken links issues weren't changed. Run the workflow again to recheck.`;
    console.log(`::warning title=Link check skipped the issues::${msg}`);
    if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `\n**${msg}**\n`);
    return;
  }
  if (process.env.GITHUB_TOKEN && process.env.GITHUB_REPOSITORY) await updateIssues(broken);
}

// True if so many links are broken that the check itself has probably failed, such as
// when the runner's network is down. Then the issues are left alone, rather than opening
// one for nearly every government and notifying everyone watching the repository.
const MAX_BROKEN_SHARE = 0.5;
const tooManyBroken = (broken, total) => total >= 10 && broken > total * MAX_BROKEN_SHARE;

if (require.main === module) {
  main().catch(e => {
    // Report the problem without failing the run.
    console.log(`::warning title=Link check didn't finish::${e.message}`);
    console.error(e);
  });
}
module.exports = { inspectTwice, isSignInRedirect, addSignInFromScans, excuseLoadedInScans, whereProblems, issueBody, github, tooManyBroken, SIGN_IN_FIELDS };
