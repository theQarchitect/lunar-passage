import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const root = path.resolve(here, "../..");
export const screenshotDir = path.join(root, "game-app/test-results/screenshots");

export async function ensureScreenshotDir() {
  await mkdir(screenshotDir, { recursive: true });
}

export async function waitForReady(page) {
  await page.waitForFunction(() => window.__LP_GAME__?.ready === true, null, { timeout: 30_000, polling: 100 });
}

export async function waitForScene(page, name, timeout = 25_000) {
  await page.waitForFunction((expected) => window.__LP_GAME__?.scene === expected
    && !window.__LP_GAME__.busy
    && document.querySelector("#scene-title")?.textContent?.trim().length > 0, name, { timeout, polling: 100 });
  await page.waitForTimeout(60);
}

export async function revision(page) {
  return page.evaluate(() => window.__LP_GAME__.revision);
}

export async function waitForRevision(page, previous, timeout = 15_000) {
  await page.waitForFunction((value) => window.__LP_GAME__.revision > value && !window.__LP_GAME__.busy, previous, { timeout, polling: 100 });
}

export function button(page, name) {
  return page.getByRole("button", { name, exact: typeof name === "string" });
}

export async function clickNamed(page, name) {
  // A single in-page wait/click avoids several protocol round-trips per action
  // on loaded machines while still requiring the control to be present/enabled.
  await page.waitForFunction((label) => {
    const candidate = [...document.querySelectorAll("button")].find((element) =>
      element.textContent?.trim() === label && element.getClientRects().length > 0 && !element.disabled);
    if (!candidate) return false;
    candidate.click();
    return true;
  }, name, { timeout: 15_000, polling: 100 });
}

export async function activateNamed(page, name, keyboard = false) {
  if (!keyboard) return clickNamed(page, name);
  const locator = button(page, name);
  await locator.waitFor({ state: "visible", timeout: 15_000 });
  await locator.focus();
  await page.keyboard.press("Enter");
}

export async function activateId(page, id, keyboard = false) {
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
  await locator.focus();
  await page.keyboard.press("Enter");
}

export async function advance(page, name, keyboard = false) {
  const before = await revision(page);
  await activateNamed(page, name, keyboard);
  await waitForRevision(page, before);
}

export async function advanceId(page, id, keyboard = false) {
  const before = await revision(page);
  await activateId(page, id, keyboard);
  await waitForRevision(page, before);
}

export async function capture(page, name) {
  await ensureScreenshotDir();
  const file = path.join(screenshotDir, `${name}.png`);
  await page.waitForTimeout(80);
  await page.screenshot({ path: file, fullPage: false });
  return file;
}

export async function startScene(page, sceneKey) {
  await page.evaluate((key) => {
    const active = window.__LP_GAME__.game.scene.getScenes(true)[0];
    if (!active) throw new Error("No active scene to navigate from");
    active.scene.start(key);
  }, sceneKey);
  await waitForScene(page, sceneKey);
}

export async function setupState(page, { seed = 4, actions = [], scene = null } = {}) {
  const result = await page.evaluate(({ seed: seedValue, actions: sequence }) => {
    const controller = window.__LP_GAME__.controller;
    controller.newMission(BigInt(seedValue));
    for (const [action, parameter = 0] of sequence) {
      const dispatch = controller.dispatch(action, parameter);
      if (!dispatch.accepted) {
        return {
          ok: false,
          action,
          code: dispatch.code,
          revision: controller.revision,
          legal: controller.adapter.legalActions().map((item) => item.id),
        };
      }
    }
    return {
      ok: true,
      revision: controller.revision,
      digest: controller.state.stateDigest,
      phase: controller.state.phase,
      sceneForState: controller.sceneForState,
    };
  }, { seed, actions });
  if (!result.ok) {
    throw new Error(`Scenario action rejected: ${JSON.stringify(result)}`);
  }
  if (scene) await startScene(page, scene);
  return result;
}

