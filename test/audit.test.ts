import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { audit, bandFor, FLOOR_PRESETS } from "../src/engine/audit.js";
import { parseColor, contrastRatio, deltaE, specifiedDeltaE } from "../src/engine/color.js";
import { parseCssVars } from "../src/parsers/css.js";

const TABLEAU10 = [
  "#4E79A7", "#F28E2B", "#E15759", "#76B7B2", "#59A14F",
  "#EDC948", "#B07AA1", "#FF9DA7", "#9C755F", "#BAB0AC",
];

describe("audit — zero-config palette", () => {
  it("passes a verified-distinct palette on white", () => {
    // Hand-verified: worst separation is grayscale ΔE 4.0; contrast 7.1 / 6.0.
    // (A red/green pair was rejected while writing this test — grayscale ΔE
    // 1.9, below JND. The engine catching that is the product working.)
    const r = audit({ colors: ["#2456A4", "#B03A2E"], background: "#fff" });
    expect(r.verdict).toBe("pass");
    expect(r.perVision).toHaveLength(5);
    for (const v of r.perVision) expect(v.pass).toBe(true);
  });

  it("fails identical colors with a collision band and a named pair", () => {
    const r = audit({ colors: ["#4E79A7", "#4E79A7"], background: "#fff" });
    expect(r.verdict).toBe("fail");
    const normal = r.perVision.find((v) => v.mode === "normal")!;
    expect(normal.band).toBe("collision");
    expect(normal.closestPair).toEqual([0, 1]);
    expect(r.failures.some((f) => f.includes("slots 1 and 2"))).toBe(true);
  });

  it("Tableau 10 on white: names a true worst CVD pair (the gate demo)", () => {
    const r = audit({ colors: TABLEAU10, background: "#fff" });
    // Tableau 10 contains low-contrast light slots (yellow, pink, gray) —
    // the audit must find real findings, not rubber-stamp a famous palette.
    expect(r.verdict).toBe("fail");
    const cvdModes = r.perVision.filter((v) => v.mode !== "normal");
    const worst = cvdModes.reduce((a, b) => (b.minDeltaE < a.minDeltaE ? b : a));
    expect(worst.closestPair).not.toBeNull();
    expect(worst.minDeltaE).toBeGreaterThan(0);
    expect(worst.minDeltaE).toBeLessThan(10); // genuinely close under CVD
  });

  it("throws a clear error for unparseable input", () => {
    expect(() => audit({ colors: ["#zzz"], background: "#fff" })).toThrow(/Cannot parse color 1/);
    expect(() => audit({ colors: [], background: "#fff" })).toThrow(/No colors/);
  });

  it("single color: pairwise n/a, contrast still enforced", () => {
    const r = audit({ colors: ["#eeeeee"], background: "#ffffff" });
    expect(r.perVision.every((v) => v.pass)).toBe(true);
    expect(r.verdict).toBe("fail"); // near-white on white is 1.16:1: with no chart context SC 1.4.11 applies
    expect(r.contrast[0]!.pass).toBe(false);
  });
});

describe("floors modes", () => {
  it("presets are ordered strict > perceptual > redundant-encodings", () => {
    expect(FLOOR_PRESETS.strict.minDeltaENormal).toBeGreaterThan(
      FLOOR_PRESETS.perceptual.minDeltaENormal
    );
    expect(FLOOR_PRESETS.perceptual.minDeltaECvd).toBeGreaterThan(
      FLOOR_PRESETS["redundant-encodings"].minDeltaECvd
    );
  });

  it("a palette can pass redundant-encodings and fail perceptual", () => {
    // Two colors ΔE ≈ 1.67 apart: above the redundant floor 1, below JND 2.
    const close = ["#4E79A7", "#527ead"];
    const relaxed = audit({ colors: close, background: "#fff", mode: "redundant-encodings" });
    const strict = audit({ colors: close, background: "#fff" });
    expect(relaxed.verdict).toBe("pass");
    expect(strict.verdict).toBe("fail");
  });

  it("bandFor words match the thresholds", () => {
    expect(bandFor(15, 2)).toBe("clearly-distinct");
    expect(bandFor(5, 2)).toBe("distinguishable");
    expect(bandFor(1, 0.1)).toBe("patterns-carry-identity");
    expect(bandFor(0.05, 0.1)).toBe("collision");
    // Below a high floor is not a collision. ΔE 9.9 and 3.9 are still different colors.
    expect(bandFor(9.9, 10)).toBe("below-floor");
    expect(bandFor(3.9, 4)).toBe("below-floor");
    expect(bandFor(1.5, 2)).toBe("below-floor");
  });
});

