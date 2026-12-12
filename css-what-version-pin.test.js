const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const MINIMUM_PATCHED_CSS_WHAT_VERSION = "8.1.0";

const parseVersion = (version) => version.split(".").map(Number);

const isSemverGreaterThanOrEqual = (actualVersion, minimumVersion) => {
  const actualParts = parseVersion(actualVersion);
  const minimumParts = parseVersion(minimumVersion);
  const partCount = Math.max(actualParts.length, minimumParts.length);
  for (let index = 0; index < partCount; index += 1) {
    const actualPart = actualParts[index] ?? 0;
    const minimumPart = minimumParts[index] ?? 0;
    if (actualPart > minimumPart) {
      return true;
    }
    if (actualPart < minimumPart) {
      return false;
    }
  }
  return true;
};

const findInstalledCssWhatPackageEntries = (packageLockJson) => {
  const packages = packageLockJson.packages ?? {};
  return Object.entries(packages).filter(
    ([packagePath, packageValue]) =>
      (packagePath === "node_modules/css-what" ||
        packagePath.endsWith("/node_modules/css-what")) &&
      typeof packageValue === "object" &&
      packageValue !== null &&
      typeof packageValue.version === "string",
  );
};

test("every installed css-what package entry in package-lock.json is patched against GHSA-4x64-245j-54h4 (version >= 8.1.0)", () => {
  const packageLockPath = path.join(__dirname, "package-lock.json");
  const packageLockJson = JSON.parse(fs.readFileSync(packageLockPath, "utf8"));

  const installedCssWhatEntries =
    findInstalledCssWhatPackageEntries(packageLockJson);

  assert.ok(
    installedCssWhatEntries.length > 0,
    "expected to find at least one installed css-what package entry in package-lock.json, found none",
  );

  for (const [packagePath, packageValue] of installedCssWhatEntries) {
    assert.ok(
      isSemverGreaterThanOrEqual(
        packageValue.version,
        MINIMUM_PATCHED_CSS_WHAT_VERSION,
      ),
      `${packagePath} resolves to css-what@${packageValue.version}, which is below the patched version ${MINIMUM_PATCHED_CSS_WHAT_VERSION} required by GHSA-4x64-245j-54h4`,
    );
  }
});
