const fs = require("node:fs");
const path = require("node:path");

const RESUME_SOURCE_EXTENSIONS = new Set([".yaml", ".yml", ".json", ".jsonc"]);
const originalCreateReadStream = fs.createReadStream;

fs.createReadStream = (filePath, options) => {
  const isResumeSource =
    typeof filePath === "string" &&
    RESUME_SOURCE_EXTENSIONS.has(path.extname(filePath).toLowerCase());
  if (!isResumeSource) {
    return originalCreateReadStream(filePath, options);
  }
  const optionsObject =
    typeof options === "object" && options !== null ? options : {};
  return originalCreateReadStream(filePath, {
    ...optionsObject,
    encoding: "utf8",
  });
};

require("resume-cli/build/main.js");
