import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { audit } from "../src/index.js";

const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };
const heading = `## Contract (${version.split(".")[0]}.0)`;
const section = readme.split(heading)[1]?.split("\n## ")[0] ?? "";

describe("the README contract", () => {
  it("is headed with the package's major version", () => {
    expect(readme).toContain(heading);
  });

  it("names exactly the top-level fields a real result has", () => {
    const named = [...section.matchAll(/^\| `(\w+)` \|/gm)].map((m) => m[1]).sort();
    const real = Object.keys(audit({ colors: ["#4E79A7", "#F28E2B"], background: "#fff" })).sort();
    expect(named).toEqual(real);
  });

  it("states the four exit codes", () => {
    for (const code of ["`0`", "`1`", "`2`", "`3`"]) expect(section).toContain(code);
  });
});
