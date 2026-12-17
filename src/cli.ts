#!/usr/bin/env node
/**
 * CLI face. Zero-config trial path:
 *   npx chart-color-audit --colors "#4E79A7,#F28E2B" --bg "#fff"
 * CI path:
 *   npx chart-color-audit            (reads chartaudit.config.json)
 *   npx chart-color-audit --config path/to/config.json
 * MCP face:
 *   npx chart-color-audit mcp
 *
 * Exit codes: 0 = pass · 1 = hard failure · 2 = usage/input error · 3 = warnings only.
 */
import { runCli } from "./cli-run.js";

runCli(process.argv.slice(2), {
  stdout: (s) => void process.stdout.write(s),
  stderr: (s) => void process.stderr.write(s),
  isTTY: process.stdout.isTTY === true,
  env: process.env,
  cwd: process.cwd(),
}).then(
  (code) => {
    // The MCP server keeps the process alive on its own; everything else exits.
    if (!process.argv.slice(2).includes("mcp")) process.exitCode = code;
  },
  (e: unknown) => {
    process.stderr.write((e instanceof Error ? e.stack ?? e.message : String(e)) + "\n");
    process.exitCode = 2;
  }
);
