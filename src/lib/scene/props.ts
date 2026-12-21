import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { Mats } from "@/lib/scene/materials";

let currentOutline: THREE.Material = new THREE.MeshBasicMaterial({ color: 0x3a2118, side: THREE.BackSide });
export function setOutlineMaterial(mat: THREE.Material): void {
  currentOutline = mat;
}

/** Add a toon-shaded mesh with an inverted-hull black outline. */
export function addOutlined(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  outlineScale = 1.06,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  if (outlineScale > 0) {
    const o = new THREE.Mesh(geo, currentOutline);
    o.position.copy(mesh.position);
    o.scale.setScalar(outlineScale);
    o.userData.isOutline = true;
    parent.add(o);
  }
  return mesh;
}

/** Clone a geometry and bake a transform into it (for merging static parts). */
function tx(
  geo: THREE.BufferGeometry,
  x = 0,
  y = 0,
  z = 0,
  rx = 0,
  ry = 0,
  rz = 0,
  sx = 1,
  sy = 1,
  sz = 1,
): THREE.BufferGeometry {
  const g = geo.clone();
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(sx, sy, sz),
  );
  g.applyMatrix4(m);
  return g;
}

function mergeAll(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false);
  if (!merged) throw new Error("mergeGeometries failed");
  for (const p of parts) p.dispose();
  return merged;
}

/* ------------------------------------------------------------------ rig interfaces */

export interface CatRig {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  hat: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  tail: THREE.Group;
}

export interface BoatRig {
  group: THREE.Group;
  glow: THREE.Sprite;
}

export interface BarrelRig {
  group: THREE.Group;
  warn: THREE.Sprite;
}

export interface JarRig {
  group: THREE.Group;
  spin: THREE.Group;
  glow: THREE.Sprite;
}

export interface FishRig {
  group: THREE.Group;
  glow: THREE.Sprite;
  sway: THREE.Group;
}

export interface HouseRig {
  group: THREE.Group;
  body: THREE.Mesh;
  roof: THREE.Mesh;
  lantern: THREE.Group;
  glow: THREE.Sprite;
  setVariant(v: number): void;
}

export interface LanternStringRig {
  group: THREE.Group;
  row: THREE.Group;
}

export interface ObstacleRig {
  group: THREE.Group;
  sway?: THREE.Group;
}

export interface DolphinRig {
  group: THREE.Group;
}

export interface PierGeos {
  fullDeck: THREE.BufferGeometry;
  narrowDeck: THREE.BufferGeometry;
  fullEdges: THREE.BufferGeometry;
  narrowEdges: THREE.BufferGeometry;
  fullPosts: THREE.BufferGeometry;
  narrowPosts: THREE.BufferGeometry;
}

/* ------------------------------------------------------------------ prop kit */

export class PropKit {
  readonly mats: Mats;
  readonly pier: PierGeos;

  private boatHullGeo: THREE.BufferGeometry;
  private boatSeatsGeo: THREE.BufferGeometry;
  private boatInnerGeo: THREE.BufferGeometry;
  private boatOarGeo: THREE.BufferGeometry;
  private barrelLathe: THREE.BufferGeometry;
  private barrelHoopsGeo: THREE.BufferGeometry;
  private jarLathe: THREE.BufferGeometry;
  private labelGeo: THREE.CylinderGeometry;
  private jarLidGeo: THREE.BufferGeometry;
  private lanternLathe: THREE.BufferGeometry;
  private lanternGoldGeo: THREE.BufferGeometry;
  private fishBodyGeo: THREE.SphereGeometry;

  private fishSet: {
    bodies: THREE.BufferGeometry;
    outlines: THREE.BufferGeometry;
    tails: THREE.BufferGeometry;
    eyes: THREE.BufferGeometry;
    strings: THREE.BufferGeometry;
    stick: THREE.BufferGeometry;
  };
  private rackFish: { bodies: THREE.BufferGeometry; outlines: THREE.BufferGeometry; tails: THREE.BufferGeometry; strings: THREE.BufferGeometry; frame: THREE.BufferGeometry; frameOutline: THREE.BufferGeometry };
  private lanternRowSet: { red: THREE.BufferGeometry; gold: THREE.BufferGeometry; rope: THREE.BufferGeometry; poles: THREE.BufferGeometry };

  private houseWood: THREE.BufferGeometry;
  private houseBody: THREE.BufferGeometry;
  private houseRoof: THREE.BufferGeometry;
  private houseWindows: THREE.BufferGeometry;
  private houseEdges: THREE.BufferGeometry;
  private houseLanternRed: THREE.BufferGeometry;

  private crateGeo: THREE.BoxGeometry;
  private crateEdges: THREE.BufferGeometry;
  private crateSlats: THREE.BufferGeometry;
  private basketLathe: THREE.BufferGeometry;
  private poleLanternRed: THREE.BufferGeometry;
  private poleLanternGold: THREE.BufferGeometry;
  private lanternPoleGeo: THREE.BufferGeometry;
  private lanternBaseGeo: THREE.BoxGeometry;

