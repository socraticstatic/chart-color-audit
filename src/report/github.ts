/**
 * GitHub Actions workflow commands: one ::error line per finding, placed on
 * the token or config line that defines the color when the audit ran from a
 * config file.
 */
import type { FindingCheck } from "../engine/audit.js";
import { locate, relPath, runsOf, type AnyResult } from "./shared.js";

const ADVISORY = new Set<FindingCheck>(["use-of-color", "discriminability"]);

/** Escaping for a workflow command's message. */
const data = (s: string) => s.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
/** Escaping for a workflow command's property value. */
const prop = (s: string) => data(s).replace(/:/g, "%3A").replace(/,/g, "%2C");

export function renderGithub(result: AnyResult, cwd: string): string {
  const lines: string[] = [];
  for (const run of runsOf(result)) {
    for (const f of run.result.findings) {
      // The two advisory notes fire on most palettes and never change the
      // verdict. They print in the text report and the step summary; as an
      // annotation on every run they would be noise.
      if (ADVISORY.has(f.check)) continue;
      const at = locate(run.result, f);
      const props = [
        ...(at ? [`file=${prop(relPath(at.file, cwd))}`, `line=${at.line}`] : []),
        `title=${prop(`chart-color-audit ${f.check}`)}`,
      ];
      const message = run.theme ? `[${run.theme}] ${f.message}` : f.message;
      const kind = f.level === "info" ? "notice" : f.level === "warn" ? "warning" : "error";
      lines.push(`::${kind} ${props.join(",")}::${data(message)}`);
    }
  }
  return lines.length === 0 ? "" : lines.join("\n") + "\n";
}
