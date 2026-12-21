import { expect, type CDPSession, type Page } from "@playwright/test";

export interface TaioSnapshot {
  phase: "title" | "playing" | "paused" | "gameover";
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
  reason: "fell" | "sunk" | "drift" | null;
  newBest: boolean;
  paused: boolean;
  time: number;
  overTime: number;
  player: {
    col: number;
    row: number;
    x: number;
    y: number;
    z: number;
    state: "idle" | "hop" | "riding" | "falling";
    hopDir: "forward" | "left" | "right" | null;
    hopT: number;
    lift: number;
    surfacing: string | null;
    onBarrel: number | null;
    rideBoatId: number | null;
    lastDir: string;
  };
  diagnostics: {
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
  };
  pools: { visibleHouses: number; visibleBoats: number; visibleBarrels: number; activePiers: number; pierPool: number; sceneChildren: number };
  character: { x: number; y: number; visible: boolean; worldX: number; worldY: number; worldZ: number };
  muted: boolean;
  seed: number;
  canvas: { w: number; h: number };
  activeLanes: number[];
}

export interface SceneLaneAuditRow {
  row: number;
  z: number;
  platform: boolean;
  decor: number;
  props: number;
  objects: number;
}

declare global {
  interface Window {
    __taio?: {
      readonly ready: boolean;
      getState: () => TaioSnapshot;
      advance: (seconds: number) => TaioSnapshot;
      stepFrames: (n: number, dt?: number) => TaioSnapshot;
      hop: (dir: "forward" | "left" | "right") => boolean;
      start: (seed?: number) => TaioSnapshot;
      retry: (seed?: number) => TaioSnapshot;
      home: () => TaioSnapshot;
      pause: () => TaioSnapshot;
      resume: () => TaioSnapshot;
      togglePause: () => void;
      setMuted: (m: boolean) => void;
      forceFever: () => TaioSnapshot;
      characterScreen: () => TaioSnapshot["character"];
      lane: (index: number) =>
        | {
            index: number;
            kind: "pier" | "sampan" | "barrel";
            bridge: boolean;
            obstacles: { col: number; kind: string }[];
            boats: { id: number; x: number; dir: number; speed: number }[];
            barrels: { col: number; state: string; timer: number }[];
            collectibles: { col: number; kind: string; taken: boolean }[];
          }
        | null;
      loseContext: () => boolean;
      restoreContext: () => boolean;
      simFrames: (n: number, dt?: number) => TaioSnapshot;
      sceneAudit: () => SceneLaneAuditRow[];
    };
  }
}

/** Chromium in this headless Linux sandbox has no audio output device; the browser itself logs
 *  this one line whenever a WebAudio context starts. It is environment noise, not an app error. */
const AUDIO_ENV_NOISE = /AudioContext encountered an error from the audio device|WebAudio renderer/i;

export function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error" && !AUDIO_ENV_NOISE.test(msg.text())) errors.push(`console: ${msg.text()}`);
    if (msg.type() === "warning" && /hydrat|did not match/i.test(msg.text())) errors.push(`hydration: ${msg.text()}`);
  });
  page.on("pageerror", (err) => errors.push(`pageerror: ${String(err)}`));
  page.on("requestfailed", (req) => errors.push(`requestfailed: ${req.url()} ${req.failure()?.errorText ?? ""}`));
  return errors;
}

export async function boot(page: Page, quality: "low" | "high" = "low"): Promise<void> {
  await page.goto(quality === "high" ? "/" : "/?quality=low", { waitUntil: "domcontentloaded", timeout: 90_000 });
  await page.waitForFunction(() => Boolean(window.__taio?.ready), null, { timeout: 120_000 });
  await expect(page.getByTestId("hud")).toBeVisible();
  await expect(page.getByTestId("title-overlay")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(350);
}

export async function state(page: Page): Promise<TaioSnapshot> {
  return page.evaluate(() => window.__taio!.getState());
}

export async function advance(page: Page, seconds: number): Promise<TaioSnapshot> {
  return page.evaluate((s) => window.__taio!.advance(s), seconds);
}

export async function advanceUntil(page: Page, predicate: (s: TaioSnapshot) => boolean, maxSeconds = 12, step = 0.1): Promise<TaioSnapshot> {
  let s = await state(page);
  let t = 0;
  while (!predicate(s) && t < maxSeconds) {
    s = await advance(page, step);
    t += step;
  }
  return s;
}

export async function startGame(page: Page, seed = 101): Promise<TaioSnapshot> {
  return page.evaluate((s) => window.__taio!.start(s), seed);
}

/** Dispatch a real touch swipe through CDP (mobile) — pointerdown → move → pointerup. */
export async function touchSwipe(cdp: CDPSession, from: { x: number; y: number }, to: { x: number; y: number }, steps = 4): Promise<void> {
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: from.x, y: from.y, id: 1 }] });
  for (let i = 1; i <= steps; i += 1) {
    const x = from.x + ((to.x - from.x) * i) / steps;
    const y = from.y + ((to.y - from.y) * i) / steps;
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y, id: 1 }] });
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

export async function overflow(page: Page): Promise<{ scrollWidth: number; clientWidth: number; scrollHeight: number; clientHeight: number }> {
  return page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
    scrollHeight: document.documentElement.scrollHeight,
    clientHeight: document.documentElement.clientHeight,
  }));
}
