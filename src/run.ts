/**
 * Run the audit a config file describes: once, or once per theme. The CLI
 * and the MCP server both go through here, so they report the same thing.
 */
import { audit, type AuditResult, type FloorsMode } from "./engine/audit.js";
import { loadThemes, type SkippedBlock, type ThemeConfig } from "./config.js";
import { mediaAtRule } from "./parsers/css.js";

/** Whether a theme reads the block another theme skipped: same file, same selector, its own media query. */
function reads(theme: ThemeConfig, block: SkippedBlock): boolean {
  const { tokens, media, selector } = theme.settings;
  if (tokens !== block.file || media === undefined || mediaAtRule(media) !== block.atRule) return false;
  return block.selector === ":root" || (selector ?? ":root") === block.selector;
}

export interface ThemedAuditResult {
  /** "fail" when any theme fails, "warn" when one warns and none fail. */
  verdict: "pass" | "warn" | "fail";
  /** Each theme's full result, by theme name, in config order. */
  themes: Record<string, AuditResult>;
}

/**
 * Audit a config file. A config with no "themes" returns the plain
 * AuditResult; one with themes returns a verdict over all of them plus each
 * theme's result. `mode`, when given, overrides the mode of every theme.
 * `onNote` hears each thing the token reader passed over, once.
 */
export function auditConfigFile(
  configPath: string,
  mode?: FloorsMode,
  onNote?: (note: string) => void
): AuditResult | ThemedAuditResult {
  const loaded = loadThemes(configPath);
  // Themes often read the same file, so one skipped block is noted once,
  // and a block that another theme of the run reads is not noted at all.
  const seen = new Set<string>();
  for (const { config } of loaded) {
    (config.notes ?? []).forEach((note, i) => {
      const block = config.skipped?.[i];
      if (seen.has(note) || (block && loaded.some((t) => reads(t, block)))) return;
      seen.add(note);
      onNote?.(note);
    });
  }
  const runs = loaded.map(({ name, config }) => ({
    name,
    result: audit({
      colors: config.colors,
      background: config.background,
      semanticRoles: config.semanticRoles,
      textRoles: config.textRoles,
      sequential: config.sequential,
      diverging: config.diverging,
      mode: mode ?? config.mode,
      floors: config.floors,
      gray: config.gray,
      chart: config.chart,
      grid: config.grid,
      label: config.label,
      locked: config.locked,
      scheme: config.scheme,
    }),
  }));
  loaded.forEach(({ config }, i) => {
    if (config.sources) runs[i]!.result.sources = config.sources;
  });
  const only = runs[0];
  if (runs.length === 1 && only && only.name === null) return only.result;
  const themes: Record<string, AuditResult> = {};
  for (const run of runs) themes[run.name ?? ""] = run.result;
  const verdicts = runs.map((r) => r.result.verdict);
  const verdict = verdicts.includes("fail") ? "fail" : verdicts.includes("warn") ? "warn" : "pass";
  return { verdict, themes };
}

export function isThemed(result: AuditResult | ThemedAuditResult): result is ThemedAuditResult {
  return "themes" in result;
}
