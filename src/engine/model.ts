/**
 * The shapes of an audit: what goes in (input, floors, chart context), what
 * comes out (result, findings, bands), and the floor presets. No logic but
 * the band thresholds; the audit itself is in audit.ts.
 */
import type { Severity } from "./cvd.js";
import type { Level } from "./levels.js";
import type { Scheme } from "./modern-color.js";
import type { RampFinding, RampKind } from "./ramps.js";
import type { Suggestion } from "./suggest.js";
import type { VisionMode } from "./color.js";

/**
 * The enumerations every face (API, CLI, config, MCP) validates against.
 * Each type is derived from its list, so a new value cannot reach one face
 * and miss another.
 */
export const FLOOR_MODES = ["perceptual", "redundant-encodings", "strict"] as const;
export type FloorsMode = (typeof FLOOR_MODES)[number];

/** `print` is an input alias of `strict`: grayscale misses fail the audit. */
export const GRAY_INPUTS = ["advisory", "strict", "print"] as const;
export type GrayInput = (typeof GRAY_INPUTS)[number];
export type GrayPolicy = Exclude<GrayInput, "print">;

export const MARK_KINDS = ["line", "point", "bar", "area"] as const;
export type MarkKind = (typeof MARK_KINDS)[number];

/** The boolean switches of a `ChartContext`. */
export const CHART_FLAGS = ["labeled", "outlined", "table", "adjacent"] as const;

/** Whether `value` is one of `list`: a type guard for the enumerations above. */
export function isOneOf<T extends string>(list: readonly T[], value: unknown): value is T {
  return typeof value === "string" && (list as readonly string[]).includes(value);
}

/** What the colors paint. Omitted means thin, unlabeled marks: 3:1 is a hard floor. */
export interface ChartContext {
  marks?: MarkKind;
  /** A text label names the series, so the fill is not the only way to read it. */
  labeled?: boolean;
  /** A stroke or outline carries the boundary. */
  outlined?: boolean;
  /**
   * The same data is available as text in another form, such as a table
   * that follows the chart. SC 1.4.11 then does not require the marks for
   * understanding, so contrast under 3:1 warns instead of failing.
   */
  table?: boolean;
  /**
   * Series touch with nothing between them: pie or donut slices, stacked
   * bars or areas with no gap or stroke. SC 1.4.11 then asks for 3:1 across
   * each shared edge, so pair contrast is held to the background floor.
   */
  adjacent?: boolean;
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
   * perceptual floor, a design choice: Szafir 2017's thresholds for thin
   * lines are of this order in OKLab, but the number is not fitted to them.
   * See docs/research/floors.md.
   */
  minDeltaEThin: number;
}

/** Every floor's name, in the order error messages list them. */
export const FLOOR_KEYS: readonly (keyof Floors)[] = [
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
 * Near-indistinguishable. CSS Color 4 sets a JND of 0.02 in OKLab (ΔE 2 on
 * this scale) for gamut mapping, scaled from CIEDE2000's 2. Below 1 is well
 * under that, and it is the only range labeled COLLISION. Missing a higher
 * floor is `below-floor`, not a collision.
 */
export const COLLISION_DELTA_E = 1;

/**
 * Reading of a measured minimum pairwise ΔE. The keys are part of the 3.x
 * contract and keep their 1.x names. What they mean, from 3.2: `clearly-
 * distinct` is ΔE 10 or more, a design choice with no published threshold
 * behind it; `distinguishable` is only "at or above CSS Color 4's
 * gamut-mapping JND". Neither promises that a reader tells two chart marks
 * apart: see `discriminability` and docs/research/floors.md.
 */
export type Band =
  | "clearly-distinct" // ≥ 10
  | "distinguishable" // ≥ 2, at or above the gamut-mapping JND; not a promise for chart marks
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
  | "thin-mark"
  | "use-of-color"
  | "discriminability";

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
  "use-of-color",
  "discriminability",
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

/**
 * The verdict for each question a reader asks, from the findings. The
 * overall `verdict` is the worst of these. `info` findings never count.
 * - normalVision: separation under normal vision, and thin-mark notes on it.
 * - colorVision: separation under deutan, protan and tritan, milder
 *   severities included.
 * - contrast: marks, series pairs, labels and text against what they sit on.
 * - grayscale: separation under photopic luminance.
 * - other: semantic roles, ramps and grid.
 */
export interface QuestionVerdicts {
  normalVision: Verdict;
  colorVision: Verdict;
  contrast: Verdict;
  grayscale: Verdict;
  other: Verdict;
}

/**
 * Szafir 2017 ("Modeling Color Difference for Visualization Design", IEEE
 * TVCG 24(1)): the share of viewers predicted to see any difference between
 * the closest pair, for chart marks of a given size. Normal vision only,
 * measured in CIELAB (D65). Advisory: it never changes the verdict.
 */
export interface DiscriminabilityFinding {
  /** Which of the paper's mark models: scatterplot points or lines. */
  model: "point" | "line";
  /**
   * One entry per size, in degrees of visual angle: the smallest and the
   * largest size the paper tested for that mark.
   */
  sizes: {
    /** Point diameter or line thickness, in degrees of visual angle. */
    size: number;
    /** Zero-based indexes of the pair with the lowest predicted share. */
    pair: [number, number];
    /**
     * Predicted share of viewers who see a difference, 0 to 1, capped at 1.
     * The model is linear in each axis, so read values near 1 as "most".
     */
    share: number;
  }[];
}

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
  /** The verdict split by question, so one failing check does not hide the others. */
  byQuestion: QuestionVerdicts;
  /** Szafir 2017's predicted share of viewers who see the closest pair differ. Null with one color. */
  discriminability: DiscriminabilityFinding | null;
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
