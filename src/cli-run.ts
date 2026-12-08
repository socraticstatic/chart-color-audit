/**
 * The CLI's logic, apart from the process: argv and an io object in, an exit
 * code out. Exit codes: 0 = all floors clear, 1 = audit failed, 2 = usage or
 * input error.
 */
import { existsSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { audit, type AuditResult, type FloorsMode } from "./engine/audit.js";
import { auditConfigFile, type ThemedAuditResult } from "./run.js";
import { splitColors } from "./split.js";
import { HELP } from "./help.js";
import { renderText } from "./report/text.js";
import { renderMarkdown } from "./report/markdown.js";
import { renderGithub } from "./report/github.js";
import { renderSarif } from "./report/sarif.js";
import { InitError, runInit } from "./init.js";

export interface CliIo {
  stdout: (s: string) => void;
  stderr: (s: string) => void;
  /** Whether stdout is a terminal. */
  isTTY: boolean;
  env: Record<string, string | undefined>;
  cwd: string;
}

export const FORMATS = ["text", "json", "markdown", "sarif", "github"] as const;
export type Format = (typeof FORMATS)[number];

interface Args {
  colors?: string;
  bg?: string;
  mode?: string;
  config?: string;
  format?: Format;
  reports: { format: Format; path: string }[];
  color?: boolean;
  help: boolean;
  version: boolean;
  mcp: boolean;
}

class UsageError extends Error {}

function isFormat(s: string): s is Format {
  return (FORMATS as readonly string[]).includes(s);
}

function parseArgs(argv: string[]): Args {
  const args: Args = { reports: [], help: false, version: false, mcp: false };
  const value = (i: number, flag: string): string => {
    const v = argv[i];
    if (v === undefined || v === "") throw new UsageError(`${flag} needs a value.`);
    return v;
  };
  const setFormat = (f: string) => {
    if (!isFormat(f)) throw new UsageError(`--format must be one of ${FORMATS.join(", ")} (got "${f}").`);
    if (args.format !== undefined && args.format !== f) throw new UsageError(`Two formats given: ${args.format} and ${f}.`);
    args.format = f;
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    switch (a) {
      case "mcp": args.mcp = true; break;
      case "--colors": args.colors = value(++i, a); break;
      case "--bg": case "--background": args.bg = value(++i, a); break;
      case "--mode": args.mode = value(++i, a); break;
      case "--config": args.config = value(++i, a); break;
      case "--json": setFormat("json"); break;
      case "--format": setFormat(value(++i, a)); break;
      case "--report": {
        const spec = value(++i, a);
        const eq = spec.indexOf("=");
        const format = eq < 0 ? spec : spec.slice(0, eq);
        const path = eq < 0 ? "" : spec.slice(eq + 1);
        if (!isFormat(format) || path === "") {
          throw new UsageError(`--report takes <format>=<path>, format one of ${FORMATS.join(", ")}, path - for stdout (got "${spec}").`);
        }
        args.reports.push({ format, path });
        break;
      }
      case "--color": args.color = true; break;
      case "--no-color": args.color = false; break;
      case "--help": case "-h": args.help = true; break;
      case "--version": case "-v": args.version = true; break;
      default:
        throw new UsageError(`Unknown argument: ${a}`);
    }
  }
  return args;
}

/** Color for the text report: the flag, else FORCE_COLOR, else a TTY without NO_COLOR. */
function wantColor(args: Args, io: CliIo): boolean {
  if (args.color !== undefined) return args.color;
  const force = io.env.FORCE_COLOR;
  if (force !== undefined && force !== "" && force !== "0" && force !== "false") return true;
  const no = io.env.NO_COLOR;
  if (no !== undefined && no !== "") return false;
  return io.isTTY;
}

function version(): string {
  const require = createRequire(import.meta.url);
  return (require("../package.json") as { version: string }).version;
}

/**
 * What annotation and SARIF paths are relative to: the checkout on GitHub
 * Actions (so a run in a subdirectory still points at the right file), the
 * working directory anywhere else.
 */
function repoRoot(io: CliIo): string {
  const ws = io.env.GITHUB_WORKSPACE;
  return ws !== undefined && ws !== "" ? ws : io.cwd;
}

function render(
  result: AuditResult | ThemedAuditResult,
  format: Format,
  io: CliIo,
  color: boolean
): string {
  switch (format) {
    case "text": return renderText(result, { color });
    case "json": return JSON.stringify(result, null, 2) + "\n";
    case "markdown": return renderMarkdown(result);
    case "github": return renderGithub(result, repoRoot(io));
    case "sarif": return renderSarif(result, repoRoot(io), version());
  }
}

function parseInitArgs(argv: string[]): { tokens?: string; write: boolean } {
  const args: { tokens?: string; write: boolean } = { write: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === "--write") args.write = true;
    else if (a === "--tokens") {
      const v = argv[++i];
      if (v === undefined || v === "") throw new UsageError("--tokens needs a value.");
      args.tokens = v;
    } else throw new UsageError(`Unknown argument to init: ${a}`);
  }
  return args;
}

export async function runCli(argv: string[], io: CliIo): Promise<number> {
  try {
    if (argv[0] === "init") {
      const r = runInit(parseInitArgs(argv.slice(1)), io.cwd);
      if (r.stderr) io.stderr(r.stderr);
      io.stdout(r.stdout);
      return 0;
    }
    const args = parseArgs(argv);
    if (args.help) { io.stdout(HELP + "\n"); return 0; }
    if (args.version) { io.stdout(version() + "\n"); return 0; }
    if (args.mcp) {
      const { startMcpServer } = await import("./mcp.js");
      await startMcpServer();
      return 0;
    }

    let result: AuditResult | ThemedAuditResult;
    if (args.colors) {
      if (!args.bg) throw new UsageError("--colors requires --bg <background color>.");
      result = audit({ colors: splitColors(args.colors), background: args.bg, mode: args.mode as FloorsMode | undefined });
    } else {
      const path = args.config ?? "chartaudit.config.json";
      if (!existsSync(path)) {
        io.stderr(
          `No ${path} found and no --colors given.\n` +
            `Try the zero-config path:\n` +
            `  chart-color-audit --colors "#4E79A7,#F28E2B,#E15759" --bg "#fff"\n` +
            `Or write a config from your CSS: chart-color-audit init\n`
        );
        return 2;
      }
      result = auditConfigFile(path, args.mode as FloorsMode | undefined, (note) => io.stderr(`note: ${note}\n`));
    }

    // Reports go where they are sent. Stdout gets --format (text by default),
    // unless reports were asked for and no --format was named.
    const color = wantColor(args, io);
    const toStdout = args.reports.filter((r) => r.path === "-").map((r) => r.format);
    if (args.format !== undefined || args.reports.length === 0) toStdout.unshift(args.format ?? "text");
    for (const r of args.reports) {
      if (r.path !== "-") writeFileSync(r.path, render(result, r.format, io, false));
    }
    for (const f of toStdout) io.stdout(render(result, f, io, color));
    return result.verdict === "pass" ? 0 : 1;
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    if (e instanceof InitError) { io.stderr(message + "\n"); return 2; }
    io.stderr(message + (e instanceof UsageError ? "\nRun with --help for usage." : "") + "\n");
    return 2;
  }
}
