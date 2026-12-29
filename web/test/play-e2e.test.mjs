import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(new URL("../../game-app/package.json", import.meta.url));
const { test, expect } = require("@playwright/test");

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const screenshotDir = path.join(root, "game-app/test-results/screenshots");
const reportPath = path.join(root, "game-app/test-results/gameplay-report.json");

async function waitForScene(page, name) {
  await page.waitForFunction((expected) => window.__LP_GAME__?.scene === expected
    && !window.__LP_GAME__.busy
    && document.querySelector("#scene-title")?.textContent?.trim().length > 0, name, { timeout: 25_000, polling: 100 });
  // Scene keys are published at the start of create(). Let the new scene finish
  // building its display list before screenshots or protocol evaluations.
  await page.waitForTimeout(100);
}

async function waitForRevision(page, previous) {
  await page.waitForFunction((revision) => window.__LP_GAME__.revision > revision && !window.__LP_GAME__.busy, previous, { timeout: 15_000, polling: 100 });
}

function button(page, name) {
  return page.getByRole("button", { name, exact: typeof name === "string" });
}

async function clickNamed(page, name) {
  await page.waitForFunction((label) => {
    const candidate = [...document.querySelectorAll("button")].find((element) =>
      element.textContent?.trim() === label && element.getClientRects().length > 0 && !element.disabled);
    if (!candidate) return false;
    candidate.click();
    return true;
  }, name, { timeout: 15_000, polling: 100 });
}

async function activateNamed(page, name, keyboard) {
  if (!keyboard) return clickNamed(page, name);
  const locator = button(page, name);
  await locator.waitFor({ state: "visible", timeout: 15_000 });
  await expect(locator).toBeEnabled();
  await locator.focus();
  await page.keyboard.press("Enter");
}

async function activateId(page, id, keyboard) {
  if (!keyboard) {
    await page.waitForFunction((actionId) => {
      const candidate = document.querySelector(`button[data-action-id="${actionId}"]`);
      if (!candidate || candidate.disabled || candidate.getClientRects().length === 0) return false;
      candidate.click();
      return true;
    }, id, { timeout: 15_000, polling: 100 });
    return;
  }
  const locator = page.locator(`button[data-action-id="${id}"]`).first();
  await locator.waitFor({ state: "visible", timeout: 15_000 });
  await expect(locator).toBeEnabled();
  await locator.focus();
  await page.keyboard.press("Enter");
}

async function revision(page) {
  return page.evaluate(() => window.__LP_GAME__.revision);
}

async function advance(page, name, keyboard) {
  const before = await revision(page);
  await activateNamed(page, name, keyboard);
  await waitForRevision(page, before);
}

async function advanceId(page, id, keyboard) {
  const before = await revision(page);
  await activateId(page, id, keyboard);
  await waitForRevision(page, before);
}

async function capture(page, screenshots, name) {
  const file = path.join(screenshotDir, `${name}.png`);
  await page.waitForTimeout(80);
  await page.screenshot({ path: file, fullPage: false });
  screenshots.push({ name, file: path.relative(root, file), scene: await page.evaluate(() => window.__LP_GAME__.scene) });
}

async function moveEva(page, direction, keyboard) {
  const before = await revision(page);
  if (keyboard) {
    const keys = { east: "ArrowRight", west: "ArrowLeft", north: "ArrowUp", south: "ArrowDown" };
    await page.keyboard.press(keys[direction]);
  } else {
    const labels = { east: "→ East", west: "← West", north: "↑ North", south: "↓ South" };
    await clickNamed(page, labels[direction]);
  }
  await waitForRevision(page, before);
}

