import { expect, test } from "@playwright/test";
import { boot, collectErrors, overflow, state } from "./helpers";

test.describe("boot, title screen and HUD layout", () => {
  test("loads the title screen, renders a non-blank 3D canvas with zero errors", async ({ page }, testInfo) => {
    const errors = collectErrors(page);
    await boot(page, "high");

    await expect(page.getByTestId("title-overlay")).toBeVisible();
    await expect(page.getByTestId("start-button")).toBeVisible();
    await expect(page.getByTestId("title-overlay")).toContainText("大澳棚屋");
    await expect(page.getByTestId("title-overlay")).toContainText("水上跳躍王 3D");

    const s = await state(page);
    expect(s.phase).toBe("title");
    expect(s.score).toBe(0);
    expect(s.diagnostics.calls).toBeGreaterThan(30);
    expect(s.diagnostics.triangles).toBeGreaterThan(5000);
    expect(s.diagnostics.geometries).toBeGreaterThan(20);
    expect(s.diagnostics.contextLost).toBe(false);

    const dims = await page.evaluate(() => {
      const c = document.querySelector("canvas");
      if (!c) return null;
      const r = c.getBoundingClientRect();
      return { w: Math.round(r.width), h: Math.round(r.height), vw: window.innerWidth, vh: window.innerHeight };
    });
    expect(dims).not.toBeNull();
    expect(dims!.w).toBe(dims!.vw);
    expect(dims!.h).toBe(dims!.vh);

    const shot = await page.screenshot({ path: testInfo.outputPath(`title-${testInfo.project.name}.png`) });
    expect(shot.length).toBeGreaterThan(30_000);

    const o = await overflow(page);
    expect(o.scrollWidth).toBeLessThanOrEqual(o.clientWidth);
    expect(o.scrollHeight).toBeLessThanOrEqual(o.clientHeight);
    expect(errors).toEqual([]);
  });

  test("HUD controls are visible and inside the viewport after starting", async ({ page }, testInfo) => {
    const errors = collectErrors(page);
    await boot(page, "low");
    await page.evaluate(() => window.__taio!.start(101));
    await page.waitForTimeout(400);
    await expect(page.getByTestId("title-overlay")).toHaveCount(0);

    for (const id of ["hud", "score-value", "combo-mult", "fever-tag", "hint-chip", "pause-button", "mute-button"]) {
      await expect(page.getByTestId(id), id).toBeVisible();
      const box = await page.getByTestId(id).boundingBox();
      expect(box, `${id} box`).not.toBeNull();
      const vp = page.viewportSize()!;
      expect(box!.x, `${id} left`).toBeGreaterThanOrEqual(0);
      expect(box!.y, `${id} top`).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width, `${id} right`).toBeLessThanOrEqual(vp.width + 0.5);
      expect(box!.y + box!.height, `${id} bottom`).toBeLessThanOrEqual(vp.height + 0.5);
    }
    await expect(page.getByTestId("score-value")).toHaveText("0");
    await expect(page.getByTestId("combo-mult")).toHaveText("x1");

    // character is on screen
    const s = await state(page);
    expect(s.character.visible).toBe(true);
    expect(s.character.x).toBeGreaterThan(0);
    expect(s.character.x).toBeLessThan(page.viewportSize()!.width);
    expect(s.character.y).toBeGreaterThan(0);
    expect(s.character.y).toBeLessThan(page.viewportSize()!.height);

    const o = await overflow(page);
    expect(o.scrollWidth).toBeLessThanOrEqual(o.clientWidth);
    await page.screenshot({ path: testInfo.outputPath(`hud-${testInfo.project.name}.png`) });
    expect(errors).toEqual([]);
  });
});
