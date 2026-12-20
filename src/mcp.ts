/**
 * MCP face: the same engine as a Model Context Protocol server over stdio,
 * so any agent (Claude Code, Claude Desktop, anything MCP-capable) can audit
 * palettes mid-conversation.
 *
 *   claude mcp add chart-color-audit -- npx chart-color-audit mcp
 *
 * Two tools, deliberately no more:
 *   audit_palette: color list + background (+ roles, floors) → findings
 *                  (defined in ./mcp-tool.ts, shared with hosted servers)
 *   audit_tokens:  chartaudit.config.json path → findings
 *
 * Each returns `structuredContent` (the result, with Infinity as null, the
 * way JSON writes it), and `content` with the same JSON as text plus the
 * plain text report, for clients that read only text.
 */
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { auditConfigFile } from "./run.js";
import {
  AUDIT_PALETTE_INSTRUCTIONS,
  READ_ONLY,
  registerAuditPalette,
  reply,
  resultSchema,
  resultShape,
  toolError,
} from "./mcp-tool.js";
import pkg from "../package.json" with { type: "json" };

// audit_tokens returns the plain result, or, for a config with themes, a
// verdict, findings over every theme, and each theme's result.
const tokensShape = {
  ...Object.fromEntries(Object.entries(resultShape).map(([k, v]) => [k, v.optional()])),
  verdict: resultShape.verdict,
  findings: resultShape.findings.describe("Every finding; for themes, each message starts with [theme]."),
  themes: z.record(z.string(), resultSchema).optional().describe("Present when the config declares themes: each theme's full result."),
};

/** The server without a transport, so tests can connect in-process. */
export function buildMcpServer(): McpServer {
  const server = new McpServer(
    { name: "chart-color-audit", version: pkg.version },
    {
      instructions:
        AUDIT_PALETTE_INSTRUCTIONS +
        "Use audit_tokens when the palette lives in a CSS or design-tokens file named by a chartaudit.config.json on disk. " +
        "This tool audits; it does not generate palettes.",
    }
  );
  registerAuditPalette(server);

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
      annotations: { title: "Audit chart tokens from a config file", ...READ_ONLY },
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
