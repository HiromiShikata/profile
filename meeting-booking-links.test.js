const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const yaml = require("yaml-js");
const {
  OLD_HOST_PATTERN,
  MAX_REDIRECTS,
  readRepoFile,
  extractReadmeMeetingUrl,
  extractResumeMeetingUrl,
  requestOnce,
  followRedirects,
} = require("./meeting-booking-links.helpers");

const README_NEW_URL = "https://calendar.app.google/kyuVrUq3Kqu7JhfMA";
const RESUME_NEW_URL = "https://calendar.app.google/ToZgJyJXy7GNN57M6";

const RESUME_THEME = "paperalt";
const GENERATE_TIMEOUT_MS = 120000;
const DEEPMERGE_BIN = path.join(
  __dirname,
  "node_modules",
  ".bin",
  "deepmerge-yaml",
);
const RENDER_RESUME_SCRIPT = path.join(__dirname, "render-resume.js");

// Mirrors the package.json generator entry points: generate:en and
// generate:ja deep-merge resume.base.yaml with a language overlay before
// rendering, and generate:short:ja renders resume.short.ja.yaml directly.
const GENERATOR_CASES = [
  {
    name: "generate:en",
    sources: ["resume.base.yaml", "resume.en.yaml"],
  },
  {
    name: "generate:ja",
    sources: ["resume.base.yaml", "resume.ja.yaml"],
  },
  {
    name: "generate:short:ja",
    sources: ["resume.short.ja.yaml"],
  },
];

const runGenerator = (outputDir, sources) => {
  let resumePath = path.join(__dirname, sources[0]);
  let mergedYamlPath;
  if (sources.length > 1) {
    const merged = spawnSync(
      DEEPMERGE_BIN,
      sources.map((source) => path.join(__dirname, source)),
      { cwd: outputDir, encoding: "utf8", timeout: GENERATE_TIMEOUT_MS },
    );
    assert.equal(merged.status, 0, merged.stdout + merged.stderr);
    mergedYamlPath = path.join(outputDir, "merged.yaml");
    fs.writeFileSync(mergedYamlPath, merged.stdout, "utf8");
    resumePath = mergedYamlPath;
  }
  const htmlPath = path.join(outputDir, "resume.html");
  const render = spawnSync(
    process.execPath,
    [
      RENDER_RESUME_SCRIPT,
      "-r",
      resumePath,
      htmlPath,
      "--format",
      "html",
      "--theme",
      RESUME_THEME,
    ],
    { cwd: outputDir, encoding: "utf8", timeout: GENERATE_TIMEOUT_MS },
  );
  assert.equal(render.status, 0, render.stdout + render.stderr);
  return { mergedYamlPath, htmlPath };
};

describe("meeting booking links", () => {
  it("README.md meeting link is the new booking page URL", () => {
    const url = extractReadmeMeetingUrl(readRepoFile("README.md"));
    assert.equal(url, README_NEW_URL);
  });

  it("resume.base.yaml meeting link is the new booking page URL", () => {
    const url = extractResumeMeetingUrl(readRepoFile("resume.base.yaml"));
    assert.equal(url, RESUME_NEW_URL);
  });

  it("resume.short.ja.yaml meeting link is the new booking page URL", () => {
    const url = extractResumeMeetingUrl(readRepoFile("resume.short.ja.yaml"));
    assert.equal(url, RESUME_NEW_URL);
  });

  it("each generator entry point writes a merged yaml and an html resume that link the new booking page and not the old host", () => {
    for (const generatorCase of GENERATOR_CASES) {
      const outputDir = fs.mkdtempSync(
        path.join(os.tmpdir(), "meeting-links-generator-"),
      );
      try {
        const { mergedYamlPath, htmlPath } = runGenerator(
          outputDir,
          generatorCase.sources,
        );
        if (mergedYamlPath) {
          const profiles = yaml.load(fs.readFileSync(mergedYamlPath, "utf8"))
            .basics.profiles;
          const meeting = profiles.find(
            (profile) => profile.network === "Meeting (30min)",
          );
          assert.equal(
            meeting?.url,
            RESUME_NEW_URL,
            `${generatorCase.name} merged yaml must keep the Meeting url`,
          );
        }
        const html = fs.readFileSync(htmlPath, "utf8");
        assert.ok(
          html.includes(`href="${RESUME_NEW_URL}"`),
          `${generatorCase.name} html must link ${RESUME_NEW_URL}`,
        );
        assert.doesNotMatch(
          html,
          OLD_HOST_PATTERN,
          `${generatorCase.name} html must not contain the old host`,
        );
      } finally {
        fs.rmSync(outputDir, { recursive: true, force: true });
      }
    }
  });
});

describe("meeting booking link transport error branches on localhost", () => {
  let server;
  let baseUrl;

  before(async () => {
    server = http.createServer((request, response) => {
      if (request.url === "/loop") {
        response.writeHead(302, { Location: "/loop" });
        response.end();
        return;
      }
      if (request.url === "/hang") {
        return;
      }
      response.writeHead(200);
      response.end("ok");
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });

  it("followRedirects rejects a redirect loop longer than the redirect limit", async () => {
    await assert.rejects(followRedirects(`${baseUrl}/loop`), (error) =>
      error.message.startsWith(
        `more than ${MAX_REDIRECTS} redirects from ${baseUrl}/loop: `,
      ),
    );
  });

  it("requestOnce rejects when the server does not respond within the timeout", async () => {
    await assert.rejects(
      requestOnce(`${baseUrl}/hang`, 100),
      (error) => error.message === `timeout requesting ${baseUrl}/hang`,
    );
  });
});
