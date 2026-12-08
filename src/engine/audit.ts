/**
 * The audit: pairwise perceptual separation under five vision simulations,
 * WCAG 2.2 SC 1.4.11 non-text contrast vs. the background, and optional
 * semantic-role collision checks.
 *
 * Floors philosophy: the default ("perceptual") fails anything a human eye
 * could not tell apart — min pairwise ΔE below ~2, the just-noticeable
 * difference. The "redundant-encodings" mode uses near-zero floors for
 * design systems that pair every color with a dash/decal/shape channel, so
 * color only needs to avoid outright collision. "strict" demands clear
 * separation with no redundancy assumed.
 */
import { SEVERITIES, type Severity } from "./cvd.js";
import { auditRamp, type RampFinding, type RampKind } from "./ramps.js";
import { suggestFixes, type Suggestion } from "./suggest.js";
import {
  compositeOver,
  contrastRatio,
  deltaE,
  parseColor,
  simulate,
  VISION_MODES,
  type ColorRecord,
  type VisionMode,
} from "./color.js";

export type FloorsMode = "perceptual" | "redundant-encodings" | "strict";

export interface Floors {
  /** Min pairwise ΔE (OKLab × 100) under normal vision. */
  minDeltaENormal: number;
  /** Min pairwise ΔE under each CVD/grayscale simulation. */
  minDeltaECvd: number;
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
   * every simulation. Applies only when the audit has a ramp.
   */
  minStepDeltaE: number;
}

export const FLOOR_PRESETS: Record<FloorsMode, Floors> = {
  // JND ≈ 2 in OKLab×100: fail what an eye cannot tell apart.
  perceptual: { minDeltaENormal: 2, minDeltaECvd: 2, minContrast: 3, minTextContrast: 4.5, minPairContrast: 0, minStepDeltaE: 2 },
  // Color paired 1:1 with dash/decal/shape — color only avoids collision.
  "redundant-encodings": { minDeltaENormal: 1, minDeltaECvd: 0.1, minContrast: 3, minTextContrast: 4.5, minPairContrast: 0, minStepDeltaE: 1 },
  // No redundancy assumed: clearly distinct normally, distinguishable under CVD.
  strict: { minDeltaENormal: 10, minDeltaECvd: 4, minContrast: 3, minTextContrast: 4.5, minPairContrast: 0, minStepDeltaE: 4 },
};

/** Human-word reading of a measured minimum pairwise ΔE. */
export type Band =
  | "clearly-distinct" // ≥ 10
  | "distinguishable" // ≥ 2 (edge of human perception)
  | "patterns-carry-identity" // below JND but above the active floor
  | "collision"; // below the active floor
export function bandFor(value: number, floor: number): Band {
  if (value < floor) return "collision";
  if (value >= 10) return "clearly-distinct";
  if (value >= 2) return "distinguishable";
  return "patterns-carry-identity";
}

export interface VisionFinding {
  /** The simulation: normal, deutan, protan, tritan or achromatopsia. */
  mode: VisionMode;
  /** Minimum pairwise ΔE across all color pairs under this simulation. */
  minDeltaE: number;
  /** Zero-based indexes of the closest pair (null when fewer than 2 colors). */
  closestPair: [number, number] | null;
  /** The minimum, in words (null when fewer than 2 colors). */
  band: Band | null;
  /** The separation floor this simulation was held to. */
  floor: number;
  /** Whether the minimum clears the floor. */
  pass: boolean;
  /** Every pair below the floor, closest first. Empty when the mode passes. */
  failingPairs: { pair: [number, number]; deltaE: number }[];
}

/**
 * Milder color vision deficiency (anomalous trichromacy), for one type: the
 * severity, from Machado's Table 1 (0.1 to 1.0), at which the palette's
 * closest pair is closest. For deutan and protan, below the floor is a
 * finding; for tritan, information only.
 */
export interface SeverityFinding {
  mode: "deutan" | "protan" | "tritan";
  /** The severity with the lowest minimum ΔE. 1 is dichromacy, the one the verdict uses. */
  worstSeverity: Severity;
  /** The minimum pairwise ΔE at that severity (Infinity with one color). */
  minDeltaE: number;
  /** Zero-based indexes of the closest pair there (null when fewer than 2 colors). */
  closestPair: [number, number] | null;
  /** The CVD floor this would be held to. */
  floor: number;
  /** True when the minimum is below the floor at that severity. */
  belowFloor: boolean;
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
  /** Whether the ratio clears `floors.minContrast`. */
  pass: boolean;
}

