import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { HELP } from "../src/help.js";

const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");

/** GitHub's heading anchor: lowercase, punctuation dropped, each space a hyphen. */
function githubSlug(heading: string): string {
  return heading
    .toLowerCase()
    .replace(/[^\p{L}\p{N} _-]/gu, "")
    .replace(/ /g, "-");
}

function anchorsOf(markdown: string): Set<string> {
  const seen = new Map<string, number>();
  const out = new Set<string>();
  for (const m of markdown.matchAll(/^#{1,6}\s+(.+?)\s*$/gm)) {
    const base = githubSlug(m[1]!);
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    out.add(n === 0 ? base : `${base}-${n}`);
  }
  return out;
}

const FILES = ["README.md", "CHANGELOG.md", ...readdirSync(join(ROOT, "docs")).filter((f) => f.endsWith(".md")).map((f) => `docs/${f}`)];

describe("documentation links and flags", () => {
  it("githubSlug matches GitHub's rendered anchors", () => {
    // From GitHub's own rendering of this README, 2026-12-08.
    expect(githubSlug("Four ways in. Pick yours.")).toBe("four-ways-in-pick-yours");
    expect(githubSlug("1 · Try a palette (nothing to install)")).toBe("1--try-a-palette-nothing-to-install");
    expect(githubSlug("4 · Wire it into an agent (MCP)")).toBe("4--wire-it-into-an-agent-mcp");
  });

  it("every in-repo anchor in the Markdown resolves", () => {
    const broken: string[] = [];
    for (const file of FILES) {
      const text = readFileSync(join(ROOT, file), "utf8");
      for (const m of text.matchAll(/\]\(([^)\s]*?)#([^)\s]+)\)/g)) {
        const target = m[1] ? join(dirname(file), m[1]) : file;
        if (!target.endsWith(".md") || /^[a-z]+:/i.test(m[1]!)) continue;
        if (!anchorsOf(readFileSync(join(ROOT, target), "utf8")).has(m[2]!)) broken.push(`${file}: ${m[1]}#${m[2]}`);
      }
    }
    expect(broken).toEqual([]);
  });

  it("--help and the README's flag table name the same flags", () => {
    const options = HELP.slice(HELP.indexOf("OPTIONS"), HELP.indexOf("CHECKS"));
    const fromHelp = new Set(options.match(/--[a-z]+/g));
    const readme = readFileSync(join(ROOT, "README.md"), "utf8");
    const table = readme.slice(readme.indexOf("| flag | what it does |"));
    const rows = table.slice(0, table.indexOf("\n\n")).split("\n").map((r) => r.split("|")[1] ?? "");
    const fromReadme = new Set(rows.join(" ").match(/--[a-z]+/g));
    expect([...fromReadme].sort()).toEqual([...fromHelp].sort());
  });
});
