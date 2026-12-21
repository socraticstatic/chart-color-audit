/**
 * Pairwise scans. Every check that compares series walks the same pairs in
 * the same order (i < j, row by row), so ties resolve to the same pair
 * everywhere: the first pair found wins.
 */

/** Zero-based indexes of two series, the lower first. */
export type Pair = [number, number];

/** Every pair i < j of `n` items, row by row. */
export function allPairs(n: number): Pair[] {
  const out: Pair[] = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) out.push([i, j]);
  return out;
}

/** The pair with the smallest measure, and that measure. Infinity and null with fewer than two items. */
export function closestPair(n: number, measure: (i: number, j: number) => number): { min: number; pair: Pair | null } {
  let min = Infinity;
  let pair: Pair | null = null;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const d = measure(i, j);
      if (d < min) {
        min = d;
        pair = [i, j];
      }
    }
  }
  return { min, pair };
}

/** The slots a list of pairs touches, ascending, each once. */
export function slotsOf(pairs: readonly { pair: Pair }[]): number[] {
  return [...new Set(pairs.flatMap((p) => p.pair))].sort((a, b) => a - b);
}

/** "1 and 2 (0.84), 3 and 5 (1.10)": the first `limit` pairs, 1-based, then a count of the rest. */
export function listPairs<T extends { pair: Pair }>(pairs: readonly T[], value: (p: T) => string, limit: number): string {
  const shown = pairs
    .slice(0, limit)
    .map((p) => `${p.pair[0] + 1} and ${p.pair[1] + 1} (${value(p)})`)
    .join(", ");
  return pairs.length > limit ? `${shown}, and ${pairs.length - limit} more` : shown;
}
