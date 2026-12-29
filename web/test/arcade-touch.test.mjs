import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { findRoute } from "../../game-app/src/game/content.js";
import { waitForArcade, waitForScene } from "./arcade-helpers.mjs";
const require = createRequire(new URL("../../game-app/package.json", import.meta.url));
const { test, expect } = require("@playwright/test");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const reviewDir = path.join(root, "build/review");

test.use({
  hasTouch: true,
  viewport: { width: 390, height: 844 },
  video: "on",
});

async function touchClient(page) {
  return page.context().newCDPSession(page);
}
async function touchStart(client, x, y) {
  await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y, id: 1 }] });
}
async function touchMove(client, x, y) {
  await client.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y, id: 1 }] });
}
async function touchEnd(client) {
  await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}
async function holdTouch(client, x, y, milliseconds) {
  await new Promise((resolve) => setTimeout(resolve, 60));
  await touchStart(client, x, y);
  await new Promise((resolve) => setTimeout(resolve, milliseconds));
  await touchEnd(client);
}
async function dragVector(client, page, dx, dy, milliseconds) {
  const base = await page.evaluate(() => {
    const scene = window.__LP_GAME__.game.scene.getScenes(true)[0];
    return { x: scene.touch.base.x, y: scene.touch.base.y };
  });
  await touchStart(client, base.x, base.y);
  await touchMove(client, base.x + dx * 45, base.y + dy * 45);
  await new Promise((resolve) => setTimeout(resolve, milliseconds));
  await touchEnd(client);
}
async function tapCanvas(client, page, x, y) {
  await page.waitForTimeout(140);
  await touchStart(client, x, y);
  await new Promise((resolve) => setTimeout(resolve, 90));
  await touchEnd(client);
}
async function buttonCenter(page, property) {
  return page.evaluate((key) => {
    const scene = window.__LP_GAME__.game.scene.getScenes(true)[0];
    const button = key === "launch" ? scene.launchButton : key === "loadout" ? scene.cards[0].button : scene.touch.actionButton;
    return { x: button.container.x, y: button.container.y };
  }, property);
}
async function moveEvaTouch(client, page, x, y) {
  for (let guard = 0; guard < 60; guard += 1) {
    const current = await page.evaluate(() => ({ x: window.__LP_GAME__.adapter.state.eva.x, y: window.__LP_GAME__.adapter.state.eva.y }));
    if (current.x === x && current.y === y) return;
    const route = findRoute(current, { x, y });
    if (!route.length) throw new Error(`No touch EVA route from ${current.x},${current.y}`);
    const step = route[0];
    const dx = Math.sign(step.x - current.x);
    const dy = Math.sign(step.y - current.y);
    const base = await page.evaluate(() => {
      const scene = window.__LP_GAME__.game.scene.getScenes(true)[0];
      return { x: scene.touch.base.x, y: scene.touch.base.y };
    });
    await touchStart(client, base.x, base.y);
    await touchMove(client, base.x + dx * 45, base.y + dy * 45);
    await page.waitForFunction((from) => {
      const eva = window.__LP_GAME__.adapter.state.eva;
      return eva.x !== from.x || eva.y !== from.y;
    }, current, { timeout: 8_000, polling: 20 });
    await touchEnd(client);
    await page.waitForTimeout(110);
  }
  throw new Error(`Touch EVA did not reach ${x},${y}`);
}
async function holdAction(client, page, milliseconds) {
  const point = await buttonCenter(page, "action");
  await holdTouch(client, point.x, point.y, milliseconds);
}
async function tapFirstChoice(client, page) {
  const point = await page.evaluate(() => {
    const scene = window.__LP_GAME__.game.scene.getScenes(true)[0];
    const rect = scene.menu.rects[0];
    return { x: rect.x, y: rect.y };
  });
  await tapCanvas(client, page, point.x, point.y);
}
async function resolveTouchTransit(client, page) {
  await page.waitForFunction(() => {
    const scene = window.__LP_GAME__.game.scene.getScenes(true)[0];
    return scene?.event?.kind === "nav" || scene?.event?.kind === "seal";
  }, null, { timeout: 15_000, polling: 80 });
  const kind = await page.evaluate(() => window.__LP_GAME__.game.scene.getScenes(true)[0].event.kind);
  if (kind === "nav") {
    await holdAction(client, page, 650);
  } else {
    for (let index = 0; index < 4; index += 1) {
      for (let attempt = 0; attempt < 14; attempt += 1) {
        const geometry = await page.evaluate((nodeIndex) => {
          const scene = window.__LP_GAME__.game.scene.getScenes(true)[0];
          const event = scene.event;
          const node = scene.sealNodePosition(nodeIndex);
          return { rx: event.reticle.x, ry: event.reticle.y, nx: node.x, ny: node.y, done: event.nodes[nodeIndex] >= 1 };
        }, index);
        if (geometry.done) break;
        const dx = geometry.nx - geometry.rx;
        const dy = geometry.ny - geometry.ry;
        if (Math.hypot(dx, dy) < 38) break;
        if (Math.abs(dx) > 16) await dragVector(client, page, Math.sign(dx), 0, Math.min(420, Math.abs(dx) / 260 * 1000 * 0.8));
        if (Math.abs(dy) > 16) await dragVector(client, page, 0, Math.sign(dy), Math.min(420, Math.abs(dy) / 220 * 1000 * 0.8));
      }
      await holdAction(client, page, 850);
      await page.waitForFunction((nodeIndex) => {
        const scene = window.__LP_GAME__.game.scene.getScenes(true)[0];
        return scene.event?.nodes?.[nodeIndex] >= 1;
      }, index, { timeout: 6_000, polling: 80 });
    }
  }
  await page.waitForFunction(() => {
    const scene = window.__LP_GAME__.game.scene.getScenes(true)[0];
    return (scene.event?.choices?.length ?? 0) > 0;
  }, null, { timeout: 8_000, polling: 80 });
  const before = await page.evaluate(() => window.__LP_GAME__.revision);
  await tapFirstChoice(client, page);
  await page.waitForFunction((previous) => window.__LP_GAME__.revision > previous, before, { timeout: 10_000, polling: 80 });
}
async function playTransitTouch(client, page) {
  await waitForScene(page, "ArcadeTransitScene");
  await dragVector(client, page, 1, -0.4, 500);
  const thrust = await page.evaluate(() => {
    const scene = window.__LP_GAME__.game.scene.getScenes(true)[0];
    return { x: scene.touch.thrustButton.container.x, y: scene.touch.thrustButton.container.y };
  });
  await holdTouch(client, thrust.x, thrust.y, 500);
  const deadline = Date.now() + 150_000;
  while (Date.now() < deadline) {
    const phase = await page.evaluate(() => window.__LP_GAME__.phase);
    if (phase === "descent" || phase === "surface_eva" || phase === "debrief") return;
    if (phase === "lunar_approach") {
      const substate = await page.evaluate(() => window.__LP_GAME__.adapter.state.substate);
      if (substate === 0) {
        await page.waitForFunction(() => window.__LP_GAME__.game.scene.getScenes(true)[0].event?.kind === "capture", null, { timeout: 15_000, polling: 100 });
        await holdAction(client, page, 650);
      }
    } else if (phase === "transit") {
      const substate = await page.evaluate(() => window.__LP_GAME__.adapter.state.substate);
      if (substate === 1) await resolveTouchTransit(client, page);
    }
    await page.waitForTimeout(400);
  }
  throw new Error("Touch transit did not reach descent");
}
async function playEvaTouch(client, page) {
  await page.waitForFunction(() => window.__LP_GAME__.phase === "surface_eva", null, { timeout: 30_000, polling: 100 });
  await waitForScene(page, "ArcadeEvaScene");
  await holdAction(client, page, 750);
  await page.waitForFunction(() => window.__LP_GAME__.adapter.state.substate === 1, null, { timeout: 10_000, polling: 80 });
  for (const [x, y] of [[3, 3], [6, 2], [7, 5]]) {
    await moveEvaTouch(client, page, x, y);
    const before = await page.evaluate(() => window.__LP_GAME__.revision);
    await holdAction(client, page, 850);
    await page.waitForFunction((revision) => window.__LP_GAME__.revision > revision, before, { timeout: 10_000, polling: 80 });
  }
  await moveEvaTouch(client, page, 1, 5);
  await holdAction(client, page, 1800);
  await page.waitForFunction(() => ["airlock_event", "ascent"].includes(window.__LP_GAME__.phase), null, { timeout: 15_000, polling: 100 });
}
async function playAirlockTouch(client, page) {
  if (await page.evaluate(() => window.__LP_GAME__.phase !== "airlock_event")) return;
  await waitForScene(page, "ArcadeAirlockScene");
  for (let index = 0; index < 4; index += 1) {
    const point = await page.evaluate((segmentIndex) => {
      const scene = window.__LP_GAME__.game.scene.getScenes(true)[0];
      const segment = scene.segments[segmentIndex];
      return { x: scene.scale.width * segment.x, y: scene.scale.height * segment.y };
    }, index);
    await holdTouch(client, point.x, point.y, 950);
    await page.waitForFunction((expected) => {
      const scene = window.__LP_GAME__.game.scene.getScenes(true)[0];
      return scene.segments?.filter((segment) => segment.clean >= 1).length >= expected;
    }, index + 1, { timeout: 8_000, polling: 80 });
  }
  await page.waitForFunction(() => window.__LP_GAME__.phase === "ascent", null, { timeout: 20_000, polling: 100 });
}
async function playReturnTouch(client, page) {
  await waitForScene(page, "ArcadeReturnScene", 30_000);
  await page.waitForFunction(() => window.__LP_GAME__.adapter.state.returnStep >= 1, null, { timeout: 30_000, polling: 100 });
  await dragVector(client, page, 1, -0.6, 900);
  await holdAction(client, page, 650);
  await page.waitForFunction(() => window.__LP_GAME__.adapter.state.returnStep >= 2, null, { timeout: 15_000, polling: 100 });
  await page.waitForFunction(() => {
    const scene = window.__LP_GAME__.game.scene.getScenes(true)[0];
    return scene.local?.marker >= 60 && scene.local?.marker <= 85;
  }, null, { timeout: 10_000, polling: 30 });
  await holdAction(client, page, 100);
  await page.waitForFunction(() => window.__LP_GAME__.adapter.state.returnStep >= 4, null, { timeout: 30_000, polling: 100 });
  await waitForScene(page, "ArcadeDebriefScene", 30_000);
}

