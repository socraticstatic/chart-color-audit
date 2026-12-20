/**
 * The audit_palette MCP tool, as a function that registers it on any
 * McpServer. Published as `chart-color-audit/mcp` so every host (the stdio
 * server here, the hosted endpoint, and other servers that want the same
 * verdicts) offers one tool definition: same schema, same wording, same
 * engine.
 *
 *   import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
 *   import { registerAuditPalette, AUDIT_PALETTE_INSTRUCTIONS } from "chart-color-audit/mcp";
 *   const server = new McpServer({ name, version }, { instructions: AUDIT_PALETTE_INSTRUCTIONS });
 *   registerAuditPalette(server, { maxColors: 64 });
 *
 * @modelcontextprotocol/sdk and zod are the caller's, as optional peer
 * dependencies, so the tool's zod schemas are built with the same zod the
 * caller's server reads. Transport-free and filesystem-free.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { audit, type AuditResult } from "./engine/audit.js";
import type { ThemedAuditResult } from "./run.js";
import { renderText } from "./report/text.js";

export const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };


// The result's shape, as an agent can rely on it. Numbers that are Infinity
// in the API (nothing to compare against) arrive as null.
const n = z.number().nullable();
const pair = z.tuple([z.number(), z.number()]).nullable();
const finding = z
  .object({
    check: z.enum([
      "separation",
      "contrast",
      "pair-contrast",
      "semantic",
      "text",
      "ramp-order",
      "ramp-step",
      "ramp-arms",
      "gamut",
      "grid",
      "label-contrast",
      "thin-mark",
      "use-of-color",
      "discriminability",
    ]),
    level: z.enum(["fail", "warn", "info"]),
    message: z.string(),
    slots: z.array(z.number()),
    role: z.string().optional(),
    vision: z.string().optional(),
    ramp: z.enum(["sequential", "diverging"]).optional(),
  })
  .passthrough();
export const resultShape = {
  verdict: z.enum(["pass", "warn", "fail"]).describe("fail on a hard finding, warn when every issue is advisory, pass when there are none."),
  findings: z.array(finding).describe("Hard failures and warnings, in check order. level says which."),
  failures: z.array(z.string()).describe("The hard findings' messages, in order. Empty unless verdict is fail."),
  warnings: z.array(z.string()).describe("Advisory findings, including grayscale unless gray is strict. Empty on a clean pass."),
  colors: z.array(z.object({ hex: z.string(), input: z.string(), alpha: z.number().optional() }).passthrough()),
  background: z.object({ hex: z.string(), input: z.string() }).passthrough(),
  mode: z.string(),
  floors: z.record(z.string(), z.number()),
  perVision: z.array(
    z.object({ mode: z.string(), minDeltaE: n, closestPair: pair, band: z.string().nullable(), floor: z.number(), pass: z.boolean() }).passthrough()
  ),
  contrast: z.array(z.object({ index: z.number(), hex: z.string(), ratio: z.number(), pass: z.boolean() }).passthrough()),
  pairContrast: z.object({ min: n, lowestPair: pair, floor: z.number(), pass: z.boolean() }).passthrough(),
  semantic: z.array(z.object({ role: z.string(), hex: z.string(), status: z.string(), reason: z.string().nullable() }).passthrough()),
  text: z.array(z.object({ role: z.string(), hex: z.string(), ratio: z.number(), pass: z.boolean() }).passthrough()),
  severity: z
    .array(
      z.object({ mode: z.string(), worstSeverity: z.number(), minDeltaE: n, closestPair: pair, floor: z.number(), belowFloor: z.boolean() }).passthrough()
    )
    .describe("Worst severity in each type's sweep. Tritan is Machado 0.1–0.9 only; Brettel 1.0 is perVision, and a large 0.9→1.0 jump is modelBoundary, not a severity."),
  ramps: z
    .array(
      z.object({ kind: z.enum(["sequential", "diverging"]), ordered: z.boolean(), pass: z.boolean(), lightness: z.array(z.number()) }).passthrough()
    )
    .describe("One entry per ramp given: lightness order, adjacent-step separation per simulation, and for diverging, the two arms under CVD."),
  suggestions: z
    .array(
      z
        .object({
          slot: z.number(),
          from: z.string(),
          to: z.string().optional(),
          deltaL: z.number(),
          deltaC: z.number(),
          deltaH: z.number(),
          note: z.string().optional(),
        })
        .passthrough()
    )
    .describe("For each hard-failing palette slot, a nearby OKLCH color (lightness, chroma, and hue) that clears it with no new hard failure, or a note to add a label or outline when no hue-preserving color exists. Suggestions are applied together. Try them; nothing is applied."),
  byQuestion: z
    .object({ normalVision: z.enum(["pass", "warn", "fail"]), colorVision: z.enum(["pass", "warn", "fail"]), contrast: z.enum(["pass", "warn", "fail"]), grayscale: z.enum(["pass", "warn", "fail"]), other: z.enum(["pass", "warn", "fail"]) })
    .passthrough()
    .optional()
    .describe("The verdict per question, so one failing check does not hide the others: separation under normal vision, under color vision deficiency, contrast, grayscale, and the rest (roles, ramps, grid)."),
  discriminability: z
    .object({
      model: z.enum(["point", "line"]),
      sizes: z.array(z.object({ size: z.number(), pair, share: z.number() }).passthrough()),
    })
    .passthrough()
    .nullable()
    .optional()
    .describe("Advisory. Szafir 2017's predicted share of viewers with normal color vision who see the closest pair differ, at the smallest and largest mark size the study tested (degrees of visual angle). Never changes the verdict."),
  sources: z.unknown().optional(),
};
export const resultSchema = z.object(resultShape).passthrough();
export function reply(result: AuditResult | ThemedAuditResult) {
  const json = JSON.stringify(result, null, 2);
  const structured = JSON.parse(json) as Record<string, unknown>;
  if ("themes" in result) {
    // A themed result has no findings of its own; gather them, labelled.
    structured.findings = Object.entries(result.themes).flatMap(([name, r]) =>
      r.findings.map((f) => ({ ...f, message: `[${name}] ${f.message}` }))
    );
  }
  return {
    structuredContent: structured,
    content: [
      { type: "text" as const, text: json },
      { type: "text" as const, text: renderText(result, { color: false }) },
    ],
  };
}

export function toolError(e: unknown) {
  return { isError: true, content: [{ type: "text" as const, text: e instanceof Error ? e.message : String(e) }] };
}

/** What audit_palette does and how to read it, for a server's instructions. */
export const AUDIT_PALETTE_INSTRUCTIONS =
  "chart-color-audit answers one question with math: can everyone still tell the data series apart? " +
  "Use audit_palette when the user has chart colors in hand (any CSS syntax) and a background; it returns " +
  "pairwise OKLab ΔE separation under normal vision, deuteranopia, protanopia, tritanopia and grayscale " +
  "(Machado 2009 for deutan and protan, Brettel 1997 for tritanopia; grayscale is photopic Rec. 709 luminance and warns by default), WCAG 2.2 contrast against the background, and a pass/warn/fail verdict. " +
  "Report the numbers, not vibes: ΔE below 2 (CSS Color 4's gamut-mapping JND) is a hard floor for unlabeled marks, and clearing it is not a promise that readers tell small marks apart (see discriminability); contrast below 3:1 fails SC 1.4.11 unless chart.labeled, chart.outlined or chart.table says something else carries the meaning. byQuestion splits the verdict; a color-only legend fails SC 1.4.1 unless every pair of series has 3:1 of lightness contrast between them (the use-of-color note names the pairs that do not). A warning does not fail the audit. ";

