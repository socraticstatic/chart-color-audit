/**
 * Display numbers that are compared with a floor. Rounding half-up can print
 * a failing 2.995 as 3.00 beside "needs ≥ 3", which contradicts the verdict.
 * Extra digits are used only when the shorter rounding would cross `threshold`.
 */

/** Format `value` to `digits` places, lengthening only to stay on the same side of `threshold`. */
export function formatMeasure(value: number, digits = 2, threshold?: number): string {
  if (!Number.isFinite(value)) return "n/a";
  const crosses = (d: number): boolean => {
    if (threshold === undefined) return false;
    const shown = Number(value.toFixed(d));
    return (value < threshold && shown >= threshold) || (value >= threshold && shown < threshold);
  };
  let d = digits;
  while (d < 6 && crosses(d)) d++;
  if (!crosses(d)) return value.toFixed(d);
  // Still crossing at 6 places: floor so a miss cannot print as a pass.
  const f = 10 ** digits;
  // No added nudge: a value just under the floor must not floor up onto it.
  const floored = Math.floor(value * f) / f;
  return floored.toFixed(digits);
}
