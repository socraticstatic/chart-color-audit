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
 *
 * This file runs the checks in order and assembles the result. Each check
 * lives in ./checks/ and reports its findings through the audit context, so
 * the order below is the order of `findings`.
 */
import { compositeOver } from "./color.js";
import type { AuditContext } from "./checks/context.js";
import { markContrast, noteLabelContrast, noteUseOfColor, seriesContrast, textContrast } from "./checks/contrast.js";
import { semanticRoles } from "./checks/semantic.js";
import {
  discriminability,
  noteGamut,
  noteGridSeparation,
  noteThinMarks,
  separationByVision,
  severitySweep,
} from "./checks/separation.js";
import type { AuditInput, AuditResult, Finding, FindingCheck, QuestionVerdicts, Verdict } from "./model.js";
import { auditRamp, type RampFinding } from "./ramps.js";
import { suggestFixes } from "./suggest.js";
import { AuditError, parseOrThrow, resolveOptions } from "./validate.js";

export type { Level } from "./levels.js";
export type { Scheme } from "./modern-color.js";
export * from "./model.js";
export { markContrastLevel } from "./checks/contrast.js";
export { normalizeGray } from "./validate.js";

/**
 * Audit a palette. Throws Error with a clear message on unparseable input;
 * never throws for accessibility failures — those are reported in the result.
 */
export function audit(input: AuditInput): AuditResult {
  const result = auditCore(input);
  result.suggestions = suggestFixes(input, result, auditCore);
  return result;
}

/** The audit without suggestions. Suggestions re-run this on candidate palettes. */
function auditCore(input: AuditInput): AuditResult {
  const options = resolveOptions(input);
  const { scheme } = options;
  const background = parseOrThrow(input.background, "background", scheme);
  if (background.alpha < 1) {
    throw new AuditError(
      `Background "${input.background}" is not opaque (alpha ${background.alpha}). Give the solid color the marks sit on.`
    );
  }
  const parsed = input.colors.map((c, i) => parseOrThrow(c, `color ${i + 1}`, scheme));
  const findings: Finding[] = [];
  const ctx: AuditContext = {
    ...options,
    input,
    background,
    colors: parsed.map((c) => compositeOver(c, background)),
    note: (finding, message, level = "fail") => {
      findings.push({ ...finding, level, message });
    },
  };

  noteGamut(ctx, parsed);
  const perVision = separationByVision(ctx);
  noteThinMarks(ctx, perVision);
  const severity = severitySweep(ctx, perVision);
  const contrast = markContrast(ctx);
  const pairContrast = seriesContrast(ctx);
  if (input.grid !== undefined && ctx.floors.minDeltaEvsGrid > 0) {
    noteGridSeparation(ctx, compositeOver(parseOrThrow(input.grid, "grid", scheme), background));
  }
  if (input.label !== undefined) {
    noteLabelContrast(ctx, compositeOver(parseOrThrow(input.label, "label", scheme), background));
  }
  const semantic = semanticRoles(ctx);
  const text = textContrast(ctx);
  const ramps = rampFindings(ctx);
  noteUseOfColor(ctx, pairContrast);
  const discriminabilityFinding = discriminability(ctx);

  const hard = findings.filter((f) => f.level === "fail");
  const warnings = findings.filter((f) => f.level === "warn");
  return {
    colors: ctx.colors.map((c, i) => {
      const input = ctx.input.colors[i] ?? "";
      const alpha = parsed[i]?.alpha ?? 1;
      const row = alpha < 1 ? { hex: c.hex, input, alpha } : { hex: c.hex, input };
      return parsed[i]?.outOfGamut ? { ...row, outOfGamut: true } : row;
    }),
    background: { hex: background.hex, input: input.background },
    mode: ctx.mode,
    floors: ctx.floors,
    gray: ctx.gray,
    chart: ctx.chart,
    perVision,
    contrast,
    pairContrast,
    semantic,
    text,
    severity,
    ramps,
    suggestions: [],
    verdict: hard.length > 0 ? "fail" : warnings.length > 0 ? "warn" : "pass",
    byQuestion: questionVerdicts(findings),
    discriminability: discriminabilityFinding,
    failures: hard.map((f) => f.message),
    warnings: warnings.map((f) => f.message),
    findings,
  };
}

/** Each declared ramp, sequential first, with its findings noted. */
function rampFindings(ctx: AuditContext): RampFinding[] {
  return ctx.rampKinds.map((kind) => {
    const inputs = ctx.input[kind]!;
    const steps = inputs.map((v, i) => compositeOver(parseOrThrow(v, `${kind} step ${i + 1}`, ctx.scheme), ctx.background));
    const { finding, failures } = auditRamp(kind, steps, inputs, ctx.floors, ctx.gray);
    for (const f of failures) {
      ctx.note({ check: f.check, slots: f.slots, ramp: kind, ...(f.vision ? { vision: f.vision } : {}) }, f.message, f.level);
    }
    return finding;
  });
}

/** Which question each check answers. Null: info only, never counted. */
const QUESTION_OF: Record<FindingCheck, keyof QuestionVerdicts | null> = {
  separation: "normalVision",
  "thin-mark": "normalVision",
  contrast: "contrast",
  "pair-contrast": "contrast",
  "label-contrast": "contrast",
  text: "contrast",
  semantic: "other",
  "ramp-order": "other",
  "ramp-step": "other",
  "ramp-arms": "other",
  grid: "other",
  gamut: null,
  "use-of-color": null,
  discriminability: null,
};

/** The worst level per question. Separation and thin-mark findings go by vision. */
export function questionVerdicts(findings: Finding[]): QuestionVerdicts {
  const out: QuestionVerdicts = { normalVision: "pass", colorVision: "pass", contrast: "pass", grayscale: "pass", other: "pass" };
  for (const f of findings) {
    if (f.level === "info") continue;
    let q = QUESTION_OF[f.check];
    if (q === null) continue;
    if (q === "normalVision" && f.vision && f.vision !== "normal") {
      q = f.vision === "grayscale" ? "grayscale" : "colorVision";
    }
    const now: Verdict = f.level === "fail" ? "fail" : "warn";
    if (out[q] === "fail" || (out[q] === "warn" && now === "warn")) continue;
    out[q] = now;
  }
  return out;
}
