/**
 * chartaudit.config.json, the CI path. Token references resolve in three
 * ways, checked in order:
 *   1. a path ("chart.categorical.1") the design-tokens JSON file declares
 *   2. a literal color ("#4E79A7", "hsl(210 40% 50%)")
 *   3. a CSS custom-property name ("--chart-cat-1") looked up in the tokens file
 */
import { readFileSync } from "node:fs";
import { dirname, join, resolve as resolvePath } from "node:path";
import { parseColor } from "./engine/color.js";
import type { ChartContext, FloorsMode, Floors, GrayInput, MarkKind } from "./engine/audit.js";
import { resolveModernColor, type Scheme } from "./engine/modern-color.js";
import { readCssVars, resolveCssValue, type CssVars } from "./parsers/css.js";
import { readSvgChart } from "./parsers/svg.js";
import { parseTokensJson, type TokenColors } from "./parsers/tokens.js";

export interface AuditConfig {
  /** Path to a .css or .json token file (relative to the config file). */
  tokens?: string;
  /**
   * A media query, as written after `@media` (for example
   * "(prefers-color-scheme: dark)"). `:root` and selector blocks inside that
   * `@media` are read on top of the plain ones. Usually set in a theme.
   */
  media?: string;
  /**
   * CSS selector whose block holds the variables. Default ":root". Any other
   * selector is read on top of ":root", as the cascade would apply it.
   */
  selector?: string;
  /** Categorical slots, in order. Literals, --var names, or dotted paths. Required unless a ramp is given. */
  categorical?: string[];
  /** A sequential ramp, in order. */
  sequential?: string[];
  /** A diverging ramp: one arm, the midpoint, the other arm. */
  diverging?: string[];
  /** Background the marks render on. Literal, --var name, or dotted path. */
  background: string;
  /** Optional semantic roles to check against the palette. */
  semantic?: Record<string, string>;
  /** Tokens rendered as UI text, audited at 4.5:1 (SC 1.4.3), not the 3:1 mark floor. */
  text?: Record<string, string>;
  mode?: FloorsMode;
  floors?: Partial<Floors>;
  /** advisory (default), or strict/print to hard-fail grayscale misses. */
  gray?: GrayInput;
  /** Mark kind, and whether a label or outline carries the series. */
  chart?: ChartContext;
  /** Gridline or axis color. */
  grid?: string;
  /** Label color drawn on the marks. */
  label?: string;
  /** Zero-based slots suggestions must not move. */
  locked?: number[];
  /** Which branch of light-dark() to resolve. Default follows media and selector. */
  scheme?: Scheme;
  /** An SVG chart. Fills (or strokes, when there are no fills) supply the series when categorical is omitted. */
  svg?: string;
}

export interface ResolvedConfig {
  colors: string[];
  sequential?: string[];
  diverging?: string[];
  background: string;
  semanticRoles?: Record<string, string>;
  textRoles?: Record<string, string>;
  mode?: FloorsMode;
  floors?: Partial<Floors>;
  gray?: GrayInput;
  chart?: ChartContext;
  grid?: string;
  label?: string;
  locked?: number[];
  scheme?: Scheme;
  /**
   * Things the reader passed over that a person should know, such as a
   * `:root` block inside `@media`, which applies only sometimes and is not
   * read.
   */
  notes?: string[];
  /** Where each reference was found, for annotations and SARIF. */
  sources?: Sources;
  /** The conditional blocks behind `notes`, one per note, in order. */
  skipped?: SkippedBlock[];
}

/** A block the reader passed over because an at-rule makes it conditional. */
export interface SkippedBlock {
  /** The tokens file as the config names it. */
  file: string;
  line: number;
  /** The selector the block belongs to (":root" or the config's selector). */
  selector: string;
  /** The enclosing at-rule, such as "@media (prefers-color-scheme: dark)". */
  atRule: string;
}

/** A place in a file: the path as the config names it, and a 1-based line. */
export interface SourceLocation {
  file: string;
  line: number;
}

