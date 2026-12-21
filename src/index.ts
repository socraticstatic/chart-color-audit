/**
 * chart-color-audit — accessibility audit for chart color palettes.
 *
 * One engine, four faces: this typed API, the CLI (`npx chart-color-audit`),
 * the CI gate (same CLI, exit code 1 on failure), and an MCP server
 * (`npx chart-color-audit mcp`).
 *
 * Quick start:
 * ```ts
 * import { audit } from "chart-color-audit";
 *
 * const result = audit({
 *   colors: ["#4E79A7", "#F28E2B", "#E15759"],
 *   background: "#ffffff",
 * });
 * result.verdict            // "pass" | "warn" | "fail"
 * result.perVision[1]       // { mode: "deutan", minDeltaE, closestPair, band, ... }
 * result.failures           // human-readable reasons, empty on pass
 * ```
 */
export {
  audit,
  bandFor,
  FLOOR_PRESETS,
  type AuditInput,
  type AuditResult,
  type Band,
  type ChartContext,
  type GrayInput,
  type GrayPolicy,
  type MarkKind,
  type Verdict,
  COLLISION_DELTA_E,
  FINDING_CHECKS,
  normalizeGray,
  type ContrastFinding,
  type Finding,
  type FindingCheck,
  type Floors,
  type FloorsMode,
  type PairContrastFinding,
  type SemanticFinding,
  type SemanticStatus,
  type SeverityFinding,
  type VisionFinding,
} from "./engine/audit.js";
export {
  compositeOver,
  contrastRatio,
  deltaE,
  deltaE2000,
  parseColor,
  simulate,
  toGrayscale,
  VISION_MODES,
  canonicalVision,
  type ColorRecord,
  type VisionMode,
  type VisionModeInput,
} from "./engine/color.js";
export { apcaContrast } from "./engine/apca.js";
export { formatMeasure } from "./engine/format.js";
export { resolveModernColor } from "./engine/modern-color.js";
export { readSvgChart, type SvgChartColors } from "./parsers/svg.js";
export { renderStrip } from "./report/strip.js";
export { suggestFixes, type Suggestion } from "./engine/suggest.js";
export { SZAFIR_POINT, SZAFIR_LINE, detectionShare, noticeableDifference, type AxisModel, type MarkModel } from "./engine/szafir.js";
export {
  auditRamp,
  type RampArms,
  type RampFailure,
  type RampFinding,
  type RampKind,
  type RampStep,
  type RampVision,
} from "./engine/ramps.js";
export { simulateRgb, DEUTAN_1, PROTAN_1, TRITAN_1, MACHADO_TABLE, SEVERITIES, BRETTEL_TRITAN, VIENOT_RGB_TO_LMS, SMITH_POKORNY_XYZ_TO_LMS, type CvdType, type Matrix, type Severity } from "./engine/cvd.js";
export { parseCssVars, readCssVars, resolveCssValue, type CssVarRead, type CssVars } from "./parsers/css.js";
export { parseTokensJson, tokenColorToCss, type TokenColors } from "./parsers/tokens.js";
export { splitColors } from "./split.js";
export { auditConfigFile, isThemed, type ThemedAuditResult } from "./run.js";
export {
  loadConfig,
  loadThemes,
  type ThemeConfig,
  resolveConfig,
  validateConfig,
  type AuditConfig,
  type ResolvedConfig,
  type SkippedBlock,
  type SourceLocation,
  type Sources,
} from "./config.js";
