import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";

/**
 * Live verification of https://tai-o-water-hopper-3d.vercel.app
 *
 *  - HTTP 200 on the live URL
 *  - zero console / page errors (the headless sandbox has no audio device, so Chromium's own
 *    "AudioContext encountered an error from the audio device" line is reported separately)
 *  - title screen renders, Start button starts the run
 *  - real input (keyboard on desktop, touch tap on mobile) hops forward and scores
 *  - the rendered character mesh moves on every animation frame of a hop
 *  - saves live gameplay screenshots to /workspace/downloads:
 *      tai-o-water-hopper-3d-desktop.png
 *      tai-o-water-hopper-3d-mobile.png
 *    (plus -title / -fever extras)
 */
const BASE = process.env.BASE ?? "https://tai-o-water-hopper-3d.vercel.app";
const OUT = process.env.OUT ?? "/workspace/downloads";
mkdirSync(OUT, { recursive: true });

const AUDIO_NOISE = /AudioContext encountered an error from the audio device|WebAudio renderer/i;
const TARGETS = [
  { name: "desktop", width: 1440, height: 900, mobile: false },
  { name: "mobile", width: 390, height: 844, mobile: true },
];
const ONLY = process.env.ONLY ? process.env.ONLY.split(",") : null;

async function shot(page, path, attempts = 3) {
  for (let i = 0; i < attempts; i += 1) {
    try {
      await page.screenshot({ path, timeout: 60_000 });
      return;
    } catch (err) {
      if (i === attempts - 1) throw err;
      await page.waitForTimeout(500);
    }
  }
}

const browser = await chromium.launch({
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-lcd-text", "--disable-dev-shm-usage"],
});
const report = [];
let failed = false;

for (const t of TARGETS) {
  if (ONLY && !ONLY.includes(t.name)) continue;
  const context = await browser.newContext({
    viewport: { width: t.width, height: t.height },
    deviceScaleFactor: 1,
    locale: "zh-HK",
    timezoneId: "Asia/Hong_Kong",
    isMobile: t.mobile,
    hasTouch: t.mobile,
  });
  const page = await context.newPage();
  const errors = [];
  const audioNoise = [];
  page.on("console", (m) => {
    if (m.type() === "error") {
      if (AUDIO_NOISE.test(m.text())) audioNoise.push(m.text());
      else errors.push(`console: ${m.text()}`);
    }
    if (m.type() === "warning" && /hydrat|did not match/i.test(m.text())) errors.push(`hydration: ${m.text()}`);
  });
  page.on("pageerror", (e) => errors.push(`pageerror: ${String(e)}`));
  page.on("requestfailed", (r) => errors.push(`requestfailed: ${r.url()} ${r.failure()?.errorText ?? ""}`));

  const res = await page.goto(BASE, { waitUntil: "domcontentloaded", timeout: 90_000 });
  const status = res?.status() ?? 0;
  await page.waitForFunction(() => Boolean(window.__taio?.ready), null, { timeout: 120_000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(900);

  const title = await page.evaluate(() => window.__taio.getState());
  const titleVisible = await page.getByTestId("title-overlay").isVisible();
  const titleText = await page.getByTestId("title-overlay").innerText();
  await shot(page, `${OUT}/tai-o-water-hopper-3d-${t.name}-title.png`);

  // start with the real button
  if (t.mobile) await page.getByTestId("start-button").tap();
  else await page.getByTestId("start-button").click();
  await page.waitForFunction(() => window.__taio.getState().phase === "playing", null, { timeout: 30_000 });

  // real input: Space (desktop) / touch tap on the canvas (mobile)
  const vp = page.viewportSize();
  if (t.mobile) await page.touchscreen.tap(vp.width / 2, Math.round(vp.height * 0.62));
  else await page.keyboard.press("Space");

  // sample the rendered character position once per animation frame during this hop
  const frames = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const out = [];
        const started = performance.now();
        const tick = () => {
          const s = window.__taio.getState();
          const c = window.__taio.characterScreen();
          out.push({ x: Math.round(c.x * 100) / 100, y: Math.round(c.y * 100) / 100, wz: Math.round(c.worldZ * 1000) / 1000, state: s.player.state, lift: Math.round(s.player.lift * 1000) / 1000 });
          if (s.player.state === "idle" || out.length >= 60 || performance.now() - started > 12_000) resolve(out);
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
  );
  const hopFrames = frames.filter((f) => f.state === "hop");
  let wzStrict = hopFrames.length >= 3;
  for (let i = 1; i < hopFrames.length; i += 1) {
    if (!(hopFrames[i].wz < hopFrames[i - 1].wz)) wzStrict = false;
  }
  const maxLift = Math.max(0, ...hopFrames.map((f) => f.lift));

  await page.waitForFunction(() => window.__taio.getState().row >= 1, null, { timeout: 30_000 });
  const afterHop = await page.evaluate(() => window.__taio.getState());

  // hop once more onto the barrel lane, then capture the live gameplay screenshot
  if (t.mobile) await page.touchscreen.tap(vp.width / 2, Math.round(vp.height * 0.62));
  else await page.keyboard.press("Space");
  await page.waitForFunction(() => window.__taio.getState().row >= 2 && window.__taio.getState().player.state !== "hop", null, { timeout: 30_000 });
  await page.waitForTimeout(450);
  await shot(page, `${OUT}/tai-o-water-hopper-3d-${t.name}.png`);
  const playState = await page.evaluate(() => window.__taio.getState());
  const hudText = await page.getByTestId("score-value").innerText();

  // fever celebration screenshot (dolphins + golden trail)
  await page.evaluate(() => {
    window.__taio.forceFever();
    window.__taio.advance(0.5);
  });
  await page.waitForTimeout(350);
  await shot(page, `${OUT}/tai-o-water-hopper-3d-${t.name}-fever.png`);
  const feverState = await page.evaluate(() => window.__taio.getState());

  const row = {
    viewport: `${t.width}x${t.height}`,
    httpStatus: status,
    titleVisible,
    titleHasName: titleText.includes("大澳棚屋") && titleText.includes("水上跳躍王 3D"),
    phase: playState.phase,
    score: playState.score,
    hudScoreText: hudText,
    row: playState.row,
    col: playState.col,
    fever: feverState.fever,
    hopFrames: hopFrames.length,
    wzStrict,
    maxLift,
    distinctScreenX: new Set(frames.map((f) => f.x)).size,
    distinctScreenY: new Set(frames.map((f) => f.y)).size,
    calls: playState.diagnostics.calls,
    triangles: playState.diagnostics.triangles,
    geometries: playState.diagnostics.geometries,
    textures: playState.diagnostics.textures,
    canvas: playState.canvas,
    characterOnScreen: playState.character.visible && playState.character.x > 0 && playState.character.x < t.width && playState.character.y > 0 && playState.character.y < t.height,
    errors,
    audioDeviceNoise: audioNoise.length,
    titlePhase: title.phase,
    afterHopScore: afterHop.score,
  };
  report.push(row);
  if (
    status !== 200 ||
    !titleVisible ||
    !row.titleHasName ||
    playState.phase !== "playing" ||
    afterHop.row < 1 ||
    afterHop.score < 60 ||
    !wzStrict ||
    maxLift <= 0.2 ||
    !row.characterOnScreen ||
    errors.length > 0
  ) {
    failed = true;
  }
  await context.close();
}

await browser.close();
console.log(JSON.stringify(report, null, 2));
console.log(failed ? "LIVE VERIFY: FAILED" : "LIVE VERIFY: OK");
process.exit(failed ? 1 : 0);
