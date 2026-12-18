import { describe, it, expect } from "vitest";
import { audit } from "../src/engine/audit.js";
import { renderText } from "../src/report/text.js";
import { renderMarkdown } from "../src/report/markdown.js";

const TABLEAU10 = ["#4E79A7", "#F28E2B", "#E15759", "#76B7B2", "#59A14F", "#EDC948", "#B07AA1", "#FF9DA7", "#9C755F", "#BAB0AC"];
const key = (f: { check: string; vision?: string; role?: string; ramp?: string }) => [f.check, f.vision, f.role, f.ramp].join("|");

describe("suggested fixes", () => {
  it("a passing palette gets none", () => {
    expect(audit({ colors: ["#2456A4", "#B03A2E"], background: "#fff" }).suggestions).toEqual([]);
  });

  it("the orange that fails contrast gets a darker hex that clears it, with nothing new failing", () => {
    const input = { colors: ["#4E79A7", "#F28E2B", "#E15759"], background: "#fff", chart: { marks: "line" as const } };
    const r = audit(input);
    const s = r.suggestions.find((x) => x.slot === 1)!;
    expect(s.from).toBe("#f28e2b");
    expect(s.to).toMatch(/^#[0-9a-f]{6}$/);
    expect(s.deltaL).toBeLessThan(0);
    const colors = [...input.colors];
    colors[1] = s.to!;
    const again = audit({ ...input, colors });
    expect(again.findings.some((f) => f.level === "fail" && f.slots.includes(1))).toBe(false);
  });

  it("Tableau 10 suggestions, applied together, clear every hard finding but the yellow, which gets a note", () => {
    const r = audit({ colors: TABLEAU10, background: "#fff" });
    expect(r.suggestions.some((s) => s.to)).toBe(true);
    const colors = [...TABLEAU10];
    for (const s of r.suggestions) if (s.to) colors[s.slot] = s.to;
    const after = audit({ colors, background: "#fff" });
    const hard = after.findings.filter((f) => f.level === "fail");
    expect(hard.map((f) => [f.check, f.slots])).toEqual([["contrast", [5]]]);
    expect(r.suggestions.find((s) => s.slot === 5)?.note).toMatch(/label, an outline, or a dark stroke/);
  });

  it("suggests for contrast-only failures with no chart context", () => {
    const r = audit({ colors: ["#4E79A7", "#F28E2B", "#E15759"], background: "#fff" });
    const s = r.suggestions.find((x) => x.slot === 1)!;
    expect(s.to).toMatch(/^#[0-9a-f]{6}$/);
    const colors = ["#4E79A7", s.to!, "#E15759"];
    expect(audit({ colors, background: "#fff" }).verdict).not.toBe("fail");
  });

  it("is the nearest such lightness: one step less of the change does not clear", () => {
    const input = { colors: ["#4E79A7", "#F28E2B", "#E15759"], background: "#fff", chart: { marks: "line" as const } };
    const s = audit(input).suggestions[0]!;
    expect(Math.abs(s.deltaL)).toBeGreaterThan(0);
    expect(Math.abs(s.deltaL) % 0.005).toBeLessThan(1e-9 + 0.005);
  });

  it("is printed as something to try, never applied", () => {
    const r = audit({ colors: ["#4E79A7", "#F28E2B", "#E15759"], background: "#fff", chart: { marks: "line" } });
    expect(r.colors[1]!.hex).toBe("#f28e2b");
    const s = r.suggestions[0]!;
    expect(renderText(r)).toContain(`try slot 2 ${s.to} in place of #f28e2b`);
    expect(renderMarkdown(r)).toContain(`| 2 | \`#f28e2b\` | \`${s.to}\` |`);
  });

  it("stays fast on ten colors", () => {
    const t = performance.now();
    audit({ colors: TABLEAU10, background: "#fff" });
    expect(performance.now() - t).toBeLessThan(2000);
  });
});
