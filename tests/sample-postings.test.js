// Tests for scripts/sample-postings.js: picking the sample postings due for replacing,
// and the issue that lists them. These don't make network requests.
const test = require("node:test");
const assert = require("node:assert/strict");
const { due, issueBody, DAYS_AHEAD } = require("../scripts/sample-postings.js");

const record = (government, closes, url = `https://${government.toLowerCase()}.gov/bids/1`) =>
  ({ Government: government, "Sample posting URL": url, "Sample posting closes": closes });
const today = new Date("2027-01-10T12:00:00Z");

test("lists sample postings that have closed or close within two weeks, soonest first", () => {
  assert.equal(DAYS_AHEAD, 14);
  const list = due([
    record("Later", "2027-02-01"),
    record("Soon", "2027-01-20"),
    record("Closed", "2027-01-05"),
    record("Today", "2027-01-10"),
    record("Edge", "2027-01-24"),
  ], today);
  assert.deepEqual(list.map(p => [p.government, p.closed]), [
    ["Closed", true],
    ["Today", false],
    ["Soon", false],
    ["Edge", false],
  ]);
});

test("leaves out records without a close date or a sample posting link", () => {
  assert.deepEqual(due([
    record("Unknown", ""),
    record("NoLink", "2027-01-05", "N/A"),
    { Government: "Missing" },
  ], today), []);
});

test("the issue lists each posting with its link, and marks closed ones", () => {
  const body = issueBody(due([record("Closed", "2027-01-05"), record("Soon", "2027-01-20")], today), today);
  assert.match(body, /^<!-- sample-postings -->/);
  assert.match(body, /As of 2027-01-10, these 2 sample postings have closed or close within 14 days/);
  assert.match(body, /\| Closed \| 2027-01-05 \(closed\) \| <https:\/\/closed\.gov\/bids\/1> \|/);
  assert.match(body, /\| Soon \| 2027-01-20 \| <https:\/\/soon\.gov\/bids\/1> \|/);
  assert.match(issueBody(due([record("Soon", "2027-01-20")], today), today), /this sample posting has closed or closes within 14 days/);
});
