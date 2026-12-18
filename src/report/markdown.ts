/** A Markdown report: a pull request comment or a GitHub job summary. */
import type { AuditResult } from "../engine/audit.js";
import { discriminabilityLine, milder, num, plural, questionParts, runsOf, type AnyResult } from "./shared.js";

const code = (s: string) => "`" + s + "`";
/** Text safe inside a table cell. */
const cell = (s: string) => s.replace(/\|/g, "\\|").replace(/\r?\n/g, " ");

function one(result: AuditResult, heading: string): string {
  const out: string[] = [];
  const hex = (i: number) => result.colors[i]?.hex ?? "";
  out.push(`${heading} ${result.verdict}`);
  out.push("");
  const what = [
    ...(result.colors.length > 0 ? [plural(result.colors.length, "color")] : []),
    ...(result.ramps ?? []).map((r) => `a ${r.kind} ramp of ${r.colors.length}`),
  ].join(", ");
  out.push(
    `${what} on ${code(result.background.hex)}, mode ${code(result.mode)}. ` +
      (result.verdict === "pass"
        ? "Every floor clears."
        : result.verdict === "warn"
          ? `${plural(result.warnings.length, "warning")}. No hard failure.`
          : `${plural(result.failures.length, "finding")}.`)
  );
  const parts = questionParts(result);
  if (parts.length > 0) out.push("", "By question: " + parts.map((q) => `${q.name} **${q.verdict}**`).join(" · ") + ".");
  if (result.colors.length > 0) out.push("", "| Vision | Min ΔE | Closest pair | Floor | Result |", "| --- | --- | --- | --- | --- |");
  for (const v of result.colors.length > 0 ? result.perVision : []) {
    const pair = v.closestPair
      ? `${v.closestPair[0] + 1} (${code(hex(v.closestPair[0]))}) and ${v.closestPair[1] + 1} (${code(hex(v.closestPair[1]))})`
      : "n/a";
    const state = v.pass ? "pass" : v.enforcement === "warn" ? "WARN" : "FAIL";
    out.push(`| ${v.mode} | ${num(v.minDeltaE, 1, v.floor)} | ${pair} | ${v.floor} | ${state} |`);
  }
  const szafir = discriminabilityLine(result);
  if (szafir) out.push("", szafir);
  for (const sv of milder(result)) {
    out.push("");
    out.push(`Milder ${sv.mode} (severity ${sv.worstSeverity}, Machado 2009): slots ${sv.closestPair![0] + 1} and ${sv.closestPair![1] + 1} are ΔE ${num(sv.minDeltaE, 2, sv.floor)} apart, below the floor of ${sv.floor}. Information only: Machado's tritan is an approximation.`);
  }
  for (const sv of result.severity ?? []) {
    const b = sv.modelBoundary;
    const d = sv.dichromacyBoundary;
    if (b && !(Math.min(b.machado09, b.brettel10) >= sv.floor + 2 && !sv.belowFloor)) {
      out.push(`Tritan model boundary: Machado 0.9 and Brettel 1.0 differ by ΔE ${num(Math.abs(b.jump), 2)} on slots ${b.pair[0] + 1} and ${b.pair[1] + 1} (${num(b.machado09, 2)} to ${num(b.brettel10, 2)}). That jump is the model change, not a severity, and the worst-severity sweep does not count it.`);
    }
    if (d && (!b || d.pair[0] !== b.pair[0] || d.pair[1] !== b.pair[1])) {
      out.push(`Tritan model boundary on the failing pair: slots ${d.pair[0] + 1} and ${d.pair[1] + 1} move by ΔE ${num(Math.abs(d.jump), 2)} from Machado 0.9 (${num(d.machado09, 2)}) to Brettel 1.0 (${num(d.brettel10, 2)}). The dichromacy verdict uses Brettel.`);
    }
  }
  const low = result.contrast.filter((c) => !c.pass);
  out.push("");
  if (result.contrast.length === 0) {
    // A ramp-only audit: no series to hold to the background floor.
  } else if (low.length === 0) {
    const worst = result.contrast.reduce((a, b) => (b.ratio < a.ratio ? b : a), result.contrast[0]!);
    out.push(`Contrast against the background: lowest ${num(worst.ratio, 2, result.floors.minContrast)}:1 (slot ${worst.index + 1}), floor ${result.floors.minContrast}:1. APCA Lc ${num(worst.apcaLc, 1)} (advisory; positive means the mark is darker). All pass.`);
  } else {
    out.push(`Contrast against the background (WCAG 2.2 SC 1.4.11), ${plural(low.length, "slot")} below the floor:`);
    out.push("");
    out.push("| Slot | Color | Contrast | Needs |");
    out.push("| --- | --- | --- | --- |");
    for (const c of low) out.push(`| ${c.index + 1} | ${code(c.hex)} | ${num(c.ratio, 2, result.floors.minContrast)}:1 | ${result.floors.minContrast}:1 |`);
  }
  const pc = result.pairContrast;
  if (pc.lowestPair) {
    out.push("");
    const pcWarn = result.findings.some((f) => f.check === "pair-contrast" && f.level === "warn");
    const need = pc.floor > 0 ? `, floor ${pc.floor}:1, ${pc.pass ? "pass" : pcWarn ? "warning (the data is also in a table)" : "FAIL"}` : " (no floor set)";
    out.push(`Contrast between series: lowest ${num(pc.min, 2)}:1, slots ${pc.lowestPair[0] + 1} and ${pc.lowestPair[1] + 1}${need}.`);
  }
  for (const r of result.ramps ?? []) {
    out.push("");
    out.push(`**${r.kind[0]!.toUpperCase() + r.kind.slice(1)} ramp:** ${r.pass ? "pass" : "FAIL"}. ${r.colors.map((c) => code(c.hex)).join(" ")}`);
    out.push("");
    out.push("| Vision | Closest steps | ΔE | Floor | Result |");
    out.push("| --- | --- | --- | --- | --- |");
    for (const v of r.steps) {
      const pair = v.closestStep ? `${v.closestStep[0] + 1} and ${v.closestStep[1] + 1}` : "n/a";
      const floor = v.mode === "grayscale" ? result.floors.minDeltaEGray : result.floors.minStepDeltaE;
      const state = v.pass ? "pass" : v.level === "warn" ? "WARN" : "FAIL";
      out.push(`| ${v.mode} | ${pair} | ${num(v.minDeltaE, 1, floor)} | ${floor} | ${state} |`);
    }
    if (!r.ordered) out.push("", `Lightness is out of order at steps ${r.disorder.map(([a, b]) => `${a + 1} to ${b + 1}`).join(", ")}.`);
    for (const a of r.arms ?? []) {
      if (!a.pass) out.push("", `Under ${a.mode} the two sides meet: steps ${a.closestPair[0] + 1} and ${a.closestPair[1] + 1}, ΔE ${num(a.minDeltaE, 2, result.floors.minDeltaECvd)}.`);
    }
  }
  if (result.text.length > 0) {
    out.push("");
    out.push("| Text role | Color | Contrast | Needs |");
    out.push("| --- | --- | --- | --- |");
    for (const t of result.text) {
      const ratio = `${num(t.ratio, 2, result.floors.minTextContrast)}:1${t.pass ? "" : " FAIL"}`;
      out.push(`| ${cell(t.role)} | ${code(t.hex)} | ${ratio} | ${result.floors.minTextContrast}:1 |`);
    }
  }
  if (result.semantic.length > 0) {
    out.push("");
    out.push("| Semantic role | Color | Status | Why |");
    out.push("| --- | --- | --- | --- |");
    for (const s of result.semantic) out.push(`| ${cell(s.role)} | ${code(s.hex)} | ${s.status} | ${cell(s.reason ?? "")} |`);
  }
  const sug = result.suggestions ?? [];
  if (sug.length > 0) {
    out.push("");
    out.push("Suggested fixes: a nearby OKLCH color (lightness, chroma, and hue) that clears the slot with no new hard failure. Try one, then re-run. Locked slots are not moved.");
    out.push("");
    out.push("| Slot | Now | Try | Lightness | Hue | Chroma |");
    out.push("| --- | --- | --- | --- | --- | --- |");
    for (const s of sug) {
      const tryCell = s.to ? code(s.to) : cell(s.note ?? "");
      out.push(`| ${s.slot + 1} | ${code(s.from)} | ${tryCell} | ${s.deltaL > 0 ? "+" : ""}${s.deltaL.toFixed(3)} | ${s.deltaH > 0 ? "+" : ""}${s.deltaH.toFixed(0)}° | ${s.deltaC > 0 ? "+" : ""}${s.deltaC.toFixed(3)} |`);
    }
  }
  if (result.findings.length > 0) {
    out.push("");
    out.push("<details><summary>Every finding</summary>");
    out.push("");
    for (const f of result.findings) out.push(`- ${f.message}`);
    out.push("");
    out.push("</details>");
  }
  out.push("");
  return out.join("\n");
}

/** Render a result (themed or not) as GitHub-flavored Markdown. */
export function renderMarkdown(result: AnyResult): string {
  // Sections that are absent leave their spacer behind; keep one blank line.
  return markdownOf(result).replace(/\n{3,}/g, "\n\n");
}

function markdownOf(result: AnyResult): string {
  if (!("themes" in result)) return one(result, "### Chart color audit:");
  const runs = runsOf(result);
  const failed = runs.filter((r) => r.result.verdict === "fail").map((r) => r.theme);
  const warned = runs.filter((r) => r.result.verdict === "warn").map((r) => r.theme);
  const summary =
    failed.length > 0
      ? `${failed.length} of ${runs.length} themes failed: ${failed.join(", ")}.`
      : warned.length > 0
        ? `${warned.length} of ${runs.length} themes warned: ${warned.join(", ")}.`
        : `All ${runs.length} themes clear.`;
  const head = [`### Chart color audit: ${result.verdict}`, "", summary, ""];
  return head.join("\n") + runs.map((r) => one(r.result, `#### Theme ${cell(r.theme)}:`)).join("\n");
}
