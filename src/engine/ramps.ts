/**
 * Ramps: ordered palettes for quantities. A sequential ramp must change
 * lightness in one direction, and each step must be told from its neighbor
 * under every simulation. A diverging ramp is two such arms meeting at a
 * midpoint, and its two sides must not read as one under a color vision
 * deficiency.
 */
import { deltaE, simulate, VISION_MODES, type ColorRecord, type VisionMode } from "./color.js";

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
  pass: boolean;
  /** Adjacent steps below the floor, closest first. */
  failingSteps: RampStep[];
}

export interface RampArms {
  mode: "deutan" | "protan" | "tritan";
  /** The least ΔE between matching steps of the two arms. */
  minDeltaE: number;
  /** Zero-based matching steps (k and n-1-k) with that ΔE. */
  closestPair: [number, number];
  pass: boolean;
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
  /** Diverging only: the two arms against each other under each CVD simulation. */
  arms?: RampArms[];
  pass: boolean;
}

export interface RampFailure {
  check: "ramp-order" | "ramp-step" | "ramp-arms";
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
  floors: { minStepDeltaE: number; minDeltaECvd: number }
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
      slots: [...new Set(disorder.flat())].sort((a, b) => a - b),
      message:
        kind === "sequential"
          ? `${kind}: lightness does not run one way at steps ${shown}. A reader takes lighter or darker as less or more.`
          : `${kind}: lightness does not run toward the midpoint at steps ${shown}. Each arm should lighten (or darken) toward the middle.`,
    });
  }

  // Adjacent steps under every simulation. In a diverging ramp with an even
  // count the two middle steps are different arms, and are compared too.
  const steps: RampVision[] = VISION_MODES.map((mode) => {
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
      if (d < floors.minStepDeltaE) failing.push({ pair: [i, i + 1], deltaE: d });
    }
    failing.sort((a, b) => a.deltaE - b.deltaE);
    if (failing.length > 0) {
      const shown = failing.slice(0, 5).map((s) => `${s.pair[0] + 1} and ${s.pair[1] + 1} (${s.deltaE.toFixed(2)})`).join(", ");
      failures.push({
        check: "ramp-step",
        vision: mode,
        slots: [...new Set(failing.flatMap((s) => s.pair))].sort((a, b) => a - b),
        message: `${kind}, ${mode}: adjacent steps below ΔE ${floors.minStepDeltaE}: ${shown}${failing.length > 5 ? `, and ${failing.length - 5} more` : ""}.`,
      });
    }
    return { mode, minDeltaE: min, closestStep: closest, pass: failing.length === 0, failingSteps: failing };
  });

  // Diverging: the matching steps of the two arms, under each deficiency.
  let arms: RampArms[] | undefined;
  if (kind === "diverging") {
    const m = Math.floor(n / 2);
    arms = (["deutan", "protan", "tritan"] as const).map((mode) => {
      const sim = colors.map((c) => simulate(c, mode));
      let min = Infinity;
      let pair: [number, number] = [0, n - 1];
      for (let k = 0; k < m; k++) {
        const d = deltaE(sim[k]!, sim[n - 1 - k]!);
        if (d < min) {
          min = d;
          pair = [k, n - 1 - k];
        }
      }
      const pass = min >= floors.minDeltaECvd;
      if (!pass) {
        failures.push({
          check: "ramp-arms",
          vision: mode,
          slots: pair,
          message: `${kind}, ${mode}: steps ${pair[0] + 1} and ${pair[1] + 1}, one from each side, are ΔE ${min.toFixed(2)} apart (floor ${floors.minDeltaECvd}). The two sides read as one.`,
        });
      }
      return { mode, minDeltaE: min, closestPair: pair, pass };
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
      ...(arms ? { arms } : {}),
      pass: failures.length === 0,
    },
    failures,
  };
}