test("touch playthrough uses the canvas joystick, buttons, and every Blood stage", async ({ page }) => {
  test.setTimeout(420_000);
  await mkdir(reviewDir, { recursive: true });
  const errors = [];
  const external = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  page.on("request", (request) => {
    const url = request.url();
    if (/^https?:/.test(url) && !url.startsWith("http://127.0.0.1:4173")) external.push(url);
  });
  await waitForArcade(page, { extra: "&touch=1" });
  const client = await touchClient(page);
  const launch = await buttonCenter(page, "launch");
  await tapCanvas(client, page, launch.x, launch.y);
  await waitForScene(page, "ArcadeLoadoutScene");
  const loadout = await buttonCenter(page, "loadout");
  await tapCanvas(client, page, loadout.x, loadout.y);
  await waitForScene(page, "ArcadeTransitScene");
  expect(await page.evaluate(() => window.__LP_GAME__.game.scene.getScenes(true)[0].touch?.enabled === true)).toBe(true);
  await playTransitTouch(client, page);
  await page.screenshot({ path: path.join(reviewDir, "arcade-touch-descent.png") });
  await page.waitForFunction(() => window.__LP_GAME__.phase === "surface_eva", null, { timeout: 90_000, polling: 100 });
  await playEvaTouch(client, page);
  await playAirlockTouch(client, page);
  await playReturnTouch(client, page);
  await page.screenshot({ path: path.join(reviewDir, "arcade-touch-debrief.png") });
  const result = await page.evaluate(() => ({
    ending: window.__LP_GAME__.adapter.state.ending,
    cause: window.__LP_GAME__.adapter.state.debriefCause,
    revision: window.__LP_GAME__.revision,
    stage: window.__LP_GAME__.stage,
  }));
  expect(result.ending).toBe("complete_success");
  expect(result.cause).toBe("full_objectives_preserved");
  expect(result.revision).toBe(55);
  expect(result.stage).toBe("debrief");
  expect(errors).toEqual([]);
  expect(external).toEqual([]);
  const video = page.video();
  await page.close();
  if (video) await video.saveAs(path.join(reviewDir, "arcade-touch.webm"));
});