export async function missionState(page) {
  return page.evaluate(() => ({
    scene: window.__LP_GAME__.scene,
    sceneForState: window.__LP_GAME__.controller.sceneForState,
    phase: window.__LP_GAME__.phase,
    revision: window.__LP_GAME__.revision,
    digest: window.__LP_GAME__.digest,
    ending: window.__LP_GAME__.adapter.state.ending,
    cause: window.__LP_GAME__.adapter.state.debriefCause,
    legal: window.__LP_GAME__.adapter.legalActionCodes(),
    history: window.__LP_GAME__.history.length,
    busy: window.__LP_GAME__.busy,
    paused: window.__LP_GAME__.controller.paused,
    saveText: window.__LP_GAME__.saveText,
  }));
}

export async function moveEva(page, direction, keyboard = false) {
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

export async function resolveTransitEvent(page, { keyboard = false, nav = "correct", seal = "clean", capture: captureName = null } = {}) {
  await page.waitForTimeout(80);
  const navigation = button(page, "Correct navigation now");
  const sealButton = button(page, "Start seal cleaning procedure");
  if (await navigation.isVisible().catch(() => false)) {
    if (captureName) await capture(page, captureName);
    if (nav === "gather") {
      await activateNamed(page, "Focus reticle on target", keyboard);
      await activateNamed(page, "Lock alignment quality", keyboard);
      await advance(page, "Gather another observation", keyboard);
    } else if (nav === "free-return") {
      await advance(page, "Protect free-return corridor", keyboard);
    } else {
      await activateNamed(page, "Focus reticle on target", keyboard);
      await activateNamed(page, "Lock alignment quality", keyboard);
      await advance(page, "Correct navigation now", keyboard);
    }
    return "navigation";
  }
  if (await sealButton.isVisible().catch(() => false)) {
    if (captureName) await capture(page, captureName);
    if (seal === "isolate") {
      await advance(page, "Isolate airlock", keyboard);
    } else if (seal === "reserve") {
      await advance(page, "Use reserve gas", keyboard);
    } else if (seal === "shorten") {
      await advance(page, "Shorten surface operations", keyboard);
    } else {
      await activateNamed(page, "Start seal cleaning procedure", keyboard);
      if (seal === "focus") await activateNamed(page, "Focus procedure timing", keyboard);
      await advance(page, "Lock procedure and clean seal", keyboard);
    }
    return "seal";
  }
  throw new Error(`No transit event resolution is visible: ${await page.locator("#scene-actions button").allTextContents()}`);
}

export async function completeReturnFromAscent(page, { keyboard = false, quality = true } = {}) {
  // Starts on ReturnScene at departure (step 0) or, after a descent abort,
  // directly at ascent rendezvous (step 1).
  const departure = button(page, "Commit lunar departure");
  if (await departure.isVisible().catch(() => false)) {
    await advance(page, "Commit lunar departure", keyboard);
  }
  if (quality) await activateNamed(page, "Focus rendezvous solution", keyboard);
  await activateNamed(page, "Lock rendezvous quality", keyboard);
  await advance(page, "Commit ascent rendezvous", keyboard);
  if (quality) await activateNamed(page, "Focus TEI window", keyboard);
  await activateNamed(page, "Lock TEI quality", keyboard);
  await advance(page, "Commit trans-Earth injection", keyboard);
  if (quality) await activateNamed(page, "Focus entry corridor", keyboard);
  await activateNamed(page, "Lock entry quality", keyboard);
  await advance(page, "Commit Earth entry", keyboard);
  await advance(page, "Recover crew and close mission", keyboard);
  await waitForScene(page, "DebriefScene");
}

export async function runNoTimerMission(page, { keyboard = true } = {}) {
  await page.goto("/classic.html?seed=10&test=1&reduced=1");
  await waitForScene(page, "TitleScene");
  await page.evaluate(() => window.__LP_GAME__.controller.setSettings({ no_timer: true }));
  await activateNamed(page, "Start new mission", keyboard);
  await waitForScene(page, "BriefingScene");
  await activateNamed(page, "Begin planning", keyboard);
  await waitForScene(page, "PlanningScene");
  for (const name of ["Select margin first", "Select repeat cycle test", "Select volatiles instrument", "Select protected return"]) {
    await advance(page, name, keyboard);
  }
  await advance(page, "Blood commit · launch manifest", keyboard);
  await waitForScene(page, "LaunchScene");
  await advance(page, "Complete launch checkout", keyboard);
  await advance(page, "Commit translunar injection", keyboard);
  await waitForScene(page, "TransitScene");
  await resolveTransitEvent(page, { keyboard });
  await advance(page, "Advance transit watch", keyboard);
  await resolveTransitEvent(page, { keyboard });
  await advance(page, "Continue lunar coast", keyboard);
  await activateNamed(page, "Focus reticle on target", keyboard);
  await activateNamed(page, "Lock alignment quality", keyboard);
  await advance(page, "Capture lunar orbit", keyboard);
  await advance(page, "Commit to landing", keyboard);
  await waitForScene(page, "DescentScene");
  await advance(page, "Select primary landing target", keyboard);
  await activateNamed(page, "Focus throttle band", keyboard);
  await advance(page, "Balanced braking", keyboard);
  await activateNamed(page, "Plot clear lane", keyboard);
  await advance(page, "Scan hazards", keyboard);
  await activateNamed(page, "Focus zero drift", keyboard);
  await advance(page, "Prioritize vertical speed", keyboard);
  await activateNamed(page, "Focus clear-rate band", keyboard);
  await advance(page, "Reduce descent rate", keyboard);
  await activateNamed(page, "Stabilize and focus touchdown", keyboard);
  await advance(page, "Make final correction", keyboard);
  await activateNamed(page, "Stabilize and focus touchdown", keyboard);
  await advanceId(page, "descent.commit.touchdown", keyboard);
  await waitForScene(page, "EvaScene");
  await advance(page, "Begin surface EVA", keyboard);
  for (const direction of ["east", "east", "north", "north"]) await moveEva(page, direction, keyboard);
  await activateNamed(page, "Begin sample collection", keyboard);
  await activateNamed(page, "Focus procedure timing", keyboard);
  await advance(page, "Lock procedure and commit", keyboard);
  for (const direction of ["south", "south", "east", "east", "east", "east", "north", "north", "west", "north"]) await moveEva(page, direction, keyboard);
  await activateNamed(page, "Begin relay deployment", keyboard);
  await activateNamed(page, "Focus procedure timing", keyboard);
  await advance(page, "Lock procedure and commit", keyboard);
  for (const direction of ["south", "east", "south", "south"]) await moveEva(page, direction, keyboard);
  await activateNamed(page, "Begin volatile collection", keyboard);
  await activateNamed(page, "Focus procedure timing", keyboard);
  await advance(page, "Lock procedure and commit", keyboard);
  for (let index = 0; index < 6; index += 1) await moveEva(page, "west", keyboard);
  await advance(page, "Complete surface return", keyboard);
  await advance(page, "Ingress and inspect seal", keyboard);
  await waitForScene(page, "AirlockScene");
  await activateNamed(page, "Start clean-and-inspect procedure", keyboard);
  await activateNamed(page, "Focus inspection timing", keyboard);
  await advance(page, "Lock inspection and clean seal", keyboard);
  await activateNamed(page, "Continue to ascent and return", keyboard);
  await waitForScene(page, "ReturnScene");
  await completeReturnFromAscent(page, { keyboard, quality: true });
  return page.evaluate(() => ({
    ending: window.__LP_GAME__.adapter.state.ending,
    cause: window.__LP_GAME__.adapter.state.debriefCause,
    revision: window.__LP_GAME__.revision,
    historyRecords: window.__LP_GAME__.history.length,
    noTimer: window.__LP_GAME__.settings.no_timer,
    reducedMotion: window.__LP_GAME__.settings.reduced_motion,
    testMode: window.__LP_GAME__.settings.test_mode,
  }));
}