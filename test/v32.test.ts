import { describe, it, expect } from "vitest";
import { audit } from "../src/index.js";

const OKABE_ITO = ["#E69F00", "#56B4E9", "#009E73", "#F0E442", "#0072B2", "#D55E00", "#CC79A7", "#000000"];
const TABLEAU_10 = ["#4E79A7", "#F28E2B", "#E15759", "#76B7B2", "#59A14F", "#EDC948", "#B07AA1", "#FF9DA7", "#9C755F", "#BAB0AC"];

describe("3.2 changes no default verdict", () => {
  it("Okabe-Ito on white still fails, and byQuestion says why", () => {
    const r = audit({ colors: OKABE_ITO, background: "#ffffff" });
    expect(r.verdict).toBe("fail");
    expect(r.byQuestion).toEqual({ normalVision: "pass", colorVision: "pass", contrast: "fail", grayscale: "warn", other: "pass" });
  });
  it("Tableau 10 on white fails on color vision and contrast", () => {
    const r = audit({ colors: TABLEAU_10, background: "#ffffff" });
    expect(r.verdict).toBe("fail");
    expect(r.byQuestion.colorVision).toBe("fail");
    expect(r.byQuestion.contrast).toBe("fail");
    expect(r.byQuestion.normalVision).toBe("pass");
  });
  it("the overall verdict is the worst question", () => {
    for (const colors of [OKABE_ITO, TABLEAU_10, ["#1f5fa8", "#b2361f"]]) {
      const r = audit({ colors, background: "#ffffff" });
      const levels = Object.values(r.byQuestion);
      const worst = levels.includes("fail") ? "fail" : levels.includes("warn") ? "warn" : "pass";
      expect(r.verdict).toBe(worst);
    }
  });
});

describe("SC 1.4.1 use of color", () => {
  it("is an info note when nothing but color identifies the series", () => {
    const r = audit({ colors: ["#1f5fa8", "#b2361f"], background: "#ffffff" });
    const f = r.findings.find((x) => x.check === "use-of-color");
    expect(f?.level).toBe("info");
    expect(f?.message).toContain("SC 1.4.1");
    // Info never counts: this pair's verdict is its grayscale advisory alone.
    expect(r.warnings.every((w) => w.startsWith("grayscale"))).toBe(true);
  });
  it("is absent when labels, a table, or redundant encodings carry identity", () => {
    const base = { colors: ["#1f5fa8", "#b2361f"], background: "#ffffff" };
    for (const extra of [{ chart: { labeled: true } }, { chart: { table: true } }, { mode: "redundant-encodings" as const }]) {
      expect(audit({ ...base, ...extra }).findings.some((x) => x.check === "use-of-color")).toBe(false);
    }
  });
  it("is absent when every pair has 3:1 of lightness between them", () => {
    const r = audit({ colors: ["#000000", "#ffffff"], background: "#888888" });
    expect(r.findings.some((x) => x.check === "use-of-color")).toBe(false);
  });
  it("is absent with one color", () => {
    expect(audit({ colors: ["#1f5fa8"], background: "#ffffff" }).findings).toEqual([]);
  });
});

describe("chart.table", () => {
  it("turns sub-3:1 contrast into a warning on any mark, lines included", () => {
    for (const marks of ["line", "point", "bar", "area"] as const) {
      const r = audit({ colors: ["#F0E442", "#0072B2"], background: "#ffffff", chart: { marks, table: true } });
      const c = r.findings.find((f) => f.check === "contrast");
      expect(c?.level, marks).toBe("warn");
      expect(c?.message).toContain("table");
    }
  });
  it("does not soften strict mode", () => {
    const r = audit({ colors: ["#F0E442", "#0072B2"], background: "#ffffff", mode: "strict", chart: { table: true } });
    expect(r.findings.find((f) => f.check === "contrast")?.level).toBe("fail");
  });
  it("rejects a non-boolean", () => {
    expect(() => audit({ colors: ["#000", "#fff"], background: "#888", chart: { table: "yes" as unknown as boolean } })).toThrow(/chart.table/);
  });
});

describe("chart.adjacent", () => {
  it("holds touching series to 3:1 between them", () => {
    const colors = ["#1f5fa8", "#b2361f", "#2b7a3d"];
    expect(audit({ colors, background: "#ffffff" }).pairContrast.floor).toBe(0);
    const r = audit({ colors, background: "#ffffff", chart: { marks: "area", adjacent: true } });
    expect(r.pairContrast.floor).toBe(3);
    expect(r.pairContrast.pass).toBe(false);
    expect(r.findings.find((f) => f.check === "pair-contrast")?.level).toBe("fail");
    expect(r.byQuestion.contrast).toBe("fail");
  });
  it("keeps a higher explicit floor", () => {
    const r = audit({ colors: ["#000", "#fff"], background: "#888", floors: { minPairContrast: 7 }, chart: { adjacent: true } });
    expect(r.pairContrast.floor).toBe(7);
  });
  it("warns, not fails, when the data is also in a table (SC 1.4.11 pie note)", () => {
    // The reviewer's case: a pie of three slices with a data table.
    const colors = ["#e15759", "#f28e2b", "#59a14f"];
    const r = audit({ colors, background: "#ffffff", chart: { adjacent: true, table: true } });
    expect(r.pairContrast.pass).toBe(false);
    const f = r.findings.find((x) => x.check === "pair-contrast");
    expect(f?.level).toBe("warn");
    expect(f?.message).toContain("table");
    expect(r.byQuestion.contrast).not.toBe("fail");
    expect(r.findings.some((x) => x.level === "fail" && (x.check === "pair-contrast" || x.check === "contrast"))).toBe(false);
    // Strict mode still holds the floor.
    const strict = audit({ colors, background: "#ffffff", mode: "strict", chart: { adjacent: true, table: true } });
    expect(strict.findings.find((x) => x.check === "pair-contrast")?.level).toBe("fail");
  });
});

describe("readings", () => {
  it("keep their 3.x band keys", () => {
    const r = audit({ colors: ["#1f5fa8", "#2766b0"], background: "#ffffff" });
    expect(r.perVision[0]!.band).toBe("distinguishable");
  });
});
