import {
  BARREL_SINK_ANIM,
  BARREL_SINK_TIME,
  BOAT_HALF_LEN,
  BOAT_WRAP,
  COLS,
  FEVER_DURATION,
  HOP_HEIGHT,
  HOP_TIME,
  PERFECT_WINDOW,
  VIEW_AHEAD,
  VIEW_BEHIND,
  X_LIMIT,
  colToX,
  laneToZ,
  xToCol,
} from "./constants";
import { LaneGenerator, boatAtX, pierColumnSafe } from "./lanes";
import { comboMultiplier, comboProgress, feverGainFor, feverMeterAt, pointsFor } from "./scoring";
import type {
  GameOverReason,
  GamePhase,
  HopDir,
  HudSnapshot,
  LaneDef,
  PlayerSnapshot,
  SimEvent,
  SurfaceKind,
} from "./types";

interface HopState {
  dir: HopDir;
  fromRow: number;
  fromCol: number;
  fromX: number;
  fromZ: number;
  toRow: number;
  toCol: number;
  toX: number;
  toZ: number;
  t: number;
  dur: number;
  perfect: boolean;
  fromBoatId: number | null;
  fromRideOffset: number;
  fromBarrelCol: number | null;
}

export interface SimOptions {
  seed?: number;
  best?: number;
  bestCombo?: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * Pure, deterministic game simulation (no three.js, no DOM). The 3D world only reads this
 * state each frame and mirrors it, and unit tests can drive it step by step.
 */
export class GameSim {
  phase: GamePhase = "title";
  seed = 1;
  gen: LaneGenerator;
  lanes = new Map<number, LaneDef>();
  generated = 0;

  score = 0;
  best = 0;
  bestCombo = 1;
  streak = 0;
  feverActive = false;
  feverTime = 0;
  feverMeter = 0;
  time = 0;
  overTime = 0;
  reason: GameOverReason | null = null;
  newBest = false;

  bufferedDir: HopDir | null = null;
  events: SimEvent[] = [];

  player = this.freshPlayer();

  constructor(opts: SimOptions = {}) {
    this.seed = opts.seed ?? 20261221;
    this.best = opts.best ?? 0;
    this.bestCombo = opts.bestCombo ?? 1;
    this.gen = new LaneGenerator(this.seed);
    // Build the opening lanes so the title screen already shows the Tai O scene.
    this.ensureAhead();
  }

  private freshPlayer() {
    return {
      col: 2,
      row: 0,
      x: colToX(2),
      z: 0,
      lift: 0,
      state: "idle" as PlayerSnapshot["state"],
      hop: null as HopState | null,
      rideBoatId: null as number | null,
      rideOffset: 0,
      onBarrel: null as number | null,
      gentleTime: 0,
      fallT: 0,
      lastDir: "forward" as HopDir,
    };
  }

  private emit(ev: SimEvent): void {
    this.events.push(ev);
  }

  drainEvents(): SimEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  ensureLane(index: number): LaneDef {
    while (this.generated <= index) {
      const lane = this.gen.next(this.generated);
      this.lanes.set(this.generated, lane);
      this.generated += 1;
    }
    return this.lanes.get(index)!;
  }

  /**
   * Keep the endless world stocked: always have lanes generated through
   * `player.row + VIEW_AHEAD`, so the 3D world never runs out of platforms ahead
   * of the player (the original Row-13 bug only generated up to the row being hopped to).
   */
  private ensureAhead(): void {
    this.ensureLane(this.player.row + VIEW_AHEAD);
  }

  lane(index: number): LaneDef | undefined {
    return this.lanes.get(index);
  }

  private resetRun(seed: number): void {
    this.seed = seed >>> 0;
    this.gen = new LaneGenerator(this.seed);
    this.lanes = new Map();
    this.generated = 0;
    this.score = 0;
    this.streak = 0;
    this.feverActive = false;
    this.feverTime = 0;
    this.feverMeter = 0;
    this.time = 0;
    this.overTime = 0;
    this.reason = null;
    this.newBest = false;
    this.bufferedDir = null;
    this.events = [];
    this.player = this.freshPlayer();
    this.ensureAhead();
  }

  start(seed?: number): void {
    const s = seed ?? Math.floor(Math.random() * 0x7fffffff) + 1;
    this.resetRun(s);
    this.phase = "playing";
    this.emit({ type: "start" });
  }

  retry(seed?: number): void {
    this.start(seed);
  }

  toTitle(): void {
    this.resetRun(this.seed);
    this.phase = "title";
  }

  pause(): void {
    if (this.phase === "playing") this.phase = "paused";
  }

