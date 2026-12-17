import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { audit } from "../src/engine/audit.js";
// @ts-expect-error plain ESM script shipped with the GitHub Action, no types
import { outputs } from "../action/summary.mjs";

const TABLEAU10 = [
  "#4E79A7", "#F28E2B", "#E15759", "#76B7B2", "#59A14F",
  "#EDC948", "#B07AA1", "#FF9DA7", "#9C755F", "#BAB0AC",
];
// The summary reads the CLI's --json output, so round-trip through JSON.
const roundTrip = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

describe("GitHub Action outputs", () => {
  it("a passing palette says pass with no findings", () => {
    const r = roundTrip(audit({ colors: ["#2456A4", "#B03A2E"], background: "#fff" }));
    expect(outputs(r)).toEqual(["verdict=pass", "findings=0", "warnings=0"]);
  });
  it("a failing palette counts its findings", () => {
    const r = roundTrip(audit({ colors: TABLEAU10, background: "#fff" }));
    expect(outputs(r)).toEqual(["verdict=fail", `findings=${r.failures.length}`, `warnings=${r.warnings.length}`]);
  });
  it("a themed result counts every theme's findings", () => {
    const a = roundTrip(audit({ colors: TABLEAU10, background: "#fff" }));
    const b = roundTrip(audit({ colors: ["#2456A4", "#B03A2E"], background: "#fff" }));
    expect(outputs({ verdict: "fail", themes: { a, b } })).toEqual(["verdict=fail", `findings=${a.failures.length}`, `warnings=${a.warnings.length + b.warnings.length}`]);
  });
});

describe("action/run.sh runs the CLI once", () => {
  const sh = readFileSync(new URL("../action/run.sh", import.meta.url), "utf8");
  it("sends every report from one run", () => {
    expect(sh.match(/"\$\{CLI\[@\]\}"/g)).toHaveLength(1);
    for (const r of ["json=$RESULT", "github=-", "markdown=$GITHUB_STEP_SUMMARY", "sarif=$INPUT_SARIF"]) expect(sh).toContain(r);
  });
});

describe("action.yml stays in step with the package", () => {
  it("defaults to the package version", () => {
    const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };
    const yml = readFileSync(new URL("../action.yml", import.meta.url), "utf8");
    const m = /\n {2}version:\n(?: {4}.*\n)*? {4}default: "([^"]+)"/.exec(yml);
    expect(m?.[1]).toBe(pkg.version);
  });
});
