# Security

## Supported versions

| version | supported |
|---|---|
| 3.x | yes |
| < 3.0 | no; upgrade to 3.x |

The `audit_palette` tool on the hosted MCP endpoint
(`chart-color-mcp.vercel.app`) runs this engine and is covered by this policy.

## Reporting a vulnerability

Report it privately on GitHub:
**[Report a vulnerability](https://github.com/socraticstatic/chart-color-audit/security/advisories/new)**
(the Security tab, then "Report a vulnerability"). Only the maintainer sees
it. If you cannot use GitHub, email **micah@conscious-shell.com** with
"chart-color-audit security" in the subject. Please do not open a public
issue for a vulnerability.

Say what you found, the version, and how to reproduce it. A confirmed
issue gets a patch release and a line in the CHANGELOG.

## Scope

The package reads the files a config names and writes only the reports
and config you ask it for. It makes no network calls, runs no code from its
input, and its MCP server speaks only over stdio. Reports about those boundaries are the most useful.
