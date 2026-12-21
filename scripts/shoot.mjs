import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";

/**
 * Local visual check: boots `next start`, opens the game at each viewport, saves screenshots
 * and prints console errors + renderer diagnostics.
 *
 *   node scripts/shoot.mjs [outDir] [viewports] [quality]
 */
const PORT = process.env.PW_PORT ?? String(3430 + Math.floor(Math.random() * 40));
const OUT = process.argv[2] ?? "shots";
const VIEWS = (process.argv[3] ?? "desktop,tablet,mobile").split(",");
const QUALITY = process.argv[4] ?? "high";
mkdirSync(OUT, { recursive: true });

const TARGETS = {
  desktop: { width: 1440, height: 900 },
  tablet: { width: 980, height: 1400 },
  mobile: { width: 390, height: 844 },
};

const server = spawn("npx", ["next", "start", "-H", "127.0.0.1", "-p", PORT], {
  cwd: process.cwd(),
  stdio: "ignore",
  env: { ...process.env, NODE_ENV: "production" },
});

async function waitForServer(url, timeoutMs = 90_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      /* keep waiting */
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error("server did not start");
}

const base = `http://127.0.0.1:${PORT}`;
let failed = false;
try {
  await waitForServer(base);
  const browser = await chromium.launch({
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-lcd-text", "--disable-dev-shm-usage"],
  });
  for (const name of VIEWS) {
    const t = TARGETS[name];
    if (!t) continue;
    const context = await browser.newContext({
      viewport: t,
      deviceScaleFactor: 1,
      locale: "zh-HK",
      timezoneId: "Asia/Hong_Kong",
      isMobile: name === "mobile",
      hasTouch: name === "mobile",
    });
    const page = await context.newPage();
    const errors = [];
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    page.on("pageerror", (e) => errors.push(String(e)));
    page.on("requestfailed", (r) => errors.push(`requestfailed ${r.url()}`));

    await page.goto(`${base}/?quality=${QUALITY}`, { waitUntil: "domcontentloaded", timeout: 90_000 });
    await page.waitForFunction(() => Boolean(window.__taio?.ready), null, { timeout: 120_000 });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${OUT}/${name}-title.png` });

    // start and play a few hops via the deterministic advance helper
    await page.evaluate(() => window.__taio.start(101));
    await page.evaluate(() => window.__taio.advance(0.4));
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}/${name}-play0.png` });

    await page.evaluate(() => {
      window.__taio.hop("forward");
      window.__taio.advance(0.35);
      window.__taio.hop("forward");
      window.__taio.advance(0.35);
    });
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${OUT}/${name}-play1.png` });

    // fever + dolphin shot
    await page.evaluate(() => {
      window.__taio.start(101);
      window.__taio.advance(0.3);
      window.__taio.hop("forward");
      window.__taio.advance(0.3);
      window.__taio.forceFever();
      window.__taio.advance(0.45);
    });
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${OUT}/${name}-fever.png` });

    // row 3 → sampan ride shot
    const ride = await page.evaluate(() => {
      const t = window.__taio;
      t.start(101);
      t.advance(0.3);
      t.hop("forward"); t.advance(0.3);
      t.hop("forward"); t.advance(0.3);
      t.hop("forward"); t.advance(0.3);
      const boat = t.lane(4)?.boats?.[0];
      if (!boat) return "no boat";
      for (let i = 0; i < 200; i += 1) {
        const b = t.lane(4)?.boats?.[0];
        if (b && b.x > -0.55 && b.x < 0.1) break;
        t.advance(0.05);
      }
      t.hop("forward");
      t.advance(0.45);
      const st = t.getState();
      return `state=${st.player.state} row=${st.row} x=${st.player.x.toFixed(2)}`;
    });
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${OUT}/${name}-ride.png` });
    console.log(name, "ride:", ride);

    // game over modal
    await page.evaluate(() => {
      const t = window.__taio;
      t.start(101);
      t.advance(0.3);
      t.hop("forward"); t.advance(0.3);
      t.hop("forward"); t.advance(0.3);
      t.hop("forward"); t.advance(0.3);
      t.hop("forward"); t.advance(0.8);
    });
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${OUT}/${name}-gameover.png` });

    // pause modal
    await page.evaluate(() => {
      const t = window.__taio;
      t.start(101);
      t.advance(0.5);
      t.pause();
    });
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${OUT}/${name}-pause.png` });
    await page.evaluate(() => window.__taio.resume());

    const st = await page.evaluate(() => window.__taio.getState());
    console.log(
      name,
      "phase=", st.phase,
      "row=", st.row, "col=", st.col, "score=", st.score,
      "calls=", st.diagnostics.calls, "tris=", st.diagnostics.triangles,
      "geo=", st.diagnostics.geometries, "tex=", st.diagnostics.textures,
      "pools=", JSON.stringify(st.pools),
      "char=", JSON.stringify(st.character),
      "cam=", JSON.stringify(st.diagnostics.camera),
    );
    if (errors.length) {
      failed = true;
      console.log(name, "ERRORS:", errors.slice(0, 8));
    }
    await context.close();
  }
  await browser.close();
} finally {
  server.kill("SIGTERM");
}
process.exit(failed ? 1 : 0);
