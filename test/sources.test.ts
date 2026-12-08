import { describe, it, expect } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { auditConfigFile } from "../src/run.js";
import type { AuditResult } from "../src/engine/audit.js";
import type { ThemedAuditResult } from "../src/run.js";

const CSS = [
  ":root {",
  "  --bg: #ffffff;",
  "  --c1: #2456a4;",
  "  --c2: #f28e2b;",
  "}",
  "@media (prefers-color-scheme: dark) {",
  "  :root { --bg: #0b0b0b; }",
  "}",
].join("\n");

function write(config: Record<string, unknown>): string {
  const dir = mkdtempSync(join(tmpdir(), "chartaudit-src-"));
  writeFileSync(join(dir, "tokens.css"), CSS);
  const path = join(dir, "chartaudit.config.json");
  writeFileSync(path, JSON.stringify(config, null, 2));
  return path;
}

describe("each reference knows where it lives", () => {
  it("a CSS variable points at the line that declared it", () => {
    const path = write({ tokens: "tokens.css", categorical: ["--c1", "--c2"], background: "--bg" });
    const r = auditConfigFile(path) as AuditResult;
    expect(r.sources!.colors[1]).toEqual({ file: join(path, "..", "tokens.css"), line: 4 });
    expect(r.sources!.background).toEqual({ file: join(path, "..", "tokens.css"), line: 2 });
  });

  it("a literal points at the config line that holds it", () => {
    const path = write({ categorical: ["#2456a4", "#f28e2b"], background: "#ffffff" });
    const r = auditConfigFile(path) as AuditResult;
    // JSON.stringify(..., 2) puts "categorical" on line 2 and its items on 3 and 4.
    expect(r.sources!.colors[1]).toEqual({ file: path, line: 4 });
  });
});

describe("a theme can name a media query", () => {
  it("reads the dark :root inside it, and nothing is noted as skipped", () => {
    const path = write({
      tokens: "tokens.css",
      categorical: ["--c1", "--c2"],
      background: "--bg",
      themes: { light: {}, dark: { media: "(prefers-color-scheme: dark)" } },
    });
    const notes: string[] = [];
    const r = auditConfigFile(path, undefined, (n) => notes.push(n)) as ThemedAuditResult;
    expect(r.themes.light!.background.hex).toBe("#ffffff");
    expect(r.themes.dark!.background.hex).toBe("#0b0b0b");
    expect(r.themes.dark!.sources!.background.line).toBe(7);
    // The light theme skips the block, but the dark theme reads it: no note.
    expect(notes).toEqual([]);
  });

  it("rejects a media that is not a string", () => {
    const path = write({ tokens: "tokens.css", categorical: ["--c1"], background: "--bg", media: 3 });
    expect(() => auditConfigFile(path)).toThrow(/"media" must be a string/);
  });
});
