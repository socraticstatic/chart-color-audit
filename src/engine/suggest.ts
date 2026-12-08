/**
 * Suggested fixes: for each palette slot a finding names, the nearest
 * OKLCH lightness (hue kept, chroma kept unless the color would leave the
 * sRGB gamut) at which the slot clears every floor and no new kind of
 * failure appears. A hex to try, never applied. Not a palette generator.
 */
import { clampChroma, converter, formatHex } from "culori";
import type { AuditInput, AuditResult, Finding } from "./audit.js";
import { contrastRatio, deltaE, parseColor, simulate, VISION_MODES } from "./color.js";

export interface Suggestion {
  /** Zero-based palette slot. */
  slot: number;
  /** The slot's color now, as rendered. */
  from: string;
  /** A hex to try in its place. */
  to: string;
  /** The OKLCH lightness change, in steps of 0.005 (negative is darker). */
  deltaL: number;
}

const STEP = 0.005;
const toOklch = converter("oklch");
const key = (f: Finding) => [f.check, f.vision ?? "", f.role ?? "", f.ramp ?? ""].join("|");

export function suggestFixes(input: AuditInput, result: AuditResult, run: (input: AuditInput) => AuditResult): Suggestion[] {
  if (result.verdict === "pass") return [];
  const slots = [
    ...new Set(
      result.findings
        .filter((f) => f.check === "separation" || f.check === "contrast" || f.check === "pair-contrast")
        .flatMap((f) => f.slots)
    ),
  ].sort((a, b) => a - b);
  const before = new Set(result.findings.map(key));
  const out: Suggestion[] = [];
  for (const slot of slots) {
    const color = result.colors[slot];
    // A translucent color's fix depends on what it is laid over; skip it.
    if (!color || color.alpha !== undefined) continue;
    const lch = toOklch(color.hex);
    if (!lch) continue;
    const l0 = lch.l;
    const background = parseColor(input.background);
    const others = result.colors.filter((_, i) => i !== slot).map((o) => parseColor(o.hex)).filter((o) => o !== null);
    const otherSims = VISION_MODES.map((m) => others.map((o) => simulate(o, m)));
    // A cheap, exact necessary condition: a candidate whose own contrast or
    // dichromacy separation is still below a floor keeps a finding on this
    // slot, so it can never pass the full re-audit. Only survivors pay for it.
    const mightPass = (hex: string): boolean => {
      const c = parseColor(hex);
      if (!c || !background) return true;
      if (contrastRatio(c, background) < result.floors.minContrast) return false;
      return VISION_MODES.every((m, k) => {
        const floor = m === "normal" ? result.floors.minDeltaENormal : result.floors.minDeltaECvd;
        const sc = simulate(c, m);
        return otherSims[k]!.every((o) => deltaE(sc, o) >= floor);
      });
    };
    const tryAt = (l: number): string | null => {
      if (l < 0 || l > 1) return null;
      const hex = formatHex(clampChroma({ mode: "oklch", l, c: lch.c ?? 0, h: lch.h }, "oklch"));
      if (!hex) return null;
      const colors = [...input.colors];
      colors[slot] = hex;
      if (!mightPass(hex)) return null;
      const r = run({ ...input, colors });
      if (r.findings.some((f) => f.slots.includes(slot) && f.ramp === undefined && (f.check === "separation" || f.check === "contrast" || f.check === "pair-contrast"))) {
        return null;
      }
      return r.findings.every((f) => before.has(key(f))) ? hex : null;
    };
    for (let k = 1; k <= Math.ceil(1 / STEP); k++) {
      const d = k * STEP;
      if (l0 - d < 0 && l0 + d > 1) break;
      // At equal distance, darker first: on a light background darker
      // usually helps contrast.
      const down = tryAt(l0 - d);
      if (down) { out.push({ slot, from: color.hex, to: down, deltaL: -Number(d.toFixed(3)) }); break; }
      const up = tryAt(l0 + d);
      if (up) { out.push({ slot, from: color.hex, to: up, deltaL: Number(d.toFixed(3)) }); break; }
    }
  }
  return out;
}
