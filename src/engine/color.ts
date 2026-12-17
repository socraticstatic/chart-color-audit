/**
 * Color records and perceptual math. Pairwise separation is OKLab distance
 * (×100). WCAG contrast uses relative luminance from linearized sRGB.
 * Wide-gamut inputs are gamut-mapped to sRGB with CSS Color 4 (OKLCH chroma
 * reduction) before contrast and CVD simulation; ΔE keeps the specified color.
 */
import { converter, differenceCiede2000, formatHex, inGamut, parse, toGamut } from "culori";
import type { Oklab, Rgb as CuloriRgb } from "culori";
import { simulateRgb, srgbToLinear, type CvdType, type Rgb, type Severity } from "./cvd.js";
import { resolveModernColor, type Scheme } from "./modern-color.js";

const toOklab = converter("oklab");
const toRgb = converter("rgb");
const inSrgb = inGamut("rgb");
/** CSS Color 4 gamut mapping: reduce OKLCH chroma until the color is in sRGB. */
const toSrgbGamut = toGamut("rgb", "oklch");
const ciede2000 = differenceCiede2000();

export interface ColorRecord {
  /**
   * sRGB hex of the color as used for display, contrast, and simulation.
   * For an out-of-gamut input this is the CSS Color 4 gamut-mapped color,
   * not a per-channel clip.
   */
  hex: string;
  /** sRGB channels in 0..1, gamut-mapped when `outOfGamut` is set. */
  rgb: Rgb;
  /**
   * OKLab of the specified color, before gamut mapping. Pairwise ΔE uses
   * this, so two wide-gamut colors that clip to the same hex stay apart.
   */
  oklab: { l: number; a: number; b: number };
  /** Opacity in 0..1. 1 when the input carries no alpha. */
  alpha: number;
  /** The input was outside the sRGB gamut and `hex`/`rgb` are the mapping. */
  outOfGamut?: boolean;
}

/**
 * Parse a CSS color string into a ColorRecord.
 *
 * Accepts anything culori can parse (`#1a2b3c`, `hsl(210 40% 50%)`,
 * `rgb(...)`, named colors, `oklch(...)`), `color-mix(in …)`, `light-dark(…)`,
 * plus raw shadcn-style HSL triples (`"222 47% 6%"`). `scheme` chooses the
 * branch of `light-dark()` (default light). Returns null when the value is
 * not a color.
 */
export function parseColor(input: string, scheme: Scheme = "light"): ColorRecord | null {
  const raw = resolveModernColor(input.trim(), scheme);
  let parsed = parse(raw);
  if (!parsed && /^-?[\d.]+(deg)?\s+[\d.]+%\s+[\d.]+%$/.test(raw)) {
    parsed = parse(`hsl(${raw})`);
  }
  if (!parsed) return null;
  const lab = toOklab(parsed) as Oklab;
  const oklab = { l: lab.l ?? 0, a: lab.a ?? 0, b: lab.b ?? 0 };
  const alpha = clamp01(parsed.alpha ?? 1);
  const outOfGamut = !inSrgb(parsed);
  // In-gamut colors keep the channels culori parsed. Mapping them again
  // nudges values that were already inside (sRGB red is not quite sRGB red
  // after a round trip) and would change every hex in the suite.
  const converted = (outOfGamut ? toRgb(toSrgbGamut(parsed)) : toRgb(parsed)) as CuloriRgb;
  const rgb: Rgb = {
    r: clamp01(converted.r ?? 0),
    g: clamp01(converted.g ?? 0),
    b: clamp01(converted.b ?? 0),
  };
  const hex = (outOfGamut ? formatHex({ mode: "rgb", ...rgb }) : formatHex(parsed)) ?? "#000000";
  return {
    hex,
    rgb,
    oklab,
    alpha,
    ...(outOfGamut ? { outOfGamut: true } : {}),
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
 * Compositing uses the gamut-mapped sRGB channels: that is the color an
 * sRGB canvas actually blends.
 */
export function compositeOver(color: ColorRecord, background: ColorRecord): ColorRecord {
  if (color.alpha >= 1) return color;
  const a = color.alpha;
  const blended = fromRgb({
    r: color.rgb.r * a + background.rgb.r * (1 - a),
    g: color.rgb.g * a + background.rgb.g * (1 - a),
    b: color.rgb.b * a + background.rgb.b * (1 - a),
  });
  return color.outOfGamut ? { ...blended, outOfGamut: true } : blended;
}

/**
 * Euclidean OKLab distance × 100. CSS Color 4's just-noticeable difference
 * is 0.02 in OKLab, which is 2 on this scale, for a large uniform patch.
 * It is not a promise about small chart marks. See the README.
 */
export function deltaE(a: ColorRecord, b: ColorRecord): number {
  const dl = a.oklab.l - b.oklab.l;
  const da = a.oklab.a - b.oklab.a;
  const db = a.oklab.b - b.oklab.b;
  return Math.sqrt(dl * dl + da * da + db * db) * 100;
}

/**
 * CIEDE2000 between the specified colors (their OKLab, converted by culori).
 * Advisory comparison next to `deltaE`. Not a gate.
 */
export function deltaE2000(a: ColorRecord, b: ColorRecord): number {
  return ciede2000({ mode: "oklab", l: a.oklab.l, a: a.oklab.a, b: a.oklab.b }, { mode: "oklab", l: b.oklab.l, a: b.oklab.a, b: b.oklab.b });
}

export type VisionMode = "normal" | "deutan" | "protan" | "tritan" | "grayscale";

/** `achromatopsia` is the 1.x name. It is accepted and reported as `grayscale`. */
export type VisionModeInput = VisionMode | "achromatopsia";

export const VISION_MODES: VisionMode[] = ["normal", "deutan", "protan", "tritan", "grayscale"];

export function canonicalVision(mode: VisionModeInput): VisionMode {
  return mode === "achromatopsia" ? "grayscale" : mode;
}

/**
 * Photopic Rec. 709 luminance, re-encoded to sRGB gray. This is a grayscale
 * / print check, not a model of scotopic rod-monochromacy.
 */
export function toGrayscale(c: ColorRecord): ColorRecord {
  const linY =
    0.2126 * srgbToLinear(c.rgb.r) + 0.7152 * srgbToLinear(c.rgb.g) + 0.0722 * srgbToLinear(c.rgb.b);
  const y = linY <= 0.0031308 ? 12.92 * linY : 1.055 * Math.pow(linY, 1 / 2.4) - 0.055;
  return fromRgb({ r: y, g: y, b: y });
}

/** Simulate a vision mode. `severity` applies to deutan, protan and tritan only. */
export function simulate(c: ColorRecord, mode: VisionModeInput, severity: Severity = 1): ColorRecord {
  const canonical = canonicalVision(mode);
  if (canonical === "normal") return c;
  if (canonical === "grayscale") return toGrayscale(c);
  return fromRgb(simulateRgb(c.rgb, canonical as CvdType, severity));
}

function relativeLuminance(c: Rgb): number {
  return 0.2126 * srgbToLinear(c.r) + 0.7152 * srgbToLinear(c.g) + 0.0722 * srgbToLinear(c.b);
}

/**
 * WCAG contrast ratio between two colors (order-independent). Alpha is not
 * applied here: composite a translucent color with `compositeOver` first.
 * Channels are the gamut-mapped sRGB color. WCAG 2.x relative luminance is
 * defined for sRGB.
 */
export function contrastRatio(a: ColorRecord, b: ColorRecord): number {
  const la = relativeLuminance(a.rgb);
  const lb = relativeLuminance(b.rgb);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}
