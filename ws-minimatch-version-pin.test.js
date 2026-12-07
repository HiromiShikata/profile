const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const MINIMUM_PATCHED_WS_VERSION = "8.23.0";
const MINIMUM_PATCHED_MINIMATCH_ELEVEN_VERSION = "11.0.10";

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

const findInstalledPackageEntries = (packageLockJson, packageName) => {
  const packages = packageLockJson.packages ?? {};
  return Object.entries(packages).filter(
    ([packagePath, packageValue]) =>
      (packagePath === `node_modules/${packageName}` ||
        packagePath.endsWith(`/node_modules/${packageName}`)) &&
      typeof packageValue === "object" &&
      packageValue !== null &&
      typeof packageValue.version === "string",
  );
};

const readPackageLockJson = () =>
  JSON.parse(
    fs.readFileSync(path.join(__dirname, "package-lock.json"), "utf8"),
  );

test("every installed ws package entry in package-lock.json is patched against GHSA-37g9-w4hg-h9qr (version >= 8.23.0)", () => {
  const installedWsEntries = findInstalledPackageEntries(
    readPackageLockJson(),
    "ws",
  );

  assert.ok(
    installedWsEntries.length > 0,
    "expected to find at least one installed ws package entry in package-lock.json, found none",
  );

  for (const [packagePath, packageValue] of installedWsEntries) {
    assert.ok(
      isSemverGreaterThanOrEqual(
        packageValue.version,
        MINIMUM_PATCHED_WS_VERSION,
      ),
      `${packagePath} resolves to ws@${packageValue.version}, which is below the patched version ${MINIMUM_PATCHED_WS_VERSION} required by GHSA-37g9-w4hg-h9qr`,
    );
  }
});

test("every installed minimatch 11.x package entry in package-lock.json is patched against GHSA-c859-jr93-m5j4, GHSA-cf2h-pxjq-68xw, GHSA-hqmv-qgp3-jx75 and GHSA-3924-r96c-gp9w (version >= 11.0.10)", () => {
  const installedMinimatchElevenEntries = findInstalledPackageEntries(
    readPackageLockJson(),
    "minimatch",
  ).filter(([, packageValue]) => parseVersion(packageValue.version)[0] === 11);

  assert.ok(
    installedMinimatchElevenEntries.length > 0,
    "expected to find at least one installed minimatch 11.x package entry in package-lock.json, found none",
  );

  for (const [packagePath, packageValue] of installedMinimatchElevenEntries) {
    assert.ok(
      isSemverGreaterThanOrEqual(
        packageValue.version,
        MINIMUM_PATCHED_MINIMATCH_ELEVEN_VERSION,
      ),
      `${packagePath} resolves to minimatch@${packageValue.version}, which is below the patched version ${MINIMUM_PATCHED_MINIMATCH_ELEVEN_VERSION} required by GHSA-c859-jr93-m5j4, GHSA-cf2h-pxjq-68xw, GHSA-hqmv-qgp3-jx75 and GHSA-3924-r96c-gp9w`,
    );
  }
});