describe("self-audit — the two known truths from the parent project", () => {
  const css = readFileSync(new URL("./fixtures/site.css", import.meta.url), "utf8");
  const vars = parseCssVars(css, ":root");
  // Positive/negative are the palette here; the parent's categorical palette
  // is solver output (not shipped as tokens), and its anchor-2 orange is a
  // documented contrast failure by design (anchors are preferences there).
  const palette = [vars["--chart-positive"]!, vars["--chart-negative"]!];
  const semantic = {
    muted: vars["--chart-muted"]!,
    other: vars["--chart-other"]!,
    target: vars["--chart-target"]!,
    forecast: vars["--chart-forecast"]!,
  };

  it("current tokens pass in redundant-encodings mode", () => {
    const r = audit({
      colors: palette,
      background: vars["--chart-bg"]!,
      semanticRoles: semantic,
      mode: "redundant-encodings",
    });
    expect(r.verdict).toBe("pass");
  });

  it("reverting muted to 65% lightness fails with low contrast (the shipped bug)", () => {
    const r = audit({
      colors: palette,
      background: vars["--chart-bg"]!,
      semanticRoles: { ...semantic, muted: "215 16% 65%" },
      mode: "redundant-encodings",
    });
    expect(r.verdict).toBe("fail");
    const muted = r.semantic.find((s) => s.role === "muted")!;
    expect(muted.status).toBe("low-contrast");
    expect(muted.contrast).toBeLessThan(3);
  });
});

describe("engine parity checks", () => {
  it("parses raw HSL triples exactly like wrapped hsl()", () => {
    const a = parseColor("222 47% 6%")!;
    const b = parseColor("hsl(222 47% 6%)")!;
    expect(a.hex).toBe(b.hex);
  });

  it("contrast ratio matches the hand-computed muted value (~2.55:1 at 65%)", () => {
    const muted65 = parseColor("215 16% 65%")!;
    const white = parseColor("#ffffff")!;
    expect(contrastRatio(muted65, white)).toBeCloseTo(2.55, 1);
  });
});

describe("audit — text tokens (SC 1.4.3)", () => {
  it("fails a mark token reused as text, while it passes as a mark", () => {
    // The exact failure class the parent project shipped 111 instances of:
    // #25935F clears the 3:1 mark floor (3.88:1 on white) and fails the
    // 4.5:1 text floor. One color, two verdicts, both correct.
    const r = audit({
      colors: ["#2456A4", "#B03A2E"],
      background: "#fff",
      textRoles: { positive: "#25935F" },
    });
    expect(r.text).toHaveLength(1);
    expect(r.text[0]!.pass).toBe(false);
    expect(r.text[0]!.ratio).toBeGreaterThan(3); // fine as a mark...
    expect(r.text[0]!.ratio).toBeLessThan(4.5); // ...not as text
    expect(r.verdict).toBe("fail");
    expect(r.failures.some((f) => f.includes("SC 1.4.3"))).toBe(true);
  });

  it("passes a text-safe variant", () => {
    // 152 60% 30% — the parent project's --chart-positive-text.
    const r = audit({
      colors: ["#2456A4", "#B03A2E"],
      background: "#fff",
      textRoles: { positive: "hsl(152 60% 30%)" },
    });
    expect(r.text[0]!.pass).toBe(true);
    expect(r.verdict).toBe("pass");
  });

  it("honors a floors override for the text floor", () => {
    const r = audit({
      colors: ["#2456A4", "#B03A2E"],
      background: "#fff",
      textRoles: { positive: "#25935F" },
      floors: { minTextContrast: 3 },
    });
    expect(r.text[0]!.pass).toBe(true);
  });

  it("resolves text tokens from a CSS variables file", () => {
    const css = readFileSync(new URL("./fixtures/site.css", import.meta.url), "utf8");
    const vars = parseCssVars(css, ":root");
    const positiveText = vars["--chart-positive-text"];
    expect(positiveText).toBeTruthy();
    const r = audit({
      colors: ["#2456A4", "#B03A2E"],
      background: "#fff",
      textRoles: { positive: positiveText! },
    });
    expect(r.text[0]!.pass).toBe(true);
  });
});

