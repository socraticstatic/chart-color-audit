/**
 * Can a reader tell the series apart? Pairwise OKLab ΔE under normal vision,
 * each dichromacy, milder severities and grayscale; thin-mark and grid
 * separation; Szafir's discriminability model; and the gamut notes that say
 * which color the separation was measured on.
 */
import { deltaE, deltaE2000, simulate, specifiedDeltaE, VISION_MODES, type ColorRecord } from "../color.js";
import { SEVERITIES, type Severity } from "../cvd.js";
import { formatMeasure } from "../format.js";
import { bandFor, type DiscriminabilityFinding, type ModelBoundary, type SeverityFinding, type VisionFinding } from "../model.js";
import { allPairs, closestPair, listPairs, slotsOf, type Pair } from "../pairs.js";
import { SZAFIR_LINE, SZAFIR_POINT, detectionShare } from "../szafir.js";
import { enforcementOf, floorOf, type AuditContext } from "./context.js";

const CVD_TYPES = ["deutan", "protan", "tritan"] as const;
/** A Machado 0.9 to Brettel 1.0 move this large, on any pair, is reported as the model boundary. */
const BOUNDARY_JUMP = 2;

/** An input outside sRGB: which color the audit measures instead. Info only. */
export function noteGamut(ctx: AuditContext, parsed: ColorRecord[]): void {
  parsed.forEach((c, index) => {
    if (!c.outOfGamut) return;
    const shown = ctx.colors[index]?.hex ?? c.hex;
    ctx.note(
      { check: "gamut", slots: [index] },
      `gamut: slot ${index + 1} (${ctx.input.colors[index]}) is outside the sRGB gamut. Shown as ${shown} after CSS Color 4 gamut mapping (OKLCH chroma reduction toward gray). Separation, contrast, and CVD simulation use that sRGB color. The specified wide-gamut distance is reported beside it and does not decide the verdict.`,
      "info"
    );
  });
}