  resume(): void {
    if (this.phase === "paused") this.phase = "playing";
  }

  setBest(best: number, bestCombo: number): void {
    this.best = Math.max(0, Math.floor(best));
    this.bestCombo = Math.max(1, Math.floor(bestCombo));
  }

  /** Input entry point. Buffers one hop if pressed mid-hop. */
  hop(dir: HopDir): boolean {
    if (this.phase !== "playing") return false;
    const p = this.player;
    if (p.state === "falling") return false;
    if (p.state === "hop") {
      this.bufferedDir = dir;
      return false;
    }
    return this.startHop(dir);
  }

  private startHop(dir: HopDir): boolean {
    const p = this.player;
    let toRow = p.row;
    let toCol = p.col;
    if (dir === "forward") {
      toRow = p.row + 1;
      toCol = p.state === "riding" ? xToCol(p.x) : p.col;
    } else if (dir === "left") {
      toCol = p.col - 1;
      if (toCol < 0) return false;
    } else {
      toCol = p.col + 1;
      if (toCol >= COLS) return false;
    }
    this.ensureLane(toRow);
    this.ensureLane(toRow + VIEW_AHEAD);
    const perfect = p.gentleTime > 0.0005 && p.gentleTime <= PERFECT_WINDOW;
    p.hop = {
      dir,
      fromRow: p.row,
      fromCol: p.col,
      fromX: p.x,
      fromZ: p.z,
      toRow,
      toCol,
      toX: colToX(toCol),
      toZ: laneToZ(toRow),
      t: 0,
      dur: HOP_TIME,
      perfect,
      fromBoatId: p.state === "riding" ? p.rideBoatId : null,
      fromRideOffset: p.rideOffset,
      fromBarrelCol: p.onBarrel,
    };
    p.state = "hop";
    p.rideBoatId = null;
    p.onBarrel = null;
    p.lift = 0;
    p.lastDir = dir;
    p.gentleTime = 0;
    this.emit({ type: "hop", dir, perfect });
    return true;
  }

  /** Advance the simulation. dt is clamped to a single frame budget. */
  step(dtRaw: number): void {
    if (this.phase === "paused") return;
    const dt = Math.max(0, Math.min(0.05, dtRaw));
    if (dt === 0) return;

    this.updateAmbient(dt);

    if (this.phase === "playing") {
      this.time += dt;
      this.updateFever(dt);
      this.updatePlayer(dt);
      // Cheap no-op once the window ahead exists; guarantees every rendered frame has terrain ahead.
      this.ensureAhead();
    } else {
      this.overTime += dt;
      if (this.player.state === "falling") this.player.fallT += dt;
    }
  }

  private updateFever(dt: number): void {
    if (!this.feverActive) return;
    this.feverTime -= dt;
    if (this.feverTime <= 0) {
      this.feverActive = false;
      this.feverTime = 0;
      this.feverMeter = 0;
      this.emit({ type: "feverEnd" });
    } else {
      this.feverMeter = feverMeterAt(this.feverTime);
    }
  }

  private updateAmbient(dt: number): void {
    const p = this.player;
    for (const lane of this.lanes.values()) {
      if (lane.kind === "sampan") {
        for (const boat of lane.boats) {
          boat.x += boat.dir * boat.speed * dt;
          if (boat.x > BOAT_WRAP) boat.x -= BOAT_WRAP * 2;
          else if (boat.x < -BOAT_WRAP) boat.x += BOAT_WRAP * 2;
        }
      } else if (lane.kind === "barrel") {
        for (const b of lane.barrels) {
          if (b.state === "armed") {
            b.timer -= dt;
            if (b.timer <= 0) {
              b.state = "sunk";
              b.timer = 0;
              b.sinkAnim = 0;
              this.emit({ type: "barrelSplash", x: colToX(b.col), z: laneToZ(lane.index) });
              const standing =
                this.phase === "playing" &&
                p.state === "idle" &&
                p.row === lane.index &&
                p.col === b.col &&
                p.onBarrel === b.col;
              if (standing) {
                this.fallIntoWater("sunk", p.x, p.z);
              }
            }
          } else if (b.state === "sunk" && b.sinkAnim < 1) {
            b.sinkAnim = Math.min(1, b.sinkAnim + dt / BARREL_SINK_ANIM);
          }
        }
      }
    }
    if (this.phase === "gameover" && p.state === "falling") p.fallT += 0; // fallT advanced in step
  }

