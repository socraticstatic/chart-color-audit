/**
 * WCAG 2.2 contrast: each mark against the background (SC 1.4.11), series
 * against each other where they touch, labels drawn on marks and tokens
 * used as text (SC 1.4.3), and whether color alone tells series apart
 * (SC 1.4.1).
 */
import { apcaContrast } from "../apca.js";
import { compositeOver, contrastRatio, type ColorRecord } from "../color.js";
import { formatMeasure } from "../format.js";
import type { Level } from "../levels.js";
import type { ChartContext, ContrastFinding, FloorsMode, PairContrastFinding, TextFinding } from "../model.js";
import { allPairs, listPairs, slotsOf } from "../pairs.js";
import { parseOrThrow } from "../validate.js";
import type { AuditContext } from "./context.js";

/** SC 1.4.1's Understanding document accepts 3:1 of lightness between series as a cue of its own. */
const USE_OF_COLOR_RATIO = 3;

/**
 * 3:1 against the background (WCAG 2.2 SC 1.4.11).
 * The floor holds unless the caller says the mark carries its meaning
 * another way: a labeled or outlined bar or area warns, and any mark warns
 * when the data is also in a table (SC 1.4.11's Understanding document:
 * "the information is available in another form"). With no chart context
 * the audit cannot know that, so it assumes what SC 1.4.11 assumes, that
 * the mark is required, and fails. Otherwise lines, points and strict mode fail.
 */
export function markContrastLevel(chart: ChartContext | null, mode: FloorsMode): Level {
  if (mode === "strict" || !chart) return "fail";
  if (chart.table === true) return "warn";
  if (chart.marks === "line" || chart.marks === "point") return "fail";
  if (chart.labeled === true || chart.outlined === true) return "warn";
  return "fail";
}

/** Each slot against the background, in slot order. */
export function markContrast(ctx: AuditContext): ContrastFinding[] {
  const { background, chart, floors } = ctx;
  const level = markContrastLevel(chart, ctx.mode);
  return ctx.colors.map((c, index) => {
    const ratio = contrastRatio(c, background);
    const apcaLc = apcaContrast(c.rgb, background.rgb);
    const pass = ratio >= floors.minContrast;
    if (!pass) {
      const measured = `contrast: slot ${index + 1} (${c.hex}) is ${formatMeasure(ratio, 2, floors.minContrast)}:1 vs. background`;
      ctx.note({ check: "contrast", slots: [index] }, measured + markContrastAdvice(ctx, level), level);
    }
    return { index, hex: c.hex, ratio, apcaLc, pass };
  });
}

/** What follows the measured ratio in a contrast finding: the rule, and what would change the level. */
function markContrastAdvice({ chart, floors }: AuditContext, level: Level): string {
  const floor = floors.minContrast;
  if (level !== "warn") {
    const rule = `(needs ≥ ${floor}:1, WCAG 2.2 SC 1.4.11).`;
    return chart
      ? ` ${rule}`
      : ` ${rule} If a label, an outline or a table carries this series, say so (chart.labeled, chart.outlined or chart.table; --labeled, --outlined or --table) and this becomes a warning.`;
  }
  const carried =
    chart?.labeled && chart?.outlined ? "labeled and outlined" : chart?.labeled ? "labeled" : chart?.outlined ? "outlined" : chart?.marks;
  const why = chart?.table
    ? "The data is also available in a table, so the mark is not the only way to read it and this is a warning."
    : `This ${carried} mark carries its meaning another way, so the fill is a warning.`;
  return `, below ${floor}:1. Advisory: WCAG 2.2 SC 1.4.11 applies the 3:1 floor where the mark itself is required to understand the content. ${why}${chart?.outlined ? " The outline itself needs 3:1 against the background." : ""}`;
}

/**
 * Contrast between every two series, measured always. It fails only above
 * a floor of 0, and series that touch (`chart.adjacent`: slices, unstroked
 * stacks) are held to the mark floor across each shared edge, after SC
 * 1.4.11's pie chart examples.
 */
