import { createRequire } from "node:module";
import {
  activateNamed, advance, button, capture, clickNamed, ensureScreenshotDir, revision,
  runNoTimerMission, setupState, waitForReady, waitForRevision, waitForScene,
} from "../../game-app/test-support/play-helpers.mjs";

const require = createRequire(new URL("../../game-app/package.json", import.meta.url));
const { test, expect } = require("@playwright/test");

const EVA_AT_SAMPLE = [
  ["planning.profile.science_forward", 0],
  ["planning.pressure.accept_operating_limit", 0],
  ["planning.cargo.volatiles_instrument", 0],
  ["planning.return_policy.extended", 0],
  ["planning.commit", 0],
  ["launch.checkout", 0],
  ["transit.commit_tli", 0],
  ["transit.navigation.correct_now", 100],
  ["transit.advance_watch", 0],
  ["airlock.clean_and_inspect", 100],
  ["transit.continue_lunar_coast", 0],
  ["approach.capture_lunar_orbit", 100],
  ["approach.commit_landing", 0],
  ["descent.target.primary", 0],
  ["descent.braking.efficient", 100],
  ["descent.hazard.divert", 0],
  ["descent.approach.vertical_priority", 100],
  ["descent.dust.reduce_rate", 100],
  ["descent.commit.touchdown", 100],
  ["surface.eva.begin", 0],
  ["surface.eva.move_east", 0],
  ["surface.eva.move_east", 0],
  ["surface.eva.move_north", 0],
  ["surface.eva.move_north", 0],
];

test.describe("keyboard, settings, and no-timer play", () => {
  test.beforeAll(async () => {
    await ensureScreenshotDir();
  });

  test("no-timer complete mission reaches the deterministic debrief", async ({ page }) => {
    test.setTimeout(600_000);
    const started = Date.now();
    const pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    const result = await runNoTimerMission(page, { keyboard: false });
    const durationMs = Date.now() - started;
    expect(result.ending).toBe("complete_success");
    expect(result.cause).toBe("full_objectives_preserved");
    expect(result.revision).toBe(56);
    expect(result.historyRecords).toBe(56);
    expect(result.noTimer).toBe(true);
    expect(result.reducedMotion).toBe(true);
    expect(result.testMode).toBe(true);
    expect(pageErrors).toEqual([]);
    await expect(page.locator(".ending-panel h2")).toHaveText("Complete success");
    await capture(page, "no-timer-debrief");
    console.log(`no-timer mission duration ${durationMs}ms`);
  });

  test("pause/resume, paused navigation, mute, and Space activation are usable from the keyboard", async ({ page }) => {
    const pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    await page.goto("/classic.html?seed=4&test=1&reduced=1");
    await waitForReady(page);
    await activateNamed(page, "Start new mission", true);
    await waitForScene(page, "BriefingScene");

    const begin = button(page, "Begin planning");
    await begin.focus();
    await page.keyboard.press("p");
    expect(await page.evaluate(() => window.__LP_GAME__.controller.paused)).toBe(true);
    expect(await page.evaluate(() => window.__LP_GAME__.game.scene.getScene("BriefingScene").scene.isPaused())).toBe(true);
    await page.keyboard.press("p");
    expect(await page.evaluate(() => window.__LP_GAME__.controller.paused)).toBe(false);
    expect(await page.evaluate(() => window.__LP_GAME__.game.scene.getScene("BriefingScene").scene.isActive())).toBe(true);

    await clickNamed(page, "Pause");
    expect(await page.evaluate(() => window.__LP_GAME__.controller.paused)).toBe(true);
    await clickNamed(page, "Resume");
    expect(await page.evaluate(() => window.__LP_GAME__.controller.paused)).toBe(false);
    expect(await page.evaluate(() => window.__LP_GAME__.game.scene.getScene("BriefingScene").scene.isActive())).toBe(true);

    // Navigation while paused must not freeze on a never-completing fade.
    await clickNamed(page, "Pause");
    await clickNamed(page, "Begin planning");
    await waitForScene(page, "PlanningScene");
    expect(await page.evaluate(() => window.__LP_GAME__.controller.paused)).toBe(false);
    expect(await page.evaluate(() => window.__LP_GAME__.game.scene.getScene("PlanningScene").scene.isActive())).toBe(true);

    const science = button(page, "Select science forward");
    await science.focus();
    await page.keyboard.press("m");
    expect(await page.evaluate(() => window.__LP_GAME__.settings.muted)).toBe(true);
    await expect(page.locator("#sound-caption")).toContainText("muted");
    await page.keyboard.press("m");
    expect(await page.evaluate(() => window.__LP_GAME__.settings.muted)).toBe(false);

    // Space activates the focused button without also triggering a scene shortcut.
    await science.focus();
    const before = await revision(page);
    await page.keyboard.press("Space");
    await waitForRevision(page, before);
    expect(await page.evaluate(() => window.__LP_GAME__.adapter.state.plan.profile)).toBe("science_forward");
    expect(pageErrors).toEqual([]);
    await capture(page, "keyboard-settings-pause-mute");
  });

  test("WASD and arrow-key EVA movement submit the same Blood actions", async ({ page }) => {
    await page.goto("/classic.html?seed=4&test=1&reduced=1");
    await waitForReady(page);
    await setupState(page, { seed: 4, actions: EVA_AT_SAMPLE, scene: "EvaScene" });
    const start = await page.evaluate(() => ({ x: window.__LP_GAME__.adapter.state.eva.x, y: window.__LP_GAME__.adapter.state.eva.y }));
    expect(start).toEqual({ x: 3, y: 3 });
    let before = await revision(page);
    await page.keyboard.press("w");
    await waitForRevision(page, before);
    expect(await page.evaluate(() => [window.__LP_GAME__.adapter.state.eva.x, window.__LP_GAME__.adapter.state.eva.y])).toEqual([3, 2]);
    before = await revision(page);
    await page.keyboard.press("ArrowDown");
    await waitForRevision(page, before);
    expect(await page.evaluate(() => [window.__LP_GAME__.adapter.state.eva.x, window.__LP_GAME__.adapter.state.eva.y])).toEqual([3, 3]);
  });
});