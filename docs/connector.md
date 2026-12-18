# Hosted connector and Claude plugin

chart-color-audit reaches Claude in three ways. Each runs the same engine.

| Face | Where it runs | Tools | Reaches |
|---|---|---|---|
| Local MCP server (`npx chart-color-audit mcp`) | The user's machine, over stdio | `audit_palette`, `audit_tokens` | Claude Code, Cowork on the user's computer, any MCP client that starts a process |
| Hosted MCP endpoint (`https://audit.conscious-shell.com/mcp`) | Cloudflare Workers, Streamable HTTP | `audit_palette` | Claude on the web, desktop, and mobile, plus everything above |
| Claude plugin (`plugin/`) | Claude's plugin system | A skill, plus the hosted endpoint | Claude chat, Cowork, and Claude Code from one install |

`audit_tokens` is local only: it reads a config file from disk, which a
hosted server can't see.

## Using the hosted endpoint

Add it to Claude as a custom connector (Settings, Connectors, Add custom
connector) with the URL `https://audit.conscious-shell.com/mcp`. No sign-in.

In Claude Code:

```bash
claude mcp add --transport http chart-color-audit https://audit.conscious-shell.com/mcp
```

## How the endpoint behaves

- **Stateless.** Each POST builds a fresh server, answers with JSON, and keeps nothing. There are no sessions and no server-initiated streams, so `GET /mcp` answers 405.
- **No authentication.** The tool computes on the colors it is given and touches no account or user data.
- **Limits.** Request bodies over 32 KiB are refused with 413. `colors`, `sequential`, and `diverging` accept at most 64 entries each.
- **CORS** is open (`*`) so browser-based MCP inspectors can call it. No credentials are involved.
- `GET /` describes the service: version, tool list, and links to this page and the privacy policy.

Source: [`src/remote.ts`](../src/remote.ts) (Web standard `Request` and
`Response`, so it runs on Workers, Deno, Bun, or Node 18+) and
[`src/worker.ts`](../src/worker.ts) (the Workers entry).
[Privacy policy](privacy.md).

## Deploying (maintainer)

```bash
npx wrangler@4 login
npx wrangler@4 deploy            # reads wrangler.toml at the repo root
```

The first deploy serves at `https://chart-color-audit.<account>.workers.dev`.
To serve at `audit.conscious-shell.com`, put the `conscious-shell.com` zone
on Cloudflare and uncomment the `routes` line in `wrangler.toml`. Until that
domain answers, the plugin's `.mcp.json` points at an address that doesn't
resolve, so deploy before the plugin is published.

Check it:

```bash
curl -s https://audit.conscious-shell.com/
npx @modelcontextprotocol/inspector   # Streamable HTTP, URL .../mcp
```

Redeploy on each release so the hosted engine matches the npm version; the
`GET /` response shows which version is live.

## Submitting to Claude's directory (maintainer)

Both submissions start at [claude.ai/directory/manage](https://claude.ai/directory/manage),
**Submit new**, from a paid personal plan.

**1. MCP connector** (submit first)

- Connection: `https://audit.conscious-shell.com/mcp`
- Tools sync from the server: one tool, `audit_palette`, titled and annotated read-only.
- Listing: name *Chart Color Audit*; documentation URL is this page; privacy policy is [docs/privacy.md](privacy.md); support is the GitHub issues page; icon is `plugin/.claude-plugin/icon.png`.
- Authentication: none.
- Data handling: your own API, no health data, no sponsored content.
- Test & launch: no account needed. Reviewers can call `audit_palette` with `{"colors": ["#ff0000", "#00ff00"], "background": "#ffffff"}` (expect `fail`) and `{"colors": ["#2456A4", "#B03A2E"], "background": "#ffffff"}` (expect `pass`).

**2. Plugin bundle**

- Repository `socraticstatic/chart-color-audit`, plugin folder `plugin`.
- Select **Validate**; it reads the manifest, README, license, and `.mcp.json`. The plugin has no scripts, hooks, or package launchers.
- After both are listed, pair the plugin with the connector in the portal so users who have both see one set of tools.

Raise `version` in `plugin/.claude-plugin/plugin.json` with each release; the
directory serves a new plugin version only when it changes.
