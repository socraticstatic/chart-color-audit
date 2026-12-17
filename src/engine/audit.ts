/**
 * The audit: pairwise perceptual separation under normal vision, three
 * dichromacies and a grayscale (photopic luminance) check; WCAG 2.2 contrast;
 * optional grid, label, and chart-context checks.
 *
 * Floors: "perceptual" fails a pairwise OKLab ΔE below 2 (CSS Color 4's
 * large-patch JND of 0.02) or contrast below 3:1 on a mark that has to carry
 * the meaning itself. Grayscale misses are warnings unless `gray` is strict
 * or print. "redundant-encodings" only fails an outright collision.
 * "strict" demands clear separation and does not, by itself, hard-fail
 * grayscale: that is `gray: "strict"`.
 */
import { SEVERITIES, type Severity } from "./cvd.js";
import { apcaContrast } from "./apca.js";
import { formatMeasure } from "./format.js";
import type { Level } from "./levels.js";
import type { Scheme } from "./modern-color.js";
import { auditRamp, type RampFinding, type RampKind } from "./ramps.js";
import { suggestFixes, type Suggestion } from "./suggest.js";
import {
  compositeOver,
  contrastRatio,
  deltaE,
  deltaE2000,
  parseColor,
  specifiedDeltaE,
  simulate,
  VISION_MODES,
  type ColorRecord,
  type VisionMode,
} from "./color.js";

export type { Level } from "./levels.js";
export type { Scheme } from "./modern-color.js";

export type FloorsMode = "perceptual" | "redundant-encodings" | "strict";

/** `print` is an input alias of `strict`: grayscale misses fail the audit. */
export type GrayPolicy = "advisory" | "strict";
export type GrayInput = GrayPolicy | "print";

export type MarkKind = "line" | "point" | "bar" | "area";

/** What the colors paint. Omitted means thin, unlabeled marks: 3:1 is a hard floor. */
export interface ChartContext {
  marks?: MarkKind;
  /** A text label names the series, so the fill is not the only way to read it. */
  labeled?: boolean;
  /** A stroke or outline carries the boundary. */
  outlined?: boolean;
}

export interface Floors {
  /** Min pairwise ΔE (OKLab × 100) under normal vision. */
  minDeltaENormal: number;
  /** Min pairwise ΔE under deutan, protan and tritan simulation. */
  minDeltaECvd: number;
  /**
   * Min pairwise ΔE under grayscale (photopic Rec. 709 luminance).
   * A miss is a warning unless `gray` is strict or print.
   */
  minDeltaEGray: number;
  /** Min WCAG contrast ratio of every color vs. the background. */
  minContrast: number;
  /** Min WCAG contrast for tokens rendered as UI text (SC 1.4.3). */
  minTextContrast: number;
  /**
   * Min WCAG contrast between any two series. 0 (the default in every
   * preset) turns the check off. Set it to 3 for charts whose series touch
   * with nothing between them (pie slices, stacked bars or areas with no
   * gap or stroke), where SC 1.4.11 asks for 3:1 across the shared edge.
   */
  minPairContrast: number;
  /**
   * Min ΔE between adjacent steps of a sequential or diverging ramp, under
   * normal vision and each dichromacy. Grayscale steps use `minDeltaEGray`.
   */
  minStepDeltaE: number;
  /**
   * Min ΔE between each series and the grid or axis color. The check runs
   * only when `grid` is set. 0 turns it off.
   */
  minDeltaEvsGrid: number;
  /**
   * Min WCAG contrast of `label` against each mark it sits on. The check
   * runs only when `label` is set.
   */
  minLabelContrast: number;
  /**
   * Advisory separation for thin marks (`line` or `point`). A pair that
   * clears the hard floor but sits under this is a warning. It is twice the
   * perceptual large-patch floor, not a published small-mark JND.
   */
  minDeltaEThin: number;
}

export const FLOOR_PRESETS: Record<FloorsMode, Floors> = {
  perceptual: {
    minDeltaENormal: 2,
    minDeltaECvd: 2,
    minDeltaEGray: 2,
    minContrast: 3,
    minTextContrast: 4.5,
    minPairContrast: 0,
    minStepDeltaE: 2,
    minDeltaEvsGrid: 2,
    minLabelContrast: 4.5,
    minDeltaEThin: 4,
  },
  "redundant-encodings": {
    minDeltaENormal: 1,
    minDeltaECvd: 0.1,
    minDeltaEGray: 0.1,
    minContrast: 3,
    minTextContrast: 4.5,
    minPairContrast: 0,
    minStepDeltaE: 1,
    minDeltaEvsGrid: 0.1,
    minLabelContrast: 4.5,
    minDeltaEThin: 2,
  },
  strict: {
    minDeltaENormal: 10,
    minDeltaECvd: 4,
    minDeltaEGray: 4,
    minContrast: 3,
    minTextContrast: 4.5,
    minPairContrast: 0,
    minStepDeltaE: 4,
    minDeltaEvsGrid: 4,
    minLabelContrast: 4.5,
    minDeltaEThin: 10,
  },
};

/**
 * Near-indistinguishable. CSS Color 4's large-patch JND is ΔE 2 on this
 * scale; below 1 is well under that, and it is the only range labeled
 * COLLISION. Missing a higher floor is `below-floor`, not a collision.
 */
export const COLLISION_DELTA_E = 1;

