/**
 * The README's lead image, drawn by the engine it shows: Tableau 10 on white
 * as designed and under deuteranopia, with the pair the audit fails marked
 * and its measured ΔE. `test/hero.test.ts` holds docs/hero.svg to this
 * output; `npx vitest run test/hero.test.ts -u` redraws it.
 */
import { audit } from "../src/engine/audit.js";
import { parseColor, simulate } from "../src/engine/color.js";

export const TABLEAU_10 = [
  "#4E79A7", "#F28E2B", "#E15759", "#76B7B2", "#59A14F",
  "#EDC948", "#B07AA1", "#FF9DA7", "#9C755F", "#BAB0AC",
];

const W = 820;
const H = 288;
const X0 = 160;
const SIZE = 56;
const GAP = 8;
const ROW1 = 92;
const ROW2 = ROW1 + SIZE + 16;
const FONT = "ui-sans-serif, -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif";

const x = (i: number) => X0 + i * (SIZE + GAP);

export function heroSvg(): string {
  const result = audit({ colors: TABLEAU_10, background: "#ffffff" });
  const deutan = result.perVision.find((v) => v.mode === "deutan")!;
  const [a, b] = deutan.closestPair!;
  const seen = TABLEAU_10.map((c) => simulate(parseColor(c)!, "deutan").hex);

  const swatch = (hex: string, i: number, y: number, marked: boolean) =>
    `  <rect x="${x(i)}" y="${y}" width="${SIZE}" height="${SIZE}" rx="6" fill="${hex}"/>` +
    (marked
      ? `\n  <rect x="${x(i) - 4}" y="${y - 4}" width="${SIZE + 8}" height="${SIZE + 8}" rx="9" fill="none" stroke="#1a1a1a" stroke-width="1.5"/>`
      : "");

  const by = ROW2 + SIZE + 20;
  const mid = (x(a) + x(b) + SIZE) / 2;
  const lines = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-labelledby="t d">`,
    `  <title id="t">Tableau 10 under deuteranopia</title>`,
    `  <desc id="d">Ten chart colors as designed and as simulated for deuteranopia. Slots ${a + 1} and ${b + 1}, red and green, become nearly the same olive: ΔE ${deutan.minDeltaE.toFixed(2)}, below the floor of ${deutan.floor}.</desc>`,
    `  <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="12" fill="#ffffff" stroke="#e3e3e3"/>`,
    `  <g font-family="${FONT}">`,
    `  <text x="28" y="44" font-size="16" font-weight="600" fill="#1a1a1a">Tableau 10 on white</text>`,
    `  <text x="${W - 28}" y="44" font-size="13" fill="#6b6b6b" text-anchor="end">chart-color-audit · verdict: ${result.verdict}</text>`,
    ...TABLEAU_10.map((_, i) => `  <text x="${x(i) + SIZE / 2}" y="${ROW1 - 12}" font-size="11" fill="#8a8a8a" text-anchor="middle">${i + 1}</text>`),
    `  <text x="28" y="${ROW1 + SIZE / 2 + 5}" font-size="13" fill="#4a4a4a">as designed</text>`,
    `  <text x="28" y="${ROW2 + SIZE / 2 + 5}" font-size="13" fill="#4a4a4a">deuteranopia</text>`,
    ...TABLEAU_10.map((c, i) => swatch(c.toLowerCase(), i, ROW1, false)),
    ...seen.map((c, i) => swatch(c, i, ROW2, i === a || i === b)),
    `  <path d="M ${x(a) + SIZE / 2} ${by} v 10 H ${x(b) + SIZE / 2} v -10" fill="none" stroke="#1a1a1a" stroke-width="1.5"/>`,
    `  <text x="${mid}" y="${by + 32}" font-size="13" fill="#1a1a1a" text-anchor="middle">slots ${a + 1} and ${b + 1}: ΔE ${deutan.minDeltaE.toFixed(2)} apart, floor ${deutan.floor}</text>`,
    `  </g>`,
    `</svg>`,
  ];
  return lines.join("\n") + "\n";
}
