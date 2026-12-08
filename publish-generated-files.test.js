const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const SCRIPT_PATH = path.join(__dirname, "publish-generated-files.sh");

const git = (cwd, ...args) => {
  const result = spawnSync("git", args, { cwd, encoding: "utf8" });
  assert.equal(
    result.status,
    0,
    `git ${args.join(" ")} failed: ${result.stderr}`,
  );
  return result.stdout.trim();
};

const configureIdentity = (cwd) => {
  git(cwd, "config", "user.name", "test");
  git(cwd, "config", "user.email", "test@example.com");
};

const createScenario = () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "publish-"));
  const remote = path.join(root, "remote.git");
  const seed = path.join(root, "seed");
  const runner = path.join(root, "runner");
  const other = path.join(root, "other");
  git(root, "init", "--bare", "--initial-branch=main", remote);
  git(root, "clone", remote, seed);
  configureIdentity(seed);
  git(seed, "checkout", "-b", "main");
  fs.mkdirSync(path.join(seed, "generated"));
  fs.writeFileSync(path.join(seed, "generated", "a.html"), "old\n");
  fs.writeFileSync(path.join(seed, "source.txt"), "v1\n");
  git(seed, "add", ".");
  git(seed, "commit", "-m", "initial");
  git(seed, "push", "origin", "main");
  git(root, "clone", remote, runner);
  git(root, "clone", remote, other);
  configureIdentity(runner);
  configureIdentity(other);
  return { root, remote, runner, other };
};

const runPublish = (runner) =>
  spawnSync("bash", [SCRIPT_PATH], { cwd: runner, encoding: "utf8" });

test("pushes the generated commit when main has not moved", () => {
  const { root, remote, runner } = createScenario();
  try {
    fs.writeFileSync(path.join(runner, "generated", "a.html"), "new\n");
    const result = runPublish(runner);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.equal(git(remote, "show", "main:generated/a.html"), "new");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("does nothing when generation changed no file", () => {
  const { root, remote, runner } = createScenario();
  try {
    const before = git(remote, "rev-parse", "main");
    const result = runPublish(runner);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.equal(git(remote, "rev-parse", "main"), before);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("keeps a commit that landed on main during generation instead of erasing it", () => {
  const { root, remote, runner, other } = createScenario();
  try {
    fs.writeFileSync(path.join(runner, "generated", "a.html"), "new\n");
    fs.writeFileSync(path.join(other, "source.txt"), "v2\n");
    git(other, "commit", "-am", "concurrent change");
    git(other, "push", "origin", "main");
    const concurrentSha = git(other, "rev-parse", "HEAD");

    const result = runPublish(runner);

    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.equal(git(remote, "show", "main:source.txt"), "v2");
    assert.equal(git(remote, "show", "main:generated/a.html"), "new");
    git(remote, "merge-base", "--is-ancestor", concurrentSha, "main");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("prefers the regenerated file when the concurrent commit touched the same generated file", () => {
  const { root, remote, runner, other } = createScenario();
  try {
    fs.writeFileSync(path.join(runner, "generated", "a.html"), "regenerated\n");
    fs.writeFileSync(path.join(other, "generated", "a.html"), "other\n");
    git(other, "commit", "-am", "concurrent generated change");
    git(other, "push", "origin", "main");

    const result = runPublish(runner);

    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.equal(git(remote, "show", "main:generated/a.html"), "regenerated");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("fails after the maximum number of rejected pushes without reporting success", () => {
  const { root, remote, runner } = createScenario();
  try {
    const attemptsLog = path.join(root, "push-attempts.log");
    const hookPath = path.join(remote, "hooks", "pre-receive");
    fs.writeFileSync(
      hookPath,
      `#!/bin/sh\necho attempt >> "${attemptsLog}"\nexit 1\n`,
    );
    fs.chmodSync(hookPath, 0o755);
    const remoteHeadBefore = git(remote, "rev-parse", "main");
    fs.writeFileSync(path.join(runner, "generated", "a.html"), "new\n");

    const result = runPublish(runner);

    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(result.stdout, /push rejected 5 times/);
    assert.equal(
      fs.readFileSync(attemptsLog, "utf8").trim().split("\n").length,
      5,
    );
    assert.equal(git(remote, "rev-parse", "main"), remoteHeadBefore);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("aborts the replay and fails when the generated commit cannot be replayed onto the new main", () => {
  const { root, remote, runner, other } = createScenario();
  try {
    fs.writeFileSync(path.join(runner, "generated", "a.html"), "regenerated\n");
    git(other, "rm", "generated/a.html");
    git(other, "commit", "-m", "concurrent deletion of the generated file");
    git(other, "push", "origin", "main");
    const concurrentSha = git(other, "rev-parse", "HEAD");

    const result = runPublish(runner);

    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(result.stdout, /could not replay the generated commit/);
    assert.equal(git(remote, "rev-parse", "main"), concurrentSha);
    assert.equal(
      fs.existsSync(path.join(runner, ".git", "rebase-merge")),
      false,
    );
    assert.equal(
      git(runner, "status", "--porcelain", "--untracked-files=no"),
      "",
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

const leaveResumeWorkflowState = (runner) => {
  fs.mkdirSync(path.join(runner, ".render-jpcv"), { recursive: true });
  fs.writeFileSync(
    path.join(runner, "source.txt"),
    "rewritten by generation\n",
  );
  fs.writeFileSync(path.join(runner, ".render-jpcv", "photo.jpg"), "photo\n");
};

test("replays the generated commit when a tracked file outside generated is modified and an untracked file exists", () => {
  const { root, remote, runner, other } = createScenario();
  try {
    fs.writeFileSync(path.join(runner, "generated", "a.html"), "new\n");
    leaveResumeWorkflowState(runner);
    fs.writeFileSync(path.join(other, "other.txt"), "concurrent\n");
    git(other, "add", "other.txt");
    git(other, "commit", "-m", "concurrent change");
    git(other, "push", "origin", "main");
    const concurrentSha = git(other, "rev-parse", "HEAD");

    const result = runPublish(runner);

    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.equal(git(remote, "show", "main:other.txt"), "concurrent");
    assert.equal(git(remote, "show", "main:generated/a.html"), "new");
    assert.equal(git(remote, "show", "main:source.txt"), "v1");
    git(remote, "merge-base", "--is-ancestor", concurrentSha, "main");
    assert.equal(
      fs.readFileSync(path.join(runner, "source.txt"), "utf8"),
      "rewritten by generation\n",
    );
    assert.equal(
      fs.existsSync(path.join(runner, ".render-jpcv", "photo.jpg")),
      true,
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("reports its own error and exits 1 when the replay fails while local changes outside generated exist", () => {
  const { root, remote, runner, other } = createScenario();
  try {
    fs.writeFileSync(path.join(runner, "generated", "a.html"), "regenerated\n");
    leaveResumeWorkflowState(runner);
    git(other, "rm", "generated/a.html");
    git(other, "commit", "-m", "concurrent deletion of the generated file");
    git(other, "push", "origin", "main");
    const concurrentSha = git(other, "rev-parse", "HEAD");

    const result = runPublish(runner);

    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(result.stdout, /could not replay the generated commit/);
    assert.equal(git(remote, "rev-parse", "main"), concurrentSha);
    assert.equal(
      fs.readFileSync(path.join(runner, "source.txt"), "utf8"),
      "rewritten by generation\n",
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
