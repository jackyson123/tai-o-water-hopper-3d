import * as THREE from "three";
import {
  barrelStaveTexture,
  blobShadowTexture,
  cloudTexture,
  glowTexture,
  hillTexture,
  jarLabelTexture,
  skyTexture,
  starTexture,
  tinRoofTexture,
  toonGradientMap,
  wallBoardTexture,
  woodPlankTexture,
} from "@/lib/scene/textures";

export interface HouseVariant {
  wall: number;
  roof: number;
}

/** Six Tai O stilt-house colourways: cream/pale-blue/wood/yellow/pink/olive walls with tin roofs. */
export const HOUSE_VARIANTS_PALETTE: readonly HouseVariant[] = [
  { wall: 0xf4e5c6, roof: 0xbcc6ca },
  { wall: 0xcfe6e2, roof: 0xc2734f },
  { wall: 0xdfae76, roof: 0x94a0a6 },
  { wall: 0xf4d792, roof: 0x74a5a1 },
  { wall: 0xf3d1c3, roof: 0xb06c4e },
  { wall: 0xc9d4b0, roof: 0xa3acb0 },
];

/**
 * Shared material library. Every mesh in the harbour reuses these instances, keeping the
 * draw-call program count small and avoiding per-frame allocations.
 */
export class Mats {
  readonly gradient = toonGradientMap(3);

  readonly outline = new THREE.MeshBasicMaterial({ color: 0x3a2118, side: THREE.BackSide });
  readonly inkLine = new THREE.LineBasicMaterial({ color: 0x3f2418, transparent: true, opacity: 0.85 });

  readonly woodDeckTex = woodPlankTexture();
  readonly bridgeTex = woodPlankTexture().clone();
  readonly tinTex = tinRoofTexture();
  readonly wallTex = wallBoardTexture();
  readonly labelTex = jarLabelTexture();
  readonly staveTex = barrelStaveTexture();
  readonly glowTex = glowTexture();
  readonly starTex = starTexture();
  readonly blobTex = blobShadowTexture();
  readonly skyTex = skyTexture();
  readonly hillTex = hillTexture();
  readonly cloudTex = cloudTexture();

  readonly deckMat: THREE.MeshToonMaterial;
  readonly bridgeMat: THREE.MeshToonMaterial;
  readonly stiltMat: THREE.MeshToonMaterial;
  readonly darkWoodMat: THREE.MeshToonMaterial;
  readonly hullMat: THREE.MeshToonMaterial;
  readonly hullInnerMat: THREE.MeshToonMaterial;
  readonly barrelMat: THREE.MeshToonMaterial;
  readonly hoopMat: THREE.MeshToonMaterial;
  readonly jarMat: THREE.MeshToonMaterial;
  readonly jarLabelMat: THREE.MeshToonMaterial;
  readonly lidMat: THREE.MeshToonMaterial;
  readonly fishMat: THREE.MeshToonMaterial;
  readonly fishFinMat: THREE.MeshToonMaterial;
  readonly stickMat: THREE.MeshToonMaterial;
  readonly bambooMat: THREE.MeshToonMaterial;
  readonly stoneMat: THREE.MeshToonMaterial;
  readonly ropeMat: THREE.MeshToonMaterial;
  readonly basketMat: THREE.MeshToonMaterial;
  readonly buoyMat: THREE.MeshToonMaterial;
  readonly lanternRedMat: THREE.MeshBasicMaterial;
  readonly lanternGoldMat: THREE.MeshToonMaterial;
  readonly windowGlowMat: THREE.MeshBasicMaterial;
  readonly windowFrameMat: THREE.MeshToonMaterial;
  readonly pinkDolphinMat: THREE.MeshToonMaterial;
  readonly pinkBellyMat: THREE.MeshToonMaterial;

  readonly wallMats: THREE.MeshToonMaterial[];
  readonly roofMats: THREE.MeshToonMaterial[];

  private toonCache = new Map<string, THREE.MeshToonMaterial>();
  private basicCache = new Map<string, THREE.MeshBasicMaterial>();
  private spriteCache = new Map<string, THREE.SpriteMaterial>();

