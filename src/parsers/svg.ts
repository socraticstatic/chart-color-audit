/**
 * Colors declared on an SVG chart: fills, strokes, and a background when one
 * can be seen. `none`, `transparent`, `currentColor` and paint servers
 * (`url(...)`) are skipped. The background is the svg element's own fill or
 * background, or a full-bleed rect. Series colors are the remaining fills;
 * a chart with no fills (a line chart) uses its strokes instead.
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

interface Tag {
  name: string;
  attrs: Record<string, string>;
}

function tagsOf(svg: string): Tag[] {
  const out: Tag[] = [];
  const re = /<([a-zA-Z][\w:.-]*)\b([^>]*)>/g;
  for (const m of svg.matchAll(re)) {
    const name = (m[1] ?? "").toLowerCase();
    if (name.startsWith("/") || name === "?xml") continue;
    out.push({ name, attrs: attrsOf(m[2] ?? "") });
  }
  return out;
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

function paint(value: string | undefined): string | null {
  if (!value) return null;
  const v = value.trim();
  if (!v || SKIP.test(v) || /^url\(/i.test(v)) return null;
  const parsed = parseColor(v);
  return parsed ? parsed.hex : null;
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

function isBackdrop(tag: Tag): boolean {
  if (tag.name !== "rect") return false;
  const w = tag.attrs.width ?? "";
  const h = tag.attrs.height ?? "";
  return w === "100%" && h === "100%";
}

/** Extract declared paints from an SVG document. */
export function readSvgChart(svg: string): SvgChartColors {
  const withoutComments = svg.replace(/<!--[\s\S]*?-->/g, "");
  const tags = tagsOf(withoutComments);
  const root = tags.find((t) => t.name === "svg");
  const rootStyle = styleOf(root?.attrs.style);
  const background =
    paint(rootStyle.background) ??
    paint(rootStyle["background-color"]) ??
    paint(root?.attrs.fill) ??
    paint(styleOf(tags.find(isBackdrop)?.attrs.style).fill) ??
    paint(tags.find(isBackdrop)?.attrs.fill) ??
    undefined;

  const fills: string[] = [];
  const strokes: string[] = [];
  for (const tag of tags) {
    if (tag.name === "svg" || isBackdrop(tag)) continue;
    const style = styleOf(tag.attrs.style);
    const fill = paint(tag.attrs.fill) ?? paint(style.fill);
    const stroke = paint(tag.attrs.stroke) ?? paint(style.stroke);
    if (fill && fill !== background) fills.push(fill);
    if (stroke && stroke !== background) strokes.push(stroke);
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
