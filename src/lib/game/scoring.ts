import { FEVER_DURATION, FEVER_MULT } from "./constants";
import type { CollectibleKind } from "./types";

/** Combo tiers: consecutive forward hops take the multiplier x1 → x2 → x3 → x5. */
export const COMBO_TIERS = [1, 2, 3, 5] as const;
export const COMBO_THRESHOLDS = [3, 6, 10] as const; // streaks that unlock x2, x3, x5

export const BASE_POINTS = {
  hop: 10,
  perfect: 15,
  jar: 50,
  fish: 100,
} as const;

export const FEVER_GAIN = {
  jar: 0.3,
  fish: 0.05,
  perfect: 0.1,
} as const;

export function comboMultiplier(streak: number): number {
  if (streak >= COMBO_THRESHOLDS[2]) return 5;
  if (streak >= COMBO_THRESHOLDS[1]) return 3;
  if (streak >= COMBO_THRESHOLDS[0]) return 2;
  return 1;
}

/** Progress bar within the current tier (0..1). */
export function comboProgress(streak: number): number {
  if (streak >= COMBO_THRESHOLDS[2]) return 1;
  if (streak >= COMBO_THRESHOLDS[1]) {
    return (streak - COMBO_THRESHOLDS[1]) / (COMBO_THRESHOLDS[2] - COMBO_THRESHOLDS[1]);
  }
  if (streak >= COMBO_THRESHOLDS[0]) {
    return (streak - COMBO_THRESHOLDS[0]) / (COMBO_THRESHOLDS[1] - COMBO_THRESHOLDS[0]);
  }
  return streak / COMBO_THRESHOLDS[0];
}

/** Streak still needed for the next multiplier (0 when already at x5). */
export function hopsToNextTier(streak: number): number {
  if (streak >= COMBO_THRESHOLDS[2]) return 0;
  if (streak >= COMBO_THRESHOLDS[1]) return COMBO_THRESHOLDS[2] - streak;
  if (streak >= COMBO_THRESHOLDS[0]) return COMBO_THRESHOLDS[1] - streak;
  return COMBO_THRESHOLDS[0] - streak;
}

export type PointKind = keyof typeof BASE_POINTS;

export function pointsFor(kind: PointKind, streak: number, fever: boolean): number {
  const mult = comboMultiplier(streak) * (fever ? FEVER_MULT : 1);
  return BASE_POINTS[kind] * mult;
}

export function feverGainFor(kind: CollectibleKind | "perfect"): number {
  return FEVER_GAIN[kind];
}

/** Remaining fever meter after the given elapsed seconds of an active fever. */
export function feverMeterAt(feverTime: number): number {
  return Math.max(0, Math.min(1, feverTime / FEVER_DURATION));
}

export function formatScore(n: number): string {
  // Fixed, locale-independent grouping so SSR and browser always agree (no toLocaleString).
  return String(Math.max(0, Math.round(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}
