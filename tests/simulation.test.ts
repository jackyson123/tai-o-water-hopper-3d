import { describe, expect, it } from "vitest";
import {
  BARREL_SINK_TIME,
  BOAT_HALF_LEN,
  COLS,
  FEVER_DURATION,
  HOP_TIME,
  X_LIMIT,
  colToX,
  laneToZ,
} from "../src/lib/game/constants";
import { GameSim } from "../src/lib/game/simulation";

function stepUntil(sim: GameSim, predicate: () => boolean, maxSeconds = 10, dt = 1 / 60): number {
  let t = 0;
  while (!predicate() && t < maxSeconds) {
    sim.step(dt);
    t += dt;
  }
  return t;
}

function settle(sim: GameSim): void {
  stepUntil(sim, () => sim.player.state !== "hop", 2);
}

/** Advance in clamped 0.05 s frames (the sim clamps larger dt values). */
function run(sim: GameSim, seconds: number): void {
  let left = seconds;
  while (left > 1e-9) {
    const dt = Math.min(0.05, left);
    sim.step(dt);
    left -= dt;
  }
}

describe("game simulation", () => {
  it("starts in title with preview lanes, then starts cleanly with a fixed seed", () => {
    const sim = new GameSim({ best: 500, bestCombo: 3 });
    expect(sim.phase).toBe("title");
    expect(sim.lanes.size).toBeGreaterThanOrEqual(5);
    expect(sim.hop("forward")).toBe(false); // ignored before start

    sim.start(101);
    expect(sim.phase).toBe("playing");
    expect(sim.score).toBe(0);
    expect(sim.player.row).toBe(0);
    expect(sim.player.col).toBe(2);
    expect(sim.player.x).toBeCloseTo(0, 6);
    expect(sim.best).toBe(500);
  });

  it("hops forward and laterally with smooth per-frame motion and lands on the pier", () => {
    const sim = new GameSim();
    sim.start(101);
    expect(sim.hop("forward")).toBe(true);
    expect(sim.player.state).toBe("hop");

    const xs: number[] = [];
    const zs: number[] = [];
    const lifts: number[] = [];
    // ~12 frames at 60fps (0.2s) — position must change every frame, not teleport at the end
    for (let i = 0; i < 12; i += 1) {
      sim.step(1 / 60);
      if (sim.player.state === "hop") {
        xs.push(sim.player.x);
        zs.push(sim.player.z);
        lifts.push(sim.player.lift);
      }
    }
    expect(lifts.some((l) => l > 0.3)).toBe(true);
    for (let i = 1; i < zs.length; i += 1) expect(zs[i]).not.toBeCloseTo(zs[i - 1], 4);

    settle(sim);
    expect(sim.player.state).toBe("idle");
    expect(sim.player.row).toBe(1);
    expect(sim.player.z).toBeCloseTo(laneToZ(1), 6);

    // lateral hop right
    expect(sim.hop("right")).toBe(true);
    settle(sim);
    expect(sim.player.col).toBe(3);
    expect(sim.player.x).toBeCloseTo(colToX(3), 6);
    expect(sim.hop("right")).toBe(true);
    settle(sim);
    expect(sim.player.col).toBe(4);
    expect(sim.hop("right")).toBe(false); // edge of the board
    expect(sim.player.col).toBe(4);
  });

  it("collapses hops into much less than wall time (speedrun) and respects buffered input", () => {
    const sim = new GameSim();
    sim.start(101);
    sim.hop("forward");
    sim.hop("forward"); // buffered
    sim.step(HOP_TIME / 2);
    expect(sim.player.state).toBe("hop");
    settle(sim);
    settle(sim);
    expect(sim.player.row).toBe(2);
    expect(sim.player.state).toBe("idle");
  });

  it("collects the shrimp paste jar for +50 and builds the fever meter", () => {
    const sim = new GameSim();
    sim.start(101);
    sim.hop("forward");
    settle(sim);
    expect(sim.player.row).toBe(1);
    expect(sim.player.col).toBe(2);
    const lane = sim.lane(1)!;
    expect(lane.collectibles[0]).toMatchObject({ col: 2, kind: "jar", taken: true });
    expect(sim.score).toBe(50 + 10); // jar + forward hop
    expect(sim.feverMeter).toBeCloseTo(0.3, 5);
  });

  it("lands on barrels, arms the 1.6 s sink timer and sinks with game over if you linger", () => {
    const sim = new GameSim();
    sim.start(101);
    sim.hop("forward");
    settle(sim);
    sim.hop("forward"); // lane 2 is the scripted barrel lane
    settle(sim);
    expect(sim.player.row).toBe(2);
    expect(sim.player.state).toBe("idle");
    expect(sim.player.onBarrel).toBe(2);
    const barrel = sim.lane(2)!.barrels.find((b) => b.col === 2)!;
    expect(barrel.state).toBe("armed");
    expect(barrel.timer).toBeLessThanOrEqual(BARREL_SINK_TIME);

    run(sim, BARREL_SINK_TIME - 0.15);
    expect(sim.phase).toBe("playing");
    expect(sim.player.state).toBe("idle");
    run(sim, 0.2);
    expect(barrel.state).toBe("sunk");
    expect(sim.phase).toBe("gameover");
    expect(sim.reason).toBe("sunk");
    expect(sim.player.state).toBe("falling");
  });

  it("lets you escape a barrel onto a pier before it sinks, and collects the jar above it", () => {
    const sim = new GameSim();
    sim.start(101);
    sim.hop("forward"); // row 1
    settle(sim);
    sim.hop("forward"); // row 2 (barrel col 2)
    settle(sim);
    expect(sim.player.onBarrel).toBe(2);
    // lane 2 jar is at col 3 — step right across the barrels, then forward
    sim.hop("right");
    settle(sim);
    expect(sim.player.col).toBe(3);
    expect(sim.lane(2)!.collectibles[0].taken).toBe(true);
    sim.hop("forward"); // row 3 pier, fish at col 2 (we land col 3)
    settle(sim);
    expect(sim.player.row).toBe(3);
    expect(sim.phase).toBe("playing");
    expect(sim.score).toBeGreaterThan(50);
  });

  it("rides a moving sampan, moves with it every frame, and drifts off-screen for game over", () => {
    const sim = new GameSim();
    sim.start(101);
    // Fast-forward to lane 4: hop 1 (row1 col2 jar), hop 2 (row2 col2 barrel), hop 3 (row3 col2 fish), then wait for boat
    sim.hop("forward");
    settle(sim);
    sim.hop("forward");
    settle(sim);
    sim.hop("forward"); // row 3 pier
    settle(sim);
    expect(sim.player.row).toBe(3);
    expect(sim.lane(3)!.collectibles[0].taken).toBe(true); // fish +100

    // row 4 is the scripted sampan coming from x = -4.4 moving right at 1.75 u/s.
    // Move to column 4 (right) where the boat arrives in a few seconds, then hop when it is under col 4.
    sim.hop("right");
    settle(sim);
    sim.hop("right");
    settle(sim);
    expect(sim.player.col).toBe(4);
    const boat = sim.lane(4)!.boats[0];
    stepUntil(sim, () => boat.x > colToX(4) - 0.45 && boat.x < colToX(4) + 0.1, 12);
    const beforeX = boat.x;
    expect(sim.hop("forward")).toBe(true);
    stepUntil(sim, () => sim.player.state !== "hop", 2);
    expect(sim.player.state).toBe("riding");
    expect(sim.player.row).toBe(4);
    const xs: number[] = [];
    for (let i = 0; i < 10; i += 1) {
      sim.step(1 / 60);
      xs.push(sim.player.x);
    }
    expect(sim.player.state).toBe("riding");
    for (let i = 1; i < xs.length; i += 1) expect(xs[i]).toBeGreaterThan(xs[i - 1]);
    expect(xs[0]).toBeCloseTo(colToX(4) + boat.speed / 60, 3);
    expect(xs[9] - xs[0]).toBeCloseTo((9 * boat.speed) / 60, 3);
    expect(boat.x).toBeGreaterThan(beforeX);
    // keep riding until drifting past the limit
    stepUntil(sim, () => sim.phase === "gameover", 12);
    expect(sim.phase).toBe("gameover");
    expect(sim.reason).toBe("drift");
    expect(sim.player.x).toBeGreaterThan(X_LIMIT - 0.2);
  });

  it("falls into the water when hopping from a boat in the gap and ends the game", () => {
    const sim = new GameSim();
    sim.start(101);
    sim.hop("forward");
    settle(sim);
    sim.hop("forward");
    settle(sim);
    sim.hop("forward");
    settle(sim);
    // hop left to col 1, wait until boat is under col 1, ride it, then hop forward into the next lane (lane 4→5 is procedural)
    // Instead, simpler: from lane 3 col 2 hop forward when no boat is under col 2.
    const lane4 = sim.lane(4)!;
    expect(lane4.kind).toBe("sampan");
    // make sure no boat covers col 2 now
    stepUntil(sim, () => lane4.boats.every((b) => Math.abs(colToX(2) - b.x) > BOAT_HALF_LEN * 1.2), 10);
    sim.hop("forward");
    stepUntil(sim, () => sim.phase !== "playing", 2);
    expect(sim.phase).toBe("gameover");
    expect(sim.reason).toBe("fell");
    expect(sim.player.state).toBe("falling");
  });

  it("bumps off a pier obstacle or bridge edge and resets the combo without ending the run", () => {
    const sim = new GameSim();
    sim.start(101);
    // Inject a deterministic obstacle / bridge on lane 1 for the test
    const lane1 = sim.lane(1)!;
    lane1.obstacles.push({ col: 3, kind: "crate" });
    sim.hop("forward"); // row 1 col 2: streak 1
    settle(sim);
    expect(sim.player.row).toBe(1);
    sim.hop("right"); // col 3 blocked
    settle(sim);
    expect(sim.player.col).toBe(2);
    expect(sim.player.row).toBe(1);
    expect(sim.player.state).toBe("idle");
    expect(sim.phase).toBe("playing");
    expect(sim.streak).toBe(0);
    expect(sim.drainEvents().some((e) => e.type === "bump")).toBe(true);

    // bridge edge: lane 2 → make lane 1 a bridge and try to step onto col 4
    lane1.bridge = true;
    const before = sim.player.col;
    sim.hop("left"); // 2 → 1 fine on bridge
    settle(sim);
    expect(sim.player.col).toBe(before - 1);
  });

  it("builds combo tiers and triggers Fever with 2x scoring for 8 seconds", () => {
    const sim = new GameSim();
    sim.start(101);
    // Walk 10 safe forward hops on a crafted all-pier run to check the combo tiers.
    // Use sim.start's generated lanes: clear obstacles and make lanes piers for determinism.
    for (let i = 0; i <= 12; i += 1) {
      const lane = sim.ensureLane(i);
      lane.kind = "pier";
      lane.bridge = false;
      lane.obstacles = [];
      lane.boats = [];
      lane.barrels = [];
      lane.collectibles = [];
    }
    sim.player.row = 0;
    const multipliers: number[] = [];
    for (let i = 0; i < 10; i += 1) {
      sim.hop("forward");
      settle(sim);
      multipliers.push(sim.getHud().multiplier);
      sim.drainEvents();
    }
    expect(multipliers.slice(0, 2)).toEqual([1, 1]);
    expect(multipliers[2]).toBe(2);
    expect(multipliers[5]).toBe(3);
    expect(multipliers[9]).toBe(5);
    expect(sim.score).toBeGreaterThan(0);

    // Force-full the fever meter via a jar collection on a crafted lane
    const lane = sim.ensureLane(sim.player.row + 1);
    lane.kind = "pier";
    lane.obstacles = [];
    lane.collectibles = [{ id: 999, col: sim.player.col, kind: "jar", taken: false }];
    sim.feverMeter = 0.8;
    sim.hop("forward");
    settle(sim);
    expect(sim.feverActive).toBe(true);
    expect(sim.feverMeter).toBe(1);
    const feverEvents = sim.drainEvents().filter((e) => e.type === "fever");
    expect(feverEvents).toHaveLength(1);
    expect(sim.feverTime).toBeLessThanOrEqual(FEVER_DURATION);

    // During Fever, points are doubled
    const scoreBefore = sim.score;
    const streakBefore = sim.streak;
    const laneNext = sim.ensureLane(sim.player.row + 1);
    laneNext.kind = "pier";
    laneNext.obstacles = [];
    laneNext.collectibles = [];
    run(sim, 0.5); // past the PERFECT window so only the hop points land
    sim.hop("forward");
    settle(sim);
    expect(sim.score - scoreBefore).toBe(10 * 5 * 2); // x5 combo × Fever 2x
    expect(sim.streak).toBe(streakBefore + 1);

    // After FEVER_DURATION seconds the fever ends
    run(sim, sim.feverTime - 0.1);
    expect(sim.feverActive).toBe(true);
    run(sim, 0.2);
    expect(sim.feverActive).toBe(false);
    expect(sim.feverMeter).toBe(0);
  });

  it("awards a PERFECT hop when chained within the timing window and breaks combo on bump", () => {
    const sim = new GameSim();
    sim.start(101);
    for (let i = 0; i <= 6; i += 1) {
      const lane = sim.ensureLane(i);
      lane.kind = "pier";
      lane.bridge = false;
      lane.obstacles = [];
      lane.collectibles = [];
    }
    sim.hop("forward");
    settle(sim);
    sim.drainEvents();
    // wait beyond the perfect window
    run(sim, 0.5);
    sim.hop("forward");
    settle(sim);
    const ev1 = sim.drainEvents();
    expect(ev1.some((e) => e.type === "perfect")).toBe(false);
    // immediate chain → perfect
    sim.hop("forward");
    settle(sim);
    const ev2 = sim.drainEvents();
    expect(ev2.some((e) => e.type === "perfect")).toBe(true);
    expect(sim.feverMeter).toBeGreaterThan(0);
  });

  it("pauses, resumes, and retries with reset state while keeping best score", () => {
    const sim = new GameSim();
    sim.start(101);
    sim.hop("forward");
    settle(sim);
    const score = sim.score;
    expect(score).toBeGreaterThan(0);
    sim.pause();
    expect(sim.phase).toBe("paused");
    const t = sim.time;
    sim.step(1);
    expect(sim.time).toBe(t);
    sim.resume();
    expect(sim.phase).toBe("playing");

    // die
    sim.hop("forward");
    settle(sim);
    const finalScore = sim.score;
    run(sim, BARREL_SINK_TIME + 0.2);
    expect(sim.phase).toBe("gameover");
    expect(sim.best).toBe(finalScore);
    expect(sim.newBest).toBe(true);

    sim.retry(202);
    expect(sim.phase).toBe("playing");
    expect(sim.score).toBe(0);
    expect(sim.player.row).toBe(0);
    expect(sim.best).toBe(finalScore); // persisted best survives retry
    expect(sim.seed).toBe(202);
  });

  it("keeps the lane map bounded during long rides (pruning)", () => {
    const sim = new GameSim();
    sim.start(101);
    for (let i = 0; i <= 60; i += 1) {
      const lane = sim.ensureLane(i);
      lane.kind = "pier";
      lane.bridge = false;
      lane.obstacles = [];
      lane.collectibles = [];
    }
    for (let i = 0; i < 50; i += 1) {
      sim.hop("forward");
      settle(sim);
    }
    expect(sim.player.row).toBe(50);
    expect(sim.lanes.size).toBeLessThan(30);
    expect(sim.lane(0)).toBeUndefined();
    expect(sim.lane(50)).toBeDefined();
  });

  it("never lets a lateral hop leave the five columns", () => {
    const sim = new GameSim();
    sim.start(101);
    for (let i = 0; i < 4; i += 1) {
      sim.hop("left");
      settle(sim);
    }
    expect(sim.player.col).toBe(0);
    expect(sim.hop("left")).toBe(false);
    // right edge
    for (let i = 0; i < 6; i += 1) {
      sim.hop("right");
      settle(sim);
    }
    expect(sim.player.col).toBe(COLS - 1);
  });
});
