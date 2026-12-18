// Produces every unit conversion that docs/research/floors.md cites:
//
// 1. The 2026 replication's 50% thresholds (Hye, McNutt, Isaacs, arXiv
//    2608.24789), given in CIELAB units per axis, converted to OKLab x 100
//    (the audit's ΔE scale) at four named reference colors.
// 2. The two blues floors.md uses as its example: OKLab x 100, ΔL*, and
//    Szafir's predicted share at the smallest and largest tested point.
// 3. How CIE76 (Euclidean CIELAB D65) compares with OKLab x 100 on seeded
//    random near pairs of sRGB colors.
//
// Run: npm run build && node scripts/unit-conversion.mjs
// The output is deterministic (seeded) and is quoted in floors.md.
import { converter } from "culori";
import { detectionShare, parseColor, SZAFIR_POINT } from "../dist/index.js";

const toLab = converter("lab65");
const toOklab = converter("oklab");

// Mid gray and three Okabe-Ito hues: a neutral, a blue, an orange, a green.
const REFERENCES = {
  "gray #777777": "#777777",
  "blue #0072B2": "#0072B2",
  "orange #E69F00": "#E69F00",
  "green #009E73": "#009E73",
};

// 50% thresholds in CIELAB units, [L*, a*, b*], from the replication.
const THRESHOLDS = { "0.25°": [8.46, 13.89, 20.56], "2.0°": [4.61, 5.62, 8.0] };

const ok100 = (x, y) => 100 * Math.hypot(x.l - y.l, x.a - y.a, x.b - y.b);
const fmt = (n) => n.toFixed(2);

console.log("Replication thresholds in OKLab x 100, shifting one CIELAB axis at a time");
console.log("reference           size     L*      a*      b*");
const span = {};
for (const [name, hex] of Object.entries(REFERENCES)) {
  const base = toLab(hex);
  const baseOk = toOklab(base);
  for (const [size, th] of Object.entries(THRESHOLDS)) {
    const row = ["l", "a", "b"].map((axis, i) => {
      const shifted = { ...base, [axis]: base[axis] + th[i] };
      return ok100(baseOk, toOklab(shifted));
    });
    console.log(`${name.padEnd(19)} ${size.padEnd(6)} ${row.map((v) => fmt(v).padStart(6)).join("  ")}`);
    row.forEach((v, i) => {
      const key = `${size} ${["L*", "a*", "b*"][i]}`;
      span[key] = [Math.min(span[key]?.[0] ?? Infinity, v), Math.max(span[key]?.[1] ?? -Infinity, v)];
    });
  }
}
console.log("\nRange over the four references");
for (const [key, [lo, hi]] of Object.entries(span)) console.log(`${key.padEnd(10)} ${fmt(lo)} to ${fmt(hi)}`);

// Seeded LCG, the same generator as scripts/szafir-corpus.mjs uses.
let seed = 20261218;
const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
const ratios = [];
while (ratios.length < 20000) {
  const a = { mode: "rgb", r: rnd(), g: rnd(), b: rnd() };
  const b = { mode: "rgb", r: a.r + (rnd() - 0.5) * 0.06, g: a.g + (rnd() - 0.5) * 0.06, b: a.b + (rnd() - 0.5) * 0.06 };
  if ([b.r, b.g, b.b].some((v) => v < 0 || v > 1)) continue;
  const o = ok100(toOklab(a), toOklab(b));
  if (o < 0.5 || o > 5) continue; // near pairs only: the range the floors work in
  const la = toLab(a);
  const lb = toLab(b);
  ratios.push(Math.hypot(la.l - lb.l, la.a - lb.a, la.b - lb.b) / o);
}
ratios.sort((x, y) => x - y);
const q = (p) => ratios[Math.min(ratios.length - 1, Math.floor(p * ratios.length))];
console.log(`\nCIE76 / (OKLab x 100) on ${ratios.length} seeded random near pairs (OKLab x 100 between 0.5 and 5)`);
console.log(`min ${fmt(ratios[0])}  p10 ${fmt(q(0.1))}  median ${fmt(q(0.5))}  p90 ${fmt(q(0.9))}  max ${fmt(ratios[ratios.length - 1])}`);

const [b1, b2] = ["#1f5fa8", "#2766b0"];
const l1 = toLab(b1);
const l2 = toLab(b2);
const share = (size) => detectionShare(parseColor(b1), parseColor(b2), SZAFIR_POINT, size);
console.log(`\nThe two blues ${b1} and ${b2}`);
console.log(`OKLab x 100 ${fmt(ok100(toOklab(b1), toOklab(b2)))}  ΔL* ${fmt(Math.abs(l1.l - l2.l))}  Szafir points: ${Math.round(share(0.25) * 100)}% at 0.25°, ${Math.round(share(2) * 100)}% at 2°`);