export interface AuditPaletteOptions {
  /** Most colors accepted in colors, sequential, or diverging. Unset means no cap. Set one on a public host. */
  maxColors?: number;
}

/** Register audit_palette on a server. Returns the registered tool handle. */
export function registerAuditPalette(server: McpServer, opts: AuditPaletteOptions = {}) {
  const cap = <T extends z.ZodArray<z.ZodString>>(s: T): T => (opts.maxColors ? (s.max(opts.maxColors) as T) : s);
  return server.registerTool(
    "audit_palette",
    {
      title: "Audit a chart color palette",
      description:
        "Audit chart colors for accessibility: pairwise OKLab ΔE separation under " +
        "normal vision, deuteranopia, protanopia (Machado 2009), tritanopia (Brettel 1997) " +
        "and grayscale, plus WCAG 2.2 SC 1.4.11 non-text contrast (≥3:1, a hard failure unless chart says a label or outline carries a bar or area, which makes it a warning) " +
        "against the background. Optionally checks semantic roles (positive, negative, muted) " +
        "for collisions and text roles at the 4.5:1 text floor. Returns per-vision findings " +
        "with human-word bands, structured findings with slots and a fail/warn level, and a pass/warn/fail verdict. " +
        "COLLISION means ΔE below 1. below-floor means under the active floor but not a collision.",
      inputSchema: {
        colors: cap(z.array(z.string()))
          .describe("Palette colors in slot order, any CSS color syntax (#hex, hsl(), rgb(), oklch(), named). May be empty when a ramp is given."),
        background: z.string().describe("Background color the chart marks render on."),
        mode: z
          .enum(["perceptual", "redundant-encodings", "strict"])
          .optional()
          .describe(
            "Floors preset. perceptual (default) fails what an eye can't tell apart (ΔE<2); " +
              "redundant-encodings for palettes paired with dash/decal/shape channels; " +
              "strict demands clear separation."
          ),
        semantic_roles: z
          .record(z.string(), z.string())
          .optional()
          .describe("Role name to color, such as positive, negative, muted. Checked for contrast and for collision with the series."),
        text_roles: z
          .record(z.string(), z.string())
          .optional()
          .describe("Role name to color for tokens used as UI text, audited at 4.5:1 (WCAG 2.2 SC 1.4.3)."),
        sequential: cap(z.array(z.string()).min(2))
          .optional()
          .describe("A sequential ramp in order: lightness must run one way, adjacent steps told apart under every simulation."),
        diverging: cap(z.array(z.string()).min(3))
          .optional()
          .describe("A diverging ramp: arm, midpoint, arm. Each arm runs toward the midpoint; the arms stay apart under CVD."),
        floors: z
          .object({
            minDeltaENormal: z.number().min(0).optional(),
            minDeltaECvd: z.number().min(0).optional(),
            minContrast: z.number().min(0).optional(),
            minTextContrast: z.number().min(0).optional(),
            minPairContrast: z.number().min(0).optional(),
            minStepDeltaE: z.number().min(0).optional(),
            minDeltaEGray: z.number().min(0).optional(),
            minDeltaEvsGrid: z.number().min(0).optional(),
            minLabelContrast: z.number().min(0).optional(),
            minDeltaEThin: z.number().min(0).optional(),
          })
          .strict()
          .optional()
          .describe("Overrides on top of the mode's floors. minPairContrast: 3 checks series that touch (pie, stacked bars)."),
        gray: z
          .enum(["advisory", "strict", "print"])
          .optional()
          .describe("advisory (default): grayscale misses warn. strict and print: they fail. Grayscale is photopic Rec. 709 luminance, not rod vision."),
        chart: z
          .object({
            marks: z.enum(["line", "point", "bar", "area"]).optional(),
            labeled: z.boolean().optional(),
            outlined: z.boolean().optional(),
            table: z.boolean().optional(),
            adjacent: z.boolean().optional(),
          })
          .strict()
          .optional()
          .describe("Mark context. line/point warn below the thin-mark floor. A labeled or outlined bar/area warns, rather than fails, below 3:1; with table: true (the data is also in a table) any mark does. adjacent: true (pie slices, unstroked stacks) holds series pairs to 3:1. Set only what is true."),
        grid: z.string().optional().describe("Gridline or axis color. Each series is checked against it."),
        label: z.string().optional().describe("Text color drawn on the marks. Contrast is measured against each series."),
        locked: z.array(z.number().int().min(0)).optional().describe("Zero-based slots a suggestion must not move."),
        scheme: z.enum(["light", "dark"]).optional().describe("Which branch of light-dark() to use. Default light."),
      },
      outputSchema: resultSchema,
      // The Claude directory reads annotations.title for its listing.
      annotations: { title: "Audit a chart color palette", ...READ_ONLY },
    },
    ({ colors, background, mode, semantic_roles, text_roles, sequential, diverging, floors, gray, chart, grid, label, locked, scheme }) => {
      try {
        return reply(
          audit({
            colors,
            background,
            mode,
            semanticRoles: semantic_roles,
            textRoles: text_roles,
            sequential,
            diverging,
            floors,
            gray,
            chart,
            grid,
            label,
            locked,
            scheme,
          })
        );
      } catch (e) {
        return toolError(e);
      }
    }
  );

}
