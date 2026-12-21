import { COLS } from "./constants";
import { pick, randInt, shuffle, mulberry32 } from "./rng";
import type {
  BarrelDef,
  BoatDef,
  CollectibleDef,
  CollectibleKind,
  LaneDef,
  LaneKind,
  ObstacleDef,
  ObstacleKind,
} from "./types";

export const HOUSE_VARIANTS = 6;
const OBSTACLE_KINDS: readonly ObstacleKind[] = ["lantern", "crate", "basket"];

export function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

/** Difficulty ramps 0 → 1 over the first 45 lanes. */
export function difficultyAt(index: number): number {
  return clamp01((index - 5) / 45);
}

export function emptyDecor(leftHouse = -1, rightHouse = -1) {
  return { leftHouse, rightHouse, lanterns: false, rack: false, extra: 0 };
}

/**
 * Endless, deterministic Tai O lane generator.
 * Guarantees every lane is survivable and the run never traps the player:
 *  - a pier always leaves at least one free column;
 *  - a sampan lane always has at least one boat;
 *  - a barrel lane always has at least three barrels;
 *  - barrel lanes never follow a barrel lane, and at most two water lanes appear in a row.
 */
export class LaneGenerator {
  readonly rng: () => number;
  private nextId = 1;
  private prevKind: LaneKind | null = null;
  private waterStreak = 0;

  constructor(public readonly seed: number) {
    this.rng = mulberry32(seed >>> 0);
  }

  private id(): number {
    this.nextId += 1;
    return this.nextId;
  }

  /** Generate lane `index` (must be called in ascending order, starting from 0). */
  next(index: number): LaneDef {
    if (index === 0) return this.scriptedOpening(0);
    if (index === 1) return this.scriptedOpening(1);
    if (index === 2) return this.scriptedOpening(2);
    if (index === 3) return this.scriptedOpening(3);
    if (index === 4) return this.scriptedOpening(4);

    const d = difficultyAt(index);
    const rng = this.rng;
    let kind: LaneKind;
    if (this.waterStreak >= 2) {
      kind = "pier";
    } else if (this.prevKind === "barrel") {
      // Never trap the player: a barrel lane can only be followed by a pier or a sampan.
      kind = rng() < 0.55 ? "pier" : "sampan";
    } else {
      const r = rng();
      const pPier = 0.42 - 0.07 * d;
      const pSampan = 0.3 + 0.02 * d;
      if (r < pPier) kind = "pier";
      else if (r < pPier + pSampan) kind = "sampan";
      else kind = "barrel";
    }

    let lane: LaneDef;
    if (kind === "pier") lane = this.makePier(index, d);
    else if (kind === "sampan") lane = this.makeSampan(index, d);
    else lane = this.makeBarrel(index, d);

    this.prevKind = kind;
    this.waterStreak = kind === "pier" ? 0 : this.waterStreak + 1;
    return lane;
  }

  private scriptedOpening(index: number): LaneDef {
    const mk = (over: Partial<LaneDef>): LaneDef => ({
      index,
      kind: "pier",
      bridge: false,
      obstacles: [],
      collectibles: [],
      boats: [],
      barrels: [],
      decor: emptyDecor(-1, -1),
      ...over,
    });

    if (index === 0) {
      const lane = mk({ decor: { leftHouse: 0, rightHouse: 1, lanterns: true, rack: false, extra: 1 } });
      this.prevKind = "pier";
      this.waterStreak = 0;
      return lane;
    }
    if (index === 1) {
      const lane = mk({
        collectibles: [{ id: this.id(), col: 2, kind: "jar", taken: false }],
        decor: { leftHouse: -1, rightHouse: 2, lanterns: false, rack: true, extra: 0 },
      });
      this.prevKind = "pier";
      this.waterStreak = 0;
      return lane;
    }
    if (index === 2) {
      const barrels: BarrelDef[] = [1, 2, 3, 4].map((col) => ({ col, state: "idle", timer: 0, sinkAnim: 0 }));
      const lane = mk({
        kind: "barrel",
        barrels,
        collectibles: [{ id: this.id(), col: 3, kind: "jar", taken: false }],
        decor: { leftHouse: 3, rightHouse: -1, lanterns: false, rack: false, extra: 0 },
      });
      this.prevKind = "barrel";
      this.waterStreak = 1;
      return lane;
    }
    if (index === 3) {
      const lane = mk({
        collectibles: [{ id: this.id(), col: 2, kind: "fish", taken: false }],
        decor: { leftHouse: -1, rightHouse: 4, lanterns: true, rack: false, extra: 2 },
      });
      this.prevKind = "pier";
      this.waterStreak = 0;
      return lane;
    }
    // index === 4: first sampan lane, a single slow boat gliding in from the left
    const boats: BoatDef[] = [{ id: this.id(), x: -4.4, dir: 1, speed: 1.75 }];
    const lane = mk({
      kind: "sampan",
      boats,
      decor: { leftHouse: 5, rightHouse: 0, lanterns: false, rack: false, extra: 0 },
    });
    this.prevKind = "sampan";
    this.waterStreak = 1;
    return lane;
  }

