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
import { auditRamp, type RampFinding } from "./ramps.js";
import { suggestFixes } from "./suggest.js";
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

export * from "./model.js";
import { FLOOR_PRESETS, bandFor,
  type AuditInput, type AuditResult, type ChartContext, type ContrastFinding, type Finding,
  type Floors, type FloorsMode, type GrayInput, type GrayPolicy, type MarkKind,
  type PairContrastFinding, type SemanticFinding, type SemanticStatus, type SeverityFinding, type TextFinding,
  type VisionFinding,
} from "./model.js";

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
 * 3:1 against the background (WCAG 2.2 SC 1.4.11).
 * The floor holds unless the caller says the mark carries its meaning
 * another way: a labeled or outlined bar or area warns. With no chart
 * context the audit cannot know that, so it assumes what SC 1.4.11 assumes,
 * that the mark is required, and fails. Lines, points and strict mode fail.
 */
export function markContrastLevel(chart: ChartContext | null, mode: FloorsMode): Level {
  if (mode === "strict" || !chart) return "fail";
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
        contrastLevel === "warn"
          ? `contrast: slot ${index + 1} (${c.hex}) is ${fmt(ratio, floors.minContrast)}:1 vs. background, below ${floors.minContrast}:1. Advisory: WCAG 2.2 SC 1.4.11 applies the 3:1 floor where the mark itself is required to understand the content. This ${carried} mark carries its meaning another way, so the fill is a warning.${chart?.outlined ? " The outline itself needs 3:1 against the background." : ""}`
          : chart
            ? `contrast: slot ${index + 1} (${c.hex}) is ${fmt(ratio, floors.minContrast)}:1 vs. background (needs ≥ ${floors.minContrast}:1, WCAG 2.2 SC 1.4.11).`
            : `contrast: slot ${index + 1} (${c.hex}) is ${fmt(ratio, floors.minContrast)}:1 vs. background (needs ≥ ${floors.minContrast}:1, WCAG 2.2 SC 1.4.11). If a label or an outline carries this series, say so (chart.labeled or chart.outlined, --labeled or --outlined) and this becomes a warning.`;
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
