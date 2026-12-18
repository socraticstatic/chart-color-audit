/** The human report for a terminal, with optional truecolor swatches. */
import type { AuditResult } from "../engine/audit.js";
import { discriminabilityLine, milder, num, plural, questionParts, runsOf, type AnyResult } from "./shared.js";

export interface TextOptions {
  /** ANSI color and swatches. Off unless asked for. */
  color?: boolean;
}

const BAND_LABEL: Record<string, string> = {
  "clearly-distinct": "well above the JND",
  distinguishable: "above the JND",
  "patterns-carry-identity": "patterns must carry identity",
  "below-floor": "below the floor",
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
    const de = num(v.minDeltaE, 1, v.floor).padStart(6);
    const pair = v.closestPair ? `${v.closestPair[0] + 1} ↔ ${v.closestPair[1] + 1}`.padEnd(12) : "n/a".padEnd(12);
    const band = v.band ? BAND_LABEL[v.band] ?? v.band : "single color";
    const mark = v.pass ? "·" : v.enforcement === "warn" ? "⚠" : "✗";
    const line = `  ${mark} ${v.mode.padEnd(13)} ${de}   ${pair} ${band}`;
    w(v.pass ? line : v.enforcement === "warn" ? p.yellow(line) : bad(line));
  }
  for (const v of result.perVision) {
    const others = v.failingPairs.slice(1);
    if (others.length === 0) continue;
    const shown = others
      .slice(0, 5)
      .map((q) => `${q.pair[0] + 1} ↔ ${q.pair[1] + 1} (${num(q.deltaE, 2, v.floor)})`)
      .join(", ");
    w(`    ${v.mode}: also below the floor: ${shown}${others.length > 5 ? `, and ${others.length - 5} more` : ""}`);
  }
  for (const sv of milder(result)) {
    w(p.yellow(`  ⚠ ${sv.mode} at severity ${sv.worstSeverity}: slots ${sv.closestPair![0] + 1} ↔ ${sv.closestPair![1] + 1} are ΔE ${num(sv.minDeltaE, 2, sv.floor)} apart, below the floor of ${sv.floor}. Information only: Machado's tritan is an approximation.`));
  }
  for (const sv of result.severity ?? []) {
    const b = sv.modelBoundary;
    // A jump between two comfortable distances is not a verdict. Say so only
    // when one side of the boundary is near the floor, where it could be
    // mistaken for a worse severity.
    const d = sv.dichromacyBoundary;
    if (b && !(Math.min(b.machado09, b.brettel10) >= sv.floor + 2 && !sv.belowFloor)) {
      const sign = b.jump >= 0 ? "+" : "";
      w(p.yellow(`  ⚠ tritan model boundary: Machado 0.9 → Brettel 1.0 moves slots ${b.pair[0] + 1} ↔ ${b.pair[1] + 1} by ΔE ${sign}${num(b.jump, 2)} (${num(b.machado09, 2)} to ${num(b.brettel10, 2)}). That jump is the model change, not a severity, and it is excluded from the worst-severity sweep.`));
    }
    if (d && (!b || d.pair[0] !== b.pair[0] || d.pair[1] !== b.pair[1])) {
      const sign = d.jump >= 0 ? "+" : "";
      w(p.yellow(`  ⚠ tritan model boundary on the failing pair: slots ${d.pair[0] + 1} ↔ ${d.pair[1] + 1} move by ΔE ${sign}${num(d.jump, 2)} from Machado 0.9 (${num(d.machado09, 2)}) to Brettel 1.0 (${num(d.brettel10, 2)}). The dichromacy verdict uses Brettel.`));
    }
  }
  w();
  const worst = result.contrast.reduce<(typeof result.contrast)[number] | undefined>((a, b) => (a === undefined || b.ratio < a.ratio ? b : a), undefined);
  if (worst) {
    const apca = Number.isFinite(worst.apcaLc) ? `, APCA Lc ${num(worst.apcaLc, 1)} (advisory)` : "";
    w(`  contrast vs background: worst ${num(worst.ratio, 2, result.floors.minContrast)}:1 (slot ${worst.index + 1}, needs ≥ ${result.floors.minContrast}:1${apca})`);
  }
  for (const c of result.contrast.filter((c) => !c.pass)) {
    const advisory = result.findings.some((f) => f.check === "contrast" && f.level === "warn" && f.slots[0] === c.index);
    const paint = advisory ? p.yellow : bad;
    const mark = advisory ? "⚠" : "✗";
    w(paint(`  ${mark} slot ${c.index + 1} `) + p.swatch(c.hex) + paint(`${c.hex}: ${num(c.ratio, 2, result.floors.minContrast)}:1`));
  }
  if (result.pairContrast.lowestPair) {
    const [a, b] = result.pairContrast.lowestPair;
    const need = result.pairContrast.floor > 0 ? `, needs ≥ ${result.pairContrast.floor}:1` : "";
    const pairWarn = result.findings.some((f) => f.check === "pair-contrast" && f.level === "warn");
    const line = `  ${result.pairContrast.pass ? "" : pairWarn ? "⚠ " : "✗ "}contrast between series: lowest ${num(result.pairContrast.min, 2)}:1 (slots ${a + 1} ↔ ${b + 1}${need})`;
    w(result.pairContrast.pass ? line : pairWarn ? p.yellow(line) : bad(line));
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
      if (!a.pass) w(bad(`    ✗ arms under ${a.mode}: steps ${a.closestPair[0] + 1} ↔ ${a.closestPair[1] + 1}, ΔE ${num(a.minDeltaE, 1, result.floors.minDeltaECvd)}`));
    }
  }
  if (result.text.length > 0) {
    w();
    for (const t of result.text) {
      const line = `  ${t.pass ? "✓" : "✗"} text ${t.role.padEnd(14)} ${t.hex}  ${num(t.ratio, 2, result.floors.minTextContrast)}:1 vs. bg (needs ≥ ${result.floors.minTextContrast}:1, SC 1.4.3)`;
      w(t.pass ? line : bad(line));
    }
  }
  if (result.semantic.length > 0) {
    w();
    for (const s of result.semantic) {
      const advisory = s.status === "cvd-risk" || s.status === "gray-risk";
      const mark = s.status === "ok" ? "·" : advisory ? "⚠" : "✗";
      const line = `  ${mark} semantic ${s.role.padEnd(10)} ${s.hex}  ${s.reason ?? "ok"}`;
      w(s.status === "ok" ? line : advisory ? p.yellow(line) : bad(line));
    }
  }
  const szafir = discriminabilityLine(result);
  if (szafir) {
    w();
    w(p.dim(`  ${szafir}`));
  }
  const parts = questionParts(result);
  if (parts.length > 0) {
    w();
    const word = (v: string) => (v === "fail" ? bad(v) : v === "warn" ? p.yellow(v) : v);
    w("  by question: " + parts.map((q) => `${q.name} ${word(q.verdict)}`).join(" · "));
  }
  w();
  const sug = result.suggestions ?? [];
  const warnLines = () => {
    for (const f of result.warnings) w(`    · ${f}`);
  };
  if (result.verdict === "pass") {
    w(p.green("  PASS: every floor clear."));
  } else if (result.verdict === "warn") {
    w(p.yellow(`  WARN: ${plural(result.warnings.length, "warning")} (the build still passes):`));
    warnLines();
  } else {
    const extra = result.warnings.length > 0 ? `, plus ${plural(result.warnings.length, "warning")}` : "";
    w(bad(`  FAIL: ${plural(result.failures.length, "finding")}${extra}:`));
    for (const f of result.failures) w(`    · ${f}`);
    if (result.warnings.length > 0) {
      w(p.yellow("  warnings:"));
      warnLines();
    }
    if (sug.length > 0) {
      w();
      w("  Suggested fixes, a nearby OKLCH color that clears the slot (re-run to confirm):");
      for (const s of sug) {
        if (!s.to) {
          w(`    slot ${s.slot + 1} ${s.from}: ${s.note}`);
          continue;
        }
        const bits = [`${s.deltaL < 0 ? "darker" : s.deltaL > 0 ? "lighter" : "same lightness"} by ${Math.abs(s.deltaL).toFixed(3)} L`];
        if (Math.abs(s.deltaH) >= 0.5) bits.push(`hue ${s.deltaH > 0 ? "+" : ""}${s.deltaH.toFixed(0)}°`);
        if (Math.abs(s.deltaC) >= 0.001) bits.push(`chroma ${s.deltaC > 0 ? "+" : ""}${s.deltaC.toFixed(3)}`);
        const swatches = color ? `  ${p.swatch(s.from)}→ ${p.swatch(s.to).trimEnd()}` : "";
        w(`    try slot ${s.slot + 1} ${s.to} in place of ${s.from} (${bits.join(", ")})${swatches}`);
      }
    }
  }
  const notes = result.findings.filter((f) => f.level === "info");
  if (notes.length > 0) {
    w();
    w(p.dim("  notes (never change the verdict):"));
    for (const f of notes) w(p.dim(`    · ${f.message}`));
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
  const warned = runs.filter((r) => r.result.verdict === "warn").map((r) => r.theme);
  parts.push(
    failed.length > 0
      ? p.red(`  FAIL: ${failed.length} of ${runs.length} themes failed: ${failed.join(", ")}.`) + "\n"
      : warned.length > 0
        ? p.yellow(`  WARN: ${warned.length} of ${runs.length} themes warned: ${warned.join(", ")}.`) + "\n"
        : p.green(`  PASS: all ${runs.length} themes clear.`) + "\n"
  );
  return parts.join("\n");
}
