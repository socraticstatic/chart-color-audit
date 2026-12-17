/**
 * Color-vision deficiency simulation using the published Machado, Oliveira &
 * Fernandes 2009 matrices (Table 1; severity 1.0 is dichromacy):
 * https://www.inf.ufrgs.br/~oliveira/pubs_files/CVD_Simulation/CVD_Simulation.html
 *
 * The matrices are applied in LINEAR RGB, as the paper specifies. These
 * constants are pinned by test/cvd.test.ts against the published table:
 * do not "fix" them without re-checking the primary source.
 */

export type Matrix = [
  number, number, number,
  number, number, number,
  number, number, number,
];

export const PROTAN_1: Matrix = [
  0.152286, 1.052583, -0.204868,
  0.114503, 0.786281, 0.099216,
  -0.003882, -0.048116, 1.051998,
];

export const DEUTAN_1: Matrix = [
  0.367322, 0.860646, -0.227968,
  0.280085, 0.672501, 0.047413,
  -0.011820, 0.042940, 0.968881,
];

export const TRITAN_1: Matrix = [
  1.255528, -0.076749, -0.178779,
  -0.078411, 0.930809, 0.147602,
  0.004733, 0.691367, 0.303900,
];

export type CvdType = "deutan" | "protan" | "tritan";

/**
 * Machado 2009, Table 1: the matrix for each severity 0.1 to 1.0 in steps of
 * 0.1 (index 0 is 0.1, index 9 is 1.0, which equals the *_1 constants).
 * Copied from the authors’ page, read 2026-12-08, and pinned value for value
 * by test/cvd.test.ts. Severities below 1.0 model anomalous trichromacy.
 */
export const MACHADO_TABLE: Record<CvdType, readonly Matrix[]> = {
  protan: [
    [0.856167, 0.182038, -0.038205, 0.029342, 0.955115, 0.015544, -0.002880, -0.001563, 1.004443], // 0.1
    [0.734766, 0.334872, -0.069637, 0.051840, 0.919198, 0.028963, -0.004928, -0.004209, 1.009137], // 0.2
    [0.630323, 0.465641, -0.095964, 0.069181, 0.890046, 0.040773, -0.006308, -0.007724, 1.014032], // 0.3
    [0.539009, 0.579343, -0.118352, 0.082546, 0.866121, 0.051332, -0.007136, -0.011959, 1.019095], // 0.4
    [0.458064, 0.679578, -0.137642, 0.092785, 0.846313, 0.060902, -0.007494, -0.016807, 1.024301], // 0.5
    [0.385450, 0.769005, -0.154455, 0.100526, 0.829802, 0.069673, -0.007442, -0.022190, 1.029632], // 0.6
    [0.319627, 0.849633, -0.169261, 0.106241, 0.815969, 0.077790, -0.007025, -0.028051, 1.035076], // 0.7
    [0.259411, 0.923008, -0.182420, 0.110296, 0.804340, 0.085364, -0.006276, -0.034346, 1.040622], // 0.8
    [0.203876, 0.990338, -0.194214, 0.112975, 0.794542, 0.092483, -0.005222, -0.041043, 1.046265], // 0.9
    [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998], // 1.0
  ],
  deutan: [
    [0.866435, 0.177704, -0.044139, 0.049567, 0.939063, 0.011370, -0.003453, 0.007233, 0.996220], // 0.1
    [0.760729, 0.319078, -0.079807, 0.090568, 0.889315, 0.020117, -0.006027, 0.013325, 0.992702], // 0.2
    [0.675425, 0.433850, -0.109275, 0.125303, 0.847755, 0.026942, -0.007950, 0.018572, 0.989378], // 0.3
    [0.605511, 0.528560, -0.134071, 0.155318, 0.812366, 0.032316, -0.009376, 0.023176, 0.986200], // 0.4
    [0.547494, 0.607765, -0.155259, 0.181692, 0.781742, 0.036566, -0.010410, 0.027275, 0.983136], // 0.5
    [0.498864, 0.674741, -0.173604, 0.205199, 0.754872, 0.039929, -0.011131, 0.030969, 0.980162], // 0.6
    [0.457771, 0.731899, -0.189670, 0.226409, 0.731012, 0.042579, -0.011595, 0.034333, 0.977261], // 0.7
    [0.422823, 0.781057, -0.203881, 0.245752, 0.709602, 0.044646, -0.011843, 0.037423, 0.974421], // 0.8
    [0.392952, 0.823610, -0.216562, 0.263559, 0.690210, 0.046232, -0.011910, 0.040281, 0.971630], // 0.9
    [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.011820, 0.042940, 0.968881], // 1.0
  ],
  tritan: [
    [0.926670, 0.092514, -0.019184, 0.021191, 0.964503, 0.014306, 0.008437, 0.054813, 0.936750], // 0.1
    [0.895720, 0.133330, -0.029050, 0.029997, 0.945400, 0.024603, 0.013027, 0.104707, 0.882266], // 0.2
    [0.905871, 0.127791, -0.033662, 0.026856, 0.941251, 0.031893, 0.013410, 0.148296, 0.838294], // 0.3
    [0.948035, 0.089490, -0.037526, 0.014364, 0.946792, 0.038844, 0.010853, 0.193991, 0.795156], // 0.4
    [1.017277, 0.027029, -0.044306, -0.006113, 0.958479, 0.047634, 0.006379, 0.248708, 0.744913], // 0.5
    [1.104996, -0.046633, -0.058363, -0.032137, 0.971635, 0.060503, 0.001336, 0.317922, 0.680742], // 0.6
    [1.193214, -0.109812, -0.083402, -0.058496, 0.979410, 0.079086, -0.002346, 0.403492, 0.598854], // 0.7
    [1.257728, -0.139648, -0.118081, -0.078003, 0.975409, 0.102594, -0.003316, 0.501214, 0.502102], // 0.8
    [1.278864, -0.125333, -0.153531, -0.084748, 0.957674, 0.127074, -0.000989, 0.601151, 0.399838], // 0.9
    [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.303900], // 1.0
  ],
};

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

