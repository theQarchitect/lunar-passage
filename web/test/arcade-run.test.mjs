import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  waitForArcade, launchToLoadout, chooseLoadout, playTransit, playDescent,
  playEva, playAirlock, playReturn, waitForScene,
} from "./arcade-helpers.mjs";
const require = createRequire(new URL("../../game-app/package.json", import.meta.url));
const { test, expect } = require("@playwright/test");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const reviewDir = path.join(root, "build/review");

test.use({ video: "on" });

test("keyboard playthrough reaches every arcade stage and the Blood debrief", async ({ page }) => {
  test.setTimeout(420_000);
  await mkdir(reviewDir, { recursive: true });
  const errors = [];
  const external = [];
  let navigations = 0;
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  page.on("request", (request) => {
    const url = request.url();
    if (/^https?:/.test(url) && !url.startsWith("http://127.0.0.1:4173")) external.push(url);
  });
  page.on("framenavigated", (frame) => { if (frame === page.mainFrame()) navigations += 1; });
  const started = Date.now();
  await waitForArcade(page);
  await page.screenshot({ path: path.join(reviewDir, "arcade-01-title.png") });
  await launchToLoadout(page);
  await page.screenshot({ path: path.join(reviewDir, "arcade-02-loadout.png") });
  await chooseLoadout(page, "1");
  await playTransit(page);
  await page.screenshot({ path: path.join(reviewDir, "arcade-03-descent.png") });
  await playDescent(page);
  await page.screenshot({ path: path.join(reviewDir, "arcade-04-eva.png") });
  await playEva(page);
  await playAirlock(page);
  await page.screenshot({ path: path.join(reviewDir, "arcade-05-return.png") });
  await playReturn(page);
  await page.screenshot({ path: path.join(reviewDir, "arcade-06-debrief.png") });
  const result = await page.evaluate(() => ({
    ending: window.__LP_GAME__.adapter.state.ending,
    cause: window.__LP_GAME__.adapter.state.debriefCause,
    revision: window.__LP_GAME__.revision,
    seed: window.__LP_GAME__.seed,
    history: window.__LP_GAME__.history.length,
    scores: window.__LP_GAME__.adapter.state.scores,
    stage: window.__LP_GAME__.stage,
    performance: window.__LP_GAME__.performance,
  }));
  const durationMs = Date.now() - started;
  expect(result.ending).toBe("complete_success");
  expect(result.cause).toBe("full_objectives_preserved");
  expect(result.seed).toBe("10");
  expect(result.revision).toBe(55);
  expect(result.history).toBe(55);
  expect(result.stage).toBe("debrief");
  expect(result.scores.safety).toBeGreaterThan(0);
  expect(navigations).toBe(1);
  expect(errors).toEqual([]);
  expect(external).toEqual([]);
  await writeFile(path.join(reviewDir, "arcade-run-report.json"), `${JSON.stringify({
    mode: "keyboard",
    seed: 10,
    durationMs,
    durationSeconds: Number((durationMs / 1000).toFixed(3)),
    estimatedHumanMinutes: "6–12 (test mode compresses gates and cinematic holds)",
    result,
    errors,
    externalRequests: external,
    navigations,
    screenshots: [
      "arcade-01-title.png", "arcade-02-loadout.png", "arcade-03-descent.png",
      "arcade-04-eva.png", "arcade-05-return.png", "arcade-06-debrief.png",
    ],
    generatedAt: new Date().toISOString(),
  }, null, 2)}\n`);
  await page.keyboard.press("r");
  await waitForScene(page, "ArcadeLoadoutScene");
  expect(await page.evaluate(() => ({ seed: window.__LP_GAME__.seed, revision: window.__LP_GAME__.revision }))).toEqual({ seed: "10", revision: 0 });
  const video = page.video();
  await page.close();
  if (video) await video.saveAs(path.join(reviewDir, "arcade-keyboard.webm"));
});