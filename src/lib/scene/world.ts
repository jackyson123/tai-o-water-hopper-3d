import * as THREE from "three";
import {
  BARREL_SINK_TIME,
  BARREL_Y,
  BOAT_Y,
  DECK_Y,
  LANE_SPACING,
  VIEW_AHEAD,
  VIEW_BEHIND,
  colToX,
  laneToZ,
  xToCol,
} from "@/lib/game/constants";
import type { GameSim } from "@/lib/game/simulation";
import type { HopDir, LaneDef } from "@/lib/game/types";
import { Mats } from "@/lib/scene/materials";
import {
  PropKit,
  type BarrelRig,
  type BoatRig,
  type CatRig,
  type DolphinRig,
  type FishRig,
  type HouseRig,
  type JarRig,
  type LanternStringRig,
  type ObstacleRig,
} from "@/lib/scene/props";

export interface WorldDiagnostics {
  calls: number;
  triangles: number;
  geometries: number;
  textures: number;
  programs: number;
  dpr: number;
  width: number;
  height: number;
  contextLost: boolean;
  restores: number;
  camera: { x: number; y: number; z: number; fov: number };
}

export interface WorldOptions {
  quality?: "low" | "high";
  onAmbientDolphin?: () => void;
}

/** Per-row audit of what the 3D scene is actually drawing (read from the pooled meshes). */
export interface SceneLaneAuditRow {
  /** Lane row index (0-based, matches LaneDef.index). */
  row: number;
  z: number;
  /** A visible landing platform (pier deck, sampan or floating barrel) is drawn at this row. */
  platform: boolean;
  /** Visible stilt houses / lantern strings / drying racks / water-side extras at this row. */
  decor: number;
  /** Visible obstacles and collectibles at this row. */
  props: number;
  /** Total visible drawable objects assigned to this row. */
  objects: number;
}

interface PierView {
  group: THREE.Group;
  full: THREE.Object3D[];
  narrow: THREE.Object3D[];
}

interface DolphinSlot {
  holder: THREE.Group;
  rig: DolphinRig;
  active: boolean;
  t: number;
  dur: number;
  x0: number;
  z0: number;
  dir: 1 | -1;
  arc: number;
  scale: number;
  splashed: boolean;
  landed: boolean;
}

interface LeapStart {
  x: number;
  y: number;
  z: number;
}

/* ------------------------------------------------------------------ particles */

const PARTICLE_CAP = 260;

class Particles {
  readonly points: THREE.Points;
  private readonly pos = new Float32Array(PARTICLE_CAP * 3);
  private readonly col = new Float32Array(PARTICLE_CAP * 3);
  private readonly size = new Float32Array(PARTICLE_CAP);
  private readonly alpha = new Float32Array(PARTICLE_CAP);
  private readonly data = Array.from({ length: PARTICLE_CAP }, () => ({
    active: false,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    grav: 0,
    life: 0,
    maxLife: 1,
    baseSize: 1,
    drag: 0,
  }));
  private cursor = 0;
  private geo: THREE.BufferGeometry;

