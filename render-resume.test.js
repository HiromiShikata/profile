const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const RENDER_PATH = path.join(__dirname, "render-resume.js");
const READ_STREAM_CHUNK_BYTES = 65536;
const LEADING_TEXT = "前提と";
const SPLIT_CHARACTER = "せ";
const TRAILING_TEXT = "ずとも";

const buildResumeYamlWithCharacterAcrossChunkBoundary = () => {
  const prefix = 'basics:\n  name: Boundary Test\n  summary: "';
  const paddingBytes =
    READ_STREAM_CHUNK_BYTES -
    Buffer.byteLength(prefix) -
    Buffer.byteLength(LEADING_TEXT) -
    1;
  return `${prefix}${"a".repeat(paddingBytes)}${LEADING_TEXT}${SPLIT_CHARACTER}${TRAILING_TEXT}"\n`;
};

test("the fixture places a multibyte character across the 64 KiB read boundary", () => {
  const yaml = Buffer.from(buildResumeYamlWithCharacterAcrossChunkBoundary());
  const characterOffset = yaml.indexOf(SPLIT_CHARACTER);
  const characterEnd = characterOffset + Buffer.byteLength(SPLIT_CHARACTER);
  assert.ok(
    characterOffset < READ_STREAM_CHUNK_BYTES &&
      characterEnd > READ_STREAM_CHUNK_BYTES,
    `expected the character at bytes ${characterOffset}-${characterEnd} to straddle ${READ_STREAM_CHUNK_BYTES}`,
  );
});

test("render-resume renders HTML with a multibyte character that straddles the 64 KiB read boundary", () => {
  const workDirectory = fs.mkdtempSync(
    path.join(os.tmpdir(), "render-resume-"),
  );
  try {
    const resumePath = path.join(workDirectory, "boundary.yaml");
    const htmlPath = path.join(workDirectory, "boundary.html");
    fs.writeFileSync(
      resumePath,
      buildResumeYamlWithCharacterAcrossChunkBoundary(),
    );

    const result = spawnSync(
      process.execPath,
      [
        RENDER_PATH,
        "-r",
        resumePath,
        htmlPath,
        "--format",
        "html",
        "--theme",
        "paperalt",
      ],
      { encoding: "utf8" },
    );

    assert.equal(result.status, 0, result.stderr);
    const html = fs.readFileSync(htmlPath, "utf8");
    assert.ok(
      html.includes(`${LEADING_TEXT}${SPLIT_CHARACTER}${TRAILING_TEXT}`),
      "the multibyte text must reach the HTML unchanged",
    );
  } finally {
    fs.rmSync(workDirectory, { recursive: true, force: true });
  }
});

test("render-resume rejects an output path whose extension does not match --format", () => {
  const result = spawnSync(
    process.execPath,
    [
      RENDER_PATH,
      "-r",
      "resume.ja.yaml",
      "out.pdf",
      "--format",
      "html",
      "--theme",
      "paperalt",
    ],
    { encoding: "utf8" },
  );

  assert.equal(result.status, 1);
  assert.match(result.stderr, /must end with \.html/);
});
