const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// The old scheduling host is assembled at runtime so this file never names it.
const OLD_SERVICE_NAME = "appoint" + "let";
const OLD_HOST_PATTERN = new RegExp(
  "[a-z0-9.-]*" + OLD_SERVICE_NAME + "\\.[a-z]+",
  "i",
);

const README_NEW_URL = "https://calendar.app.google/kyuVrUq3Kqu7JhfMA";
const RESUME_NEW_URL = "https://calendar.app.google/ToZgJyJXy7GNN57M6";

const readRepoFile = (relativePath) =>
  fs.readFileSync(path.join(__dirname, relativePath), "utf8");

describe("meeting booking links", () => {
  it("README.md links to the new meeting booking URL and not the old host", () => {
    const content = readRepoFile("README.md");
    assert.ok(
      content.includes(README_NEW_URL),
      `README.md must contain ${README_NEW_URL}`,
    );
    assert.doesNotMatch(content, OLD_HOST_PATTERN);
  });

  it("resume.base.yaml links to the new meeting booking URL and not the old host", () => {
    const content = readRepoFile("resume.base.yaml");
    assert.ok(
      content.includes(RESUME_NEW_URL),
      `resume.base.yaml must contain ${RESUME_NEW_URL}`,
    );
    assert.doesNotMatch(content, OLD_HOST_PATTERN);
  });

  it("resume.short.ja.yaml links to the new meeting booking URL and not the old host", () => {
    const content = readRepoFile("resume.short.ja.yaml");
    assert.ok(
      content.includes(RESUME_NEW_URL),
      `resume.short.ja.yaml must contain ${RESUME_NEW_URL}`,
    );
    assert.doesNotMatch(content, OLD_HOST_PATTERN);
  });
});
