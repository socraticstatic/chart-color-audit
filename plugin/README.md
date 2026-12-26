# Chart Color Audit plugin

Checks chart and data-visualization colors for accessibility while you work
with Claude. Give Claude a palette and a background and it measures whether
every series stays distinguishable under normal vision, deuteranopia,
protanopia, and tritanopia, and whether each mark clears the WCAG 2.2 3:1
non-text contrast floor. It reports a pass, warn, or fail verdict with the
measured numbers, and proposes nearby colors when a slot fails.

## Install

In Claude Code:

```
/plugin install chart-color-audit --marketplace socraticstatic/chart-color-audit
```

On claude.ai or in Cowork, add `socraticstatic/chart-color-audit` as a
marketplace under Customize, Plugins, then install Chart Color Audit.

## What it contains

- **Skill `chart-palette-audit`**: teaches Claude when to run the audit, what chart context to pass (labeled or outlined marks, semantic roles, ramps), how to read the verdict, and how to verify a fix by auditing again.
- **MCP server `chart-color-system`**: the hosted endpoint at `https://chart-color-mcp.vercel.app/mcp`, the same server behind the [Chart Color System](https://socraticstatic.github.io/Visualizations/) site. Its `audit_palette` tool runs this package's engine, and it also offers read-only tools to solve, simulate, and ramp palettes.

## What it sends

When Claude calls one of the server's tools (`audit_palette`,
`solve_palette`, `simulate_palette`, or `build_ramp`), the tool arguments
(color values, a background color, and optional settings) go to the hosted
endpoint over HTTPS. Nothing else from the conversation is sent. The
endpoint computes the answer in memory and keeps no request bodies; Vercel,
which hosts it, processes request metadata such as IP address and time. The
endpoint also keeps an anonymous count of tool calls (the tool's name and the
time, nothing about you or your colors), stored with Supabase. It needs no account and no credentials. The plugin runs no local code, hooks,
or scripts. See the [privacy policy](https://github.com/socraticstatic/chart-color-audit/blob/main/docs/privacy.md).

## Running it locally instead

The same engine runs offline as a local MCP server, with a second tool,
`audit_tokens`, that reads palettes from CSS or design-token files:

```bash
claude mcp add chart-color-audit -- npx chart-color-audit@3.2.1 mcp
```

## Method

Color vision deficiency simulation is pinned to Machado, Oliveira and
Fernandes (2009) for deuteranopia and protanopia and Brettel, Viénot and
Mollon (1997) for tritanopia. Separation is OKLab ΔE; contrast is WCAG 2.2
relative luminance. Full method, floors, and the CLI and GitHub Action are
in the [project README](https://github.com/socraticstatic/chart-color-audit#readme).

## License

MIT. Source and issues:
[github.com/socraticstatic/chart-color-audit](https://github.com/socraticstatic/chart-color-audit).
