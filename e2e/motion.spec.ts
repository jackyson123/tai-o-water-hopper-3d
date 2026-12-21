import { expect, test } from "@playwright/test";
import { advance, boot, collectErrors, startGame, state } from "./helpers";

interface FrameSample {
  x: number;
  y: number;
  worldX: number;
  worldY: number;
  worldZ: number;
  state: string;
  lift: number;
  hopT: number;
}

/** Sample the rendered character position once per animation frame (optionally stopping once landed). */
async function sampleFrames(page: import("@playwright/test").Page, maxFrames: number, stopOnLanding = true): Promise<FrameSample[]> {
  return page.evaluate(
    ([limit, stop]) =>
      new Promise<FrameSample[]>((resolve) => {
        const out: FrameSample[] = [];
        const tick = () => {
          const t = window.__taio!;
          const s = t.getState();
          const c = t.characterScreen();
          out.push({
            x: Math.round(c.x * 100) / 100,
            y: Math.round(c.y * 100) / 100,
            worldX: Math.round(c.worldX * 1000) / 1000,
            worldY: Math.round(c.worldY * 1000) / 1000,
            worldZ: Math.round(c.worldZ * 1000) / 1000,
            state: s.player.state,
            lift: Math.round(s.player.lift * 1000) / 1000,
            hopT: Math.round(s.player.hopT * 1000) / 1000,
          });
          const landed = stop && (s.player.state === "idle" || s.player.state === "riding");
          if (out.length >= limit || landed) resolve(out);
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
    [maxFrames, stopOnLanding] as const,
  );
}

test.describe("visible per-frame character motion", () => {
  test("character mesh moves on every animation frame during a forward hop (no teleport)", async ({ page }) => {
    const errors = collectErrors(page);
    await boot(page, "low");
    await startGame(page, 101);
    await advance(page, 0.3);

    // start a hop with the real key / tap path, then watch the rendered frames
    await page.evaluate(() => {
      window.__taio!.hop("forward");
    });
    const frames = await sampleFrames(page, 40);
    const hopFrames = frames.filter((f) => f.state === "hop");
    expect(hopFrames.length, "hop spans several rendered frames").toBeGreaterThanOrEqual(3);

    // world Z advances toward -z on every sampled hop frame
    for (let i = 1; i < hopFrames.length; i += 1) {
      expect(hopFrames[i].worldZ).toBeLessThan(hopFrames[i - 1].worldZ);
      expect(hopFrames[i].worldZ).not.toBe(hopFrames[i - 1].worldZ);
    }
    // the hop arcs upward (lift > 0.25 somewhere) and lands
    expect(Math.max(...hopFrames.map((f) => f.lift))).toBeGreaterThan(0.25);
    const distinctScreenY = new Set(hopFrames.map((f) => f.y)).size;
    expect(distinctScreenY).toBeGreaterThanOrEqual(3);

    await expect.poll(async () => (await state(page)).player.state, { timeout: 15_000 }).toBe("idle");
    const s = await state(page);
    expect(s.row).toBe(1);
    expect(s.character.visible).toBe(true);
    expect(errors).toEqual([]);
  });

  test("character rides the moving sampan and its rendered position advances every frame", async ({ page }) => {
    const errors = collectErrors(page);
    await boot(page, "low");

    const setup = await page.evaluate(() => {
      const t = window.__taio!;
      t.start(101);
      t.advance(0.3);
      t.hop("forward");
      t.advance(0.32);
      t.hop("forward"); // row 2 barrel
      t.advance(0.32);
      t.hop("forward"); // row 3 pier (fish)
      t.advance(0.32);
      const boat = t.lane(4)!.boats[0];
      for (let i = 0; i < 240; i += 1) {
        const b = t.lane(4)!.boats[0];
        if (b.x > -0.55 && b.x < 0.05) break;
        t.advance(0.05);
      }
      t.hop("forward");
      t.advance(0.32);
      const s = t.getState();
      return { state: s.player.state, row: s.row, boatX: boat.x, x: s.player.x };
    });
    expect(setup.row).toBe(4);
    expect(setup.state).toBe("riding");

    const frames = await sampleFrames(page, 8, false);
    const ridingFrames = frames.filter((f) => f.state === "riding");
    expect(ridingFrames.length).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < ridingFrames.length; i += 1) {
      expect(ridingFrames[i].worldX).toBeGreaterThan(ridingFrames[i - 1].worldX);
      expect(ridingFrames[i].x).not.toBe(ridingFrames[i - 1].x);
    }
    // boat keeps drifting while riding until the player is carried out to sea
    const s = await advance(page, 6);
    expect(s.phase).toBe("gameover");
    expect(s.reason).toBe("drift");
    await expect(page.getByTestId("gameover-overlay")).toContainText("漂流出海");
    expect(errors).toEqual([]);
  });

  test("camera follows after advancing to later lanes and the character stays on screen", async ({ page }) => {
    const errors = collectErrors(page);
    await boot(page, "low");
    await startGame(page, 101);
    await advance(page, 0.3);
    const startCam = (await state(page)).diagnostics.camera;
    for (let i = 0; i < 3; i += 1) {
      await page.evaluate(() => window.__taio!.hop("forward"));
      await advance(page, 0.32);
    }
    const s = await state(page);
    expect(s.row).toBe(3);
    const vp = page.viewportSize()!;
    expect(s.character.x).toBeGreaterThan(0);
    expect(s.character.x).toBeLessThan(vp.width);
    expect(s.character.y).toBeGreaterThan(vp.height * 0.35);
    expect(s.character.y).toBeLessThan(vp.height * 0.95);
    // camera travelled forward with the player (3 lanes ≈ 7 world units)
    expect(s.diagnostics.camera.z).toBeLessThan(startCam.z - 4);
    expect(errors).toEqual([]);
  });
});