  private updatePlayer(dt: number): void {
    const p = this.player;
    if (p.state === "hop" && p.hop) {
      const hop = p.hop;
      hop.t += dt;
      const t = clamp(hop.t / hop.dur, 0, 1);
      const e = t * (2 - t); // easeOutQuad — snappy launch, soft settle
      p.x = hop.fromX + (hop.toX - hop.fromX) * e;
      p.z = hop.fromZ + (hop.toZ - hop.fromZ) * e;
      p.lift = Math.sin(Math.PI * t) * HOP_HEIGHT;
      if (hop.t >= hop.dur) {
        p.x = hop.toX;
        p.z = hop.toZ;
        p.lift = 0;
        this.finishHop(hop);
      }
    } else if (p.state === "idle") {
      p.gentleTime = Math.min(10, p.gentleTime + dt);
    } else if (p.state === "riding") {
      const lane = this.ensureLane(p.row);
      const boat = lane.boats.find((b) => b.id === p.rideBoatId);
      if (!boat) {
        this.fallIntoWater("fell", p.x, p.z);
        return;
      }
      p.x = boat.x + p.rideOffset;
      p.z = laneToZ(p.row);
      p.col = xToCol(p.x);
      p.gentleTime = Math.min(10, p.gentleTime + dt);
      if (Math.abs(p.x) > X_LIMIT) {
        this.fallIntoWater("drift", p.x, p.z);
        return;
      }
    }
  }

  private finishHop(hop: HopState): void {
    const p = this.player;
    p.hop = null;
    p.lift = 0;
    const lane = this.ensureLane(hop.toRow);
    p.x = hop.toX;
    p.z = hop.toZ;

    let landed: SurfaceKind | null = null;
    let boatId: number | null = null;
    let rideOffset = 0;
    const isWaterLane = lane.kind === "sampan" || lane.kind === "barrel";

    if (lane.kind === "pier") {
      if (pierColumnSafe(lane, hop.toCol)) {
        landed = lane.bridge ? "bridge" : "pier";
      }
    } else if (lane.kind === "sampan") {
      const boat = boatAtX(lane, hop.toX, BOAT_HALF_LEN * 0.96);
      if (boat) {
        landed = "boat";
        boatId = boat.id;
        rideOffset = hop.toX - boat.x;
      }
    } else {
      const barrel = lane.barrels.find((b) => b.col === hop.toCol && b.state !== "sunk");
      if (barrel) {
        landed = "barrel";
        p.onBarrel = barrel.col;
        if (barrel.state === "idle") {
          barrel.state = "armed";
          barrel.timer = BARREL_SINK_TIME;
        }
      }
    }

    if (!landed && isWaterLane) {
      // Missing a boat / barrel means splashing straight into the harbour.
      this.fallIntoWater("fell", hop.toX, hop.toZ);
      return;
    }

    if (landed) {
      p.row = hop.toRow;
      p.col = hop.toCol;
      p.lastDir = hop.dir;
      this.ensureAhead();
      // A small non-zero stamp lets an immediate buffered/chained hop register as PERFECT,
      // while the very first hop of a run (gentleTime = 0) does not.
      p.gentleTime = 0.001;
      if (landed === "boat") {
        p.state = "riding";
        p.rideBoatId = boatId;
        p.rideOffset = rideOffset;
        p.onBarrel = null;
      } else {
        p.state = "idle";
        p.rideBoatId = null;
        p.rideOffset = 0;
        if (landed !== "barrel") p.onBarrel = null;
      }

      const feverNow = this.feverActive;
      if (hop.dir === "forward") {
        const before = comboMultiplier(this.streak);
        this.streak += 1;
        const after = comboMultiplier(this.streak);
        if (after > before) this.emit({ type: "combo", multiplier: after });
        this.score += pointsFor("hop", this.streak, feverNow);
        this.bestCombo = Math.max(this.bestCombo, after);
      }
      if (hop.perfect) {
        this.score += pointsFor("perfect", this.streak, feverNow);
        this.emit({ type: "perfect" });
        this.addFever(feverGainFor("perfect"));
      }
      this.emit({ type: "land", surface: landed, perfect: hop.perfect });

      const collectible = lane.collectibles.find((c) => c.col === hop.toCol && !c.taken);
      if (collectible) {
        collectible.taken = true;
        const pts = pointsFor(collectible.kind, this.streak, this.feverActive);
        this.score += pts;
        if (!this.feverActive) this.addFever(feverGainFor(collectible.kind));
        this.emit({ type: "collect", kind: collectible.kind, points: pts });
      }

      this.prune();
      const nextDir = this.bufferedDir;
      this.bufferedDir = null;
      if (nextDir) this.startHop(nextDir);
      return;
    }

    // Bump: blocked by an obstacle or the edge of the bridge — bounce back to where you came from.
    let bounced = false;
    if (hop.fromBoatId !== null) {
      const fromLane = this.ensureLane(hop.fromRow);
      const boat = fromLane.boats.find((b) => b.id === hop.fromBoatId);
      if (boat) {
        p.row = hop.fromRow;
        p.state = "riding";
        p.rideBoatId = boat.id;
        p.rideOffset = clamp(hop.fromRideOffset, -BOAT_HALF_LEN * 0.75, BOAT_HALF_LEN * 0.75);
        p.x = boat.x + p.rideOffset;
        p.z = laneToZ(hop.fromRow);
        p.col = xToCol(p.x);
        p.onBarrel = null;
        bounced = true;
        if (Math.abs(p.x) > X_LIMIT) {
          this.fallIntoWater("drift", p.x, p.z);
          return;
        }
      }
    } else if (hop.fromBarrelCol !== null) {
      const fromLane = this.ensureLane(hop.fromRow);
      const b = fromLane.barrels.find((x) => x.col === hop.fromBarrelCol);
      if (b && b.state !== "sunk") {
        p.row = hop.fromRow;
        p.col = hop.fromBarrelCol;
        p.x = hop.fromX;
        p.z = hop.fromZ;
        p.state = "idle";
        p.onBarrel = b.col;
        p.rideBoatId = null;
        b.state = "armed";
        b.timer = BARREL_SINK_TIME;
        bounced = true;
      }
    } else {
      p.row = hop.fromRow;
      p.col = hop.fromCol;
      p.x = hop.fromX;
      p.z = hop.fromZ;
      p.state = "idle";
      p.onBarrel = null;
      p.rideBoatId = null;
      bounced = true;
    }

    if (!bounced) {
      this.fallIntoWater("fell", hop.fromX, hop.fromZ);
      return;
    }
    p.lift = 0;
    p.gentleTime = 0;
    this.streak = 0;
    this.bufferedDir = null;
    this.emit({ type: "bump" });
  }