async function resolveTransitEvent(page, keyboard, screenshots, label) {
  await page.waitForTimeout(60);
  const navigation = button(page, "Correct navigation now");
  const seal = button(page, "Start seal cleaning procedure");
  if (await navigation.isVisible().catch(() => false)) {
    await capture(page, screenshots, `${label}-navigation`);
    await activateNamed(page, "Focus reticle on target", keyboard);
    await activateNamed(page, "Lock alignment quality", keyboard);
    await advance(page, "Correct navigation now", keyboard);
  } else if (await seal.isVisible().catch(() => false)) {
    await capture(page, screenshots, `${label}-seal`);
    await activateNamed(page, "Start seal cleaning procedure", keyboard);
    await activateNamed(page, "Focus procedure timing", keyboard);
    await advance(page, "Lock procedure and clean seal", keyboard);
  } else {
    throw new Error(`No legal transit event resolution is visible: ${await page.locator("button").allTextContents()}`);
  }
}

async function runMission(page, { keyboard = false, saveResume = false, screenshots = [] } = {}) {
  await page.goto("/classic.html?seed=10&test=1&reduced=1");
  await waitForScene(page, "TitleScene");
  await capture(page, screenshots, `${keyboard ? "keyboard-" : ""}01-title`);
  await activateNamed(page, "Start new mission", keyboard);
  await waitForScene(page, "BriefingScene");
  await capture(page, screenshots, `${keyboard ? "keyboard-" : ""}02-briefing`);
  await activateNamed(page, "Begin planning", keyboard);
  await waitForScene(page, "PlanningScene");
  await capture(page, screenshots, `${keyboard ? "keyboard-" : ""}03-planning`);
  for (const name of ["Select margin first", "Select repeat cycle test", "Select volatiles instrument", "Select protected return"]) {
    await advance(page, name, keyboard);
  }
  await advance(page, "Blood commit · launch manifest", keyboard);
  await waitForScene(page, "LaunchScene");
  await capture(page, screenshots, `${keyboard ? "keyboard-" : ""}04-launch`);
  await advance(page, "Complete launch checkout", keyboard);
  await capture(page, screenshots, `${keyboard ? "keyboard-" : ""}04b-launch-tli`);
  await advance(page, "Commit translunar injection", keyboard);
  await waitForScene(page, "TransitScene");
  await capture(page, screenshots, `${keyboard ? "keyboard-" : ""}05-transit-tli`);
  await resolveTransitEvent(page, keyboard, screenshots, keyboard ? "keyboard-05a" : "05a");
  await advance(page, "Advance transit watch", keyboard);
  await resolveTransitEvent(page, keyboard, screenshots, keyboard ? "keyboard-05b" : "05b");
  await capture(page, screenshots, `${keyboard ? "keyboard-" : ""}06-transit-watch`);

  if (saveResume) {
    const savedRevision = await revision(page);
    const saveText = await page.evaluate(() => window.__LP_GAME__.saveText);
    expect(Buffer.byteLength(saveText, "utf8")).toBeLessThanOrEqual(32 * 1024);
    const envelope = JSON.parse(saveText);
    expect(envelope.seed).toBe("10");
    expect(envelope.commands.length).toBe(savedRevision);
    expect(envelope.commands.length).toBeLessThanOrEqual(160);
    await page.reload();
    await page.bringToFront();
    await waitForScene(page, "TitleScene");
    const continueButton = page.getByRole("button", { name: /Continue saved mission/ });
    await expect(continueButton).toBeEnabled();
    if (keyboard) {
      await continueButton.focus();
      await page.keyboard.press("Enter");
    } else {
      await continueButton.click();
    }
    await waitForScene(page, "TransitScene");
    expect(await revision(page)).toBe(savedRevision);
    expect(await page.evaluate(() => window.__LP_GAME__.seed)).toBe("10");
  }

  await advance(page, "Continue lunar coast", keyboard);
  await activateNamed(page, "Focus reticle on target", keyboard);
  await activateNamed(page, "Lock alignment quality", keyboard);
  await advance(page, "Capture lunar orbit", keyboard);
  await capture(page, screenshots, `${keyboard ? "keyboard-" : ""}07-lunar-approach`);
  await advance(page, "Commit to landing", keyboard);
  await waitForScene(page, "DescentScene");

  await capture(page, screenshots, `${keyboard ? "keyboard-" : ""}08-descent-target`);
  await advance(page, "Select primary landing target", keyboard);
  await activateNamed(page, "Focus throttle band", keyboard);
  await advance(page, "Balanced braking", keyboard);
  await capture(page, screenshots, `${keyboard ? "keyboard-" : ""}09-descent-braking`);
  await activateNamed(page, "Plot clear lane", keyboard);
  await advance(page, "Scan hazards", keyboard);
  await capture(page, screenshots, `${keyboard ? "keyboard-" : ""}10-descent-hazard`);
  await activateNamed(page, "Focus zero drift", keyboard);
  await advance(page, "Prioritize vertical speed", keyboard);
  await capture(page, screenshots, `${keyboard ? "keyboard-" : ""}11-descent-drift`);
  await activateNamed(page, "Focus clear-rate band", keyboard);
  await advance(page, "Reduce descent rate", keyboard);
  await capture(page, screenshots, `${keyboard ? "keyboard-" : ""}12-descent-dust`);
  await activateNamed(page, "Stabilize and focus touchdown", keyboard);
  await advance(page, "Make final correction", keyboard);
  await activateNamed(page, "Stabilize and focus touchdown", keyboard);
  await advanceId(page, "descent.commit.touchdown", keyboard);
  await waitForScene(page, "EvaScene");

  await capture(page, screenshots, `${keyboard ? "keyboard-" : ""}13-eva-start`);
  await advance(page, "Begin surface EVA", keyboard);
  for (const direction of ["east", "east", "north", "north"]) await moveEva(page, direction, keyboard);
  await capture(page, screenshots, `${keyboard ? "keyboard-" : ""}14-eva-sample`);
  await activateNamed(page, "Begin sample collection", keyboard);
  await activateNamed(page, "Focus procedure timing", keyboard);
  await advance(page, "Lock procedure and commit", keyboard);
  for (const direction of ["south", "south", "east", "east", "east", "east", "north", "north", "west", "north"]) await moveEva(page, direction, keyboard);
  await capture(page, screenshots, `${keyboard ? "keyboard-" : ""}15-eva-relay`);
  await activateNamed(page, "Begin relay deployment", keyboard);
  await activateNamed(page, "Focus procedure timing", keyboard);
  await advance(page, "Lock procedure and commit", keyboard);
  for (const direction of ["south", "east", "south", "south"]) await moveEva(page, direction, keyboard);
  await capture(page, screenshots, `${keyboard ? "keyboard-" : ""}16-eva-volatiles`);
  await activateNamed(page, "Begin volatile collection", keyboard);
  await activateNamed(page, "Focus procedure timing", keyboard);
  await advance(page, "Lock procedure and commit", keyboard);
  for (let index = 0; index < 6; index += 1) await moveEva(page, "west", keyboard);
  if (!keyboard) await capture(page, screenshots, "17-eva-return");
  await advance(page, "Complete surface return", keyboard);
  await advance(page, "Ingress and inspect seal", keyboard);
  await waitForScene(page, "AirlockScene");

  await capture(page, screenshots, `${keyboard ? "keyboard-" : ""}18-airlock`);
  await activateNamed(page, "Start clean-and-inspect procedure", keyboard);
  await activateNamed(page, "Focus inspection timing", keyboard);
  await advance(page, "Lock inspection and clean seal", keyboard);
  await activateNamed(page, "Continue to ascent and return", keyboard);
  await waitForScene(page, "ReturnScene");
  await capture(page, screenshots, `${keyboard ? "keyboard-" : ""}19-return-departure`);
  await advance(page, "Commit lunar departure", keyboard);
  await activateNamed(page, "Focus rendezvous solution", keyboard);
  await activateNamed(page, "Lock rendezvous quality", keyboard);
  await advance(page, "Commit ascent rendezvous", keyboard);
  await capture(page, screenshots, `${keyboard ? "keyboard-" : ""}20-return-rendezvous`);
  await activateNamed(page, "Focus TEI window", keyboard);
  await activateNamed(page, "Lock TEI quality", keyboard);
  await advance(page, "Commit trans-Earth injection", keyboard);
  await capture(page, screenshots, `${keyboard ? "keyboard-" : ""}21-return-tei`);
  await activateNamed(page, "Focus entry corridor", keyboard);
  await activateNamed(page, "Lock entry quality", keyboard);
  await advance(page, "Commit Earth entry", keyboard);
  await capture(page, screenshots, `${keyboard ? "keyboard-" : ""}22-return-entry`);
  await advance(page, "Recover crew and close mission", keyboard);
  await waitForScene(page, "DebriefScene");
  await capture(page, screenshots, `${keyboard ? "keyboard-" : ""}23-debrief`);
  return page.evaluate(() => ({
    ending: window.__LP_GAME__.adapter.state.ending,
    cause: window.__LP_GAME__.adapter.state.debriefCause,
    revision: window.__LP_GAME__.revision,
    historyRecords: window.__LP_GAME__.history.length,
    scores: window.__LP_GAME__.adapter.state.scores,
    seed: window.__LP_GAME__.seed,
  }));
}

