import { describe, it, expect } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { audit } from "../src/engine/audit.js";
import { auditConfigFile } from "../src/run.js";
import { renderText } from "../src/report/text.js";
import { renderMarkdown } from "../src/report/markdown.js";
import { renderGithub } from "../src/report/github.js";
import { renderSarif } from "../src/report/sarif.js";

const TABLEAU10 = ["#4E79A7", "#F28E2B", "#E15759", "#76B7B2", "#59A14F", "#EDC948", "#B07AA1", "#FF9DA7", "#9C755F", "#BAB0AC"];
const t10 = () => audit({ colors: TABLEAU10, background: "#fff" });

function tokenRun() {
  const dir = mkdtempSync(join(tmpdir(), "chartaudit-rep-"));
  writeFileSync(join(dir, "tokens.css"), ":root {\n  --bg: #ffffff;\n  --c1: #2456a4;\n  --c2: #f28e2b;\n}\n");
  const path = join(dir, "chartaudit.config.json");
  writeFileSync(path, JSON.stringify({ tokens: "tokens.css", categorical: ["--c1", "--c2"], background: "--bg", text: { label: "#999999" } }, null, 2));
  return { dir, result: auditConfigFile(path) };
}

describe("text report", () => {
  it("has no escape codes unless color is on", () => {
    expect(renderText(t10(), { color: false })).not.toContain("\x1b");
    expect(renderText(t10(), { color: true })).toContain("\x1b[48;2;78;121;167m");
  });
  it("keeps the verdict line", () => {
    expect(renderText(t10(), { color: false })).toMatch(/FAIL: \d+ findings/);
  });
});

describe("markdown report", () => {
  it("names the pair, the hexes and the contrast floor", () => {
    const md = renderMarkdown(t10());
    expect(md).toContain("### Chart color audit: fail");
    expect(md).toContain("| deutan | 0.7 | 3 (`#e15759`) and 5 (`#59a14f`) | 2 | FAIL |");
    expect(md).toContain("| 6 | `#edc948` | 1.61:1 | 3:1 |");
  });
  it("a single color prints n/a, never Infinity or null", () => {
    const md = renderMarkdown(JSON.parse(JSON.stringify(audit({ colors: ["#000"], background: "#fff" }))));
    expect(md).toContain("| normal | n/a | n/a | 2 | pass |");
    expect(md).not.toMatch(/Infinity|null|undefined/);
  });
  it("has sections for text roles and series-to-series contrast", () => {
    const md = renderMarkdown(audit({ colors: ["#2456a4", "#b03a2e"], background: "#fff", textRoles: { label: "#999" } }));
    expect(md).toContain("| Text role | Color | Contrast | Needs |");
    expect(md).toContain("Contrast between series: lowest");
  });
});

describe("GitHub annotations", () => {
  it("locate a token finding on its file and line", () => {
    const { dir, result } = tokenRun();
    const lines = renderGithub(result, dir).trim().split("\n");
    expect(lines).toContain("::error file=tokens.css,line=4,title=chart-color-audit contrast::contrast: slot 2 (#f28e2b) is 2.42:1 vs. background (needs ≥ 3:1, WCAG 2.2 SC 1.4.11). If a label, an outline or a table carries this series, say so (chart.labeled, chart.outlined or chart.table; --labeled, --outlined or --table) and this becomes a warning.");
    expect(lines.some((l) => l.startsWith("::error file=chartaudit.config.json,line=") && l.includes('text "label"'))).toBe(true);
  });
  it("without sources, annotate without a file", () => {
    expect(renderGithub(t10(), process.cwd()).split("\n")[0]).toMatch(/^::error title=chart-color-audit separation::/);
  });
  it("escape what workflow commands need escaped", () => {
    const out = renderGithub(audit({ colors: ["#fff"], background: "#fff", textRoles: { "50%\nx": "#fff" } }), process.cwd());
    expect(out).toContain('text "50%25%0Ax"');
  });
});

describe("SARIF", () => {
  it("is 2.1.0 with one rule per check and located results", () => {
    const { dir, result } = tokenRun();
    const sarif = JSON.parse(renderSarif(result, dir, "0.0.0-test"));
    expect(sarif.version).toBe("2.1.0");
    expect(sarif.$schema).toMatch(/sarif-2\.1\.0/);
    const run = sarif.runs[0];
    expect(run.tool.driver.name).toBe("chart-color-audit");
    expect(run.tool.driver.rules.map((r: { id: string }) => r.id)).toEqual([
      "separation", "contrast", "pair-contrast", "semantic", "text", "ramp-order", "ramp-step", "ramp-arms",
      "gamut", "grid", "label-contrast", "thin-mark", "use-of-color", "discriminability",
    ]);
    // Every result names a rule that exists and a place in the source.
    for (const r of run.results) {
      expect(r.ruleIndex).toBeGreaterThanOrEqual(0);
      expect(run.tool.driver.rules[r.ruleIndex].id).toBe(r.ruleId);
      expect(r.locations).toHaveLength(1);
    }
    const advisory = run.results.filter((r: { ruleId: string }) => r.ruleId === "use-of-color" || r.ruleId === "discriminability");
    for (const r of advisory) expect(r.level).toBe("note");
    const contrast = run.results.find((r: { ruleId: string }) => r.ruleId === "contrast");
    expect(contrast.level).toBe("error");
    expect(contrast.locations[0].physicalLocation.artifactLocation.uri).toBe("tokens.css");
    expect(contrast.locations[0].physicalLocation.region.startLine).toBe(4);
  });
  it("uses forward slashes in every uri", () => {
    const { dir, result } = tokenRun();
    const outside = relative(join(dir, "sub"), dir); // ".." from a deeper cwd
    const sarif = JSON.parse(renderSarif(result, join(dir, "sub"), "0"));
    for (const r of sarif.runs[0].results) expect(r.locations[0].physicalLocation.artifactLocation.uri).not.toContain("\\");
    expect(outside).toBe("..");
  });
});
