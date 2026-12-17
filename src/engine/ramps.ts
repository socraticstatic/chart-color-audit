/**
 * Ramps: ordered palettes for quantities. A sequential ramp must change
 * lightness in one direction, and each step must be told from its neighbor
 * under every simulation. A diverging ramp is two such arms meeting at a
 * midpoint, and its two sides must not read as one under a color vision
 * deficiency.
 */
import { deltaE, simulate, VISION_MODES, type ColorRecord, type VisionMode } from "./color.js";
import { formatMeasure } from "./format.js";
import type { Level } from "./levels.js";

export type RampKind = "sequential" | "diverging";

export interface RampStep {
  /** The pair of zero-based steps, or for arms, the two matching steps. */
  pair: [number, number];
  deltaE: number;
}

export interface RampVision {
  mode: VisionMode;
  /** The least ΔE between adjacent steps (Infinity with one step). */
  minDeltaE: number;
  /** Zero-based adjacent steps with that ΔE (null with one step). */
  closestStep: [number, number] | null;
  /** True when every adjacent step clears the floor. */
  pass: boolean;
  /** How a miss is treated. Grayscale is `warn` unless gray is strict. */
  level: Level;
  /** Adjacent steps below the floor, closest first. */
  failingSteps: RampStep[];
}

export interface RampArms {
  mode: "deutan" | "protan" | "tritan";
  /** The least ΔE between any step of one arm and any step of the other. */
  minDeltaE: number;
  /** Zero-based steps, one from each arm, with that ΔE. */
  closestPair: [number, number];
  pass: boolean;
  /** Every cross-arm pair below the floor, closest first. */
  failingPairs: { pair: [number, number]; deltaE: number }[];
}

export interface RampFinding {
  kind: RampKind;
  /** Each step as rendered on the background, and as given. */
  colors: { hex: string; input: string }[];
  /** OKLab lightness of each step. */
  lightness: number[];
  /** Whether lightness runs one way (sequential) or one way per arm toward the midpoint (diverging). */
  ordered: boolean;
  /** For a non-monotonic ramp, the adjacent steps where the direction breaks. */
  disorder: [number, number][];
  /** Adjacent-step separation under each simulation. */
  steps: RampVision[];
  /** Diverging only: every cross-arm pair under each CVD simulation. */
  arms?: RampArms[];
  /**
   * Lightness order under grayscale and each CVD simulation, checked when
   * the unsimulated ramp is already in order. A break here means a reader
   * of that vision does not see a steady ramp.
   */
  simulationOrder: { mode: VisionMode; ordered: boolean; disorder: [number, number][] }[];
  pass: boolean;
}

export interface RampFailure {
  check: "ramp-order" | "ramp-step" | "ramp-arms";
  level: Level;
  slots: number[];
  vision?: VisionMode;
  message: string;
}

const sign = (x: number) => (x > 0 ? 1 : x < 0 ? -1 : 0);

/** Steps i where L[i] to L[i+1] does not move in `dir` (1 up, -1 down). */
function breaks(L: number[], from: number, to: number, dir: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = from; i < to; i++) if (sign(L[i + 1]! - L[i]!) !== dir) out.push([i, i + 1]);
  return out;
}

