# Privacy policy

Effective 2026-12-18. Covers chart-color-audit in every form: the npm
package, the CLI, the GitHub Action, the local MCP server, the Claude
plugin, and the hosted MCP endpoint at `https://audit.conscious-shell.com/mcp`.

## Data collection

The npm package, CLI, Action, and local MCP server run on your own machine
or runner. They make no network requests and send nothing anywhere.

The hosted endpoint receives what a client sends to the `audit_palette`
tool: color values, a background color, and optional settings such as
role names and floors. It needs no account, sets no cookies, and asks for
no personal information. Do not put personal information in tool arguments;
nothing in the tool needs it.

## Usage and storage

Each request is audited in memory and answered in the same response. The
service keeps no database, writes no request bodies to disk or logs, and
holds no state between requests.

## Third-party sharing

The hosted endpoint runs on Cloudflare Workers. Cloudflare processes
request metadata (such as IP address, time, and response status) to
operate and protect its network, under the
[Cloudflare Privacy Policy](https://www.cloudflare.com/privacypolicy/).
Aggregate request counts and error rates are visible to the maintainer in
Cloudflare's dashboard. Nothing is sold or shared with anyone else.

When you use the endpoint through Claude, Anthropic's own terms and privacy
policy govern your conversation; this service sees only the tool call.

## Data retention

Request bodies are not retained. Request metadata is retained by Cloudflare
under its own policy.

## Contact

Open an issue at
[github.com/socraticstatic/chart-color-audit/issues](https://github.com/socraticstatic/chart-color-audit/issues)
or email micah@conscious-shell.com. Security reports: see
[SECURITY.md](../SECURITY.md).
