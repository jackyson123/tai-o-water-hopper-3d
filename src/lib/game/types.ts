export type LaneKind = "pier" | "sampan" | "barrel";
export type ObstacleKind = "lantern" | "crate" | "basket";
export type CollectibleKind = "jar" | "fish";
export type GamePhase = "title" | "playing" | "paused" | "gameover";
export type GameOverReason = "fell" | "sunk" | "drift";
export type HopDir = "forward" | "left" | "right";
export type SurfaceKind = "pier" | "bridge" | "boat" | "barrel";

export interface ObstacleDef {
  col: number;
  kind: ObstacleKind;
}

export interface CollectibleDef {
  id: number;
  col: number;
  kind: CollectibleKind;
  taken: boolean;
}

export interface BoatDef {
  id: number;
  x: number;
  dir: 1 | -1;
  speed: number;
}

export interface BarrelDef {
  col: number;
  state: "idle" | "armed" | "sunk";
  timer: number;
  /** 0..1 sink animation progress (1 = fully submerged). */
  sinkAnim: number;
}

export interface LaneDecor {
  /** House variant index (0..HOUSE_VARIANTS-1) or -1 when that side is empty. */
  leftHouse: number;
  rightHouse: number;
  /** Lantern string across the lane (piers only). */
  lanterns: boolean;
  /** Salted-fish drying rack on the pier edge. */
  rack: boolean;
  /** Small extra props: buoy / basket / fishing-net post. */
  extra: number;
}

export interface LaneDef {
  index: number;
  kind: LaneKind;
  /** Narrow weathered 3-column bridge (pier kind only). */
  bridge: boolean;
  obstacles: ObstacleDef[];
  collectibles: CollectibleDef[];
  boats: BoatDef[];
  barrels: BarrelDef[];
  decor: LaneDecor;
}

export type SimEvent =
  | { type: "hop"; dir: HopDir; perfect: boolean }
  | { type: "land"; surface: SurfaceKind; perfect: boolean }
  | { type: "bump" }
  | { type: "collect"; kind: CollectibleKind; points: number }
  | { type: "combo"; multiplier: number }
  | { type: "perfect" }
  | { type: "fever"; active: boolean }
  | { type: "feverEnd" }
  | { type: "splash"; x: number; z: number; big: boolean }
  | { type: "barrelSplash"; x: number; z: number }
  | { type: "gameover"; reason: GameOverReason }
  | { type: "start" };

export interface PlayerSnapshot {
  col: number;
  row: number;
  x: number;
  y: number;
  z: number;
  state: "idle" | "hop" | "riding" | "falling";
  hopDir: HopDir | null;
  hopT: number;
  lift: number;
  surfacing: SurfaceKind | null;
  onBarrel: number | null;
  rideBoatId: number | null;
  lastDir: HopDir;
}

export interface HudSnapshot {
  phase: GamePhase;
  score: number;
  best: number;
  bestCombo: number;
  streak: number;
  multiplier: number;
  comboProgress: number;
  fever: boolean;
  feverMeter: number;
  feverTime: number;
  row: number;
  col: number;
  reason: GameOverReason | null;
  newBest: boolean;
  paused: boolean;
  time: number;
  overTime: number;
  player: PlayerSnapshot;
  boatCount: number;
  laneCount: number;
}
