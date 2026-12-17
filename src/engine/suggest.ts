/**
 * Suggested fixes: for each palette slot a hard finding names, a nearby OKLCH
 * color (lightness, chroma, and hue) that clears the slot with no new hard
 * failure. Hue and chroma move so a yellow does not have to become olive by
 * lightness alone. Locked slots stay put. Identical slots are resolved one
 * at a time, so the second is not handed the first's hex. Translucent colors
 * keep their alpha. A color to try, never applied.
 */
import { converter, formatHex, formatHex8 } from "culori";
import type { AuditInput, AuditResult, Finding } from "./audit.js";
import { compositeOver, contrastRatio, deltaE, parseColor, simulate, VISION_MODES, type ColorRecord } from "./color.js";

export interface Suggestion {
  /** Zero-based palette slot. */
  slot: number;
  /** The slot's color now, as rendered. */
  from: string;
  /** A color to try in its place. Hex, or 8-digit hex when the input has alpha. */
  to: string;
  /** OKLCH lightness change (negative is darker). */
  deltaL: number;
  /** OKLCH chroma change. */
  deltaC: number;
  /** Hue change in degrees, shortest path (positive is counterclockwise in OKLCH). */
  deltaH: number;
}

const toOklch = converter("oklch");
const key = (f: Finding) => [f.check, f.vision ?? "", f.role ?? "", f.ramp ?? "", String(f.severity ?? "")].join("|");

const HUES = [0, 10, -10, 20, -20, 35, -35];
const CHROMA_SCALES = [1, 0.85, 0.65, 1.12];
const LIGHTS: number[] = [0];
for (let k = 1; k <= 16; k++) LIGHTS.push(-k * 0.015, k * 0.015);

function hueDelta(from: number, to: number): number {
  const d = ((to - from + 540) % 360) - 180;
  return Number.isFinite(d) ? d : 0;
}

function isYellow(h: number | undefined): boolean {
  if (h === undefined || !Number.isFinite(h)) return false;
  const w = ((h % 360) + 360) % 360;
  return w >= 70 && w <= 110;
}

interface Candidate {
  css: string;
  deltaL: number;
  deltaC: number;
  deltaH: number;
  distance: number;
}

