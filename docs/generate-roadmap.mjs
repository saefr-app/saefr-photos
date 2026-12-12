#!/usr/bin/env node
// Generates docs/roadmap.md from docs/roadmap.json (single source of truth).
// Usage: node docs/generate-roadmap.mjs [--check]
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const docsDir = dirname(fileURLToPath(import.meta.url));
const jsonPath = join(docsDir, "roadmap.json");
const mdPath = join(docsDir, "roadmap.md");

const ID_PATTERN = /^[a-z0-9-]+$/;
const VERSION_PATTERN = /^v[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z-.]+)?$/;
const PHASE_FIELDS = ["id", "name", "period", "version", "status", "released", "summary", "items"];
const POINT_FIELDS = ["title", "detail"];

function fail(message) {
  console.error(`roadmap: ${message}`);
  process.exit(1);
}

function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function checkKeys(obj, allowed, where) {
  for (const key of Object.keys(obj)) {
    if (!allowed.includes(key)) fail(`${where}: unknown field "${key}"`);
  }
  for (const key of allowed) {
    if (!(key in obj)) fail(`${where}: missing required field "${key}"`);
  }
}

function checkNonEmptyString(value, where) {
  if (typeof value !== "string") fail(`${where}: must be a string`);
  if (value.trim() === "") fail(`${where}: must not be empty`);
}

function validate(data) {
  if (!isPlainObject(data)) fail("roadmap.json: top level must be an object");
  checkKeys(data, ["version", "phases"], "roadmap.json");
  if (data.version !== 1) fail(`roadmap.json: "version" must be 1, got ${JSON.stringify(data.version)}`);
  if (!Array.isArray(data.phases) || data.phases.length === 0) {
    fail('roadmap.json: "phases" must be a non-empty array');
  }

  const seenIds = new Set();
  data.phases.forEach((phase, i) => {
    const where = `phases[${i}]`;
    if (!isPlainObject(phase)) fail(`${where}: must be an object`);
    checkKeys(phase, PHASE_FIELDS, where);

    checkNonEmptyString(phase.id, `${where}.id`);
    if (!ID_PATTERN.test(phase.id)) fail(`${where}.id: "${phase.id}" must match ^[a-z0-9-]+$`);
    if (seenIds.has(phase.id)) fail(`${where}.id: duplicate id "${phase.id}"`);
    seenIds.add(phase.id);

    for (const field of ["name", "period", "status", "summary"]) {
      checkNonEmptyString(phase[field], `${where}.${field}`);
    }
    checkNonEmptyString(phase.version, `${where}.version`);
    if (!VERSION_PATTERN.test(phase.version)) {
      fail(`${where}.version: "${phase.version}" must be a semver version such as v0.1.0-alpha`);
    }
    if (typeof phase.released !== "boolean") fail(`${where}.released: must be a boolean`);
    if (!Array.isArray(phase.items) || phase.items.length === 0) {
      fail(`${where}.items: must be a non-empty array`);
    }
    phase.items.forEach((point, j) => {
      const pointWhere = `${where}.items[${j}]`;
      if (!isPlainObject(point)) fail(`${pointWhere}: must be an object`);
      checkKeys(point, POINT_FIELDS, pointWhere);
      checkNonEmptyString(point.title, `${pointWhere}.title`);
      checkNonEmptyString(point.detail, `${pointWhere}.detail`);
    });
  });
}

function oneLine(value) {
  return value.replace(/\s+/g, " ").trim();
}

function tableCell(value) {
  return oneLine(value).replace(/\|/g, "\\|");
}

function render(data) {
  const lines = [
    "# Saefr Photos Roadmap",
    "",
    "> Generated from `docs/roadmap.json`. Do not edit by hand — run `node docs/generate-roadmap.mjs`.",
    "",
    "| Phase | Version | Target | Status |",
    "| --- | --- | --- | --- |",
  ];
  for (const phase of data.phases) {
    lines.push(
      `| ${tableCell(phase.name)} | ${tableCell(phase.version)} | ${tableCell(phase.period)} | ${tableCell(phase.status)} |`,
    );
  }
  for (const phase of data.phases) {
    lines.push("");
    lines.push(`## ${oneLine(phase.name)}`);
    lines.push("");
    lines.push(`Status: ${oneLine(phase.status)} · Target: ${oneLine(phase.period)} · Version: \`${oneLine(phase.version)}\``);
    lines.push("");
    lines.push(oneLine(phase.summary));
    lines.push("");
    for (const point of phase.items) {
      lines.push(`- **${oneLine(point.title)}:** ${oneLine(point.detail)}`);
    }
  }
  lines.push("");
  lines.push("For detailed issue tracking (`#44`–`#52`), see the [Post-Alpha Backlog](./post-alpha-backlog.md).");
  lines.push("");
  return lines.join("\n");
}

const args = process.argv.slice(2);
const check = args.includes("--check");
const unknown = args.filter((arg) => arg !== "--check");
if (unknown.length > 0) fail(`unknown argument(s): ${unknown.join(", ")} (usage: node docs/generate-roadmap.mjs [--check])`);

let data;
try {
  data = JSON.parse(readFileSync(jsonPath, "utf8"));
} catch (error) {
  fail(`cannot read/parse ${jsonPath}: ${error.message}`);
}
validate(data);
const generated = render(data);

if (check) {
  let current = null;
  try {
    current = readFileSync(mdPath, "utf8");
  } catch {
    fail("docs/roadmap.md is missing; run `node docs/generate-roadmap.mjs` to generate it");
  }
  if (current !== generated) {
    fail("docs/roadmap.md is out of sync with docs/roadmap.json; run `node docs/generate-roadmap.mjs` and commit the result");
  }
  console.log("roadmap.md is in sync with roadmap.json");
} else {
  writeFileSync(mdPath, generated, "utf8");
  console.log("Wrote docs/roadmap.md");
}