export function auditRamp(
  kind: RampKind,
  colors: ColorRecord[],
  inputs: string[],
  floors: { minStepDeltaE: number; minDeltaECvd: number; minDeltaEGray: number },
  gray: "advisory" | "strict" = "advisory"
): { finding: RampFinding; failures: RampFailure[] } {
  const n = colors.length;
  const L = colors.map((c) => c.oklab.l);
  const failures: RampFailure[] = [];

  // Direction of lightness.
  let disorder: [number, number][] = [];
  if (kind === "sequential") {
    const dir = sign(L[n - 1]! - L[0]!) || 1;
    disorder = breaks(L, 0, n - 1, dir);
  } else {
    // Arms: steps 0..m-1 and n-m..n-1 run toward the middle; an odd ramp
    // shares its midpoint step m-1 = n-m.
    const half = Math.ceil(n / 2);
    const dir = sign(L[half - 1]! - L[0]!) || 1;
    disorder = [...breaks(L, 0, half - 1, dir), ...breaks(L, n - half, n - 1, -dir)];
  }
  const ordered = disorder.length === 0;
  if (!ordered) {
    const shown = disorder.map(([a, b]) => `${a + 1} to ${b + 1} (L ${L[a]!.toFixed(3)} then ${L[b]!.toFixed(3)})`).join(", ");
    failures.push({
      check: "ramp-order",
      level: "fail",
      slots: [...new Set(disorder.flat())].sort((a, b) => a - b),
      message:
        kind === "sequential"
          ? `${kind}: lightness does not run one way at steps ${shown}. A reader takes lighter or darker as less or more.`
          : `${kind}: lightness does not run toward the midpoint at steps ${shown}. Each arm should lighten (or darken) toward the middle.`,
    });
  }

  // The same order, under grayscale and CVD, only when the original is ordered.
  // A ramp that already fails in normal vision does not grow a finding per simulation.
  const simulationOrder: RampFinding["simulationOrder"] = [];
  if (ordered) {
    const half = Math.ceil(n / 2);
    for (const mode of VISION_MODES) {
      if (mode === "normal") continue;
      const simL = colors.map((c) => simulate(c, mode).oklab.l);
      let simDisorder: [number, number][] = [];
      if (kind === "sequential") {
        const dir = sign(simL[n - 1]! - simL[0]!) || 1;
        simDisorder = breaks(simL, 0, n - 1, dir);
      } else {
        const dir = sign(simL[half - 1]! - simL[0]!) || 1;
        simDisorder = [...breaks(simL, 0, half - 1, dir), ...breaks(simL, n - half, n - 1, -dir)];
      }
      const simOrdered = simDisorder.length === 0;
      simulationOrder.push({ mode, ordered: simOrdered, disorder: simDisorder });
      if (simOrdered) continue;
      const shown = simDisorder.map(([a, b]) => `${a + 1} to ${b + 1}`).join(", ");
      const advisory = mode === "grayscale" && gray === "advisory";
      failures.push({
        check: "ramp-order",
        level: advisory ? "warn" : "fail",
        vision: mode,
        slots: [...new Set(simDisorder.flat())].sort((a, b) => a - b),
        message: advisory
          ? `${kind}, grayscale: lightness order breaks at steps ${shown}. Advisory: this is photopic Rec. 709 luminance (a grayscale or print view), not a model of rod vision.`
          : `${kind}, ${mode}: lightness order breaks under simulation at steps ${shown}. A reader with this vision does not see a steady ramp.`,
      });
    }
  }

  // Adjacent steps under every simulation. In a diverging ramp with an even
  // count the two middle steps are different arms, and are compared too.
  const steps: RampVision[] = VISION_MODES.map((mode) => {
    const floor = mode === "grayscale" ? floors.minDeltaEGray : floors.minStepDeltaE;
    const advisory = mode === "grayscale" && gray === "advisory";
    const sim = colors.map((c) => simulate(c, mode));
    let min = Infinity;
    let closest: [number, number] | null = null;
    const failing: RampStep[] = [];
    for (let i = 0; i < n - 1; i++) {
      const d = deltaE(sim[i]!, sim[i + 1]!);
      if (d < min) {
        min = d;
        closest = [i, i + 1];
      }
      if (d < floor) failing.push({ pair: [i, i + 1], deltaE: d });
    }
    failing.sort((a, b) => a.deltaE - b.deltaE);
    if (failing.length > 0) {
      const shown = failing
        .slice(0, 5)
        .map((s) => `${s.pair[0] + 1} and ${s.pair[1] + 1} (${formatMeasure(s.deltaE, 2, floor)})`)
        .join(", ");
      failures.push({
        check: "ramp-step",
        level: advisory ? "warn" : "fail",
        vision: mode,
        slots: [...new Set(failing.flatMap((s) => s.pair))].sort((a, b) => a - b),
        message: `${kind}, ${mode}: adjacent steps below ΔE ${floor}: ${shown}${failing.length > 5 ? `, and ${failing.length - 5} more` : ""}.${advisory ? " Advisory: grayscale is a photopic luminance check, and it does not fail the audit unless gray is strict." : ""}`,
      });
    }
    return { mode, minDeltaE: min, closestStep: closest, pass: failing.length === 0, level: advisory ? "warn" : "fail", failingSteps: failing };
  });

  // Diverging: every step of one arm against every step of the other, not
  // only the mirrored pair k vs n-1-k. The light steps near the middle are
  // where the two sides most often collapse into one.
  let arms: RampArms[] | undefined;
  if (kind === "diverging") {
    const leftEnd = Math.floor(n / 2);
    const rightStart = Math.ceil(n / 2);
    arms = (["deutan", "protan", "tritan"] as const).map((mode) => {
      const sim = colors.map((c) => simulate(c, mode));
      let min = Infinity;
      let pair: [number, number] = [0, n - 1];
      const failingPairs: RampArms["failingPairs"] = [];
      for (let i = 0; i < leftEnd; i++) {
        for (let j = rightStart; j < n; j++) {
          const d = deltaE(sim[i]!, sim[j]!);
          if (d < floors.minDeltaECvd) failingPairs.push({ pair: [i, j], deltaE: d });
          if (d < min) {
            min = d;
            pair = [i, j];
          }
        }
      }
      failingPairs.sort((a, b) => a.deltaE - b.deltaE);
      const pass = min >= floors.minDeltaECvd;
      if (!pass) {
        const rest = failingPairs.filter((p) => p.pair[0] !== pair[0] || p.pair[1] !== pair[1]);
        const shown = rest
          .slice(0, 5)
          .map((p) => `${p.pair[0] + 1} and ${p.pair[1] + 1} (${formatMeasure(p.deltaE, 2, floors.minDeltaECvd)})`)
          .join(", ");
        failures.push({
          check: "ramp-arms",
          level: "fail",
          vision: mode,
          slots: [...new Set(failingPairs.flatMap((p) => p.pair))].sort((a, b) => a - b),
          message: `${kind}, ${mode}: steps ${pair[0] + 1} and ${pair[1] + 1}, one from each side, are ΔE ${formatMeasure(min, 2, floors.minDeltaECvd)} apart (floor ${floors.minDeltaECvd}).${rest.length > 0 ? ` Also across the arms: ${shown}${rest.length > 5 ? `, and ${rest.length - 5} more` : ""}.` : ""} The two sides read as one.`,
        });
      }
      return { mode, minDeltaE: min, closestPair: pair, pass, failingPairs };
    });
  }

  return {
    finding: {
      kind,
      colors: colors.map((c, i) => ({ hex: c.hex, input: inputs[i] ?? "" })),
      lightness: L,
      ordered,
      disorder,
      steps,
      simulationOrder,
      ...(arms ? { arms } : {}),
      pass: !failures.some((f) => f.level === "fail"),
    },
    failures,
  };
}
