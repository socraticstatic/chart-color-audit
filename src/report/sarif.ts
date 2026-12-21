/** SARIF 2.1.0, for GitHub code scanning (github/codeql-action/upload-sarif). */
import type { FindingCheck } from "../engine/audit.js";
import { ADVISORY_CHECKS, locate, relPath, runsOf, type AnyResult } from "./shared.js";

const HELP = "https://github.com/socraticstatic/chart-color-audit#floors";

const RULES: { id: FindingCheck; name: string; text: string }[] = [
  { id: "separation", name: "ColorSeparation", text: "Two palette colors are closer than the separation floor (OKLab ΔE) under normal vision or a simulated color vision deficiency." },
  { id: "contrast", name: "NonTextContrast", text: "A palette color is below the non-text contrast floor against the background (WCAG 2.2 SC 1.4.11)." },
  { id: "pair-contrast", name: "SeriesContrast", text: "Two series are below the contrast floor against each other where they share an edge." },
  { id: "semantic", name: "SemanticRole", text: "A semantic role color fails contrast or collides with a palette color." },
  { id: "text", name: "TextContrast", text: "A token used as UI text is below the text contrast floor (WCAG 2.2 SC 1.4.3)." },
  { id: "ramp-order", name: "RampOrder", text: "A sequential ramp's lightness does not run one way, or a diverging arm does not run toward the midpoint." },
  { id: "ramp-step", name: "RampStep", text: "Two adjacent steps of a ramp are closer than the step floor (OKLab ΔE) under some simulation." },
  { id: "ramp-arms", name: "RampArms", text: "The two arms of a diverging ramp read as one under a color vision deficiency. Every cross-arm pair is compared." },
  { id: "gamut", name: "OutOfGamut", text: "An input color is outside sRGB. The reported hex is the CSS Color 4 gamut mapping, and the separation gate uses that sRGB color. The specified wide-gamut distance is advisory and does not change the verdict." },
  { id: "grid", name: "GridSeparation", text: "A series color is closer than the grid floor to the gridline or axis color." },
  { id: "label-contrast", name: "LabelOnFill", text: "Text drawn on a mark is below the text contrast floor against that mark." },
  { id: "thin-mark", name: "ThinMarkSeparation", text: "A line or point pair clears the hard floor but sits under the advisory small-mark separation." },
  { id: "use-of-color", name: "UseOfColor", text: "Advisory: two series are under 3:1 against each other, so hue alone tells them apart and WCAG 2.2 SC 1.4.1 needs another visible cue (a label, a pattern, a table, or 3:1 of lightness). Never changes the verdict." },
  { id: "discriminability", name: "Discriminability", text: "Advisory: Szafir 2017's model predicts that fewer than half of viewers with normal color vision see a difference between two series at the largest mark size the study tested. Never changes the verdict." },
];

/** A rule's default SARIF level: note for advisory checks, warning for gamut and thin-mark, error otherwise. */
function defaultLevel(id: FindingCheck): "note" | "warning" | "error" {
  if (ADVISORY_CHECKS.has(id)) return "note";
  return id === "gamut" || id === "thin-mark" ? "warning" : "error";
}

export function renderSarif(result: AnyResult, cwd: string, version: string): string {
  const results = runsOf(result).flatMap((run) =>
    run.result.findings.map((f) => {
      const at = locate(run.result, f);
      return {
        ruleId: f.check,
        ruleIndex: RULES.findIndex((r) => r.id === f.check),
        level: f.level === "info" ? "note" : f.level === "warn" ? "warning" : "error",
        message: { text: run.theme ? `[${run.theme}] ${f.message}` : f.message },
        ...(at
          ? {
              locations: [
                {
                  physicalLocation: {
                    artifactLocation: { uri: relPath(at.file, cwd) },
                    region: { startLine: at.line },
                  },
                },
              ],
            }
          : {}),
      };
    })
  );
  const sarif = {
    version: "2.1.0",
    $schema: "https://json.schemastore.org/sarif-2.1.0.json",
    runs: [
      {
        tool: {
          driver: {
            name: "chart-color-audit",
            version,
            informationUri: "https://github.com/socraticstatic/chart-color-audit",
            rules: RULES.map((r) => ({
              id: r.id,
              name: r.name,
              shortDescription: { text: r.text },
              helpUri: HELP,
              defaultConfiguration: { level: defaultLevel(r.id) },
            })),
          },
        },
        results,
      },
    ],
  };
  return JSON.stringify(sarif, null, 2) + "\n";
}
