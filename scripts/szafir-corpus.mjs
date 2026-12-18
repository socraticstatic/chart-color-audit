#!/usr/bin/env node
// What would a separation gate built on Szafir 2017 change? For published
// palettes and a seeded random corpus, compare today's verdict on separation
// (OKLab ΔE 2 under normal vision and the three dichromacies) with a gate that
// asks a share p of viewers to see the closest pair differ at mark size s.
// Changes nothing in the package. Usage:
//   npm run build && node scripts/szafir-corpus.mjs [count]
// The output is recorded in docs/research/szafir-corpus.md.
import { audit, detectionShare, parseColor, simulate, SZAFIR_POINT, SZAFIR_LINE } from "../dist/index.js";

const count = Number(process.argv[2] ?? 5000);

// Hexes from d3-scale-chromatic 3 (Category10, Tableau10, Observable10, Set1,
// Set2, Dark2), Okabe and Ito 2002, and IBM Carbon categorical-14 (first 10,
// as the Chart Color System's benchmarks list them).
const PALETTES = {
  "d3 Category10": "#1f77b4,#ff7f0e,#2ca02c,#d62728,#9467bd,#8c564b,#e377c2,#7f7f7f,#bcbd22,#17becf",
  "Tableau 10": "#4e79a7,#f28e2c,#e15759,#76b7b2,#59a14f,#edc949,#af7aa1,#ff9da7,#9c755f,#bab0ab",
  "Observable 10": "#4269d0,#efb118,#ff725c,#6cc5b0,#3ca951,#ff8ab7,#a463f2,#97bbf5,#9c6b4e,#9498a0",
  "ColorBrewer Set1": "#e41a1c,#377eb8,#4daf4a,#984ea3,#ff7f00,#ffff33,#a65628,#f781bf,#999999",
  "ColorBrewer Set2": "#66c2a5,#fc8d62,#8da0cb,#e78ac3,#a6d854,#ffd92f,#e5c494,#b3b3b3",
  "ColorBrewer Dark2": "#1b9e77,#d95f02,#7570b3,#e7298a,#66a61e,#e6ab02,#a6761d,#666666",
  "Okabe-Ito": "#E69F00,#56B4E9,#009E73,#F0E442,#0072B2,#D55E00,#CC79A7,#000000",
  "IBM Carbon (10)": "#6929C4,#1192E8,#005D5D,#9F1853,#FA4D56,#570408,#198038,#002D9C,#EE538B,#B28600",
};
const VISIONS = ["normal", "deutan", "protan", "tritan"];
const SHARES = [0.5, 0.8, 0.95];
const POINT_SIZES = [0.25, 0.5, 1, 2];
const LINE_SIZES = [0.05, 0.1, 0.2, 0.35];

/** Lowest predicted share over every pair, under every vision (simulated colors, normal-observer model). */
function worstShare(records, model, size, visions = VISIONS) {
  let worst = Infinity;
  for (const v of visions) {
    const sim = records.map((c) => simulate(c, v));
    for (let i = 0; i < sim.length; i++) for (let j = i + 1; j < sim.length; j++) worst = Math.min(worst, detectionShare(sim[i], sim[j], model, size));
  }
  return worst;
}
const separationPass = (r) => r.perVision.filter((v) => v.mode !== "grayscale").every((v) => v.pass) && !r.findings.some((f) => f.check === "separation" && f.level === "fail");

console.log("Published palettes on white. Today: separation verdict at OKLab ΔE 2. Then the lowest predicted share of viewers");
console.log("who see the closest pair differ, over normal vision and the three simulated dichromacies.\n");
console.log(`palette              today   points ${POINT_SIZES.map((s) => `${s}°`.padStart(6)).join("")}   lines ${LINE_SIZES.map((s) => `${s}°`.padStart(6)).join("")}`);
const normalOnly = [];
for (const [name, hexes] of Object.entries(PALETTES)) {
  const colors = hexes.split(",");
  const r = audit({ colors, background: "#ffffff" });
  const recs = colors.map((c) => parseColor(c));
  const pts = POINT_SIZES.map((s) => worstShare(recs, SZAFIR_POINT, s));
  const lns = LINE_SIZES.map((s) => worstShare(recs, SZAFIR_LINE, s));
  const f = (x) => `${Math.round(x * 100)}%`.padStart(6);
  console.log(`${name.padEnd(20)} ${(separationPass(r) ? "pass" : "fail").padEnd(7)}        ${pts.map(f).join("")}          ${lns.map(f).join("")}`);
  normalOnly.push(`${name.padEnd(20)}                ${POINT_SIZES.map((s) => f(worstShare(recs, SZAFIR_POINT, s, ["normal"]))).join("")}          ${LINE_SIZES.map((s) => f(worstShare(recs, SZAFIR_LINE, s, ["normal"]))).join("")}`);
}
console.log("\nThe same, normal vision only (the population Szafir measured):\n");
for (const line of normalOnly) console.log(line);

let seed = 20261218;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const hex = () => "#" + Array.from({ length: 3 }, () => Math.floor(rnd() * 256).toString(16).padStart(2, "0")).join("");
const corpus = Array.from({ length: count }, () => Array.from({ length: 3 + Math.floor(rnd() * 6) }, hex));

console.log(`\n${count} seeded random palettes of 3 to 8 colors on white that pass today's separation floor:`);
console.log("share of them that a Szafir gate would fail, by required share of viewers and mark size\n");
const passing = [];
for (const colors of corpus) {
  const r = audit({ colors, background: "#ffffff" });
  if (separationPass(r)) passing.push(colors.map((c) => parseColor(c)));
}
console.log(`${passing.length} of ${count} pass today.\n`);
for (const [label, visions] of [["normal vision and the three simulated dichromacies", VISIONS], ["normal vision only", ["normal"]]]) {
  console.log(`\n${label}`);
  console.log(`required   ${[...POINT_SIZES.map((s) => `pt ${s}°`), ...LINE_SIZES.map((s) => `ln ${s}°`)].map((s) => s.padStart(9)).join("")}`);
  const cache = new Map();
  const share = (i, model, s) => {
    const k = `${i}|${model === SZAFIR_LINE ? "l" : "p"}|${s}`;
    if (!cache.has(k)) cache.set(k, worstShare(passing[i], model, s, visions));
    return cache.get(k);
  };
  for (const p of SHARES) {
    const cells = [...POINT_SIZES.map((s) => [SZAFIR_POINT, s]), ...LINE_SIZES.map((s) => [SZAFIR_LINE, s])].map(([m, s]) => {
      let fail = 0;
      for (let i = 0; i < passing.length; i++) if (share(i, m, s) < p) fail++;
      return `${((100 * fail) / passing.length).toFixed(1)}%`.padStart(9);
    });
    console.log(`${`${Math.round(p * 100)}%`.padEnd(10)} ${cells.join("")}`);
  }
}
