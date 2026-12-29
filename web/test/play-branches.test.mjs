import { createRequire } from "node:module";
import {
  activateNamed, advance, button, capture, clickNamed, completeReturnFromAscent,
  ensureScreenshotDir, missionState, moveEva, resolveTransitEvent, revision,
  setupState, waitForReady, waitForRevision, waitForScene,
} from "../../game-app/test-support/play-helpers.mjs";

const require = createRequire(new URL("../../game-app/package.json", import.meta.url));
const { test, expect } = require("@playwright/test");

const PLAN = [
  ["planning.profile.science_forward", 0],
  ["planning.pressure.accept_operating_limit", 0],
  ["planning.cargo.volatiles_instrument", 0],
  ["planning.return_policy.extended", 0],
  ["planning.commit", 0],
];
const CHECKOUT = [["launch.checkout", 0]];
const TLI = [["transit.commit_tli", 0]];
const FIRST_EVENT = { 1: "seal", 4: "navigation", 10: "seal", 14: "seal" };

function transitActions(seed, { nav = "correct", seal = "clean" } = {}) {
  const navAction = nav === "gather" ? ["transit.navigation.gather_observation", 100]
    : nav === "free-return" ? ["transit.navigation.protect_free_return", 0]
      : ["transit.navigation.correct_now", 100];
  const sealAction = seal === "isolate" ? ["airlock.isolate", 0]
    : seal === "reserve" ? ["airlock.use_reserve_gas", 0]
      : seal === "shorten" ? ["airlock.shorten_surface_ops", 0]
        : ["airlock.clean_and_inspect", 100];
  const first = FIRST_EVENT[seed];
  if (!first) throw new Error(`Unknown first event for seed ${seed}`);
  return [
    ["transit.commit_tli", 0],
    first === "navigation" ? navAction : sealAction,
    ["transit.advance_watch", 0],
    first === "navigation" ? sealAction : navAction,
    ["transit.continue_lunar_coast", 0],
    ["approach.capture_lunar_orbit", 100],
    ["approach.commit_landing", 0],
  ];
}

const SAFE_DESCENT = [
  ["descent.target.primary", 0],
  ["descent.braking.efficient", 100],
  ["descent.hazard.divert", 0],
  ["descent.approach.vertical_priority", 100],
  ["descent.dust.reduce_rate", 100],
  ["descent.commit.touchdown", 100],
];
const HARD_DESCENT = [
  ["descent.target.primary", 0],
  ["descent.braking.efficient", 0],
  ["descent.hazard.divert", 0],
  ["descent.approach.vertical_priority", 100],
  ["descent.dust.reduce_rate", 100],
  ["descent.commit.touchdown", 50],
];
const EVA_TO_SAMPLE = [
  ["surface.eva.begin", 0],
  ["surface.eva.move_east", 0],
  ["surface.eva.move_east", 0],
  ["surface.eva.move_north", 0],
  ["surface.eva.move_north", 0],
];
const SAMPLE_TO_LANDER = [
  ["surface.eva.move_south", 0],
  ["surface.eva.move_south", 0],
  ["surface.eva.move_west", 0],
  ["surface.eva.move_west", 0],
];
const SAMPLE_TO_RELAY = [
  ["surface.eva.move_south", 0],
  ["surface.eva.move_south", 0],
  ["surface.eva.move_east", 0],
  ["surface.eva.move_east", 0],
  ["surface.eva.move_east", 0],
  ["surface.eva.move_east", 0],
  ["surface.eva.move_north", 0],
  ["surface.eva.move_north", 0],
  ["surface.eva.move_west", 0],
  ["surface.eva.move_north", 0],
];
const RELAY_TO_VOLATILES = [
  ["surface.eva.move_south", 0],
  ["surface.eva.move_east", 0],
  ["surface.eva.move_south", 0],
  ["surface.eva.move_south", 0],
];
const VOLATILES_TO_LANDER = Array.from({ length: 6 }, () => ["surface.eva.move_west", 0]);
const FULL_EVA = [
  ...EVA_TO_SAMPLE,
  ["surface.eva.collect_sample", 100],
  ...SAMPLE_TO_RELAY,
  ["surface.eva.deploy_relay", 100],
  ...RELAY_TO_VOLATILES,
  ["surface.eva.collect_volatiles", 100],
  ...VOLATILES_TO_LANDER,
  ["surface.eva.return_to_lander", 0],
  ["surface.eva.ingress", 0],
];
const LOW_RESOURCE_ROUTE = [
  ...EVA_TO_SAMPLE,
  ["surface.eva.collect_sample", 100],
  ["surface.eva.move_south", 0],
  ["surface.eva.move_south", 0],
  ["surface.eva.move_east", 0],
  ["surface.eva.move_east", 0],
  ["surface.eva.move_east", 0],
  ["surface.eva.move_east", 0],
  ["surface.eva.move_north", 0],
  ["surface.eva.move_north", 0],
  ["surface.eva.move_west", 0],
  ["surface.eva.move_north", 0],
  ["surface.eva.move_north", 0],
  ["surface.eva.move_east", 0],
  ["surface.eva.move_east", 0],
];

