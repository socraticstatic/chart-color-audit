/**
 * Colors declared on an SVG chart: fills, strokes, and a background when one
 * can be seen. Class rules in `<style>` apply. Text, axis, and grid strokes
 * are not series colors. Alpha from rgba(), opacity, and fill/stroke-opacity
 * is kept.
 */
import { parseColor } from "../engine/color.js";

export interface SvgChartColors {
  /** Fills, or strokes when nothing is filled. Background excluded. Unique, document order. */
  colors: string[];
  fills: string[];
  strokes: string[];
  background?: string;
}

const SKIP = /^(none|transparent|currentcolor|inherit|unset)$/i;
const AXIS = /(?:^|[\s_-])(axis|grid|tick|gridline)s?(?:$|[\s_-])/i;

interface El {
  name: string;
  attrs: Record<string, string>;
}

function attrsOf(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([:@\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  for (const m of raw.matchAll(re)) attrs[(m[1] ?? "").toLowerCase()] = m[2] ?? m[3] ?? "";
  return attrs;
}

function styleOf(style: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!style) return out;
  for (const part of style.split(";")) {
    const i = part.indexOf(":");
    if (i < 0) continue;
    out[part.slice(0, i).trim().toLowerCase()] = part.slice(i + 1).trim();
  }
  return out;
}

function classRules(svg: string): Map<string, Record<string, string>> {
  const rules = new Map<string, Record<string, string>>();
  for (const block of svg.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)) {
    const css = block[1] ?? "";
    for (const rule of css.matchAll(/\.([\w-]+)\s*\{([^}]*)\}/g)) {
      const name = rule[1] ?? "";
      rules.set(name, { ...(rules.get(name) ?? {}), ...styleOf(rule[2]) });
    }
  }
  return rules;
}

function paintStyle(el: El, rules: Map<string, Record<string, string>>): Record<string, string> {
  const style: Record<string, string> = {};
  for (const name of (el.attrs.class ?? "").split(/\s+/).filter(Boolean)) {
    Object.assign(style, rules.get(name) ?? {});
  }
  for (const key of ["fill", "stroke", "fill-opacity", "stroke-opacity", "opacity", "stroke-width"]) {
    if (el.attrs[key]) style[key] = el.attrs[key]!;
  }
  Object.assign(style, styleOf(el.attrs.style));
  return style;
}

function opacityOf(style: Record<string, string>, which: "fill" | "stroke"): number {
  const specific = Number(style[which === "fill" ? "fill-opacity" : "stroke-opacity"]);
  const general = Number(style.opacity);
  const a = (Number.isFinite(specific) ? specific : 1) * (Number.isFinite(general) ? general : 1);
  return Math.max(0, Math.min(1, a));
}

/** A color string, keeping alpha when the paint or the element is translucent. */
function paint(value: string | undefined, extraAlpha = 1): string | null {
  if (!value) return null;
  const v = value.trim();
  if (!v || SKIP.test(v) || /^url\(/i.test(v)) return null;
  const parsed = parseColor(v);
  if (!parsed) return null;
  const alpha = Math.max(0, Math.min(1, parsed.alpha * extraAlpha));
  if (alpha >= 0.999) return parsed.hex;
  const aa = Math.round(alpha * 255).toString(16).padStart(2, "0");
  return `${parsed.hex}${aa}`;
}

function unique(values: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of values) {
    if (seen.has(v)) continue;
    seen.add(v);
    out.push(v);
  }
  return out;
}

function numberOf(value: string | undefined): number | null {
  if (!value || value.endsWith("%")) return null;
  const n = Number.parseFloat(value);
  return Number.isFinite(n) ? n : null;
}

function viewBoxSize(root: El | undefined): { w: number; h: number } | null {
  const box = root?.attrs.viewbox?.trim().split(/[\s,]+/).map(Number);
  if (box && box.length === 4 && box.every((n) => Number.isFinite(n))) {
    return { w: box[2]!, h: box[3]! };
  }
  const w = numberOf(root?.attrs.width);
  const h = numberOf(root?.attrs.height);
  if (w !== null && h !== null) return { w, h };
  return null;
}

