import { describe, expect, it } from "vitest";
import { VIEW_AHEAD, VIEW_BEHIND } from "../src/lib/game/constants";
import { GameSim } from "../src/lib/game/simulation";
import { autoplay } from "./autopilot";

describe("endless lane generation", () => {
  it("generates a full VIEW_AHEAD window (at least 15 rows) before the first hop", () => {
    expect(VIEW_AHEAD).toBeGreaterThanOrEqual(15);
    const sim = new GameSim();
    sim.start(101);
    expect(sim.player.row).toBe(0);
    for (let i = 0; i <= VIEW_AHEAD; i += 1) {
      const lane = sim.lane(i);
      expect(lane, `lane ${i} should be generated at the start of a run`).toBeDefined();
      expect(lane!.index).toBe(i);
    }
    // The original Row-13 bug: lanes stopped being generated after the opening 13 rows.
    expect(sim.lane(13)).toBeDefined();
    expect(sim.lane(15)).toBeDefined();
  });

  it("keeps +15 lanes generated ahead at every step while hopping through row 200+ (seed 1444)", () => {
    const sim = new GameSim();
    sim.start(1444);
    const problems: string[] = [];
    let rowsChecked = 0;
    let maxLaneCount = 0;

    const result = autoplay(sim, {
      targetRow: 200,
      onRow: (row, s) => {
        rowsChecked += 1;
        // The row the player stands on is always present.
        if (!s.lane(row)) problems.push(`row ${row}: current lane missing`);
        // Endless guarantee: the next 15 rows must already exist before the player hops into them.
        for (let i = row + 1; i <= row + VIEW_AHEAD; i += 1) {
          const lane = s.lane(i);
          if (!lane) problems.push(`row ${row}: lane ${i} missing`);
          else if (lane.index !== i) problems.push(`row ${row}: lane ${i} has wrong index ${lane.index}`);
        }
        // Pruning must keep the map bounded while never dropping the visible window.
        for (let i = Math.max(0, row - VIEW_BEHIND); i <= row + VIEW_AHEAD; i += 1) {
          if (!s.lane(i)) problems.push(`row ${row}: visible lane ${i} was pruned too early`);
        }
        maxLaneCount = Math.max(maxLaneCount, s.lanes.size);
      },
    });

    expect(result.ok, `autopilot stopped at row ${result.row}: ${result.reason ?? ""}`).toBe(true);
    expect(sim.player.row).toBeGreaterThanOrEqual(200);
    expect(sim.phase).toBe("playing");
    expect(rowsChecked).toBeGreaterThanOrEqual(201);
    expect(problems).toEqual([]);
    // Bounded memory: window (row-4 … row+15) + small prune margin.
    expect(maxLaneCount).toBeLessThanOrEqual(VIEW_AHEAD + VIEW_BEHIND + 5);
    // Even far into the run, every lane kind keeps being produced.
    const kinds = new Set<"pier" | "sampan" | "barrel">();
    for (let i = 5; i <= sim.player.row; i += 1) {
      const lane = sim.lane(i);
      if (lane) kinds.add(lane.kind);
      else {
        // Older rows may be pruned; sample recent rows only.
        break;
      }
    }
    for (let i = sim.player.row - 12; i <= sim.player.row; i += 1) {
      const lane = sim.lane(i);
      if (lane) kinds.add(lane.kind);
    }
    expect(kinds.size).toBeGreaterThanOrEqual(2);
  });
});
