#!/usr/bin/env node
// Turns an audit result (the CLI's JSON report) into step outputs. The
// annotations and the job summary come from the CLI's own reports.
import { appendFileSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** A themed result as [name, result] pairs; a plain result as one pair named null. */
export function themesOf(result) {
  return result.themes ? Object.entries(result.themes) : [[null, result]];
}

/** Step outputs, as `name=value` lines. */
export function outputs(result) {
  const findings = themesOf(result).reduce((n, [, r]) => n + r.failures.length, 0);
  return [`verdict=${result.verdict === "pass" ? "pass" : "fail"}`, `findings=${findings}`];
}

function main(path) {
  const result = JSON.parse(readFileSync(path, "utf8"));
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, outputs(result).join("\n") + "\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv[2]);
}