  constructor(mats: Mats) {
    this.mats = mats;
    setOutlineMaterial(mats.outline);

    /* ---------- pier geometries ---------- */
    const fullDeck = new THREE.BoxGeometry(8.2, 0.24, 1.68);
    const narrowDeck = new THREE.BoxGeometry(4.7, 0.2, 1.46);
    const post = new THREE.CylinderGeometry(0.13, 0.15, 1.15, 8);
    const beam = new THREE.BoxGeometry(8.0, 0.14, 0.16);
    const postParts: THREE.BufferGeometry[] = [];
    for (const x of [-4.0, -1.35, 1.35, 4.0]) {
      for (const z of [-0.68, 0.68]) postParts.push(tx(post, x, -0.25, z));
    }
    postParts.push(tx(beam, 0, 0.14, -0.68), tx(beam, 0, 0.14, 0.68));
    const fullPosts = mergeAll(postParts);

    const narrowPostParts: THREE.BufferGeometry[] = [];
    for (const x of [-2.25, 2.25]) {
      for (const z of [-0.56, 0.56]) narrowPostParts.push(tx(post, x, -0.25, z));
    }
    narrowPostParts.push(
      tx(new THREE.BoxGeometry(4.5, 0.12, 0.14), 0, 0.14, -0.56),
      tx(new THREE.BoxGeometry(4.5, 0.12, 0.14), 0, 0.14, 0.56),
    );
    const narrowPosts = mergeAll(narrowPostParts);

    this.pier = {
      fullDeck,
      narrowDeck,
      fullEdges: new THREE.EdgesGeometry(fullDeck, 30),
      narrowEdges: new THREE.EdgesGeometry(narrowDeck, 30),
      fullPosts,
      narrowPosts,
    };
    post.dispose();
    beam.dispose();

    /* ---------- boat geometries ---------- */
    const hullShape = new THREE.Shape();
    const hullPts: [number, number][] = [
      [-1.12, 0],
      [-0.74, 0.36],
      [-0.1, 0.48],
      [0.56, 0.4],
      [1.12, 0],
      [0.56, -0.4],
      [-0.1, -0.48],
      [-0.74, -0.36],
    ];
    hullShape.moveTo(hullPts[0][0], hullPts[0][1]);
    for (let i = 1; i < hullPts.length; i += 1) hullShape.lineTo(hullPts[i][0], hullPts[i][1]);
    hullShape.closePath();
    const hull = new THREE.ExtrudeGeometry(hullShape, {
      depth: 0.4,
      bevelEnabled: true,
      bevelSize: 0.05,
      bevelThickness: 0.05,
      bevelSegments: 2,
      curveSegments: 6,
    });
    hull.rotateX(-Math.PI / 2);
    hull.translate(0, -0.14, 0);
    this.boatHullGeo = hull;
    const seat = new THREE.BoxGeometry(0.15, 0.07, 0.86);
    const bowSeat = new THREE.BoxGeometry(0.3, 0.06, 0.5);
    this.boatSeatsGeo = mergeAll([
      tx(seat, -0.4, 0.27, 0),
      tx(seat, 0.32, 0.27, 0),
      tx(bowSeat, 0.82, 0.25, 0),
    ]);
    const floor = new THREE.BoxGeometry(1.55, 0.05, 0.56);
    const keelRib = new THREE.BoxGeometry(0.1, 0.05, 0.78);
    this.boatInnerGeo = mergeAll([tx(floor, 0, 0.14, 0), tx(keelRib, -0.1, 0.18, 0)]);
    this.boatOarGeo = mergeAll([
      tx(new THREE.CylinderGeometry(0.026, 0.026, 1.5, 6), 0.05, 0.38, 0.12, 0, 0.5, Math.PI / 2 - 0.12),
      tx(new THREE.BoxGeometry(0.36, 0.03, 0.14), 0.8, 0.35, -0.28, 0, 0.5, 0),
    ]);
    seat.dispose();
    bowSeat.dispose();
    floor.dispose();
    keelRib.dispose();

    /* ---------- barrel geometries ---------- */
    const barrelProfile = [
      new THREE.Vector2(0.001, -0.37),
      new THREE.Vector2(0.27, -0.37),
      new THREE.Vector2(0.36, -0.24),
      new THREE.Vector2(0.385, -0.05),
      new THREE.Vector2(0.385, 0.05),
      new THREE.Vector2(0.36, 0.24),
      new THREE.Vector2(0.27, 0.37),
      new THREE.Vector2(0.001, 0.37),
    ];
    this.barrelLathe = new THREE.LatheGeometry(barrelProfile, 18);
    const hoop = new THREE.TorusGeometry(0.368, 0.026, 6, 20);
    const rim = new THREE.TorusGeometry(0.275, 0.026, 6, 18);
    this.barrelHoopsGeo = mergeAll([
      tx(hoop, 0, -0.22, 0, Math.PI / 2, 0, 0, 0.985, 0.985, 0.985),
      tx(hoop, 0, 0, 0, Math.PI / 2, 0, 0, 1.015, 1.015, 1.015),
      tx(hoop, 0, 0.22, 0, Math.PI / 2, 0, 0, 0.985, 0.985, 0.985),
      tx(rim, 0, 0.365, 0, Math.PI / 2, 0, 0),
    ]);
    hoop.dispose();
    rim.dispose();

    /* ---------- jar geometries ---------- */
    const jarProfile = [
      new THREE.Vector2(0.001, -0.26),
      new THREE.Vector2(0.15, -0.26),
      new THREE.Vector2(0.235, -0.19),
      new THREE.Vector2(0.255, -0.05),
      new THREE.Vector2(0.245, 0.07),
      new THREE.Vector2(0.2, 0.16),
      new THREE.Vector2(0.155, 0.2),
      new THREE.Vector2(0.001, 0.2),
    ];
    this.jarLathe = new THREE.LatheGeometry(jarProfile, 18);
    this.labelGeo = new THREE.CylinderGeometry(0.263, 0.263, 0.17, 18, 1, true);
    this.jarLidGeo = mergeAll([
      tx(new THREE.CylinderGeometry(0.17, 0.16, 0.075, 14), 0, 0.225, 0),
      tx(new THREE.SphereGeometry(0.045, 8, 6), 0, 0.275, 0),
    ]);

    /* ---------- lantern geometry (red body + gold caps/tassel set) ---------- */
    const lanternProfile = [
      new THREE.Vector2(0.001, -0.17),
      new THREE.Vector2(0.09, -0.17),
      new THREE.Vector2(0.155, -0.1),
      new THREE.Vector2(0.18, 0),
      new THREE.Vector2(0.155, 0.1),
      new THREE.Vector2(0.09, 0.17),
      new THREE.Vector2(0.001, 0.17),
    ];
    this.lanternLathe = new THREE.LatheGeometry(lanternProfile, 14);
    const cap = new THREE.CylinderGeometry(0.09, 0.09, 0.055, 8);
    this.lanternGoldGeo = mergeAll([
      tx(cap, 0, 0.19, 0),
      tx(cap, 0, -0.19, 0),
      tx(new THREE.CylinderGeometry(0.022, 0.032, 0.17, 5), 0, -0.3, 0),
    ]);
    cap.dispose();

    this.fishBodyGeo = new THREE.SphereGeometry(0.13, 12, 8);

    /* ---------- collectible salted-fish string (merged) ---------- */
    const fishXs = [-0.3, 0, 0.3];
    const fishRot = [-0.06, 0.02, 0.05];
    const fScale = 1.22;
    const bodyParts: THREE.BufferGeometry[] = [];
    const outlineParts: THREE.BufferGeometry[] = [];
    const tailParts: THREE.BufferGeometry[] = [];
    const eyeParts: THREE.BufferGeometry[] = [];
    const stringParts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 3; i += 1) {
      const x = fishXs[i];
      const rz = fishRot[i];
      bodyParts.push(tx(this.fishBodyGeo, x, 0.03, 0, 0, 0, rz, 1.35 * fScale, 0.62 * fScale, 0.28 * fScale));
      outlineParts.push(tx(this.fishBodyGeo, x, 0.03, 0, 0, 0, rz, 1.35 * fScale * 1.12, 0.62 * fScale * 1.12, 0.28 * fScale * 1.12));
      tailParts.push(tx(new THREE.ConeGeometry(0.075, 0.12, 6), x - 0.24, 0.03, 0, 0, 0, Math.PI / 2 + rz, fScale, fScale, fScale));
      eyeParts.push(tx(new THREE.SphereGeometry(0.017, 6, 5), x + 0.14, 0.055, 0.038, 0, 0, 0, fScale, fScale, fScale));
      stringParts.push(tx(new THREE.CylinderGeometry(0.008, 0.008, 0.15, 4), x, 0.27, 0));
    }
    const stickParts = [tx(new THREE.CylinderGeometry(0.022, 0.022, 0.9, 6), 0, 0.36, 0, 0, 0, Math.PI / 2)];
    this.fishSet = {
      bodies: mergeAll(bodyParts),
      outlines: mergeAll(outlineParts),
      tails: mergeAll(tailParts),
      eyes: mergeAll(eyeParts),
      strings: mergeAll(stringParts),
      stick: mergeAll(stickParts),
    };

