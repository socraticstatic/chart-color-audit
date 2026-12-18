/**
 * Szafir's size-dependent color difference model for chart marks:
 * D. A. Szafir, "Modeling Color Difference for Visualization Design",
 * IEEE VIS 2017 (IEEE TVCG 24(1), 2018).
 *
 * For each CIELAB axis x the paper fits p = m_x(s) · Δx, where p is the
 * proportion of viewers who see a difference and s is the mark size in
 * degrees of visual angle (Eq. 2 and 3). The noticeable difference for a
 * proportion p is ND_x(p, s) = p / m_x(s), with m_x(s) = c_x + k_x / s.
 * The scaled difference of Eq. 4,
 *   ΔE(p, s) = sqrt(Σ (Δx / ND_x(p, s))²),
 * is 1 when p of viewers see the difference. Solving that for p gives the
 * predicted share used here: p = sqrt(Σ (m_x(s) · Δx)²).
 *
 * Constants: Eq. 5 to 7 (scatterplot points, s = diameter, tested 0.25° to
 * 2.0°) and Eq. 14 to 16 (lines, s = thickness, tested 0.05° to 0.35°).
 * Pinned by test/szafir.test.ts, which also checks the point model against
 * the independent replication by Hye, McNutt and Isaacs (2026).
 * Do not "fix" them without re-reading the paper.
 */
import { converter } from "culori";
import type { ColorRecord } from "./color.js";

export interface AxisModel {
  /** c_x: the size-independent slope. */
  c: number;
  /** k_x: the size term, divided by s. Negative: small marks need more. */
  k: number;
}

export interface MarkModel {
  L: AxisModel;
  a: AxisModel;
  b: AxisModel;
  /** The smallest and largest size the paper tested, in degrees. */
  tested: [number, number];
}

export const SZAFIR_POINT: MarkModel = {
  L: { c: 0.0937, k: -0.0085 },
  a: { c: 0.0775, k: -0.0121 },
  b: { c: 0.0611, k: -0.0096 },
  tested: [0.25, 2.0],
};

export const SZAFIR_LINE: MarkModel = {
  L: { c: 0.0742, k: -0.0023 },
  a: { c: 0.0623, k: -0.0015 },
  b: { c: 0.0425, k: -0.0009 },
  tested: [0.05, 0.35],
};

const toLab = converter("lab65");

/** ND_x(p, s): the CIELAB difference on one axis that p of viewers see. */
export function noticeableDifference(axis: AxisModel, size: number, p = 0.5): number {
  return p / (axis.c + axis.k / size);
}

/** Predicted share of viewers (0 to 1, capped) who see a and b differ at this size. */
export function detectionShare(a: ColorRecord, b: ColorRecord, model: MarkModel, size: number): number {
  const la = toLab({ mode: "rgb", ...a.rgb });
  const lb = toLab({ mode: "rgb", ...b.rgb });
  const slope = (x: AxisModel) => x.c + x.k / size;
  const dL = (la.l ?? 0) - (lb.l ?? 0);
  const da = (la.a ?? 0) - (lb.a ?? 0);
  const db = (la.b ?? 0) - (lb.b ?? 0);
  const p = Math.hypot(slope(model.L) * dL, slope(model.a) * da, slope(model.b) * db);
  return Math.min(1, p);
}