/** sRGB gamma decode (IEC 61966-2-1). */
export function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/** sRGB gamma encode (IEC 61966-2-1). */
export function linearToSrgb(c: number): number {
  return c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

/**
 * Brettel, Viénot & Mollon 1997, tritanopia. Machado's model is an
 * approximation for tritans (its authors' word), so from 1.0 the tritan
 * dichromacy simulation is Brettel's: colors are moved along the S axis onto
 * one of two half-planes that meet at the neutral axis, anchored at 485 nm
 * and 660 nm. Constants, each pinned by test/brettel.test.ts:
 *   - RGB to LMS for the display primaries in Viénot, Brettel & Mollon 1999
 *     (eqs. 3 to 4), and the Smith-Pokorny XYZ to LMS matrix. Viénot's white
 *     is the Judd-Vos point xy 0.3157, 0.3345, not CIE D65 (xy 0.3127, 0.3290).
 *   - Judd-Vos XYZ at 485 and 660 nm: CVRL's ciexyzjv table.
 *   - The neutral axis runs through the display's white, RGB (1, 1, 1), not
 *     the paper's equal-energy E. E is not D65, so with E every grey takes a
 *     blue cast (#808080 became #817f85). libDaltonLens makes the same
 *     choice and notes that Brettel implementations, Vischeck among them,
 *     commonly do: https://github.com/DaltonLens/libDaltonLens
 */
export const VIENOT_RGB_TO_LMS: Matrix = [
  17.8824, 43.5161, 4.11935,
  3.45565, 27.1554, 3.86714,
  0.0299566, 0.184309, 1.46709,
];

export const SMITH_POKORNY_XYZ_TO_LMS: Matrix = [
  0.15514, 0.54312, -0.03286,
  -0.15514, 0.45684, 0.03286,
  0, 0, 0.01608,
];

const JUDD_VOS_485 = [0.056985, 0.16987, 0.5864];
const JUDD_VOS_660 = [0.16161, 0.061, 0.000011906];

const mul3 = (m: Matrix, v: number[]): [number, number, number] => [
  m[0] * v[0]! + m[1] * v[1]! + m[2] * v[2]!,
  m[3] * v[0]! + m[4] * v[1]! + m[5] * v[2]!,
  m[6] * v[0]! + m[7] * v[1]! + m[8] * v[2]!,
];
const cross = (u: number[], v: number[]): [number, number, number] => [
  u[1]! * v[2]! - u[2]! * v[1]!,
  u[2]! * v[0]! - u[0]! * v[2]!,
  u[0]! * v[1]! - u[1]! * v[0]!,
];
function invert(m: Matrix): Matrix {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g;
  const det = a * A + b * B + c * C;
  return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map((x) => x / det) as Matrix;
}

const neutral = mul3(VIENOT_RGB_TO_LMS, [1, 1, 1]);
const anchor485 = mul3(SMITH_POKORNY_XYZ_TO_LMS, JUDD_VOS_485);
const anchor660 = mul3(SMITH_POKORNY_XYZ_TO_LMS, JUDD_VOS_660);

/** The derived pieces of the tritan model, exported for its pin test. */
export const BRETTEL_TRITAN = {
  neutral,
  anchor485,
  anchor660,
  /** Normals of the two half-planes, each through the origin, E and its anchor. */
  plane485: cross(neutral, anchor485),
  plane660: cross(neutral, anchor660),
  lmsToRgb: invert(VIENOT_RGB_TO_LMS),
} as const;

/** Which side of the neutral axis a color falls on, in the L-M plane. */
const side = (q: number[]) => Math.sign(q[0]! * neutral[1] - q[1]! * neutral[0]);
const SIDE_485 = side(anchor485);

function brettelTritan(linear: [number, number, number]): [number, number, number] {
  const q = mul3(VIENOT_RGB_TO_LMS, linear);
  const n = side(q) === SIDE_485 ? BRETTEL_TRITAN.plane485 : BRETTEL_TRITAN.plane660;
  // Keep L and M; S is what a tritanope cannot see, so take it from the plane.
  const s = -(n[0] * q[0] + n[1] * q[1]) / n[2];
  return mul3(BRETTEL_TRITAN.lmsToRgb, [q[0], q[1], s]);
}

/** The severities Table 1 publishes, mildest first. */
export const SEVERITIES = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1] as const;
export type Severity = (typeof SEVERITIES)[number];

