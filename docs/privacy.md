# Privacy policy

Effective 2026-12-26. Covers chart-color-audit in every form: the npm
package, the CLI, the GitHub Action, the local MCP server, the Claude
plugin, and the hosted MCP endpoint at `https://chart-color-mcp.vercel.app/mcp`.

## Data collection

The npm package, CLI, Action, and local MCP server run on your own machine
or runner. They make no network requests and send nothing anywhere.

The hosted endpoint receives what a client sends to its tools
(`audit_palette`, `solve_palette`, `simulate_palette`, and `build_ramp`):
color values, a background color, and optional settings such as a slot
count, role names, and floors. It needs no account, sets no cookies, and asks for
no personal information. Do not put personal information in tool arguments;
nothing in the tool needs it.

## Usage and storage

Each request is processed in memory and answered in the same response. The
service writes no request bodies to disk, logs, or a database, and holds no
state between requests.

The hosted endpoint keeps an anonymous count of tool calls, so the
maintainer can tell whether it is used. Each call to a tool adds one record:
the tool's name (such as `audit_palette`) and the time. The record holds no
colors or other arguments, no IP address, no client or user identifier, and
nothing that links one call to another.

## Third-party sharing

The hosted endpoint runs on Vercel. Vercel processes request metadata
(such as IP address, time, and response status) to operate and protect its
platform, under the
[Vercel Privacy Policy](https://vercel.com/legal/privacy-policy).
Aggregate request counts and error rates are visible to the maintainer in
Vercel's dashboard.

The tool-call count is stored in a database hosted by Supabase, under the
[Supabase Privacy Policy](https://supabase.com/privacy). Nothing is sold or shared with anyone else.

When you use the endpoint through Claude, Anthropic's own terms and privacy
policy govern your conversation; this service sees only the tool call, never the conversation, Claude's
memory, or your files.

## Data retention

Request bodies are not retained. Request metadata is retained by Vercel
under its own policy. Tool-call counts have no fixed deletion date; they
contain nothing about the caller.

## Contact

Open an issue at
[github.com/socraticstatic/chart-color-audit/issues](https://github.com/socraticstatic/chart-color-audit/issues)
or email micah@conscious-shell.com. Security reports: see
[SECURITY.md](../SECURITY.md).