/** Where every reference of a resolved config lives. */
export interface Sources {
  colors: SourceLocation[];
  sequential?: SourceLocation[];
  diverging?: SourceLocation[];
  background: SourceLocation;
  semantic: Record<string, SourceLocation>;
  text: Record<string, SourceLocation>;
  grid?: SourceLocation;
  label?: SourceLocation;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export const CONFIG_KEYS = [
  "tokens",
  "selector",
  "media",
  "categorical",
  "sequential",
  "diverging",
  "background",
  "semantic",
  "text",
  "mode",
  "floors",
  "gray",
  "chart",
  "grid",
  "label",
  "locked",
  "scheme",
  "svg",
];

const MARKS: readonly MarkKind[] = ["line", "point", "bar", "area"];

/** Dark when the caller says so, or when the theme is a dark media query or a `.dark` selector. */
export function schemeOf(config: { scheme?: Scheme; media?: string; selector?: string }): Scheme {
  if (config.scheme === "dark" || config.scheme === "light") return config.scheme;
  if (config.media && /prefers-color-scheme:\s*dark/.test(config.media)) return "dark";
  if (config.selector && /(^|\s)\.dark\b|\[data-theme=["']?dark/.test(config.selector)) return "dark";
  return "light";
}

function requireColorMap(value: unknown, key: string, configPath: string): void {
  if (value === undefined) return;
  if (!isRecord(value) || Object.values(value).some((v) => typeof v !== "string")) {
    throw new Error(`${configPath}: "${key}" must be an object of role name to color reference.`);
  }
}

export function validateConfig(raw: unknown, configPath: string): AuditConfig {
  if (!isRecord(raw)) throw new Error(`${configPath}: config must be a JSON object.`);
  // An unknown key is almost always a typo, and a typo in an optional key
  // would silently drop a check. "$schema" and other "$" keys are allowed.
  const unknown = Object.keys(raw).filter((k) => !CONFIG_KEYS.includes(k) && !k.startsWith("$"));
  if (unknown.length > 0) {
    throw new Error(
      `${configPath}: unknown key${unknown.length === 1 ? "" : "s"} ${unknown.map((k) => `"${k}"`).join(", ")}. ` +
        `Expected: ${CONFIG_KEYS.join(", ")}.`
    );
  }
  const c = raw as Partial<AuditConfig>;
  for (const key of ["categorical", "sequential", "diverging"] as const) {
    const v = c[key];
    if (v === undefined) continue;
    if (!Array.isArray(v) || v.length === 0) {
      throw new Error(`${configPath}: "${key}" must be a non-empty array of color references.`);
    }
    if (v.some((ref) => typeof ref !== "string" || ref.length === 0)) {
      throw new Error(`${configPath}: every "${key}" entry must be a color reference string.`);
    }
  }
  if (c.categorical === undefined && c.sequential === undefined && c.diverging === undefined && typeof c.svg !== "string") {
    throw new Error(`${configPath}: "categorical" must be a non-empty array of color references (or give "sequential", "diverging", or "svg").`);
  }
  if (typeof c.background !== "string" || c.background.length === 0) {
    throw new Error(`${configPath}: "background" (string) is required.`);
  }
  for (const key of ["tokens", "selector", "media", "grid", "label", "svg"] as const) {
    if (c[key] !== undefined && typeof c[key] !== "string") {
      throw new Error(`${configPath}: "${key}" must be a string.`);
    }
  }
  requireColorMap(c.semantic, "semantic", configPath);
  requireColorMap(c.text, "text", configPath);
  if (c.mode && !["perceptual", "redundant-encodings", "strict"].includes(c.mode)) {
    throw new Error(
      `${configPath}: "mode" must be perceptual, redundant-encodings, or strict (got "${String(c.mode)}").`
    );
  }
  if (c.gray !== undefined && !["advisory", "strict", "print"].includes(c.gray)) {
    throw new Error(`${configPath}: "gray" must be advisory, strict, or print (got ${JSON.stringify(c.gray)}).`);
  }
  if (c.scheme !== undefined && c.scheme !== "light" && c.scheme !== "dark") {
    throw new Error(`${configPath}: "scheme" must be light or dark (got ${JSON.stringify(c.scheme)}).`);
  }
  if (c.locked !== undefined && (!Array.isArray(c.locked) || c.locked.some((n) => !Number.isInteger(n) || n < 0))) {
    throw new Error(`${configPath}: "locked" must be an array of zero-based slot indexes.`);
  }
  if (c.chart !== undefined) {
    if (!isRecord(c.chart)) throw new Error(`${configPath}: "chart" must be an object.`);
    const marks = c.chart.marks;
    if (marks !== undefined && (typeof marks !== "string" || !MARKS.includes(marks as MarkKind))) {
      throw new Error(`${configPath}: "chart.marks" must be line, point, bar, or area.`);
    }
    for (const key of ["labeled", "outlined", "table", "adjacent"] as const) {
      if (c.chart[key] !== undefined && typeof c.chart[key] !== "boolean") {
        throw new Error(`${configPath}: "chart.${key}" must be a boolean.`);
      }
    }
  }
  return c as AuditConfig;
}

/** Load token file (if any) and resolve every reference to a color string. */
export function resolveConfig(
  config: AuditConfig,
  baseDir: string,
  configFile?: { path: string; text: string }
): ResolvedConfig {
  let cssVars: CssVars | null = null;
  let cssLines: Record<string, number> = {};
  const tokensPath = config.tokens ? join(dirname(configFile?.path ?? join(baseDir, "x")), config.tokens) : null;
  let tokenColors: TokenColors | null = null;
  const notes: string[] = [];
  const skipped: SkippedBlock[] = [];

  if (config.tokens) {
    const content = readFileSync(resolvePath(baseDir, config.tokens), "utf8");
    if (config.tokens.toLowerCase().endsWith(".json")) {
      tokenColors = parseTokensJson(content);
    } else {
      const selector = config.selector ?? ":root";
      const opts = config.media ? { media: config.media } : {};
      const reads = selector === ":root" ? [readCssVars(content, ":root", opts)] : [readCssVars(content, ":root", opts), readCssVars(content, selector, opts)];
      const sels = [":root", selector];
      cssVars = {};
      reads.forEach((r, n) => {
        cssVars = { ...cssVars, ...r.vars };
        cssLines = { ...cssLines, ...r.lines };
        for (const s of r.skipped) {
          skipped.push({ file: config.tokens!, line: s.line, selector: sels[n]!, atRule: s.atRule });
          notes.push(
            `${config.tokens}:${s.line}: a ${sels[n]} block inside ${s.atRule} was not read. Conditional blocks are skipped.`
          );
        }
      });
    }
  }

  const scheme = schemeOf(config);
  function finish(value: string, ref: string, what: string): string {
    const modern = resolveModernColor(value, scheme);
    if (!parseColor(modern, scheme)) {
      throw new Error(`${what}: "${ref}" resolved to "${modern}", which is not a color.`);
    }
    return modern;
  }
  function resolve(ref: string, what: string): string {
    // A token the config's own file declares wins over a CSS color of the
    // same name: "tan" in a tokens file means that token, not the color tan.
    const token = tokenColors?.[ref];
    if (token !== undefined) return finish(token, ref, what);
    if (ref.startsWith("--") || ref.includes("var(")) {
      const declared = ref.startsWith("--") ? cssVars?.[ref] : ref;
      if (declared === undefined) {
        throw new Error(
          `${what}: "${ref}" not found in ${config.tokens ?? "(no tokens file configured)"}${config.selector ? ` under ${config.selector}` : ""}.`
        );
      }
      try {
        return finish(resolveCssValue(declared, cssVars ?? {}, ref.startsWith("--") ? [ref] : []), ref, what);
      } catch (e) {
        throw new Error(`${what}: "${ref}": ${e instanceof Error ? e.message : String(e)}.`);
      }
    }
    if (parseColor(ref, scheme)) return finish(ref, ref, what);
    throw new Error(
      `${what}: "${ref}" is not a parseable color, a known CSS variable, or a token path.`
    );
  }

  let categorical = config.categorical;
  if (categorical === undefined && config.svg) {
    const extracted = readSvgChart(readFileSync(resolvePath(baseDir, config.svg), "utf8"));
    if (extracted.colors.length === 0) {
      throw new Error(`svg: no fills or strokes found in ${config.svg}.`);
    }
    categorical = extracted.colors;
  }

  return {
    colors: (categorical ?? []).map((ref, i) => resolve(ref, `categorical[${i}]`)),
    ...(config.sequential ? { sequential: config.sequential.map((ref, i) => resolve(ref, `sequential[${i}]`)) } : {}),
    ...(config.diverging ? { diverging: config.diverging.map((ref, i) => resolve(ref, `diverging[${i}]`)) } : {}),
    background: resolve(config.background, "background"),
    semanticRoles: config.semantic
      ? Object.fromEntries(
          Object.entries(config.semantic).map(([role, ref]) => [
            role,
            resolve(ref, `semantic.${role}`),
          ])
        )
      : undefined,
    textRoles: config.text
      ? Object.fromEntries(
          Object.entries(config.text).map(([role, ref]) => [role, resolve(ref, `text.${role}`)])
        )
      : undefined,
    mode: config.mode,
    floors: config.floors,
    ...(config.gray ? { gray: config.gray } : {}),
    ...(config.chart ? { chart: config.chart } : {}),
    ...(config.grid ? { grid: resolve(config.grid, "grid") } : {}),
    ...(config.label ? { label: resolve(config.label, "label") } : {}),
    ...(config.locked ? { locked: config.locked } : {}),
    scheme,
    ...(notes.length > 0 ? { notes, skipped } : {}),
    ...(configFile ? { sources: locate() } : {}),
  };

  /** A `--var` lives where the tokens file declared it; anything else, where the config names it. */
  function where(ref: string): SourceLocation {
    if (tokensPath && ref.startsWith("--") && cssLines[ref] !== undefined) {
      return { file: tokensPath, line: cssLines[ref]! };
    }
    const text = configFile!.text;
    const at = text.indexOf(JSON.stringify(ref));
    const line = at === -1 ? 1 : text.slice(0, at).split("\n").length;
    return { file: configFile!.path, line };
  }
  function locate(): Sources {
    const map = (m: Record<string, string> | undefined) =>
      Object.fromEntries(Object.entries(m ?? {}).map(([role, ref]) => [role, where(ref)]));
    return {
      colors: (config.categorical ?? []).map(where),
      ...(config.sequential ? { sequential: config.sequential.map(where) } : {}),
      ...(config.diverging ? { diverging: config.diverging.map(where) } : {}),
      background: where(config.background),
      semantic: map(config.semantic),
      text: map(config.text),
      ...(config.grid ? { grid: where(config.grid) } : {}),
      ...(config.label ? { label: where(config.label) } : {}),
    };
  }
}

/** One audit to run: the whole config, or one of its themes. */
export interface ThemeConfig {
  /** Theme name, or null for a config with no "themes". */
  name: string | null;
  config: ResolvedConfig;
  /** The theme's settings before resolution: the base config with its overrides applied. */
  settings: AuditConfig;
}

const MERGED_MAPS = ["semantic", "text", "floors", "chart"] as const;

/**
 * Load a config that may declare "themes": an object of theme name to
 * overrides of any top-level key. Each theme is the top-level config with its
 * overrides applied ("semantic", "text" and "floors" merge key by key; every
 * other key is replaced), then validated and resolved on its own. A config
 * with no "themes" yields a single entry named null.
 */
export function loadThemes(configPath: string): ThemeConfig[] {
  const text = readFileSync(configPath, "utf8");
  const raw: unknown = JSON.parse(text);
  const baseDir = dirname(configPath);
  const file = { path: configPath, text };
  if (!isRecord(raw) || raw.themes === undefined) {
    const settings = validateConfig(raw, configPath);
    return [{ name: null, config: resolveConfig(settings, baseDir, file), settings }];
  }
  const { themes, ...base } = raw;
  if (!isRecord(themes) || Object.keys(themes).length === 0) {
    throw new Error(`${configPath}: "themes" must be a non-empty object of theme name to overrides.`);
  }
  return Object.entries(themes).map(([name, override]) => {
    const where = `${configPath}, theme "${name}"`;
    if (!isRecord(override)) throw new Error(`${where}: must be an object of overrides.`);
    if ("themes" in override) throw new Error(`${where}: a theme cannot declare "themes".`);
    const merged: Record<string, unknown> = { ...base, ...override };
    for (const key of MERGED_MAPS) {
      const b = base[key];
      const o = override[key];
      if (isRecord(b) && isRecord(o)) merged[key] = { ...b, ...o };
    }
    const config = validateConfig(merged, where);
    try {
      return { name, config: resolveConfig(config, baseDir, file), settings: config };
    } catch (e) {
      throw new Error(`theme "${name}": ${e instanceof Error ? e.message : String(e)}`);
    }
  });
}

/** Load a config with no themes. For one that has them, use `loadThemes`. */
export function loadConfig(configPath: string): ResolvedConfig {
  const raw: unknown = JSON.parse(readFileSync(configPath, "utf8"));
  if (isRecord(raw) && raw.themes !== undefined) {
    throw new Error(`${configPath}: this config declares "themes". Load it with loadThemes.`);
  }
  const config = validateConfig(raw, configPath);
  return resolveConfig(config, dirname(configPath));
}
