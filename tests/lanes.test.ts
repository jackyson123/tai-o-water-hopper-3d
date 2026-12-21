import { describe, expect, it } from "vitest";
import { COLS, laneToZ, colToX, xToCol } from "../src/lib/game/constants";
import { LaneGenerator, boatAtX, difficultyAt, pierColumnSafe } from "../src/lib/game/lanes";
import type { LaneDef } from "../src/lib/game/types";

function generateRun(seed: number, count: number): LaneDef[] {
  const gen = new LaneGenerator(seed);
  const lanes: LaneDef[] = [];
  for (let i = 0; i < count; i += 1) lanes.push(gen.next(i));
  return lanes;
}

describe("coordinate helpers", () => {
  it("maps columns symmetrically around zero and round-trips", () => {
    expect(colToX(0)).toBeCloseTo(-3.24, 6);
    expect(colToX(2)).toBe(0);
    expect(colToX(4)).toBeCloseTo(3.24, 6);
    for (let c = 0; c < COLS; c += 1) expect(xToCol(colToX(c))).toBe(c);
    expect(xToCol(99)).toBe(COLS - 1);
    expect(xToCol(-99)).toBe(0);
    expect(laneToZ(0)).toBe(0);
    expect(laneToZ(3)).toBeLessThan(laneToZ(2));
  });
});

describe("lane generator", () => {
  it("is deterministic for a given seed", () => {
    const a = generateRun(1234, 80);
    const b = generateRun(1234, 80);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it("varies between seeds", () => {
    const a = generateRun(1234, 60).slice(5);
    const b = generateRun(9876, 60).slice(5);
    expect(JSON.stringify(a)).not.toBe(JSON.stringify(b));
  });

  it("opens with a safe scripted run of five lanes", () => {
    const lanes = generateRun(77, 5);
    expect(lanes.map((l) => l.index)).toEqual([0, 1, 2, 3, 4]);
    expect(lanes[0].kind).toBe("pier");
    expect(lanes[0].obstacles).toEqual([]);
    expect(lanes[1].collectibles[0]).toMatchObject({ col: 2, kind: "jar" });
    expect(lanes[2].kind).toBe("barrel");
    expect(lanes[2].barrels.map((b) => b.col)).toEqual([1, 2, 3, 4]);
    expect(lanes[3].collectibles[0]).toMatchObject({ col: 2, kind: "fish" });
    expect(lanes[4].kind).toBe("sampan");
    expect(lanes[4].boats).toHaveLength(1);
  });

  it("keeps every generated lane survivable and never traps the player (200 lanes × 25 seeds)", () => {
    for (let s = 1; s <= 25; s += 1) {
      const lanes = generateRun(s * 7919, 200);
      for (let i = 0; i < lanes.length; i += 1) {
        const lane = lanes[i];
        if (lane.kind === "pier") {
          const safeCols = [0, 1, 2, 3, 4].filter((c) => pierColumnSafe(lane, c));
          expect(safeCols.length, `seed ${s} lane ${i} pier free cols`).toBeGreaterThanOrEqual(1);
          expect(lane.bridge ? safeCols.every((c) => c >= 1 && c <= 3) : true).toBe(true);
          // collectibles never sit on an obstacle or in water
          for (const c of lane.collectibles) expect(pierColumnSafe(lane, c.col)).toBe(true);
          expect(lane.obstacles.length).toBeLessThanOrEqual(2);
        } else if (lane.kind === "sampan") {
          expect(lane.boats.length).toBeGreaterThanOrEqual(1);
          expect(lane.boats.length).toBeLessThanOrEqual(2);
          for (const b of lane.boats) {
            expect(b.speed).toBeGreaterThan(1);
            expect(Math.abs(b.x)).toBeLessThanOrEqual(7.8);
            expect(Math.abs(b.dir)).toBe(1);
          }
        } else {
          expect(lane.barrels.length).toBeGreaterThanOrEqual(3);
          expect(lane.barrels.length).toBeLessThanOrEqual(4);
          for (const c of lane.collectibles) {
            expect(lane.barrels.some((b) => b.col === c.col)).toBe(true);
          }
          expect(lanes[i - 1]?.kind, `barrel after barrel at ${i}`).not.toBe("barrel");
        }
        if (i >= 2) {
          const threeWater = [lanes[i - 2], lanes[i - 1], lane].every((l) => l.kind !== "pier");
          expect(threeWater, `three water lanes in a row ending at ${i}`).toBe(false);
        }
      }
    }
  });

  it("ramps difficulty up over the first 45 lanes", () => {
    expect(difficultyAt(0)).toBe(0);
    expect(difficultyAt(5)).toBe(0);
    expect(difficultyAt(25)).toBeCloseTo(20 / 45, 5);
    expect(difficultyAt(80)).toBe(1);

    const early = generateRun(4242, 15).slice(5);
    const late = generateRun(4242, 130).slice(55);
    const lateWater = late.filter((l) => l.kind !== "pier");
    expect(early.length).toBeGreaterThan(0);
    expect(lateWater.length).toBeGreaterThan(0);
    const avgLateSpeed = lateWater.filter((l) => l.kind === "sampan").reduce((a, l) => a + l.boats[0].speed, 0) /
      Math.max(1, lateWater.filter((l) => l.kind === "sampan").length);
    const avgEarlySpeed = early.filter((l) => l.kind === "sampan").reduce((a, l) => a + l.boats[0].speed, 0) /
      Math.max(1, early.filter((l) => l.kind === "sampan").length);
    expect(avgLateSpeed).toBeGreaterThan(avgEarlySpeed);
  });

  it("finds the boat covering a world x", () => {
    const lane = generateRun(5, 5)[4];
    const boat = lane.boats[0];
    expect(boatAtX(lane, boat.x, 1.0)?.id).toBe(boat.id);
    expect(boatAtX(lane, boat.x + 1.2, 1.0)).toBeNull();
  });
});
