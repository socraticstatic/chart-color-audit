/**
 * APCA (Accessible Perceptual Contrast Algorithm), public beta 0.0.98G-4g,
 * the SAPC/APCA constants published by Myndex / APCA Research for WCAG 3 drafts.
 * https://github.com/Myndex/apca-w3
 *
 * Advisory only. The audit's contrast gate remains WCAG 2.2. Lc is signed:
 * positive means the foreground is darker than the background (dark-on-light),
 * negative means light-on-dark. The magnitude is the contrast. Polarity is
 * the part WCAG 2.x contrast ratios cannot say, and it matters on dark themes.
 *
 * `fg` and `bg` are sRGB channels in 0..1. For a chart mark against its
 * background, pass the mark as `fg`.
 */

const SRGB_TRC = 2.4;
const RCO = 0.2126729;
const GCO = 0.7151522;
const BCO = 0.072175;

const NORM_BG = 0.56;
const NORM_TXT = 0.57;
const REV_TXT = 0.62;
const REV_BG = 0.65;
const BLK_THRS = 0.022;
const BLK_CLMP = 1.414;
const SCALE_BOW = 1.14;
const SCALE_WOB = 1.14;
const LO_BOW = 0.027;
const LO_WOB = 0.027;
const DELTA_Y_MIN = 0.0005;
const LO_CLIP = 0.1;

export interface SrgbChannels {
  r: number;
  g: number;
  b: number;
}

/** Y of an sRGB color, APCA's coefficients (not the WCAG 2 Rec. 709 set). */
export function apcaLuminance(c: SrgbChannels): number {
  const f = (v: number) => Math.pow(Math.min(1, Math.max(0, v)), SRGB_TRC);
  return f(c.r) * RCO + f(c.g) * GCO + f(c.b) * BCO;
}

/**
 * Signed Lc. Returns 0 when the luminances are within the algorithm's
 * delta minimum, which it treats as no contrast.
 */
export function apcaContrast(fg: SrgbChannels, bg: SrgbChannels): number {
  let txtY = apcaLuminance(fg);
  let bgY = apcaLuminance(bg);
  if (!Number.isFinite(txtY) || !Number.isFinite(bgY)) return 0;
  // APCA-W3 clamps near-black first, then treats a tiny remaining gap as no contrast.
  if (txtY < BLK_THRS) txtY += Math.pow(BLK_THRS - txtY, BLK_CLMP);
  if (bgY < BLK_THRS) bgY += Math.pow(BLK_THRS - bgY, BLK_CLMP);
  if (Math.abs(txtY - bgY) < DELTA_Y_MIN) return 0;

  let sapc: number;
  if (bgY > txtY) {
    sapc = (Math.pow(bgY, NORM_BG) - Math.pow(txtY, NORM_TXT)) * SCALE_BOW;
    return (sapc < LO_CLIP ? 0 : sapc - LO_BOW) * 100;
  }
  sapc = (Math.pow(bgY, REV_BG) - Math.pow(txtY, REV_TXT)) * SCALE_WOB;
  return (sapc > -LO_CLIP ? 0 : sapc + LO_WOB) * 100;
}
