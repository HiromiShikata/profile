const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const SCRIPT_PATH = path.join(__dirname, "check-pdf-page-limit.sh");

const runWithFakePdftk = (pdftkDumpDataOutput, scriptArguments) => {
  const workDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "pdf-limit-"));
  try {
    const fakePdftkPath = path.join(workDirectory, "pdftk");
    fs.writeFileSync(
      fakePdftkPath,
      `#!/bin/sh\nprintf '%s\\n' '${pdftkDumpDataOutput}'\n`,
    );
    fs.chmodSync(fakePdftkPath, 0o755);
    return spawnSync("bash", [SCRIPT_PATH, ...scriptArguments], {
      encoding: "utf8",
      env: { ...process.env, PATH: `${workDirectory}:${process.env.PATH}` },
    });
  } finally {
    fs.rmSync(workDirectory, { recursive: true, force: true });
  }
};

const PDFTK_FIVE_PAGES = "InfoBegin\nNumberOfPages: 5";

[
  {
    name: "equal to the limit",
    pdftkOutput: PDFTK_FIVE_PAGES,
    limit: "5",
    expectedStatus: 0,
  },
  {
    name: "below the limit",
    pdftkOutput: PDFTK_FIVE_PAGES,
    limit: "6",
    expectedStatus: 0,
  },
  {
    name: "above the limit",
    pdftkOutput: PDFTK_FIVE_PAGES,
    limit: "4",
    expectedStatus: 1,
  },
  {
    name: "without a page count in the output",
    pdftkOutput: "InfoBegin",
    limit: "5",
    expectedStatus: 1,
  },
].forEach(({ name, pdftkOutput, limit, expectedStatus }) => {
  test(`page count ${name} exits ${expectedStatus}`, () => {
    const result = runWithFakePdftk(pdftkOutput, ["short.pdf", limit]);
    assert.equal(result.status, expectedStatus, result.stdout + result.stderr);
  });
});

test("the failure message names the file, the limit and the actual count", () => {
  const result = runWithFakePdftk(PDFTK_FIVE_PAGES, ["short.pdf", "4"]);
  assert.match(result.stdout, /short\.pdf must be at most 4 pages, got 5/);
});

test("exits with status 2 and usage when arguments are missing", () => {
  const result = spawnSync("bash", [SCRIPT_PATH], { encoding: "utf8" });
  assert.equal(result.status, 2);
  assert.match(result.stdout, /Usage: check-pdf-page-limit\.sh/);
});
