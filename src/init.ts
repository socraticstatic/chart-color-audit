/**
 * `chart-color-audit init`: read a stylesheet, propose a config. The chart
 * variables are those whose names hold "chart" and end in a number, in
 * numeric order; the background is the first of --chart-bg, --background,
 * --bg. Nothing is written without --write, and --write never overwrites.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { isAbsolute, join, relative, sep } from "node:path";
import { readCssVars, type CssVars } from "./parsers/css.js";

export const DEFAULT_TOKEN_FILES = [
  "src/app.css",
  "app.css",
  "src/index.css",
  "src/app/globals.css",
  "app/globals.css",
  "src/styles.css",
  "src/styles/globals.css",
  "src/theme.css",
  "styles/globals.css",
];
const BACKGROUNDS = ["--chart-bg", "--background", "--bg"];
export const SCHEMA_REF = "./node_modules/chart-color-audit/chartaudit.schema.json";

export interface ProposedConfig {
  $schema: string;
  tokens: string;
  categorical: string[];
  background?: string;
}

export class InitError extends Error {}

/** Follow `var(--x)` until the variable that actually holds a value. */
function aliasRoot(name: string, vars: CssVars): string {
  const seen = new Set<string>();
  let cur = name;
  while (!seen.has(cur)) {
    seen.add(cur);
    const value = vars[cur];
    const target = value && /^var\(\s*(--[\w-]+)\s*\)$/.exec(value.trim())?.[1];
    if (!target || vars[target] === undefined) return cur;
    cur = target;
  }
  return cur;
}

function prefer(names: string[], vars: CssVars): string {
  const roots = new Set(names.map((name) => aliasRoot(name, vars)));
  const ranked = [...names].sort((a, b) => {
    const aRoot = roots.has(a) ? 0 : 1;
    const bRoot = roots.has(b) ? 0 : 1;
    if (aRoot !== bRoot) return aRoot - bRoot;
    const aAlias = a.startsWith("--color-") ? 1 : 0;
    const bAlias = b.startsWith("--color-") ? 1 : 0;
    if (aAlias !== bAlias) return aAlias - bAlias;
    return a.length - b.length;
  });
  return ranked[0]!;
}

/** The config `init` would write for this stylesheet. `tokens` is the path as the config will name it. */
export function proposeConfig(css: string, tokens: string): ProposedConfig {
  const { vars } = readCssVars(css);
  const chartVars = Object.keys(vars).filter((name) => /chart.*?\d+$/i.test(name));
  // `--color-chart-1: var(--chart-1)` is the same slot as `--chart-1`, not a second series.
  const groups = new Map<string, string[]>();
  for (const name of chartVars) {
    const root = aliasRoot(name, vars);
    groups.set(root, [...(groups.get(root) ?? []), name]);
  }
  const categorical = [...groups.values()]
    .map((names) => prefer(names, vars))
    .map((name) => ({ name, n: Number(/(\d+)$/.exec(name)?.[1] ?? "0") }))
    .sort((a, b) => a.n - b.n || a.name.localeCompare(b.name))
    .map((v) => v.name);
  if (categorical.length === 0) {
    throw new InitError(
      `${tokens}: no variable with "chart" in its name and a number at the end (like --chart-1) in its :root or @theme block. ` +
        `Write the config by hand; the README's "Gate your CI" section shows one.`
    );
  }
  const background = BACKGROUNDS.find((b) => Object.hasOwn(vars, b));
  return { $schema: SCHEMA_REF, tokens, categorical, ...(background ? { background } : {}) };
}

/** Run init in `cwd`. Returns the text to print; throws InitError for exit 2. */
export function runInit(args: { tokens?: string; write: boolean }, cwd: string): { stdout: string; stderr: string } {
  const abs = (p: string) => (isAbsolute(p) ? p : join(cwd, p));
  let file = args.tokens;
  if (file === undefined) {
    file = DEFAULT_TOKEN_FILES.find((f) => existsSync(abs(f)));
    if (file === undefined) {
      throw new InitError(`No stylesheet found. Looked for: ${DEFAULT_TOKEN_FILES.join(", ")}. Name one with --tokens <file>.`);
    }
  } else if (!existsSync(abs(file))) {
    throw new InitError(`--tokens: ${file} does not exist.`);
  }
  const tokens = relative(cwd, abs(file)).split(sep).join("/");
  const config = proposeConfig(readFileSync(abs(file), "utf8"), tokens);
  const json = JSON.stringify(config, null, 2) + "\n";
  const stderr = config.background
    ? ""
    : `note: none of ${BACKGROUNDS.join(", ")} is defined; add "background" to the config before you run it.\n`;
  if (!args.write) return { stdout: json, stderr };
  const target = join(cwd, "chartaudit.config.json");
  if (existsSync(target)) throw new InitError("chartaudit.config.json already exists. Nothing written.");
  writeFileSync(target, json, { flag: "wx" });
  return {
    stdout: `Wrote chartaudit.config.json: ${config.categorical.length} chart colors from ${tokens}.\nRun: npx chart-color-audit\n`,
    stderr,
  };
}