  private addFever(amount: number): void {
    if (this.feverActive) return;
    this.feverMeter = Math.min(1, this.feverMeter + amount);
    if (this.feverMeter >= 1) {
      this.feverActive = true;
      this.feverTime = FEVER_DURATION;
      this.feverMeter = 1;
      this.emit({ type: "fever", active: true });
    }
  }

  private fallIntoWater(reason: GameOverReason, x: number, z: number): void {
    const p = this.player;
    p.state = "falling";
    p.fallT = 0;
    p.hop = null;
    p.lift = 0;
    p.rideBoatId = null;
    p.onBarrel = null;
    p.x = x;
    p.z = z;
    this.emit({ type: "splash", x, z, big: true });
    this.endGame(reason);
  }

  private endGame(reason: GameOverReason): void {
    this.phase = "gameover";
    this.reason = reason;
    this.overTime = 0;
    this.newBest = this.score > this.best;
    if (this.newBest) this.best = this.score;
    this.bufferedDir = null;
    this.emit({ type: "gameover", reason });
  }

  private prune(): void {
    const minKeep = this.player.row - VIEW_BEHIND - 4;
    for (const index of this.lanes.keys()) {
      if (index < minKeep) this.lanes.delete(index);
    }
  }

  getPlayerSnapshot(): PlayerSnapshot {
    const p = this.player;
    return {
      col: p.col,
      row: p.row,
      x: p.x,
      y: p.lift,
      z: p.z,
      state: p.state,
      hopDir: p.hop ? p.hop.dir : null,
      hopT: p.hop ? p.hop.t / p.hop.dur : 0,
      lift: p.lift,
      surfacing: p.state === "riding" ? "boat" : p.onBarrel !== null ? "barrel" : null,
      onBarrel: p.onBarrel,
      rideBoatId: p.rideBoatId,
      lastDir: p.lastDir,
    };
  }

  getHud(): HudSnapshot {
    const p = this.player;
    let boatCount = 0;
    for (const lane of this.lanes.values()) boatCount += lane.boats.length;
    return {
      phase: this.phase,
      score: this.score,
      best: this.best,
      bestCombo: this.bestCombo,
      streak: this.streak,
      multiplier: comboMultiplier(this.streak),
      comboProgress: comboProgress(this.streak),
      fever: this.feverActive,
      feverMeter: this.feverMeter,
      feverTime: Math.max(0, this.feverTime),
      row: p.row,
      col: p.col,
      reason: this.reason,
      newBest: this.newBest,
      paused: this.phase === "paused",
      time: this.time,
      overTime: this.overTime,
      player: this.getPlayerSnapshot(),
      boatCount,
      laneCount: this.lanes.size,
    };
  }
}
