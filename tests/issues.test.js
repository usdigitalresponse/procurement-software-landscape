// Tests for scripts/issues.js: keeping GitHub issues in step with a list of items.
// GitHub is replaced with a fake that records each call, so these make no requests.
const test = require("node:test");
const assert = require("node:assert/strict");
const { syncIssues, mdEscape } = require("../scripts/issues.js");

const LABEL = { name: "broken links", color: "d93f0b", description: "Links that stopped working" };
const keyOf = body => body.match(/<!-- item: (.+?) -->/)?.[1] ?? null;
const item = (key, urls) => ({
  title: `Broken links: ${key}`,
  body: `<!-- item: ${key} -->\n${urls.map(u => `<${u}>`).join("\n")}`,
  added: old => {
    const added = urls.filter(u => !old.includes(`<${u}>`));
    return added.length ? `New: ${added.join(", ")}` : null;
  },
});

// A fake GitHub API with these open issues, which records each call as "METHOD endpoint".
function fakeGitHub(open, { labelExists = true } = {}) {
  const calls = [];
  const api = async (method, endpoint, body) => {
    calls.push([method, endpoint, body]);
    if (method === "GET") return endpoint.endsWith("&page=1") ? open : [];
    if (endpoint === "/labels" && labelExists) throw new Error("GitHub API POST /labels: HTTP 422 already exists");
    if (endpoint === "/issues") return { number: 99 };
    return null;
  };
  return { api, calls, summary: () => calls.filter(c => c[0] !== "GET").map(([m, e]) => `${m} ${e}`) };
}

const run = (gh, items) => syncIssues({ label: LABEL, keyOf, items: new Map(items), closing: key => `Fixed: ${key}`, api: gh.api });

test("an issue is opened for a new item, after making sure its label exists", async () => {
  const gh = fakeGitHub([]);
  await run(gh, [["Alpha", item("Alpha", ["https://a.gov/x"])]]);
  assert.deepEqual(gh.summary(), ["POST /labels", "POST /issues"]);
  const opened = gh.calls.find(c => c[1] === "/issues")[2];
  assert.equal(opened.title, "Broken links: Alpha");
  assert.deepEqual(opened.labels, ["broken links"]);
  assert.match(opened.body, /<!-- item: Alpha -->/);
});

test("an open issue's body is updated, with a comment only when something is new", async () => {
  const open = [{ number: 5, body: "<!-- item: Alpha -->\n<https://a.gov/x>" }];
  let gh = fakeGitHub(open);
  await run(gh, [["Alpha", item("Alpha", ["https://a.gov/x"])]]);
  assert.deepEqual(gh.summary(), ["PATCH /issues/5"], "nothing new, so no comment and no label check");
  gh = fakeGitHub(open);
  await run(gh, [["Alpha", item("Alpha", ["https://a.gov/x", "https://a.gov/y"])]]);
  assert.deepEqual(gh.summary(), ["PATCH /issues/5", "POST /issues/5/comments"]);
  assert.equal(gh.calls.at(-1)[2].body, "New: https://a.gov/y");
});

test("an issue whose item is no longer listed is commented on and closed", async () => {
  const gh = fakeGitHub([{ number: 5, body: "<!-- item: Alpha -->" }, { number: 6, body: "no marker" }, { number: 7, pull_request: {}, body: "<!-- item: Beta -->" }]);
  await run(gh, []);
  assert.deepEqual(gh.summary(), ["POST /issues/5/comments", "PATCH /issues/5"], "issues without a marker, and pull requests, are left alone");
  assert.equal(gh.calls[1][2].body, "Fixed: Alpha");
  assert.deepEqual(gh.calls[2][2], { state: "closed", state_reason: "completed" });
});

test("a missing label is created, and other errors stop the sync", async () => {
  const gh = fakeGitHub([], { labelExists: false });
  await run(gh, [["Alpha", item("Alpha", [])]]);
  assert.deepEqual(gh.calls.find(c => c[1] === "/labels")[2], LABEL);
  const failing = { api: async method => { if (method === "GET") return []; throw new Error("GitHub API POST /labels: HTTP 403 Forbidden"); } };
  await assert.rejects(run(failing, [["Alpha", item("Alpha", [])]]), /HTTP 403/);
});

test("every page of open issues is read", async () => {
  const pages = [Array.from({ length: 100 }, (_, i) => ({ number: i + 1, body: "" })), [{ number: 500, body: "<!-- item: Alpha -->" }]];
  const calls = [];
  const api = async (method, endpoint) => {
    calls.push(`${method} ${endpoint}`);
    if (method === "GET") return pages[Number(endpoint.match(/&page=(\d+)/)[1]) - 1] || [];
    return null;
  };
  await syncIssues({ label: LABEL, keyOf, items: new Map(), closing: () => "Fixed", api });
  assert.ok(calls.includes("PATCH /issues/500"), "the issue on the second page is closed");
});

test("table cells escape the column separator", () => {
  assert.equal(mdEscape("a|b"), "a\\|b");
});