async function fresh(page, seed = 4) {
  await page.goto(`/classic.html?seed=${seed}&test=1&reduced=1`);
  await waitForReady(page);
}

async function expectDebrief(page, ending, cause) {
  await waitForScene(page, "DebriefScene", 30_000);
  const state = await missionState(page);
  expect(state.ending).toBe(ending);
  expect(state.cause).toBe(cause);
  await expect(page.locator(".ending-panel h2")).toHaveText({
    complete_success: "Complete success",
    qualified_success: "Qualified success",
    safe_partial: "Safe partial",
    mission_failure: "Mission failure",
  }[ending]);
  return state;
}

test.describe("alternate branches and failure paths", () => {
  test.beforeAll(async () => {
    await ensureScreenshotDir();
  });

  for (const seed of [1, 4]) {
    test(`transit event order is playable for seed ${seed} (${FIRST_EVENT[seed]} first)`, async ({ page }) => {
      test.setTimeout(180_000);
      await fresh(page, seed);
      await setupState(page, { seed, actions: [...PLAN, ...CHECKOUT, ...TLI], scene: "TransitScene" });
      const events = [];
      events.push(await page.evaluate(() => window.__LP_GAME__.adapter.state.pendingEvent));
      await resolveTransitEvent(page, { nav: "correct", seal: "clean", capture: `transit-seed${seed}-first` });
      await advance(page, "Advance transit watch");
      events.push(await page.evaluate(() => window.__LP_GAME__.adapter.state.pendingEvent));
      await resolveTransitEvent(page, { nav: "correct", seal: "clean", capture: `transit-seed${seed}-second` });
      expect(events).toEqual(seed === 1
        ? ["airlock_seal_contamination", "navigation_residual"]
        : ["navigation_residual", "airlock_seal_contamination"]);
      await advance(page, "Continue lunar coast");
      await activateNamed(page, "Focus reticle on target");
      await activateNamed(page, "Lock alignment quality");
      await advance(page, "Capture lunar orbit");
      await advance(page, "Commit to landing");
      await waitForScene(page, "DescentScene");
      expect(await page.evaluate(() => window.__LP_GAME__.adapter.state.substate)).toBe(1);
    });
  }

  for (const branch of [
    { id: "isolate", label: "Isolate airlock", outcome: 52 },
    { id: "reserve", label: "Use reserve gas", outcome: 53 },
    { id: "shorten", label: "Shorten surface operations", outcome: 54 },
  ]) {
    test(`transit seal branch: ${branch.id}`, async ({ page }) => {
      await fresh(page, 1);
      await setupState(page, { seed: 1, actions: [...PLAN, ...CHECKOUT, ...TLI], scene: "TransitScene" });
      const before = await page.evaluate(() => ({
        gas: window.__LP_GAME__.adapter.state.resources.reserveGasG,
        hardware: window.__LP_GAME__.adapter.state.resources.hardwareBp,
        science: window.__LP_GAME__.adapter.state.resources.sciencePoints,
        schedule: window.__LP_GAME__.adapter.state.resources.scheduleDays,
      }));
      await advance(page, branch.label);
      const after = await page.evaluate(() => ({
        outcome: window.__LP_GAME__.adapter.state.latestOutcomeCode,
        substate: window.__LP_GAME__.adapter.state.substate,
        gas: window.__LP_GAME__.adapter.state.resources.reserveGasG,
        hardware: window.__LP_GAME__.adapter.state.resources.hardwareBp,
        science: window.__LP_GAME__.adapter.state.resources.sciencePoints,
        schedule: window.__LP_GAME__.adapter.state.resources.scheduleDays,
      }));
      expect(after.outcome).toBe(branch.outcome);
      expect(after.substate).toBe(2);
      if (branch.id === "isolate") expect(after.hardware).toBe(before.hardware - 200);
      if (branch.id === "reserve") {
        expect(after.gas).toBe(before.gas - 3800);
        expect(after.hardware).toBe(before.hardware);
      }
      if (branch.id === "shorten") {
        expect(after.science).toBe(before.science - 300);
        expect(after.schedule).toBe(before.schedule - 2);
      }
    });
  }

  for (const landing of [
    {
      name: "safe",
      actions: SAFE_DESCENT,
      quality: "safe",
      oxygen: 8000,
      energy: 2400,
      dust: 800,
      hardware: 9400,
      crew: 9700,
    },
    {
      name: "hard",
      actions: HARD_DESCENT,
      quality: "hard",
      oxygen: 7500,
      energy: 2100,
      dust: 2500,
      hardware: 7400,
      crew: 8500,
    },
  ]) {
    test(`${landing.name} landing changes EVA starting margins and telemetry`, async ({ page }) => {
      await fresh(page, 4);
      await setupState(page, {
        seed: 4,
        actions: [...PLAN, ...CHECKOUT, ...transitActions(4), ...landing.actions],
        scene: "EvaScene",
      });
      const state = await page.evaluate(() => ({
        quality: window.__LP_GAME__.adapter.state.descent.landingQuality,
        oxygen: window.__LP_GAME__.adapter.state.resources.suitOxygenG,
        energy: window.__LP_GAME__.adapter.state.resources.suitEnergyWh,
        dust: window.__LP_GAME__.adapter.state.resources.dustPpm,
        hardware: window.__LP_GAME__.adapter.state.resources.hardwareBp,
        crew: window.__LP_GAME__.adapter.state.resources.crewBp,
      }));
      expect(state).toEqual({
        quality: landing.quality,
        oxygen: landing.oxygen,
        energy: landing.energy,
        dust: landing.dust,
        hardware: landing.hardware,
        crew: landing.crew,
      });
      await expect(page.locator(".telemetry-strip")).toContainText(`${landing.oxygen.toLocaleString("en-US")} g`);
      await advance(page, "Begin surface EVA");
      await expect(page.locator(".telemetry-strip")).toContainText("(1, 5)");
      await capture(page, `landing-${landing.name}-eva`);
    });
  }

  test("EVA minimal sample objective, failed procedure quality, and legal ingress exposure", async ({ page }) => {
    await fresh(page, 4);
    await setupState(page, {
      seed: 4,
      actions: [...PLAN, ...CHECKOUT, ...transitActions(4), ...SAFE_DESCENT, ...EVA_TO_SAMPLE],
      scene: "EvaScene",
    });
    await clickNamed(page, "Begin sample collection");
    // The reduced-motion sweep starts at 5/100, far from the target: this is a
    // deliberately poor procedure quality rather than the focus path.
    await advance(page, "Lock procedure and commit");
    const state = await page.evaluate(() => ({
      science: window.__LP_GAME__.adapter.state.resources.sciencePoints,
      hardware: window.__LP_GAME__.adapter.state.resources.hardwareBp,
      objectives: window.__LP_GAME__.adapter.state.eva.objectives,
    }));
    expect(state.science).toBe(800);
    expect(state.hardware).toBe(9350);
    expect(state.objectives & 1).toBe(1);
    for (const direction of ["south", "south", "west", "west"]) await moveEva(page, direction);
    await expect(button(page, "Complete surface return")).toBeEnabled();
    // Blood also permits direct ingress from the lander before the return
    // action; the UI must expose that legal path.
    await expect(button(page, "Ingress and inspect seal")).toBeEnabled();
    await advance(page, "Complete surface return");
    await advance(page, "Ingress and inspect seal");
    await waitForScene(page, "AirlockScene");
    await capture(page, "eva-minimal-failed-quality");
  });

  test("optional volatile outcrop and clean suit are playable with the instrument", async ({ page }) => {
    await fresh(page, 4);
    await setupState(page, {
      seed: 4,
      actions: [
        ...PLAN, ...CHECKOUT, ...transitActions(4), ...SAFE_DESCENT,
        ...EVA_TO_SAMPLE, ["surface.eva.collect_sample", 100],
        ...SAMPLE_TO_RELAY, ["surface.eva.deploy_relay", 100],
      ],
      scene: "EvaScene",
    });
    for (const direction of ["south", "east", "south", "south"]) await moveEva(page, direction);
    await expect(button(page, "Begin volatile collection")).toBeEnabled();
    await clickNamed(page, "Begin volatile collection");
    await clickNamed(page, "Focus procedure timing");
    const beforeClean = await revision(page);
    await clickNamed(page, "Lock procedure and commit");
    await waitForRevision(page, beforeClean);
    expect(await page.evaluate(() => window.__LP_GAME__.adapter.state.eva.objectives & 4)).toBe(4);
    const before = await page.evaluate(() => ({
      dust: window.__LP_GAME__.adapter.state.resources.dustPpm,
      oxygen: window.__LP_GAME__.adapter.state.resources.suitOxygenG,
      energy: window.__LP_GAME__.adapter.state.resources.suitEnergyWh,
      turns: window.__LP_GAME__.adapter.state.eva.turns,
      crew: window.__LP_GAME__.adapter.state.resources.crewBp,
    }));
    await advance(page, "Clean suit");
    const after = await page.evaluate(() => ({
      dust: window.__LP_GAME__.adapter.state.resources.dustPpm,
      oxygen: window.__LP_GAME__.adapter.state.resources.suitOxygenG,
      energy: window.__LP_GAME__.adapter.state.resources.suitEnergyWh,
      turns: window.__LP_GAME__.adapter.state.eva.turns,
      crew: window.__LP_GAME__.adapter.state.resources.crewBp,
    }));
    expect(after.dust).toBe(Math.max(0, before.dust - 1500));
    expect(after.oxygen).toBe(before.oxygen - 50);
    expect(after.energy).toBe(before.energy - 20);
    expect(after.turns).toBe(before.turns + 1);
    expect(after.crew).toBe(Math.min(10000, before.crew + 50));
    await capture(page, "eva-volatiles-clean-suit");
  });

  test("volatile outcrop is not offered without the instrument", async ({ page }) => {
    const sealKitPlan = [PLAN[0], PLAN[1], ["planning.cargo.seal_kit", 0], PLAN[3], PLAN[4]];
    await fresh(page, 4);
    await setupState(page, {
      seed: 4,
      actions: [
        ...sealKitPlan, ...CHECKOUT, ...transitActions(4), ...SAFE_DESCENT,
        ["surface.eva.begin", 0],
        ...Array.from({ length: 6 }, () => ["surface.eva.move_east", 0]),
      ],
      scene: "EvaScene",
    });
    expect(await page.evaluate(() => [window.__LP_GAME__.adapter.state.eva.x, window.__LP_GAME__.adapter.state.eva.y])).toEqual([7, 5]);
    await expect(button(page, "Begin volatile collection")).toHaveCount(0);
    expect(await page.evaluate(() => window.__LP_GAME__.adapter.isLegal("surface.eva.collect_volatiles", 0))).toBe(false);
  });

  test("low-resource EVA return protection rejects a risky step without soft-locking", async ({ page }) => {
    await fresh(page, 4);
    await setupState(page, {
      seed: 4,
      actions: [...PLAN, ...CHECKOUT, ...transitActions(4), ...HARD_DESCENT, ...LOW_RESOURCE_ROUTE],
      scene: "EvaScene",
    });
    const before = await page.evaluate(() => ({
      x: window.__LP_GAME__.adapter.state.eva.x,
      y: window.__LP_GAME__.adapter.state.eva.y,
      revision: window.__LP_GAME__.revision,
      digest: window.__LP_GAME__.digest,
      oxygen: window.__LP_GAME__.adapter.state.resources.suitOxygenG,
      energy: window.__LP_GAME__.adapter.state.resources.suitEnergyWh,
    }));
    expect(before).toMatchObject({ x: 8, y: 1, oxygen: 3450, energy: 1005 });
    await expect(page.locator(".forecast-table")).toContainText("Blood rejects this step from the current cell.");
    await expect(page.locator(".return-forecast")).toContainText("steps");
    await clickNamed(page, "↑ North");
    await page.waitForTimeout(250);
    const after = await page.evaluate(() => ({
      revision: window.__LP_GAME__.revision,
      digest: window.__LP_GAME__.digest,
      x: window.__LP_GAME__.adapter.state.eva.x,
      y: window.__LP_GAME__.adapter.state.eva.y,
    }));
    expect(after).toEqual({ revision: before.revision, digest: before.digest, x: 8, y: 1 });
    await expect(page.locator("#action-feedback")).toContainText("Not accepted");
    await capture(page, "eva-low-resource-rejected-step");
    const beforeSouth = await revision(page);
    await clickNamed(page, "↓ South");
    await waitForRevision(page, beforeSouth);
    expect(await page.evaluate(() => [window.__LP_GAME__.adapter.state.eva.x, window.__LP_GAME__.adapter.state.eva.y])).toEqual([8, 2]);
  });

  test("descent abort transitions directly to ascent and reaches a safe-abort debrief", async ({ page }) => {
    test.setTimeout(180_000);
    await fresh(page, 4);
    await setupState(page, {
      seed: 4,
      actions: [...PLAN, ...CHECKOUT, ...transitActions(4)],
      scene: "DescentScene",
    });
    await advance(page, "Abort descent");
    await waitForScene(page, "ReturnScene");
    expect(await page.evaluate(() => ({
      phase: window.__LP_GAME__.adapter.state.phase,
      returnStep: window.__LP_GAME__.adapter.state.returnStep,
      landing: window.__LP_GAME__.adapter.state.descent.landingQuality,
    }))).toEqual({ phase: "ascent", returnStep: 1, landing: "unknown" });
    await expect(button(page, "Commit ascent rendezvous")).toBeVisible();
    await capture(page, "descent-abort-ascent");
    await completeReturnFromAscent(page, { keyboard: false, quality: true });
    await expectDebrief(page, "safe_partial", "safe_abort");
  });

  test("airlock isolate branch leads to a safe-partial debrief", async ({ page }) => {
    test.setTimeout(180_000);
    await fresh(page, 4);
    await setupState(page, {
      seed: 4,
      actions: [...PLAN, ...CHECKOUT, ...transitActions(4), ...SAFE_DESCENT, ...FULL_EVA],
      scene: "AirlockScene",
    });
    await advance(page, "Isolate airlock");
    expect(await page.evaluate(() => window.__LP_GAME__.adapter.state.latestOutcomeCode)).toBe(52);
    await expect(page.locator(".consequence-panel")).toContainText("The airlock is isolated");
    await clickNamed(page, "Continue to ascent and return");
    await waitForScene(page, "ReturnScene");
    await completeReturnFromAscent(page);
    await expectDebrief(page, "safe_partial", "airlock_isolated");
  });

  test("airlock reserve-gas branch preserves the return and completes the mission", async ({ page }) => {
    test.setTimeout(180_000);
    await fresh(page, 4);
    await setupState(page, {
      seed: 4,
      actions: [...PLAN, ...CHECKOUT, ...transitActions(4), ...SAFE_DESCENT, ...FULL_EVA],
      scene: "AirlockScene",
    });
    const before = await page.evaluate(() => window.__LP_GAME__.adapter.state.resources.reserveGasG);
    await advance(page, "Use reserve gas");
    const after = await page.evaluate(() => ({
      gas: window.__LP_GAME__.adapter.state.resources.reserveGasG,
      crew: window.__LP_GAME__.adapter.state.resources.crewBp,
      outcome: window.__LP_GAME__.adapter.state.latestOutcomeCode,
    }));
    expect(after.gas).toBe(before - 3800);
    expect(after.outcome).toBe(53);
    await clickNamed(page, "Continue to ascent and return");
    await waitForScene(page, "ReturnScene");
    await completeReturnFromAscent(page);
    await expectDebrief(page, "complete_success", "full_objectives_preserved");
  });

  for (const quality of [0, 100]) {
    test(`airlock procedure quality ${quality} changes the repair outcome`, async ({ page }) => {
      await fresh(page, 14);
      await setupState(page, {
        seed: 14,
        actions: [...PLAN, ...CHECKOUT, ...transitActions(14), ...SAFE_DESCENT, ...FULL_EVA],
        scene: "AirlockScene",
      });
      await clickNamed(page, "Start clean-and-inspect procedure");
      if (quality === 100) await clickNamed(page, "Focus inspection timing");
      const before = await revision(page);
      await clickNamed(page, "Lock inspection and clean seal");
      await waitForRevision(page, before);
      const state = await page.evaluate(() => ({
        outcome: window.__LP_GAME__.adapter.state.latestOutcomeCode,
        gas: window.__LP_GAME__.adapter.state.resources.reserveGasG,
        hardware: window.__LP_GAME__.adapter.state.resources.hardwareBp,
        crew: window.__LP_GAME__.adapter.state.resources.crewBp,
      }));
      if (quality === 0) expect(state).toEqual({ outcome: 51, gas: 6000, hardware: 7700, crew: 9010 });
      else expect(state).toEqual({ outcome: 50, gas: 7500, hardware: 8500, crew: 9310 });
      await expect(page.locator(".consequence-panel")).toContainText(quality === 0 ? "measurable repair cost" : "clears the contamination path");
      await capture(page, `airlock-quality-${quality}`);
    });
  }

  test("return gate failure blocks departure and uses the safe-abort debrief", async ({ page }) => {
    await fresh(page, 4);
    await setupState(page, {
      seed: 4,
      actions: [
        ...PLAN, ...CHECKOUT, ...transitActions(4, { seal: "reserve" }), ...SAFE_DESCENT,
        ...EVA_TO_SAMPLE, ["surface.eva.collect_sample", 100], ...SAMPLE_TO_LANDER,
        ["surface.eva.return_to_lander", 0], ["surface.eva.ingress", 0],
      ],
      scene: "AirlockScene",
    });
    await advance(page, "Use reserve gas");
    await clickNamed(page, "Continue to ascent and return");
    await waitForScene(page, "ReturnScene");
    const state = await page.evaluate(() => ({
      gas: window.__LP_GAME__.adapter.state.resources.reserveGasG,
      legal: window.__LP_GAME__.adapter.legalActions().map((action) => action.id),
    }));
    expect(state.gas).toBe(2400);
    expect(state.legal).toEqual(["mission.abort_objective"]);
    await expect(page.locator(".inline-warning")).toContainText("departure gate is not satisfied");
    await expect(button(page, "Commit lunar departure")).toBeDisabled();
    await expect(button(page, "Safe abort / orbital abort")).toBeEnabled();
    await capture(page, "return-gate-failure");
    await advance(page, "Safe abort / orbital abort");
    await expectDebrief(page, "safe_partial", "safe_abort");
  });

  test("safe objective abort works from planning, launch, transit, EVA, airlock, and ascent", async ({ page }) => {
    test.setTimeout(300_000);
    const scenarios = [
      { name: "planning", actions: [["planning.profile.science_forward", 0]], scene: "PlanningScene" },
      { name: "launch", actions: PLAN, scene: "LaunchScene" },
      { name: "transit", actions: [...PLAN, ...CHECKOUT, ...TLI], scene: "TransitScene" },
      {
        name: "eva",
        actions: [...PLAN, ...CHECKOUT, ...transitActions(4), ...SAFE_DESCENT, ...EVA_TO_SAMPLE],
        scene: "EvaScene",
      },
      {
        name: "airlock",
        actions: [...PLAN, ...CHECKOUT, ...transitActions(4), ...SAFE_DESCENT, ...FULL_EVA],
        scene: "AirlockScene",
      },
      {
        name: "ascent",
        actions: [...PLAN, ...CHECKOUT, ...transitActions(4), ...SAFE_DESCENT, ...FULL_EVA, ["airlock.clean_and_inspect", 100]],
        scene: "ReturnScene",
      },
    ];
    for (const scenario of scenarios) {
      await fresh(page, 4);
      await setupState(page, { seed: 4, actions: scenario.actions, scene: scenario.scene });
      const abort = page.locator("#global-abort");
      await expect(abort, `${scenario.name} should expose global abort`).toBeVisible();
      await abort.click();
      await expect(page.locator("#confirm-dialog")).toBeVisible();
      await page.locator("#confirm-accept").click();
      await expectDebrief(page, "safe_partial", "safe_abort");
      await capture(page, `safe-abort-${scenario.name}`);
    }
  });
});