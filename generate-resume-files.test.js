const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const GENERATOR_PATH = path.join(__dirname, "generate-resume-files.sh");

test("installs dependencies from the checkout before any generation command runs", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "generate-"));
  try {
    const bin = path.join(root, "bin");
    const log = path.join(root, "npm-calls.log");
    fs.mkdirSync(bin);
    fs.mkdirSync(path.join(root, "generated", "resume"), { recursive: true });
    const npmStub = path.join(bin, "npm");
    fs.writeFileSync(
      npmStub,
      `#!/bin/sh\necho "npm $*" >> "${log}"\nif [ "$1" = "install" ]; then exit 0; fi\nexit 3\n`,
    );
    fs.chmodSync(npmStub, 0o755);

    const result = spawnSync("bash", [GENERATOR_PATH], {
      cwd: root,
      encoding: "utf8",
      env: { ...process.env, PATH: `${bin}:${process.env.PATH}` },
    });

    assert.notEqual(result.status, 0, result.stdout + result.stderr);
    assert.deepEqual(fs.readFileSync(log, "utf8").trim().split("\n"), [
      "npm install",
      "npm run generate:en",
    ]);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