    /* ---------- drying-rack fish + frame (merged) ---------- */
    const rackXs = [-0.72, -0.24, 0.24, 0.72];
    const rb: THREE.BufferGeometry[] = [];
    const ro: THREE.BufferGeometry[] = [];
    const rt: THREE.BufferGeometry[] = [];
    const rs: THREE.BufferGeometry[] = [];
    const rf: THREE.BufferGeometry[] = [];
    const rfo: THREE.BufferGeometry[] = [];
    for (const x of rackXs) {
      const rz = x < 0 ? -0.06 : 0.05;
      rb.push(tx(this.fishBodyGeo, x, 1.12, 0, 0, 0, rz, 1.35 * 1.25, 0.62 * 1.25, 0.28 * 1.25));
      ro.push(tx(this.fishBodyGeo, x, 1.12, 0, 0, 0, rz, 1.35 * 1.25 * 1.12, 0.62 * 1.25 * 1.12, 0.28 * 1.25 * 1.12));
      rt.push(tx(new THREE.ConeGeometry(0.075, 0.12, 6), x - 0.24, 1.12, 0, 0, 0, Math.PI / 2 + rz, 1.25, 1.25, 1.25));
      rs.push(tx(new THREE.CylinderGeometry(0.008, 0.008, 0.14, 4), x, 1.33, 0));
    }
    const poles: THREE.BufferGeometry[] = [];
    for (const side of [-1, 1]) {
      poles.push(tx(new THREE.CylinderGeometry(0.04, 0.05, 1.5, 6), side * 0.95, 0.75, 0));
    }
    rf.push(...poles, tx(new THREE.CylinderGeometry(0.035, 0.035, 2.15, 6), 0, 1.42, 0, 0, 0, Math.PI / 2));
    for (const p of poles) rfo.push(p.clone().scale(1, 1, 1));
    void rfo;
    this.rackFish = {
      bodies: mergeAll(rb),
      outlines: mergeAll(ro),
      tails: mergeAll(rt),
      strings: mergeAll(rs),
      frame: mergeAll(rf),
      frameOutline: mergeAll(poles.map((p) => tx(p, 0, 0, 0, 0, 0, 0, 1.1, 1.02, 1.1))),
    };