// Issue #1, reported by trackoor (credit: https://ucsbplse.github.io/).
// parseColor kept sRGB channels outside 0..1 while the hex was clipped, so
// contrast was measured on a different color from the one reported.
describe("out-of-range and wide-gamut input (issue #1)", () => {
  const inRange = (c: { r: number; g: number; b: number }) =>
    [c.r, c.g, c.b].every((v) => v >= 0 && v <= 1);

  it("keeps rgb channels in 0..1 for wide-gamut colors", () => {
    for (const input of ["color(display-p3 1 0 0)", "oklch(0.724 0.347 8.3)", "rgb(0 -300 0)"]) {
      expect(inRange(parseColor(input)!.rgb), input).toBe(true);
    }
  });

  it("clamps an out-of-range rgb() channel: rgb(0 -300 0) is black, 21:1 on white", () => {
    const c = parseColor("rgb(0 -300 0)")!;
    expect(c.hex).toBe("#000000");
    expect(contrastRatio(c, parseColor("#ffffff")!)).toBeCloseTo(21, 6);
  });

  it("gamut-maps a wide-gamut color and measures contrast on that hex", () => {
    const gray = parseColor("#eaeaea")!;
    const p3 = parseColor("color(display-p3 1 0 0)")!;
    expect(p3.outOfGamut).toBe(true);
    expect(p3.hex).toBe("#ff0b0c");
    expect(contrastRatio(p3, gray)).toBeCloseTo(contrastRatio(parseColor(p3.hex)!, gray), 3);

    const white = parseColor("#ffffff")!;
    const lch = parseColor("oklch(0.724 0.347 8.3)")!;
    expect(lch.outOfGamut).toBe(true);
    expect(contrastRatio(lch, white)).toBeCloseTo(contrastRatio(parseColor(lch.hex)!, white), 2);
  });

  it("does not call two different wide-gamut reds the same color", () => {
    const p3 = parseColor("color(display-p3 1 0 0)")!;
    const lch = parseColor("oklch(0.6 0.35 30)")!;
    expect(p3.hex).not.toBe(lch.hex);
    expect(deltaE(p3, lch)).toBeCloseTo(1.77, 1);
    expect(specifiedDeltaE(p3, lch)).toBeCloseTo(7.03, 1);
  });

  it("no longer fails display-p3 red on #eaeaea, which clears 3:1", () => {
    const r = audit({ colors: ["color(display-p3 1 0 0)"], background: "#eaeaea" });
    expect(r.failures.filter((f) => f.startsWith("contrast"))).toEqual([]);
  });

  it("leaves in-gamut colors untouched", () => {
    const c = parseColor("#4E79A7")!;
    expect(c.rgb.r).toBeCloseTo(0x4e / 255, 12);
    expect(c.rgb.g).toBeCloseTo(0x79 / 255, 12);
    expect(c.rgb.b).toBeCloseTo(0xa7 / 255, 12);
  });
});
