/**
 * The math, checked against its primary sources and against itself.
 *
 * OKLab: Ottosson, "A perceptual color space for image processing",
 *   https://bottosson.github.io/posts/oklab/, "Table of example XYZ and
 *   Oklab pairs" (rounded to three decimals). Read 2026-12-08.
 * WCAG: WCAG 2.2, definition of relative luminance and contrast ratio,
 *   https://www.w3.org/TR/WCAG22/ (the 0.04045 threshold, in force since
 *   May 2021). Read 2026-12-08.
 */
import { describe, it, expect } from "vitest";
import { converter } from "culori";
import { audit } from "../src/engine/audit.js";
import {
  compositeOver,
  contrastRatio,
  deltaE,
  parseColor,
  simulate,
  VISION_MODES,
  type ColorRecord,
} from "../src/engine/color.js";

/** mulberry32: a small seeded generator, so every run tests the same colors. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const N = 2000;
const rand = rng(0xc0ffee);
const hex = () =>
  "#" +
  Array.from({ length: 3 }, () => Math.floor(rand() * 256).toString(16).padStart(2, "0")).join("");
const colors: ColorRecord[] = Array.from({ length: N }, () => parseColor(hex())!);

const near = (got: number, want: number, tol: number) => expect(Math.abs(got - want)).toBeLessThan(tol);

describe("OKLab matches Ottosson's reference table", () => {
  const toOklab = converter("oklab");
  const TABLE: [[number, number, number], [number, number, number]][] = [
    [[0.95, 1.0, 1.089], [1.0, 0.0, 0.0]],
    [[1, 0, 0], [0.45, 1.236, -0.019]],
    [[0, 1, 0], [0.922, -0.671, 0.263]],
    [[0, 0, 1], [0.153, -1.415, -0.449]],
  ];
  for (const [[x, y, z], [l, a, b]] of TABLE) {
    it(`XYZ ${x} ${y} ${z}`, () => {
      const lab = toOklab({ mode: "xyz65", x, y, z });
      near(lab.l, l, 6e-4);
      near(lab.a, a, 6e-4);
      near(lab.b, b, 6e-4);
    });
  }

  it("the engine's white is OKLab white", () => {
    const w = parseColor("#ffffff")!.oklab;
    near(w.l, 1, 6e-4);
    near(w.a, 0, 6e-4);
    near(w.b, 0, 6e-4);
  });
});

describe("contrast follows WCAG 2.2's definition", () => {
  // Written from the spec's text, independent of the engine.
  const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const L = (c: ColorRecord) => 0.2126 * lin(c.rgb.r) + 0.7152 * lin(c.rgb.g) + 0.0722 * lin(c.rgb.b);
  const spec = (a: ColorRecord, b: ColorRecord) => {
    const [hi, lo] = [L(a), L(b)].sort((x, y) => y - x) as [number, number];
    return (hi + 0.05) / (lo + 0.05);
  };

  it(`agrees with the spec on ${N} random pairs`, () => {
    for (let i = 0; i < N; i++) {
      const a = colors[i]!;
      const b = colors[(i * 7 + 3) % N]!;
      expect(contrastRatio(a, b)).toBeCloseTo(spec(a, b), 10);
    }
  });

  it("a color against itself is 1", () => {
    for (const c of colors.slice(0, 100)) expect(contrastRatio(c, c)).toBe(1);
  });
});

describe(`invariants over ${N} seeded random colors`, () => {
  it("contrast is symmetric and within 1 to 21", () => {
    for (let i = 0; i < N; i++) {
      const a = colors[i]!;
      const b = colors[(i + 1) % N]!;
      const r = contrastRatio(a, b);
      expect(r).toBe(contrastRatio(b, a));
      expect(r).toBeGreaterThanOrEqual(1);
      expect(r).toBeLessThanOrEqual(21 + 1e-9);
    }
  });

  it("ΔE is symmetric, zero on identity, and obeys the triangle inequality", () => {
    for (let i = 0; i < N; i++) {
      const a = colors[i]!;
      const b = colors[(i + 1) % N]!;
      const c = colors[(i + 2) % N]!;
      expect(deltaE(a, b)).toBe(deltaE(b, a));
      expect(deltaE(a, a)).toBe(0);
      expect(deltaE(a, c)).toBeLessThanOrEqual(deltaE(a, b) + deltaE(b, c) + 1e-9);
    }
  });

  it("every simulation stays inside sRGB", () => {
    for (const c of colors) {
      for (const mode of VISION_MODES) {
        const s = simulate(c, mode).rgb;
        for (const v of [s.r, s.g, s.b]) {
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it("a gray is its own grayscale", () => {
    for (let v = 0; v < 256; v++) {
      const g = parseColor(`rgb(${v} ${v} ${v})`)!;
      expect(simulate(g, "achromatopsia").hex).toBe(g.hex);
    }
  });

  it("compositing an opaque color changes nothing", () => {
    const bg = parseColor("#ffffff")!;
    for (const c of colors.slice(0, 200)) expect(compositeOver(c, bg)).toBe(c);
  });

  it("reversing a palette changes no minimum and no verdict", () => {
    for (let i = 0; i + 6 <= 600; i += 6) {
      const p = colors.slice(i, i + 6).map((c) => c.hex);
      const fwd = audit({ colors: p, background: "#ffffff" });
      const rev = audit({ colors: [...p].reverse(), background: "#ffffff" });
      expect(rev.verdict).toBe(fwd.verdict);
      fwd.perVision.forEach((v, k) => expect(rev.perVision[k]!.minDeltaE).toBe(v.minDeltaE));
    }
  }, 15_000);
});

describe("JSON writes null where the API has Infinity", () => {
  it("one color has no pair to measure", () => {
    const r = audit({ colors: ["#000"], background: "#fff" });
    expect(r.perVision[0]!.minDeltaE).toBe(Infinity);
    expect(r.pairContrast.min).toBe(Infinity);
    const json = JSON.parse(JSON.stringify(r));
    expect(json.perVision[0].minDeltaE).toBeNull();
    expect(json.pairContrast.min).toBeNull();
  });
});
