/**
 * An SVG audit strip: the palette as specified and under deutan, protan,
 * tritan and grayscale, plus a one-line legend mock. Themed results are one
 * SVG document, each theme drawn on its own background.
 */
import type { AuditResult } from "../engine/audit.js";
import { contrastRatio, parseColor, simulate, type VisionMode } from "../engine/color.js";
import { formatMeasure } from "../engine/format.js";
import { runsOf, type AnyResult } from "./shared.js";

const FONT = "ui-sans-serif, -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif";

const ROWS: { mode: VisionMode; label: string }[] = [
  { mode: "normal", label: "as specified" },
  { mode: "deutan", label: "deutan" },
  { mode: "protan", label: "protan" },
  { mode: "tritan", label: "tritan" },
  { mode: "grayscale", label: "grayscale" },
];

function ink(background: string): { strong: string; quiet: string } {
  const bg = parseColor(background) ?? parseColor("#ffffff")!;
  const white = parseColor("#ffffff")!;
  const black = parseColor("#000000")!;
  const onWhite = contrastRatio(white, bg);
  const onBlack = contrastRatio(black, bg);
  return onWhite >= onBlack
    ? { strong: "#f4f4f4", quiet: "#c8c8c8" }
    : { strong: "#1a1a1a", quiet: "#4a4a4a" };
}

interface Section {
  width: number;
  height: number;
  body: string;
}

function section(result: AuditResult, title: string): Section {
  const n = Math.max(result.colors.length, 1);
  const size = n > 12 ? 28 : 36;
  const gap = 6;
  const labelW = 132;
  const pad = 20;
  const width = Math.max(520, labelW + pad + n * (size + gap) + pad);
  const rowH = size + 14;
  const legendY = pad + 28 + ROWS.length * rowH + 8;
  const height = legendY + size + 36;
  const bg = result.background.hex;
  const color = ink(bg);
  const hexes = result.colors.map((c) => parseColor(c.hex) ?? parseColor("#000")!);
  const lines: string[] = [];
  lines.push(`<rect width="${width}" height="${height}" fill="${bg}"/>`);
  lines.push(`<g font-family="${FONT}">`);
  lines.push(
    `<text x="${pad}" y="22" font-size="14" font-weight="600" fill="${color.strong}">${escapeXml(title)} · ${result.verdict}</text>`
  );
  ROWS.forEach((row, r) => {
    const y = 36 + r * rowH;
    lines.push(`<text x="${pad}" y="${y + size / 2 + 4}" font-size="12" fill="${color.quiet}">${row.label}</text>`);
    hexes.forEach((c, i) => {
      const seen = row.mode === "normal" ? c.hex : simulate(c, row.mode).hex;
      const x = labelW + i * (size + gap);
      lines.push(`<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="4" fill="${seen}"/>`);
    });
  });
  lines.push(`<text x="${pad}" y="${legendY - 6}" font-size="12" fill="${color.quiet}">legend</text>`);
  hexes.forEach((c, i) => {
    const x = labelW + i * (size + gap);
    lines.push(`<rect x="${x}" y="${legendY}" width="${Math.min(size, 18)}" height="${size - 8}" rx="2" fill="${c.hex}"/>`);
    lines.push(
      `<text x="${x + Math.min(size, 18) + 4}" y="${legendY + size - 14}" font-size="10" fill="${color.strong}">${i + 1}</text>`
    );
  });
  const worst = result.perVision.filter((v) => v.mode !== "normal" && v.closestPair).sort((a, b) => a.minDeltaE - b.minDeltaE)[0];
  if (worst?.closestPair) {
    const [a, b] = worst.closestPair;
    lines.push(
      `<text x="${pad}" y="${height - 12}" font-size="11" fill="${color.quiet}">closest under ${worst.mode}: slots ${a + 1} and ${b + 1}, ΔE ${formatMeasure(worst.minDeltaE, 2, worst.floor)} (floor ${worst.floor}, ${worst.pass ? "clears" : worst.enforcement})</text>`
    );
  }
  lines.push(`</g>`);
  return { width, height, body: lines.join("\n") };
}

function escapeXml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function documentOf(sections: Section[]): string {
  const width = Math.max(...sections.map((s) => s.width));
  let y = 0;
  const body = sections
    .map((s) => {
      const group = `<g transform="translate(0 ${y})">\n${s.body}\n</g>`;
      y += s.height;
      return group;
    })
    .join("\n");
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${y}" width="${width}" height="${y}" role="img">\n` +
    body +
    "\n</svg>\n"
  );
}

/** One strip, or one stacked section per theme inside a single SVG document. */
export function renderStrip(result: AnyResult): string {
  const runs = runsOf(result);
  const sections = runs.map((r) => section(r.result, r.theme || "chart-color-audit"));
  return documentOf(sections);
}
