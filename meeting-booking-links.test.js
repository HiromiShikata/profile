const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const https = require("node:https");
const path = require("node:path");

const OLD_SERVICE_NAME = "appoint" + "let";
const OLD_HOST_PATTERN = new RegExp(
  "[a-z0-9.-]*" + OLD_SERVICE_NAME + "\\.[a-z]+",
  "i",
);

const README_NEW_URL = "https://calendar.app.google/kyuVrUq3Kqu7JhfMA";
const RESUME_NEW_URL = "https://calendar.app.google/ToZgJyJXy7GNN57M6";

const MAX_REDIRECTS = 5;
const REQUEST_TIMEOUT_MS = 20000;

const readRepoFile = (relativePath) =>
  fs.readFileSync(path.join(__dirname, relativePath), "utf8");

const extractReadmeMeetingUrl = (markdown) => {
  const match = markdown.match(/\[Meeting\]\((https:\/\/[^)\s]+)\)/);
  assert.ok(match, "README.md must contain a [Meeting](https://...) link");
  return match[1];
};

const extractResumeMeetingUrl = (yamlText) => {
  const match = yamlText.match(
    /network: Meeting[^\n]*\n\s*username: [^\n]*\n\s*url: (\S+)/,
  );
  assert.ok(match, "resume file must contain a Meeting profile url");
  return match[1];
};

const requestOnce = (url) =>
  new Promise((resolve, reject) => {
    const request = https.get(url, { timeout: REQUEST_TIMEOUT_MS }, (res) => {
      res.resume();
      resolve({ statusCode: res.statusCode, location: res.headers.location });
    });
    request.on("timeout", () =>
      request.destroy(new Error(`timeout requesting ${url}`)),
    );
    request.on("error", reject);
  });

const followRedirects = async (startUrl) => {
  const chain = [];
  let current = startUrl;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    chain.push(current);
    const { statusCode, location } = await requestOnce(current);
    if (statusCode >= 300 && statusCode < 400 && location) {
      current = new URL(location, current).toString();
      continue;
    }
    return { chain, statusCode };
  }
  throw new Error(
    `more than ${MAX_REDIRECTS} redirects from ${startUrl}: ${chain.join(" -> ")}`,
  );
};

const assertBookingPageReachable = async (startUrl) => {
  const { chain, statusCode } = await followRedirects(startUrl);
  assert.equal(
    statusCode,
    200,
    `${startUrl} must end on a booking page with status 200, chain: ${chain.join(" -> ")}`,
  );
  for (const url of chain) {
    assert.doesNotMatch(url, OLD_HOST_PATTERN);
  }
};

describe("meeting booking links", () => {
  it("README.md meeting link opens the new booking page and not the old host", async () => {
    const url = extractReadmeMeetingUrl(readRepoFile("README.md"));
    await assertBookingPageReachable(url);
    assert.equal(url, README_NEW_URL);
  });

  it("resume.base.yaml meeting link opens the new booking page and not the old host", async () => {
    const url = extractResumeMeetingUrl(readRepoFile("resume.base.yaml"));
    await assertBookingPageReachable(url);
    assert.equal(url, RESUME_NEW_URL);
  });

  it("resume.short.ja.yaml meeting link opens the new booking page and not the old host", async () => {
    const url = extractResumeMeetingUrl(readRepoFile("resume.short.ja.yaml"));
    await assertBookingPageReachable(url);
    assert.equal(url, RESUME_NEW_URL);
  });
});
