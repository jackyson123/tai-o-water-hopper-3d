import path from "node:path";
import { expect, test } from "@playwright/test";
import { BOAT_WRAP, COL_SPACING, HOP_TIME, VIEW_AHEAD, X_LIMIT } from "../src/lib/game/constants";
import { boot, collectErrors, state } from "./helpers";

interface EndlessRecord {
  row: number;
  hudRow: number;
  kind: string | null;
  phase: string;
  aheadMissing: number[];
  platformMissing: number[];
  decorMissing: number[];
  decorAhead: number;
  propsAhead: number;
}

interface AutopilotResult {
  ok: boolean;
  row: number;
  reason?: string;
  frames: number;
  records: EndlessRecord[];
}

type AutopilotWindow = Window & {
  __runTaioAutopilot: (
    t: NonNullable<Window["__taio"]>,
    opts: { seed: number; targetRow: number; k: Record<string, number> },
  ) => AutopilotResult;
};

const SEED = 1444;
const TARGET_ROW = 32; // 第 33 排 — well past the reported Row 13 (row 12) break

test.describe("endless world after Row 13", () => {
  test("hops past row 30+ with lanes, 3D platforms and stilt houses visible +15 rows ahead at every step", async ({ page }, testInfo) => {
    const errors = collectErrors(page);
    await page.addInitScript({ path: path.join(process.cwd(), "e2e", "autopilot.browser.js") });
    await boot(page, "low");

    const result = await page.evaluate(
      ({ seed, targetRow, k }) =>
        (window as unknown as AutopilotWindow).__runTaioAutopilot(window.__taio!, { seed, targetRow, k }),
      {
        seed: SEED,
        targetRow: TARGET_ROW,
        k: { HOP_TIME, X_LIMIT, COL_SPACING, BOAT_WRAP, VIEW_AHEAD },
      },
    );

    expect(result.ok, `autopilot stopped at row ${result.row}: ${result.reason ?? ""}`).toBe(true);
    expect(result.row).toBeGreaterThanOrEqual(TARGET_ROW);
    expect(result.frames).toBeGreaterThan(500);

    // Every row reached must have: logic lanes +15 ahead, and real visible 3D platform meshes and
    // stilt-house/decor meshes at every one of those rows (never open water after Row 13).
    const bad = result.records.filter(
      (r) => r.aheadMissing.length > 0 || r.platformMissing.length > 0 || r.decorMissing.length > 0,
    );
    expect(bad, `rows with missing lanes/platforms/scenery: ${JSON.stringify(bad.slice(0, 4))}`).toEqual([]);
    expect(result.records.length).toBeGreaterThanOrEqual(TARGET_ROW + 1);

    // Explicit checkpoints: 第 13 排 (row 12), row 13, 第 20 排 (row 19), row 20, 第 30 排 (row 29), row 30.
    for (const checkpoint of [12, 13, 19, 20, 29, 30]) {
      const rec = result.records.find((r) => r.row === checkpoint);
      expect(rec, `record for row ${checkpoint}`).toBeDefined();
      expect(rec!.aheadMissing, `row ${checkpoint} ahead lanes`).toEqual([]);
      expect(rec!.platformMissing, `row ${checkpoint} visible 3D platforms ahead`).toEqual([]);
      expect(rec!.decorMissing, `row ${checkpoint} visible stilt-house decor ahead`).toEqual([]);
      expect(rec!.decorAhead, `row ${checkpoint} decor objects ahead`).toBeGreaterThanOrEqual(VIEW_AHEAD);
      expect(rec!.propsAhead, `row ${checkpoint} props ahead`).toBeGreaterThan(0);
    }

    // Live state right after the run: still in play (frozen via pause by the autopilot), HUD row shown.
    const s = await state(page);
    expect(s.player.row).toBeGreaterThanOrEqual(TARGET_ROW);
    expect(s.phase).toBe("paused");
    await expect.poll(async () => page.getByTestId("hud").innerText(), { timeout: 15_000 }).toContain(`第 ${s.player.row + 1} 排`);

    // Independent post-run audit through the debug API: +15 rows ahead all draw platform + scenery.
    const audit = await page.evaluate(() => window.__taio!.sceneAudit());
    const byRow = new Map(audit.map((a) => [a.row, a]));
    for (let i = s.player.row + 1; i <= s.player.row + VIEW_AHEAD; i += 1) {
      const a = byRow.get(i);
      expect(a, `scene audit row ${i}`).toBeDefined();
      expect(a!.platform, `row ${i} platform mesh visible`).toBe(true);
      expect(a!.decor, `row ${i} decor meshes visible`).toBeGreaterThanOrEqual(1);
    }

    await page.screenshot({ path: testInfo.outputPath(`endless-row${s.player.row}-${testInfo.project.name}.png`) });
    expect(errors).toEqual([]);
  });
});
