import { BOAT_HALF_LEN, HOP_TIME, X_LIMIT, colToX, xToCol } from "../src/lib/game/constants";
import { pierColumnSafe } from "../src/lib/game/lanes";
import type { GameSim } from "../src/lib/game/simulation";
import type { LaneDef } from "../src/lib/game/types";

/**
 * Test-only autopilot that plays the real generated lanes forward (piers, sampans and barrels)
 * through the public GameSim input (`hop`) and settling steps. Used by the endless-world unit
 * test so the lane generator, pruning and advance generation are exercised together for 200+
 * rows without hand-crafting lanes.
 */

const DT = 1 / 60;
const BOAT_WRAP = 7.8;
const COLS = 5;
/** A hop is settled in ceil(HOP_TIME / (1/60)) = 15 simulation frames. */
const HOP_FRAMES = Math.ceil(HOP_TIME / DT);
const HOP_LEAD = HOP_FRAMES * DT;
const BOAT_TOL = 0.68;

export interface AutopilotOptions {
  targetRow: number;
  seed?: number;
  /** Called once for every new row the player reaches (and for row 0 at start). */
  onRow?: (row: number, sim: GameSim) => void;
}

export interface AutopilotResult {
  ok: boolean;
  row: number;
  reason?: string;
}

function wrapX(x: number): number {
  let v = x;
  while (v > BOAT_WRAP) v -= BOAT_WRAP * 2;
  while (v < -BOAT_WRAP) v += BOAT_WRAP * 2;
  return v;
}

function settle(sim: GameSim, maxSeconds = 1): void {
  let t = 0;
  while (sim.player.state === "hop" && sim.phase === "playing" && t < maxSeconds) {
    sim.step(DT);
    t += DT;
  }
}

function standable(lane: LaneDef, c: number): boolean {
  if (c < 0 || c >= COLS) return false;
  if (lane.kind === "pier") return pierColumnSafe(lane, c);
  if (lane.kind === "barrel") return lane.barrels.some((b) => b.col === c && b.state !== "sunk");
  return false;
}

/** Columns reachable without leaving the row (pier deck = 5 or 3 cols; barrel = existing barrels). */
function reachableCols(lane: LaneDef, fromCol: number): Set<number> {
  if (!standable(lane, fromCol)) return new Set();
  const seen = new Set<number>([fromCol]);
  const queue = [fromCol];
  while (queue.length > 0) {
    const c = queue.shift()!;
    for (const n of [c - 1, c + 1]) {
      if (!seen.has(n) && standable(lane, n)) {
        seen.add(n);
        queue.push(n);
      }
    }
  }
  return seen;
}

/** Columns where the next forward hop could land on `lane`. */
function laneTargets(lane: LaneDef): number[] {
  if (lane.kind === "pier") return [0, 1, 2, 3, 4].filter((c) => pierColumnSafe(lane, c));
  if (lane.kind === "barrel") return lane.barrels.filter((b) => b.state !== "sunk").map((b) => b.col);
  return [0, 1, 2, 3, 4];
}

/** Columns a rider drifts through after boarding a sampan at `boardCol` (until the drift limit). */
function rideSweep(boardCol: number, dir: 1 | -1): number[] {
  const sweep: number[] = [];
  if (dir === 1) for (let c = boardCol; c < COLS; c += 1) sweep.push(c);
  else for (let c = boardCol; c >= 0; c -= 1) sweep.push(c);
  return sweep;
}

/**
 * If the player arrives at column `col` of `lanes[0]` (with the following lanes in order),
 * is there still a survivable way forward through them?
 */
function viableLanding(lanes: (LaneDef | undefined)[], col: number): boolean {
  const [lane, after] = lanes;
  if (!lane) return true;
  if (lane.kind === "sampan") {
    const dir = lane.boats[0]?.dir ?? 1;
    return rideSweep(col, dir).some((q) => viableLanding(lanes.slice(1), q));
  }
  if (!standable(lane, col)) return false;
  if (!after) return true;
  const reach = reachableCols(lane, col);
  if (reach.size === 0) return false;
  const targets = laneTargets(after); // pier: safe cols, barrel: live barrels, sampan: any col
  return targets.some((q) => reach.has(q) && viableLanding(lanes.slice(1), q));
}

function prevMap(sim: GameSim): Map<number, number> | null {
  const lane = sim.lane(sim.player.row);
  if (!lane) return null;
  const start = sim.player.col;
  if (!standable(lane, start)) return null;
  const prev = new Map<number, number>([[start, -1]]);
  const queue = [start];
  while (queue.length > 0) {
    const c = queue.shift()!;
    for (const n of [c - 1, c + 1]) {
      if (!prev.has(n) && standable(lane, n)) {
        prev.set(n, c);
        queue.push(n);
      }
    }
  }
  return prev;
}