/** Human-word reading of a measured minimum pairwise ΔE. */
export type Band =
  | "clearly-distinct" // ≥ 10
  | "distinguishable" // ≥ 2, the large-patch JND, and not a small-mark guarantee
  | "patterns-carry-identity" // below 2 but at or above the active floor
  | "below-floor" // below the active floor, still above a near-collision
  | "collision"; // below COLLISION_DELTA_E and below the floor

export function bandFor(value: number, floor: number): Band {
  if (value < floor) return value < COLLISION_DELTA_E ? "collision" : "below-floor";
  if (value >= 10) return "clearly-distinct";
  if (value >= 2) return "distinguishable";
  return "patterns-carry-identity";
}

export interface VisionFinding {
  /** The simulation: normal, deutan, protan, tritan or grayscale. */
  mode: VisionMode;
  /** Minimum pairwise OKLab ΔE (×100) under this simulation. */
  minDeltaE: number;
  /** Zero-based indexes of the closest pair (null when fewer than 2 colors). */
  closestPair: [number, number] | null;
  /** The minimum, in words (null when fewer than 2 colors). */
  band: Band | null;
  /** The separation floor this simulation was held to. */
  floor: number;
  /** Whether the minimum clears the floor. */
  pass: boolean;
  /** How a miss is treated. Grayscale is `warn` unless gray is strict. */
  enforcement: Level;
  /** Advisory CIEDE2000 of the closest pair on that scale. Not a gate. */
  minDeltaE2000: number;
  /** Zero-based pair with that CIEDE2000 (null when fewer than 2 colors). */
  closestPair2000: [number, number] | null;
  /** Every pair below the floor, closest first. Empty when the mode passes. */
  failingPairs: { pair: [number, number]; deltaE: number }[];
  /**
   * Normal vision only, when a color is outside sRGB. Minimum pairwise ΔE of
   * the specified colors, before gamut mapping. The gate is `minDeltaE`,
   * which is the sRGB display color. Not a gate.
   */
  specifiedMinDeltaE?: number;
  specifiedClosestPair?: [number, number] | null;
}

/**
 * Milder color vision deficiency (anomalous trichromacy), for one type.
 * For deutan and protan the sweep is Machado 0.1 to 1.0, and below the floor
 * is a finding. For tritan the sweep is Machado 0.1 to 0.9 only: severity 1.0
 * is Brettel 1997, a different model, and it lives in `perVision`. A jump
 * between Machado 0.9 and Brettel 1.0 is `modelBoundary`, not a severity.
 */
export interface SeverityFinding {
  mode: "deutan" | "protan" | "tritan";
  /** The severity with the lowest minimum ΔE inside this type's sweep. */
  worstSeverity: Severity;
  /** The minimum pairwise ΔE at that severity (Infinity with one color). */
  minDeltaE: number;
  /** Zero-based indexes of the closest pair there (null when fewer than 2 colors). */
  closestPair: [number, number] | null;
  /** The CVD floor this would be held to. */
  floor: number;
  /** True when the minimum is below the floor at that severity. */
  belowFloor: boolean;
  /**
   * Tritan only, when some pair moves by at least ΔE 2 between Machado 0.9
   * and Brettel 1.0. That jump is the model change. It is not counted as a
   * worse severity.
   */
  modelBoundary?: ModelBoundary;
  /**
   * Tritan only. The pair the dichromacy verdict uses, when Machado 0.9 and
   * Brettel 1.0 disagree by at least ΔE 2 on that pair. Present alongside
   * `modelBoundary`, which is the pair with the largest jump anywhere.
   */
  dichromacyBoundary?: ModelBoundary;
}

export interface ModelBoundary {
  machado09: number;
  brettel10: number;
  /** Brettel 1.0 minus Machado 0.9, for `pair`. */
  jump: number;
  pair: [number, number];
}

/** WCAG contrast between series, for charts whose series share an edge. */
export interface PairContrastFinding {
  /** Lowest contrast ratio between any two series (Infinity with one color). */
  min: number;
  /** Zero-based indexes of that pair (null when fewer than 2 colors). */
  lowestPair: [number, number] | null;
  /** The active floor. 0 means the check is off and `pass` is always true. */
  floor: number;
  pass: boolean;
  /** Every pair below the floor, lowest first. Empty when the check is off. */
  failingPairs: { pair: [number, number]; ratio: number }[];
}

export interface ContrastFinding {
  /** Zero-based palette slot. */
  index: number;
  /** The color as rendered on the background. */
  hex: string;
  /** WCAG contrast ratio against the background. */
  ratio: number;
  /**
   * Advisory APCA Lc (0.0.98G-4g) of the mark against the background.
   * Positive: the mark is darker. Negative: the mark is lighter (typical of
   * a light series on a dark theme). Not a gate.
   */
  apcaLc: number;
  /** Whether the ratio clears `floors.minContrast`. */
  pass: boolean;
}

export type SemanticStatus = "ok" | "low-contrast" | "collision" | "cvd-risk" | "gray-risk";

export interface SemanticFinding {
  /** The role name, as the input names it. */
  role: string;
  /** The color as rendered on the background. */
  hex: string;
  /** WCAG contrast ratio against the background. */
  contrast: number;
  /** Closest categorical slot under normal vision (index, ΔE). */
  nearestSlot: number;
  nearestDeltaE: number;
  /** Closest categorical slot under the worst CVD simulation. */
  nearestCvdSlot: number;
  nearestCvdDeltaE: number;
  /**
   * ok; low-contrast and collision fail the audit; cvd-risk and gray-risk
   * are reported and do not, by themselves, change the verdict. gray-risk
   * becomes collision when `gray` is strict.
   */
  status: SemanticStatus;
  /** Why the status is not ok, as a sentence. Null when ok. */
  reason: string | null;
}

