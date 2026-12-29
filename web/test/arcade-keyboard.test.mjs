import { createRequire } from "node:module";
const require = createRequire(new URL("../../game-app/package.json", import.meta.url));
const { test, expect } = require("@playwright/test");

// Short real-keyboard spec: Title -> Loadout -> launch -> first Blood checkpoint -> reload -> Continue.
async function boot(page, query = "?seed=7&test=1") {
  await page.goto(`/${query}`);
  await page.waitForFunction(() => window.__LP_GAME__?.ready === true, null, { timeout: 30_000, polling: 100 });
}
const scene = (page) => page.evaluate(() => window.__LP_GAME__.scene);

test.describe("Lunar Passage arcade keyboard flow", () => {
  test("title, loadout, launch, first checkpoint, reload and continue", async ({ page }) => {
    test.setTimeout(120_000);
    const errors = [];
    const external = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
    page.on("request", (request) => {
      const url = request.url();
      if (/^https?:/.test(url) && !url.startsWith("http://127.0.0.1:4173")) external.push(url);
    });
    await boot(page);
    await page.waitForFunction(() => window.__LP_GAME__.scene === "ArcadeTitleScene", null, { timeout: 15_000, polling: 100 });
    const shell = await page.evaluate(() => ({
      mode: window.__LP_GAME__.mode,
      canvases: document.querySelectorAll("canvas").length,
      dashboard: Boolean(document.querySelector("#scene-panel, #mission-header, #margins")),
      scroll: document.documentElement.scrollHeight > globalThis.innerHeight + 2,
    }));
    expect(shell).toEqual({ mode: "arcade", canvases: 1, dashboard: false, scroll: false });
    // Continue is disabled without a save: C does nothing.
    await page.keyboard.press("c");
    await page.waitForTimeout(300);
    expect(await scene(page)).toBe("ArcadeTitleScene");

    await page.keyboard.press("Enter");
    await page.waitForFunction(() => window.__LP_GAME__.scene === "ArcadeLoadoutScene", null, { timeout: 15_000, polling: 100 });
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("1");
    await page.waitForFunction(() => window.__LP_GAME__.scene === "ArcadeFlightScene", null, { timeout: 15_000, polling: 100 });
    // Loadout commits 4 planning picks + commit: revision 5, phase launch.
    expect(await page.evaluate(() => [window.__LP_GAME__.revision, window.__LP_GAME__.phase])).toEqual([5, "launch"]);

    // Hold SPACE through the ascent until Blood accepts launch.checkout (first checkpoint).
    await page.keyboard.down("Space");
    await page.waitForFunction(() => window.__LP_GAME__.revision >= 6, null, { timeout: 40_000, polling: 100 });
    await page.keyboard.up("Space");
    expect(await page.evaluate(() => window.__LP_GAME__.phase)).toBe("transit");
    const saved = await page.evaluate(() => ({ revision: window.__LP_GAME__.revision, digest: window.__LP_GAME__.digest, save: window.__LP_GAME__.saveText }));
    expect(JSON.parse(saved.save).commands.length).toBe(saved.revision);
    expect(Buffer.byteLength(saved.save, "utf8")).toBeLessThanOrEqual(32 * 1024);

    await page.waitForTimeout(600);
    await page.reload();
    await page.waitForFunction(() => window.__LP_GAME__?.ready === true && window.__LP_GAME__.scene === "ArcadeTitleScene", null, { timeout: 30_000, polling: 100 });
    await page.keyboard.press("c");
    await page.waitForFunction(() => window.__LP_GAME__.scene === "ArcadeFlightScene", null, { timeout: 15_000, polling: 100 });
    const resumed = await page.evaluate(() => ({ revision: window.__LP_GAME__.revision, digest: window.__LP_GAME__.digest, phase: window.__LP_GAME__.phase, seed: window.__LP_GAME__.seed }));
    expect(resumed).toEqual({ revision: saved.revision, digest: saved.digest, phase: "transit", seed: "7" });
    expect(errors).toEqual([]);
    expect(external).toEqual([]);
  });

  test("classic remains a separate entry and ?classic=1 redirects", async ({ page }) => {
    test.setTimeout(90_000);
    await boot(page, "classic.html?seed=7&test=1&reduced=1");
    await page.waitForFunction(() => window.__LP_GAME__?.scene === "TitleScene", null, { timeout: 30_000, polling: 100 });
    expect(await page.locator("#scene-panel").count()).toBe(1);
    await page.goto("/?classic=1&seed=7&test=1&reduced=1");
    await page.waitForFunction(() => window.__LP_GAME__?.ready === true && window.__LP_GAME__.scene === "TitleScene", null, { timeout: 30_000, polling: 100 });
    expect(page.url()).toContain("/classic.html");
    expect(await page.locator("#scene-panel").count()).toBe(1);
  });
});
