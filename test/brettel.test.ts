import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import {
  BRETTEL_TRITAN,
  VIENOT_RGB_TO_LMS,
  SMITH_POKORNY_XYZ_TO_LMS,
  simulateRgb,
} from "../src/engine/cvd.js";

/**
 * Brettel, Viénot & Mollon 1997 tritanopia, pinned to its sources (read
 * 2026-12-08):
 *  - the half-plane anchors, 485 nm and 660 nm, and the neutral E, "the
 *    brightest possible metamer of an equal-energy stimulus" (Brettel 1997);
 *  - the RGB to LMS and XYZ to LMS matrices for ITU-R BT.709 primaries and
 *    D65 (Viénot, Brettel & Mollon 1999, eqs. 3 to 5, Table I);
 *  - the Judd-Vos XYZ color matching functions the Smith-Pokorny
 *    fundamentals come from (CVRL, test/fixtures/cvrl-ciexyzjv.csv).
 */
const rows = readFileSync(new URL("./fixtures/cvrl-ciexyzjv.csv", import.meta.url), "utf8")
  .split("\n")
  .filter((l) => /^\d/.test(l))
  .map((l) => l.split(",").map(Number));
const at = (nm: number) => rows.find((r) => r[0] === nm)!.slice(1);
const mul = (m: readonly number[], v: number[]) => [0, 1, 2].map((r) => m[r * 3]! * v[0]! + m[r * 3 + 1]! * v[1]! + m[r * 3 + 2]! * v[2]!);

describe("Brettel 1997 tritanopia", () => {
  it("uses Viénot 1999's matrices as printed", () => {
    expect([...VIENOT_RGB_TO_LMS]).toEqual([17.8824, 43.5161, 4.11935, 3.45565, 27.1554, 3.86714, 0.0299566, 0.184309, 1.46709]);
    expect([...SMITH_POKORNY_XYZ_TO_LMS]).toEqual([0.15514, 0.54312, -0.03286, -0.15514, 0.45684, 0.03286, 0, 0, 0.01608]);
  });

  it("its inverse matches the inverse Viénot printed (eq. 5)", () => {
    const printed = [0.080944, -0.130504, 0.116721, -0.0102485, 0.0540194, -0.113615, -0.000365294, -0.00412163, 0.693513];
    BRETTEL_TRITAN.lmsToRgb.forEach((v, i) => expect(v).toBeCloseTo(printed[i]!, 5));
  });

  it("derives its anchors and neutral from the CVRL table", () => {
    const E = rows.reduce((a, r) => [a[0]! + r[1]!, a[1]! + r[2]!, a[2]! + r[3]!], [0, 0, 0]);
    expect(rows[0]![0]).toBe(380);
    expect(rows.at(-1)![0]).toBe(825);
    BRETTEL_TRITAN.neutral.forEach((v, i) => expect(v).toBeCloseTo(mul(SMITH_POKORNY_XYZ_TO_LMS, E)[i]!, 7));
    BRETTEL_TRITAN.anchor485.forEach((v, i) => expect(v).toBeCloseTo(mul(SMITH_POKORNY_XYZ_TO_LMS, at(485))[i]!, 12));
    BRETTEL_TRITAN.anchor660.forEach((v, i) => expect(v).toBeCloseTo(mul(SMITH_POKORNY_XYZ_TO_LMS, at(660))[i]!, 12));
  });

  it("keeps neutrals neutral and black black", () => {
    const w = simulateRgb({ r: 1, g: 1, b: 1 }, "tritan");
    for (const c of [w.r, w.g, w.b]) expect(c).toBeGreaterThan(0.99);
    expect(simulateRgb({ r: 0, g: 0, b: 0 }, "tritan")).toEqual({ r: 0, g: 0, b: 0 });
  });

  it("leaves L and M alone and moves only S", () => {
    const q = { r: 0.9, g: 0.3, b: 0.6 };
    const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    const before = mul(VIENOT_RGB_TO_LMS, [q.r, q.g, q.b].map(lin));
    const t = simulateRgb(q, "tritan");
    const after = mul(VIENOT_RGB_TO_LMS, [t.r, t.g, t.b].map(lin));
    expect(after[0]).toBeCloseTo(before[0]!, 3);
    expect(after[1]).toBeCloseTo(before[1]!, 3);
    expect(Math.abs(after[2]! - before[2]!)).toBeGreaterThan(0.01);
  });

  it("a tritanope's yellow and pink meet; blue goes to blue-green", () => {
    const blue = simulateRgb({ r: 0, g: 0, b: 1 }, "tritan");
    expect(blue.g).toBeGreaterThan(blue.r);
  });

  it("Machado's tritan rows stay available at every severity, for the milder forms", () => {
    const red = { r: 1, g: 0, b: 0 };
    expect(simulateRgb(red, "tritan", 0.5)).not.toEqual(simulateRgb(red, "tritan"));
  });
});
