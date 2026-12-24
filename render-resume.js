#!/usr/bin/env node
"use strict";

/* Renders a JSON Resume YAML file to HTML or PDF with a JSON Resume theme. Usage:   node render-resume.js -r <resume.yaml> <output.html|output.pdf> --format <html|pdf> --theme <theme> The theme is the short name of a jsonresume-theme-* package (for example `paperalt`). The output file's extension must match --format. Set RESUME_PUPPETEER_NO_SANDBOX=1 to launch Chrome with --no-sandbox (CI, containers). */

const fs = require("node:fs");
const path = require("node:path");
const yaml = require("yaml-js");
const puppeteer = require("puppeteer");

const FORMATS = new Set(["html", "pdf"]);
const FLAGS_WITH_VALUE = new Set(["-r", "--format", "--theme"]);

const fail = (message) => {
  console.error(message);
  process.exit(1);
};

const parseArguments = (argv) => {
  const options = {};
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const argument = argv[i];
    if (FLAGS_WITH_VALUE.has(argument)) {
      if (i + 1 >= argv.length) fail(`Missing value for ${argument}`);
      options[argument] = argv[i + 1];
      i++;
    } else if (argument.startsWith("-")) {
      fail(`Unknown option: ${argument}`);
    } else {
      positional.push(argument);
    }
  }
  if (!options["-r"]) fail("Missing -r <resume.yaml>");
  if (!FORMATS.has(options["--format"])) fail("--format must be html or pdf");
  if (!options["--theme"]) fail("Missing --theme <theme>");
  if (positional.length !== 1) fail("Give exactly one output path");
  const outputPath = positional[0];
  if (path.extname(outputPath).toLowerCase() !== `.${options["--format"]}`) {
    fail(
      `The output path must end with .${options["--format"]}: ${outputPath}`,
    );
  }
  return {
    resumePath: options["-r"],
    format: options["--format"],
    themeName: options["--theme"],
    outputPath: path.resolve(process.cwd(), outputPath),
  };
};

/* Entries of projects[] get their text under both `summary` and the deprecated `description`, so a theme that reads either field renders it. */
const withProjectSummaries = (resume) => {
  if (!resume || !Array.isArray(resume.projects)) return resume;
  return {
    ...resume,
    projects: resume.projects.map((project) => {
      const text = project?.summary ?? project?.description;
      return text === undefined
        ? project
        : { ...project, summary: text, description: text };
    }),
  };
};

const loadTheme = (themeName) => {
  const candidates = [themeName, `jsonresume-theme-${themeName}`];
  for (const candidate of candidates) {
    try {
      const theme = require(
        require.resolve(candidate, { paths: [process.cwd(), __dirname] }),
      );
      if (typeof theme?.render !== "function") {
        fail(`Theme ${candidate} does not export render()`);
      }
      return theme;
    } catch (error) {
      if (error.code !== "MODULE_NOT_FOUND") throw error;
    }
  }
  return fail(`Theme not found: ${themeName}`);
};

const renderHtml = (theme, resume) =>
  theme.render(withProjectSummaries(resume));

const writePdf = async (theme, html, outputPath) => {
  const launchArguments = process.env.RESUME_PUPPETEER_NO_SANDBOX
    ? ["--no-sandbox"]
    : [];
  const browser = await puppeteer.launch({ args: launchArguments });
  try {
    const page = await browser.newPage();
    await page.emulateMediaType(
      (theme.pdfRenderOptions && theme.pdfRenderOptions.mediaType) || "screen",
    );
    await page.goto(
      `data:text/html;base64,${Buffer.from(html, "utf8").toString("base64")}`,
      { waitUntil: "networkidle0" },
    );
    if (theme.pdfViewport) {
      await page.setViewport(theme.pdfViewport);
    }
    await page.pdf({
      path: outputPath,
      format: "Letter",
      printBackground: true,
      ...theme.pdfRenderOptions,
    });
  } finally {
    await browser.close();
  }
};

const main = async () => {
  const { resumePath, format, themeName, outputPath } = parseArguments(
    process.argv.slice(2),
  );
  const resume = yaml.load(
    fs.readFileSync(path.resolve(process.cwd(), resumePath), "utf8"),
  );
  const theme = loadTheme(themeName);
  const html = renderHtml(theme, resume);
  if (format === "html") {
    fs.writeFileSync(outputPath, html, "utf8");
  } else {
    await writePdf(theme, html, outputPath);
  }
  console.log(`Done! Find your new ${format} resume at:\n ${outputPath}`);
};

main().catch((error) => {
  console.error(error && error.message ? error.message : error);
  process.exit(1);
});
