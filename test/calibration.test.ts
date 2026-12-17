/**
 * Famous palettes, with the verdict 2.0 should give them.
 *
 * Okabe–Ito and Tol muted are CVD-safe on white. They warn on grayscale
 * (photopic luminance) and, as labeled bars, on fill contrast. They do not
 * hard-fail for either. Tol bright still fails Brettel tritanopia: that is a
 * real separation miss, not a grayscale or contrast false alarm. Tableau 10
 * and ColorBrewer Dark2 fail deuteranopia. Observable 10 separates under the
 * dichromacies and only warns once contrast is treated as a labeled fill.
 */
import { describe, expect, it } from "vitest";
import { audit, type AuditResult } from "../src/engine/audit.js";

const OKABE_ITO = ["#E69F00", "#56B4E9", "#009E73", "#F0E442", "#0072B2", "#D55E00", "#CC79A7"];
const TOL_BRIGHT = ["#4477AA", "#EE6677", "#228833", "#CCBB44", "#66CCEE", "#AA3377", "#BBBBBB"];
const TOL_MUTED = ["#332288", "#88CCEE", "#44AA99", "#117733", "#999933", "#DDCC77", "#CC6677", "#882255", "#AA4499"];
const DARK2 = ["#1B9E77", "#D95F02", "#7570B3", "#E7298A", "#66A61E", "#E6AB02", "#A6761D", "#666666"];
const TABLEAU_10 = ["#4E79A7", "#F28E2B", "#E15759", "#76B7B2", "#59A14F", "#EDC948", "#B07AA1", "#FF9DA7", "#9C755F", "#BAB0AC"];
const OBSERVABLE_10 = ["#4269d0", "#efb118", "#ff725c", "#6cc5b0", "#3ca951", "#ff8ab7", "#a463f2", "#97bbf5", "#9c6b4e", "#9498a0"];

const labeled = { marks: "bar" as const, labeled: true };

function hardChecks(r: AuditResult): string[] {
  return r.findings.filter((f) => f.level === "fail").map((f) => f.check);
}

describe("famous palettes", () => {
  it("Okabe–Ito does not hard-fail on grayscale, and labeled bars do not hard-fail on fill contrast", () => {
    const contrastOff = audit({ colors: OKABE_ITO, background: "#fff", floors: { minContrast: 0 } });
    expect(contrastOff.verdict).toBe("warn");
    expect(contrastOff.warnings.some((w) => w.startsWith("grayscale"))).toBe(true);
    expect(hardChecks(contrastOff)).toEqual([]);

    const bars = audit({ colors: OKABE_ITO, background: "#fff", chart: labeled });
    expect(bars.verdict).toBe("warn");
    expect(bars.findings.filter((f) => f.check === "contrast").every((f) => f.level === "warn")).toBe(true);
    expect(hardChecks(bars)).toEqual([]);
  });

  it("Tol muted matches Okabe–Ito: warn, not a hard fail, once fills are labeled", () => {
    const bars = audit({ colors: TOL_MUTED, background: "#fff", chart: labeled });
    expect(bars.verdict).toBe("warn");
    expect(hardChecks(bars)).toEqual([]);
    expect(bars.warnings.some((w) => w.startsWith("grayscale"))).toBe(true);
  });

  it("Tol bright fails Brettel tritanopia and does not fail because of grayscale", () => {
    const r = audit({ colors: TOL_BRIGHT, background: "#fff", chart: labeled });
    expect(r.verdict).toBe("fail");
    expect(r.findings.some((f) => f.level === "fail" && f.vision === "tritan")).toBe(true);
    expect(r.findings.some((f) => f.level === "fail" && f.vision === "grayscale")).toBe(false);
    expect(r.findings.filter((f) => f.check === "contrast").every((f) => f.level === "warn")).toBe(true);
  });

  it("ColorBrewer Dark2 and Tableau 10 still fail deuteranopia", () => {
    for (const colors of [DARK2, TABLEAU_10]) {
      const r = audit({ colors, background: "#fff" });
      expect(r.verdict).toBe("fail");
      expect(r.findings.some((f) => f.level === "fail" && f.vision === "deutan" && f.check === "separation")).toBe(true);
      expect(r.perVision.find((v) => v.mode === "grayscale")!.enforcement).toBe("warn");
    }
  });

  it("Observable 10 separates under the dichromacies and warns as labeled bars", () => {
    const r = audit({ colors: OBSERVABLE_10, background: "#fff", chart: labeled });
    expect(r.verdict).toBe("warn");
    expect(r.findings.some((f) => f.level === "fail" && f.check === "separation")).toBe(false);
    expect(r.warnings.some((w) => w.startsWith("grayscale"))).toBe(true);
  });

  it("strict grayscale turns Okabe–Ito's luminance miss into a failure", () => {
    const r = audit({ colors: OKABE_ITO, background: "#fff", floors: { minContrast: 0 }, gray: "print" });
    expect(r.verdict).toBe("fail");
    expect(r.perVision.find((v) => v.mode === "grayscale")!.enforcement).toBe("fail");
  });
});
