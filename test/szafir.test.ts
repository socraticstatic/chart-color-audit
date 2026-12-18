import { describe, it, expect } from "vitest";
import { SZAFIR_LINE, SZAFIR_POINT, detectionShare, noticeableDifference } from "../src/engine/szafir.js";
import { audit, parseColor } from "../src/index.js";

/**
 * Pins Szafir, "Modeling Color Difference for Visualization Design" (IEEE
 * VIS 2017, TVCG 24(1) 2018), Eq. 5 to 7 (points, s = diameter in degrees)
 * and Eq. 14 to 16 (lines, s = thickness in degrees), each of the form
 * ND_x(p, s) = p / (c_x + k_x / s). Read 2026-12-18 from the NSF public
 * access copy: https://par.nsf.gov/servlets/purl/10074616
 *
 * The point model is also checked against an independent replication:
 * Hye, McNutt and Isaacs, "Ten Years Later: Replicating Two Color
 * Discrimination Studies", arXiv 2608.24789 (2026). Their 50% thresholds:
 * at 0.25°, L* 8.46, a* 13.89, b* 20.56; at 2.0°, L* 4.61, a* 5.62, b* 8.00.
 */
describe("Szafir 2017 constants", () => {
  it("match the paper's point and line equations", () => {
    expect(SZAFIR_POINT).toEqual({
      L: { c: 0.0937, k: -0.0085 },
      a: { c: 0.0775, k: -0.0121 },
      b: { c: 0.0611, k: -0.0096 },
      tested: [0.25, 2.0],
    });
    expect(SZAFIR_LINE).toEqual({
      L: { c: 0.0742, k: -0.0023 },
      a: { c: 0.0623, k: -0.0015 },
      b: { c: 0.0425, k: -0.0009 },
      tested: [0.05, 0.35],
    });
  });

  it("agree with the 2026 replication within 30% on every axis", () => {
    const replication = {
      0.25: { L: 8.46, a: 13.89, b: 20.56 },
      2.0: { L: 4.61, a: 5.62, b: 8.0 },
    } as const;
    for (const [size, want] of Object.entries(replication)) {
      for (const axis of ["L", "a", "b"] as const) {
        const nd = noticeableDifference(SZAFIR_POINT[axis], Number(size));
        expect(Math.abs(nd - want[axis]) / want[axis], `${axis} at ${size}°: model ${nd.toFixed(2)}, replication ${want[axis]}`).toBeLessThan(0.3);
      }
    }
  });

  it("needs more difference for smaller marks, and the most on b* (small-field tritanopia)", () => {
    for (const m of [SZAFIR_POINT, SZAFIR_LINE]) {
      const [small, large] = m.tested;
      for (const axis of ["L", "a", "b"] as const) {
        expect(noticeableDifference(m[axis], small)).toBeGreaterThan(noticeableDifference(m[axis], large));
      }
      expect(noticeableDifference(m.b, small)).toBeGreaterThan(noticeableDifference(m.a, small));
      expect(noticeableDifference(m.b, small)).toBeGreaterThan(noticeableDifference(m.L, small));
    }
  });

  it("predicts 50% exactly at one noticeable difference on a single axis", () => {
    const nd = noticeableDifference(SZAFIR_POINT.L, 1);
    const grey = (l: number) => {
      // Neutral greys differ on L* only.
      const y = l > 8 ? Math.pow((l + 16) / 116, 3) : l / 903.3;
      const v = y <= 0.0031308 ? 12.92 * y : 1.055 * Math.pow(y, 1 / 2.4) - 0.055;
      return { hex: "", rgb: { r: v, g: v, b: v }, oklab: { l: 0, a: 0, b: 0 }, alpha: 1 };
    };
    expect(detectionShare(grey(50), grey(50 + nd), SZAFIR_POINT, 1)).toBeCloseTo(0.5, 2);
  });
});

describe("discriminability in the audit", () => {
  it("is advisory: two near-identical blues keep their verdict and get a note", () => {
    const r = audit({ colors: ["#1f5fa8", "#2766b0", "#b2361f", "#2b7a3d"], background: "#ffffff" });
    expect(r.verdict).toBe("warn"); // the grayscale advisory, as in 3.1
    expect(r.discriminability?.model).toBe("point");
    const [small, large] = r.discriminability!.sizes;
    expect(small!.pair).toEqual([0, 1]);
    expect(large!.share).toBeLessThan(0.5);
    expect(small!.share).toBeLessThan(large!.share);
    const note = r.findings.find((f) => f.check === "discriminability");
    expect(note?.level).toBe("info");
  });

  it("uses the line model for line marks", () => {
    const r = audit({ colors: ["#0072b2", "#d55e00"], background: "#ffffff", chart: { marks: "line" } });
    expect(r.discriminability?.model).toBe("line");
    expect(r.discriminability?.sizes.map((s) => s.size)).toEqual([0.05, 0.35]);
  });

  it("is null with one color", () => {
    expect(audit({ colors: ["#000"], background: "#fff" }).discriminability).toBeNull();
  });

  it("measures the rendered color", () => {
    const a = parseColor("#0072b2")!;
    expect(detectionShare(a, a, SZAFIR_POINT, 0.25)).toBe(0);
  });
});