test.describe("Lunar Passage Phaser mission", () => {
  test.beforeAll(async () => {
    await mkdir(screenshotDir, { recursive: true });
  });

  test("mouse/DOM path plays every scene and verifies the Blood debrief", async ({ page }) => {
    test.setTimeout(600_000);
    const started = Date.now();
    const screenshots = [];
    const externalRequests = [];
    const pageErrors = [];
    page.on("request", (request) => {
      const url = request.url();
      if (/^https?:/.test(url) && !url.startsWith("http://127.0.0.1:4173")) externalRequests.push(url);
    });
    page.on("pageerror", (error) => pageErrors.push(error.message));
    const result = await runMission(page, { keyboard: false, saveResume: false, screenshots });
    const durationMs = Date.now() - started;
    expect(result.ending).toBe("complete_success");
    expect(result.cause).toBe("full_objectives_preserved");
    expect(result.revision).toBe(56);
    expect(result.historyRecords).toBe(56);
    expect(result.seed).toBe("10");
    expect(result.scores.safety).toBeGreaterThan(0);
    expect(externalRequests).toEqual([]);
    expect(pageErrors).toEqual([]);
    await expect(page.locator(".ending-panel h2")).toHaveText("Complete success");
    const report = {
      mode: "mouse-dom",
      seed: 10,
      durationMs,
      durationSeconds: Number((durationMs / 1000).toFixed(3)),
      result,
      screenshots,
      externalRequests,
      pageErrors,
      generatedAt: new Date().toISOString(),
    };
    await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  });

  test("keyboard-only path and save/resume reach the same deterministic debrief", async ({ page }) => {
    test.setTimeout(600_000);
    const started = Date.now();
    const screenshots = [];
    const pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    const result = await runMission(page, { keyboard: true, saveResume: true, screenshots });
    const durationMs = Date.now() - started;
    expect(result.ending).toBe("complete_success");
    expect(result.cause).toBe("full_objectives_preserved");
    expect(result.revision).toBe(56);
    expect(result.historyRecords).toBe(56);
    expect(result.seed).toBe("10");
    expect(pageErrors).toEqual([]);
    await expect(page.locator(".ending-panel h2")).toHaveText("Complete success");
    const report = {
      mode: "keyboard-only-save-resume",
      seed: 10,
      durationMs,
      durationSeconds: Number((durationMs / 1000).toFixed(3)),
      result,
      screenshots,
      generatedAt: new Date().toISOString(),
    };
    await writeFile(path.join(root, "game-app/test-results/gameplay-keyboard-report.json"), `${JSON.stringify(report, null, 2)}\n`);
  });
});