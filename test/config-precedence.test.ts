import { describe, it, expect } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadConfig } from "../src/config.js";

function config(tokens: Record<string, unknown> | null): string {
  const dir = mkdtempSync(join(tmpdir(), "chartaudit-prec-"));
  if (tokens) writeFileSync(join(dir, "tokens.json"), JSON.stringify(tokens));
  const path = join(dir, "chartaudit.config.json");
  writeFileSync(
    path,
    JSON.stringify({ ...(tokens ? { tokens: "tokens.json" } : {}), categorical: ["tan"], background: "#ffffff" })
  );
  return path;
}

describe("a token path that is also a CSS color name", () => {
  it("resolves to the token when the tokens file holds it", () => {
    expect(loadConfig(config({ tan: { $type: "color", $value: "#000000" } })).colors).toEqual(["#000000"]);
  });
  it("stays a literal when the tokens file does not hold it", () => {
    expect(loadConfig(config({ other: { $type: "color", $value: "#000000" } })).colors).toEqual(["tan"]);
  });
  it("is a literal with no tokens file", () => {
    expect(loadConfig(config(null)).colors).toEqual(["tan"]);
  });
});
