/**
 * What every check reads, and the one place they report to. A check
 * measures, returns its section of the result, and notes each finding in
 * the order it finds them: that order is the order of `findings`.
 */
import type { ColorRecord, VisionMode } from "../color.js";
import type { Level } from "../levels.js";
import type { AuditInput, Finding } from "../model.js";
import type { AuditOptions } from "../validate.js";

export interface AuditContext extends AuditOptions {
  input: AuditInput;
  background: ColorRecord;
  /** The palette as rendered: parsed, gamut-mapped, composited on the background. */
  colors: ColorRecord[];
  /** Record a finding. The level defaults to `fail`. */
  note: (finding: Omit<Finding, "message" | "level">, message: string, level?: Level) => void;
}

/** The separation floor a vision mode is held to. */
export function floorOf(ctx: AuditContext, vision: VisionMode): number {
  if (vision === "normal") return ctx.floors.minDeltaENormal;
  return vision === "grayscale" ? ctx.floors.minDeltaEGray : ctx.floors.minDeltaECvd;
}

/** How a separation miss under this vision is treated. Grayscale warns unless gray is strict. */
export function enforcementOf(ctx: AuditContext, vision: VisionMode): Level {
  return vision === "grayscale" && ctx.gray === "advisory" ? "warn" : "fail";
}
