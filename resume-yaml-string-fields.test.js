const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const YAML = require("yamljs");

const RESUME_FILES = ["resume.ja.yaml", "resume.en.yaml"];
const TEXT_FIELDS = new Set([
  "name",
  "label",
  "company",
  "position",
  "summary",
  "highlights",
  "language",
  "fluency",
  "city",
  "region",
]);

const findNonStringTextPaths = (node, nodePath, insideTextField) => {
  if (Array.isArray(node)) {
    return node.flatMap((child, index) =>
      findNonStringTextPaths(child, `${nodePath}[${index}]`, insideTextField),
    );
  }
  if (node !== null && typeof node === "object") {
    if (insideTextField) {
      return [nodePath];
    }
    return Object.entries(node)
      .filter(([key, child]) => !(key === "highlights" && child === null))
      .flatMap(([key, child]) =>
        findNonStringTextPaths(
          child,
          `${nodePath}.${key}`,
          TEXT_FIELDS.has(key),
        ),
      );
  }
  if (insideTextField && typeof node !== "string") {
    return [nodePath];
  }
  return [];
};

describe("resume text fields stay strings", () => {
  for (const fileName of RESUME_FILES) {
    it(`${fileName} has no human-readable field parsed as a non-string`, () => {
      const parsed = YAML.load(path.join(__dirname, fileName));
      assert.deepEqual(findNonStringTextPaths(parsed, fileName, false), []);
    });
  }
});