export function suggestFixes(
  input: AuditInput,
  result: AuditResult,
  run: (input: AuditInput) => AuditResult
): Suggestion[] {
  if (!result.findings.some((f) => f.level === "fail")) return [];
  const locked = new Set(input.locked ?? []);
  const slots = [
    ...new Set(
      result.findings
        .filter(
          (f) =>
            f.level === "fail" &&
            (f.check === "separation" || f.check === "contrast" || f.check === "pair-contrast" || f.check === "label-contrast")
        )
        .flatMap((f) => f.slots)
    ),
  ]
    .filter((slot) => !locked.has(slot))
    .sort((a, b) => a - b);

  const before = new Set(result.findings.filter((f) => f.level === "fail").map(key));
  const scheme = input.scheme ?? "light";
  const background = parseColor(input.background, scheme);
  // Each suggestion is checked against the original palette, so it clears its
  // slot on its own. Chosen hexes are reserved so two identical slots are not
  // handed the same replacement.
  const reserved = new Set<string>();
  for (const index of input.locked ?? []) {
    const lockedColor = result.colors[index];
    if (lockedColor) reserved.add(lockedColor.hex.toLowerCase());
  }
  const out: Suggestion[] = [];

  const stillFailing = (slot: number, findings: Finding[]) =>
    findings.some(
      (f) =>
        f.level === "fail" &&
        f.ramp === undefined &&
        f.slots.includes(slot) &&
        (f.check === "separation" || f.check === "contrast" || f.check === "pair-contrast" || f.check === "label-contrast")
    );

  for (const slot of slots) {
    if (!stillFailing(slot, result.findings)) continue;
    const source = parseColor(input.colors[slot] ?? "", scheme);
    const rendered = result.colors[slot];
    if (!source || !rendered || !background) continue;
    const lch = toOklch({ mode: "rgb", r: source.rgb.r, g: source.rgb.g, b: source.rgb.b });
    if (!lch || lch.l === undefined) continue;
    const l0 = lch.l;
    const c0 = lch.c ?? 0;
    const h0 = lch.h ?? 0;
    const alpha = source.alpha;
    // A low alpha over white cannot reach 3:1 no matter the hue. Trying a
    // more opaque version is part of supporting translucent colors.
    const alphas = alpha >= 1 ? [1] : [...new Set([alpha, Math.min(1, alpha + 0.25), Math.min(1, alpha + 0.5), 1])];

    const others = input.colors
      .filter((_, i) => i !== slot)
      .map((o) => parseColor(o, scheme))
      .filter((o): o is ColorRecord => o !== null)
      .map((o) => compositeOver(o, background));
    const otherSims = VISION_MODES.map((m) => others.map((o) => simulate(o, m)));

    const paint = (l: number, c: number, h: number, a: number): string | null => {
      if (l < 0 || l > 1 || c < 0) return null;
      if (a >= 1) return formatHex({ mode: "oklch", l, c, h });
      return formatHex8({ mode: "oklch", l, c, h, alpha: a }) ?? null;
    };

    const mightPass = (css: string): boolean => {
      if (reserved.has(css.toLowerCase())) return false;
      const raw = parseColor(css, scheme);
      if (!raw) return false;
      const c = compositeOver(raw, background);
      if (contrastRatio(c, background) < result.floors.minContrast && markIsHard(result)) return false;
      return VISION_MODES.every((m, k) => {
        if (m === "grayscale" && result.gray === "advisory") return true;
        const floor = m === "normal" ? result.floors.minDeltaENormal : m === "grayscale" ? result.floors.minDeltaEGray : result.floors.minDeltaECvd;
        const sc = simulate(c, m);
        return otherSims[k]!.every((o) => deltaE(sc, o) >= floor);
      });
    };

    const candidates: Candidate[] = [];
    for (const a of alphas) {
      for (const dl of LIGHTS) {
        for (const hs of HUES) {
          for (const scale of CHROMA_SCALES) {
            const l = l0 + dl;
            const h = h0 + hs;
            const c = Math.max(0, c0 * scale);
            const css = paint(l, c, h, a);
            if (!css || !mightPass(css)) continue;
            const got = parseColor(css, scheme);
            if (!got) continue;
            const renderedCandidate = compositeOver(got, background);
            const fromRendered = parseColor(rendered.hex, scheme);
            const distance = fromRendered ? deltaE(renderedCandidate, fromRendered) : Math.abs(dl) * 100;
            // Darkening a yellow and stripping its chroma is how yellow becomes olive.
            // Prefer a hue move when both would clear.
            const olive = isYellow(h0) && dl < -0.08 && c < c0 * 0.7 ? 8 : 0;
            candidates.push({
              css,
              deltaL: Number((l - l0).toFixed(3)),
              deltaC: Number((c - c0).toFixed(3)),
              deltaH: Number(hueDelta(h0, h).toFixed(1)),
              distance: distance + olive + Math.abs(a - alpha) * 20,
            });
          }
        }
      }
    }
    candidates.sort((a, b) => a.distance - b.distance);

    let chosen: Candidate | null = null;
    const tried = new Set<string>();
    for (const candidate of candidates) {
      if (tried.has(candidate.css)) continue;
      tried.add(candidate.css);
      if (tried.size > 12) break;
      if (reserved.has(candidate.css.toLowerCase())) continue;
      const colors = [...input.colors];
      colors[slot] = candidate.css;
      const r = run({ ...input, colors });
      const slotClear = !stillFailing(slot, r.findings);
      const noNew = r.findings.filter((f) => f.level === "fail").every((f) => before.has(key(f)));
      if (slotClear && noNew) {
        chosen = candidate;
        break;
      }
    }
    if (chosen) {
      reserved.add(chosen.css.toLowerCase());
      out.push({
        slot,
        from: rendered.hex,
        to: chosen.css,
        deltaL: chosen.deltaL,
        deltaC: chosen.deltaC,
        deltaH: chosen.deltaH,
      });
    }
  }
  return out;
}

/** Unlabeled or thin marks hard-fail contrast. Labeled large fills do not. */
function markIsHard(result: AuditResult): boolean {
  const chart = result.chart;
  const large = chart?.marks === "bar" || chart?.marks === "area";
  const carried = chart?.labeled === true || chart?.outlined === true;
  return !(large && carried);
}