function moveTo(sim: GameSim, target: number, prev: Map<number, number>): boolean {
  if (target === sim.player.col) return true;
  const path: number[] = [];
  let c: number | undefined = target;
  while (c !== sim.player.col) {
    if (c === undefined || c === -1) return false;
    path.push(c);
    c = prev.get(c);
  }
  path.reverse();
  for (const nextCol of path) {
    const dir = nextCol < sim.player.col ? "left" : "right";
    if (!sim.hop(dir)) return false;
    settle(sim);
    if (sim.phase !== "playing" || sim.player.state !== "idle" || sim.player.col !== nextCol) return false;
  }
  return true;
}

function isRiding(sim: GameSim): boolean {
  return sim.player.state === "riding";
}

function hopForward(sim: GameSim): boolean {
  if (!sim.hop("forward")) return false;
  settle(sim);
  return sim.phase === "playing" && sim.player.state !== "hop";
}

function boatPredictedDistance(lane: LaneDef, targetX: number, lead: number): number {
  let best = Infinity;
  for (const b of lane.boats) {
    const px = wrapX(b.x + b.dir * b.speed * lead);
    best = Math.min(best, Math.abs(px - targetX));
  }
  return best;
}

/** Step until a boat (optionally only one moving in `dir`) is predicted under `col` after `lead` seconds. */
function waitForBoat(
  sim: GameSim,
  lane: LaneDef,
  col: number,
  lead: number,
  tol: number,
  maxSeconds: number,
  dir?: 1 | -1,
): boolean {
  const targetX = colToX(col);
  let t = 0;
  while (t < maxSeconds && sim.phase === "playing") {
    for (const b of lane.boats) {
      if (dir !== undefined && b.dir !== dir) continue;
      if (Math.abs(wrapX(b.x + b.dir * b.speed * lead) - targetX) <= tol) return true;
    }
    sim.step(DT);
    t += DT;
  }
  return false;
}

/**
 * Shadow ride: if we board a sampan around `landX` moving in `dir` at `speed` at hop landing
 * (which happens `lead` seconds from now), will we pass a column where a boat on `after` can
 * be jumped to before drifting past X_LIMIT?
 */
function shadowRideCanHopOff(after: LaneDef, landX: number, speed: number, dir: 1 | -1, lead: number): boolean {
  if (after.kind !== "sampan") return true;
  const horizon = (X_LIMIT - 0.2 - dir * landX) / speed;
  if (horizon <= 0) return false;
  for (let t = 0; t <= horizon + 1e-9; t += DT) {
    const x = landX + dir * speed * t;
    const targetX = colToX(xToCol(x));
    for (const b of after.boats) {
      const bx = wrapX(b.x + b.dir * b.speed * (lead + t + HOP_LEAD));
      if (Math.abs(bx - targetX) <= BOAT_TOL) return true;
    }
  }
  return false;
}

