import { describe, it, expect } from "vitest";
import { formatHex } from "culori";
import { audit } from "../src/engine/audit.js";

/** A ramp built in OKLCH: lightness from l0 to l1, fixed chroma and hue. */
const ramp = (n: number, l0: number, l1: number, c: number, h: number) =>
  Array.from({ length: n }, (_, i) => formatHex({ mode: "oklch", l: l0 + ((l1 - l0) * i) / (n - 1), c, h })!);
const BLUES = ramp(7, 0.95, 0.35, 0.1, 250);
/** Diverging: arm a dark to light, a light midpoint, arm b light to dark. */
const diverging = (ha: number, hb: number) => [
  ...ramp(4, 0.4, 0.85, 0.12, ha),
  formatHex({ mode: "oklch", l: 0.97, c: 0, h: 0 })!,
  ...ramp(4, 0.85, 0.4, 0.12, hb),
];
const base = { colors: ["#2456A4", "#B03A2E"], background: "#fff" };

describe("sequential ramps", () => {
  it("a monotonic ramp with clear steps passes", () => {
    const r = audit({ ...base, sequential: BLUES });
    expect(r.ramps).toHaveLength(1);
    expect(r.ramps[0]).toMatchObject({ kind: "sequential", ordered: true, pass: true });
    expect(r.verdict).toBe("pass");
  });
  it("a step out of order fails ramp-order and names it", () => {
    const bad = [...BLUES];
    [bad[3], bad[4]] = [bad[4]!, bad[3]!];
    const r = audit({ ...base, sequential: bad });
    const f = r.findings.find((x) => x.check === "ramp-order")!;
    expect(f).toMatchObject({ ramp: "sequential" });
    expect(f.slots).toEqual(expect.arrayContaining([3, 4]));
    expect(f.message).toMatch(/^sequential: lightness does not run one way at steps/);
    expect(r.verdict).toBe("fail");
  });
  it("two steps too close fail ramp-step under every simulation that loses them", () => {
    const close = ramp(5, 0.9, 0.5, 0.1, 250);
    close.splice(2, 0, formatHex({ mode: "oklch", l: 0.795, c: 0.1, h: 250 })!);
    const r = audit({ ...base, sequential: close });
    const steps = r.findings.filter((x) => x.check === "ramp-step");
    expect(steps.length).toBeGreaterThan(0);
    expect(steps[0]!.vision).toBe("normal");
    expect(steps[0]!.slots).toEqual([1, 2]);
  });
  it("ramp steps are not held to the background contrast floor", () => {
    const r = audit({ ...base, sequential: BLUES });
    expect(r.findings.filter((f) => f.check === "contrast")).toEqual([]);
  });
});

describe("diverging ramps", () => {
  it("blue against orange passes", () => {
    const r = audit({ ...base, diverging: diverging(250, 60) });
    expect(r.ramps[0]).toMatchObject({ kind: "diverging", ordered: true, pass: true });
  });
  it("red against green reads as one side under deutan", () => {
    const r = audit({ ...base, diverging: diverging(25, 140) });
    const arms = r.findings.filter((x) => x.check === "ramp-arms");
    expect(arms.map((a) => a.vision)).toContain("deutan");
    expect(arms[0]!.message).toMatch(/The two sides read as one\.$/);
  });
  it("an arm that turns back fails order", () => {
    const d = diverging(250, 60);
    [d[1], d[2]] = [d[2]!, d[1]!];
    expect(audit({ ...base, diverging: d }).findings.some((f) => f.check === "ramp-order")).toBe(true);
  });
  it("needs three steps or more", () => {
    expect(() => audit({ ...base, diverging: ["#000", "#fff"] })).toThrow(/diverging needs at least 3 steps/);
  });
});

describe("ramps change nothing else", () => {
  it("without ramps the result has none and the verdict is as before", () => {
    const r = audit(base);
    expect(r.ramps).toEqual([]);
    expect(r.floors.minStepDeltaE).toBe(2);
  });
  it("a ramp-only audit needs no categorical colors", () => {
    const r = audit({ colors: [], background: "#fff", sequential: BLUES });
    expect(r.verdict).toBe("pass");
    expect(r.colors).toEqual([]);
  });
  it("still refuses an audit with nothing in it", () => {
    expect(() => audit({ colors: [], background: "#fff" })).toThrow(/No colors given/);
  });
  it("strict holds steps to 4", () => {
    expect(audit({ ...base, mode: "strict", sequential: BLUES }).floors.minStepDeltaE).toBe(4);
  });
});

describe("ramps from a config file", () => {
  it("resolve, run without categorical, and point findings at their own lines", async () => {
    const { mkdtempSync, writeFileSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const { auditConfigFile } = await import("../src/run.js");
    const { renderGithub } = await import("../src/report/github.js");
    const { renderText } = await import("../src/report/text.js");
    const { renderMarkdown } = await import("../src/report/markdown.js");
    const dir = mkdtempSync(join(tmpdir(), "chartaudit-ramp-"));
    const steps = [...BLUES];
    [steps[3], steps[4]] = [steps[4]!, steps[3]!];
    writeFileSync(join(dir, "t.css"), ":root {\n  --bg: #fff;\n" + steps.map((h, i) => `  --seq-${i + 1}: ${h};\n`).join("") + "}\n");
    writeFileSync(join(dir, "c.json"), JSON.stringify({ tokens: "t.css", sequential: steps.map((_, i) => `--seq-${i + 1}`), background: "--bg" }));
    const r = auditConfigFile(join(dir, "c.json"));
    if ("themes" in r) throw new Error("unexpected themes");
    expect(r.ramps[0]!.ordered).toBe(false);
    expect(renderGithub(r, dir)).toContain("::error file=t.css,line=6,title=chart-color-audit ramp-order::");
    expect(renderText(r)).toContain("sequential ramp, 7 steps: lightness OUT OF ORDER");
    expect(renderText(r)).not.toContain("contrast vs background");
    const md = renderMarkdown(r);
    expect(md).toContain("**Sequential ramp:** FAIL.");
    expect(md).not.toContain("| Vision | Min ΔE |");
  });
});

describe("ramp-only Markdown", () => {
  it("has no doubled blank lines", async () => {
    const { renderMarkdown } = await import("../src/report/markdown.js");
    expect(renderMarkdown(audit({ colors: [], background: "#fff", sequential: BLUES }))).not.toMatch(/\n\n\n/);
  });
});
