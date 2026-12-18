# Hosted connector and Claude plugin

One engine gives every verdict. chart-color-audit reaches Claude three ways,
and each runs the same `audit_palette`.

| Face | Where it runs | Tools | Reaches |
|---|---|---|---|
| Local MCP server (`npx chart-color-audit mcp`) | The user's machine, over stdio | `audit_palette`, `audit_tokens` | Claude Code, Cowork on the user's computer, any MCP client that starts a process |
| Hosted MCP endpoint (`https://chart-color-mcp.vercel.app/mcp`) | Vercel, Streamable HTTP, source in [socraticstatic/Visualizations](https://github.com/socraticstatic/Visualizations/tree/main/mcp) | `audit_palette` from this package, plus the Chart Color System's solve, simulate, and ramp tools | Claude on the web, desktop, and mobile, plus everything above |
| Claude plugin (`plugin/`) | Claude's plugin system | A skill, plus the hosted endpoint | Claude chat, Cowork, and Claude Code from one install |

`audit_tokens` is local only: it reads a config file from disk, which a
hosted server can't see.

## One tool definition: `chart-color-audit/mcp`

Any MCP server can offer the identical `audit_palette` (same input and
output schema, same wording, same engine) by registering it from this
package:

```js
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerAuditPalette, AUDIT_PALETTE_INSTRUCTIONS } from "chart-color-audit/mcp";

const server = new McpServer(
  { name: "my-server", version: "1.0.0" },
  { instructions: AUDIT_PALETTE_INSTRUCTIONS }
);
registerAuditPalette(server, { maxColors: 64 }); // cap input on a public host
```

`@modelcontextprotocol/sdk` (1.24 or later) and `zod` (3.25 or 4) are
optional peer dependencies: the tool builds its schemas with the caller's
zod, so the caller's server reads them natively. CLI and stdio users don't
need either; the CLI bundles its own.

The hosted endpoint registers the tool this way, so its verdicts match the
CLI, the GitHub Action, and the local server for the same package version.
Bump the dependency there with each release.

## Using the hosted endpoint

Add it to Claude as a custom connector (Settings, Connectors, Add custom
connector) with the URL `https://chart-color-mcp.vercel.app/mcp`. No sign-in.

In Claude Code:

```bash
claude mcp add --transport http chart-color-system https://chart-color-mcp.vercel.app/mcp
```

Or install the plugin, which brings the endpoint and the skill together:

```
/plugin install chart-color-audit --marketplace socraticstatic/chart-color-audit
```

## Submitting to Claude's directory (maintainer)

Both submissions start at [claude.ai/directory/manage](https://claude.ai/directory/manage),
**Submit new**, from a paid personal plan.

**1. MCP connector** (submit first)

- Connection: `https://chart-color-mcp.vercel.app/mcp`
- Tools sync from the server. Every tool needs a title and a read-only annotation.
- Listing: documentation URL, privacy policy URL ([docs/privacy.md](privacy.md) covers the endpoint), support is the GitHub issues page, icon is `plugin/.claude-plugin/icon.png`, the brand mark, copied byte for byte from `socraticstatic/Visualizations` `public/plugin-icon.png`, which `figma/scripts/render-brand.py` renders. Never redraw it; re-copy after the script re-renders. The directory keeps the first icon it sees.
- Authentication: none.
- Data handling: your own API, no health data, no sponsored content.
- Test & launch: no account needed. Reviewers can call `audit_palette` with `{"colors": ["#ff0000", "#00ff00"], "background": "#ffffff"}` (expect `fail`) and `{"colors": ["#2456A4", "#B03A2E"], "background": "#ffffff"}` (expect `pass`).

**2. Plugin bundle**

- Repository `socraticstatic/chart-color-audit`, plugin folder `plugin`.
- Select **Validate**; it reads the manifest, README, license, and `.mcp.json`. The plugin has no scripts, hooks, or package launchers.
- After both are listed, pair the plugin with the connector in the portal so users who have both see one set of tools.

Raise `version` in `plugin/.claude-plugin/plugin.json` with each release; the
directory serves a new plugin version only when it changes.
