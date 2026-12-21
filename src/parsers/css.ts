/**
 * CSS custom-property reader. Extracts `--name: value` declarations from the
 * blocks matching a selector (default `:root`), skipping blocks that apply
 * only conditionally (`@media`, `@supports`, `@container`).
 *
 * Values come in two shapes in the wild: standard color strings culori can
 * parse directly (#hex, hsl(...), rgb(...)), and raw shadcn-style HSL
 * triples ("222 47% 6%"). parseColor handles both.
 */

export interface CssVars {
  /** Variable name (including leading --) → raw declared value. */
  [name: string]: string;
}

/** What `readCssVars` found for one selector. */
export interface CssVarRead {
  /** Variable name to raw declared value, the last declaration winning. */
  vars: CssVars;
  /** Variable name to the 1-based line of the declaration that won. */
  lines: Record<string, number>;
  /** Blocks for the selector that were not read because a conditional at-rule encloses them. */
  skipped: { atRule: string; line: number }[];
}

interface Frame {
  /** Collapsed prelude: a selector list, or "@name ..." for an at-rule. */
  prelude: string;
  atRule: string | null;
  line: number;
  /** Declarations are collected from this frame. */
  reading: boolean;
}

const collapse = (s: string) => s.replace(/\s+/g, " ").trim();

/** The at-rule text a theme's `media` makes readable, as `skipped` spells it. */
export function mediaAtRule(media: string): string {
  return collapse(`@media ${media}`);
}

/**
 * Read the custom properties of every block whose selector list contains
 * `selector`. A character scanner, not a regex: braces and semicolons inside
 * strings, `url()` and comments do not count, and nesting is tracked.
 *
 * Read: blocks at the top level or inside `@layer` (layers apply always),
 * and inside `@media <options.media>` when a theme names that query.
 * Not read: blocks inside any other at-rule (`@media`, `@supports`,
 * `@container`, ...), which apply only sometimes; each is listed in
 * `skipped`. Rules nested inside a rule are not the selector and are ignored.
 * Later blocks override earlier ones, as the cascade does for equal
 * specificity.
 */
export function readCssVars(
  css: string,
  selector = ":root",
  options: { media?: string } = {}
): CssVarRead {
  const want = collapse(selector);
  // A theme that names a media query reads the blocks inside that @media.
  const media = options.media ? mediaAtRule(options.media) : null;
  // @layer always applies. @theme is Tailwind v4's token block: its
  // declarations are global, not nested in :root, and they are read too.
  const transparent = (atRule: string) => /^@layer\b/.test(atRule) || atRule === media;
  const themeBlock = (atRule: string | null) => atRule !== null && /^@theme\b/.test(atRule);
  const vars: CssVars = {};
  const lines: Record<string, number> = {};
  const skipped: CssVarRead["skipped"] = [];
  const stack: Frame[] = [];

  let line = 1;
  let text = ""; // current prelude or declaration, comments removed
  let textLine = 0; // line where `text` started (first non-space)
  let parens = 0;

  const top = () => stack[stack.length - 1];
  const push = (ch: string) => {
    if (textLine === 0 && !/\s/.test(ch)) textLine = line;
    text += ch;
  };
  const reset = () => {
    text = "";
    textLine = 0;
  };
  const declare = () => {
    const frame = top();
    if (frame?.reading) {
      const m = /^(--[\w-]+)\s*:([\s\S]*)$/.exec(text.trim());
      if (m) {
        const value = (m[2] ?? "").replace(/!\s*important\s*$/i, "").trim();
        if (value) {
          vars[m[1]!] = value;
          lines[m[1]!] = textLine;
        }
      }
    }
    reset();
  };

  for (let i = 0; i < css.length; i++) {
    const ch = css[i]!;
    if (ch === "/" && css[i + 1] === "*") {
      const end = css.indexOf("*/", i + 2);
      const stop = end === -1 ? css.length : end + 2;
      for (let k = i; k < stop; k++) if (css[k] === "\n") line++;
      i = stop - 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      let k = i + 1;
      while (k < css.length && css[k] !== ch) {
        if (css[k] === "\\") k++;
        k++;
      }
      const str = css.slice(i, k + 1);
      for (const c of str) push(c);
      for (const c of str) if (c === "\n") line++;
      i = k;
      continue;
    }
    if (ch === "\n") line++;
    if (ch === "(") parens++;
    else if (ch === ")") parens = Math.max(0, parens - 1);
    else if (parens === 0 && ch === ";") {
      declare();
      continue;
    } else if (parens === 0 && ch === "{") {
      const prelude = collapse(text);
      const atRule = prelude.startsWith("@") ? prelude : null;
      const inRule = stack.some((f) => f.atRule === null);
      const conditional = stack.find((f) => f.atRule !== null && !transparent(f.atRule));
      const matches =
        atRule === null && !inRule && prelude.split(",").map(collapse).includes(want);
      const readingTheme = themeBlock(atRule) && !inRule;
      if ((matches || readingTheme) && conditional) skipped.push({ atRule: conditional.atRule!, line: textLine || line });
      stack.push({ prelude, atRule, line: textLine || line, reading: (matches || readingTheme) && !conditional });
      reset();
      continue;
    } else if (parens === 0 && ch === "}") {
      declare();
      stack.pop();
      continue;
    }
    push(ch);
  }
  return { vars, lines, skipped };
}

/** The custom properties `readCssVars` finds for `selector`. */
export function parseCssVars(css: string, selector = ":root"): CssVars {
  return readCssVars(css, selector).vars;
}

// var(--name) or var(--name, fallback). The fallback may hold one level of
// parentheses, which covers a color function or a nested var().
const VAR_RE = /var\(\s*(--[\w-]+)\s*(?:,\s*([^()]*(?:\([^()]*\)[^()]*)*))?\)/;

/**
 * Replace every `var()` in a value with what it points at, following chains
 * (`--chart-1: var(--blue)`) and the shadcn form (`hsl(var(--primary))`).
 * An undeclared variable uses its fallback when it has one. Throws on an
 * undeclared variable with no fallback, and on a circular reference.
 */
export function resolveCssValue(value: string, vars: CssVars, seen: string[] = []): string {
  let out = value;
  for (let guard = 0; guard < 100; guard++) {
    const m = VAR_RE.exec(out);
    if (!m) return out;
    const name = m[1] ?? "";
    if (seen.includes(name)) {
      throw new Error(`circular var() reference: ${[...seen, name].join(" -> ")}`);
    }
    const declared = vars[name];
    let replacement: string;
    if (declared !== undefined) {
      replacement = resolveCssValue(declared, vars, [...seen, name]);
    } else if (m[2] !== undefined) {
      replacement = resolveCssValue(m[2].trim(), vars, seen);
    } else {
      throw new Error(`var(${name}) is not declared`);
    }
    out = out.slice(0, m.index) + replacement + out.slice(m.index + m[0].length);
  }
  throw new Error(`too many var() references in "${value}"`);
}
