import { expect, test } from "@playwright/test";
import { advance, boot, collectErrors, state } from "./helpers";

test.describe("stability and resource pooling", () => {
  test("plays many runs without leaking geometries, textures or scene objects", async ({ page }) => {
    const errors = collectErrors(page);
    await boot(page, "low");

    const cycle = async (seed: number) => {
      await page.evaluate((s) => {
        const t = window.__taio!;
        t.start(s);
        t.advance(0.3);
        t.hop("forward");
        t.advance(0.32);
        t.hop("forward");
        t.advance(0.32);
        t.hop("forward");
        t.advance(0.32);
        // end the run by hopping to the sampan lane when the boat is away
        t.hop("forward");
        t.advance(0.4);
      }, seed);
      return state(page);
    };

    // Warm up across seeds so every pooled prop kind has been drawn (and uploaded) once;
    // after that the geometry / texture / scene-object counts must stay perfectly flat.
    for (let i = 0; i < 30; i += 1) {
      const warm = await cycle(101 + i * 53);
      expect(warm.phase).toBe("gameover");
    }
    const base = await state(page);
    const baseline = {
      geometries: base.diagnostics.geometries,
      textures: base.diagnostics.textures,
      sceneChildren: base.pools.sceneChildren,
    };

    let maxCalls = 0;
    for (let i = 0; i < 8; i += 1) {
      const s = await cycle(2300 + i * 29);
      expect(s.phase).toBe("gameover");
      expect(s.diagnostics.contextLost, `context lost at cycle ${i}`).toBe(false);
      expect(s.diagnostics.geometries, `geometries after cycle ${i}`).toBe(baseline.geometries);
      expect(s.diagnostics.textures, `textures after cycle ${i}`).toBe(baseline.textures);
      expect(s.pools.sceneChildren, `scene children after cycle ${i}`).toBe(baseline.sceneChildren);
      maxCalls = Math.max(maxCalls, s.diagnostics.calls);
      expect(s.activeLanes.length).toBeLessThan(40);
    }
    expect(maxCalls).toBeLessThan(600);
    expect(errors).toEqual([]);
  });

  test("survives a WebGL context loss and restore", async ({ page }) => {
    const errors = collectErrors(page);
    await boot(page, "low");
    await page.evaluate(() => window.__taio!.start(101));
    await advance(page, 0.3);

    const lost = await page.evaluate(() => window.__taio!.loseContext());
    test.skip(!lost, "WEBGL_lose_context extension not available in this browser");
    await expect.poll(async () => (await state(page)).diagnostics.contextLost, { timeout: 10_000 }).toBe(true);

    const restored = await page.evaluate(() => window.__taio!.restoreContext());
    expect(restored).toBe(true);
    await expect
      .poll(async () => {
        const s = await state(page);
        return { lost: s.diagnostics.contextLost, restores: s.diagnostics.restores };
      }, { timeout: 15_000 })
      .toEqual({ lost: false, restores: 1 });

    const s = await advance(page, 0.4);
    expect(s.diagnostics.calls).toBeGreaterThan(20);
    expect(errors.filter((e) => !/CONTEXT_LOST_WEBGL|context lost/i.test(e))).toEqual([]);
  });
});
