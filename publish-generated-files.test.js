const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const SCRIPT_PATH = path.join(__dirname, "publish-generated-files.sh");

const REGENERATE_FROM_SOURCE = "cp source.txt generated/a.html";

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

const runPublish = (runner, regenerateCommand) => {
  const env = { ...process.env };
  delete env.PUBLISH_GENERATE_COMMAND;
  if (regenerateCommand !== undefined) {
    env.PUBLISH_GENERATE_COMMAND = regenerateCommand;
  }
  return spawnSync("bash", [SCRIPT_PATH], {
    cwd: runner,
    encoding: "utf8",
    env,
  });
};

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

test("regenerates from the latest main instead of publishing the stale generated output", () => {
  const { root, remote, runner, other } = createScenario();
  try {
    fs.writeFileSync(path.join(runner, "generated", "a.html"), "new\n");
    fs.writeFileSync(path.join(other, "source.txt"), "v2\n");
    git(other, "commit", "-am", "concurrent change");
    git(other, "push", "origin", "main");
    const concurrentSha = git(other, "rev-parse", "HEAD");

    const result = runPublish(runner, REGENERATE_FROM_SOURCE);

    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.equal(git(remote, "show", "main:source.txt"), "v2");
    assert.equal(git(remote, "show", "main:generated/a.html"), "v2");
    git(remote, "merge-base", "--is-ancestor", concurrentSha, "main");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("replaces a generated change that landed on main with the output regenerated from the latest inputs", () => {
  const { root, remote, runner, other } = createScenario();
  try {
    fs.writeFileSync(path.join(runner, "generated", "a.html"), "regenerated\n");
    fs.writeFileSync(path.join(other, "generated", "a.html"), "other\n");
    git(other, "commit", "-am", "concurrent generated change");
    git(other, "push", "origin", "main");

    const result = runPublish(runner, REGENERATE_FROM_SOURCE);

    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.equal(git(remote, "show", "main:generated/a.html"), "v1");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("publishes nothing and exits 0 when regeneration from the latest main matches main", () => {
  const { root, remote, runner, other } = createScenario();
  try {
    fs.writeFileSync(path.join(runner, "generated", "a.html"), "stale\n");
    fs.writeFileSync(path.join(other, "source.txt"), "v2\n");
    fs.writeFileSync(path.join(other, "generated", "a.html"), "v2\n");
    git(other, "commit", "-am", "concurrent change with matching output");
    git(other, "push", "origin", "main");
    const concurrentSha = git(other, "rev-parse", "HEAD");

    const result = runPublish(runner, REGENERATE_FROM_SOURCE);

    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.equal(git(remote, "rev-parse", "main"), concurrentSha);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("refuses to publish a replayed generated commit when no regeneration command is set", () => {
  const { root, remote, runner, other } = createScenario();
  try {
    fs.writeFileSync(path.join(runner, "generated", "a.html"), "new\n");
    fs.writeFileSync(path.join(other, "source.txt"), "v2\n");
    git(other, "commit", "-am", "concurrent change");
    git(other, "push", "origin", "main");
    const concurrentSha = git(other, "rev-parse", "HEAD");

    const result = runPublish(runner);

    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(result.stdout, /PUBLISH_GENERATE_COMMAND is not set/);
    assert.equal(git(remote, "rev-parse", "main"), concurrentSha);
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

    const result = runPublish(runner, "printf 'new\\n' > generated/a.html");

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

test("reports its own error and exits 1 without publishing when regeneration fails", () => {
  const { root, remote, runner, other } = createScenario();
  try {
    fs.writeFileSync(path.join(runner, "generated", "a.html"), "new\n");
    fs.writeFileSync(path.join(other, "source.txt"), "v2\n");
    git(other, "commit", "-am", "concurrent change");
    git(other, "push", "origin", "main");
    const concurrentSha = git(other, "rev-parse", "HEAD");

    const result = runPublish(runner, "echo 'pdf check failed' >&2; exit 3");

    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(result.stdout, /regeneration from origin\/main failed/);
    assert.equal(git(remote, "rev-parse", "main"), concurrentSha);
    assert.equal(
      git(runner, "status", "--porcelain", "--untracked-files=no"),
      "",
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("discards stale untracked generated files before regenerating", () => {
  const { root, remote, runner, other } = createScenario();
  try {
    fs.writeFileSync(path.join(runner, "generated", "a.html"), "new\n");
    fs.writeFileSync(path.join(runner, "generated", "stale.pdf"), "stale\n");
    fs.writeFileSync(path.join(other, "other.txt"), "concurrent\n");
    git(other, "add", "other.txt");
    git(other, "commit", "-m", "concurrent change");
    git(other, "push", "origin", "main");

    const result = runPublish(runner, REGENERATE_FROM_SOURCE);

    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.equal(git(remote, "show", "main:other.txt"), "concurrent");
    assert.equal(git(remote, "show", "main:generated/a.html"), "v1");
    assert.equal(
      git(remote, "ls-tree", "--name-only", "main", "generated/stale.pdf"),
      "",
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("fails without reporting success when the generated commit itself is rejected", () => {
  const { root, remote, runner } = createScenario();
  try {
    const hookPath = path.join(runner, ".git", "hooks", "pre-commit");
    fs.writeFileSync(hookPath, "#!/bin/sh\necho blocked >&2\nexit 1\n");
    fs.chmodSync(hookPath, 0o755);
    const remoteHeadBefore = git(remote, "rev-parse", "main");
    fs.writeFileSync(path.join(runner, "generated", "a.html"), "new\n");

    const result = runPublish(runner);

    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.doesNotMatch(result.stdout, /No changes to commit/);
    assert.equal(git(remote, "rev-parse", "main"), remoteHeadBefore);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("fails without publishing when the second generated commit, made after regeneration, is rejected", () => {
  const { root, remote, runner, other } = createScenario();
  try {
    const counter = path.join(root, "commit-count");
    const hookPath = path.join(runner, ".git", "hooks", "pre-commit");
    fs.writeFileSync(
      hookPath,
      `#!/bin/sh\nn=$(cat "${counter}" 2>/dev/null || echo 0)\nn=$((n + 1))\necho "$n" > "${counter}"\n[ "$n" -lt 2 ]\n`,
    );
    fs.chmodSync(hookPath, 0o755);
    fs.writeFileSync(path.join(runner, "generated", "a.html"), "new\n");
    fs.writeFileSync(path.join(other, "source.txt"), "v2\n");
    git(other, "commit", "-am", "concurrent change");
    git(other, "push", "origin", "main");
    const concurrentSha = git(other, "rev-parse", "HEAD");

    const result = runPublish(runner, REGENERATE_FROM_SOURCE);

    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.doesNotMatch(result.stdout, /nothing to publish/);
    assert.equal(git(remote, "rev-parse", "main"), concurrentSha);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
