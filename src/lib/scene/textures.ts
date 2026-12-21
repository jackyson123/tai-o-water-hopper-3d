import * as THREE from "three";

const cache = new Map<string, THREE.Texture>();

function makeCanvas(w: number, h: number): { c: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  return { c, ctx };
}

function finish(c: HTMLCanvasElement, repeatX = 1, repeatY = 1, srgb = true): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 2;
  return tex;
}

/** Deterministic little RNG for texture grain so textures are identical each load. */
function texRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function toonGradientMap(steps = 3): THREE.DataTexture {
  const key = `toon:${steps}`;
  const hit = cache.get(key);
  if (hit) return hit as THREE.DataTexture;
  const data = new Uint8Array(steps);
  for (let i = 0; i < steps; i += 1) {
    // A gentle ramp: deep shade → mid → full light
    data[i] = Math.round(120 + (135 * i) / (steps - 1));
  }
  const tex = new THREE.DataTexture(data, steps, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  cache.set(key, tex);
  return tex;
}

export function glowTexture(): THREE.Texture {
  const key = "glow";
  const hit = cache.get(key);
  if (hit) return hit;
  const { c, ctx } = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.25, "rgba(255,255,255,0.72)");
  g.addColorStop(0.6, "rgba(255,255,255,0.18)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = finish(c, 1, 1, false);
  cache.set(key, tex);
  return tex;
}

export function starTexture(): THREE.Texture {
  const key = "star";
  const hit = cache.get(key);
  if (hit) return hit;
  const { c, ctx } = makeCanvas(64, 64);
  ctx.translate(32, 32);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 30);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.3, "rgba(255,240,190,0.9)");
  g.addColorStop(1, "rgba(255,200,90,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  for (let i = 0; i < 8; i += 1) {
    const r = i % 2 === 0 ? 30 : 9;
    const a = (Math.PI * i) / 4;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  const tex = finish(c, 1, 1, false);
  cache.set(key, tex);
  return tex;
}

export function blobShadowTexture(): THREE.Texture {
  const key = "blob";
  const hit = cache.get(key);
  if (hit) return hit;
  const { c, ctx } = makeCanvas(64, 64);
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, "rgba(20,40,50,0.55)");
  g.addColorStop(0.55, "rgba(20,40,50,0.32)");
  g.addColorStop(1, "rgba(20,40,50,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = finish(c, 1, 1, false);
  cache.set(key, tex);
  return tex;
}