export type SemanticStatus = "ok" | "low-contrast" | "collision" | "cvd-risk";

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
  /** ok; low-contrast and collision fail the audit; cvd-risk is reported only. */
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
   * Marks need 3:1 (SC 1.4.11); small text needs 4.5:1 (SC 1.4.3). Reusing
   * mark tokens as text is the single most common failure this tool's parent
   * project shipped: a measured sweep found 111 instances of exactly that,
   * 89 of them one green that cleared the mark floor at 3.65-3.88:1.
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
   * Each arm must run toward the midpoint in lightness, and the two arms must
   * stay apart under each color vision deficiency.
   */
  diverging?: string[];
  /** Floors preset. Default: "perceptual". */
  mode?: FloorsMode;
  /** Per-floor overrides on top of the preset. */
  floors?: Partial<Floors>;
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
  | "ramp-arms";

/**
 * One failure, in a shape a machine can locate: which check, which slots or
 * role it concerns, and the same sentence `failures` carries.
 */
export interface Finding {
  check: FindingCheck;
  /** The same text as the matching entry of `failures`. */
  message: string;
  /** Zero-based palette slots the finding concerns, ascending. Empty for a role. */
  slots: number[];
  /** The semantic or text role, for those checks. */
  role?: string;
  /** The vision simulation, for a separation, ramp-step or ramp-arms finding. */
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
  /** Whether the ratio clears `floors.minTextContrast`. */
  pass: boolean;
}

export interface AuditResult {
  /**
   * `hex` is the color as rendered on the background. For a translucent
   * input that is the composited color, and `alpha` carries the input's
   * opacity.
   */
  colors: { hex: string; input: string; alpha?: number }[];
  /** The background, normalized to hex, and as given. */
  background: { hex: string; input: string };
  /** The floors preset the audit ran under. */
  mode: FloorsMode;
  /** The floors in force: the preset with any overrides applied. */
  floors: Floors;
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
   * The worst of Machado's ten severities for deutan, protan and tritan
   * (tritan at 1.0 is Brettel 1997). For deutan and protan a milder severity
   * below the floor is a finding; for tritan it is reported only.
   */
  severity: SeverityFinding[];
  /** One entry per ramp the input declares, sequential first. Empty without ramps. */
  ramps: RampFinding[];
  /**
   * For each palette slot in a separation or contrast finding, the nearest
   * OKLCH lightness that clears it with no new kind of failure: a hex to try.
   * Empty on a pass, and for a slot with no such lightness.
   */
  suggestions: Suggestion[];
  /** "fail" when any floor breaks. */
  verdict: "pass" | "fail";
  /** Human-readable reasons for every failure. Empty when verdict is "pass". */
  failures: string[];
  /** The same failures, structured: one per entry of `failures`, in order. */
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
  };
}

class AuditError extends Error {}

const FLOOR_KEYS: (keyof Floors)[] = [
  "minDeltaENormal",
  "minDeltaECvd",
  "minContrast",
  "minTextContrast",
  "minPairContrast",
  "minStepDeltaE",
];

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

function parseOrThrow(input: string, what: string): ColorRecord {
  const c = parseColor(input);
  if (!c) throw new AuditError(`Cannot parse ${what}: "${input}"`);
  return c;
}

/**
 * Audit a palette. Throws Error with a clear message on unparseable input;
 * never throws for accessibility failures — those are reported in the result.
 */
export function audit(input: AuditInput): AuditResult {
  const result = auditCore(input);
  // Each candidate fix is re-audited in full, so a fix never trades one
  // failure for another.
  result.suggestions = suggestFixes(input, result, auditCore);
  return result;
}

