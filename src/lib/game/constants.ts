/** Shared gameplay constants for Tai O Water Hopper 3D. Pure numbers only (no three.js import). */

export const COLS = 5;
export const COL_SPACING = 1.62;
export const LANE_SPACING = 2.35;

/** Horizontal world positions of the five hop columns: [-3.24, -1.62, 0, 1.62, 3.24]. */
export const COL_X: readonly number[] = Array.from({ length: COLS }, (_, c) => (c - 2) * COL_SPACING);

export function colToX(col: number): number {
  return (col - 2) * COL_SPACING;
}

export function laneToZ(row: number): number {
  return row === 0 ? 0 : -row * LANE_SPACING;
}

export function xToCol(x: number): number {
  const c = Math.round(x / COL_SPACING + 2);
  return Math.max(0, Math.min(COLS - 1, c));
}

/** One hop lasts 0.24 s: snappy enough to chain without feeling twitchy. */
export const HOP_TIME = 0.24;
export const HOP_HEIGHT = 0.95;

/** A hop launched within this many seconds of landing is a PERFECT hop. */
export const PERFECT_WINDOW = 0.36;

/** Floating barrels bob for 1.6 s after you land on them, then sink. */
export const BARREL_SINK_TIME = 1.6;
export const BARREL_SINK_ANIM = 0.55;

/** Riding a sampan past this |x| means you drift out to sea. */
export const X_LIMIT = 5.4;
/** Boats wrap around at this distance from the centre. */
export const BOAT_WRAP = 7.8;
export const BOAT_HALF_LEN = 1.05;

export const FEVER_DURATION = 8;
export const FEVER_MULT = 2;

/** Visual water surface height and walking-surface heights (world y). */
export const WATER_Y = 0;
export const DECK_Y = 0.5;
export const BARREL_Y = 0.52;
export const BOAT_Y = 0.32;
export const FALL_DURATION = 0.75;

export const VIEW_AHEAD = 15;
export const VIEW_BEHIND = 4;
