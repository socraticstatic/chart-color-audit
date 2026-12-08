#!/usr/bin/env node
// Is severity 1.0 (dichromacy) always the worst case among Machado's Table 1
// severities? Runs the shipped table over a seeded random corpus and counts
// palettes whose verdict would change if the worst severity decided it.
// Usage: npm run build && node scripts/severity-corpus.mjs [count]
// The output is recorded in docs/research/severity.md.
import { converter } from "culori";
import { MACHADO_TABLE } from "../dist/index.js";

const count = Number(process.argv[2] ?? 20000);
const oklab = converter("oklab");
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const enc = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
const clamp = (x) => Math.min(1, Math.max(0, x));
const sim = ([r0, g0, b0], m) => {
  const [r, g, b] = [r0, g0, b0].map(lin);
  return [m[0] * r + m[1] * g + m[2] * b, m[3] * r + m[4] * g + m[5] * b, m[6] * r + m[7] * g + m[8] * b].map((v) => clamp(enc(clamp(v))));
};
const lab = ([r, g, b]) => { const o = oklab({ mode: "rgb", r, g, b }); return [o.l, o.a, o.b]; };
const dE = (p, q) => 100 * Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
const minPair = (L) => { let m = Infinity; for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) m = Math.min(m, dE(L[i], L[j])); return m; };

let seed = 20261208;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const corpus = Array.from({ length: count }, () => Array.from({ length: 2 + Math.floor(rnd() * 9) }, () => [rnd(), rnd(), rnd()]));

console.log(`${count} seeded random palettes of 2 to 10 colors\n`);
console.log("type    milder min lower   pass at 1.0, fail milder (floor 2)   (floor 4)");
for (const type of ["protan", "deutan", "tritan"]) {
  let lower = 0;
  const flips = { 2: [0, 0], 4: [0, 0] };
  for (const pal of corpus) {
    const mins = MACHADO_TABLE[type].map((m) => minPair(pal.map((c) => lab(sim(c, m)))));
    const worst = Math.min(...mins);
    if (worst < mins[9] - 1e-9) lower++;
    for (const f of [2, 4]) if (mins[9] >= f) { flips[f][0]++; if (worst < f) flips[f][1]++; }
  }
  const pct = (a, b) => `${((100 * a) / b).toFixed(1)}%`;
  console.log(
    `${type.padEnd(7)} ${pct(lower, count).padStart(16)}   ${`${flips[2][1]} of ${flips[2][0]} (${pct(flips[2][1], flips[2][0])})`.padStart(34)}   ${`${flips[4][1]} of ${flips[4][0]} (${pct(flips[4][1], flips[4][0])})`.padStart(22)}`
  );
}