export interface AuditInput {
  /** Palette colors, any CSS color string or raw HSL triple. Order = slot order. */
  colors: string[];
  /** Background the marks render on. */
  background: string;
  /** Optional semantic roles (e.g. positive/negative/muted) to check against the palette. */
  semanticRoles?: Record<string, string>;
  /**
   * Tokens rendered as UI text (status labels, captions, table numbers).
   * Marks need 3:1 where the mark itself carries the meaning (SC 1.4.11);
   * small text needs 4.5:1 (SC 1.4.3).
   */
  textRoles?: Record<string, string>;
  /**
   * A sequential ramp, in order (light to dark or dark to light). Checked for
   * lightness running one way and for adjacent steps told apart under every
   * simulation. Not held to the background contrast floor.
   */
  sequential?: string[];
  /**
   * A diverging ramp: one arm, the midpoint, the other arm (at least 3 steps).
   * Each arm must run toward the midpoint in lightness, and every step of one
   * arm must stay apart from every step of the other under each deficiency.
   */
  diverging?: string[];
  /** Floors preset. Default: "perceptual". */
  mode?: FloorsMode;
  /** Per-floor overrides on top of the preset. */
  floors?: Partial<Floors>;
  /**
   * Grayscale policy. Default `advisory`: a photopic-luminance miss is a
   * warning. `strict` and `print` make it a hard failure.
   */
  gray?: GrayInput;
  /** Mark kind and whether a label or outline carries the series. */
  chart?: ChartContext;
  /** Gridline or axis color. Checked against each series when set. */
  grid?: string;
  /** A label drawn on the marks. Contrast is measured against each series color. */
  label?: string;
  /** Zero-based slots a suggestion must not move (brand anchors). */
  locked?: number[];
  /** Which branch of `light-dark()` to use. Default light. */
  scheme?: Scheme;
}

/** Which check a finding comes from. */
export type FindingCheck =
  | "separation"
  | "contrast"
  | "pair-contrast"
  | "semantic"
  | "text"
  | "ramp-order"
  | "ramp-step"
  | "ramp-arms"
  | "gamut"
  | "grid"
  | "label-contrast"
  | "thin-mark";

export const FINDING_CHECKS: FindingCheck[] = [
  "separation",
  "contrast",
  "pair-contrast",
  "semantic",
  "text",
  "ramp-order",
  "ramp-step",
  "ramp-arms",
  "gamut",
  "grid",
  "label-contrast",
  "thin-mark",
];

/**
 * One issue, in a shape a machine can locate. `level: "fail"` breaks the
 * verdict. `level: "warn"` is advisory.
 */
export interface Finding {
  check: FindingCheck;
  level: Level;
  /** The same text as the matching entry of `failures` or `warnings`. */
  message: string;
  /** Zero-based palette slots the finding concerns, ascending. Empty for a role. */
  slots: number[];
  /** The semantic or text role, for those checks. */
  role?: string;
  /** The vision simulation, for a separation, grid, ramp-step or ramp-arms finding. */
  vision?: VisionMode;
  /** Which ramp, for a ramp finding; `slots` are then its steps. */
  ramp?: RampKind;
  /** For a separation finding from a milder deficiency: Machado's severity (0.1 to 0.9). */
  severity?: Severity;
}

export interface TextFinding {
  /** The role name, as the input names it. */
  role: string;
  /** The color as rendered on the background. */
  hex: string;
  /** WCAG contrast ratio against the background. */
  ratio: number;
  /** Advisory APCA Lc of this text against the background. Not a gate. */
  apcaLc: number;
  /** Whether the ratio clears `floors.minTextContrast`. */
  pass: boolean;
}

export type Verdict = "pass" | "warn" | "fail";

export interface AuditResult {
  /**
   * `hex` is the color as rendered on the background, after CSS Color 4
   * gamut mapping when the input was outside sRGB. For a translucent input
   * that is the composited color, and `alpha` carries the input's opacity.
   * `outOfGamut` is set when the specified color was mapped.
   */
  colors: { hex: string; input: string; alpha?: number; outOfGamut?: boolean }[];
  /** The background, normalized to hex, and as given. */
  background: { hex: string; input: string };
  /** The floors preset the audit ran under. */
  mode: FloorsMode;
  /** The floors in force: the preset with any overrides applied. */
  floors: Floors;
  /** `advisory` unless the caller opted into strict/print grayscale. */
  gray: GrayPolicy;
  /** The chart context in force, or null when the caller did not set one. */
  chart: ChartContext | null;
  /** Separation under each simulation, in a fixed order starting with normal. */
  perVision: VisionFinding[];
  /** Each slot's contrast against the background, in slot order. */
  contrast: ContrastFinding[];
  /** Contrast between series, measured always, failing only above a floor of 0. */
  pairContrast: PairContrastFinding;
  /** One entry per semantic role, in input order. */
  semantic: SemanticFinding[];
  /** One entry per text role, in input order. */
  text: TextFinding[];
  /**
   * The worst severity inside each type's sweep. Tritan excludes Brettel 1.0;
   * see `modelBoundary`. Deutan and protan below the floor at a milder
   * severity are findings. Tritan is reported only.
   */
  severity: SeverityFinding[];
  /** One entry per ramp the input declares, sequential first. Empty without ramps. */
  ramps: RampFinding[];
  /**
   * For each palette slot in a hard separation or contrast finding, a hex to
   * try: a joint OKLCH move (lightness, chroma, and hue) that clears it with
   * no new hard failure. Empty when nothing hard fails, and for a locked slot.
   */
  suggestions: Suggestion[];
  /** "fail" when any hard finding exists, "warn" when only warnings do, otherwise "pass". */
  verdict: Verdict;
  /** Human-readable reasons for every hard failure. Empty unless verdict is "fail". */
  failures: string[];
  /** Human-readable warnings. Present, possibly empty, on every result. */
  warnings: string[];
  /** Hard failures and warnings, in the order the checks produced them. */
  findings: Finding[];
  /**
   * Where each color came from, when the audit ran from a config file:
   * `colors[i]` is the line that defines slot i. Absent for a direct call.
   */
  sources?: {
    colors: { file: string; line: number }[];
    background: { file: string; line: number };
    semantic: Record<string, { file: string; line: number }>;
    text: Record<string, { file: string; line: number }>;
    sequential?: { file: string; line: number }[];
    diverging?: { file: string; line: number }[];
    grid?: { file: string; line: number };
    label?: { file: string; line: number };
  };
}

