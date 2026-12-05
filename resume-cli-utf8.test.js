const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const WRAPPER_PATH = path.join(__dirname, "resume-cli-utf8.js");
const READ_STREAM_CHUNK_BYTES = 65536;
const SPLIT_CHARACTER = "せ";
const SPLIT_CHARACTER_BYTES = Buffer.byteLength(SPLIT_CHARACTER);

const buildResumeYamlWithCharacterAcrossChunkBoundary = () => {
  const prefix = 'basics:\n  name: Boundary Test\n  summary: "';
  const leadingText = "前提と";
  const paddingBytes =
    READ_STREAM_CHUNK_BYTES -
    Buffer.byteLength(prefix) -
    Buffer.byteLength(leadingText) -
    1;
  return `${prefix}${"a".repeat(paddingBytes)}${leadingText}${SPLIT_CHARACTER}ずとも"\n`;
};

test("the yaml fixture places a multibyte character across the 64 KiB read boundary", () => {
  const yaml = Buffer.from(buildResumeYamlWithCharacterAcrossChunkBoundary());
  const characterOffset = yaml.indexOf(SPLIT_CHARACTER);
  const characterEnd = characterOffset + SPLIT_CHARACTER_BYTES;
  assert.ok(
    characterOffset < READ_STREAM_CHUNK_BYTES &&
      characterEnd > READ_STREAM_CHUNK_BYTES,
    `expected the character at bytes ${characterOffset}-${characterEnd} to straddle ${READ_STREAM_CHUNK_BYTES}`,
  );
});

test("resume-cli export through the wrapper keeps a multibyte character that straddles the 64 KiB read boundary", () => {
  const workDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "resume-utf8-"));
  try {
    const resumePath = path.join(workDirectory, "boundary.yaml");
    const htmlPath = path.join(workDirectory, "boundary.html");
    fs.writeFileSync(
      resumePath,
      buildResumeYamlWithCharacterAcrossChunkBoundary(),
    );

    const exportResult = spawnSync(
      process.execPath,
      [
        WRAPPER_PATH,
        "export",
        "-r",
        resumePath,
        htmlPath,
        "--format",
        "html",
        "--theme",
        "paperalt",
      ],
      { cwd: workDirectory, encoding: "utf8", timeout: 60000 },
    );

    assert.equal(
      exportResult.status,
      0,
      `export failed\nstdout:\n${exportResult.stdout}\nstderr:\n${exportResult.stderr}`,
    );
    const html = fs.readFileSync(htmlPath, "utf8");
    assert.ok(html.includes(`前提と${SPLIT_CHARACTER}ずとも`));
    assert.ok(!html.includes("�"));
  } finally {
    fs.rmSync(workDirectory, { recursive: true, force: true });
  }
});
