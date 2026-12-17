/**
 * CSS Color syntax culori 4 does not parse on its own: `color-mix(in …)` and
 * `light-dark(…)`. `light-dark` follows the audit's scheme (light unless the
 * theme says dark). `color-mix` is interpolated in the named space with
 * culori, which is the same OKLab family the rest of the audit uses.
 */
import { formatCss, formatHex, formatHex8, interpolate, type Mode } from "culori";

export type Scheme = "light" | "dark";

const SPACES: Record<string, Mode> = {
  srgb: "rgb",
  rgb: "rgb",
  "srgb-linear": "lrgb",
  oklab: "oklab",
  oklch: "oklch",
  lab: "lab",
  lch: "lch",
  hsl: "hsl",
  hwb: "hwb",
  xyz: "xyz65",
  "xyz-d65": "xyz65",
  "display-p3": "p3",
};

function splitTop(args: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of args) {
    if (ch === "(") depth++;
    else if (ch === ")") depth = Math.max(0, depth - 1);
    else if (ch === "," && depth === 0) {
      parts.push(cur.trim());
      cur = "";
      continue;
    }
    cur += ch;
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts;
}

interface Call {
  name: "light-dark" | "color-mix";
  start: number;
  end: number;
  args: string;
}

function findInnermost(input: string): Call | null {
  const re = /(?:light-dark|color-mix)\(/g;
  for (const m of input.matchAll(re)) {
    const start = m.index ?? 0;
    const name = m[0].slice(0, -1) as Call["name"];
    let depth = 1;
    let i = start + m[0].length;
    for (; i < input.length && depth > 0; i++) {
      const ch = input[i];
      if (ch === "(") depth++;
      else if (ch === ")") depth--;
    }
    if (depth !== 0) continue;
    const args = input.slice(start + m[0].length, i - 1);
    if (/light-dark\(|color-mix\(/.test(args)) continue;
    return { name, start, end: i, args };
  }
  return null;
}

function percentAndColor(part: string): { color: string; pct?: number } | null {
  const m = /^(.*?)(?:\s+(\d+(?:\.\d+)?)%)\s*$/.exec(part.trim());
  if (!m) return { color: part.trim() };
  const color = (m[1] ?? "").trim();
  if (!color) return null;
  return { color, pct: Number(m[2]) };
}

function mix(args: string): string | null {
  const parts = splitTop(args);
  const head = parts[0] ?? "";
  if (!/^in\s+/i.test(head) || parts.length < 3) return null;
  const words = head.replace(/^in\s+/i, "").trim().split(/\s+/);
  const mode: Mode | undefined = SPACES[(words[0] ?? "").toLowerCase()];
  if (!mode) return null;
  const a = percentAndColor(parts[1] ?? "");
  const b = percentAndColor(parts[2] ?? "");
  if (!a || !b) return null;
  let p1 = a.pct;
  let p2 = b.pct;
  if (p1 === undefined && p2 === undefined) {
    p1 = 50;
    p2 = 50;
  } else if (p1 === undefined && p2 !== undefined) p1 = 100 - p2;
  else if (p2 === undefined && p1 !== undefined) p2 = 100 - p1;
  if (p1 === undefined || p2 === undefined || p1 < 0 || p2 < 0 || p1 + p2 === 0) return null;
  const t = p2 / (p1 + p2);
  const mixed = interpolate([a.color, b.color], mode)(t);
  if (!mixed) return null;
  const alpha = mixed.alpha ?? 1;
  if (alpha < 1) return formatHex8(mixed) ?? formatCss(mixed);
  return formatHex(mixed) ?? formatCss(mixed);
}

function lightDark(args: string, scheme: Scheme): string | null {
  const parts = splitTop(args);
  if (parts.length < 2) return null;
  return scheme === "dark" ? parts[1]! : parts[0]!;
}

/**
 * Replace `light-dark()` and `color-mix()` with a color culori can parse.
 * An input with neither is returned unchanged. An unresolvable call is left
 * in place so the parser reports it instead of inventing a color.
 */
export function resolveModernColor(input: string, scheme: Scheme = "light"): string {
  let out = input;
  for (let guard = 0; guard < 16; guard++) {
    const call = findInnermost(out);
    if (!call) return out;
    const replacement = call.name === "light-dark" ? lightDark(call.args, scheme) : mix(call.args);
    if (replacement === null) return out;
    out = out.slice(0, call.start) + replacement + out.slice(call.end);
  }
  return out;
}