class AuditError extends Error {}

const FLOOR_KEYS: (keyof Floors)[] = [
  "minDeltaENormal",
  "minDeltaECvd",
  "minDeltaEGray",
  "minContrast",
  "minTextContrast",
  "minPairContrast",
  "minStepDeltaE",
  "minDeltaEvsGrid",
  "minLabelContrast",
  "minDeltaEThin",
];

const MARKS: readonly MarkKind[] = ["line", "point", "bar", "area"];

/** Floor overrides, checked: a mistyped floor must not become a silent pass or fail. */
function validFloors(floors: Partial<Floors> | undefined): Partial<Floors> {
  const out: Partial<Floors> = {};
  if (floors === undefined) return out;
  if (typeof floors !== "object" || floors === null || Array.isArray(floors)) {
    throw new AuditError(`"floors" must be an object with any of: ${FLOOR_KEYS.join(", ")}.`);
  }
  for (const [key, value] of Object.entries(floors as Record<string, unknown>)) {
    if (!FLOOR_KEYS.includes(key as keyof Floors)) {
      throw new AuditError(`Unknown floor "${key}". Expected one of: ${FLOOR_KEYS.join(", ")}.`);
    }
    if (value === undefined) continue;
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
      throw new AuditError(`Floor "${key}" must be a number of 0 or more (got ${JSON.stringify(value)}).`);
    }
    out[key as keyof Floors] = value;
  }
  return out;
}

export function normalizeGray(value: GrayInput | undefined): GrayPolicy {
  if (value === undefined || value === "advisory") return "advisory";
  if (value === "strict" || value === "print") return "strict";
  throw new AuditError(`"gray" must be advisory, strict, or print (got ${JSON.stringify(value)}).`);
}

function validChart(chart: ChartContext | undefined): ChartContext | null {
  if (chart === undefined) return null;
  if (typeof chart !== "object" || chart === null || Array.isArray(chart)) {
    throw new AuditError(`"chart" must be an object with any of: marks, labeled, outlined.`);
  }
  const marks = chart.marks;
  if (marks !== undefined && !MARKS.includes(marks)) {
    throw new AuditError(`"chart.marks" must be line, point, bar, or area (got ${JSON.stringify(marks)}).`);
  }
  for (const key of ["labeled", "outlined"] as const) {
    if (chart[key] !== undefined && typeof chart[key] !== "boolean") {
      throw new AuditError(`"chart.${key}" must be a boolean.`);
    }
  }
  return {
    ...(marks ? { marks } : {}),
    ...(chart.labeled ? { labeled: true } : {}),
    ...(chart.outlined ? { outlined: true } : {}),
  };
}

function parseOrThrow(input: string, what: string, scheme: Scheme): ColorRecord {
  const c = parseColor(input, scheme);
  if (!c) throw new AuditError(`Cannot parse ${what}: "${input}"`);
  return c;
}

function fmt(value: number, floor: number, digits = 2): string {
  return formatMeasure(value, digits, floor);
}

/**
 * 3:1 against the background.
 * No chart context: a warning that names the two ways out (3:1, or a label
 * or outline). An explicit line or point, an unlabeled mark, or strict mode
 * hard-fails. A labeled or outlined bar or area warns.
 */
function markContrastLevel(chart: ChartContext | null, mode: FloorsMode): Level {
  if (mode === "strict") return "fail";
  if (!chart) return "warn";
  if (chart.marks === "line" || chart.marks === "point") return "fail";
  if (chart.labeled === true || chart.outlined === true) return "warn";
  return "fail";
}

interface PairScan {
  min: number;
  pair: [number, number] | null;
  min2000: number;
  pair2000: [number, number] | null;
}

function scanPairs(sim: ColorRecord[], ciede = false): PairScan {
  let min = Infinity;
  let pair: [number, number] | null = null;
  let min2000 = Infinity;
  let pair2000: [number, number] | null = null;
  for (let i = 0; i < sim.length; i++) {
    for (let j = i + 1; j < sim.length; j++) {
      const a = sim[i];
      const b = sim[j];
      if (!a || !b) continue;
      const d = deltaE(a, b);
      if (d < min) {
        min = d;
        pair = [i, j];
      }
      // CIEDE2000 is the advisory comparison on the five reported visions.
      // The severity sweep only needs OKLab, and CIEDE2000 is the expensive call.
      if (!ciede) continue;
      const d2 = deltaE2000(a, b);
      if (d2 < min2000) {
        min2000 = d2;
        pair2000 = [i, j];
      }
    }
  }
  return { min, pair, min2000, pair2000 };
}

