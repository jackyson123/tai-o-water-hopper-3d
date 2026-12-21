import { expect, test } from "@playwright/test";
import { advance, boot, collectErrors, startGame, state, touchSwipe } from "./helpers";

async function clickOrTap(page: import("@playwright/test").Page, testId: string, mobile: boolean) {
  if (mobile) await page.getByTestId(testId).tap();
  else await page.getByTestId(testId).click();
}

/** Tap / click the middle of the canvas (safe away from HUD corners). */
async function tapCanvas(page: import("@playwright/test").Page, mobile: boolean) {
  const vp = page.viewportSize()!;
  const x = vp.width / 2;
  const y = Math.round(vp.height * 0.62);
  if (mobile) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}

test.describe("core gameplay", () => {
  test("starts from the title button, hops forward with real input and scores the shrimp-paste jar", async ({ page }, testInfo) => {
    const errors = collectErrors(page);
    const mobile = testInfo.project.name === "mobile";
    await boot(page, "low");

    await clickOrTap(page, "start-button", mobile);
    await expect.poll(async () => (await state(page)).phase, { timeout: 20_000 }).toBe("playing");
    await expect(page.getByTestId("title-overlay")).toHaveCount(0);

    // real input: Space on desktop/tablet, a real touch tap on mobile
    if (mobile) await tapCanvas(page, true);
    else await page.keyboard.press("Space");

    await expect.poll(async () => (await state(page)).row, { timeout: 25_000 }).toBe(1);
    const s = await state(page);
    expect(s.col).toBe(2);
    expect(s.score).toBeGreaterThanOrEqual(60); // +50 jar, +10 hop
    await expect(page.getByTestId("score-value")).toHaveText(String(s.score));
    await expect(page.getByTestId("toast-layer")).toContainText("蝦醬樽");
    expect(errors).toEqual([]);
  });

  test("lateral input moves between columns (keys on desktop, real touch swipe on mobile)", async ({ page, context }, testInfo) => {
    const errors = collectErrors(page);
    const mobile = testInfo.project.name === "mobile";
    await boot(page, "low");
    await startGame(page, 101);
    await advance(page, 0.4);
    expect((await state(page)).col).toBe(2);
    const before = await state(page);

    if (mobile) {
      const cdp = await context.newCDPSession(page);
      await touchSwipe(cdp, { x: 90, y: 520 }, { x: 300, y: 520 });
      await expect.poll(async () => (await state(page)).col, { timeout: 15_000 }).toBe(3);
      await page.waitForTimeout(500);
      await touchSwipe(cdp, { x: 300, y: 520 }, { x: 90, y: 520 });
      await expect.poll(async () => (await state(page)).col, { timeout: 15_000 }).toBe(2);
    } else {
      await page.keyboard.press("KeyD");
      await expect.poll(async () => (await state(page)).col, { timeout: 15_000 }).toBe(3);
      await expect.poll(async () => (await state(page)).player.x, { timeout: 15_000 }).toBeGreaterThan(before.player.x + 1);
      await page.keyboard.press("ArrowLeft");
      await expect.poll(async () => (await state(page)).col, { timeout: 15_000 }).toBe(2);
    }
    const after = await state(page);
    expect(after.player.x).toBeCloseTo(0, 5);
    expect(after.row).toBe(0);
    expect(after.player.state).toBe("idle");
    expect(errors).toEqual([]);
  });

  test("falling into the harbour shows the game-over modal, stores the best score and retries", async ({ page }, testInfo) => {
    const errors = collectErrors(page);
    const mobile = testInfo.project.name === "mobile";
    await boot(page, "low");
    await startGame(page, 101);

    // row 1 (pier + jar) → row 2 (barrel) → row 3 (pier + fish) → hop forward into the sampan lane while the boat is far away
    await advance(page, 0.3);
    for (let i = 0; i < 3; i += 1) {
      await page.evaluate(() => window.__taio!.hop("forward"));
      await advance(page, 0.32);
    }
    let s = await state(page);
    expect(s.row).toBe(3);
    expect(s.player.state).toBe("idle");

    await page.evaluate(() => window.__taio!.hop("forward"));
    s = await advance(page, 0.35);
    expect(s.phase).toBe("gameover");
    expect(s.reason).toBe("fell");
    expect(s.player.state).toBe("falling");

    await expect(page.getByTestId("gameover-overlay")).toBeVisible();
    await expect(page.getByTestId("final-score")).toHaveText(String(s.score).replace(/\B(?=(\d{3})+(?!\d))/g, ","));
    await expect(page.getByTestId("new-best")).toBeVisible();
    const stored = await page.evaluate(() => JSON.parse(window.localStorage.getItem("tai-o-water-hopper-3d:v1") ?? "{}"));
    expect(stored.best).toBe(s.score);

    await clickOrTap(page, "retry-button", mobile);
    await expect.poll(async () => (await state(page)).phase, { timeout: 15_000 }).toBe("playing");
    s = await state(page);
    expect(s.score).toBe(0);
    expect(s.row).toBe(0);
    expect(s.best).toBeGreaterThanOrEqual(stored.best);
    expect(errors).toEqual([]);
  });

  test("floating barrels sink after 1.6s and end the run with the sunk message", async ({ page }, testInfo) => {
    const errors = collectErrors(page);
    await boot(page, "low");
    await startGame(page, 101);
    await advance(page, 0.3);
    await page.evaluate(() => window.__taio!.hop("forward"));
    await advance(page, 0.32);
    await page.evaluate(() => window.__taio!.hop("forward")); // onto row 2 barrel at col 2
    let s = await advance(page, 0.5);
    expect(s.row).toBe(2);
    expect(s.player.onBarrel).toBe(2);
    expect(s.phase).toBe("playing");
    const barrel = await page.evaluate(() => window.__taio!.lane(2)!.barrels.find((b) => b.col === 2)!);
    expect(barrel.state).toBe("armed");
    expect(barrel.timer).toBeLessThan(1.6);

    s = await advance(page, 1.1);
    expect(s.phase).toBe("playing");
    s = await advance(page, 0.4);
    expect(s.phase).toBe("gameover");
    expect(s.reason).toBe("sunk");
    await expect(page.getByTestId("gameover-overlay")).toBeVisible();
    await expect(page.getByTestId("gameover-overlay")).toContainText("浮桶沉咗落海");
    if (testInfo.project.name !== "desktop") {
      // overlay fits the viewport
      const box = await page.getByTestId("gameover-overlay").locator(".modal").boundingBox();
      const vp = page.viewportSize()!;
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.y).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(vp.width + 0.5);
    }
    expect(errors).toEqual([]);
  });

  test("pause/resume and the mute toggle work and persist mute", async ({ page }, testInfo) => {
    const errors = collectErrors(page);
    const mobile = testInfo.project.name === "mobile";
    await boot(page, "low");
    await startGame(page, 101);
    await advance(page, 0.3);

    if (mobile) await page.getByTestId("pause-button").tap();
    else await page.keyboard.press("Escape");
    await expect(page.getByTestId("pause-overlay")).toBeVisible();
    let s = await state(page);
    expect(s.phase).toBe("paused");
    const t0 = s.time;
    s = await advance(page, 1);
    expect(s.time).toBe(t0);

    await clickOrTap(page, "resume-modal-button", mobile);
    await expect.poll(async () => (await state(page)).phase, { timeout: 10_000 }).toBe("playing");

    await clickOrTap(page, "mute-button", mobile);
    await expect.poll(async () => (await state(page)).muted, { timeout: 10_000 }).toBe(true);
    let stored = await page.evaluate(() => JSON.parse(window.localStorage.getItem("tai-o-water-hopper-3d:v1") ?? "{}"));
    expect(stored.muted).toBe(true);
    await clickOrTap(page, "mute-button", mobile);
    await expect.poll(async () => (await state(page)).muted, { timeout: 10_000 }).toBe(false);
    stored = await page.evaluate(() => JSON.parse(window.localStorage.getItem("tai-o-water-hopper-3d:v1") ?? "{}"));
    expect(stored.muted).toBe(false);
    expect(errors).toEqual([]);
  });

  test("fever mode activates with the celebration banner, doubles hop points and ends after 8 seconds", async ({ page }) => {
    const errors = collectErrors(page);
    await boot(page, "low");
    await startGame(page, 101);
    await advance(page, 0.3);
    await page.evaluate(() => window.__taio!.hop("forward"));
    await advance(page, 0.32);
    await advance(page, 0.5); // out of the PERFECT window
    let s = await page.evaluate(() => window.__taio!.forceFever());
    expect(s.fever).toBe(true);
    await expect(page.getByTestId("fever-banner")).toBeVisible();
    await expect(page.getByTestId("fever-tag")).toHaveText("FEVER ×2");
    const scoreBefore = s.score;

    await page.evaluate(() => window.__taio!.hop("forward")); // row 2 barrel (col 2), x1 × fever 2x = +20
    s = await advance(page, 0.35);
    expect(s.fever).toBe(true);
    expect(s.score - scoreBefore).toBe(20);
    expect(s.multiplier).toBe(1);
    // step off the sinking barrel onto the safe pier at row 3 before checking the 8 s timer
    await page.evaluate(() => window.__taio!.hop("forward"));
    s = await advance(page, 0.35);
    expect(s.phase).toBe("playing");

    s = await advance(page, 8.4);
    expect(s.fever).toBe(false);
    expect(s.feverMeter).toBe(0);
    await expect(page.getByTestId("fever-banner")).toHaveCount(0);
    await expect(page.getByTestId("fever-tag")).toHaveText("FEVER");
    expect(errors).toEqual([]);
  });
});