/** Warm sun-bleached deck planks, running across the walkway. */
export function woodPlankTexture(): THREE.Texture {
  const key = "woodPlank";
  const hit = cache.get(key);
  if (hit) return hit;
  const W = 256;
  const H = 256;
  const { c, ctx } = makeCanvas(W, H);
  const rng = texRng(11);
  ctx.fillStyle = "#c98d52";
  ctx.fillRect(0, 0, W, H);
  const rows = 8;
  const rh = H / rows;
  for (let r = 0; r < rows; r += 1) {
    const shade = 0.88 + rng() * 0.22;
    const base = [201, 141, 82].map((v) => Math.min(255, Math.round(v * shade)));
    ctx.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`;
    ctx.fillRect(0, r * rh, W, rh);
    // grain streaks
    for (let i = 0; i < 14; i += 1) {
      const y = r * rh + 2 + rng() * (rh - 4);
      const x = rng() * W;
      const len = 20 + rng() * 70;
      ctx.strokeStyle = rng() < 0.5 ? "rgba(120,72,35,0.25)" : "rgba(255,220,170,0.22)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + len, y + (rng() - 0.5) * 2);
      ctx.stroke();
    }
    // board seams + nails
    ctx.fillStyle = "rgba(92,52,24,0.75)";
    ctx.fillRect(0, r * rh, W, 2);
    ctx.fillStyle = "rgba(255,225,180,0.28)";
    ctx.fillRect(0, r * rh + 2, W, 1.5);
    // end joint
    const jx = Math.floor(rng() * W);
    ctx.fillStyle = "rgba(92,52,24,0.55)";
    ctx.fillRect(jx, r * rh, 2, rh);
    ctx.fillStyle = "rgba(60,34,18,0.7)";
    ctx.beginPath();
    ctx.arc(jx + 8, r * rh + rh * 0.3, 1.6, 0, Math.PI * 2);
    ctx.arc(jx + 8, r * rh + rh * 0.7, 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = finish(c, 1, 1);
  cache.set(key, tex);
  return tex;
}

/** Corrugated tin roof sheeting with rust patches. */
export function tinRoofTexture(): THREE.Texture {
  const key = "tinRoof";
  const hit = cache.get(key);
  if (hit) return hit;
  const W = 128;
  const H = 128;
  const { c, ctx } = makeCanvas(W, H);
  const rng = texRng(23);
  ctx.fillStyle = "#e2e7ea";
  ctx.fillRect(0, 0, W, H);
  for (let x = 0; x < W; x += 8) {
    ctx.fillStyle = "rgba(255,255,255,0.45)";
    ctx.fillRect(x, 0, 3, H);
    ctx.fillStyle = "rgba(70,84,92,0.28)";
    ctx.fillRect(x + 4, 0, 3, H);
  }
  for (let i = 0; i < 18; i += 1) {
    const x = rng() * W;
    const y = rng() * H;
    const r = 4 + rng() * 14;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, "rgba(160,84,46,0.5)");
    g.addColorStop(1, "rgba(160,84,46,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // horizontal sheet seam
  ctx.fillStyle = "rgba(50,60,66,0.4)";
  ctx.fillRect(0, H * 0.5, W, 2);
  const tex = finish(c, 1, 1);
  cache.set(key, tex);
  return tex;
}

/** Weathered timber boards for the stilt houses. */
export function wallBoardTexture(): THREE.Texture {
  const key = "wallBoard";
  const hit = cache.get(key);
  if (hit) return hit;
  const W = 128;
  const H = 128;
  const { c, ctx } = makeCanvas(W, H);
  const rng = texRng(37);
  ctx.fillStyle = "#efe6d2";
  ctx.fillRect(0, 0, W, H);
  for (let y = 0; y < H; y += 16) {
    ctx.fillStyle = "rgba(120,90,60,0.28)";
    ctx.fillRect(0, y, W, 1.5);
    ctx.fillStyle = "rgba(255,255,255,0.22)";
    ctx.fillRect(0, y + 2, W, 1);
  }
  for (let i = 0; i < 12; i += 1) {
    const x = rng() * W;
    const y = rng() * H;
    const g = ctx.createLinearGradient(0, y, 0, y + 18);
    g.addColorStop(0, "rgba(130,100,70,0.18)");
    g.addColorStop(1, "rgba(130,100,70,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x, y, 3 + rng() * 6, 18);
  }
  const tex = finish(c, 1, 1);
  cache.set(key, tex);
  return tex;
}

/** Cream paper label wrapped around the shrimp-paste jar with a red 蝦醬 stamp. */
export function jarLabelTexture(): THREE.Texture {
  const key = "jarLabel";
  const hit = cache.get(key);
  if (hit) return hit;
  const W = 256;
  const H = 128;
  const { c, ctx } = makeCanvas(W, H);
  ctx.fillStyle = "#f7e7c4";
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "#c0392b";
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 8, W / 2 - 12, H - 16);
  ctx.strokeRect(W / 2 + 6, 8, W / 2 - 12, H - 16);
  ctx.fillStyle = "#a8281e";
  ctx.font = "bold 64px 'Noto Sans HK', 'PingFang HK', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("蝦醬", W / 4 + 2, H / 2 + 2);
  ctx.fillText("蝦醬", (W * 3) / 4 + 2, H / 2 + 2);
  // little decorative dots
  ctx.fillStyle = "#d98a2b";
  for (let i = 0; i < 4; i += 1) {
    ctx.beginPath();
    ctx.arc(24 + i * 12, H - 18, 3, 0, Math.PI * 2);
    ctx.arc(W / 2 - 60 + i * 12, H - 18, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = finish(c, 1, 1);
  cache.set(key, tex);
  return tex;
}

/** Wooden barrel staves texture: warm oak planks with vertical seams. */
export function barrelStaveTexture(): THREE.Texture {
  const key = "barrelStave";
  const hit = cache.get(key);
  if (hit) return hit;
  const W = 128;
  const H = 128;
  const { c, ctx } = makeCanvas(W, H);
  const rng = texRng(51);
  ctx.fillStyle = "#b06a3a";
  ctx.fillRect(0, 0, W, H);
  const planks = 8;
  const pw = W / planks;
  for (let i = 0; i < planks; i += 1) {
    const shade = 0.86 + rng() * 0.26;
    const col = [176, 106, 58].map((v) => Math.min(255, Math.round(v * shade)));
    ctx.fillStyle = `rgb(${col[0]},${col[1]},${col[2]})`;
    ctx.fillRect(i * pw, 0, pw, H);
    ctx.fillStyle = "rgba(70,38,18,0.6)";
    ctx.fillRect(i * pw, 0, 1.5, H);
    ctx.fillStyle = "rgba(255,215,160,0.2)";
    ctx.fillRect(i * pw + 2, 0, 1, H);
  }
  const tex = finish(c, 1, 1);
  cache.set(key, tex);
  return tex;
}

/** Painted sky dome: pink dusk at the top melting into a golden horizon. */
export function skyTexture(): THREE.Texture {
  const key = "sky";
  const hit = cache.get(key);
  if (hit) return hit;
  const W = 32;
  const H1 = 512;
  const { c, ctx } = makeCanvas(W, H1);
  const g = ctx.createLinearGradient(0, 0, 0, H1);
  g.addColorStop(0.0, "#e58aa8");
  g.addColorStop(0.22, "#f3a29f");
  g.addColorStop(0.42, "#ffbf8c");
  g.addColorStop(0.56, "#ffd79c");
  g.addColorStop(0.66, "#ffe9bb");
  g.addColorStop(0.72, "#ffd9a3");
  g.addColorStop(1.0, "#ffcf9e");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H1);
  const tex = finish(c, 1, 1);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  cache.set(key, tex);
  return tex;
}

/** Layered hill silhouettes (Lantau behind Tai O), hazy peach-violet. */
export function hillTexture(): THREE.Texture {
  const key = "hills";
  const hit = cache.get(key);
  if (hit) return hit;
  const W = 1024;
  const H = 256;
  const { c, ctx } = makeCanvas(W, H);
  const rng = texRng(73);
  const draw = (baseY: number, amp: number, color: string, seed: number) => {
    const r = texRng(seed);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, H);
    let y = baseY;
    for (let x = 0; x <= W; x += 16) {
      y += (r() - 0.5) * amp;
      y = Math.max(baseY - amp * 2.4, Math.min(baseY + amp * 1.4, y));
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();
  };
  draw(H * 0.52, 16, "rgba(190,128,150,0.55)", 7);
  draw(H * 0.62, 14, "rgba(150,104,140,0.68)", 19);
  draw(H * 0.72, 10, "rgba(110,92,124,0.72)", 31);
  void rng;
  const tex = finish(c, 1, 1);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  cache.set(key, tex);
  return tex;
}

export function cloudTexture(): THREE.Texture {
  const key = "cloud";
  const hit = cache.get(key);
  if (hit) return hit;
  const W = 256;
  const H = 128;
  const { c, ctx } = makeCanvas(W, H);
  const blob = (x: number, y: number, rx: number, ry: number, alpha: number) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(rx, ry);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, `rgba(255,240,230,${alpha})`);
    g.addColorStop(0.6, `rgba(255,225,215,${alpha * 0.6})`);
    g.addColorStop(1, "rgba(255,220,210,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };
  blob(90, 70, 70, 34, 0.9);
  blob(140, 60, 60, 38, 0.85);
  blob(185, 76, 55, 28, 0.8);
  blob(55, 82, 45, 24, 0.7);
  const tex = finish(c, 1, 1, true);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  cache.set(key, tex);
  return tex;
}
