import { describe, it, expect } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { auditConfigFile } from "../src/run.js";
import type { AuditResult } from "../src/engine/audit.js";

const CSS =
  ":root { --bg: #ffffff; --c1: #1f4e8c; --c2: #b03a2e; }\n" +
  "@media (prefers-color-scheme: dark) { :root { --bg: #0b0b0b; } }";

function setup(extra: Record<string, unknown> = {}): string {
  const dir = mkdtempSync(join(tmpdir(), "chartaudit-notes-"));
  writeFileSync(join(dir, "tokens.css"), CSS);
  const path = join(dir, "chartaudit.config.json");
  writeFileSync(
    path,
    JSON.stringify({ tokens: "tokens.css", categorical: ["--c1", "--c2"], background: "--bg", ...extra })
  );
  return path;
}

describe("conditional blocks the audit skipped are named", () => {
  it("a skipped dark-mode block is noted, and the light value is audited", () => {
    const notes: string[] = [];
    const r = auditConfigFile(setup(), undefined, (n) => notes.push(n));
    expect((r as AuditResult).background.hex).toBe("#ffffff");
    expect(notes).toEqual([
      "tokens.css:2: a :root block inside @media (prefers-color-scheme: dark) was not read. Conditional blocks are skipped.",
    ]);
  });

  it("a themed config notes each skipped block once, not once per theme", () => {
    const notes: string[] = [];
    auditConfigFile(setup({ themes: { a: {}, b: {} } }), undefined, (n) => notes.push(n));
    expect(notes).toHaveLength(1);
  });

  it("a block one theme reads is not reported as skipped by the others", () => {
    const notes: string[] = [];
    const r = auditConfigFile(
      setup({ themes: { light: {}, dark: { media: "(prefers-color-scheme: dark)" } } }),
      undefined,
      (n) => notes.push(n)
    );
    expect(notes).toEqual([]);
    expect("themes" in r && r.themes.dark!.background.hex).toBe("#0b0b0b");
  });

  it("a theme reading another query leaves the note in place", () => {
    const notes: string[] = [];
    auditConfigFile(setup({ themes: { light: {}, print: { media: "print" } } }), undefined, (n) => notes.push(n));
    expect(notes).toHaveLength(1);
  });
});
