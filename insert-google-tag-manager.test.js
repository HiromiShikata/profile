const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { insertGoogleTagManager } = require("./insert-google-tag-manager");

const SCRIPT_PATH = path.join(__dirname, "insert-google-tag-manager.js");
const CONTAINER_ID = "GTM-TESTID01";
const PAGE =
  "<html>\n<head>\n  <title>t</title>\n</head>\n<body>\n  <p>x</p>\n</body>\n</html>\n";

const countOccurrences = (text, fragment) => text.split(fragment).length - 1;

test("inserts exactly one head script and one body noscript", () => {
  const html = insertGoogleTagManager(PAGE, CONTAINER_ID);
  assert.equal(countOccurrences(html, `"dataLayer","${CONTAINER_ID}"`), 1);
  assert.equal(countOccurrences(html, `ns.html?id=${CONTAINER_ID}`), 1);
  assert.ok(html.startsWith("<html>\n<head>\n  <!-- Google Tag Manager -->"));
  assert.ok(html.includes("<body>\n  <!-- Google Tag Manager (noscript) -->"));
});

test("running the insertion repeatedly leaves one script, not one more per run", () => {
  const once = insertGoogleTagManager(PAGE, CONTAINER_ID);
  const thrice = insertGoogleTagManager(
    insertGoogleTagManager(once, CONTAINER_ID),
    CONTAINER_ID,
  );
  assert.equal(thrice, once);
});

test("collapses many accumulated copies into one", () => {
  let accumulated = PAGE;
  for (let run = 0; run < 5; run += 1) {
    accumulated = accumulated
      .replace(
        "<head>\n",
        () =>
          `<head>\n${insertGoogleTagManager(PAGE, CONTAINER_ID).split("</head>")[0].replace("<html>\n<head>\n", "")}`,
      )
      .replace(
        "<body>\n",
        () =>
          `<body>\n${insertGoogleTagManager(PAGE, CONTAINER_ID).split("<body>\n")[1].split("  <p>")[0]}`,
      );
  }
  assert.equal(countOccurrences(accumulated, "gtm.start"), 5);
  const html = insertGoogleTagManager(accumulated, CONTAINER_ID);
  assert.equal(countOccurrences(html, "gtm.start"), 1);
  assert.equal(countOccurrences(html, "ns.html?id="), 1);
});

test("the command line rewrites each given file in place", () => {
  const workDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "gtm-"));
  try {
    const htmlPath = path.join(workDirectory, "a.html");
    fs.writeFileSync(htmlPath, PAGE);
    for (let run = 0; run < 2; run += 1) {
      const result = spawnSync(
        process.execPath,
        [SCRIPT_PATH, CONTAINER_ID, htmlPath],
        { encoding: "utf8" },
      );
      assert.equal(result.status, 0, result.stderr);
    }
    const html = fs.readFileSync(htmlPath, "utf8");
    assert.equal(countOccurrences(html, "gtm.start"), 1);
  } finally {
    fs.rmSync(workDirectory, { recursive: true, force: true });
  }
});

test("keeps CRLF line endings of the surrounding page and still inserts once", () => {
  const crlfPage = PAGE.replace(/\n/g, "\r\n");
  const html = insertGoogleTagManager(
    insertGoogleTagManager(crlfPage, CONTAINER_ID),
    CONTAINER_ID,
  );
  assert.equal(countOccurrences(html, "gtm.start"), 1);
  assert.equal(countOccurrences(html, "ns.html?id="), 1);
  assert.ok(
    html.startsWith("<html>\r\n<head>\r\n  <!-- Google Tag Manager -->"),
  );
});

test("the command line exits with status 2 and a usage message without a container id and files", () => {
  [[], [CONTAINER_ID]].forEach((argumentsWithoutFiles) => {
    const result = spawnSync(
      process.execPath,
      [SCRIPT_PATH, ...argumentsWithoutFiles],
      { encoding: "utf8" },
    );
    assert.equal(result.status, 2);
    assert.match(result.stderr, /Usage: node insert-google-tag-manager\.js/);
  });
});
