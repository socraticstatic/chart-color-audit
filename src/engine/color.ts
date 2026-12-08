/**
 * Color records and perceptual math. All comparison math happens in OKLab;
 * WCAG contrast uses classic relative luminance from linearized sRGB.
 */
import { converter, formatHex, parse } from "culori";
import type { Oklab, Rgb as CuloriRgb } from "culori";
import { simulateRgb, srgbToLinear, type CvdType, type Rgb, type Severity } from "./cvd.js";

const toOklab = converter("oklab");
const toRgb = converter("rgb");

export interface ColorRecord {
  /** Normalized #rrggbb hex of the color as parsed. */
  hex: string;
  /** sRGB channels in 0..1. */
  rgb: Rgb;
  /** OKLab coordinates. */
  oklab: { l: number; a: number; b: number };
  /** Opacity in 0..1. 1 when the input carries no alpha. */
  alpha: number;
}

/**
 * Parse a CSS color string into a ColorRecord.
 *
 * Accepts anything culori can parse (`#1a2b3c`, `hsl(210 40% 50%)`,
 * `rgb(...)`, named colors, `oklch(...)`) plus raw shadcn-style HSL triples
 * (`"222 47% 6%"`), which are wrapped as `hsl(...)` before parsing.
 * Returns null when the value is not a color.
 */
export function parseColor(input: string): ColorRecord | null {
  const raw = input.trim();
  let parsed = parse(raw);
  if (!parsed && /^-?[\d.]+(deg)?\s+[\d.]+%\s+[\d.]+%$/.test(raw)) {
    parsed = parse(`hsl(${raw})`);
  }
  if (!parsed) return null;
  const converted = toRgb(parsed) as CuloriRgb;
  const r = converted.r ?? 0;
  const g = converted.g ?? 0;
  const b = converted.b ?? 0;
  // Wide-gamut inputs (display-p3, high-chroma oklch) and out-of-range rgb()
  // channels convert to sRGB values outside 0..1. The hex is clipped, so the
  // channels are clipped the same way: every number the audit reports then
  // describes the color the hex names. Unclipped, the sRGB transfer function
  // is fed values it is not defined for and contrast comes out wrong, even
  // negative (issue #1).
  const rgb: Rgb = { r: clamp01(r), g: clamp01(g), b: clamp01(b) };
  const clipped = rgb.r !== r || rgb.g !== g || rgb.b !== b;
  const lab = (clipped ? toOklab({ mode: "rgb", ...rgb }) : toOklab(parsed)) as Oklab;
  return {
    hex: formatHex(parsed) ?? "#000000",
    rgb,
    oklab: { l: lab.l ?? 0, a: lab.a ?? 0, b: lab.b ?? 0 },
    alpha: clamp01(parsed.alpha ?? 1),
  };
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function fromRgb(rgb: Rgb): ColorRecord {
  const lab = toOklab({ mode: "rgb", ...rgb }) as Oklab;
  return {
    hex: formatHex({ mode: "rgb", ...rgb }) ?? "#000000",
    rgb,
    oklab: { l: lab.l ?? 0, a: lab.a ?? 0, b: lab.b ?? 0 },
    alpha: 1,
  };
}

/**
 * The color a viewer sees when `color` is drawn on an opaque `background`:
 * source-over compositing in sRGB, as browsers do by default. An opaque
 * color is returned unchanged. hex, rgb and oklab ignore alpha, so every
 * measurement of a translucent color has to go through this first.
 */
export function compositeOver(color: ColorRecord, background: ColorRecord): ColorRecord {
  if (color.alpha >= 1) return color;
  const a = color.alpha;
  return fromRgb({
    r: color.rgb.r * a + background.rgb.r * (1 - a),
    g: color.rgb.g * a + background.rgb.g * (1 - a),
    b: color.rgb.b * a + background.rgb.b * (1 - a),
  });
}

/**
 * Euclidean OKLab distance × 100 — values land on an intuitive scale where
 * ≈2 is the edge of what a human eye can tell apart (roughly comparable to
 * ΔE2000 magnitudes for small differences).
 */
export function deltaE(a: ColorRecord, b: ColorRecord): number {
  const dl = a.oklab.l - b.oklab.l;
  const da = a.oklab.a - b.oklab.a;
  const db = a.oklab.b - b.oklab.b;
  return Math.sqrt(dl * dl + da * da + db * db) * 100;
}

export type VisionMode = "normal" | "deutan" | "protan" | "tritan" | "achromatopsia";

export const VISION_MODES: VisionMode[] = [
  "normal",
  "deutan",
  "protan",
  "tritan",
  "achromatopsia",
];

/** Rec. 709 luma on linearized channels, re-encoded to sRGB gray. */
export function toGrayscale(c: ColorRecord): ColorRecord {
  const linY =
    0.2126 * srgbToLinear(c.rgb.r) +
    0.7152 * srgbToLinear(c.rgb.g) +
    0.0722 * srgbToLinear(c.rgb.b);
  const y = linY <= 0.0031308 ? 12.92 * linY : 1.055 * Math.pow(linY, 1 / 2.4) - 0.055;
  return fromRgb({ r: y, g: y, b: y });
}

/** Project a color through a vision simulation. */
/** Simulate a vision mode. `severity` applies to deutan, protan and tritan only. */
export function simulate(c: ColorRecord, mode: VisionMode, severity: Severity = 1): ColorRecord {
  if (mode === "normal") return c;
  if (mode === "achromatopsia") return toGrayscale(c);
  return fromRgb(simulateRgb(c.rgb, mode as CvdType, severity));
}

function relativeLuminance(c: Rgb): number {
  return 0.2126 * srgbToLinear(c.r) + 0.7152 * srgbToLinear(c.g) + 0.0722 * srgbToLinear(c.b);
}

/**
 * WCAG contrast ratio between two colors (order-independent). Alpha is not
 * applied here: composite a translucent color with `compositeOver` first.
 */
export function contrastRatio(a: ColorRecord, b: ColorRecord): number {
  const la = relativeLuminance(a.rgb);
  const lb = relativeLuminance(b.rgb);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}