/**
 * Audit a palette. Throws Error with a clear message on unparseable input;
 * never throws for accessibility failures — those are reported in the result.
 */
export function audit(input: AuditInput): AuditResult {
  const result = auditCore(input);
  result.suggestions = suggestFixes(input, result, auditCore);
  return result;
}

function auditCore(input: AuditInput): AuditResult {
  const mode: FloorsMode = input.mode ?? "perceptual";
  const preset = FLOOR_PRESETS[mode];
  if (!preset) {
    throw new AuditError(`Unknown mode "${String(mode)}" — expected one of ${Object.keys(FLOOR_PRESETS).join(", ")}`);
  }
  const floors: Floors = { ...preset, ...validFloors(input.floors) };
  const gray = normalizeGray(input.gray);
  const chart = validChart(input.chart);
  const scheme: Scheme = input.scheme ?? "light";
  const rampInputs = (["sequential", "diverging"] as const).filter((k) => input[k] !== undefined);
  if (input.colors.length === 0 && rampInputs.length === 0) throw new AuditError("No colors given.");
  for (const k of rampInputs) {
    const steps = input[k]!;
    const least = k === "sequential" ? 2 : 3;
    if (!Array.isArray(steps) || steps.length < least) {
      throw new AuditError(`${k} needs at least ${least} steps (got ${Array.isArray(steps) ? steps.length : "none"}).`);
    }
  }
  if (input.locked !== undefined) {
    if (!Array.isArray(input.locked) || input.locked.some((n) => !Number.isInteger(n) || n < 0)) {
      throw new AuditError(`"locked" must be an array of zero-based slot indexes.`);
    }
  }

  const background = parseOrThrow(input.background, "background", scheme);
  if (background.alpha < 1) {
    throw new AuditError(
      `Background "${input.background}" is not opaque (alpha ${background.alpha}). Give the solid color the marks sit on.`
    );
  }
  const parsed = input.colors.map((c, i) => parseOrThrow(c, `color ${i + 1}`, scheme));
  const colors = parsed.map((c) => compositeOver(c, background));
  const findings: Finding[] = [];
  const note = (f: Omit<Finding, "message" | "level">, message: string, level: Level = "fail") => {
    findings.push({ ...f, level, message });
  };

  parsed.forEach((c, index) => {
    if (!c.outOfGamut) return;
    const shown = colors[index]?.hex ?? c.hex;
    note(
      { check: "gamut", slots: [index] },
      `gamut: slot ${index + 1} (${input.colors[index]}) is outside the sRGB gamut. Shown as ${shown} after CSS Color 4 gamut mapping (OKLCH chroma reduction toward gray). Separation, contrast, and CVD simulation use that sRGB color. The specified wide-gamut distance is reported beside it and does not decide the verdict.`,
      "info"
    );
  });

  const floorOf = (visionMode: VisionMode) =>
    visionMode === "normal" ? floors.minDeltaENormal : visionMode === "grayscale" ? floors.minDeltaEGray : floors.minDeltaECvd;
  const enforcementOf = (visionMode: VisionMode): Level => (visionMode === "grayscale" && gray === "advisory" ? "warn" : "fail");

  const perVision: VisionFinding[] = VISION_MODES.map((visionMode) => {
    const floor = floorOf(visionMode);
    const enforcement = enforcementOf(visionMode);
    if (colors.length < 2) {
      return {
        mode: visionMode,
        minDeltaE: Infinity,
        closestPair: null,
        band: null,
        floor,
        pass: true,
        enforcement,
        minDeltaE2000: Infinity,
        closestPair2000: null,
        failingPairs: [],
      };
    }
    const sim = colors.map((c) => simulate(c, visionMode));
    const scan = scanPairs(sim, true);
    const failingPairs = scan.pair
      ? sim
          .flatMap((_, i) =>
            sim.slice(i + 1).map((b, k) => {
              const j = i + 1 + k;
              const a = sim[i];
              if (!a || !b) return null;
              const d = deltaE(a, b);
              return d < floor ? { pair: [i, j] as [number, number], deltaE: d } : null;
            })
          )
          .filter((p): p is { pair: [number, number]; deltaE: number } => p !== null)
          .sort((x, y) => x.deltaE - y.deltaE)
      : [];
    const min = scan.min;
    const pair = scan.pair ?? [0, 1];
    const pass = min >= floor;
    if (!pass && pair) {
      const others = failingPairs.slice(1);
      const shown = others
        .slice(0, 5)
        .map((p) => `${p.pair[0] + 1} and ${p.pair[1] + 1} (${fmt(p.deltaE, floor)})`)
        .join(", ");
      const more =
        others.length === 0 ? "" : ` Also below the floor: ${shown}${others.length > 5 ? `, and ${others.length - 5} more` : ""}.`;
      const slots = [...new Set(failingPairs.flatMap((p) => p.pair))].sort((a, b) => a - b);
      const grayNote =
        visionMode === "grayscale"
          ? gray === "advisory"
            ? " Advisory: this is photopic Rec. 709 luminance (grayscale or print), not scotopic rod vision, and it does not fail the audit unless gray is strict."
            : " Grayscale here is photopic Rec. 709 luminance, not a model of rod-monochromacy."
          : "";
      note(
        { check: "separation", slots, vision: visionMode },
        `${visionMode}: slots ${pair[0] + 1} and ${pair[1] + 1} are ΔE ${fmt(min, floor)} apart (floor ${floor}).${more}${grayNote}`,
        enforcement
      );
    }
    let specifiedMinDeltaE: number | undefined;
    let specifiedClosestPair: [number, number] | null | undefined;
    if (visionMode === "normal" && colors.some((c) => c.outOfGamut)) {
      let sMin = Infinity;
      let sPair: [number, number] | null = null;
      for (let i = 0; i < colors.length; i++) {
        for (let j = i + 1; j < colors.length; j++) {
          const d = specifiedDeltaE(colors[i]!, colors[j]!);
          if (d < sMin) {
            sMin = d;
            sPair = [i, j];
          }
        }
      }
      specifiedMinDeltaE = sMin;
      specifiedClosestPair = sPair;
      if (sPair) {
        note(
          { check: "gamut", slots: [...sPair] },
          `wide-gamut: slots ${sPair[0] + 1} and ${sPair[1] + 1} are ΔE ${fmt(sMin, floor)} apart as specified, and ΔE ${fmt(min, floor)} apart after gamut mapping to sRGB. The gate uses the sRGB distance. The specified distance is what a wide-gamut display can show.`,
          "info"
        );
      }
    }
    return {
      mode: visionMode,
      minDeltaE: min,
      closestPair: scan.pair,
      band: bandFor(min, floor),
      floor,
      pass,
      enforcement,
      minDeltaE2000: scan.min2000,
      closestPair2000: scan.pair2000,
      failingPairs,
      ...(specifiedMinDeltaE !== undefined ? { specifiedMinDeltaE, specifiedClosestPair } : {}),
    };
  });

  const thin = chart?.marks === "line" || chart?.marks === "point";
  if (thin) {
    for (const v of perVision) {
      if (!v.pass || v.closestPair === null || v.minDeltaE >= floors.minDeltaEThin) continue;
      note(
        { check: "thin-mark", slots: [...v.closestPair], vision: v.mode },
        `thin-mark: ${v.mode}: slots ${v.closestPair[0] + 1} and ${v.closestPair[1] + 1} are ΔE ${fmt(v.minDeltaE, floors.minDeltaEThin)} apart. That clears the floor of ${v.floor}. Advisory for ${chart?.marks} marks: CSS Color 4's ΔE 2 is a large-patch just-noticeable difference, and small marks need more (advisory floor ${floors.minDeltaEThin}).`,
        "warn"
      );
    }
  }

  const severity: SeverityFinding[] = (["deutan", "protan", "tritan"] as const).map((m) => {
    const rows = m === "tritan" ? SEVERITIES.filter((s) => s < 1) : SEVERITIES;
    let best: { s: Severity; min: number; pair: [number, number] | null } = { s: rows[0] ?? 0.1, min: Infinity, pair: null };
    for (const s of rows) {
      const scan = scanPairs(colors.map((c) => simulate(c, m, s)));
      if (scan.min < best.min || (scan.min === best.min && s === 1)) best = { s, min: scan.min, pair: scan.pair };
    }
    const found: SeverityFinding = {
      mode: m,
      worstSeverity: best.s,
      minDeltaE: best.min,
      closestPair: best.pair,
      floor: floors.minDeltaECvd,
      belowFloor: best.min < floors.minDeltaECvd,
    };
    if (m === "tritan" && colors.length >= 2) {
      const at09 = colors.map((c) => simulate(c, "tritan", 0.9));
      const at10 = colors.map((c) => simulate(c, "tritan", 1));
      let jump = 0;
      let boundary: SeverityFinding["modelBoundary"];
      for (let i = 0; i < colors.length; i++) {
        for (let j = i + 1; j < colors.length; j++) {
          const d09 = deltaE(at09[i]!, at09[j]!);
          const d10 = deltaE(at10[i]!, at10[j]!);
          const d = d10 - d09;
          if (Math.abs(d) > Math.abs(jump)) {
            jump = d;
            boundary = { machado09: d09, brettel10: d10, jump: d, pair: [i, j] };
          }
        }
      }
      if (boundary && Math.abs(boundary.jump) >= 2) found.modelBoundary = boundary;
      const failing = perVision.find((v) => v.mode === "tritan");
      if (failing?.closestPair && !failing.pass) {
        const [i, j] = failing.closestPair;
        const d09 = deltaE(at09[i]!, at09[j]!);
        const d10 = deltaE(at10[i]!, at10[j]!);
        const pairJump = d10 - d09;
        if (Math.abs(pairJump) >= 2) {
          found.dichromacyBoundary = { machado09: d09, brettel10: d10, jump: pairJump, pair: [i, j] };
        }
      }
    }
    const dichromacy = perVision.find((v) => v.mode === m);
    if (m !== "tritan" && found.belowFloor && found.worstSeverity !== 1 && dichromacy?.pass && best.pair) {
      note(
        { check: "separation", slots: [...best.pair], vision: m, severity: best.s },
        `${m} (milder, severity ${best.s}): slots ${best.pair[0] + 1} and ${best.pair[1] + 1} are ΔE ${fmt(best.min, floors.minDeltaECvd)} apart (floor ${floors.minDeltaECvd}).`
      );
    }
    return found;
  });

  const contrastLevel = markContrastLevel(chart, mode);
  const contrast: ContrastFinding[] = colors.map((c, index) => {
    const ratio = contrastRatio(c, background);
    const apcaLc = apcaContrast(c.rgb, background.rgb);
    const pass = ratio >= floors.minContrast;
    if (!pass) {
      const carried =
        chart?.labeled && chart?.outlined
          ? "labeled and outlined"
          : chart?.labeled
            ? "labeled"
            : chart?.outlined
              ? "outlined"
              : chart?.marks;
      const message =
        contrastLevel === "warn" && !chart
          ? `contrast: slot ${index + 1} (${c.hex}) is ${fmt(ratio, floors.minContrast)}:1 vs. background, below ${floors.minContrast}:1. Advisory: give this mark ${floors.minContrast}:1 contrast, or a label or an outline. WCAG 2.2 SC 1.4.11 applies 3:1 where the mark itself is required to understand the content.`
          : contrastLevel === "warn"
            ? `contrast: slot ${index + 1} (${c.hex}) is ${fmt(ratio, floors.minContrast)}:1 vs. background, below ${floors.minContrast}:1. Advisory: WCAG 2.2 SC 1.4.11 applies the 3:1 floor where the mark itself is required to understand the content. This ${carried} mark carries its meaning another way, so the fill is a warning.`
            : `contrast: slot ${index + 1} (${c.hex}) is ${fmt(ratio, floors.minContrast)}:1 vs. background (needs ≥ ${floors.minContrast}:1, WCAG 2.2 SC 1.4.11).`;
      note({ check: "contrast", slots: [index] }, message, contrastLevel);
    }
    return { index, hex: c.hex, ratio, apcaLc, pass };
  });

  let pairMin = Infinity;
  let lowestPair: [number, number] | null = null;
  const lowPairs: PairContrastFinding["failingPairs"] = [];
  for (let i = 0; i < colors.length; i++) {
    for (let j = i + 1; j < colors.length; j++) {
      const a = colors[i];
      const b = colors[j];
      if (!a || !b) continue;
      const ratio = contrastRatio(a, b);
      if (ratio < floors.minPairContrast) lowPairs.push({ pair: [i, j], ratio });
      if (ratio < pairMin) {
        pairMin = ratio;
        lowestPair = [i, j];
      }
    }
  }
  lowPairs.sort((x, y) => x.ratio - y.ratio);
  const pairContrast: PairContrastFinding = {
    min: pairMin,
    lowestPair,
    floor: floors.minPairContrast,
    pass: lowPairs.length === 0,
    failingPairs: lowPairs,
  };
  if (!pairContrast.pass) {
    const shown = lowPairs
      .slice(0, 6)
      .map((p) => `${p.pair[0] + 1} and ${p.pair[1] + 1} (${fmt(p.ratio, floors.minPairContrast)}:1)`)
      .join(", ");
    note(
      { check: "pair-contrast", slots: [...new Set(lowPairs.flatMap((p) => p.pair))].sort((a, b) => a - b) },
      `pair contrast: ${lowPairs.length} pair${lowPairs.length === 1 ? "" : "s"} of series below ${floors.minPairContrast}:1 against each other: ${shown}${lowPairs.length > 6 ? `, and ${lowPairs.length - 6} more` : ""}. Where series touch, WCAG 2.2 SC 1.4.11 asks for the floor across the shared edge.`
    );
  }

  if (input.grid !== undefined && floors.minDeltaEvsGrid > 0) {
    const grid = compositeOver(parseOrThrow(input.grid, "grid", scheme), background);
    for (const visionMode of VISION_MODES) {
      const floor = visionMode === "grayscale" ? floors.minDeltaEGray : floors.minDeltaEvsGrid;
      const enforcement = enforcementOf(visionMode);
      const g = simulate(grid, visionMode);
      let worst = Infinity;
      let slot = 0;
      const failing: number[] = [];
      colors.forEach((c, i) => {
        const d = deltaE(simulate(c, visionMode), g);
        if (d < worst) {
          worst = d;
          slot = i;
        }
        if (d < floor) failing.push(i);
      });
      if (failing.length > 0) {
        note(
          { check: "grid", slots: failing, vision: visionMode },
          `grid: ${visionMode}: slot ${slot + 1} (${colors[slot]?.hex}) is ΔE ${fmt(worst, floor)} from the grid ${grid.hex} (floor ${floor}).${visionMode === "grayscale" && gray === "advisory" ? " Advisory." : ""}`,
          enforcement
        );
      }
    }
  }

  if (input.label !== undefined) {
    const label = compositeOver(parseOrThrow(input.label, "label", scheme), background);
    colors.forEach((c, index) => {
      const ratio = contrastRatio(label, c);
      if (ratio < floors.minLabelContrast) {
        note(
          { check: "label-contrast", slots: [index] },
          `label: ${label.hex} on slot ${index + 1} (${c.hex}) is ${fmt(ratio, floors.minLabelContrast)}:1 (needs ≥ ${floors.minLabelContrast}:1, WCAG 2.2 SC 1.4.3). Text drawn on a mark is text contrast; the 3:1 mark note does not apply.`
        );
      }
    });
  }

  const semantic: SemanticFinding[] = Object.entries(input.semanticRoles ?? {}).map(([role, value]) => {
    const color = compositeOver(parseOrThrow(value, `semantic role "${role}"`, scheme), background);
    const roleContrast = contrastRatio(color, background);
    let nearestSlot = -1;
    let nearestDeltaE = Infinity;
    let nearestCvdSlot = -1;
    let nearestCvdDeltaE = Infinity;
    let nearestGraySlot = -1;
    let nearestGrayDeltaE = Infinity;
    colors.forEach((slot, idx) => {
      const d = deltaE(color, slot);
      if (d < nearestDeltaE) {
        nearestDeltaE = d;
        nearestSlot = idx;
      }
      for (const m of ["deutan", "protan", "tritan"] as const) {
        const dc = deltaE(simulate(color, m), simulate(slot, m));
        if (dc < nearestCvdDeltaE) {
          nearestCvdDeltaE = dc;
          nearestCvdSlot = idx;
        }
      }
      const dg = deltaE(simulate(color, "grayscale"), simulate(slot, "grayscale"));
      if (dg < nearestGrayDeltaE) {
        nearestGrayDeltaE = dg;
        nearestGraySlot = idx;
      }
    });

    let status: SemanticStatus = "ok";
    let reason: string | null = null;
    if (roleContrast < floors.minContrast) {
      status = "low-contrast";
      reason = `Contrast ${fmt(roleContrast, floors.minContrast)}:1 vs. background (needs ≥ ${floors.minContrast}:1).`;
    } else if (colors.length > 0 && nearestDeltaE < floors.minDeltaENormal) {
      status = "collision";
      reason = `Collides with slot ${nearestSlot + 1} (ΔE ${fmt(nearestDeltaE, floors.minDeltaENormal)} < ${floors.minDeltaENormal}).`;
    } else if (colors.length > 0 && nearestCvdDeltaE < floors.minDeltaECvd) {
      status = "cvd-risk";
      reason = `Under CVD simulation, collides with slot ${nearestCvdSlot + 1} (ΔE ${fmt(nearestCvdDeltaE, floors.minDeltaECvd)} < ${floors.minDeltaECvd}).`;
    } else if (colors.length > 0 && nearestGrayDeltaE < floors.minDeltaEGray) {
      if (gray === "strict") {
        status = "collision";
        reason = `Collides with slot ${nearestGraySlot + 1} under grayscale (ΔE ${fmt(nearestGrayDeltaE, floors.minDeltaEGray)} < ${floors.minDeltaEGray}). Grayscale is photopic Rec. 709 luminance.`;
      } else {
        status = "gray-risk";
        reason = `Under grayscale (photopic Rec. 709 luminance, not rod vision), ΔE ${fmt(nearestGrayDeltaE, floors.minDeltaEGray)} from slot ${nearestGraySlot + 1} (floor ${floors.minDeltaEGray}). Advisory.`;
      }
    }
    // cvd-risk and advisory gray-risk are reported without a finding: the
    // role usually carries an icon or a label. Strict grayscale is a real miss.
    if (status === "low-contrast" || status === "collision") {
      note({ check: "semantic", slots: [], role }, `semantic "${role}": ${reason}`);
    }
    return {
      role,
      hex: color.hex,
      contrast: roleContrast,
      nearestSlot,
      nearestDeltaE,
      nearestCvdSlot,
      nearestCvdDeltaE,
      status,
      reason,
    };
  });

  const text: TextFinding[] = Object.entries(input.textRoles ?? {}).map(([role, value]) => {
    const color = compositeOver(parseOrThrow(value, `text token "${role}"`, scheme), background);
    const ratio = contrastRatio(color, background);
    const apcaLc = apcaContrast(color.rgb, background.rgb);
    const pass = ratio >= floors.minTextContrast;
    if (!pass) {
      note(
        { check: "text", slots: [], role },
        `text "${role}": ${color.hex} is ${fmt(ratio, floors.minTextContrast)}:1 vs. background as UI text (needs ≥ ${floors.minTextContrast}:1, WCAG 2.2 SC 1.4.3 — the 3:1 mark floor does not apply to text).`
      );
    }
    return { role, hex: color.hex, ratio, apcaLc, pass };
  });

  const ramps: RampFinding[] = rampInputs.map((kind) => {
    const inputs = input[kind]!;
    const steps = inputs.map((v, i) => compositeOver(parseOrThrow(v, `${kind} step ${i + 1}`, scheme), background));
    const { finding, failures } = auditRamp(kind, steps, inputs, floors, gray);
    for (const f of failures) {
      note({ check: f.check, slots: f.slots, ramp: kind, ...(f.vision ? { vision: f.vision } : {}) }, f.message, f.level);
    }
    return finding;
  });

  const hard = findings.filter((f) => f.level === "fail");
  const warnings = findings.filter((f) => f.level === "warn");
  return {
    colors: colors.map((c, i) => {
      const alpha = parsed[i]?.alpha ?? 1;
      const row = alpha < 1 ? { hex: c.hex, input: input.colors[i] ?? "", alpha } : { hex: c.hex, input: input.colors[i] ?? "" };
      return parsed[i]?.outOfGamut ? { ...row, outOfGamut: true } : row;
    }),
    background: { hex: background.hex, input: input.background },
    mode,
    floors,
    gray,
    chart,
    perVision,
    contrast,
    pairContrast,
    semantic,
    text,
    severity,
    ramps,
    suggestions: [],
    verdict: hard.length > 0 ? "fail" : warnings.length > 0 ? "warn" : "pass",
    failures: hard.map((f) => f.message),
    warnings: warnings.map((f) => f.message),
    findings,
  };
}
