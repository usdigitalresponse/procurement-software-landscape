// Tests for scripts/preview.js: which file the local preview serves for an address.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const { fileFor } = require("../scripts/preview.js");

const folder = path.resolve("preview-test-folder");

test("the preview serves files inside its folder", () => {
  assert.equal(fileFor("/", folder), folder + path.sep);
  assert.equal(fileFor("/tx/index.html", folder), path.join(folder, "tx", "index.html"));
  assert.equal(fileFor("/a%20b.html", folder), path.join(folder, "a b.html"));
});

test("the preview refuses addresses it can't read or that lead outside its folder", () => {
  assert.equal(fileFor("/%E0%A4%A", folder), null, "a malformed address doesn't stop the server");
  assert.equal(fileFor("/../secret.txt", folder), null);
  assert.equal(fileFor("/%2e%2e/secret.txt", folder), null);
  assert.equal(fileFor(`/../${path.basename(folder)}-other/x`, folder), null, "a folder beside it with a longer name");
});
