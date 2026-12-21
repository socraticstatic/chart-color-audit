/**
 * Semantic roles (positive, negative, muted, ...): each must clear the mark
 * contrast floor and stay apart from every categorical slot, so a "negative"
 * cannot be mistaken for a series.
 */
import { compositeOver, contrastRatio, deltaE, simulate, type ColorRecord, type VisionModeInput } from "../color.js";
import { formatMeasure } from "../format.js";
import type { SemanticFinding, SemanticStatus } from "../model.js";
import { parseOrThrow } from "../validate.js";
import type { AuditContext } from "./context.js";

const CVD_TYPES = ["deutan", "protan", "tritan"] as const;

/** The nearest slot to `color` by `distance`, first slot on a tie. Slot -1 and Infinity with no slots. */
function nearest(colors: ColorRecord[], distance: (slot: ColorRecord) => number): { slot: number; deltaE: number } {
  let best = { slot: -1, deltaE: Infinity };
  colors.forEach((c, slot) => {
    const d = distance(c);
    if (d < best.deltaE) best = { slot, deltaE: d };
  });
  return best;
}

const under = (vision: VisionModeInput) => (a: ColorRecord, b: ColorRecord) => deltaE(simulate(a, vision), simulate(b, vision));

/** One entry per role, in input order. Low contrast and collisions are findings; CVD and advisory gray risks are not. */
export function semanticRoles(ctx: AuditContext): SemanticFinding[] {
  const { background, colors, floors, gray, scheme } = ctx;
  return Object.entries(ctx.input.semanticRoles ?? {}).map(([role, value]) => {
    const color = compositeOver(parseOrThrow(value, `semantic role "${role}"`, scheme), background);
    const roleContrast = contrastRatio(color, background);
    const normal = nearest(colors, (slot) => deltaE(color, slot));
    // The worst of the three dichromacies, slot by slot.
    const cvd = nearest(colors, (slot) => Math.min(...CVD_TYPES.map((t) => under(t)(color, slot))));
    const grayscale = nearest(colors, (slot) => under("grayscale")(color, slot));

    let status: SemanticStatus = "ok";
    let reason: string | null = null;
    const fmt = (value: number, floor: number) => formatMeasure(value, 2, floor);
    if (roleContrast < floors.minContrast) {
      status = "low-contrast";
      reason = `Contrast ${fmt(roleContrast, floors.minContrast)}:1 vs. background (needs ≥ ${floors.minContrast}:1).`;
    } else if (colors.length > 0 && normal.deltaE < floors.minDeltaENormal) {
      status = "collision";
      reason = `Collides with slot ${normal.slot + 1} (ΔE ${fmt(normal.deltaE, floors.minDeltaENormal)} < ${floors.minDeltaENormal}).`;
    } else if (colors.length > 0 && cvd.deltaE < floors.minDeltaECvd) {
      status = "cvd-risk";
      reason = `Under CVD simulation, collides with slot ${cvd.slot + 1} (ΔE ${fmt(cvd.deltaE, floors.minDeltaECvd)} < ${floors.minDeltaECvd}).`;
    } else if (colors.length > 0 && grayscale.deltaE < floors.minDeltaEGray) {
      const shown = fmt(grayscale.deltaE, floors.minDeltaEGray);
      if (gray === "strict") {
        status = "collision";
        reason = `Collides with slot ${grayscale.slot + 1} under grayscale (ΔE ${shown} < ${floors.minDeltaEGray}). Grayscale is photopic Rec. 709 luminance.`;
      } else {
        status = "gray-risk";
        reason = `Under grayscale (photopic Rec. 709 luminance, not rod vision), ΔE ${shown} from slot ${grayscale.slot + 1} (floor ${floors.minDeltaEGray}). Advisory.`;
      }
    }
    // cvd-risk and advisory gray-risk are reported without a finding: the
    // role usually carries an icon or a label. Strict grayscale is a real miss.
    if (status === "low-contrast" || status === "collision") {
      ctx.note({ check: "semantic", slots: [], role }, `semantic "${role}": ${reason}`);
    }
    return {
      role,
      hex: color.hex,
      contrast: roleContrast,
      nearestSlot: normal.slot,
      nearestDeltaE: normal.deltaE,
      nearestCvdSlot: cvd.slot,
      nearestCvdDeltaE: cvd.deltaE,
      status,
      reason,
    };
  });
}
