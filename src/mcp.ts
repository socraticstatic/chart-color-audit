/**
 * MCP face: the same engine as a Model Context Protocol server over stdio,
 * so any agent (Claude Code, Claude Desktop, anything MCP-capable) can audit
 * palettes mid-conversation.
 *
 *   claude mcp add chart-color-audit -- npx chart-color-audit mcp
 *
 * Two tools, deliberately no more:
 *   audit_palette: color list + background (+ roles, floors) → findings
 *   audit_tokens:  chartaudit.config.json path → findings
 *
 * Each returns `structuredContent` (the result, with Infinity as null, the
 * way JSON writes it), and `content` with the same JSON as text plus the
 * plain text report, for clients that read only text.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { audit, type AuditResult } from "./engine/audit.js";
import { auditConfigFile, type ThemedAuditResult } from "./run.js";
import { renderText } from "./report/text.js";
import pkg from "../package.json" with { type: "json" };

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

// The result's shape, as an agent can rely on it. Numbers that are Infinity
// in the API (nothing to compare against) arrive as null.
const n = z.number().nullable();
const pair = z.tuple([z.number(), z.number()]).nullable();
const finding = z
  .object({
    check: z.enum(["separation", "contrast", "pair-contrast", "semantic", "text", "ramp-order", "ramp-step", "ramp-arms"]),
    message: z.string(),
    slots: z.array(z.number()),
    role: z.string().optional(),
    vision: z.string().optional(),
    ramp: z.enum(["sequential", "diverging"]).optional(),
  })
  .passthrough();
const resultShape = {
  verdict: z.enum(["pass", "fail"]).describe("fail when any floor breaks."),
  findings: z.array(finding).describe("One per failure: the check, the zero-based slots or the role, and the message."),
  failures: z.array(z.string()).describe("The findings' messages, in order."),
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
    .describe("Worst of Machado's severities 0.1 to 1.0 per CVD type. Information only; 1.0 decides the verdict."),
  ramps: z
    .array(
      z.object({ kind: z.enum(["sequential", "diverging"]), ordered: z.boolean(), pass: z.boolean(), lightness: z.array(z.number()) }).passthrough()
    )
    .describe("One entry per ramp given: lightness order, adjacent-step separation per simulation, and for diverging, the two arms under CVD."),
  suggestions: z
    .array(z.object({ slot: z.number(), from: z.string(), to: z.string(), deltaL: z.number() }).passthrough())
    .describe("For each failing palette slot, a hex at the nearest OKLCH lightness that clears its floors with no new kind of failure. Try it; it is not applied."),
  sources: z.unknown().optional(),
};
const resultSchema = z.object(resultShape).passthrough();
// audit_tokens returns the plain result, or, for a config with themes, a
// verdict, findings over every theme, and each theme's result.
const tokensShape = {
  ...Object.fromEntries(Object.entries(resultShape).map(([k, v]) => [k, v.optional()])),
  verdict: resultShape.verdict,
  findings: resultShape.findings.describe("Every finding; for themes, each message starts with [theme]."),
  themes: z.record(z.string(), resultSchema).optional().describe("Present when the config declares themes: each theme's full result."),
};

function reply(result: AuditResult | ThemedAuditResult) {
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

function toolError(e: unknown) {
  return { isError: true, content: [{ type: "text" as const, text: e instanceof Error ? e.message : String(e) }] };
}

/** The server without a transport, so tests can connect in-process. */
export function buildMcpServer(): McpServer {
  const server = new McpServer(
    {
      name: "chart-color-audit",
      version: pkg.version,
    },
    {
      instructions:
        "chart-color-audit answers one question with math: can everyone still tell the data series apart? " +
        "Use audit_palette when the user has chart colors in hand (any CSS syntax) and a background; it returns " +
        "pairwise OKLab ΔE separation under normal vision, deuteranopia, protanopia, tritanopia and grayscale " +
        "(Machado 2009 matrices), WCAG 2.2 non-text contrast against the background, and a pass/fail verdict with reasons. " +
        "Use audit_tokens when the palette lives in a CSS or design-tokens file named by a chartaudit.config.json on disk. " +
        "Report the numbers, not vibes: ΔE below 2 is indistinguishable for that viewer, contrast below 3:1 fails SC 1.4.11. " +
        "This tool audits; it does not generate palettes.",
    }
  );

  server.registerTool(
    "audit_palette",
    {
      title: "Audit a chart color palette",
      description:
        "Audit chart colors for accessibility: pairwise OKLab ΔE separation under " +
        "normal vision, deuteranopia, protanopia, tritanopia (published Machado 2009 " +
        "matrices) and grayscale, plus WCAG 2.2 SC 1.4.11 non-text contrast (≥3:1) " +
        "against the background. Optionally checks semantic roles (positive, negative, muted) " +
        "for collisions and text roles at the 4.5:1 text floor. Returns per-vision findings " +
        "with human-word bands, structured findings with slots, and a pass/fail verdict.",
      inputSchema: {
        colors: z
          .array(z.string())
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
        sequential: z
          .array(z.string())
          .min(2)
          .optional()
          .describe("A sequential ramp in order: lightness must run one way, adjacent steps told apart under every simulation."),
        diverging: z
          .array(z.string())
          .min(3)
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
          })
          .strict()
          .optional()
          .describe("Overrides on top of the mode's floors. minPairContrast: 3 checks series that touch (pie, stacked bars)."),
      },
      outputSchema: resultShape,
      annotations: READ_ONLY,
    },
    ({ colors, background, mode, semantic_roles, text_roles, sequential, diverging, floors }) => {
      try {
        return reply(audit({ colors, background, mode, semanticRoles: semantic_roles, textRoles: text_roles, sequential, diverging, floors }));
      } catch (e) {
        return toolError(e);
      }
    }
  );

  server.registerTool(
    "audit_tokens",
    {
      title: "Audit chart tokens from a config file",
      description:
        "Run the same audit against a chartaudit.config.json on disk. The config " +
        "names a CSS or design-tokens file plus which tokens are the categorical " +
        "palette, background, and semantic roles. A config that declares themes " +
        "(light and dark, say) returns a verdict over all of them plus each theme's result.",
      inputSchema: {
        config_path: z
          .string()
          .describe("Absolute or cwd-relative path to chartaudit.config.json."),
      },
      outputSchema: tokensShape,
      annotations: READ_ONLY,
    },
    ({ config_path }) => {
      try {
        return reply(auditConfigFile(config_path));
      } catch (e) {
        return toolError(e);
      }
    }
  );

  return server;
}

export async function startMcpServer(): Promise<void> {
  await buildMcpServer().connect(new StdioServerTransport());
}
