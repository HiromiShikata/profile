const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  OLD_HOST_PATTERN,
  readRepoFile,
  extractReadmeMeetingUrl,
  extractResumeMeetingUrl,
  followRedirects,
} = require("./meeting-booking-links.helpers");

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

describe("meeting booking links live", () => {
  it("README.md meeting link resolves to a 200 booking page without the old host", async () => {
    const url = extractReadmeMeetingUrl(readRepoFile("README.md"));
    await assertBookingPageReachable(url);
  });

  it("resume.base.yaml meeting link resolves to a 200 booking page without the old host", async () => {
    const url = extractResumeMeetingUrl(readRepoFile("resume.base.yaml"));
    await assertBookingPageReachable(url);
  });

  it("resume.short.ja.yaml meeting link resolves to a 200 booking page without the old host", async () => {
    const url = extractResumeMeetingUrl(readRepoFile("resume.short.ja.yaml"));
    await assertBookingPageReachable(url);
  });
});