function auditCore(input: AuditInput): AuditResult {
  const mode: FloorsMode = input.mode ?? "perceptual";
  const preset = FLOOR_PRESETS[mode];
  if (!preset) {
    throw new AuditError(
      `Unknown mode "${String(mode)}" — expected one of ${Object.keys(FLOOR_PRESETS).join(", ")}`
    );
  }
  const floors: Floors = { ...preset, ...validFloors(input.floors) };
  const rampInputs = (["sequential", "diverging"] as const).filter((k) => input[k] !== undefined);
  if (input.colors.length === 0 && rampInputs.length === 0) throw new AuditError("No colors given.");
  for (const k of rampInputs) {
    const steps = input[k]!;
    const least = k === "sequential" ? 2 : 3;
    if (!Array.isArray(steps) || steps.length < least) {
      throw new AuditError(`${k} needs at least ${least} steps (got ${Array.isArray(steps) ? steps.length : "none"}).`);
    }
  }

  const background = parseOrThrow(input.background, "background");
  if (background.alpha < 1) {
    throw new AuditError(
      `Background "${input.background}" is not opaque (alpha ${background.alpha}). ` +
        "Give the solid color the marks sit on."
    );
  }
  // A translucent mark is seen blended with the background, so that blend is
  // the color every check measures.
  const parsed = input.colors.map((c, i) => parseOrThrow(c, `color ${i + 1}`));
  const colors = parsed.map((c) => compositeOver(c, background));
  const findings: Finding[] = [];
  const fail = (f: Omit<Finding, "message">, message: string) => findings.push({ ...f, message });

  // Pairwise separation per vision mode.
  const perVision: VisionFinding[] = VISION_MODES.map((visionMode) => {
    const floor = visionMode === "normal" ? floors.minDeltaENormal : floors.minDeltaECvd;
    if (colors.length < 2) {
      return {
        mode: visionMode,
        minDeltaE: Infinity,
        closestPair: null,
        band: null,
        floor,
        pass: true,
        failingPairs: [],
      };
    }
    const sim = colors.map((c) => simulate(c, visionMode));
    let min = Infinity;
    let pair: [number, number] = [0, 1];
    const failingPairs: VisionFinding["failingPairs"] = [];
    for (let i = 0; i < sim.length; i++) {
      for (let j = i + 1; j < sim.length; j++) {
        const a = sim[i];
        const b = sim[j];
        if (!a || !b) continue;
        const d = deltaE(a, b);
        if (d < floor) failingPairs.push({ pair: [i, j], deltaE: d });
        if (d < min) {
          min = d;
          pair = [i, j];
        }
      }
    }
    failingPairs.sort((x, y) => x.deltaE - y.deltaE);
    const pass = min >= floor;
    if (!pass) {
      const others = failingPairs.slice(1);
      const shown = others
        .slice(0, 5)
        .map((p) => `${p.pair[0] + 1} and ${p.pair[1] + 1} (${p.deltaE.toFixed(2)})`)
        .join(", ");
      const more =
        others.length === 0
          ? ""
          : ` Also below the floor: ${shown}${others.length > 5 ? `, and ${others.length - 5} more` : ""}.`;
      const slots = [...new Set(failingPairs.flatMap((p) => p.pair))].sort((a, b) => a - b);
      fail(
        { check: "separation", slots, vision: visionMode },
        `${visionMode}: slots ${pair[0] + 1} and ${pair[1] + 1} are ΔE ${min.toFixed(2)} apart (floor ${floor}).${more}`
      );
    }
    return {
      mode: visionMode,
      minDeltaE: min,
      closestPair: pair,
      band: bandFor(min, floor),
      floor,
      pass,
      failingPairs,
    };
  });

  // Every published severity, for information.
  const severity: SeverityFinding[] = (["deutan", "protan", "tritan"] as const).map((m) => {
    let best: { s: Severity; min: number; pair: [number, number] | null } = { s: 1, min: Infinity, pair: null };
    for (const s of SEVERITIES) {
      const sim = colors.map((c) => simulate(c, m, s));
      for (let i = 0; i < sim.length; i++) {
        for (let j = i + 1; j < sim.length; j++) {
          const d = deltaE(sim[i]!, sim[j]!);
          // Strictly lower, so a tie keeps the dichromacy result found last.
          if (d < best.min || (d === best.min && s === 1)) best = { s, min: d, pair: [i, j] };
        }
      }
    }
    const found: SeverityFinding = {
      mode: m,
      worstSeverity: best.s,
      minDeltaE: best.min,
      closestPair: best.pair,
      floor: floors.minDeltaECvd,
      belowFloor: best.min < floors.minDeltaECvd,
    };
    // From 1.0 a milder protan or deutan form below the floor fails the
    // audit, where dichromacy alone would pass. Tritan's milder rows come from
    // a model its authors call an approximation: reported, never decisive.
    const dichromacy = perVision.find((v) => v.mode === m);
    if (m !== "tritan" && found.belowFloor && found.worstSeverity !== 1 && dichromacy?.pass && best.pair) {
      fail(
        { check: "separation", slots: [...best.pair], vision: m, severity: best.s },
        `${m} (milder, severity ${best.s}): slots ${best.pair[0] + 1} and ${best.pair[1] + 1} are ΔE ${best.min.toFixed(2)} apart (floor ${floors.minDeltaECvd}).`
      );
    }
    return found;
  });

  // WCAG non-text contrast vs. background, per color.
  const contrast: ContrastFinding[] = colors.map((c, index) => {
    const ratio = contrastRatio(c, background);
    const pass = ratio >= floors.minContrast;
    if (!pass) {
      fail(
        { check: "contrast", slots: [index] },
        `contrast: slot ${index + 1} (${c.hex}) is ${ratio.toFixed(2)}:1 vs. background (needs ≥ ${floors.minContrast}:1, WCAG 2.2 SC 1.4.11).`
      );
    }
    return { index, hex: c.hex, ratio, pass };
  });

  // WCAG contrast between series. Always measured; a failure only when the
  // caller has set a floor, because it matters only where series touch.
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
      .map((p) => `${p.pair[0] + 1} and ${p.pair[1] + 1} (${p.ratio.toFixed(2)}:1)`)
      .join(", ");
    fail(
      { check: "pair-contrast", slots: [...new Set(lowPairs.flatMap((p) => p.pair))].sort((a, b) => a - b) },
      `pair contrast: ${lowPairs.length} pair${lowPairs.length === 1 ? "" : "s"} of series below ${floors.minPairContrast}:1 against each other: ${shown}${lowPairs.length > 6 ? `, and ${lowPairs.length - 6} more` : ""}. Where series touch, WCAG 2.2 SC 1.4.11 asks for the floor across the shared edge.`
    );
  }

  // Semantic roles vs. background and vs. the categorical palette.
  const semantic: SemanticFinding[] = Object.entries(input.semanticRoles ?? {}).map(
    ([role, value]) => {
      const color = compositeOver(parseOrThrow(value, `semantic role "${role}"`), background);
      const roleContrast = contrastRatio(color, background);

      let nearestSlot = -1;
      let nearestDeltaE = Infinity;
      let nearestCvdSlot = -1;
      let nearestCvdDeltaE = Infinity;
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
      });

      let status: SemanticStatus = "ok";
      let reason: string | null = null;
      if (roleContrast < floors.minContrast) {
        status = "low-contrast";
        reason = `Contrast ${roleContrast.toFixed(2)}:1 vs. background (needs ≥ ${floors.minContrast}:1).`;
      } else if (colors.length > 0 && nearestDeltaE < floors.minDeltaENormal) {
        status = "collision";
        reason = `Collides with slot ${nearestSlot + 1} (ΔE ${nearestDeltaE.toFixed(2)} < ${floors.minDeltaENormal}).`;
      } else if (colors.length > 0 && nearestCvdDeltaE < floors.minDeltaECvd) {
        status = "cvd-risk";
        reason = `Under CVD simulation, collides with slot ${nearestCvdSlot + 1} (ΔE ${nearestCvdDeltaE.toFixed(2)} < ${floors.minDeltaECvd}).`;
      }
      // cvd-risk is deliberately reported without failing the verdict:
      // semantic roles usually carry redundant cues (position, icon, label),
      // so a CVD-only collision is a review prompt, not a CI failure. The
      // README documents this contract — change both together or neither.
      if (status === "low-contrast" || status === "collision") {
        fail({ check: "semantic", slots: [], role }, `semantic "${role}": ${reason}`);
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
    }
  );

  // Text tokens vs. background at the SC 1.4.3 floor.
  const text: TextFinding[] = Object.entries(input.textRoles ?? {}).map(([role, value]) => {
    const color = compositeOver(parseOrThrow(value, `text token "${role}"`), background);
    const ratio = contrastRatio(color, background);
    const pass = ratio >= floors.minTextContrast;
    if (!pass) {
      fail(
        { check: "text", slots: [], role },
        `text "${role}": ${color.hex} is ${ratio.toFixed(2)}:1 vs. background as UI text (needs ≥ ${floors.minTextContrast}:1, WCAG 2.2 SC 1.4.3 — the 3:1 mark floor does not apply to text).`
      );
    }
    return { role, hex: color.hex, ratio, pass };
  });

  // Ramps, each on its own.
  const ramps: RampFinding[] = rampInputs.map((kind) => {
    const inputs = input[kind]!;
    const steps = inputs.map((v, i) => compositeOver(parseOrThrow(v, `${kind} step ${i + 1}`), background));
    const { finding, failures } = auditRamp(kind, steps, inputs, floors);
    for (const f of failures) {
      fail({ check: f.check, slots: f.slots, ramp: kind, ...(f.vision ? { vision: f.vision } : {}) }, f.message);
    }
    return finding;
  });

  return {
    colors: colors.map((c, i) => {
      const alpha = parsed[i]?.alpha ?? 1;
      return alpha < 1
        ? { hex: c.hex, input: input.colors[i] ?? "", alpha }
        : { hex: c.hex, input: input.colors[i] ?? "" };
    }),
    background: { hex: background.hex, input: input.background },
    mode,
    floors,
    perVision,
    contrast,
    pairContrast,
    semantic,
    text,
    severity,
    ramps,
    suggestions: [],
    verdict: findings.length === 0 ? "pass" : "fail",
    failures: findings.map((f) => f.message),
    findings,
  };
}
