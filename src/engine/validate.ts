/**
 * Input checks for `audit`. Every option is validated before any color is
 * measured, so a mistyped floor or chart flag is an error, never a silent
 * pass or fail. Errors are thrown in a fixed order, and the first one wins.
 */
import { parseColor, type ColorRecord } from "./color.js";
import type { Scheme } from "./modern-color.js";
import {
  CHART_FLAGS,
  FLOOR_KEYS,
  FLOOR_MODES,
  FLOOR_PRESETS,
  MARK_KINDS,
  type AuditInput,
  type ChartContext,
  type Floors,
  type FloorsMode,
  type GrayInput,
  type GrayPolicy,
} from "./model.js";
import type { RampKind } from "./ramps.js";

/** Bad input. Accessibility failures are never thrown: they are findings. */
export class AuditError extends Error {}

/** The options of an audit, validated, with every default applied. */
export interface AuditOptions {
  mode: FloorsMode;
  floors: Floors;
  gray: GrayPolicy;
  chart: ChartContext | null;
  scheme: Scheme;
  /** The ramps the input declares, sequential first. */
  rampKinds: RampKind[];
}

const RAMP_KINDS: readonly RampKind[] = ["sequential", "diverging"];
const RAMP_MIN_STEPS: Record<RampKind, number> = { sequential: 2, diverging: 3 };

export function resolveOptions(input: AuditInput): AuditOptions {
  const mode: FloorsMode = input.mode ?? "perceptual";
  if (!FLOOR_MODES.includes(mode)) {
    throw new AuditError(`Unknown mode "${String(mode)}" — expected one of ${FLOOR_MODES.join(", ")}`);
  }
  const floors: Floors = { ...FLOOR_PRESETS[mode], ...validFloors(input.floors) };
  const gray = normalizeGray(input.gray);
  const chart = validChart(input.chart);
  const scheme: Scheme = input.scheme ?? "light";
  const rampKinds = RAMP_KINDS.filter((k) => input[k] !== undefined);
  if (input.colors.length === 0 && rampKinds.length === 0) throw new AuditError("No colors given.");
  for (const kind of rampKinds) {
    const steps = input[kind];
    const least = RAMP_MIN_STEPS[kind];
    if (!Array.isArray(steps) || steps.length < least) {
      throw new AuditError(`${kind} needs at least ${least} steps (got ${Array.isArray(steps) ? steps.length : "none"}).`);
    }
  }
  if (input.locked !== undefined) {
    if (!Array.isArray(input.locked) || input.locked.some((n) => !Number.isInteger(n) || n < 0)) {
      throw new AuditError(`"locked" must be an array of zero-based slot indexes.`);
    }
  }
  return { mode, floors, gray, chart, scheme, rampKinds };
}

/** Floor overrides, checked: a mistyped floor must not become a silent pass or fail. */
function validFloors(floors: Partial<Floors> | undefined): Partial<Floors> {
  const out: Partial<Floors> = {};
  if (floors === undefined) return out;
  if (typeof floors !== "object" || floors === null || Array.isArray(floors)) {
    throw new AuditError(`"floors" must be an object with any of: ${FLOOR_KEYS.join(", ")}.`);
  }
  for (const [key, value] of Object.entries(floors as Record<string, unknown>)) {
    if (!isFloorKey(key)) {
      throw new AuditError(`Unknown floor "${key}". Expected one of: ${FLOOR_KEYS.join(", ")}.`);
    }
    if (value === undefined) continue;
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
      throw new AuditError(`Floor "${key}" must be a number of 0 or more (got ${JSON.stringify(value)}).`);
    }
    out[key] = value;
  }
  return out;
}

function isFloorKey(key: string): key is keyof Floors {
  return (FLOOR_KEYS as readonly string[]).includes(key);
}

/** The grayscale policy in force: `print` is `strict`, and nothing given is `advisory`. */
export function normalizeGray(value: GrayInput | undefined): GrayPolicy {
  if (value === undefined || value === "advisory") return "advisory";
  if (value === "strict" || value === "print") return "strict";
  throw new AuditError(`"gray" must be advisory, strict, or print (got ${JSON.stringify(value)}).`);
}

/** The chart context with only the switches that are on, or null when none was given. */
function validChart(chart: ChartContext | undefined): ChartContext | null {
  if (chart === undefined) return null;
  if (typeof chart !== "object" || chart === null || Array.isArray(chart)) {
    throw new AuditError(`"chart" must be an object with any of: marks, ${CHART_FLAGS.join(", ")}.`);
  }
  const marks = chart.marks;
  if (marks !== undefined && !MARK_KINDS.includes(marks)) {
    throw new AuditError(`"chart.marks" must be line, point, bar, or area (got ${JSON.stringify(marks)}).`);
  }
  for (const key of CHART_FLAGS) {
    if (chart[key] !== undefined && typeof chart[key] !== "boolean") {
      throw new AuditError(`"chart.${key}" must be a boolean.`);
    }
  }
  return chartContext(marks, chart);
}

/**
 * A chart context in canonical form: `marks` when set, then each switch
 * that is on, in `CHART_FLAGS` order. Switches that are off are left out.
 */
export function chartContext(marks: ChartContext["marks"], flags: Partial<Record<(typeof CHART_FLAGS)[number], boolean>>): ChartContext {
  const out: ChartContext = marks ? { marks } : {};
  for (const key of CHART_FLAGS) if (flags[key]) out[key] = true;
  return out;
}

export function parseOrThrow(input: string, what: string, scheme: Scheme): ColorRecord {
  const c = parseColor(input, scheme);
  if (!c) throw new AuditError(`Cannot parse ${what}: "${input}"`);
  return c;
}