/**
 * Simulate color vision deficiency for an sRGB color (channels 0..1), at a
 * severity from Machado's Table 1 (default 1.0, dichromacy). Tritanopia at
 * 1.0 is Brettel 1997; every other case is Machado 2009.
 * Linearize → matrix → de-linearize → clamp.
 */
export function simulateRgb(rgb: Rgb, type: CvdType, severity: Severity = 1): Rgb {
  const i = SEVERITIES.indexOf(severity);
  if (i < 0) throw new Error(`Severity must be one of ${SEVERITIES.join(", ")} (got ${severity}).`);
  if (type === "tritan" && i === 9) {
    const [nr, ng, nb] = brettelTritan([srgbToLinear(rgb.r), srgbToLinear(rgb.g), srgbToLinear(rgb.b)]);
    const clampT = (v: number) => Math.max(0, Math.min(1, linearToSrgb(Math.max(0, Math.min(1, v)))));
    return { r: clampT(nr), g: clampT(ng), b: clampT(nb) };
  }
  const m = i === 9 ? (type === "deutan" ? DEUTAN_1 : type === "protan" ? PROTAN_1 : TRITAN_1) : MACHADO_TABLE[type][i]!;
  const r = srgbToLinear(rgb.r);
  const g = srgbToLinear(rgb.g);
  const b = srgbToLinear(rgb.b);
  const nr = m[0] * r + m[1] * g + m[2] * b;
  const ng = m[3] * r + m[4] * g + m[5] * b;
  const nb = m[6] * r + m[7] * g + m[8] * b;
  const clamp = (v: number) => Math.max(0, Math.min(1, linearToSrgb(v)));
  return { r: clamp(nr), g: clamp(ng), b: clamp(nb) };
}
