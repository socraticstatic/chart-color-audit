/** Pieces every report shares: theme walking, number formats, source lookup. */
import { relative, sep } from "node:path";
import type { AuditResult, Finding, SeverityFinding } from "../engine/audit.js";
import { formatMeasure } from "../engine/format.js";
import type { ThemedAuditResult } from "../run.js";

export type AnyResult = AuditResult | ThemedAuditResult;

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
