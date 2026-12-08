import { describe, it, expect } from "vitest";
import { simulateRgb, DEUTAN_1, PROTAN_1, TRITAN_1, MACHADO_TABLE, SEVERITIES } from "../src/engine/cvd.js";

/**
 * Regression guard, ported verbatim from the Visualizations suite: the
 * simulation must match the published Machado, Oliveira & Fernandes 2009
 * dichromacy matrices (Table 1, severity 1.0,
 * inf.ufrgs.br/~oliveira/pubs_files/CVD_Simulation/CVD_Simulation.html).
 *
 * Sources, read 2026-12-08: the authors' errata page says the Table 1
 * matrices are correct; the typo was in Eqs. (17) and (18) only. Eq. (8)
 * builds each matrix by projecting the spectral power of the display's
 * primaries, which is linear in light, so the matrices act on linear RGB.
 * The paper does not say "linear" in words; that reading comes from Eq. (8).
 *
 * History: a commit in the parent project replaced the correct DEUTAN matrix
 * with values that appear nowhere in the paper, while claiming to fix it.
 * These tests pin the observable behavior so that cannot silently happen
 * again — they are the credibility of this package.
 */

const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const enc = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);

function expected(m: number[], rgb: [number, number, number]) {
  const [r, g, b] = rgb.map(lin) as [number, number, number];
  const clamp = (v: number) => Math.max(0, Math.min(1, enc(v)));
  return {
    r: clamp(m[0]! * r + m[1]! * g + m[2]! * b),
    g: clamp(m[3]! * r + m[4]! * g + m[5]! * b),
    b: clamp(m[6]! * r + m[7]! * g + m[8]! * b),
  };
}

// Published severity-1.0 matrices, verbatim from the paper's table.
const PUBLISHED = {
  protan: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  deutan: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.011820, 0.042940, 0.968881],
  tritan: [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.303900],
} as const;

const PROBES: Array<[number, number, number]> = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
  [1, 0.6, 0],
  [0.3, 0.7, 0.2],
];

// From 1.0, tritanopia is simulated with Brettel 1997 (test/brettel.test.ts);
// Machado's tritan matrix stays exported and pinned, and serves the milder
// tritan severities.
describe("simulateRgb matches the published Machado 2009 matrices", () => {
  for (const type of ["protan", "deutan"] as const) {
    it(type, () => {
      for (const probe of PROBES) {
        const got = simulateRgb({ r: probe[0], g: probe[1], b: probe[2] }, type);
        const want = expected([...PUBLISHED[type]], probe);
        expect(got.r).toBeCloseTo(want.r, 6);
        expect(got.g).toBeCloseTo(want.g, 6);
        expect(got.b).toBeCloseTo(want.b, 6);
      }
    });
  }

  it("the exported constants are the published table, value for value", () => {
    expect([...PROTAN_1]).toEqual([...PUBLISHED.protan]);
    expect([...DEUTAN_1]).toEqual([...PUBLISHED.deutan]);
    expect([...TRITAN_1]).toEqual([...PUBLISHED.tritan]);
  });

  it("deuteranopia collapses red toward olive (red must not stay red)", () => {
    const red = simulateRgb({ r: 1, g: 0, b: 0 }, "deutan");
    // A deutan viewer gains a strong G component for pure red; the corrupted
    // matrix left g ≈ 0, which kept red fully saturated.
    expect(red.g).toBeGreaterThan(0.4);
  });
});

describe("Machado 2009 Table 1, every severity", () => {
  it("has ten rows per type, and the 1.0 row is the pinned dichromacy constants", () => {
    for (const type of ["protan", "deutan", "tritan"] as const) expect(MACHADO_TABLE[type]).toHaveLength(10);
    expect([...MACHADO_TABLE.protan[9]!]).toEqual([...PROTAN_1]);
    expect([...MACHADO_TABLE.deutan[9]!]).toEqual([...DEUTAN_1]);
    expect([...MACHADO_TABLE.tritan[9]!]).toEqual([...TRITAN_1]);
  });

  it("every matrix row sums to 1, so white stays white (a typo breaks this)", () => {
    for (const type of ["protan", "deutan", "tritan"] as const) {
      MACHADO_TABLE[type].forEach((m, i) => {
        for (let r = 0; r < 3; r++) {
          expect(m[r * 3]! + m[r * 3 + 1]! + m[r * 3 + 2]!, `${type} ${SEVERITIES[i]} row ${r}`).toBeCloseTo(1, 5);
        }
      });
    }
  });

  it("matches values typed from the authors' page", () => {
    expect(MACHADO_TABLE.protan[4]![0]).toBe(0.458064); // protanomaly 0.5
    expect([...MACHADO_TABLE.deutan[6]!]).toEqual([0.457771, 0.731899, -0.18967, 0.226409, 0.731012, 0.042579, -0.011595, 0.034333, 0.977261]); // deuteranomaly 0.7
    expect(MACHADO_TABLE.tritan[2]!.slice(6)).toEqual([0.01341, 0.148296, 0.838294]); // tritanomaly 0.3
  });

  it("simulates at a severity, defaults to 1.0, and refuses one the table lacks", () => {
    const red = { r: 1, g: 0, b: 0 };
    expect(simulateRgb(red, "deutan")).toEqual(simulateRgb(red, "deutan", 1));
    expect(simulateRgb(red, "deutan", 0.1).r).toBeGreaterThan(simulateRgb(red, "deutan", 1).r);
    // @ts-expect-error 0.25 is not a published severity
    expect(() => simulateRgb(red, "deutan", 0.25)).toThrow(/Severity must be one of/);
  });
});
