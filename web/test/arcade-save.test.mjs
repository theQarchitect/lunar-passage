import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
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

test("Blood checkpoint save resumes the arcade stage and export/import is atomic", async ({ page }) => {
  test.setTimeout(360_000);
  await mkdir(reviewDir, { recursive: true });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await waitForArcade(page);
  await launchToLoadout(page);
  await chooseLoadout(page, "1");
  await playTransit(page);
  await playDescent(page);
  await waitForScene(page, "ArcadeEvaScene");
  const saved = await page.evaluate(() => ({
    text: window.__LP_GAME__.saveText,
    revision: window.__LP_GAME__.revision,
    seed: window.__LP_GAME__.seed,
    phase: window.__LP_GAME__.phase,
    substate: window.__LP_GAME__.adapter.state.substate,
    eva: { ...window.__LP_GAME__.adapter.state.eva },
  }));
  expect(saved.phase).toBe("surface_eva");
  expect(saved.substate).toBe(0);
  expect(JSON.parse(saved.text).commands.length).toBe(saved.revision);
  await page.reload();
  await page.waitForFunction(() => window.__LP_GAME__?.ready === true, null, { timeout: 20_000, polling: 100 });
  await waitForScene(page, "ArcadeTitleScene");
  await page.keyboard.press("c");
  await waitForScene(page, "ArcadeEvaScene");
  const resumed = await page.evaluate(() => ({
    revision: window.__LP_GAME__.revision,
    seed: window.__LP_GAME__.seed,
    phase: window.__LP_GAME__.phase,
    substate: window.__LP_GAME__.adapter.state.substate,
    eva: { ...window.__LP_GAME__.adapter.state.eva },
    stage: window.__LP_GAME__.stage,
  }));
  expect(resumed).toEqual({
    revision: saved.revision,
    seed: saved.seed,
    phase: saved.phase,
    substate: saved.substate,
    eva: saved.eva,
    stage: "eva",
  });

  await page.locator("#text-controls summary").click();
  const downloadPromise = page.waitForEvent("download", { timeout: 15_000 });
  await page.locator("#export-save").click();
  const download = await downloadPromise;
  const exportPath = path.join(reviewDir, "arcade-save-export.json");
  await download.saveAs(exportPath);
  await page.locator("#save-import-text").fill(saved.text);
  await page.locator("#import-save-text").click();
  await page.waitForFunction(() => document.querySelector("#import-status")?.dataset.error === "false", null, { timeout: 10_000, polling: 100 });
  expect(await page.evaluate(() => window.__LP_GAME__.revision)).toBe(saved.revision);
  await page.keyboard.press("Escape");

  await playEva(page);
  await playAirlock(page);
  await playReturn(page);
  const final = await page.evaluate(() => ({
    ending: window.__LP_GAME__.adapter.state.ending,
    revision: window.__LP_GAME__.revision,
    seed: window.__LP_GAME__.seed,
    errors: window.__LP_GAME__.adapter.verifyDeterministicReplay().ok,
  }));
  expect(final.ending).toBe("complete_success");
  expect(final.revision).toBe(55);
  expect(final.seed).toBe("10");
  expect(final.errors).toBe(true);
  expect(errors).toEqual([]);
});