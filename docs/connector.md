# Hosted connector and Claude plugin

One engine gives every verdict. chart-color-audit reaches Claude three ways,
and each runs the same `audit_palette`.

| Face | Where it runs | Tools | Reaches |
|---|---|---|---|
| Local MCP server (`npx chart-color-audit mcp`) | The user's machine, over stdio | `audit_palette`, `audit_tokens` | Claude Code, Cowork on the user's computer, any MCP client that starts a process |
| Hosted MCP endpoint (`https://chart-color-mcp.vercel.app/mcp`), published in Claude's [connector directory](https://claude.ai/directory/connectors/chart-color-audit) | Vercel, Streamable HTTP, source in [socraticstatic/Visualizations](https://github.com/socraticstatic/Visualizations/tree/main/mcp) | `audit_palette` from this package, plus the Chart Color System's solve, simulate, and ramp tools | Claude on the web, desktop, and mobile, plus everything above |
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

Published in Claude's connector directory as Chart Color Audit:
[claude.ai/directory/connectors/chart-color-audit](https://claude.ai/directory/connectors/chart-color-audit).
Open the listing and connect it. No sign-in.

If the listing isn't available to you, add the same endpoint as a custom
connector (Settings, Connectors, Add custom connector) with the URL
`https://chart-color-mcp.vercel.app/mcp`.

In Claude Code:

```bash
claude mcp add --transport http chart-color-system https://chart-color-mcp.vercel.app/mcp
```

Or install the plugin, which brings the endpoint and the skill together:

```
/plugin install chart-color-audit --marketplace socraticstatic/chart-color-audit
```

## Submitting to Claude's directory (maintainer)

Checked against Anthropic's directory docs on 2026-12-19:
[Submit a connector](https://claude.com/docs/connectors/building/submission),
[connector review criteria](https://claude.com/docs/connectors/building/review-criteria),
[Submit your plugin](https://claude.com/docs/plugins/submit), and the
[plugin pre-submission checklist](https://claude.com/docs/plugins/pre-submission-checklist).
Re-read them before submitting; the portal changes.

Both submissions start at [claude.ai/directory/manage](https://claude.ai/directory/manage),
**Submit new**, from any paid Claude plan. Submit the connector first, then
the plugin, then pair them. Anthropic scans each submission and by default
lists the connector as Community; some get a human review.

### Before either submission

- The hosted endpoint must be the version whose wording you want reviewed: tools, titles, and descriptions sync from the live server at submission time. Run `npm test` in `Visualizations/mcp` against production first.
- Add the endpoint to Claude as a custom connector and call all four tools from a conversation. The **Test & launch** step asks you to confirm you did.
- Run `claude plugin validate ./plugin` from this repository's root. It should print `Validation passed`.

### 1. MCP connector

| Portal step | Answer |
|---|---|
| Connection | `https://chart-color-mcp.vercel.app/mcp`, one URL for every user |
| Tools | Four tools sync: `solve_palette`, `audit_palette`, `simulate_palette`, `build_ramp`. Each has a `title` and `readOnlyHint: true`, so all four group as read-only |
| Listing: name (100 max) | The server reports itself as `chart-color-system`; the plugin is `chart-color-audit`. Choose the listing name before submitting, because the slug that follows it is permanent |
| Listing: one-liner (200 max) | Audit, solve, and simulate chart color palettes for colorblind readers and WCAG 2.2 contrast, with the measured numbers. |
| Listing: description (2,000 max) | See the draft below |
| Listing: categories | One to five; pick the closest the portal offers to design, data visualization, and developer tools |
| Listing: documentation URL | `https://socraticstatic.github.io/Visualizations/mcp-docs.html` |
| Listing: privacy policy URL | `https://github.com/socraticstatic/chart-color-audit/blob/main/docs/privacy.md` |
| Listing: support | `https://github.com/socraticstatic/chart-color-audit/issues` |
| Listing: icon | `plugin/.claude-plugin/icon.png` (see the icon rule below) |
| Listing: URL slug | Permanent once published. Match the name |
| Use cases | Check a chart palette before it ships; generate brand-anchored categorical palettes; show what a colorblind reader sees; build sequential and diverging ramps. Prerequisites: none. Reads data only; writes nothing |
| Company | Micah Boswell, `https://conscious-shell.com`, contact `micah@conscious-shell.com` |
| Authentication | Not required. No sign-in, no OAuth client |
| Data handling | Your own API. No personal health data. No sponsored content |
| Test & launch | No account or credentials exist; the server is public. Reviewers can call `audit_palette` with `{"colors": ["#ff0000", "#00ff00"], "background": "#ffffff"}` (expect `fail`: `#00ff00` is 1.37:1 on white, under the 3:1 floor) and `{"colors": ["#2456A4", "#B03A2E"], "background": "#ffffff"}` (expect `pass`), and `solve_palette` with `{"n": 5, "anchors": ["#0057b8"]}` (slot 1 stays `#0057b8`) |
| Compliance | Seven acknowledgments. None of the restricted uses apply: no money movement, no AI media generation, no conversation data collected |

Draft listing description:

> Chart Color Audit answers one question with measurement: can everyone
> still tell the data series apart? Give Claude chart colors in any CSS
> syntax and a background, and `audit_palette` returns a pass, warn, or fail
> verdict with the numbers behind it: pairwise OKLab ΔE separation under
> normal vision, deuteranopia, protanopia, tritanopia, and grayscale, and
> WCAG 2.2 SC 1.4.11 non-text contrast against the background. Simulation is
> pinned to Machado 2009 for red-green deficiencies and Brettel 1997 for
> tritanopia. `solve_palette` generates a categorical palette that keeps
> your brand colors exactly in slot order and stays separable for
> colorblind readers, and says plainly when more than six slots need a
> second encoding. `simulate_palette` shows each color as a colorblind reader
> sees it, and `build_ramp` builds sequential and diverging scales. Every
> verdict comes from the open-source chart-color-audit engine, the same one
> as its npm package, CLI, and GitHub Action. Read-only, no account, and
> no request data kept.

**Icon rule.** The icon is the brand mark, copied byte for byte from
`socraticstatic/Visualizations` `public/plugin-icon.png`, which
`figma/scripts/render-brand.py` renders. Never redraw it; re-copy after the
script re-renders. The directory keeps the first icon it sees.

### 2. Plugin bundle

| Portal step | Answer |
|---|---|
| Source | Repository `socraticstatic/chart-color-audit`, plugin path `plugin`, branch `main` |
| Validate | Must show no **Blocking** findings. The plugin has no hooks, scripts, package launchers, lockfile, or binaries beyond the PNG icon, so nothing should be held. The one item the portal reads that local validation does not is the root `.gitattributes` (`* text=auto eol=lf`); if validation stops with **Couldn't validate that repository**, that line is the first suspect |
| Listing details | Read from `plugin/.claude-plugin/plugin.json` and `plugin/README.md`; edit those and re-validate to change them |
| Data handling | Reads no personal data. Sends data only to its declared connector, the hosted endpoint above. Keeps nothing. Not aimed at people under 18 |
| Compliance | Contact email `micah@conscious-shell.com`; all four acknowledgments |
| Review and submit | **GitHub push webhook** (needs admin on the repository) |

After both are listed, pair the plugin with the connector in the portal so
people who have both see one set of tools.

Raise `version` in `plugin/.claude-plugin/plugin.json` with each release; the
directory serves a new plugin version only when it changes.

Connector escalations go to `mcp-review@anthropic.com`.
