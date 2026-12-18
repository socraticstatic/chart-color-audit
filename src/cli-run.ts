/**
 * The CLI's logic, apart from the process: argv and an io object in, an exit
 * code out. Exit codes: 0 = pass, or warnings when they should not fail
 * the build. 1 = hard failure. 2 = usage or input error. 3 = warnings
 * only, and only when `--fail-on warn` was asked for.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { audit, type AuditResult, type ChartContext, type FloorsMode, type GrayInput, type MarkKind } from "./engine/audit.js";
import { readSvgChart } from "./parsers/svg.js";
import { auditConfigFile, type ThemedAuditResult } from "./run.js";
import { splitColors } from "./split.js";
import { HELP } from "./help.js";
import { renderText } from "./report/text.js";
import { renderMarkdown } from "./report/markdown.js";
import { renderGithub } from "./report/github.js";
import { renderSarif } from "./report/sarif.js";
import { renderStrip } from "./report/strip.js";
import { InitError, runInit } from "./init.js";

export interface CliIo {
  stdout: (s: string) => void;
  stderr: (s: string) => void;
  /** Whether stdout is a terminal. */
  isTTY: boolean;
  env: Record<string, string | undefined>;
  cwd: string;
}

export const FORMATS = ["text", "json", "markdown", "sarif", "github", "svg"] as const;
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
  gray?: string;
  marks?: string;
  labeled: boolean;
  outlined: boolean;
  table: boolean;
  adjacent: boolean;
  grid?: string;
  label?: string;
  svg?: string;
  locked?: string;
  scheme?: string;
  failOn?: string;
}

class UsageError extends Error {}

function isFormat(s: string): s is Format {
  return (FORMATS as readonly string[]).includes(s);
}

function parseArgs(argv: string[]): Args {
  const args: Args = { reports: [], help: false, version: false, mcp: false, labeled: false, outlined: false, table: false, adjacent: false };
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
      case "--gray": args.gray = value(++i, a); break;
      case "--marks": args.marks = value(++i, a); break;
      case "--labeled": args.labeled = true; break;
      case "--outlined": args.outlined = true; break;
      case "--table": args.table = true; break;
      case "--adjacent": args.adjacent = true; break;
      case "--grid": args.grid = value(++i, a); break;
      case "--label": args.label = value(++i, a); break;
      case "--svg": args.svg = value(++i, a); break;
      case "--locked": args.locked = value(++i, a); break;
      case "--scheme": args.scheme = value(++i, a); break;
      case "--fail-on": args.failOn = value(++i, a); break;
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
    case "svg": return renderStrip(result);
  }
}

function exitFor(verdict: "pass" | "warn" | "fail", failOn: "fail" | "warn"): number {
  if (verdict === "fail") return 1;
  if (verdict === "warn" && failOn === "warn") return 3;
  return 0;
}

function failOnOf(value: string | undefined): "fail" | "warn" {
  if (value === undefined || value === "fail") return "fail";
  if (value === "warn") return "warn";
  throw new UsageError(`--fail-on must be fail or warn (got "${value}").`);
}

const MARKS: readonly MarkKind[] = ["line", "point", "bar", "area"];

function chartOf(args: Args): ChartContext | undefined {
  if (!args.marks && !args.labeled && !args.outlined && !args.table && !args.adjacent) return undefined;
  if (args.marks !== undefined && !MARKS.includes(args.marks as MarkKind)) {
    throw new UsageError(`--marks must be line, point, bar, or area (got "${args.marks}").`);
  }
  return {
    ...(args.marks ? { marks: args.marks as MarkKind } : {}),
    ...(args.labeled ? { labeled: true } : {}),
    ...(args.outlined ? { outlined: true } : {}),
    ...(args.table ? { table: true } : {}),
    ...(args.adjacent ? { adjacent: true } : {}),
  };
}

function lockedOf(value: string | undefined): number[] | undefined {
  if (value === undefined) return undefined;
  const slots = value.split(",").map((s) => s.trim()).filter((s) => s !== "");
  if (slots.some((s) => !/^[1-9]\d*$/.test(s))) {
    throw new UsageError(`--locked takes 1-based slot numbers, comma-separated (got "${value}").`);
  }
  return slots.map((s) => Number(s) - 1);
}

function grayOf(value: string | undefined): GrayInput | undefined {
  if (value === undefined) return undefined;
  if (value === "advisory" || value === "strict" || value === "print") return value;
  throw new UsageError(`--gray must be advisory, strict, or print (got "${value}").`);
}

function schemeOfArg(value: string | undefined): "light" | "dark" | undefined {
  if (value === undefined) return undefined;
  if (value === "light" || value === "dark") return value;
  throw new UsageError(`--scheme must be light or dark (got "${value}").`);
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
    const extras = args.gray || args.marks || args.labeled || args.outlined || args.table || args.adjacent || args.grid || args.label || args.locked || args.scheme;
    if (args.colors || args.svg) {
      let colors = args.colors ? splitColors(args.colors) : [];
      let background = args.bg;
      if (args.svg) {
        if (!existsSync(args.svg)) throw new UsageError(`--svg: ${args.svg} does not exist.`);
        const extracted = readSvgChart(readFileSync(args.svg, "utf8"));
        if (!args.colors) {
          if (extracted.colors.length === 0) throw new UsageError(`--svg: no fills or strokes found in ${args.svg}.`);
          colors = extracted.colors;
        }
        background = background ?? extracted.background;
      }
      if (!background) throw new UsageError("--colors and --svg need --bg, unless the SVG declares a background.");
      result = audit({
        colors,
        background,
        mode: args.mode as FloorsMode | undefined,
        gray: grayOf(args.gray),
        chart: chartOf(args),
        grid: args.grid,
        label: args.label,
        locked: lockedOf(args.locked),
        scheme: schemeOfArg(args.scheme),
      });
    } else if (extras) {
      throw new UsageError("--gray, --marks, --labeled, --outlined, --table, --adjacent, --grid, --label, --locked and --scheme apply to --colors or --svg. Set them in the config for a config run.");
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
    return exitFor(result.verdict, failOnOf(args.failOn));
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    if (e instanceof InitError) { io.stderr(message + "\n"); return 2; }
    io.stderr(message + (e instanceof UsageError ? "\nRun with --help for usage." : "") + "\n");
    return 2;
  }
}