export function autoplay(sim: GameSim, opts: AutopilotOptions): AutopilotResult {
  const fail = (reason: string): AutopilotResult => ({ ok: false, row: sim.player.row, reason });
  let lastRow = -1;
  const notify = (): void => {
    if (sim.player.row !== lastRow) {
      lastRow = sim.player.row;
      opts.onRow?.(sim.player.row, sim);
    }
  };
  notify();

  while (sim.phase === "playing" && sim.player.row < opts.targetRow) {
    if (sim.player.state === "hop") {
      sim.step(DT);
      continue;
    }
    const r = sim.player.row;
    const next = sim.lane(r + 1);
    if (!next) return fail(`missing lane ${r + 1} while at row ${r}`);
    const after = sim.lane(r + 2);
    const beyond = sim.lane(r + 3);

    if (sim.player.state === "idle") {
      const cur = sim.lane(r);
      if (!cur) return fail(`missing current lane ${r}`);
      if (cur.kind !== "pier" && cur.kind !== "barrel") return fail(`idle on ${cur.kind} at row ${r}`);
      const prev = prevMap(sim);
      if (!prev) return fail(`cannot walk on current lane ${r}`);

      if (next.kind === "pier" || next.kind === "barrel") {
        const targets = laneTargets(next);
        const candidates = targets.filter((c) => prev.has(c));
        if (candidates.length === 0) return fail(`no reachable target on lane ${r + 1} (${next.kind}) from col ${sim.player.col} on ${cur.kind}`);
        const scored = candidates.map((c) => {
          const reachNext = reachableCols(next, c);
          return { c, viable: viableLanding([next, after, beyond], c), room: reachNext.size };
        });
        const viable = scored.filter((s) => s.viable);
        const pool = viable.length > 0 ? viable : scored;
        pool.sort(
          (a, b) =>
            Math.abs(a.c - sim.player.col) - Math.abs(b.c - sim.player.col) ||
            (after && after.kind === "sampan" ? 0 : b.room - a.room) ||
            a.c - b.c,
        );
        let tcol = pool[0].c;

        // Landing on a barrel can be followed directly by a sampan; pick a barrel column from
        // which the next sampan's ride still leaves a way forward, then line the boat up before
        // stepping onto the sinking barrel.
        if (next.kind === "barrel" && after && after.kind === "sampan") {
          const good = candidates
            .filter((c) => viableLanding([next, after, beyond], c) && viableLanding([after, beyond], c))
            .sort((a, b) => Math.abs(a - sim.player.col) - Math.abs(b - sim.player.col));
          if (good.length > 0) tcol = good[0];
          if (!moveTo(sim, tcol, prev)) return fail(`lateral move failed at row ${r}`);
          const maxWait = cur.kind === "barrel" ? 1.0 : 20;
          if (!waitForBoat(sim, after, tcol, 2 * HOP_LEAD, 0.62, maxWait)) return fail(`no boat lined up beyond barrel at row ${r + 2}`);
          if (!hopForward(sim) || sim.player.row !== r + 1) return fail(`failed to land on barrel lane ${r + 1}`);
          notify();
          if (!hopForward(sim) || sim.player.row !== r + 2) return fail(`failed to hop from barrel ${r + 1} onto sampan lane ${r + 2}`);
          notify();
          continue;
        }

        if (!moveTo(sim, tcol, prev)) return fail(`lateral move failed at row ${r}`);
        if (!hopForward(sim) || sim.player.row !== r + 1) return fail(`failed to land on ${next.kind} lane ${r + 1}`);
        notify();
        continue;
      }

      // Next is a sampan: pick a column whose ride reaches a usable column on `after`.
      const reachable = Array.from(prev.keys());
      const plans = reachable
        .filter((c) => viableLanding([next, after, beyond], c))
        .map((c) => ({ col: c, dist: Math.abs(c - sim.player.col), sweep: rideSweep(c, next.boats[0]?.dir ?? 1).length }))
        .sort((a, b) => a.dist - b.dist || b.sweep - a.sweep || a.col - b.col);
      if (plans.length === 0) return fail(`no viable boarding plan for sampan lane ${r + 1}`);
      const planDir = next.boats[0]?.dir ?? 1;
      const sampanSpeed = next.boats[0]?.speed ?? 2;
      let boarded = false;
      for (const plan of plans) {
        if (!moveTo(sim, plan.col, prev)) continue;
        const maxWait = cur.kind === "barrel" ? 0.9 : 12;
        const targetX = colToX(plan.col);
        let tWait = 0;
        let aligned = false;
        while (tWait < maxWait && sim.phase === "playing") {
          const under = next.boats.some(
            (b) => b.dir === planDir && Math.abs(wrapX(b.x + b.dir * b.speed * HOP_LEAD) - targetX) <= BOAT_TOL,
          );
          if (under) {
            if (after && after.kind === "sampan" && !shadowRideCanHopOff(after, targetX, sampanSpeed, planDir, HOP_LEAD)) {
              sim.step(DT);
              tWait += DT;
              continue;
            }
            aligned = true;
            break;
          }
          sim.step(DT);
          tWait += DT;
        }
        if (!aligned) continue;
        if (hopForward(sim) && sim.player.row === r + 1 && isRiding(sim)) {
          boarded = true;
          notify();
          break;
        }
        if (sim.phase !== "playing" || sim.player.row !== r) return fail(`failed to board sampan lane ${r + 1}`);
      }
      if (!boarded) return fail(`no boat arrived for sampan lane ${r + 1}`);
      continue;
    }

    if (sim.player.state === "riding") {
      // Ride until the next lane can be reached from the boat's current column AND that landing
      // column still leaves a survival path forward through the following lanes.
      let t = 0;
      const limit = 6;
      let ready = false;
      while (t < limit && sim.phase === "playing" && Math.abs(sim.player.x) <= X_LIMIT - 0.1) {
        const toCol = xToCol(sim.player.x);
        const onward = viableLanding([next, after, beyond], toCol);
        if (next.kind === "pier") {
          if (pierColumnSafe(next, toCol) && onward) {
            ready = true;
            break;
          }
        } else if (next.kind === "barrel") {
          const barrelOk = next.barrels.some((b) => b.col === toCol && b.state !== "sunk");
          if (barrelOk) {
            if (after && after.kind === "sampan") {
              // Hop off the boat onto the barrel and straight onto the sampan: line that boat up too.
              if (viableLanding([after, beyond], toCol) && boatPredictedDistance(after, colToX(toCol), 2 * HOP_LEAD) <= 0.62) {
                ready = true;
                break;
              }
            } else if (onward) {
              ready = true;
              break;
            }
          }
        } else {
          const aligned = boatPredictedDistance(next, colToX(toCol), HOP_LEAD) <= BOAT_TOL;
          if (aligned && onward) {
            ready = true;
            break;
          }
        }
        sim.step(DT);
        t += DT;
      }
      if (!ready) return fail(`riding drift / no opening from sampan lane ${r} to ${next.kind} lane ${r + 1}`);
      if (!hopForward(sim) || sim.player.row !== r + 1) return fail(`failed to hop from sampan lane ${r} to ${next.kind} lane ${r + 1}`);
      notify();
      continue;
    }

    return fail(`unexpected player state ${sim.player.state}`);
  }

  if (sim.phase !== "playing" || sim.player.row < opts.targetRow) {
    return fail(`ended at row ${sim.player.row} (${sim.phase}${sim.reason ? `: ${sim.reason}` : ""})`);
  }
  return { ok: true, row: sim.player.row };
}

export { BOAT_HALF_LEN };