export function seriesContrast(ctx: AuditContext): PairContrastFinding {
  const { colors, floors, chart } = ctx;
  const floor = chart?.adjacent ? Math.max(floors.minPairContrast, floors.minContrast) : floors.minPairContrast;
  const measured = allPairs(colors.length).map((pair) => ({ pair, ratio: contrastRatio(colors[pair[0]]!, colors[pair[1]]!) }));
  let lowest: (typeof measured)[number] | undefined;
  for (const m of measured) if (m.ratio < (lowest?.ratio ?? Infinity)) lowest = m;
  const failingPairs = measured.filter((m) => m.ratio < floor).sort((x, y) => x.ratio - y.ratio);
  const result: PairContrastFinding = {
    min: lowest?.ratio ?? Infinity,
    lowestPair: lowest ? [...lowest.pair] : null,
    floor,
    pass: failingPairs.length === 0,
    failingPairs,
  };
  if (!result.pass) {
    // SC 1.4.11's pie note: values "presented in a conforming manner" mean
    // "the slices would not be required for understanding". A table does that.
    const tableWarns = chart?.table === true && ctx.mode !== "strict";
    const n = failingPairs.length;
    ctx.note(
      { check: "pair-contrast", slots: slotsOf(failingPairs) },
      `pair contrast: ${n} pair${n === 1 ? "" : "s"} of series below ${floor}:1 against each other: ${listPairs(failingPairs, (p) => `${formatMeasure(p.ratio, 2, floor)}:1`, 6)}. Where series touch, WCAG 2.2 SC 1.4.11 asks for the floor across the shared edge.${tableWarns ? " The data is also available in a table, so the slices are not required to understand it and this is a warning (SC 1.4.11's pie chart note)." : ""}`,
      tableWarns ? "warn" : "fail"
    );
  }
  return result;
}

/** A label color drawn on the marks, against each series, at the text floor (SC 1.4.3). */
export function noteLabelContrast(ctx: AuditContext, label: ColorRecord): void {
  const floor = ctx.floors.minLabelContrast;
  ctx.colors.forEach((c, index) => {
    const ratio = contrastRatio(label, c);
    if (ratio >= floor) return;
    ctx.note(
      { check: "label-contrast", slots: [index] },
      `label: ${label.hex} on slot ${index + 1} (${c.hex}) is ${formatMeasure(ratio, 2, floor)}:1 (needs ≥ ${floor}:1, WCAG 2.2 SC 1.4.3). Text drawn on a mark is text contrast; the 3:1 mark note does not apply.`
    );
  });
}

/** Tokens rendered as UI text, against the background at the text floor (SC 1.4.3), in input order. */
export function textContrast(ctx: AuditContext): TextFinding[] {
  const { background, floors, scheme } = ctx;
  const floor = floors.minTextContrast;
  return Object.entries(ctx.input.textRoles ?? {}).map(([role, value]) => {
    const color = compositeOver(parseOrThrow(value, `text token "${role}"`, scheme), background);
    const ratio = contrastRatio(color, background);
    const apcaLc = apcaContrast(color.rgb, background.rgb);
    const pass = ratio >= floor;
    if (!pass) {
      ctx.note(
        { check: "text", slots: [], role },
        `text "${role}": ${color.hex} is ${formatMeasure(ratio, 2, floor)}:1 vs. background as UI text (needs ≥ ${floor}:1, WCAG 2.2 SC 1.4.3 — the 3:1 mark floor does not apply to text).`
      );
    }
    return { role, hex: color.hex, ratio, apcaLc, pass };
  });
}

/**
 * SC 1.4.1 (Level A): color must not be the only visual means of telling
 * series apart. Pairs under 3:1 of lightness need another cue: a label, a
 * table, or a redundant encoding. Info only.
 */
export function noteUseOfColor(ctx: AuditContext, pairs: PairContrastFinding): void {
  const { colors, chart } = ctx;
  if (colors.length < 2 || ctx.mode === "redundant-encodings" || chart?.labeled || chart?.table) return;
  if (!pairs.lowestPair || pairs.min >= USE_OF_COLOR_RATIO) return;
  const under = allPairs(colors.length).filter(([i, j]) => contrastRatio(colors[i]!, colors[j]!) < USE_OF_COLOR_RATIO).length;
  const [a, b] = pairs.lowestPair;
  ctx.note(
    { check: "use-of-color", slots: [a, b] },
    `use of color: ${under === 1 ? "one pair of series is" : `${under} pairs of series are`} under 3:1 against each other (lowest ${formatMeasure(pairs.min, 2, USE_OF_COLOR_RATIO)}:1, slots ${a + 1} and ${b + 1}), so hue alone tells them apart. WCAG 2.2 SC 1.4.1 Use of Color (Level A) then needs another visible cue: a label, a pattern, a table, or 3:1 of lightness between them. Say so with chart.labeled or chart.table, or audit in redundant-encodings mode when a dash, shape or pattern carries identity.`,
    "info"
  );
}

