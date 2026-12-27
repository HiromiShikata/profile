const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const https = require("node:https");
const path = require("node:path");

const OLD_SERVICE_NAME = "appoint" + "let";
const OLD_HOST_PATTERN = new RegExp(
  "[a-z0-9.-]*" + OLD_SERVICE_NAME + "\\.[a-z]+",
  "i",
);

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

const requestOnce = (url, timeoutMs = REQUEST_TIMEOUT_MS) =>
  new Promise((resolve, reject) => {
    const client = new URL(url).protocol === "http:" ? http : https;
    const request = client.get(url, { timeout: timeoutMs }, (res) => {
      res.resume();
      resolve({ statusCode: res.statusCode, location: res.headers.location });
    });
    request.on("timeout", () =>
      request.destroy(new Error(`timeout requesting ${url}`)),
    );
    request.on("error", reject);
  });

const followRedirects = async (
  startUrl,
  { maxRedirects = MAX_REDIRECTS, timeoutMs = REQUEST_TIMEOUT_MS } = {},
) => {
  const chain = [];
  let current = startUrl;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    chain.push(current);
    const { statusCode, location } = await requestOnce(current, timeoutMs);
    if (statusCode >= 300 && statusCode < 400 && location) {
      current = new URL(location, current).toString();
      continue;
    }
    return { chain, statusCode };
  }
  throw new Error(
    `more than ${maxRedirects} redirects from ${startUrl}: ${chain.join(" -> ")}`,
  );
};

module.exports = {
  OLD_HOST_PATTERN,
  MAX_REDIRECTS,
  readRepoFile,
  extractReadmeMeetingUrl,
  extractResumeMeetingUrl,
  requestOnce,
  followRedirects,
};
