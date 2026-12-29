import { createRequire } from "node:module";
import {
  activateNamed, button, capture, clickNamed, ensureScreenshotDir, missionState,
  setupState, waitForReady, waitForScene,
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
const NAV_FIRST_TRANSIT = [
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
const EVA_TO_SAMPLE = [
  ["surface.eva.begin", 0],
  ["surface.eva.move_east", 0],
  ["surface.eva.move_east", 0],
  ["surface.eva.move_north", 0],
  ["surface.eva.move_north", 0],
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

const SCENARIOS = [
  {
    name: "planning",
    actions: [["planning.profile.science_forward", 0], ["planning.pressure.accept_operating_limit", 0]],
    scene: "PlanningScene",
    check: async (page) => {
      await expect(page.locator('.wizard-step[data-active="true"]')).toContainText("Cargo");
    },
  },
  { name: "launch", actions: PLAN, scene: "LaunchScene", check: async (page) => {
    await expect(button(page, "Complete launch checkout")).toBeEnabled();
  } },
  {
    name: "transit-anomaly",
    actions: [...PLAN, ...CHECKOUT, ...TLI, ["transit.navigation.correct_now", 100], ["transit.advance_watch", 0]],
    scene: "TransitScene",
    transient: async (page) => {
      await clickNamed(page, "Start seal cleaning procedure");
      await expect(page.locator("#seal-procedure-readout")).toContainText("Procedure marker");
    },
    check: async (page) => {
      await expect(button(page, "Start seal cleaning procedure")).toBeVisible();
      await expect(page.locator("#seal-procedure-readout")).toContainText("Procedure not started");
    },
  },
  {
    name: "lunar-approach",
    actions: [...PLAN, ...CHECKOUT, ...NAV_FIRST_TRANSIT.slice(0, 5)],
    scene: "TransitScene",
    check: async (page) => {
      await expect(button(page, "Focus reticle on target")).toBeVisible();
      await expect(page.locator("#scene-actions")).toContainText("Capture lunar orbit");
    },
  },
  {
    name: "descent-hazard-beat",
    actions: [...PLAN, ...CHECKOUT, ...NAV_FIRST_TRANSIT, ["descent.target.primary", 0], ["descent.braking.balanced", 75]],
    scene: "DescentScene",
    transient: async (page) => {
      await clickNamed(page, "Plot clear lane");
      await expect(page.locator("#hazard-quality")).toContainText("clearance input 100/100");
    },
    check: async (page) => {
      await expect(page.locator("#hazard-quality")).toContainText("No control input locked");
    },
  },
  {
    name: "eva-sample",
    actions: [...PLAN, ...CHECKOUT, ...NAV_FIRST_TRANSIT, ...SAFE_DESCENT, ...EVA_TO_SAMPLE],
    scene: "EvaScene",
    transient: async (page) => {
      await clickNamed(page, "Begin sample collection");
      await expect(page.locator("#procedure-quality")).toBeVisible();
    },
    check: async (page) => {
      await expect(page.locator("#procedure-quality")).toHaveCount(0);
      await expect(button(page, "Begin sample collection")).toBeVisible();
      await expect(page.locator(".telemetry-strip")).toContainText("(3, 3)");
    },
  },
  {
    name: "airlock",
    actions: [...PLAN, ...CHECKOUT, ...NAV_FIRST_TRANSIT, ...SAFE_DESCENT, ...FULL_EVA],
    scene: "AirlockScene",
    transient: async (page) => {
      await clickNamed(page, "Start clean-and-inspect procedure");
      await expect(page.locator("#airlock-procedure-quality")).toBeVisible();
    },
    check: async (page) => {
      await expect(page.locator("#airlock-procedure-quality")).toHaveCount(0);
      await expect(button(page, "Start clean-and-inspect procedure")).toBeVisible();
    },
  },
  {
    name: "ascent-return",
    actions: [...PLAN, ...CHECKOUT, ...NAV_FIRST_TRANSIT, ...SAFE_DESCENT, ...FULL_EVA, ["airlock.clean_and_inspect", 100]],
    scene: "ReturnScene",
    check: async (page) => {
      await expect(button(page, "Commit lunar departure")).toBeEnabled();
    },
  },
  {
    name: "earth-return-tei",
    actions: [
      ...PLAN, ...CHECKOUT, ...NAV_FIRST_TRANSIT, ...SAFE_DESCENT, ...FULL_EVA,
      ["airlock.clean_and_inspect", 100], ["return.departure.commit", 0], ["return.ascent_rendezvous.commit", 100],
    ],
    scene: "ReturnScene",
    transient: async (page) => {
      await clickNamed(page, "Focus TEI window");
      await expect(page.locator("#return-quality")).toContainText("Locked solution 100/100");
    },
    check: async (page) => {
      await expect(page.locator("#return-quality")).toContainText("No solution locked");
      await expect(button(page, "Commit trans-Earth injection")).toBeVisible();
    },
  },
];

test.describe("save/resume and import integrity", () => {
  test.beforeAll(async () => {
    await ensureScreenshotDir();
  });

  for (const scenario of SCENARIOS) {
    test(`save/resume reconstructs ${scenario.name} from Blood history`, async ({ page }) => {
      test.setTimeout(120_000);
      const pageErrors = [];
      page.on("pageerror", (error) => pageErrors.push(error.message));
      await page.goto("/classic.html?seed=4&test=1&reduced=1");
      await waitForReady(page);
      const setup = await setupState(page, { seed: 4, actions: scenario.actions, scene: scenario.scene });
      expect(setup.sceneForState).toBe(scenario.scene);
      if (scenario.transient) await scenario.transient(page);

      const before = await missionState(page);
      const envelope = JSON.parse(before.saveText);
      expect(Buffer.byteLength(before.saveText, "utf8")).toBeLessThanOrEqual(32 * 1024);
      expect(envelope.seed).toBe("4");
      expect(envelope.commands.length).toBe(before.revision);
      expect(envelope.commands.length).toBeLessThanOrEqual(160);

      await page.reload();
      await page.bringToFront();
      await waitForReady(page);
      await page.getByRole("button", { name: /Continue saved mission/ }).click();
      await waitForScene(page, scenario.scene);
      const after = await missionState(page);
      expect(after.scene).toBe(scenario.scene);
      expect(after.revision).toBe(before.revision);
      expect(after.digest).toBe(before.digest);
      expect(after.legal).toEqual(before.legal);
      expect(after.history).toBe(before.history);
      await scenario.check(page);
      expect(pageErrors).toEqual([]);
      await capture(page, `save-resume-${scenario.name}`);
    });
  }

  test("invalid import during active EVA play is atomic and leaves the mission untouched", async ({ page }) => {
    await page.goto("/classic.html?seed=4&test=1&reduced=1");
    await waitForReady(page);
    await setupState(page, {
      seed: 4,
      actions: [...PLAN, ...CHECKOUT, ...NAV_FIRST_TRANSIT, ...SAFE_DESCENT, ...EVA_TO_SAMPLE],
      scene: "EvaScene",
    });
    const before = await missionState(page);
    const valid = JSON.parse(before.saveText);
    const illegalReplay = JSON.stringify({ ...valid, commands: [[33, 0]] });
    const attempts = [
      "{not valid json",
      JSON.stringify({ ...valid, unknown_field: true }),
      JSON.stringify({ ...valid, commands: [[1, 1]] }),
      illegalReplay,
      JSON.stringify({ ...valid, seed: "18446744073709551616" }),
    ];
    for (const text of attempts) {
      const result = await page.evaluate((saveText) => {
        try {
          window.__LP_GAME__.controller.importText(saveText, { apply: true });
          return { applied: true };
        } catch (error) {
          return { applied: false, code: error.code, message: error.message };
        }
      }, text);
      expect(result.applied).toBe(false);
    }
    const after = await missionState(page);
    expect(after.scene).toBe("EvaScene");
    expect(after.revision).toBe(before.revision);
    expect(after.digest).toBe(before.digest);
    expect(after.saveText).toBe(before.saveText);
    await expect(page.locator("#action-feedback")).not.toContainText("Import");
    await capture(page, "save-invalid-import-eva");
  });

  test("invalid import in the debrief UI reports an error and preserves the debrief", async ({ page }) => {
    await page.goto("/classic.html?seed=4&test=1&reduced=1");
    await waitForReady(page);
    await setupState(page, {
      seed: 4,
      actions: [["planning.profile.science_forward", 0], ["mission.abort_objective", 0]],
      scene: "DebriefScene",
    });
    const before = await missionState(page);
    await page.locator("#save-import-text").fill('{"schema_version":1,"kind":"lunar-passage.v3.save"}');
    await page.locator("#import-save-text").click();
    await expect(page.locator("#import-status")).toHaveAttribute("data-error", "true");
    await expect(page.locator("#import-status")).toContainText("Import rejected");
    const after = await missionState(page);
    expect(after.revision).toBe(before.revision);
    expect(after.digest).toBe(before.digest);
    expect(after.scene).toBe("DebriefScene");
    await expect(page.locator(".ending-panel h2")).toHaveText("Safe partial");
  });
});