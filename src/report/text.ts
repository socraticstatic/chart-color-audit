/** The human report for a terminal, with optional truecolor swatches. */
import type { AuditResult } from "../engine/audit.js";
import { milder, num, plural, runsOf, type AnyResult } from "./shared.js";

export interface TextOptions {
  /** ANSI color and swatches. Off unless asked for. */
  color?: boolean;
}

const BAND_LABEL: Record<string, string> = {
  "clearly-distinct": "clearly distinct",
  distinguishable: "distinguishable",
  "patterns-carry-identity": "nearly identical: patterns must carry identity",
  collision: "COLLISION",
};

function paint(on: boolean) {
  const sgr = (code: string) => (s: string) => (on ? `\x1b[${code}m${s}\x1b[0m` : s);
  const swatch = (hex: string) => {
    if (!on) return "";
    const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(hex);
    if (!m) return "";
    const [r, g, b] = [m[1], m[2], m[3]].map((h) => parseInt(h!, 16));
    return `\x1b[48;2;${r};${g};${b}m  \x1b[0m `;
  };
  return { red: sgr("31"), green: sgr("32"), yellow: sgr("33"), dim: sgr("2"), bold: sgr("1"), swatch };
}

function one(result: AuditResult, color: boolean): string {
  const p = paint(color);
  const out: string[] = [];
  const w = (s = "") => out.push(s);
  const bad = (s: string) => p.red(s);

  w();
  const ramps = (result.ramps ?? []).map((r) => `${r.kind} ramp`);
  const what = [...(result.colors.length > 0 ? [plural(result.colors.length, "color")] : []), ...ramps].join(", ");
  w(p.bold(`chart-color-audit · ${what} on ${result.background.hex} · mode: ${result.mode}`));
  if (color) w("  " + result.colors.map((c, i) => `${p.swatch(c.hex)}${p.dim(String(i + 1))}`).join("  "));
  w();
  if (result.colors.length > 0) w("  vision          min ΔE   closest pair   reading");
  for (const v of result.colors.length > 0 ? result.perVision : []) {
    const de = num(v.minDeltaE, 1).padStart(6);
    const pair = v.closestPair ? `${v.closestPair[0] + 1} ↔ ${v.closestPair[1] + 1}`.padEnd(12) : "n/a".padEnd(12);
    const band = v.band ? BAND_LABEL[v.band] ?? v.band : "single color";
    const line = `  ${v.pass ? "·" : "✗"} ${v.mode.padEnd(13)} ${de}   ${pair} ${band}`;
    w(v.pass ? line : bad(line));
  }
  for (const v of result.perVision) {
    const others = v.failingPairs.slice(1);
    if (others.length === 0) continue;
    const shown = others
      .slice(0, 5)
      .map((q) => `${q.pair[0] + 1} ↔ ${q.pair[1] + 1} (${q.deltaE.toFixed(2)})`)
      .join(", ");
    w(`    ${v.mode}: also below the floor: ${shown}${others.length > 5 ? `, and ${others.length - 5} more` : ""}`);
  }
  for (const sv of milder(result)) {
    w(p.yellow(`  ⚠ ${sv.mode} at severity ${sv.worstSeverity}: slots ${sv.closestPair![0] + 1} ↔ ${sv.closestPair![1] + 1} are ΔE ${sv.minDeltaE.toFixed(2)} apart, below the floor of ${sv.floor}. Information only: Machado's tritan is an approximation.`));
  }
  w();
  const worst = result.contrast.reduce<(typeof result.contrast)[number] | undefined>((a, b) => (a === undefined || b.ratio < a.ratio ? b : a), undefined);
  if (worst) w(`  contrast vs background: worst ${worst.ratio.toFixed(2)}:1 (slot ${worst.index + 1}, needs ≥ ${result.floors.minContrast}:1)`);
  for (const c of result.contrast.filter((c) => !c.pass)) {
    w(bad(`  ✗ slot ${c.index + 1} `) + p.swatch(c.hex) + bad(`${c.hex}: ${c.ratio.toFixed(2)}:1`));
  }
  if (result.pairContrast.lowestPair) {
    const [a, b] = result.pairContrast.lowestPair;
    const need = result.pairContrast.floor > 0 ? `, needs ≥ ${result.pairContrast.floor}:1` : "";
    const line = `  ${result.pairContrast.pass ? "" : "✗ "}contrast between series: lowest ${num(result.pairContrast.min, 2)}:1 (slots ${a + 1} ↔ ${b + 1}${need})`;
    w(result.pairContrast.pass ? line : bad(line));
  }
  for (const r of result.ramps ?? []) {
    w();
    const strip = color ? "  " + r.colors.map((c) => p.swatch(c.hex).trimEnd()).join("") : "";
    const line = `  ${r.pass ? "·" : "✗"} ${r.kind} ramp, ${plural(r.colors.length, "step")}: ${r.ordered ? "lightness in order" : "lightness OUT OF ORDER"}`;
    w((r.pass ? line : bad(line)) + (strip ? "  " + strip : ""));
    const tightest = r.steps.reduce((a, b) => (b.minDeltaE < a.minDeltaE ? b : a), r.steps[0]!);
    if (tightest.closestStep) {
      w(`    closest steps: ${tightest.closestStep[0] + 1} ↔ ${tightest.closestStep[1] + 1}, ΔE ${num(tightest.minDeltaE, 1)} under ${tightest.mode} (floor ${result.floors.minStepDeltaE})`);
    }
    for (const a of r.arms ?? []) {
      if (!a.pass) w(bad(`    ✗ arms under ${a.mode}: steps ${a.closestPair[0] + 1} ↔ ${a.closestPair[1] + 1}, ΔE ${a.minDeltaE.toFixed(1)}`));
    }
  }
  if (result.text.length > 0) {
    w();
    for (const t of result.text) {
      const line = `  ${t.pass ? "✓" : "✗"} text ${t.role.padEnd(14)} ${t.hex}  ${t.ratio.toFixed(2)}:1 vs. bg (needs ≥ ${result.floors.minTextContrast}:1, SC 1.4.3)`;
      w(t.pass ? line : bad(line));
    }
  }
  if (result.semantic.length > 0) {
    w();
    for (const s of result.semantic) {
      const mark = s.status === "ok" ? "·" : s.status === "cvd-risk" ? "⚠" : "✗";
      const line = `  ${mark} semantic ${s.role.padEnd(10)} ${s.hex}  ${s.reason ?? "ok"}`;
      w(s.status === "ok" ? line : s.status === "cvd-risk" ? p.yellow(line) : bad(line));
    }
  }
  w();
  if (result.verdict === "pass") {
    w(p.green("  PASS: every floor clear."));
  } else {
    w(bad(`  FAIL: ${plural(result.failures.length, "finding")}:`));
    for (const f of result.failures) w(`    · ${f}`);
    const sug = result.suggestions ?? [];
    if (sug.length > 0) {
      w();
      w("  Suggested fixes, nearest lightness that clears the slot (re-run to confirm):");
      for (const s of sug) {
        const dl = `${s.deltaL < 0 ? "darker" : "lighter"} by ${Math.abs(s.deltaL).toFixed(3)} L`;
        const swatches = color ? `  ${p.swatch(s.from)}→ ${p.swatch(s.to).trimEnd()}` : "";
        w(`    try slot ${s.slot + 1} ${s.to} in place of ${s.from} (${dl})${swatches}`);
      }
    }
  }
  w();
  return out.join("\n");
}

/** Render a result (themed or not) as terminal text. */
export function renderText(result: AnyResult, options: TextOptions = {}): string {
  const color = options.color === true;
  if (!("themes" in result)) return one(result, color);
  const p = paint(color);
  const runs = runsOf(result);
  const parts = runs.map((r) => `\n── theme: ${r.theme} ──\n` + one(r.result, color));
  const failed = runs.filter((r) => r.result.verdict === "fail").map((r) => r.theme);
  parts.push(
    failed.length === 0
      ? p.green(`  PASS: all ${runs.length} themes clear.`) + "\n"
      : p.red(`  FAIL: ${failed.length} of ${runs.length} themes failed: ${failed.join(", ")}.`) + "\n"
  );
  return parts.join("\n");
}