  constructor() {
    this.bridgeTex.repeat.set(1, 1);
    this.tinTex.repeat.set(1.6, 1);
    this.wallTex.repeat.set(1.4, 1);

    this.deckMat = new THREE.MeshToonMaterial({ map: this.woodDeckTex, color: 0xffffff, gradientMap: this.gradient });
    this.bridgeMat = new THREE.MeshToonMaterial({ map: this.bridgeTex, color: 0xd9b98f, gradientMap: this.gradient });
    this.stiltMat = new THREE.MeshToonMaterial({ color: 0x8a5a36, gradientMap: this.gradient });
    this.darkWoodMat = new THREE.MeshToonMaterial({ color: 0x6f4528, gradientMap: this.gradient });
    this.hullMat = new THREE.MeshToonMaterial({ color: 0xa65f38, gradientMap: this.gradient });
    this.hullInnerMat = new THREE.MeshToonMaterial({ color: 0x7c4d2c, gradientMap: this.gradient });
    this.barrelMat = new THREE.MeshToonMaterial({ map: this.staveTex, gradientMap: this.gradient });
    this.hoopMat = new THREE.MeshToonMaterial({ color: 0x59422f, gradientMap: this.gradient });
    this.jarMat = new THREE.MeshToonMaterial({ color: 0xcb7344, gradientMap: this.gradient });
    this.jarLabelMat = new THREE.MeshToonMaterial({ map: this.labelTex, gradientMap: this.gradient });
    this.lidMat = new THREE.MeshToonMaterial({ color: 0xead29b, gradientMap: this.gradient });
    this.fishMat = new THREE.MeshToonMaterial({ color: 0xe6b77b, gradientMap: this.gradient });
    this.fishFinMat = new THREE.MeshToonMaterial({ color: 0xc98e55, gradientMap: this.gradient });
    this.stickMat = new THREE.MeshToonMaterial({ color: 0x9a6b3e, gradientMap: this.gradient });
    this.bambooMat = new THREE.MeshToonMaterial({ color: 0xd8b46a, gradientMap: this.gradient });
    this.stoneMat = new THREE.MeshToonMaterial({ color: 0x9b8f86, gradientMap: this.gradient });
    this.ropeMat = new THREE.MeshToonMaterial({ color: 0xcaa36a, gradientMap: this.gradient });
    this.basketMat = new THREE.MeshToonMaterial({ color: 0xb9864f, gradientMap: this.gradient });
    this.buoyMat = new THREE.MeshToonMaterial({ color: 0xf08b3e, gradientMap: this.gradient });

    this.lanternRedMat = new THREE.MeshBasicMaterial({ color: 0xff5638 });
    this.lanternGoldMat = new THREE.MeshToonMaterial({ color: 0xf2c14e, gradientMap: this.gradient });
    this.windowGlowMat = new THREE.MeshBasicMaterial({ color: 0xffd47a });
    this.windowFrameMat = new THREE.MeshToonMaterial({ color: 0x70482c, gradientMap: this.gradient });
    this.pinkDolphinMat = new THREE.MeshToonMaterial({ color: 0xff9ec6, gradientMap: this.gradient });
    this.pinkBellyMat = new THREE.MeshToonMaterial({ color: 0xffd0e2, gradientMap: this.gradient });

    this.wallMats = HOUSE_VARIANTS_PALETTE.map(
      (v) => new THREE.MeshToonMaterial({ map: this.wallTex, color: v.wall, gradientMap: this.gradient }),
    );
    this.roofMats = HOUSE_VARIANTS_PALETTE.map(
      (v) => new THREE.MeshToonMaterial({ map: this.tinTex, color: v.roof, gradientMap: this.gradient }),
    );
  }

  private hex(c: number): string {
    return c.toString(16).padStart(6, "0");
  }

  /** Cached cel-shaded flat material. */
  toon(color: number, opts?: { map?: THREE.Texture }): THREE.MeshToonMaterial {
    const key = `${this.hex(color)}:${opts?.map ? opts.map.uuid : ""}`;
    const hit = this.toonCache.get(key);
    if (hit) return hit;
    const mat = new THREE.MeshToonMaterial({ color, gradientMap: this.gradient, map: opts?.map ?? null });
    this.toonCache.set(key, mat);
    return mat;
  }

  /** Cached unlit material (glowing lanterns, windows, particles). */
  basic(color: number): THREE.MeshBasicMaterial {
    const key = this.hex(color);
    const hit = this.basicCache.get(key);
    if (hit) return hit;
    const mat = new THREE.MeshBasicMaterial({ color, toneMapped: false });
    this.basicCache.set(key, mat);
    return mat;
  }

  /** Cached additive glow sprite material. */
  glowSprite(color: number, opacity: number, map: THREE.Texture = this.glowTex): THREE.SpriteMaterial {
    const key = `${this.hex(color)}:${opacity}:${map.uuid}`;
    const hit = this.spriteCache.get(key);
    if (hit) return hit;
    const mat = new THREE.SpriteMaterial({
      map,
      color,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.spriteCache.set(key, mat);
    return mat;
  }

  blobSpriteMaterial(opacity: number): THREE.SpriteMaterial {
    const key = `blob:${opacity}`;
    const hit = this.spriteCache.get(key);
    if (hit) return hit;
    const mat = new THREE.SpriteMaterial({
      map: this.blobTex,
      color: 0x1a3b44,
      transparent: true,
      opacity,
      depthWrite: false,
      toneMapped: false,
    });
    this.spriteCache.set(key, mat);
    return mat;
  }
}
