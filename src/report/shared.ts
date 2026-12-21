/** Pieces every report shares: theme walking, number formats, source lookup. */
import { relative, sep } from "node:path";
import type { AuditResult, Finding, FindingCheck, ModelBoundary, SeverityFinding } from "../engine/audit.js";
import { formatMeasure } from "../engine/format.js";
import type { ThemedAuditResult } from "../run.js";

export type AnyResult = AuditResult | ThemedAuditResult;

/**
 * Notes that fire on most palettes and never change the verdict. SARIF
 * files them at level "note"; workflow annotations leave them out, since
 * the text report and the step summary already say them.
 */
export const ADVISORY_CHECKS: ReadonlySet<FindingCheck> = new Set<FindingCheck>(["use-of-color", "discriminability"]);

/** Each audited run with its theme name ("" for an unthemed result). */
export function runsOf(result: AnyResult): { theme: string; result: AuditResult }[] {
  if ("themes" in result) {
    return Object.entries(result.themes).map(([theme, r]) => ({ theme, result: r }));
  }
  return [{ theme: "", result }];
}

/**
 * A number for a report. Infinity (one color, nothing to compare) and the
 * null JSON writes in its place both read as "n/a".
 */
export function num(value: number | null | undefined, digits: number, threshold?: number): string {
  return typeof value === "number" && Number.isFinite(value) ? formatMeasure(value, digits, threshold) : "n/a";
}

export function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/** Where a finding is defined: a token line, or the config line that names it. */
export function locate(result: AuditResult, finding: Finding): { file: string; line: number } | undefined {
  const s = result.sources;
  if (!s) return undefined;
  if (finding.check === "grid" && s.grid) return s.grid;
  if (finding.check === "label-contrast" && s.label) return s.label;
  if (finding.role !== undefined) {
    return finding.check === "text" ? s.text[finding.role] : s.semantic[finding.role];
  }
  const slot = finding.slots[0];
  if (slot === undefined) return undefined;
  return finding.ramp ? s[finding.ramp]?.[slot] : s.colors[slot];
}

/** A path relative to `cwd`, always with forward slashes. */
export function relPath(file: string, cwd: string): string {
  return relative(cwd, file).split(sep).join("/");
}

/**
 * Milder severities worth an information line: below the floor, where
 * dichromacy clears it and no finding already says so (tritan, from 1.0).
 */
export function milder(result: AuditResult): SeverityFinding[] {
  return (result.severity ?? []).filter(
    (s) =>
      s.belowFloor &&
      s.worstSeverity !== 1 &&
      s.closestPair !== null &&
      result.perVision.find((v) => v.mode === s.mode)?.pass === true &&
      !result.findings.some((f) => f.check === "separation" && f.vision === s.mode && f.severity !== undefined)
  );
}

const QUESTION_WORDS: [keyof AuditResult["byQuestion"], string][] = [
  ["normalVision", "normal vision"],
  ["colorVision", "color vision deficiency"],
  ["contrast", "contrast"],
  ["grayscale", "grayscale"],
  ["other", "roles, ramps and grid"],
];

/**
 * The verdict split by question, for a summary line. "other" shows only when
 * it is not a pass. Empty for a result from before 3.2 (no byQuestion).
 */
export function questionParts(result: AuditResult): { name: string; verdict: string }[] {
  const q = result.byQuestion;
  if (!q || result.colors.length === 0) return [];
  return QUESTION_WORDS.filter(([k]) => k !== "other" || q.other !== "pass").map(([k, name]) => ({ name, verdict: q[k] }));
}

/** A predicted share for a sentence: whole percent, "nearly all" at the model's cap. */
export function shareWords(share: number): string {
  return share >= 0.995 ? "nearly all" : `about ${Math.round(share * 100)}%`;
}

/** Szafir's model in one sentence, or null with fewer than two colors. */
export function discriminabilityLine(result: AuditResult): string | null {
  const d = result.discriminability;
  if (!d || d.sizes.length === 0) return null;
  const unit = d.model === "line" ? "lines" : "points";
  const samePair = d.sizes.every((s) => s.pair[0] === d.sizes[0]!.pair[0] && s.pair[1] === d.sizes[0]!.pair[1]);
  const slots = (p: [number, number]) => `slots ${p[0] + 1} and ${p[1] + 1}`;
  const parts = d.sizes.map((s) => `${shareWords(s.share)} at ${s.size}°${samePair ? "" : ` (${slots(s.pair)})`}`);
  const tail = samePair ? ` (${slots(d.sizes[0]!.pair)})` : "";
  return `Szafir 2017, advisory: share of viewers with normal color vision who see the closest pair differ as ${unit}: ${parts.join(", ")}${tail}.`;
}

/**
 * The tritan boundary lines a report prints for one severity row. `model`:
 * the largest Machado 0.9 to Brettel 1.0 jump, shown only when one side of
 * it sits near the floor, where it could be mistaken for a worse severity
 * (a jump between two comfortable distances is not a verdict). `failing`:
 * the jump on the pair the dichromacy verdict failed, when that is another pair.
 */
export function boundaryNotes(sv: SeverityFinding): { model?: ModelBoundary; failing?: ModelBoundary } {
  const b = sv.modelBoundary;
  const d = sv.dichromacyBoundary;
  const nearFloor = b !== undefined && !(Math.min(b.machado09, b.brettel10) >= sv.floor + 2 && !sv.belowFloor);
  const samePair = b !== undefined && d !== undefined && d.pair[0] === b.pair[0] && d.pair[1] === b.pair[1];
  return {
    ...(nearFloor ? { model: b } : {}),
    ...(d && !samePair ? { failing: d } : {}),
  };
}

/** The themes of a themed run that failed, and those that only warned, in run order. */
export function themeTally(runs: { theme: string; result: AuditResult }[]): { failed: string[]; warned: string[] } {
  const named = (verdict: AuditResult["verdict"]) => runs.filter((r) => r.result.verdict === verdict).map((r) => r.theme);
  return { failed: named("fail"), warned: named("warn") };
}
