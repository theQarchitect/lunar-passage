import { createRequire } from "node:module";
import { waitForArcade, launchToLoadout, chooseLoadout, waitForScene, holdKey } from "./arcade-helpers.mjs";
const require = createRequire(new URL("../../game-app/package.json", import.meta.url));
const { test, expect } = require("@playwright/test");

test.describe("Lunar Passage arcade shell and direct controls", () => {
  test("boots a single full-viewport canvas, launches, steers, and resumes", async ({ page }) => {
    test.setTimeout(150_000);
    const errors = [];
    const external = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
    page.on("request", (request) => {
      const url = request.url();
      if (/^https?:/.test(url) && !url.startsWith("http://127.0.0.1:4173")) external.push(url);
    });
    await waitForArcade(page);
    const shell = await page.evaluate(() => ({
      arcade: window.__LP_GAME__.arcade,
      stage: window.__LP_GAME__.stage,
      scene: window.__LP_GAME__.scene,
      canvases: document.querySelectorAll("canvas").length,
      dashboard: Boolean(document.querySelector("#scene-panel, #mission-header, #margins")),
      scroll: document.documentElement.scrollHeight > globalThis.innerHeight + 2,
      hasTouchRig: window.__LP_GAME__.game.device.input.touch,
    }));
    expect(shell.arcade).toBe(true);
    expect(shell.stage).toBe("title");
    expect(shell.scene).toBe("ArcadeTitleScene");
    expect(shell.canvases).toBe(1);
    expect(shell.dashboard).toBe(false);
    expect(shell.scroll).toBe(false);

    const launch = await page.evaluate(() => {
      const scene = window.__LP_GAME__.game.scene.getScenes(true)[0];
      return { x: scene.launchButton.container.x, y: scene.launchButton.container.y };
    });
    await page.mouse.click(launch.x, launch.y);
    await waitForScene(page, "ArcadeLoadoutScene");
    const loadout = await page.evaluate(() => {
      const scene = window.__LP_GAME__.game.scene.getScenes(true)[0];
      return { x: scene.cards[0].button.container.x, y: scene.cards[0].button.container.y };
    });
    await page.mouse.click(loadout.x, loadout.y);
    await waitForScene(page, "ArcadeTransitScene");
    expect(await page.evaluate(() => window.__LP_GAME__.revision)).toBe(5);
    expect(await page.evaluate(() => window.__LP_GAME__.phase)).toBe("launch");

    const startX = await page.evaluate(() => window.__LP_GAME__.game.scene.getScenes(true)[0].playerX);
    await holdKey(page, "ArrowRight", 450);
    const steeredX = await page.evaluate(() => window.__LP_GAME__.game.scene.getScenes(true)[0].playerX);
    expect(steeredX).toBeGreaterThan(startX);
    await page.keyboard.down("Space");
    await page.waitForTimeout(450);
    const boostedSpeed = await page.evaluate(() => window.__LP_GAME__.game.scene.getScenes(true)[0].speed);
    await page.keyboard.up("Space");
    expect(boostedSpeed).toBeGreaterThan(300);

    await page.waitForFunction(() => window.__LP_GAME__.revision >= 6, null, { timeout: 20_000, polling: 100 });
    const saved = await page.evaluate(() => ({ revision: window.__LP_GAME__.revision, seed: window.__LP_GAME__.seed, save: window.__LP_GAME__.saveText }));
    expect(saved.seed).toBe("10");
    expect(JSON.parse(saved.save).commands.length).toBe(saved.revision);
    expect(Buffer.byteLength(saved.save, "utf8")).toBeLessThanOrEqual(32 * 1024);
    await page.reload();
    await page.waitForFunction(() => window.__LP_GAME__.ready === true, null, { timeout: 20_000, polling: 100 });
    await waitForScene(page, "ArcadeTitleScene");
    await holdKey(page, "c", 40);
    await waitForScene(page, "ArcadeTransitScene");
    expect(await page.evaluate(() => window.__LP_GAME__.revision)).toBe(saved.revision);
    expect(await page.evaluate(() => window.__LP_GAME__.seed)).toBe("10");
    expect(await page.evaluate(() => window.__LP_GAME__.performance.stage)).toBe("transit");
    expect(errors).toEqual([]);
    expect(external).toEqual([]);
  });

  test("classic remains a separate entry and ?classic=1 redirects", async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto("/classic.html?seed=10&test=1&reduced=1");
    await page.waitForFunction(() => window.__LP_GAME__?.ready === true, null, { timeout: 30_000, polling: 100 });
    expect(await page.evaluate(() => window.__LP_GAME__.scene)).toBe("TitleScene");
    expect(await page.locator("#scene-panel").count()).toBe(1);
    await page.goto("/?classic=1&seed=10&test=1&reduced=1");
    await page.waitForFunction(() => window.__LP_GAME__?.ready === true && window.__LP_GAME__.scene === "TitleScene", null, { timeout: 30_000, polling: 100 });
    expect(page.url()).toContain("/classic.html");
    expect(await page.locator("#scene-panel").count()).toBe(1);
  });
});