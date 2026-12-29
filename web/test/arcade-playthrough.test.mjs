import { createRequire } from "node:module";
const require = createRequire(new URL("../../game-app/package.json", import.meta.url));
const { test, expect } = require("@playwright/test");

// Full arcade run, Title -> Loadout -> every stage -> Debrief, using each scene's
// testAutoplay() (perfect input, only available with ?test=1). Blood decides every outcome.
const STAGE_ORDER = ["ArcadeFlightScene", "ArcadeDescentScene", "ArcadeEvaScene", "ArcadeReturnScene", "ArcadeDebriefScene"];

async function runWholeMission(page, { seed, loadoutKey }) {
  const errors = [];
  const external = [];
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });
  page.on("request", (request) => {
    const url = request.url();
    if (/^https?:/.test(url) && !url.startsWith("http://127.0.0.1:4173")) external.push(url);
  });
  await page.goto(`/?seed=${seed}&test=1`);
  await page.waitForFunction(() => window.__LP_GAME__?.ready === true, null, { timeout: 30_000, polling: 100 });
  await page.waitForFunction(() => window.__LP_GAME__.scene === "ArcadeTitleScene", null, { timeout: 15_000, polling: 100 });
  expect(await page.evaluate(() => window.__LP_TEST_ASSIST__)).toBe(true);
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => window.__LP_GAME__.scene === "ArcadeLoadoutScene", null, { timeout: 15_000, polling: 100 });
  await page.keyboard.press(loadoutKey);
  await page.evaluate(() => { window.__busy = new WeakSet(); window.__results = []; });
  const visited = [];
  const revisions = [];
  const started = Date.now();
  let lastRevision = 0;
  for (let tick = 0; tick < 2400; tick += 1) {
    const snapshot = await page.evaluate(() => {
      const game = window.__LP_GAME__;
      const scene = window.__LP_ARCADE_SCENE__;
      if (scene?.testAutoplay && !window.__busy.has(scene) && scene.scene.key === game.scene) {
        window.__busy.add(scene);
        Promise.resolve(scene.testAutoplay()).then(
          (value) => {
            window.__busy.delete(scene);
            window.__results.push({ scene: scene.scene.key, ok: value?.ok !== false, detail: JSON.stringify(value)?.slice(0, 160) });
          },
          (error) => {
            window.__busy.delete(scene);
            window.__results.push({ scene: scene.scene.key, ok: false, detail: String(error) });
          },
        );
      }
      return { scene: game.scene, phase: game.phase, revision: game.revision };
    });
    if (visited.at(-1) !== snapshot.scene) visited.push(snapshot.scene);
    if (snapshot.revision < lastRevision) throw new Error(`Blood revision went backwards: ${lastRevision} -> ${snapshot.revision}`);
    if (snapshot.revision > lastRevision) { lastRevision = snapshot.revision; revisions.push(snapshot.revision); }
    if (snapshot.scene === "ArcadeDebriefScene") break;
    await page.waitForTimeout(250);
  }
  const final = await page.evaluate(() => ({
    scene: window.__LP_GAME__.scene,
    phase: window.__LP_GAME__.phase,
    revision: window.__LP_GAME__.revision,
    ending: window.__LP_GAME__.adapter.state.ending,
    results: window.__results,
    stage: window.__LP_GAME__.stageInfo,
    history: window.__LP_GAME__.history.length,
  }));
  return { errors, external, visited, revisions, final, seconds: (Date.now() - started) / 1000 };
}

test.describe("Lunar Passage arcade full playthrough (testAutoplay)", () => {
  // Outrider on seed 4 (autoplay inputs) draws the post-EVA airlock seal event, so that run must pass through ArcadeAirlockScene.
  for (const [name, seed, loadoutKey, airlock] of [["Pathfinder", 7, "1", false], ["Surveyor", 3, "2", false], ["Outrider", 4, "3", true]]) {
    test(`${name} (seed ${seed}) completes every stage and reaches the debrief`, async ({ page }) => {
      test.setTimeout(420_000);
      const run = await runWholeMission(page, { seed, loadoutKey });
      expect(run.errors, "uncaught errors / console errors").toEqual([]);
      expect(run.external, "external network requests").toEqual([]);
      // Every mandatory stage scene was visited, in order.
      let cursor = -1;
      const order = airlock ? [...STAGE_ORDER.slice(0, 3), "ArcadeAirlockScene", ...STAGE_ORDER.slice(3)] : STAGE_ORDER;
      for (const scene of order) {
        const index = run.visited.indexOf(scene, cursor + 1);
        expect(index, `${scene} visited after the previous stage (saw ${run.visited.join(" > ")})`).toBeGreaterThan(cursor);
        cursor = index;
      }
      expect(run.final.scene).toBe("ArcadeDebriefScene");
      expect(run.final.phase).toBe("debrief");
      expect(run.final.ending, "Blood reported an ending").toBeTruthy();
      expect(run.final.stage.stage).toBe("debrief");
      // Each scene's autoplay either completed or was a no-op after routing; none may have rejected.
      for (const result of run.final.results) expect(result.ok, `${result.scene}: ${result.detail}`).toBe(true);
      // Blood revisions only advance, one history record per accepted action.
      expect(run.revisions.length).toBeGreaterThan(10);
      expect(run.final.history).toBe(run.final.revision);
      console.log(`${name}: ${run.seconds.toFixed(1)}s test-mode, ${run.final.revision} Blood revisions, ending ${run.final.ending}, scenes ${run.visited.join(" > ")}`);
    });
  }
});