function isBackdrop(el: El, root: El | undefined): boolean {
  if (el.name !== "rect") return false;
  const w = el.attrs.width ?? "";
  const h = el.attrs.height ?? "";
  if (w === "100%" && h === "100%") return true;
  const size = viewBoxSize(root);
  const rw = numberOf(w);
  const rh = numberOf(h);
  if (!size || rw === null || rh === null) return false;
  return Math.abs(rw - size.w) <= 0.5 && Math.abs(rh - size.h) <= 0.5;
}

function inAxis(el: Seen): boolean {
  const self = `${el.attrs.id ?? ""} ${el.attrs.class ?? ""}`;
  if (AXIS.test(self)) return true;
  return el.ancestors.some((a) => AXIS.test(`${a.attrs.id ?? ""} ${a.attrs.class ?? ""}`));
}

function isNeutral(color: string): boolean {
  const parsed = parseColor(color);
  if (!parsed) return false;
  return Math.hypot(parsed.oklab.a, parsed.oklab.b) < 0.02;
}

function isGridStroke(el: El, color: string, style: Record<string, string>): boolean {
  if (!isNeutral(color)) return false;
  if (el.name === "line" || el.name === "polyline") return true;
  const width = Number(style["stroke-width"]);
  return Number.isFinite(width) && width <= 1;
}

interface Seen {
  name: string;
  attrs: Record<string, string>;
  ancestors: El[];
}

function walk(svg: string): Seen[] {
  const out: Seen[] = [];
  const stack: El[] = [];
  const re = /<\/([a-zA-Z][\w:.-]*)\s*>|<([a-zA-Z][\w:.-]*)\b([^>]*?)(\/?)>/g;
  for (const m of svg.matchAll(re)) {
    if (m[1]) {
      const name = m[1].toLowerCase();
      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i]!.name === name) {
          stack.splice(i);
          break;
        }
      }
      continue;
    }
    const name = (m[2] ?? "").toLowerCase();
    if (name === "?xml" || name === "style") continue;
    const el: El = { name, attrs: attrsOf(m[3] ?? "") };
    out.push({ name, attrs: el.attrs, ancestors: [...stack] });
    if (m[4] !== "/") stack.push(el);
  }
  return out;
}

const TEXT = new Set(["text", "tspan", "textpath"]);

/** Extract declared paints from an SVG document. */
export function readSvgChart(svg: string): SvgChartColors {
  const withoutComments = svg.replace(/<!--[\s\S]*?-->/g, "");
  const rules = classRules(withoutComments);
  const body = withoutComments.replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "");
  const seen = walk(body);
  const root = seen.find((el) => el.name === "svg");
  const rootEl: El | undefined = root ? { name: "svg", attrs: root.attrs } : undefined;
  const rootStyle = root ? paintStyle(rootEl!, rules) : {};

  const backdrop = seen.find((el) => isBackdrop({ name: el.name, attrs: el.attrs }, rootEl));
  const backdropStyle = backdrop ? paintStyle({ name: backdrop.name, attrs: backdrop.attrs }, rules) : {};
  const background =
    paint(rootStyle.background) ??
    paint(rootStyle["background-color"]) ??
    paint(rootStyle.fill) ??
    paint(backdropStyle.fill, opacityOf(backdropStyle, "fill")) ??
    undefined;

  const fills: string[] = [];
  const strokes: string[] = [];
  for (const el of seen) {
    if (el.name === "svg" || el.name === "style" || TEXT.has(el.name)) continue;
    if (isBackdrop({ name: el.name, attrs: el.attrs }, rootEl)) continue;
    const style = paintStyle({ name: el.name, attrs: el.attrs }, rules);
    const fill = paint(style.fill, opacityOf(style, "fill"));
    const stroke = paint(style.stroke, opacityOf(style, "stroke"));
    const axis = inAxis(el);
    if (fill && fill !== background && !axis) fills.push(fill);
    if (stroke && stroke !== background && !axis && !isGridStroke({ name: el.name, attrs: el.attrs }, stroke, style)) {
      strokes.push(stroke);
    }
  }
  const fillU = unique(fills);
  const strokeU = unique(strokes);
  return {
    fills: fillU,
    strokes: strokeU,
    colors: fillU.length > 0 ? fillU : strokeU,
    ...(background ? { background } : {}),
  };
}
