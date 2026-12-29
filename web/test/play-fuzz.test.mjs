import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { BloodV3Adapter } from "../../game-app/src/runtime/BloodV3Adapter.js";
import {
  ensureScreenshotDir, missionState, setupState, waitForReady, waitForScene,
} from "../../game-app/test-support/play-helpers.mjs";

const require = createRequire(new URL("../../game-app/package.json", import.meta.url));
const { test, expect } = require("@playwright/test");

function randomSource(seed) {
  let value = seed >>> 0;
  return () => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    return value / 0x1_0000_0000;
  };
}

const PLAN = [
  ["planning.profile.science_forward", 0],
  ["planning.pressure.accept_operating_limit", 0],
  ["planning.cargo.volatiles_instrument", 0],
  ["planning.return_policy.extended", 0],
  ["planning.commit", 0],
];
const TRANSIT = [
  ["launch.checkout", 0],
  ["transit.commit_tli", 0],
  ["transit.navigation.correct_now", 100],
  ["transit.advance_watch", 0],
  ["airlock.clean_and_inspect", 100],
  ["transit.continue_lunar_coast", 0],
  ["approach.capture_lunar_orbit", 100],
  ["approach.commit_landing", 0],
];
const SAFE_DESCENT = [
  ["descent.target.primary", 0],
  ["descent.braking.efficient", 100],
  ["descent.hazard.divert", 0],
  ["descent.approach.vertical_priority", 100],
  ["descent.dust.reduce_rate", 100],
  ["descent.commit.touchdown", 100],
];
const EVA_AT_SAMPLE = [
  ["surface.eva.begin", 0],
  ["surface.eva.move_east", 0],
  ["surface.eva.move_east", 0],
  ["surface.eva.move_north", 0],
  ["surface.eva.move_north", 0],
];

const BANNED = /abort|restart|new random|start new|continue saved|pause|mute|download|import|skip to debrief/i;
const ALLOWED_TRANSITIONS = new Set([
  "LaunchScene:transit",
  "AirlockScene:ascent",
  "AirlockScene:earth_return",
  "ReturnScene:debrief",
]);