/** Separation under each vision mode, in `VISION_MODES` order. */
export function separationByVision(ctx: AuditContext): VisionFinding[] {
  return VISION_MODES.map((vision): VisionFinding => {
    const floor = floorOf(ctx, vision);
    const enforcement = enforcementOf(ctx, vision);
    if (ctx.colors.length < 2) {
      return {
        mode: vision,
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
    const sim = ctx.colors.map((c) => simulate(c, vision));
    const { min, pair } = closestPair(sim.length, (i, j) => deltaE(sim[i]!, sim[j]!));
    // CIEDE2000 is an advisory comparison, reported beside the OKLab gate.
    const ciede = closestPair(sim.length, (i, j) => deltaE2000(sim[i]!, sim[j]!));
    const failingPairs = allPairs(sim.length)
      .map((p) => ({ pair: p, deltaE: deltaE(sim[p[0]]!, sim[p[1]]!) }))
      .filter((p) => p.deltaE < floor)
      .sort((x, y) => x.deltaE - y.deltaE);
    const pass = min >= floor;
    if (!pass) {
      const [a, b] = pair ?? [0, 1];
      const others = failingPairs.slice(1);
      const more = others.length === 0 ? "" : ` Also below the floor: ${listPairs(others, (p) => formatMeasure(p.deltaE, 2, floor), 5)}.`;
      ctx.note(
        { check: "separation", slots: slotsOf(failingPairs), vision },
        `${vision}: slots ${a + 1} and ${b + 1} are ΔE ${formatMeasure(min, 2, floor)} apart (floor ${floor}).${more}${grayscaleCaveat(ctx, vision)}`,
        enforcement
      );
    }
    const specified = vision === "normal" ? wideGamutSeparation(ctx, min, floor) : undefined;
    return {
      mode: vision,
      minDeltaE: min,
      closestPair: pair,
      band: bandFor(min, floor),
      floor,
      pass,
      enforcement,
      minDeltaE2000: ciede.min,
      closestPair2000: ciede.pair,
      failingPairs,
      ...(specified ? { specifiedMinDeltaE: specified.min, specifiedClosestPair: specified.pair } : {}),
    };
  });
}

function grayscaleCaveat(ctx: AuditContext, vision: string): string {
  if (vision !== "grayscale") return "";
  return ctx.gray === "advisory"
    ? " Advisory: this is photopic Rec. 709 luminance (grayscale or print), not scotopic rod vision, and it does not fail the audit unless gray is strict."
    : " Grayscale here is photopic Rec. 709 luminance, not a model of rod-monochromacy.";
}

/**
 * When a color was gamut-mapped: the closest pair as specified, before
 * mapping. Advisory; the gate is the sRGB distance `mapped`.
 */
function wideGamutSeparation(ctx: AuditContext, mapped: number, floor: number): { min: number; pair: Pair | null } | undefined {
  const { colors } = ctx;
  if (!colors.some((c) => c.outOfGamut)) return undefined;
  const specified = closestPair(colors.length, (i, j) => specifiedDeltaE(colors[i]!, colors[j]!));
  if (specified.pair) {
    const [a, b] = specified.pair;
    ctx.note(
      { check: "gamut", slots: [a, b] },
      `wide-gamut: slots ${a + 1} and ${b + 1} are ΔE ${formatMeasure(specified.min, 2, floor)} apart as specified, and ΔE ${formatMeasure(mapped, 2, floor)} apart after gamut mapping to sRGB. The gate uses the sRGB distance. The specified distance is what a wide-gamut display can show.`,
      "info"
    );
  }
  return specified;
}

/** Lines and points: a pair that clears the hard floor but not the thin-mark floor warns. */
export function noteThinMarks(ctx: AuditContext, perVision: VisionFinding[]): void {
  const marks = ctx.chart?.marks;
  if (marks !== "line" && marks !== "point") return;
  const thin = ctx.floors.minDeltaEThin;
  for (const v of perVision) {
    if (!v.pass || v.closestPair === null || v.minDeltaE >= thin) continue;
    const [a, b] = v.closestPair;
    ctx.note(
      { check: "thin-mark", slots: [a, b], vision: v.mode },
      `thin-mark: ${v.mode}: slots ${a + 1} and ${b + 1} are ΔE ${formatMeasure(v.minDeltaE, 2, thin)} apart. That clears the floor of ${v.floor}. Advisory for ${marks} marks: ΔE 2 is CSS Color 4's gamut-mapping JND, and small marks need more (advisory floor ${thin}; see discriminability).`,
      "warn"
    );
  }
}

/**
 * The worst milder severity for each deficiency. Deutan and protan sweep
 * Machado 0.1 to 1.0, and a miss at a milder severity, where dichromacy
 * passes, is a finding. Tritan sweeps 0.1 to 0.9 only: 1.0 is Brettel, a
 * different model, so the jump between them is reported as a boundary.
 */
export function severitySweep(ctx: AuditContext, perVision: VisionFinding[]): SeverityFinding[] {
  const { colors, floors } = ctx;
  return CVD_TYPES.map((type) => {
    const rows = type === "tritan" ? SEVERITIES.filter((s) => s < 1) : SEVERITIES;
    let worst: { s: Severity; min: number; pair: Pair | null } = { s: rows[0] ?? 0.1, min: Infinity, pair: null };
    for (const s of rows) {
      const sim = colors.map((c) => simulate(c, type, s));
      const { min, pair } = closestPair(sim.length, (i, j) => deltaE(sim[i]!, sim[j]!));
      // On a tie, dichromacy (1.0) is the one to report.
      if (min < worst.min || (min === worst.min && s === 1)) worst = { s, min, pair };
    }
    const found: SeverityFinding = {
      mode: type,
      worstSeverity: worst.s,
      minDeltaE: worst.min,
      closestPair: worst.pair,
      floor: floors.minDeltaECvd,
      belowFloor: worst.min < floors.minDeltaECvd,
    };
    if (type === "tritan" && colors.length >= 2) Object.assign(found, tritanBoundaries(ctx, perVision));
    const dichromacy = perVision.find((v) => v.mode === type);
    if (type !== "tritan" && found.belowFloor && found.worstSeverity !== 1 && dichromacy?.pass && worst.pair) {
      const [a, b] = worst.pair;
      ctx.note(
        { check: "separation", slots: [a, b], vision: type, severity: worst.s },
        `${type} (milder, severity ${worst.s}): slots ${a + 1} and ${b + 1} are ΔE ${formatMeasure(worst.min, 2, floors.minDeltaECvd)} apart (floor ${floors.minDeltaECvd}).`
      );
    }
    return found;
  });
}

/**
 * Where Machado 0.9 and Brettel 1.0 disagree by `BOUNDARY_JUMP` or more:
 * on the pair that moves most (`modelBoundary`), and on the pair the tritan
 * verdict failed (`dichromacyBoundary`).
 */
function tritanBoundaries(
  ctx: AuditContext,
  perVision: VisionFinding[]
): Pick<SeverityFinding, "modelBoundary" | "dichromacyBoundary"> {
  const at09 = ctx.colors.map((c) => simulate(c, "tritan", 0.9));
  const at10 = ctx.colors.map((c) => simulate(c, "tritan", 1));
  const boundaryOf = ([i, j]: Pair): ModelBoundary => {
    const machado09 = deltaE(at09[i]!, at09[j]!);
    const brettel10 = deltaE(at10[i]!, at10[j]!);
    return { machado09, brettel10, jump: brettel10 - machado09, pair: [i, j] };
  };
  const out: Pick<SeverityFinding, "modelBoundary" | "dichromacyBoundary"> = {};
  let largest: ModelBoundary | undefined;
  for (const pair of allPairs(ctx.colors.length)) {
    const b = boundaryOf(pair);
    if (Math.abs(b.jump) > Math.abs(largest?.jump ?? 0)) largest = b;
  }
  if (largest && Math.abs(largest.jump) >= BOUNDARY_JUMP) out.modelBoundary = largest;
  const tritan = perVision.find((v) => v.mode === "tritan");
  if (tritan?.closestPair && !tritan.pass) {
    const b = boundaryOf(tritan.closestPair);
    if (Math.abs(b.jump) >= BOUNDARY_JUMP) out.dichromacyBoundary = b;
  }
  return out;
}

/** Each series against the grid or axis color, under every vision mode. Runs only when `grid` is set. */
export function noteGridSeparation(ctx: AuditContext, grid: ColorRecord): void {
  const { colors, floors } = ctx;
  for (const vision of VISION_MODES) {
    const floor = vision === "grayscale" ? floors.minDeltaEGray : floors.minDeltaEvsGrid;
    const g = simulate(grid, vision);
    const distances = colors.map((c) => deltaE(simulate(c, vision), g));
    const failing = distances.flatMap((d, i) => (d < floor ? [i] : []));
    if (failing.length === 0) continue;
    let slot = 0;
    distances.forEach((d, i) => {
      if (d < distances[slot]!) slot = i;
    });
    ctx.note(
      { check: "grid", slots: failing, vision },
      `grid: ${vision}: slot ${slot + 1} (${colors[slot]?.hex}) is ΔE ${formatMeasure(distances[slot]!, 2, floor)} from the grid ${grid.hex} (floor ${floor}).${vision === "grayscale" && ctx.gray === "advisory" ? " Advisory." : ""}`,
      enforcementOf(ctx, vision)
    );
  }
}

/**
 * Szafir 2017 on the colors as rendered, normal vision. Lines use the line
 * model; every other mark, and no chart context, the point model. Reported
 * at the smallest and largest size the paper tested, so no size is invented.
 * A pair that fewer than half of viewers see differ, even at the largest
 * size, is noted. It never changes the verdict.
 */
export function discriminability(ctx: AuditContext): DiscriminabilityFinding | null {
  const { colors } = ctx;
  if (colors.length < 2) return null;
  const model = ctx.chart?.marks === "line" ? "line" : "point";
  const m = model === "line" ? SZAFIR_LINE : SZAFIR_POINT;
  const sizes = m.tested.map((size) => {
    const least = closestPair(colors.length, (i, j) => detectionShare(colors[i]!, colors[j]!, m, size));
    return { size, pair: least.pair ?? ([0, 1] as Pair), share: least.min };
  });
  const large = sizes[sizes.length - 1]!;
  if (large.share < 0.5) {
    const unit = model === "line" ? "lines" : "points";
    ctx.note(
      { check: "discriminability", slots: [...large.pair] },
      `discriminability: Szafir 2017's model predicts that about ${Math.round(large.share * 100)}% of viewers with normal color vision see any difference between slots ${large.pair[0] + 1} and ${large.pair[1] + 1}, even as ${large.size}° ${unit}, the largest size the study tested. Advisory: the floors do not use this model yet (docs/research/floors.md).`,
      "info"
    );
  }
  return { model, sizes };
}
