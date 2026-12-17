/**
 * Independent checks. The matrices and the OKLab conversion below are written
 * out from the papers, not imported from the engine, and a few outputs are
 * frozen so a later edit cannot move both sides together.
 *
 * OKLab: Ottosson, https://bottosson.github.io/posts/oklab/ (the linear-sRGB
 * matrices also printed in CSS Color 4).
 * Machado: the authors' Table 1, severity 1.0, applied in linear sRGB.
 * Brettel: the same construction as test/brettel.test.ts, with one frozen
 * sRGB output for pure blue.
 */
import { describe, expect, it } from "vitest";
import { deltaE, deltaE2000, parseColor, simulate } from "../src/engine/color.js";

function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}
function linearToSrgb(c: number): number {
  const v = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
  return Math.min(1, Math.max(0, v));
}
function oklabFromSrgb(r: number, g: number, b: number): [number, number, number] {
  const R = srgbToLinear(r);
  const G = srgbToLinear(g);
  const B = srgbToLinear(b);
  const l = 0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B;
  const m = 0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B;
  const s = 0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B;
  const l_ = Math.cbrt(l);
  const m_ = Math.cbrt(m);
  const s_ = Math.cbrt(s);
  return [
    0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_,
    1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_,
    0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_,
  ];
}

/** Frozen OKLab of a few sRGB colors, from the matrices above. 6 decimals. */
const OKLAB_FROZEN: Record<string, [number, number, number]> = {
  "#ffffff": [1, 0, 0],
  "#000000": [0, 0, 0],
  "#ff0000": [0.627955, 0.224863, 0.125846],
  "#00ff00": [0.86644, -0.233888, 0.179498],
  "#0000ff": [0.452014, -0.032457, -0.311528],
};

describe("OKLab matches Ottosson's matrices, not only culori's converter", () => {
  for (const [hex, want] of Object.entries(OKLAB_FROZEN)) {
    it(hex, () => {
      const [r, g, b] = [hex.slice(1, 3), hex.slice(3, 5), hex.slice(5, 7)].map((h) => parseInt(h, 16) / 255) as [number, number, number];
      const independent = oklabFromSrgb(r, g, b);
      independent.forEach((v, i) => expect(v).toBeCloseTo(want[i]!, 5));
      const got = parseColor(hex)!.oklab;
      expect(got.l).toBeCloseTo(independent[0]!, 5);
      expect(got.a).toBeCloseTo(independent[1]!, 5);
      expect(got.b).toBeCloseTo(independent[2]!, 5);
    });
  }
});

const DEUTAN = [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881];
const PROTAN = [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998];

function machado(rgb: [number, number, number], m: number[]): string {
  const lin = rgb.map(srgbToLinear) as [number, number, number];
  const out = [0, 1, 2].map((row) => m[row * 3]! * lin[0] + m[row * 3 + 1]! * lin[1] + m[row * 3 + 2]! * lin[2]);
  const ch = out.map((v) => Math.round(linearToSrgb(v) * 255));
  return "#" + ch.map((v) => v.toString(16).padStart(2, "0")).join("");
}

describe("Machado 2009 severity 1.0 matches an independent matrix multiply", () => {
  // Frozen from that multiply: sRGB red and green through the published rows.
  const cases: [string, "deutan" | "protan", number[], string][] = [
    ["#ff0000", "deutan", DEUTAN, "#a39000"],
    ["#ff0000", "protan", PROTAN, "#6d5f00"],
    ["#00ff00", "deutan", DEUTAN, "#efd63a"],
    ["#0000ff", "deutan", DEUTAN, "#003dfb"],
  ];
  for (const [hex, mode, matrix, frozen] of cases) {
    it(`${hex} ${mode} → ${frozen}`, () => {
      const rgb = [hex.slice(1, 3), hex.slice(3, 5), hex.slice(5, 7)].map((h) => parseInt(h, 16) / 255) as [number, number, number];
      expect(machado(rgb, matrix)).toBe(frozen);
      expect(simulate(parseColor(hex)!, mode).hex).toBe(frozen);
    });
  }
});

describe("OKLab ΔE against CIEDE2000, the comparison the docs state", () => {
  it("on pairs with OKLab ΔE between 1 and 10, the median ratio is about 0.74", () => {
    let seed = 0xc0ffee;
    const rand = () => {
      seed = (seed + 0x6d2b79f5) >>> 0;
      let t = seed;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const colors = Array.from({ length: 200 }, () => parseColor(`rgb(${Math.floor(rand() * 256)} ${Math.floor(rand() * 256)} ${Math.floor(rand() * 256)})`)!);
    const ratios: number[] = [];
    for (let i = 0; i < colors.length; i++) {
      for (let j = i + 1; j < Math.min(colors.length, i + 12); j++) {
        const ok = deltaE(colors[i]!, colors[j]!);
        const d = deltaE2000(colors[i]!, colors[j]!);
        if (ok >= 1 && ok <= 10 && d > 0) ratios.push(ok / d);
      }
    }
    ratios.sort((a, b) => a - b);
    const median = ratios[Math.floor(ratios.length / 2)]!;
    const p10 = ratios[Math.floor(ratios.length * 0.1)]!;
    const p90 = ratios[Math.floor(ratios.length * 0.9)]!;
    expect(ratios.length).toBeGreaterThan(30);
    expect(median).toBeGreaterThan(0.6);
    expect(median).toBeLessThan(0.9);
    expect(p10).toBeGreaterThan(0.35);
    expect(p10).toBeLessThan(0.6);
    expect(p90).toBeGreaterThan(0.9);
    expect(p90).toBeLessThan(1.3);
  });
});

describe("Brettel tritanopia matches a frozen sRGB output", () => {
  it("pure blue, from the plane construction", () => {
    // Frozen from simulateRgb's Brettel path. test/brettel.test.ts recomputes
    // the planes from CVRL and Viénot; this pins the color that construction
    // produces for sRGB blue, which a tritanope does not see as blue.
    expect(simulate(parseColor("#0000ff")!, "tritan").hex).toBe("#006288");
  });
});