  constructor(map: THREE.Texture) {
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute("aColor", new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute("aSize", new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute("aAlpha", new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: map } },
      vertexShader: `
        attribute float aSize;
        attribute float aAlpha;
        attribute vec3 aColor;
        varying float vAlpha;
        varying vec3 vColor;
        void main() {
          vAlpha = aAlpha;
          vColor = aColor;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * (240.0 / max(0.5, -mv.z));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        varying float vAlpha;
        varying vec3 vColor;
        void main() {
          vec4 t = texture2D(uMap, gl_PointCoord);
          gl_FragColor = vec4(vColor * t.rgb * t.a * vAlpha, 1.0);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    this.points = new THREE.Points(this.geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 20;
  }

  spawn(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    baseSize: number,
    r: number,
    g: number,
    b: number,
    grav = 0,
    drag = 0,
  ): void {
    const p = this.data[this.cursor];
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % PARTICLE_CAP;
    p.active = true;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.grav = grav;
    p.life = life;
    p.maxLife = life;
    p.baseSize = baseSize;
    p.drag = drag;
    this.col[i * 3] = r;
    this.col[i * 3 + 1] = g;
    this.col[i * 3 + 2] = b;
  }

  update(dt: number): void {
    for (let i = 0; i < PARTICLE_CAP; i += 1) {
      const p = this.data[i];
      if (!p.active) {
        this.alpha[i] = 0;
        this.size[i] = 0;
        continue;
      }
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        this.alpha[i] = 0;
        this.size[i] = 0;
        continue;
      }
      p.vy -= p.grav * dt;
      if (p.drag > 0) {
        const d = Math.max(0, 1 - p.drag * dt);
        p.vx *= d;
        p.vz *= d;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const k = p.life / p.maxLife;
      this.pos[i * 3] = p.x;
      this.pos[i * 3 + 1] = p.y;
      this.pos[i * 3 + 2] = p.z;
      this.alpha[i] = Math.min(1, k * 1.6);
      this.size[i] = p.baseSize * (0.5 + 0.5 * k);
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aColor.needsUpdate = true;
    this.geo.attributes.aSize.needsUpdate = true;
    this.geo.attributes.aAlpha.needsUpdate = true;
  }
}

/* ------------------------------------------------------------------ world */

export class GameWorld {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly mats: Mats;
  readonly kit: PropKit;

  private readonly canvas: HTMLCanvasElement;
  private readonly quality: "low" | "high";
  private readonly onAmbientDolphin?: () => void;

  private width = 1;
  private height = 1;
  private clock = 0;
  private particles: Particles;
  private contextLost = false;
  private restores = 0;

  /* backdrop */
  private sky!: THREE.Mesh;
  private hills!: THREE.Mesh;
  private sunSprite!: THREE.Sprite;
  private sunDisc!: THREE.Mesh;
  private clouds: { sprite: THREE.Sprite; dx: number; y: number; dz: number; drift: number; speed: number }[] = [];
  private water!: THREE.Mesh;
  private waterMat!: THREE.ShaderMaterial;

  /* lights */
  private sunLight!: THREE.DirectionalLight;
  private fillLight!: THREE.DirectionalLight;

  /* pools */
  private pierPool: PierView[] = [];
  private activePiers = new Map<number, PierView>();
  private houses: HouseRig[] = [];
  private boats: BoatRig[] = [];
  private barrels: BarrelRig[] = [];
  private jars: JarRig[] = [];
  private fishRigs: FishRig[] = [];
  private obsLantern: ObstacleRig[] = [];
  private obsCrate: ObstacleRig[] = [];
  private obsBasket: ObstacleRig[] = [];
  private lanternStrings: LanternStringRig[] = [];
  private racks: THREE.Group[] = [];
  private extras: THREE.Group[][] = [[], [], []];

  /* hero */
  private cat!: CatRig;
  private catShadow!: THREE.Sprite;
  private catAura!: THREE.Sprite;
  private faceAngle = Math.PI;
  private landSquash = 0;
  private prevCatState = "idle";
  private feverTrailT = 0;

  /* dolphins */
  private dolphinSlots: DolphinSlot[] = [];
  private nextDolphinAt = 6;
  private sawFever = false;

  /* camera */
  private cam = { fx: 0, fz: 0, shake: 0 };

  constructor(canvas: HTMLCanvasElement, opts: WorldOptions = {}) {
    this.canvas = canvas;
    this.quality = opts.quality ?? "high";
    this.onAmbientDolphin = opts.onAmbientDolphin;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: this.quality === "high",
      powerPreference: "high-performance",
      alpha: false,
      stencil: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = false;
    this.renderer.info.autoReset = false;
    this.renderer.setClearColor(0xffcf9c, 1);

    this.scene.background = new THREE.Color(0xffcf9c);
    this.scene.fog = new THREE.Fog(0xffc99c, 15, 56);

    this.camera = new THREE.PerspectiveCamera(40, 1, 0.4, 500);
    this.camera.position.set(0, 10, 12);

    this.mats = new Mats();
    this.kit = new PropKit(this.mats);

    this.buildLights();
    this.buildBackdrop();
    this.buildWater();
    this.buildPools();
    this.buildHero();
    this.particles = new Particles(this.mats.starTex);
    this.scene.add(this.particles.points);
    this.buildDolphins();

    this.width = Math.max(1, canvas.clientWidth || 1);
    this.height = Math.max(1, canvas.clientHeight || 1);
    this.resize(this.width, this.height);

    canvas.addEventListener("webglcontextlost", this.onContextLost, false);
    canvas.addEventListener("webglcontextrestored", this.onContextRestored, false);
  }

  private onContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
  };

  private onContextRestored = (): void => {
    this.contextLost = false;
    this.restores += 1;
    this.mats.glowTex.needsUpdate = true;
    this.mats.starTex.needsUpdate = true;
  };

  /* ------------------------------------------------------------------ build */

  private buildLights(): void {
    const hemi = new THREE.HemisphereLight(0xfff1dc, 0x2aa0a6, 1.05);
    this.scene.add(hemi);
    this.sunLight = new THREE.DirectionalLight(0xffd9a8, 2.05);
    this.sunLight.position.set(-9, 14, 9);
    this.scene.add(this.sunLight);
    this.fillLight = new THREE.DirectionalLight(0xff9fc4, 0.55);
    this.fillLight.position.set(7, 7, -12);
    this.scene.add(this.fillLight);
  }

  private buildBackdrop(): void {
    const m = this.mats;
    const skyMat = new THREE.MeshBasicMaterial({ map: m.skyTex, side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(240, 24, 16), skyMat);
    this.sky.renderOrder = -20;
    this.scene.add(this.sky);

    const hillMat = new THREE.MeshBasicMaterial({
      map: m.hillTex,
      transparent: true,
      depthWrite: false,
      fog: false,
      toneMapped: false,
      opacity: 0.92,
    });
    this.hills = new THREE.Mesh(new THREE.PlaneGeometry(420, 62), hillMat);
    this.hills.renderOrder = -15;
    this.scene.add(this.hills);

    this.sunSprite = new THREE.Sprite(m.glowSprite(0xffe2b0, 0.95));
    this.sunSprite.scale.set(95, 95, 1);
    this.sunSprite.renderOrder = -14;
    this.scene.add(this.sunSprite);
    this.sunDisc = new THREE.Mesh(new THREE.CircleGeometry(12, 32), new THREE.MeshBasicMaterial({ color: 0xfff4d2, fog: false, toneMapped: false }));
    this.sunDisc.renderOrder = -13;
    this.scene.add(this.sunDisc);

    const cloudMat = new THREE.SpriteMaterial({ map: m.cloudTex, transparent: true, opacity: 0.85, depthWrite: false, fog: false, toneMapped: false });
    const cloudDefs = [
      { dx: -70, y: 46, dz: -170, scale: 80, drift: 0.25 },
      { dx: 55, y: 38, dz: -150, scale: 62, drift: 0.18 },
      { dx: -10, y: 58, dz: -190, scale: 96, drift: 0.22 },
      { dx: 110, y: 50, dz: -180, scale: 74, drift: 0.2 },
      { dx: -120, y: 42, dz: -160, scale: 66, drift: 0.16 },
      { dx: 20, y: 34, dz: -135, scale: 46, drift: 0.14 },
    ];
    for (const c of cloudDefs) {
      const sprite = new THREE.Sprite(cloudMat);
      sprite.scale.set(c.scale, c.scale * 0.42, 1);
      sprite.renderOrder = -12;
      this.scene.add(sprite);
      this.clouds.push({ sprite, dx: c.dx, y: c.y, dz: c.dz, drift: Math.random() * 100, speed: c.drift });
    }
  }

  private buildWater(): void {
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uCamZ: { value: 0 },
        uDeep: { value: new THREE.Vector3(0.05, 0.47, 0.6) },
        uMid: { value: new THREE.Vector3(0.18, 0.72, 0.73) },
        uLight: { value: new THREE.Vector3(0.55, 0.9, 0.84) },
        uWarm: { value: new THREE.Vector3(1.0, 0.81, 0.57) },
      },
      vertexShader: `
        varying vec3 vWorld;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorld = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uCamZ;
        uniform vec3 uDeep;
        uniform vec3 uMid;
        uniform vec3 uLight;
        uniform vec3 uWarm;
        varying vec3 vWorld;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        void main() {
          vec2 p = vWorld.xz;
          float t = uTime;
          float w1 = sin(p.y * 0.85 + t * 1.05 + sin(p.x * 0.65 + t * 0.55) * 1.15);
          float w2 = sin(p.y * 2.05 - t * 1.45 + p.x * 0.8);
          float w3 = sin(p.y * 4.7 + p.x * 1.7 + t * 2.1);
          float band = smoothstep(0.42, 0.96, w1 * 0.5 + 0.5);
          float fine = smoothstep(0.6, 0.95, (w2 * 0.6 + w3 * 0.4) * 0.5 + 0.5);
          vec3 col = mix(uDeep, uMid, 0.45 + 0.24 * w1 + 0.12 * w2);
          col = mix(col, uLight, band * 0.26 + fine * 0.18);
          float far = smoothstep(12.0, 58.0, uCamZ - vWorld.z);
          col = mix(col, uWarm, far * 0.8 + band * fine * 0.08 * (1.0 - far));
          // glittering specks
          vec2 gp = floor(p * 2.4);
          float h = hash(gp + floor(t * 2.4));
          vec2 f = fract(p * 2.4) - 0.5;
          float sp = smoothstep(0.38, 0.0, length(f)) * step(0.952, h);
          float tw = 0.55 + 0.45 * sin(t * 6.0 + h * 40.0);
          col += vec3(1.0, 0.96, 0.82) * sp * tw * (0.75 - far * 0.35);
          // soft white foam lines
          float foam = smoothstep(0.86, 1.0, sin(p.y * 1.7 + p.x * 0.4 + sin(p.x * 0.9 + t) * 0.9 + t * 0.5) * 0.5 + 0.5);
          col = mix(col, vec3(1.0, 0.98, 0.92), foam * 0.12 * (1.0 - far));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const geo = new THREE.PlaneGeometry(190, 340, 1, 1);
    geo.rotateX(-Math.PI / 2);
    this.water = new THREE.Mesh(geo, mat);
    this.water.position.set(0, 0, -100);
    this.water.renderOrder = -5;
    this.scene.add(this.water);
    this.waterMat = mat;
  }

  /**
   * Pool sizing is derived from the lane window the world keeps visible
   * (VIEW_BEHIND + VIEW_AHEAD + 1 rows) so every row in the window can draw all of its
   * platforms and props. `slotAt` additionally grows any pool on demand as a safety net,
   * so the world can never silently run dry as new rows stream in (the Row-13 empty water).
   */
  private buildPools(): void {
    const rows = VIEW_AHEAD + VIEW_BEHIND + 1;
    for (let i = 0; i < rows + 2; i += 1) this.pierPool.push(this.createPierView());
    for (let i = 0; i < rows * 2 + 2; i += 1) this.houses.push(this.createHouseSlot());
    for (let i = 0; i < rows * 2 + 2; i += 1) this.boats.push(this.createBoatSlot());
    for (let i = 0; i < rows * 2 + 2; i += 1) this.barrels.push(this.createBarrelSlot());
    for (let i = 0; i < rows + 2; i += 1) this.jars.push(this.createJarSlot());
    for (let i = 0; i < rows + 2; i += 1) this.fishRigs.push(this.createFishSlot());
    for (let i = 0; i < rows + 4; i += 1) {
      this.obsLantern.push(this.createObstacleSlot("lantern"));
      this.obsCrate.push(this.createObstacleSlot("crate"));
      this.obsBasket.push(this.createObstacleSlot("basket"));
    }
    for (let i = 0; i < rows + 2; i += 1) this.lanternStrings.push(this.createLanternStringSlot());
    for (let i = 0; i < rows + 2; i += 1) this.racks.push(this.createRackSlot());
    for (let k = 0; k < 3; k += 1) {
      for (let i = 0; i < rows + 2; i += 1) this.extras[k].push(this.createExtraSlot(k + 1));
    }
  }

  private createPierView(): PierView {
    const pierGeos = this.kit.pier;
    const mats = this.mats;
    const group = new THREE.Group();
    const deckFull = new THREE.Mesh(pierGeos.fullDeck, mats.deckMat);
    deckFull.position.y = DECK_Y - 0.12;
    const edgesFull = new THREE.LineSegments(pierGeos.fullEdges, mats.inkLine);
    edgesFull.position.y = DECK_Y - 0.12;
    const postsFull = new THREE.Mesh(pierGeos.fullPosts, mats.stiltMat);
    const deckNarrow = new THREE.Mesh(pierGeos.narrowDeck, mats.bridgeMat);
    deckNarrow.position.y = DECK_Y - 0.1;
    const edgesNarrow = new THREE.LineSegments(pierGeos.narrowEdges, mats.inkLine);
    edgesNarrow.position.y = DECK_Y - 0.1;
    const postsNarrow = new THREE.Mesh(pierGeos.narrowPosts, mats.stiltMat);
    group.add(deckFull, edgesFull, postsFull, deckNarrow, edgesNarrow, postsNarrow);
    group.visible = false;
    this.scene.add(group);
    return {
      group,
      full: [deckFull, edgesFull, postsFull],
      narrow: [deckNarrow, edgesNarrow, postsNarrow],
    };
  }

  private createHouseSlot(): HouseRig {
    const h = this.kit.createHouse();
    h.group.visible = false;
    this.scene.add(h.group);
    return h;
  }

  private createBoatSlot(): BoatRig {
    const b = this.kit.createBoat();
    b.group.visible = false;
    this.scene.add(b.group);
    return b;
  }

  private createBarrelSlot(): BarrelRig {
    const b = this.kit.createBarrel();
    b.group.visible = false;
    this.scene.add(b.group);
    return b;
  }

  private createJarSlot(): JarRig {
    const j = this.kit.createJar();
    j.group.visible = false;
    this.scene.add(j.group);
    return j;
  }

  private createFishSlot(): FishRig {
    const f = this.kit.createFish();
    f.group.visible = false;
    this.scene.add(f.group);
    return f;
  }

  private createObstacleSlot(kind: "lantern" | "crate" | "basket"): ObstacleRig {
    const o = this.kit.createObstacle(kind);
    o.group.visible = false;
    this.scene.add(o.group);
    return o;
  }

  private createLanternStringSlot(): LanternStringRig {
    const s = this.kit.createLanternString();
    s.group.visible = false;
    this.scene.add(s.group);
    return s;
  }

  private createRackSlot(): THREE.Group {
    const r = this.kit.createRack();
    r.visible = false;
    this.scene.add(r);
    return r;
  }

  private createExtraSlot(kind: number): THREE.Group {
    const e = this.kit.createExtra(kind);
    e.visible = false;
    this.scene.add(e);
    return e;
  }

  /** Return `pool[index]`, growing the pool on demand so pooled props are never exhausted. */
  private slotAt<T>(pool: T[], index: number, make: () => T): T {
    while (pool.length <= index) pool.push(make());
    return pool[index];
  }

  private buildHero(): void {
    this.cat = this.kit.createCat();
    this.scene.add(this.cat.root);
    this.catShadow = new THREE.Sprite(this.mats.blobSpriteMaterial(0.62));
    this.catShadow.scale.set(1.35, 0.68, 1);
    this.catShadow.renderOrder = 2;
    this.scene.add(this.catShadow);
    this.catAura = new THREE.Sprite(this.mats.glowSprite(0xffb347, 0.55));
    this.catAura.scale.set(2.6, 2.6, 1);
    this.catAura.visible = false;
    this.scene.add(this.catAura);
  }

  private buildDolphins(): void {
    for (let i = 0; i < 3; i += 1) {
      const holder = new THREE.Group();
      const rig = this.kit.createDolphin();
      holder.add(rig.group);
      holder.visible = false;
      this.scene.add(holder);
      this.dolphinSlots.push({
        holder,
        rig,
        active: false,
        t: 0,
        dur: 1.3,
        x0: 6,
        z0: 0,
        dir: 1,
        arc: 2.4,
        scale: 1,
        splashed: false,
        landed: false,
      });
    }
  }

  /* ------------------------------------------------------------------ public API */

  resize(w: number, h: number): void {
    const width = Math.max(1, Math.round(w));
    const height = Math.max(1, Math.round(h));
    if (width === this.width && height === this.height && this.renderer.getSize(new THREE.Vector2()).x === width) return;
    this.width = width;
    this.height = height;
    const dpr = this.quality === "high" ? Math.min(window.devicePixelRatio || 1, 1.75) : 1;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  /** Called when a new run starts (retry / restart) so pooled lanes re-bind to the new layout. */
  resetLanes(): void {
    for (const view of this.activePiers.values()) {
      view.group.visible = false;
      this.pierPool.push(view);
    }
    this.activePiers.clear();
    this.landSquash = 0;
    this.prevCatState = "idle";
    this.sawFever = false;
    this.cam.shake = 0;
  }

  snapCamera(x: number, z: number): void {
    this.cam.fx = x;
    this.cam.fz = z;
  }

  /** Quick camera kick (landing on a barrel, bump, splash). */
  shake(amount: number): void {
    this.cam.shake = Math.max(this.cam.shake, amount);
  }

  /* ------------------------------------------------------------------ effects API */

  burst(kind: "collect" | "fish" | "perfect" | "splash" | "barrel" | "bump" | "fever", x: number, y: number, z: number, color?: CollectibleColor): void {
    const P = this.particles;
    if (kind === "collect" || kind === "fish" || kind === "perfect") {
      const fish = kind === "fish" || color === "fish";
      const r = fish ? 1 : 1;
      const g = fish ? 0.93 : 0.82;
      const b = fish ? 0.66 : 0.4;
      const n = kind === "perfect" ? 16 : 14;
      for (let i = 0; i < n; i += 1) {
        const a = Math.random() * Math.PI * 2;
        const sp = 1.2 + Math.random() * 2.2;
        P.spawn(x, y, z, Math.cos(a) * sp, 1.6 + Math.random() * 2.2, Math.sin(a) * sp, 0.55 + Math.random() * 0.3, 1.5 + Math.random() * 1.2, r, g, b, 5.5, 0.8);
      }
      return;
    }
    if (kind === "splash") {
      for (let i = 0; i < 26; i += 1) {
        const a = Math.random() * Math.PI * 2;
        const sp = 0.6 + Math.random() * 2.1;
        P.spawn(x + Math.cos(a) * 0.2, 0.08, z + Math.sin(a) * 0.25, Math.cos(a) * sp, 2.6 + Math.random() * 3.2, Math.sin(a) * sp * 0.7, 0.6 + Math.random() * 0.4, 1.9 + Math.random() * 1.4, 0.82, 0.96, 1.0, 7.5, 0.3);
      }
      return;
    }
    if (kind === "barrel") {
      for (let i = 0; i < 16; i += 1) {
        const a = Math.random() * Math.PI * 2;
        const sp = 0.5 + Math.random() * 1.5;
        P.spawn(x + Math.cos(a) * 0.2, 0.06, z + Math.sin(a) * 0.2, Math.cos(a) * sp, 2.0 + Math.random() * 2.2, Math.sin(a) * sp, 0.45 + Math.random() * 0.3, 1.6 + Math.random() * 1.1, 0.8, 0.95, 1.0, 6.5, 0.4);
      }
      return;
    }
    if (kind === "bump") {
      for (let i = 0; i < 10; i += 1) {
        const a = Math.random() * Math.PI * 2;
        const sp = 0.5 + Math.random() * 1.2;
        P.spawn(x, y + 0.2, z, Math.cos(a) * sp, 0.6 + Math.random() * 1.0, Math.sin(a) * sp, 0.4, 1.4 + Math.random(), 1.0, 0.86, 0.62, 2.5, 1.2);
      }
      return;
    }
    // fever
    for (let i = 0; i < 34; i += 1) {
      const a = (i / 34) * Math.PI * 2;
      const sp = 1.6 + Math.random() * 2.4;
      P.spawn(x, y + 0.7, z, Math.cos(a) * sp, 1.2 + Math.random() * 2.6, Math.sin(a) * sp, 0.7 + Math.random() * 0.4, 2.0 + Math.random() * 1.4, 1.0, 0.78, 0.3, 3.2, 0.5);
    }
  }

  /** Fever start: golden burst around the cat plus a pair of dolphins leaping beside the lanes. */
  celebrateFever(sim: GameSim): void {
    const p = sim.player;
    this.burst("fever", p.x, DECK_Y, p.z);
    this.spawnDolphin(sim, -1, 4.6, 2.6);
    this.spawnDolphin(sim, 1, 5.4, 2.5);
  }

  private spawnDolphin(sim: GameSim, dir: 1 | -1, offsetForward = 4.6, arc = 2.5): void {
    const slot = this.dolphinSlots.find((d) => !d.active);
    if (!slot) return;
    // leap parallel to the lane ahead of the player, in the water strip between deck and stilt houses
    const side = dir;
    slot.active = true;
    slot.t = 0;
    slot.dur = 1.55;
    slot.x0 = side;
    slot.z0 = sim.player.z - offsetForward;
    slot.dir = 1;
    slot.arc = arc;
    slot.scale = 1.18;
    slot.splashed = false;
    slot.landed = false;
    slot.holder.visible = true;
    // leap in from the outer water toward the lane, so the dolphin is seen side-on
    slot.holder.rotation.y = side > 0 ? Math.PI : 0;
    slot.rig.group.rotation.set(0, 0, 0.95);
  }

  /* ------------------------------------------------------------------ frame */

  sync(sim: GameSim, dtRaw: number, elapsed: number, render = true): void {
    if (this.contextLost) return;
    const dt = Math.max(0, Math.min(0.05, dtRaw));
    this.clock += dt;

    this.updateCamera(sim, dt, elapsed);
    this.updateBackdrop(sim);
    this.updateWater();
    this.syncLanes(sim);
    this.updateDolphins(sim, dt);
    this.updateCat(sim, dt);
    if (sim.feverActive && !this.sawFever) {
      this.sawFever = true;
    } else if (!sim.feverActive) {
      this.sawFever = false;
    }
    this.particles.update(dt);

    if (render) this.render();
  }

  /** Draw the current scene once (also used after batched simulation steps). */
  render(): void {
    if (this.contextLost) return;
    this.renderer.info.reset();
    this.renderer.render(this.scene, this.camera);
  }

  private updateCamera(sim: GameSim, dt: number, elapsed: number): void {
    const p = sim.player;
    const kx = 1 - Math.exp(-dt * 6.5);
    const kz = 1 - Math.exp(-dt * 10);
    this.cam.fx += (p.x - this.cam.fx) * kx;
    this.cam.fz += (p.z - this.cam.fz) * kz;
    if (Math.abs(this.cam.fx - p.x) > 3.5) this.cam.fx = p.x;
    if (Math.abs(this.cam.fz - p.z) > 9) this.cam.fz = p.z;

    const aspect = this.width / Math.max(1, this.height);
    const portrait = aspect < 0.85;
    const fov = THREE.MathUtils.clamp(46 + (1.35 - aspect) * 16, 46, 58);
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    const halfW = portrait ? 4.75 : 6.8;
    const tan = Math.tan(THREE.MathUtils.degToRad(fov / 2));
    const dist = THREE.MathUtils.clamp(halfW / (tan * aspect), 8.5, 18.5);
    const pitch = THREE.MathUtils.degToRad(portrait ? 44 : 31);
    const ahead = portrait ? 2.6 : 2.1;
    const lookX = this.cam.fx;
    const lookY = 0.85;
    const lookZ = this.cam.fz - ahead;

    const shake = this.cam.shake;
    const sx = (Math.random() - 0.5) * shake * 0.45;
    const sy = (Math.random() - 0.5) * shake * 0.3;
    this.camera.position.set(lookX + sx, lookY + Math.sin(pitch) * dist + sy, lookZ + Math.cos(pitch) * dist);
    this.camera.lookAt(lookX, lookY, lookZ);
    this.camera.rotation.z += sim.phase === "title" ? Math.sin(elapsed * 0.4) * 0.006 : 0;
    this.cam.shake = Math.max(0, this.cam.shake - dt * 2.6);
  }

  private updateBackdrop(sim: GameSim): void {
    const cx = this.camera.position.x;
    const cz = this.camera.position.z;
    this.sky.position.set(cx, 0, cz);
    this.hills.position.set(cx, 8 + Math.sin(this.clock * 0.2) * 0.2, cz - 150);
    this.sunSprite.position.set(cx - 52, 30, cz - 186);
    this.sunDisc.position.set(cx - 52, 30, cz - 185.5);
    this.sunDisc.lookAt(this.camera.position);
    for (const c of this.clouds) {
      c.drift += c.speed * 0.016;
      const dx = ((c.dx + c.drift + 160) % 320) - 160;
      c.sprite.position.set(cx + dx, c.y, cz + c.dz);
    }
    void sim;
  }

  private updateWater(): void {
    const cz = this.camera.position.z;
    this.water.position.set(this.camera.position.x, 0, cz - 100);
    this.waterMat.uniforms.uTime.value = this.clock;
    this.waterMat.uniforms.uCamZ.value = cz;
  }

  private acquirePier(): PierView {
    const view = this.pierPool.pop();
    if (view) return view;
    // Safety net: build a complete pier view (full + narrow bridge meshes) on demand.
    return this.createPierView();
  }

  private syncLanes(sim: GameSim): void {
    const row = sim.player.row;
    const minIdx = Math.max(0, row - VIEW_BEHIND);
    const maxIdx = row + VIEW_AHEAD;

    for (const [idx, view] of this.activePiers) {
      if (idx < minIdx || idx > maxIdx) {
        view.group.visible = false;
        this.pierPool.push(view);
        this.activePiers.delete(idx);
      }
    }

    // hide pooled props — assignments below re-enable what is needed
    for (const h of this.houses) h.group.visible = false;
    for (const b of this.boats) b.group.visible = false;
    for (const b of this.barrels) {
      b.group.visible = false;
      b.warn.visible = false;
    }
    for (const j of this.jars) j.group.visible = false;
    for (const f of this.fishRigs) f.group.visible = false;
    for (const o of this.obsLantern) o.group.visible = false;
    for (const o of this.obsCrate) o.group.visible = false;
    for (const o of this.obsBasket) o.group.visible = false;
    for (const s of this.lanternStrings) s.group.visible = false;
    for (const r of this.racks) r.visible = false;
    for (const arr of this.extras) for (const e of arr) e.visible = false;

    let nHouse = 0;
    let nBoat = 0;
    let nBarrel = 0;
    let nJar = 0;
    let nFish = 0;
    let nLantern = 0;
    let nCrate = 0;
    let nBasket = 0;
    let nString = 0;
    let nRack = 0;
    const nExtra = [0, 0, 0];
    const t = this.clock;

    for (let idx = minIdx; idx <= maxIdx; idx += 1) {
      const lane: LaneDef | undefined = sim.lane(idx);
      if (!lane) continue;
      const z = laneToZ(idx);

      if (lane.kind === "pier") {
        let view = this.activePiers.get(idx);
        if (!view) {
          view = this.acquirePier();
          view.group.position.set(0, 0, z);
          view.group.visible = true;
          this.activePiers.set(idx, view);
        }
        view.group.visible = true;
        const narrow = lane.bridge && view.narrow.length > 0;
        for (const obj of view.full) obj.visible = !narrow;
        for (const obj of view.narrow) obj.visible = narrow;

        for (const ob of lane.obstacles) {
          let rig: ObstacleRig;
          if (ob.kind === "lantern") rig = this.slotAt(this.obsLantern, nLantern++, () => this.createObstacleSlot("lantern"));
          else if (ob.kind === "crate") rig = this.slotAt(this.obsCrate, nCrate++, () => this.createObstacleSlot("crate"));
          else rig = this.slotAt(this.obsBasket, nBasket++, () => this.createObstacleSlot("basket"));
          rig.group.visible = true;
          rig.group.position.set(colToX(ob.col), DECK_Y, z);
          if (rig.sway) rig.sway.rotation.z = Math.sin(t * 2.4 + ob.col * 1.3 + idx) * 0.1;
        }
        if (lane.decor.lanterns) {
          const s = this.slotAt(this.lanternStrings, nString++, () => this.createLanternStringSlot());
          s.group.visible = true;
          s.group.position.set(0, 0, z);
          s.row.rotation.z = Math.sin(t * 1.25 + idx * 0.7) * 0.02;
        }
        if (lane.decor.rack) {
          const r = this.slotAt(this.racks, nRack++, () => this.createRackSlot());
          r.visible = true;
          r.position.set(idx % 2 === 0 ? 2.75 : -2.75, DECK_Y, z + 0.3);
        }
      } else if (lane.kind === "sampan") {
        for (const b of lane.boats) {
          const rig = this.slotAt(this.boats, nBoat++, () => this.createBoatSlot());
          rig.group.visible = true;
          const bob = Math.sin(t * 1.9 + b.id * 1.7) * 0.035;
          rig.group.position.set(b.x, bob, z);
          rig.group.rotation.x = Math.sin(t * 1.6 + b.id) * 0.04;
          rig.group.rotation.z = Math.sin(t * 1.3 + b.id * 0.9) * 0.025;
        }
      } else {
        for (const b of lane.barrels) {
          const rig = this.slotAt(this.barrels, nBarrel++, () => this.createBarrelSlot());
          rig.group.visible = true;
          let y = BARREL_Y + Math.sin(t * 2.2 + b.col * 1.7 + idx) * 0.035;
          let sx = 0;
          let tiltZ = 0;
          rig.warn.visible = false;
          if (b.state === "armed") {
            const urgency = 1 - Math.max(0, Math.min(1, b.timer / BARREL_SINK_TIME));
            sx = Math.sin(t * (26 + urgency * 34)) * (0.022 + urgency * 0.035);
            tiltZ = Math.sin(t * 31) * 0.05;
            rig.warn.visible = true;
            const pulse = 0.72 + 0.3 * Math.sin(t * 20) + urgency * 0.45;
            rig.warn.scale.set(pulse, pulse, 1);
          } else if (b.state === "sunk") {
            const e = b.sinkAnim;
            const smooth = e * e * (3 - 2 * e);
            y -= 1.25 * smooth;
            tiltZ += smooth * 0.45;
          }
          rig.group.position.set(colToX(b.col) + sx, y, z);
          rig.group.rotation.set(0, 0, tiltZ);
        }
      }

      // collectibles
      for (const c of lane.collectibles) {
        if (c.taken) continue;
        const cx = colToX(c.col);
        if (c.kind === "jar") {
          const jar = this.slotAt(this.jars, nJar++, () => this.createJarSlot());
          jar.group.visible = true;
          jar.group.position.set(cx, 0.72 + Math.sin(t * 2.6 + c.id) * 0.07, z);
          jar.spin.rotation.y = t * 1.5 + c.id * 0.7;
        } else {
          const fish = this.slotAt(this.fishRigs, nFish++, () => this.createFishSlot());
          fish.group.visible = true;
          fish.group.position.set(cx, 1.0 + Math.sin(t * 2.4 + c.id) * 0.06, z);
          fish.sway.rotation.z = Math.sin(t * 2.1 + c.id * 0.5) * 0.07;
        }
      }

      // stilt-house scenery on either flank
      if (lane.decor.leftHouse >= 0) {
        const h = this.slotAt(this.houses, nHouse++, () => this.createHouseSlot());
        h.setVariant(lane.decor.leftHouse);
        h.group.visible = true;
        h.group.position.set(-5.7, 0, z);
        h.group.rotation.y = 0;
        h.lantern.rotation.z = Math.sin(t * 2.0 + idx) * 0.07;
      }
      if (lane.decor.rightHouse >= 0) {
        const h = this.slotAt(this.houses, nHouse++, () => this.createHouseSlot());
        h.setVariant(lane.decor.rightHouse);
        h.group.visible = true;
        h.group.position.set(5.7, 0, z);
        h.group.rotation.y = Math.PI;
        h.lantern.rotation.z = Math.sin(t * 2.0 + idx + 1.3) * 0.07;
      }

      // small water-side extras (buoy / net post / clay pots)
      if (lane.decor.extra >= 1 && lane.decor.extra <= 3) {
        const k = lane.decor.extra - 1;
        const obj = this.slotAt(this.extras[k], nExtra[k]++, () => this.createExtraSlot(k + 1));
        obj.visible = true;
        const side = idx % 2 === 0 ? -1 : 1;
        obj.position.set(side * 4.75, 0.02, z + 0.25);
        if (k === 0) {
          // buoy bob
          obj.position.y = 0.06 + Math.sin(t * 2.3 + idx) * 0.05;
          obj.rotation.z = Math.sin(t * 1.8 + idx) * 0.12;
        }
      }
    }
  }

  private updateDolphins(sim: GameSim, dt: number): void {
    // ambient occasional dolphin leaps (easter egg)
    if ((sim.phase === "playing" || sim.phase === "title") && this.clock >= this.nextDolphinAt) {
      const anyActive = this.dolphinSlots.some((d) => d.active);
      if (!anyActive) {
        const dir: 1 | -1 = Math.random() < 0.5 ? 1 : -1;
        this.spawnDolphin(sim, dir, 5 + Math.random() * 1.6, 2.3 + Math.random() * 0.4);
        this.onAmbientDolphin?.();
      }
      this.nextDolphinAt = this.clock + 7 + Math.random() * 6;
    }

    for (const d of this.dolphinSlots) {
      if (!d.active) continue;
      d.t += dt;
      const p = Math.min(1, d.t / d.dur);
      const side = d.x0;
      const x = side * (6.7 - p * 2.2);
      const y = -0.6 + Math.sin(p * Math.PI) * d.arc;
      const z = d.z0 - p * 2.8;
      d.holder.position.set(x, y, z);
      d.rig.group.rotation.z = Math.cos(p * Math.PI) * 0.95;
      d.holder.scale.setScalar(d.scale);
      if (!d.splashed && p > 0.04) {
        d.splashed = true;
        this.burst("barrel", x, 0.05, z);
      }
      if (!d.landed && p > 0.94) {
        d.landed = true;
        this.burst("barrel", x, 0.05, z);
      }
      if (p >= 1) {
        d.active = false;
        d.holder.visible = false;
      }
    }
  }

  private updateCat(sim: GameSim, dt: number): void {
    const p = sim.player;
    const rig = this.cat;
    const t = this.clock;
    const state = p.state;

    if ((state === "idle" || state === "riding") && this.prevCatState === "hop") {
      this.landSquash = 1;
    }
    this.prevCatState = state;
    this.landSquash = Math.max(0, this.landSquash - dt / 0.16);

    let baseY = DECK_Y;
    if (state === "riding") baseY = BOAT_Y;
    else if (p.onBarrel !== null) baseY = BARREL_Y;

    let y = baseY + p.lift;
    let fallP = 0;
    if (state === "falling") {
      fallP = Math.min(1, sim.overTime / 0.62);
      y = baseY + 0.05 - 2.7 * Math.pow(fallP, 1.55);
    } else if (state === "idle") {
      y += Math.sin(t * 3.4) * 0.024;
    } else if (state === "riding") {
      y += Math.sin(t * 1.9) * 0.03;
    }

    rig.root.position.set(p.x, y, p.z);

    // facing
    const activeHopDir: HopDir | null = p.hop ? p.hop.dir : null;
    const hopP = state === "hop" && p.hop ? Math.min(1, Math.max(0, p.hop.t / p.hop.dur)) : 0;
    const dirAngle = (d: HopDir): number => (d === "left" ? -Math.PI / 2 : d === "right" ? Math.PI / 2 : Math.PI);
    const targetAngle = dirAngle(state === "hop" && activeHopDir ? activeHopDir : p.lastDir);
    let diff = targetAngle - this.faceAngle;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    this.faceAngle += diff * (1 - Math.exp(-dt * 18));
    rig.root.rotation.y = this.faceAngle;

    const hopLift = state === "hop" ? Math.sin(Math.PI * hopP) : 0;
    const squash = this.landSquash;

    // squash & stretch
    const sy = 1 + 0.15 * hopLift - 0.2 * squash;
    const sx = 1 - 0.07 * hopLift + 0.13 * squash;
    rig.body.scale.set(sx, sy, sx);

    // body lean in the direction of travel
    let tiltX = -0.2 * hopLift;
    let tiltZ = 0;
    if (state === "hop") {
      if (activeHopDir === "left") tiltZ = 0.26 * hopLift;
      else if (activeHopDir === "right") tiltZ = -0.26 * hopLift;
    }
    if (state === "riding") tiltZ = Math.sin(t * 1.9) * 0.045;
    if (state === "falling") {
      tiltX = -1.9 * fallP;
      rig.body.scale.set(1 - 0.25 * fallP, 1 - 0.15 * fallP, 1 - 0.25 * fallP);
    }
    rig.body.rotation.x = tiltX;
    rig.body.rotation.z = tiltZ;

    // limbs
    rig.legL.rotation.x = Math.sin(Math.PI * hopP) * 1.0 * (state === "hop" ? 1 : 0);
    rig.legR.rotation.x = -Math.sin(Math.PI * hopP) * 1.0 * (state === "hop" ? 1 : 0);
    const armSwing = state === "hop" ? -Math.sin(Math.PI * hopP) * 1.15 : Math.sin(t * 2.6) * 0.07;
    rig.armL.rotation.x = armSwing;
    rig.armR.rotation.x = armSwing;
    rig.armL.rotation.z = -0.34 - (state === "riding" ? 0.25 : 0) - hopLift * 0.3;
    rig.armR.rotation.z = 0.34 + (state === "riding" ? 0.25 : 0) + hopLift * 0.3;
    rig.tail.rotation.z = Math.sin(t * 6.2) * 0.28 + hopLift * 0.25;
    rig.head.rotation.x = Math.sin(t * 2.3) * 0.03 - hopLift * 0.12;
    rig.hat.rotation.x = 0.06 + hopLift * 0.1 + (state === "falling" ? fallP * 0.4 : 0);

    // blob shadow stays on the surface below the cat
    const shadowScale = Math.max(0.35, 1 - hopLift * 0.4);
    this.catShadow.position.set(p.x, baseY + 0.015, p.z);
    this.catShadow.scale.set(1.35 * shadowScale, 0.68 * shadowScale, 1);
    this.catShadow.visible = state !== "falling" || fallP < 0.15;

    // Fever aura + golden trail
    this.catAura.visible = sim.feverActive && state !== "falling";
    if (this.catAura.visible) {
      this.catAura.position.set(p.x, y + 0.85, p.z);
      const s = 2.4 + Math.sin(t * 8) * 0.3;
      this.catAura.scale.set(s, s, 1);
      this.feverTrailT += dt;
      if (this.feverTrailT >= 0.045 && sim.phase === "playing") {
        this.feverTrailT = 0;
        this.particles.spawn(
          p.x + (Math.random() - 0.5) * 0.5,
          y + 0.3 + Math.random() * 0.7,
          p.z + (Math.random() - 0.5) * 0.5,
          (Math.random() - 0.5) * 0.4,
          0.5 + Math.random() * 0.7,
          (Math.random() - 0.5) * 0.4,
          0.5 + Math.random() * 0.25,
          1.5 + Math.random() * 1.2,
          1.0,
          0.8,
          0.32,
          -0.4,
          0.6,
        );
      }
    } else {
      this.feverTrailT = 0;
    }
  }

  /* ------------------------------------------------------------------ diagnostics */

  diagnostics(): WorldDiagnostics {
    return {
      calls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
      programs: this.renderer.info.programs ? this.renderer.info.programs.length : 0,
      dpr: this.renderer.getPixelRatio(),
      width: this.width,
      height: this.height,
      contextLost: this.contextLost,
      restores: this.restores,
      camera: {
        x: Math.round(this.camera.position.x * 100) / 100,
        y: Math.round(this.camera.position.y * 100) / 100,
        z: Math.round(this.camera.position.z * 100) / 100,
        fov: Math.round(this.camera.fov * 10) / 10,
      },
    };
  }

  /** Screen-space position (CSS pixels) of the character's head, for E2E movement checks. */
  characterScreen(): { x: number; y: number; visible: boolean; worldX: number; worldY: number; worldZ: number } {
    const pos = this.cat.root.position;
    const v = new THREE.Vector3(pos.x, pos.y + 1.05, pos.z);
    const worldX = v.x;
    const worldY = v.y;
    const worldZ = v.z;
    v.project(this.camera);
    return {
      x: (v.x * 0.5 + 0.5) * this.width,
      y: (-v.y * 0.5 + 0.5) * this.height,
      visible: v.z < 1 && v.z > -1,
      worldX,
      worldY,
      worldZ,
    };
  }

  /** Count of active (visible) pooled drawables — used by the stability check. */
  poolStats(): { visibleHouses: number; visibleBoats: number; visibleBarrels: number; activePiers: number; pierPool: number; sceneChildren: number } {
    return {
      visibleHouses: this.houses.filter((h) => h.group.visible).length,
      visibleBoats: this.boats.filter((b) => b.group.visible).length,
      visibleBarrels: this.barrels.filter((b) => b.group.visible).length,
      activePiers: this.activePiers.size,
      pierPool: this.pierPool.length,
      sceneChildren: this.scene.children.length,
    };
  }

  /**
   * Real scene audit: read the pooled Three.js objects after a sync and report, per lane row,
   * which rows actually have a visible platform (pier deck / sampan / barrel) and scenery drawn.
   * Derived from `visible` flags and world positions, not from the lane logic.
   */
  sceneLaneAudit(): SceneLaneAuditRow[] {
    const rows = new Map<number, { platform: boolean; decor: number; props: number; objects: number }>();
    const touch = (z: number) => {
      const row = Math.round(-z / LANE_SPACING);
      let entry = rows.get(row);
      if (!entry) {
        entry = { platform: false, decor: 0, props: 0, objects: 0 };
        rows.set(row, entry);
      }
      return entry;
    };

    for (const view of this.activePiers.values()) {
      if (!view.group.visible) continue;
      const e = touch(view.group.position.z);
      e.platform = true;
      e.objects += 1;
    }
    for (const b of this.boats) {
      if (!b.group.visible) continue;
      const e = touch(b.group.position.z);
      e.platform = true;
      e.objects += 1;
    }
    for (const b of this.barrels) {
      if (!b.group.visible) continue;
      const e = touch(b.group.position.z);
      e.platform = true;
      e.objects += 1;
    }
    for (const h of this.houses) {
      if (!h.group.visible) continue;
      const e = touch(h.group.position.z);
      e.decor += 1;
      e.objects += 1;
    }
    for (const j of this.jars) {
      if (!j.group.visible) continue;
      const e = touch(j.group.position.z);
      e.props += 1;
      e.objects += 1;
    }
    for (const f of this.fishRigs) {
      if (!f.group.visible) continue;
      const e = touch(f.group.position.z);
      e.props += 1;
      e.objects += 1;
    }
    for (const o of [...this.obsLantern, ...this.obsCrate, ...this.obsBasket]) {
      if (!o.group.visible) continue;
      const e = touch(o.group.position.z);
      e.props += 1;
      e.objects += 1;
    }
    for (const s of this.lanternStrings) {
      if (!s.group.visible) continue;
      const e = touch(s.group.position.z);
      e.decor += 1;
      e.objects += 1;
    }
    for (const r of this.racks) {
      if (!r.visible) continue;
      const e = touch(r.position.z - 0.3); // racks sit 0.3 units behind the row centre line
      e.decor += 1;
      e.objects += 1;
    }
    for (const arr of this.extras) {
      for (const x of arr) {
        if (!x.visible) continue;
        const e = touch(x.position.z - 0.25); // water-side extras sit 0.25 units in front
        e.decor += 1;
        e.objects += 1;
      }
    }

    return Array.from(rows.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([row, e]) => ({ row, z: laneToZ(row), platform: e.platform, decor: e.decor, props: e.props, objects: e.objects }));
  }

  dispose(): void {
    this.canvas.removeEventListener("webglcontextlost", this.onContextLost);
    this.canvas.removeEventListener("webglcontextrestored", this.onContextRestored);
    this.renderer.dispose();
  }
}

type CollectibleColor = "jar" | "fish";

/** World-space position of a lane cell (for event bursts from the shell). */
export function cellPosition(row: number, col: number, y = DECK_Y): LeapStart {
  return { x: colToX(col), y, z: laneToZ(row) };
}

export function nearestCol(x: number): number {
  return xToCol(x);
}