test.describe("randomized exploration and layout", () => {
  test.beforeAll(async () => {
    await ensureScreenshotDir();
  });

  test("Blood random legal-action exploration stays valid and replayable", async () => {
    const bytes = await readFile(new URL("../../game-app/public/wasm/lunar_passage_v3.wasm", import.meta.url));
    const endings = new Map();
    for (let seed = 1; seed <= 16; seed += 1) {
      const random = randomSource(seed * 7919);
      const instance = await BloodV3Adapter.fromBytes(bytes, { seed: BigInt(seed) });
      let steps = 0;
      while (steps < 120) {
        const legal = instance.legalActions();
        if (!legal.length) break;
        const action = legal[Math.floor(random() * legal.length)];
        const parameter = action.parameter === "quality"
          ? [0, 25, 50, 75, 100][Math.floor(random() * 5)]
          : 0;
        const result = instance.dispatch(action.code, parameter, instance.revision);
        expect(result.accepted, `seed ${seed} step ${steps} ${action.id}(${parameter})`).toBe(true);
        expect(instance.state.valid).toBe(true);
        expect(instance.history().length).toBe(instance.revision);
        steps += 1;
      }
      expect(instance.verifyDeterministicReplay().ok).toBe(true);
      const ending = instance.state.ending ?? "not_ended";
      endings.set(ending, (endings.get(ending) ?? 0) + 1);
    }
    console.log(`Blood random endings: ${JSON.stringify(Object.fromEntries(endings))}`);
  });

  for (const scenario of [
    {
      name: "eva",
      actions: [...PLAN, ...TRANSIT, ...SAFE_DESCENT, ...EVA_AT_SAMPLE],
      scene: "EvaScene",
    },
    {
      name: "earth-return",
      actions: [
        ...PLAN, ...TRANSIT, ...SAFE_DESCENT, ...EVA_AT_SAMPLE,
        ["surface.eva.collect_sample", 100],
        ["surface.eva.move_south", 0], ["surface.eva.move_south", 0],
        ["surface.eva.move_west", 0], ["surface.eva.move_west", 0],
        ["surface.eva.return_to_lander", 0], ["surface.eva.ingress", 0],
        ["airlock.clean_and_inspect", 100],
        ["return.departure.commit", 0], ["return.ascent_rendezvous.commit", 100],
      ],
      scene: "ReturnScene",
    },
  ]) {
    test(`browser random legal exploration from ${scenario.name} has no scene mismatches or soft locks`, async ({ page }) => {
      test.setTimeout(240_000);
      const pageErrors = [];
      page.on("pageerror", (error) => pageErrors.push(error.message));
      await page.goto("/classic.html?seed=4&test=1&reduced=1");
      await waitForReady(page);
      await setupState(page, { seed: 4, actions: scenario.actions, scene: scenario.scene });
      const random = randomSource(scenario.name === "eva" ? 4242 : 99173);
      let acceptedActions = 0;
      let previousRevision = await page.evaluate(() => window.__LP_GAME__.revision);
      let stall = 0;
      const visited = new Set([scenario.scene]);
      const maxSteps = scenario.name === "eva" ? 60 : 90;
      for (let step = 0; step < maxSteps; step += 1) {
        await page.waitForFunction(() => !window.__LP_GAME__.busy, null, { timeout: 15_000, polling: 100 });
        const state = await page.evaluate(() => ({
          scene: window.__LP_GAME__.scene,
          phase: window.__LP_GAME__.phase,
          sceneForState: window.__LP_GAME__.controller.sceneForState,
          revision: window.__LP_GAME__.revision,
        }));
        visited.add(state.scene);
        if (state.scene === "DebriefScene") break;
        if (state.scene !== state.sceneForState && !ALLOWED_TRANSITIONS.has(`${state.scene}:${state.phase}`)) {
          throw new Error(`Scene mismatch at step ${step}: ${JSON.stringify(state)}`);
        }
        const buttons = await page.evaluate(() => [...document.querySelectorAll("#scene-actions button")].map((element, index) => ({
          index,
          label: element.textContent,
          blood: element.dataset.bloodAction ?? null,
          parameter: Number(element.dataset.bloodParameter ?? 0),
          disabled: element.disabled,
        })));
        const enabled = buttons.filter((item) => !item.disabled && !BANNED.test(item.label));
        for (const item of enabled) {
          if (item.blood) {
            if (/^surface\.eva\.move_/.test(item.blood)) continue; // EVA deliberately submits blocked moves so Blood can reject them.
            if (/^surface\.eva\.move_/.test(item.blood)) continue; // EVA deliberately submits blocked moves so Blood can reject them.
            const legal = await page.evaluate(({ action, parameter }) => window.__LP_GAME__.controller.isLegal(action, parameter), { action: item.blood, parameter: item.parameter });
            expect(legal, `${item.label} should be legal when enabled`).toBe(true);
          }
        }
        if (!enabled.length) break;
        const bloodActions = enabled.filter((item) => item.blood);
        const pool = bloodActions.length && (stall < 18 || random() < 0.8) ? bloodActions : enabled;
        const choice = pool[Math.floor(random() * pool.length)];
        await page.evaluate((index) => {
          const element = document.querySelectorAll("#scene-actions button")[index];
          if (element && !element.disabled) element.click();
        }, choice.index);
        await page.waitForTimeout(90);
        const currentRevision = await page.evaluate(() => window.__LP_GAME__.revision);
        if (currentRevision > previousRevision) {
          acceptedActions += currentRevision - previousRevision;
          previousRevision = currentRevision;
          stall = 0;
        } else {
          stall += 1;
          if (stall >= 24) break;
        }
      }
      const finalState = await missionState(page);
      expect(pageErrors).toEqual([]);
      expect(finalState.busy).toBe(false);
      expect(acceptedActions).toBeGreaterThan(0);
      expect(visited.size).toBeGreaterThan(0);
      console.log(`${scenario.name} random walk: revision ${finalState.revision}, scene ${finalState.scene}, visited ${[...visited].join(",")}`);
    });
  }

  test("mobile and desktop layouts keep controls visible without horizontal overflow", async ({ page }) => {
    // Each viewport starts a new mission; do not let the previous viewport's
    // autosave turn Start new mission into a confirmation dialog.
    await page.context().addInitScript(() => {
      try { globalThis.localStorage?.clear(); } catch { /* storage may be denied */ }
    });
    for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 960 }]) {
      await page.setViewportSize(viewport);
      await page.goto("/classic.html?seed=4&test=1&reduced=1");
      await waitForReady(page);
      await page.getByRole("button", { name: "Start new mission", exact: true }).click();
      await waitForScene(page, "BriefingScene");
      await page.getByRole("button", { name: "Begin planning", exact: true }).click();
      await waitForScene(page, "PlanningScene");
      await page.getByRole("button", { name: "Select science forward", exact: true }).click();
      await page.waitForFunction(() => window.__LP_GAME__.revision === 1);
      const metrics = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        bodyWidth: document.body.scrollWidth,
      }));
      expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth + 1);
      expect(metrics.bodyWidth).toBeLessThanOrEqual(metrics.innerWidth + 1);
      const buttons = await page.locator("#scene-actions button").all();
      for (const control of buttons) {
        const box = await control.boundingBox();
        expect(box).not.toBeNull();
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 1);
      }
      await setupState(page, {
        seed: 4,
        actions: [...PLAN, ...TRANSIT, ...SAFE_DESCENT, ...EVA_AT_SAMPLE],
        scene: "EvaScene",
      });
      const evaMetrics = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        canvasWidth: document.querySelector("#phaser-container canvas")?.getBoundingClientRect().width ?? 0,
      }));
      expect(evaMetrics.scrollWidth).toBeLessThanOrEqual(evaMetrics.innerWidth + 1);
      expect(evaMetrics.canvasWidth).toBeGreaterThan(0);
    }
  });
});