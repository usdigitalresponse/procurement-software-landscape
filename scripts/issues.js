// Keeps GitHub issues in step with a list of things that need attention, for
// scripts/check-links.js (one issue per government with broken links) and
// scripts/sample-postings.js (one issue for the sample postings due for replacing).
//
// Each issue carries a label, and a hidden marker in its body that says which item it's
// for, so it can be found again. syncIssues opens an issue for each new item, updates
// the body of each one still listed, comments when something is added, and comments and
// closes the issues for items no longer listed. People watching the repository are
// notified each time an issue is opened, commented on, or closed.
//
// It needs GITHUB_TOKEN, with permission to write issues, and GITHUB_REPOSITORY, such as
// "usdigitalresponse/procurement-software-landscape".

// For writing the issues and run summaries: text made safe for a Markdown table cell,
// and a link to the data file on GitHub.
const mdEscape = s => String(s).replace(/\|/g, "\\|");
const dataFileLink = () => (process.env.GITHUB_REPOSITORY
  ? `[the data file](https://github.com/${process.env.GITHUB_REPOSITORY}/blob/main/Procurement-Software-Landscape.yaml)`
  : "the data file");

// Calls the GitHub REST API for this repository. endpoint starts with "/", such as
// "/issues". Throws on an error response.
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

// Keeps the open issues with label in step with items.
//   label: { name, color, description }. It's created if an issue needs it and it
//     doesn't exist yet.
//   keyOf(body): the item an issue's body is for, from its hidden marker, or null.
//   items: a Map from each item's key to { title, body, added }. title is used only
//     when the issue is opened. added(oldBody) returns a comment saying what's new
//     since the issue's last body, or null if nothing is.
//   closing(key): the comment made before closing an issue whose item isn't listed.
//   describe(key): how the log names an item, such as " (Texas)". By default, nothing.
//   api: the GitHub API, for the tests. By default, github.
async function syncIssues({ label, keyOf, items, closing, describe = () => "", api = github }) {
  const open = [];
  for (let page = 1; ; page++) {
    const batch = await api("GET", `/issues?state=open&labels=${encodeURIComponent(label.name)}&per_page=100&page=${page}`);
    open.push(...batch.filter(i => !i.pull_request));
    if (batch.length < 100) break;
  }
  const issues = new Map();
  for (const issue of open) {
    const key = keyOf(issue.body || "");
    if (key !== null && key !== undefined && !issues.has(key)) issues.set(key, issue);
  }

  for (const [key, issue] of issues) {
    if (items.has(key)) continue;
    await api("POST", `/issues/${issue.number}/comments`, { body: closing(key) });
    await api("PATCH", `/issues/${issue.number}`, { state: "closed", state_reason: "completed" });
    console.log(`Closed issue #${issue.number}${describe(key)}.`);
  }

  if ([...items.keys()].some(k => !issues.has(k))) {
    // Make sure the label exists. GitHub answers 422 if it already does.
    await api("POST", "/labels", label).catch(e => { if (!/HTTP 422/.test(e.message)) throw e; });
  }

  for (const [key, item] of items) {
    const issue = issues.get(key);
    if (!issue) {
      const created = await api("POST", "/issues", { title: item.title, body: item.body, labels: [label.name] });
      console.log(`Opened issue #${created.number}${describe(key)}.`);
      continue;
    }
    const comment = item.added(issue.body || "");
    await api("PATCH", `/issues/${issue.number}`, { body: item.body });
    if (comment) await api("POST", `/issues/${issue.number}/comments`, { body: comment });
    console.log(`Updated issue #${issue.number}${describe(key)}${comment ? ", with a comment on what's new" : ""}.`);
  }
}

module.exports = { github, syncIssues, mdEscape, dataFileLink };
