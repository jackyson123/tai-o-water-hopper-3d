import { describe, expect, it } from "vitest";
import { FEVER_DURATION, FEVER_MULT } from "../src/lib/game/constants";
import {
  BASE_POINTS,
  comboMultiplier,
  comboProgress,
  feverMeterAt,
  formatScore,
  hopsToNextTier,
  pointsFor,
} from "../src/lib/game/scoring";

describe("combo multipliers", () => {
  it("steps x1 → x2 → x3 → x5 at 3, 6 and 10 forward hops", () => {
    expect([0, 1, 2].map(comboMultiplier)).toEqual([1, 1, 1]);
    expect([3, 4, 5].map(comboMultiplier)).toEqual([2, 2, 2]);
    expect([6, 7, 8, 9].map(comboMultiplier)).toEqual([3, 3, 3, 3]);
    expect([10, 11, 50].map(comboMultiplier)).toEqual([5, 5, 5]);
  });

  it("fills the combo bar within each tier", () => {
    expect(comboProgress(0)).toBe(0);
    expect(comboProgress(1)).toBeCloseTo(1 / 3, 5);
    expect(comboProgress(3)).toBe(0);
    expect(comboProgress(4)).toBeCloseTo(1 / 3, 5);
    expect(comboProgress(6)).toBe(0);
    expect(comboProgress(8)).toBeCloseTo(0.5, 5);
    expect(comboProgress(10)).toBe(1);
    expect(comboProgress(25)).toBe(1);
  });

  it("reports how many hops remain to the next tier", () => {
    expect(hopsToNextTier(0)).toBe(3);
    expect(hopsToNextTier(2)).toBe(1);
    expect(hopsToNextTier(3)).toBe(3);
    expect(hopsToNextTier(6)).toBe(4);
    expect(hopsToNextTier(10)).toBe(0);
  });
});

describe("points", () => {
  it("applies the combo multiplier and Fever 2x", () => {
    expect(pointsFor("hop", 0, false)).toBe(BASE_POINTS.hop);
    expect(pointsFor("hop", 3, false)).toBe(BASE_POINTS.hop * 2);
    expect(pointsFor("hop", 6, false)).toBe(BASE_POINTS.hop * 3);
    expect(pointsFor("hop", 10, false)).toBe(BASE_POINTS.hop * 5);
    expect(pointsFor("hop", 10, true)).toBe(BASE_POINTS.hop * 5 * FEVER_MULT);
    expect(pointsFor("jar", 3, false)).toBe(100);
    expect(pointsFor("fish", 10, true)).toBe(1000);
    expect(pointsFor("perfect", 6, false)).toBe(45);
  });
});

describe("fever meter", () => {
  it("maps remaining fever time to a draining bar", () => {
    expect(feverMeterAt(FEVER_DURATION)).toBe(1);
    expect(feverMeterAt(FEVER_DURATION / 2)).toBeCloseTo(0.5, 5);
    expect(feverMeterAt(0)).toBe(0);
    expect(feverMeterAt(-3)).toBe(0);
    expect(feverMeterAt(FEVER_DURATION * 2)).toBe(1);
  });
});

describe("score formatting", () => {
  it("groups thousands with commas without locale APIs", () => {
    expect(formatScore(0)).toBe("0");
    expect(formatScore(999)).toBe("999");
    expect(formatScore(1280)).toBe("1,280");
    expect(formatScore(1234567)).toBe("1,234,567");
    expect(formatScore(1280.4)).toBe("1,280");
  });
});
