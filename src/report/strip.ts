/**
 * An SVG audit strip: the palette as specified and under deutan, protan,
 * tritan and grayscale, plus a one-line legend mock. The same simulations
 * the verdict uses. No extra dependencies.
 */
import type { AuditResult } from "../engine/audit.js";
import { parseColor, simulate, type VisionMode } from "../engine/color.js";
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

function one(result: AuditResult, title: string): string {
  const n = result.colors.length;
  const size = n > 12 ? 28 : 36;
  const gap = 6;
  const labelW = 132;
  const pad = 20;
  const width = Math.max(520, labelW + pad + n * (size + gap) + pad);
  const rowH = size + 14;
  const legendY = pad + 28 + ROWS.length * rowH + 8;
  const height = legendY + size + 36;
  const hexes = result.colors.map((c) => parseColor(c.hex) ?? parseColor("#000")!);
  const lines: string[] = [];
  lines.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img">`
  );
  lines.push(`  <rect width="100%" height="100%" fill="#ffffff"/>`);
  lines.push(`  <g font-family="${FONT}">`);
  lines.push(
    `  <text x="${pad}" y="22" font-size="14" font-weight="600" fill="#1a1a1a">${escapeXml(title)} · ${result.verdict}</text>`
  );
  ROWS.forEach((row, r) => {
    const y = 36 + r * rowH;
    lines.push(`  <text x="${pad}" y="${y + size / 2 + 4}" font-size="12" fill="#4a4a4a">${row.label}</text>`);
    hexes.forEach((c, i) => {
      const seen = row.mode === "normal" ? c.hex : simulate(c, row.mode).hex;
      const x = labelW + i * (size + gap);
      lines.push(`  <rect x="${x}" y="${y}" width="${size}" height="${size}" rx="4" fill="${seen}"/>`);
    });
  });
  // Legend mock: short bars, the way a labeled categorical chart reads.
  lines.push(`  <text x="${pad}" y="${legendY - 6}" font-size="12" fill="#4a4a4a">legend</text>`);
  hexes.forEach((c, i) => {
    const x = labelW + i * (size + gap);
    lines.push(`  <rect x="${x}" y="${legendY}" width="${Math.min(size, 18)}" height="${size - 8}" rx="2" fill="${c.hex}"/>`);
    lines.push(
      `  <text x="${x + Math.min(size, 18) + 4}" y="${legendY + size - 14}" font-size="10" fill="#1a1a1a">${i + 1}</text>`
    );
  });
  const worst = result.perVision.filter((v) => v.mode !== "normal" && v.closestPair).sort((a, b) => a.minDeltaE - b.minDeltaE)[0];
  if (worst?.closestPair) {
    const [a, b] = worst.closestPair;
    lines.push(
      `  <text x="${pad}" y="${height - 12}" font-size="11" fill="#4a4a4a">closest under ${worst.mode}: slots ${a + 1} and ${b + 1}, ΔE ${formatMeasure(worst.minDeltaE, 2, worst.floor)} (floor ${worst.floor}, ${worst.pass ? "clears" : worst.enforcement})</text>`
    );
  }
  lines.push(`  </g>`);
  lines.push(`</svg>`);
  return lines.join("\n") + "\n";
}

function escapeXml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** One strip, or one section per theme. */
export function renderStrip(result: AnyResult): string {
  if (!("themes" in result)) return one(result, "chart-color-audit");
  const runs = runsOf(result);
  const parts = runs.map((r) => one(r.result, r.theme || "theme"));
  if (parts.length === 1) return parts[0]!;
  return parts.join("\n");
}