    /* ---------- lantern string row (merged lanterns) ---------- */
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(-4.25, 3.35, -0.72),
      new THREE.Vector3(0, 2.85, -0.72),
      new THREE.Vector3(4.25, 3.35, -0.72),
    );
    const redParts: THREE.BufferGeometry[] = [];
    const goldParts: THREE.BufferGeometry[] = [];
    for (const t of [0.13, 0.31, 0.5, 0.69, 0.87]) {
      const p = curve.getPoint(t);
      redParts.push(tx(this.lanternLathe, p.x, p.y - 0.29, p.z, 0, 0, 0, 0.95, 0.95, 0.95));
      goldParts.push(tx(this.lanternGoldGeo, p.x, p.y - 0.29, p.z, 0, 0, 0, 0.95, 0.95, 0.95));
    }
    const poleParts: THREE.BufferGeometry[] = [];
    for (const side of [-1, 1]) poleParts.push(tx(new THREE.CylinderGeometry(0.06, 0.085, 3.4, 7), side * 4.25, 1.7, -0.72));
    this.lanternRowSet = {
      red: mergeAll(redParts),
      gold: mergeAll(goldParts),
      rope: new THREE.TubeGeometry(curve, 16, 0.028, 5, false),
      poles: mergeAll(poleParts),
    };

    /* ---------- lantern-pole obstacle (merged) ---------- */
    this.lanternBaseGeo = new THREE.BoxGeometry(0.4, 0.12, 0.4);
    this.lanternPoleGeo = mergeAll([
      tx(new THREE.CylinderGeometry(0.05, 0.065, 1.4, 7), 0, 0.8, 0),
      tx(new THREE.BoxGeometry(0.5, 0.06, 0.07), 0.2, 1.46, 0),
    ]);
    this.poleLanternRed = tx(this.lanternLathe, 0, -0.26, 0, 0, 0, 0, 0.95, 0.95, 0.95);
    this.poleLanternGold = mergeAll([
      tx(this.lanternGoldGeo, 0, -0.26, 0, 0, 0, 0, 0.95, 0.95, 0.95),
      tx(new THREE.CylinderGeometry(0.012, 0.012, 0.14, 4), 0, -0.02, 0),
    ]);

    /* ---------- crate & basket ---------- */
    this.crateGeo = new THREE.BoxGeometry(0.68, 0.66, 0.68);
    this.crateEdges = new THREE.EdgesGeometry(this.crateGeo, 30);
    this.crateSlats = mergeAll([
      tx(new THREE.BoxGeometry(0.74, 0.07, 0.09), 0, 0.68, -0.22),
      tx(new THREE.BoxGeometry(0.74, 0.07, 0.09), 0, 0.68, 0.22),
    ]);
    const basketProfile = [
      new THREE.Vector2(0.001, 0),
      new THREE.Vector2(0.2, 0),
      new THREE.Vector2(0.27, 0.2),
      new THREE.Vector2(0.3, 0.42),
      new THREE.Vector2(0.305, 0.5),
      new THREE.Vector2(0.001, 0.5),
    ];
    this.basketLathe = new THREE.LatheGeometry(basketProfile, 14);

    /* ---------- stilt-house geometries ---------- */
    const woodParts: THREE.BufferGeometry[] = [];
    const stilt = new THREE.BoxGeometry(0.15, 1.25, 0.15);
    for (const x of [-0.82, 0.82]) for (const z of [-0.82, 0.82]) woodParts.push(tx(stilt, x, 0.22, z));
    woodParts.push(tx(new THREE.BoxGeometry(2.14, 0.14, 2.02), 0, 0.85, 0));
    // door on the lane-facing (+x) side
    woodParts.push(tx(new THREE.BoxGeometry(0.07, 0.9, 0.52), 0.955, 1.38, -0.3));
    woodParts.push(tx(new THREE.BoxGeometry(0.1, 0.1, 0.62), 0.97, 1.86, -0.3));
    // window frames
    woodParts.push(tx(new THREE.BoxGeometry(0.08, 0.52, 0.58), 0.955, 1.86, 0.45));
    woodParts.push(tx(new THREE.BoxGeometry(0.06, 0.5, 0.56), 0.2, 1.86, 0.935));
    // little ladder
    woodParts.push(tx(new THREE.BoxGeometry(0.06, 0.95, 0.06), 1.12, 1.28, 0.22, 0, 0, -0.18));
    woodParts.push(tx(new THREE.BoxGeometry(0.06, 0.95, 0.06), 1.12, 1.28, 0.56, 0, 0, -0.18));
    for (let i = 0; i < 4; i += 1) {
      woodParts.push(tx(new THREE.BoxGeometry(0.05, 0.05, 0.4), 1.02 + i * 0.065, 0.96 + i * 0.23, 0.39));
    }
    this.houseWood = mergeAll(woodParts);
    stilt.dispose();

    this.houseBody = new THREE.BoxGeometry(1.9, 1.45, 1.85);
    this.houseBody.translate(0, 1.66, 0);

    const slope = new THREE.BoxGeometry(1.2, 0.1, 2.2);
    this.houseRoof = mergeAll([
      tx(slope, -0.5, 2.68, 0, 0, 0, -0.56),
      tx(slope, 0.5, 2.68, 0, 0, 0, 0.56),
      tx(new THREE.BoxGeometry(0.18, 0.12, 2.26), 0, 3.0, 0),
    ]);
    slope.dispose();

    this.houseWindows = mergeAll([
      tx(new THREE.BoxGeometry(0.06, 0.4, 0.46), 0.965, 1.86, 0.45),
      tx(new THREE.BoxGeometry(0.44, 0.4, 0.06), 0.2, 1.86, 0.95),
    ]);
    const bodyEdges = new THREE.EdgesGeometry(this.houseBody, 30);
    const roofEdges = new THREE.EdgesGeometry(this.houseRoof, 30);
    const mergedEdges = mergeGeometries([bodyEdges, roofEdges], false);
    this.houseEdges = mergedEdges ?? bodyEdges;
    bodyEdges.dispose();
    roofEdges.dispose();
    this.houseLanternRed = tx(this.lanternLathe, 0, 0, 0, 0, 0, 0, 0.8, 0.8, 0.8);
  }

  /* ------------------------------------------------------------------ cat */

  createCat(): CatRig {
    const m = this.mats;
    const fur = m.toon(0xfff1d4);
    const furOrange = m.toon(0xf2a052);
    const shirt = m.toon(0x2f8ea0);
    const shorts = m.toon(0x2c4c73);
    const straw = m.toon(0xedc06b);
    const strawDark = m.toon(0xc8963f);
    const pink = m.toon(0xff9aa8);
    const cheek = m.toon(0xffb3ae);
    const black = m.basic(0x2a1a16);
    const white = m.basic(0xfffaf0);
    const red = m.toon(0xd94b3a);

    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);

    const legGeo = new THREE.CapsuleGeometry(0.085, 0.15, 4, 10);
    const pawGeo = new THREE.SphereGeometry(0.095, 10, 8);
    const mkLeg = (side: number) => {
      const g = new THREE.Group();
      g.position.set(side * 0.125, 0.38, 0);
      addOutlined(g, legGeo, fur, 0, -0.15, 0, 1.08);
      addOutlined(g, pawGeo, fur, 0, -0.29, 0.02, 1.08);
      body.add(g);
      return g;
    };
    const legL = mkLeg(-1);
    const legR = mkLeg(1);

    // shorts / hips
    addOutlined(body, new THREE.CylinderGeometry(0.24, 0.26, 0.2, 14), shorts, 0, 0.4, 0, 1.06);
    // torso
    addOutlined(body, new THREE.CapsuleGeometry(0.27, 0.16, 6, 14), shirt, 0, 0.66, 0, 1.05);
    // belly
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), fur);
    belly.scale.set(1, 1.12, 0.5);
    belly.position.set(0, 0.6, 0.2);
    body.add(belly);
    // neckerchief
    const kerchief = addOutlined(body, new THREE.ConeGeometry(0.165, 0.17, 4), red, 0, 0.86, 0.2, 1.06);
    kerchief.rotation.set(Math.PI, Math.PI / 4, 0);

    // arms
    const armGeo = new THREE.CapsuleGeometry(0.075, 0.16, 4, 10);
    const handGeo = new THREE.SphereGeometry(0.085, 10, 8);
    const mkArm = (side: number) => {
      const g = new THREE.Group();
      g.position.set(side * 0.31, 0.8, 0.02);
      g.rotation.z = side * 0.34;
      addOutlined(g, armGeo, shirt, 0, -0.11, 0, 1.09);
      addOutlined(g, handGeo, fur, 0, -0.25, 0, 1.09);
      body.add(g);
      return g;
    };
    const armL = mkArm(-1);
    const armR = mkArm(1);

    // tail
    const tail = new THREE.Group();
    tail.position.set(0, 0.5, -0.22);
    const tailGeo = new THREE.CapsuleGeometry(0.065, 0.26, 4, 8);
    const tailSeg = addOutlined(tail, tailGeo, furOrange, 0, 0.16, -0.14, 1.09);
    tailSeg.rotation.x = -0.75;
    addOutlined(tail, new THREE.SphereGeometry(0.072, 8, 6), fur, 0, 0.33, -0.23, 1.09);
    body.add(tail);

    // head
    const head = new THREE.Group();
    head.position.set(0, 1.1, 0);
    body.add(head);
    addOutlined(head, new THREE.SphereGeometry(0.31, 16, 12), fur, 0, 0, 0, 1.05);
    // orange fur patch
    const patch = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), furOrange);
    patch.scale.set(1.3, 0.9, 0.55);
    patch.position.set(0.17, 0.17, 0.14);
    patch.rotation.z = -0.5;
    head.add(patch);
    // ears
    const earGeo = new THREE.ConeGeometry(0.11, 0.2, 8);
    const earL = addOutlined(head, earGeo, furOrange, -0.2, 0.29, 0, 1.08);
    earL.rotation.z = 0.28;
    const earR = addOutlined(head, earGeo, furOrange, 0.2, 0.29, 0, 1.08);
    earR.rotation.z = -0.28;
    // eyes
    const eyeGeo = new THREE.SphereGeometry(0.045, 10, 8);
    const glintGeo = new THREE.SphereGeometry(0.016, 6, 6);
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(eyeGeo, black);
      eye.position.set(side * 0.115, 0.03, 0.275);
      head.add(eye);
      const glint = new THREE.Mesh(glintGeo, white);
      glint.position.set(side * 0.115 + 0.018, 0.05, 0.315);
      head.add(glint);
    }
    // nose + cheeks
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.034, 8, 6), pink);
    nose.position.set(0, -0.045, 0.315);
    head.add(nose);
    for (const side of [-1, 1]) {
      const c = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), cheek);
      c.scale.set(1, 0.6, 0.18);
      c.position.set(side * 0.2, -0.065, 0.225);
      head.add(c);
    }
    // whiskers
    const whiskerGeo = new THREE.BoxGeometry(0.15, 0.012, 0.012);
    for (const side of [-1, 1]) {
      for (const dy of [-0.02, -0.075]) {
        const w = new THREE.Mesh(whiskerGeo, white);
        w.position.set(side * 0.27, dy, 0.24);
        w.rotation.z = side * (dy > -0.05 ? 0.16 : -0.05);
        w.rotation.y = -side * 0.3;
        head.add(w);
      }
    }
    // bamboo hat
    const hat = new THREE.Group();
    hat.position.set(0, 0.3, 0);
    addOutlined(hat, new THREE.ConeGeometry(0.52, 0.27, 20), straw, 0, 0.1, 0, 1.045);
    addOutlined(hat, new THREE.CylinderGeometry(0.24, 0.27, 0.055, 14), strawDark, 0, -0.015, 0, 1.06);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), strawDark);
    knob.position.set(0, 0.245, 0);
    hat.add(knob);
    hat.rotation.x = 0.06;
    head.add(hat);

    // fishing rod strapped diagonally across the back (kept clear of the hat brim)
    const rod = new THREE.Group();
    rod.position.set(0.28, 0.62, -0.2);
    rod.rotation.set(-0.32, 0, 0.62);
    const rodMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.95, 6), m.stickMat);
    rodMesh.position.set(0, 0.45, 0);
    rod.add(rodMesh);
    const rodTip = new THREE.Mesh(new THREE.SphereGeometry(0.032, 6, 5), m.basic(0xff5a3c));
    rodTip.position.set(0, 0.93, 0);
    rod.add(rodTip);
    body.add(rod);

    root.scale.setScalar(1.14);
    return { root, body, head, hat, armL, armR, legL, legR, tail };
  }

  /* ------------------------------------------------------------------ boat */

  createBoat(): BoatRig {
    const m = this.mats;
    const group = new THREE.Group();
    addOutlined(group, this.boatHullGeo, m.hullMat, 0, 0, 0, 1.045);
    group.add(new THREE.Mesh(this.boatInnerGeo, m.hullInnerMat));
    group.add(new THREE.Mesh(this.boatSeatsGeo, m.hullMat));
    group.add(new THREE.Mesh(this.boatOarGeo, m.stickMat));
    const lantern = new THREE.Mesh(this.lanternLathe, m.lanternRedMat);
    lantern.scale.setScalar(0.5);
    lantern.position.set(-0.92, 0.55, 0);
    group.add(lantern);
    const glow = new THREE.Sprite(m.glowSprite(0xffa24a, 0.5));
    glow.scale.set(0.85, 0.85, 1);
    glow.position.set(-0.92, 0.55, 0);
    group.add(glow);
    return { group, glow };
  }

  /* ------------------------------------------------------------------ barrel */

  createBarrel(): BarrelRig {
    const m = this.mats;
    const group = new THREE.Group();
    const inner = new THREE.Group();
    inner.position.y = -0.37;
    group.add(inner);
    addOutlined(inner, this.barrelLathe, m.barrelMat, 0, 0, 0, 1.05);
    inner.add(new THREE.Mesh(this.barrelHoopsGeo, m.hoopMat));
    const warn = new THREE.Sprite(m.glowSprite(0xff6a3a, 0.85));
    warn.scale.set(0.1, 0.1, 1);
    warn.position.y = 0.55;
    warn.visible = false;
    group.add(warn);
    return { group, warn };
  }

  /* ------------------------------------------------------------------ jar */

  createJar(): JarRig {
    const m = this.mats;
    const group = new THREE.Group();
    const spin = new THREE.Group();
    spin.position.y = 0.28;
    group.add(spin);
    addOutlined(spin, this.jarLathe, m.jarMat, 0, 0, 0, 1.07);
    const labelMat = m.jarLabelMat.clone();
    labelMat.side = THREE.DoubleSide;
    const label = new THREE.Mesh(this.labelGeo, labelMat);
    label.position.y = -0.02;
    spin.add(label);
    spin.add(new THREE.Mesh(this.jarLidGeo, m.lidMat));
    const glow = new THREE.Sprite(m.glowSprite(0xffcf6e, 0.3));
    glow.scale.set(1.15, 1.15, 1);
    glow.position.y = 0.26;
    group.add(glow);
    group.scale.setScalar(1.12);
    return { group, spin, glow };
  }

  /* ------------------------------------------------------------------ fish string */

  createFish(): FishRig {
    const m = this.mats;
    const group = new THREE.Group();
    const sway = new THREE.Group();
    group.add(sway);
    sway.add(new THREE.Mesh(this.fishSet.stick, m.bambooMat));
    sway.add(new THREE.Mesh(this.fishSet.strings, m.ropeMat));
    sway.add(new THREE.Mesh(this.fishSet.bodies, m.fishMat));
    sway.add(new THREE.Mesh(this.fishSet.outlines, m.outline));
    sway.add(new THREE.Mesh(this.fishSet.tails, m.fishFinMat));
    sway.add(new THREE.Mesh(this.fishSet.eyes, m.basic(0x2a1a16)));
    const glow = new THREE.Sprite(m.glowSprite(0xffe08a, 0.24));
    glow.scale.set(1.25, 1.25, 1);
    glow.position.y = 0.12;
    group.add(glow);
    group.scale.setScalar(1.22);
    return { group, glow, sway };
  }

  /* ------------------------------------------------------------------ stilt house */

  createHouse(): HouseRig {
    const m = this.mats;
    const group = new THREE.Group();
    group.add(new THREE.Mesh(this.houseWood, m.darkWoodMat));
    const body = new THREE.Mesh(this.houseBody, m.wallMats[0]);
    group.add(body);
    const roof = new THREE.Mesh(this.houseRoof, m.roofMats[0]);
    group.add(roof);
    group.add(new THREE.Mesh(this.houseWindows, m.windowGlowMat));
    group.add(new THREE.LineSegments(this.houseEdges, m.inkLine));

    const lantern = new THREE.Group();
    lantern.position.set(1.08, 2.18, 0.92);
    lantern.add(new THREE.Mesh(this.houseLanternRed, m.lanternRedMat));
    const glow = new THREE.Sprite(m.glowSprite(0xff8b4a, 0.55));
    glow.scale.set(1.3, 1.3, 1);
    lantern.add(glow);
    group.add(lantern);

    const rig: HouseRig = {
      group,
      body,
      roof,
      lantern,
      glow,
      setVariant(v: number) {
        const idx = Math.max(0, Math.min(m.wallMats.length - 1, v));
        body.material = m.wallMats[idx];
        roof.material = m.roofMats[idx];
      },
    };
    return rig;
  }

  /* ------------------------------------------------------------------ obstacles */

  createObstacle(kind: "lantern" | "crate" | "basket"): ObstacleRig {
    const m = this.mats;
    const group = new THREE.Group();
    if (kind === "lantern") {
      addOutlined(group, this.lanternBaseGeo, m.stoneMat, 0, 0.06, 0, 1.06);
      addOutlined(group, this.lanternPoleGeo, m.darkWoodMat, 0, 0, 0, 1.06);
      const sway = new THREE.Group();
      sway.position.set(0.38, 1.43, 0);
      sway.add(new THREE.Mesh(this.poleLanternRed, m.lanternRedMat));
      sway.add(new THREE.Mesh(this.poleLanternGold, m.lanternGoldMat));
      const glow = new THREE.Sprite(m.glowSprite(0xff8b4a, 0.6));
      glow.scale.set(1.2, 1.2, 1);
      glow.position.set(0, -0.26, 0);
      sway.add(glow);
      group.add(sway);
      return { group, sway };
    }
    if (kind === "crate") {
      addOutlined(group, this.crateGeo, m.deckMat, 0, 0.33, 0, 1.05);
      const edges = new THREE.LineSegments(this.crateEdges, m.inkLine);
      edges.position.y = 0.33;
      group.add(edges);
      const slats = new THREE.Mesh(this.crateSlats, m.darkWoodMat);
      group.add(slats);
      const tail = addOutlined(group, new THREE.ConeGeometry(0.1, 0.22, 6), m.fishFinMat, 0.12, 0.8, -0.08, 1.08);
      tail.rotation.z = -0.5;
      return { group };
    }
    // basket
    addOutlined(group, this.basketLathe, m.basketMat, 0, 0, 0, 1.06);
    const bands = mergeAll([
      tx(new THREE.TorusGeometry(0.3, 0.025, 5, 16), 0, 0.42, 0, Math.PI / 2, 0, 0),
      tx(new THREE.TorusGeometry(0.3, 0.025, 5, 16), 0, 0.2, 0, Math.PI / 2, 0, 0),
      tx(new THREE.TorusGeometry(0.305, 0.035, 6, 18), 0, 0.5, 0, Math.PI / 2, 0, 0),
    ]);
    group.add(new THREE.Mesh(bands, m.ropeMat));
    const tail = addOutlined(group, new THREE.ConeGeometry(0.09, 0.2, 6), m.fishFinMat, 0.05, 0.58, 0, 1.08);
    tail.rotation.z = 0.4;
    return { group };
  }

  /* ------------------------------------------------------------------ lantern string */

  createLanternString(): LanternStringRig {
    const m = this.mats;
    const group = new THREE.Group();
    addOutlined(group, this.lanternRowSet.poles, m.darkWoodMat, 0, 0, 0, 1.05);
    group.add(new THREE.Mesh(this.lanternRowSet.rope, m.ropeMat));
    const row = new THREE.Group();
    row.add(new THREE.Mesh(this.lanternRowSet.red, m.lanternRedMat));
    row.add(new THREE.Mesh(this.lanternRowSet.gold, m.lanternGoldMat));
    const glow = new THREE.Sprite(m.glowSprite(0xff8b4a, 0.42));
    glow.scale.set(5.2, 2.2, 1);
    glow.position.set(0, 2.9, -0.72);
    row.add(glow);
    group.add(row);
    return { group, row };
  }

  /* ------------------------------------------------------------------ drying rack */

  createRack(): THREE.Group {
    const m = this.mats;
    const g = new THREE.Group();
    addOutlined(g, this.rackFish.frame, m.darkWoodMat, 0, 0, 0, 1.05);
    g.add(new THREE.Mesh(this.rackFish.strings, m.ropeMat));
    g.add(new THREE.Mesh(this.rackFish.bodies, m.fishMat));
    g.add(new THREE.Mesh(this.rackFish.outlines, m.outline));
    g.add(new THREE.Mesh(this.rackFish.tails, m.fishFinMat));
    return g;
  }

  /* ------------------------------------------------------------------ small extras */

  createExtra(kind: number): THREE.Group {
    const m = this.mats;
    const g = new THREE.Group();
    if (kind === 1) {
      addOutlined(g, new THREE.SphereGeometry(0.2, 12, 10), m.buoyMat, 0, 0.08, 0, 1.07);
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.035, 6, 16), m.toon(0xfff1d4));
      band.rotation.x = Math.PI / 2;
      band.position.y = 0.08;
      g.add(band);
      const top = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), m.toon(0xfff1d4));
      top.position.y = 0.28;
      g.add(top);
    } else if (kind === 2) {
      addOutlined(g, new THREE.CylinderGeometry(0.05, 0.06, 1.1, 6), m.darkWoodMat, 0, 0.55, 0, 1.08);
      const net = addOutlined(g, new THREE.TorusGeometry(0.3, 0.1, 6, 14), m.toon(0x7fa9a4), 0.05, 0.68, 0.05, 1.05);
      net.rotation.x = Math.PI / 2;
      const net2 = addOutlined(g, new THREE.TorusGeometry(0.2, 0.08, 6, 12), m.toon(0x9dc2b8), 0.02, 0.5, 0.02, 1.05);
      net2.rotation.x = Math.PI / 2;
    } else {
      addOutlined(g, new THREE.CylinderGeometry(0.16, 0.19, 0.32, 10), m.jarMat, 0, 0.16, 0, 1.08);
      addOutlined(g, new THREE.CylinderGeometry(0.14, 0.16, 0.26, 10), m.toon(0xb55a3a), 0.04, 0.45, 0.02, 1.08);
    }
    return g;
  }

  /* ------------------------------------------------------------------ dolphin */

  createDolphin(): DolphinRig {
    const m = this.mats;
    const group = new THREE.Group();
    const body = addOutlined(group, new THREE.CapsuleGeometry(0.24, 0.62, 6, 12), m.pinkDolphinMat, 0, 0, 0, 1.05);
    body.rotation.z = Math.PI / 2;
    // belly
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), m.pinkBellyMat);
    belly.scale.set(1.9, 0.5, 0.82);
    belly.position.set(0, -0.11, 0);
    group.add(belly);
    // snout
    const snout = addOutlined(group, new THREE.CapsuleGeometry(0.085, 0.26, 4, 8), m.pinkDolphinMat, 0.72, -0.03, 0, 1.06);
    snout.rotation.z = Math.PI / 2;
    // dorsal fin
    const dorsal = addOutlined(group, new THREE.ConeGeometry(0.14, 0.3, 8), m.pinkDolphinMat, -0.08, 0.36, 0, 1.07);
    dorsal.rotation.z = -0.45;
    // flippers
    for (const side of [-1, 1]) {
      const flipper = addOutlined(group, new THREE.ConeGeometry(0.09, 0.26, 6), m.pinkDolphinMat, 0.2, -0.2, side * 0.22, 1.08);
      flipper.rotation.x = side * 0.9;
      flipper.rotation.z = -0.5;
    }
    // tail flukes
    const tail = addOutlined(group, new THREE.ConeGeometry(0.12, 0.3, 6), m.pinkDolphinMat, -0.72, 0, 0, 1.07);
    tail.rotation.z = Math.PI / 2;
    for (const side of [-1, 1]) {
      const fluke = addOutlined(group, new THREE.ConeGeometry(0.1, 0.3, 6), m.pinkDolphinMat, -0.84, 0, side * 0.16, 1.07);
      fluke.rotation.x = side * 1.15;
      fluke.rotation.z = -Math.PI / 2;
    }
    // eyes
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 5), m.basic(0x2a1a16));
      eye.position.set(0.42, 0.07, side * 0.215);
      group.add(eye);
    }
    return { group };
  }
}
