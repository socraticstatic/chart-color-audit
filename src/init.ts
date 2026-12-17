/**
 * `chart-color-audit init`: read a stylesheet, propose a config. The chart
 * variables are those whose names hold "chart" and end in a number, in
 * numeric order; the background is the first of --chart-bg, --background,
 * --bg. Nothing is written without --write, and --write never overwrites.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { isAbsolute, join, relative, sep } from "node:path";
import { readCssVars } from "./parsers/css.js";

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

/** The config `init` would write for this stylesheet. `tokens` is the path as the config will name it. */
export function proposeConfig(css: string, tokens: string): ProposedConfig {
  const { vars } = readCssVars(css);
  const names = Object.keys(vars);
  const categorical = names
    .map((name) => ({ name, n: /chart.*?(\d+)$/i.exec(name)?.[1] }))
    .filter((v): v is { name: string; n: string } => v.n !== undefined)
    .sort((a, b) => Number(a.n) - Number(b.n))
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
