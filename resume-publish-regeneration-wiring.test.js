const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const YAML = require("yamljs");

const workflowPath = path.join(__dirname, ".github", "workflows", "resume.yml");
const generatorPath = path.join(__dirname, "generate-resume-files.sh");
const GENERATE_COMMAND = "./generate-resume-files.sh";

const workflow = YAML.load(workflowPath);
const steps = workflow.jobs.generate.steps;

const findStep = (predicate, description) => {
  const matches = steps.filter(predicate);
  assert.equal(matches.length, 1, `expected exactly one step: ${description}`);
  return matches[0];
};

describe("resume.yml regeneration wiring for publish-generated-files.sh", () => {
  it("runs the generator script as the generate step", () => {
    const generateStep = findStep(
      (step) =>
        typeof step.run === "string" && step.run.trim() === GENERATE_COMMAND,
      `run: ${GENERATE_COMMAND}`,
    );
    assert.equal(generateStep.run.trim(), GENERATE_COMMAND);
  });

  it("gives the publish step the same command so a rejected push regenerates from the latest main", () => {
    const publishStep = findStep(
      (step) =>
        typeof step.run === "string" &&
        step.run.includes("./publish-generated-files.sh"),
      "publish step",
    );
    assert.equal(publishStep.env.PUBLISH_GENERATE_COMMAND, GENERATE_COMMAND);
  });

  it("ships the generator script as an executable file in the repository root", () => {
    fs.accessSync(generatorPath, fs.constants.X_OK);
  });
});