  private decor(kind: LaneKind, d: number): LaneDef["decor"] {
    const rng = this.rng;
    let leftHouse = rng() < 0.52 ? randInt(rng, 0, HOUSE_VARIANTS - 1) : -1;
    let rightHouse = rng() < 0.52 ? randInt(rng, 0, HOUSE_VARIANTS - 1) : -1;
    if (leftHouse < 0 && rightHouse < 0) {
      if (rng() < 0.5) leftHouse = randInt(rng, 0, HOUSE_VARIANTS - 1);
      else rightHouse = randInt(rng, 0, HOUSE_VARIANTS - 1);
    }
    const lanterns = kind === "pier" ? rng() < 0.26 - 0.1 * d : false;
    const rack = kind === "pier" ? rng() < 0.3 : false;
    const extra = rng() < 0.45 ? randInt(rng, 1, 3) : 0;
    return { leftHouse, rightHouse, lanterns, rack, extra };
  }

  private makePier(index: number, d: number): LaneDef {
    const rng = this.rng;
    const bridge = rng() < 0.1 + 0.14 * d;
    const safeCols = bridge ? [1, 2, 3] : [0, 1, 2, 3, 4];
    const maxObstacles = bridge ? 1 : 2;

    let obstacleCount = 0;
    if (rng() < 0.38 + 0.3 * d) obstacleCount = 1;
    if (!bridge && obstacleCount === 1 && rng() < 0.22 + 0.35 * d) obstacleCount = 2;
    obstacleCount = Math.min(obstacleCount, maxObstacles, safeCols.length - 2);

    const cols = shuffle(rng, safeCols);
    const obstacles: ObstacleDef[] = [];
    for (let i = 0; i < obstacleCount; i += 1) {
      obstacles.push({ col: cols[i], kind: pick(rng, OBSTACLE_KINDS) });
    }
    const freeCols = cols.slice(obstacleCount);

    const collectibles: CollectibleDef[] = [];
    if (freeCols.length > 0 && rng() < 0.42) {
      const kind: CollectibleKind = rng() < 0.34 ? "fish" : "jar";
      collectibles.push({ id: this.id(), col: freeCols[0], kind, taken: false });
      if (freeCols.length > 1 && rng() < 0.16) {
        const other: CollectibleKind = kind === "jar" ? "fish" : "jar";
        collectibles.push({ id: this.id(), col: freeCols[1], kind: other, taken: false });
      }
    }

    return {
      index,
      kind: "pier",
      bridge,
      obstacles,
      collectibles,
      boats: [],
      barrels: [],
      decor: this.decor("pier", d),
    };
  }

  private makeSampan(index: number, d: number): LaneDef {
    const rng = this.rng;
    const dir: 1 | -1 = rng() < 0.5 ? 1 : -1;
    const speed = 1.5 + rng() * 0.75 + d * 1.25;
    const doubleChance = 0.22 + 0.42 * d;
    const boatCount = rng() < doubleChance ? 2 : 1;
    const boats: BoatDef[] = [];
    let x0 = -5.2 + rng() * 10.4;
    boats.push({ id: this.id(), x: x0, dir, speed });
    if (boatCount === 2) {
      const gap = 6.2 + rng() * 2.2;
      let x1 = rng() < 0.5 ? x0 + gap : x0 - gap;
      if (x1 > 7.4) x1 -= 14.8;
      if (x1 < -7.4) x1 += 14.8;
      x0 = x0; // keep first fixed
      boats.push({ id: this.id(), x: x1, dir, speed });
    }
    return {
      index,
      kind: "sampan",
      bridge: false,
      obstacles: [],
      collectibles: [],
      boats,
      barrels: [],
      decor: this.decor("sampan", d),
    };
  }

  private makeBarrel(index: number, d: number): LaneDef {
    const rng = this.rng;
    const count = rng() < 0.25 + 0.45 * d ? 3 : 4;
    const cols = shuffle(rng, [0, 1, 2, 3, 4]).slice(0, count).sort((a, b) => a - b);
    const barrels: BarrelDef[] = cols.map((col) => ({ col, state: "idle", timer: 0, sinkAnim: 0 }));
    const collectibles: CollectibleDef[] = [];
    if (rng() < 0.3) {
      const col = cols[randInt(rng, 0, cols.length - 1)];
      collectibles.push({ id: this.id(), col, kind: rng() < 0.25 ? "fish" : "jar", taken: false });
    }
    return {
      index,
      kind: "barrel",
      bridge: false,
      obstacles: [],
      collectibles,
      boats: [],
      barrels,
      decor: this.decor("barrel", d),
    };
  }
}

/** Pure helper: is the given column a safe landing spot on a pier lane? */
export function pierColumnSafe(lane: LaneDef, col: number): boolean {
  if (col < 0 || col >= COLS) return false;
  if (lane.bridge && (col < 1 || col > 3)) return false;
  return !lane.obstacles.some((o) => o.col === col);
}

/** Pure helper: find the boat covering a world x on a sampan lane (or null). */
export function boatAtX(lane: LaneDef, x: number, halfLen: number): BoatDef | null {
  for (const boat of lane.boats) {
    if (Math.abs(x - boat.x) <= halfLen) return boat;
  }
  return null;
}
