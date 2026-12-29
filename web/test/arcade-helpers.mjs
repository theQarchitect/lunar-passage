import { findRoute } from "../../game-app/src/game/content.js";

export const ARCADE_QUERY = "seed=10&test=1&reduced=1";

export async function waitForArcade(page, { seed = 10, extra = "" } = {}) {
  await page.goto(`/?seed=${seed}&test=1&reduced=1${extra}`);
  await page.waitForFunction(() => window.__LP_GAME__?.ready === true, null, { timeout: 30_000, polling: 100 });
  await page.waitForFunction(() => window.__LP_GAME__.arcade === true && window.__LP_GAME__.scene === "ArcadeTitleScene", null, { timeout: 15_000, polling: 100 });
}
export async function waitForScene(page, name, timeout = 30_000) {
  await page.waitForFunction((expected) => window.__LP_GAME__?.scene === expected, name, { timeout, polling: 100 });
}
export async function waitForPhase(page, phase, timeout = 30_000) {
  await page.waitForFunction((expected) => window.__LP_GAME__?.phase === expected, phase, { timeout, polling: 100 });
}
export async function holdKey(page, key, milliseconds) {
  await page.keyboard.down(key);
  await page.waitForTimeout(milliseconds);
  await page.keyboard.up(key);
}
export async function tap(page, key) {
  await page.keyboard.press(key);
}
export async function launchToLoadout(page) {
  await tap(page, "Enter");
  await waitForScene(page, "ArcadeLoadoutScene");
}
export async function chooseLoadout(page, key = "1") {
  await tap(page, key);
  await waitForScene(page, "ArcadeTransitScene");
  await page.waitForFunction(() => window.__LP_GAME__.revision === 5, null, { timeout: 10_000, polling: 100 });
}
async function activeScene(page) {
  return page.evaluate(() => {
    const scene = window.__LP_GAME__.game.scene.getScenes(true)[0];
    if (!scene) return null;
    return {
      key: scene.scene.key,
      eventKind: scene.event?.kind ?? null,
      eventLocked: Boolean(scene.event?.locked),
      choices: scene.event?.choices?.length ?? 0,
      nodes: scene.event?.nodes ? [...scene.event.nodes] : null,
    };
  });
}
export async function cleanSealNodes(page) {
  for (let index = 0; index < 4; index += 1) {
    for (let attempt = 0; attempt < 14; attempt += 1) {
      const geometry = await page.evaluate((nodeIndex) => {
        const scene = window.__LP_GAME__.game.scene.getScenes(true)[0];
        const event = scene.event;
        const node = scene.sealNodePosition(nodeIndex);
        return {
          rx: event.reticle.x, ry: event.reticle.y, nx: node.x, ny: node.y,
          done: event.nodes[nodeIndex] >= 1,
        };
      }, index);
      if (geometry.done) break;
      const dx = geometry.nx - geometry.rx;
      const dy = geometry.ny - geometry.ry;
      if (Math.hypot(dx, dy) < 38) break;
      if (Math.abs(dx) > 16) await holdKey(page, dx > 0 ? "ArrowRight" : "ArrowLeft", Math.min(420, Math.abs(dx) / 260 * 1000 * 0.8));
      if (Math.abs(dy) > 16) await holdKey(page, dy > 0 ? "ArrowDown" : "ArrowUp", Math.min(420, Math.abs(dy) / 220 * 1000 * 0.8));
    }
    await holdKey(page, "e", 850);
    await page.waitForFunction((nodeIndex) => {
      const scene = window.__LP_GAME__.game.scene.getScenes(true)[0];
      return scene.event?.nodes?.[nodeIndex] >= 1;
    }, index, { timeout: 6_000, polling: 80 });
  }
  await page.waitForFunction(() => {
    const scene = window.__LP_GAME__.game.scene.getScenes(true)[0];
    return (scene.event?.choices?.length ?? 0) > 0;
  }, null, { timeout: 8_000, polling: 80 });
}
export async function resolveTransitEvent(page) {
  await page.waitForFunction(() => {
    const scene = window.__LP_GAME__.game.scene.getScenes(true)[0];
    return scene?.event?.kind === "nav" || scene?.event?.kind === "seal";
  }, null, { timeout: 12_000, polling: 80 });
  const info = await page.evaluate(() => ({
    event: window.__LP_GAME__.adapter.state.pendingEvent,
    substate: window.__LP_GAME__.adapter.state.substate,
  }));
  if (info.substate !== 1) return;
  const kind = await page.evaluate(() => window.__LP_GAME__.game.scene.getScenes(true)[0]?.event?.kind ?? null);
  if (kind === "nav" || info.event === "navigation_residual") {
    await holdKey(page, "e", 550);
    await page.waitForFunction(() => {
      const scene = window.__LP_GAME__.game.scene.getScenes(true)[0];
      return (scene.event?.choices?.length ?? 0) > 0;
    }, null, { timeout: 6_000, polling: 80 });
  } else {
    await cleanSealNodes(page);
  }
  const before = await page.evaluate(() => window.__LP_GAME__.revision);
  await tap(page, "1");
  await page.waitForFunction((previous) => window.__LP_GAME__.revision > previous, before, { timeout: 10_000, polling: 80 });
}
export async function playTransit(page) {
  await waitForScene(page, "ArcadeTransitScene");
  const deadline = Date.now() + 150_000;
  while (Date.now() < deadline) {
    const phase = await page.evaluate(() => window.__LP_GAME__.phase);
    if (phase === "descent" || phase === "surface_eva" || phase === "debrief") return;
    if (phase === "lunar_approach") {
      const substate = await page.evaluate(() => window.__LP_GAME__.adapter.state.substate);
      if (substate === 0) {
        await page.waitForFunction(() => {
          const scene = window.__LP_GAME__.game.scene.getScenes(true)[0];
          return scene.event?.kind === "capture";
        }, null, { timeout: 15_000, polling: 100 });
        await holdKey(page, "e", 650);
      }
    } else if (phase === "transit") {
      const substate = await page.evaluate(() => window.__LP_GAME__.adapter.state.substate);
      if (substate === 1) await resolveTransitEvent(page);
    }
    await page.waitForTimeout(400);
  }
  await waitForPhase(page, "descent", 30_000);
}
export async function playDescent(page) {
  await waitForPhase(page, "descent", 30_000);
  await waitForPhase(page, "surface_eva", 90_000);
}
export async function moveEvaTo(page, x, y) {
  for (let guard = 0; guard < 60; guard += 1) {
    const current = await page.evaluate(() => ({ x: window.__LP_GAME__.adapter.state.eva.x, y: window.__LP_GAME__.adapter.state.eva.y }));
    if (current.x === x && current.y === y) return;
    const route = findRoute(current, { x, y });
    if (!route.length) throw new Error(`No EVA route from ${current.x},${current.y} to ${x},${y}`);
    const step = route[0];
    const dx = step.x - current.x;
    const dy = step.y - current.y;
    const key = dx === 1 ? "ArrowRight" : dx === -1 ? "ArrowLeft" : dy === 1 ? "ArrowDown" : "ArrowUp";
    await page.keyboard.down(key);
    try {
      await page.waitForFunction((from) => {
        const eva = window.__LP_GAME__.adapter.state.eva;
        return eva.x !== from.x || eva.y !== from.y;
      }, current, { timeout: 8_000, polling: 20 });
    } finally {
      await page.keyboard.up(key);
    }
    await page.waitForTimeout(110);
  }
  throw new Error(`EVA move did not reach ${x},${y}`);
}
export async function evaProcedure(page) {
  const before = await page.evaluate(() => window.__LP_GAME__.revision);
  await holdKey(page, "e", 850);
  await page.waitForFunction((revision) => window.__LP_GAME__.revision > revision, before, { timeout: 10_000, polling: 80 });
}
export async function playEva(page) {
  await waitForPhase(page, "surface_eva", 30_000);
  await waitForScene(page, "ArcadeEvaScene");
  await holdKey(page, "e", 750);
  await page.waitForFunction(() => window.__LP_GAME__.adapter.state.substate === 1, null, { timeout: 10_000, polling: 80 });
  await moveEvaTo(page, 3, 3);
  await evaProcedure(page);
  await moveEvaTo(page, 6, 2);
  await evaProcedure(page);
  await moveEvaTo(page, 7, 5);
  await evaProcedure(page);
  await moveEvaTo(page, 1, 5);
  await holdKey(page, "e", 1800);
  await page.waitForFunction(() => ["airlock_event", "ascent"].includes(window.__LP_GAME__.phase), null, { timeout: 15_000, polling: 100 });
}
export async function playAirlock(page) {
  if (await page.evaluate(() => window.__LP_GAME__.phase !== "airlock_event")) return;
  await waitForScene(page, "ArcadeAirlockScene");
  for (let index = 1; index <= 4; index += 1) {
    await tap(page, String(index));
    await holdKey(page, "e", 900);
    await page.waitForFunction((expected) => {
      const scene = window.__LP_GAME__.game.scene.getScenes(true)[0];
      return scene.segments?.filter((segment) => segment.clean >= 1).length >= expected;
    }, index, { timeout: 8_000, polling: 80 });
  }
  await waitForPhase(page, "ascent", 20_000);
}
export async function playReturn(page) {
  await waitForScene(page, "ArcadeReturnScene", 30_000);
  await page.waitForFunction(() => window.__LP_GAME__.adapter.state.returnStep >= 1, null, { timeout: 30_000, polling: 100 });
  // Rendezvous: steer toward the target and lock.
  await holdKey(page, "ArrowRight", 900);
  await holdKey(page, "ArrowUp", 650);
  await holdKey(page, "e", 550);
  await page.waitForFunction(() => window.__LP_GAME__.adapter.state.returnStep >= 2, null, { timeout: 15_000, polling: 100 });
  // TEI: burn inside the visible window.
  await page.waitForFunction(() => {
    const scene = window.__LP_GAME__.game.scene.getScenes(true)[0];
    return scene.local?.marker >= 60 && scene.local?.marker <= 85;
  }, null, { timeout: 10_000, polling: 30 });
  await tap(page, "Space");
  await page.waitForFunction(() => window.__LP_GAME__.adapter.state.returnStep >= 3, null, { timeout: 15_000, polling: 100 });
  await page.waitForFunction(() => window.__LP_GAME__.adapter.state.returnStep >= 4, null, { timeout: 20_000, polling: 100 });
  await waitForScene(page, "ArcadeDebriefScene", 30_000);
}
export async function playFullArcade(page, { seed = 10, loadout = "1" } = {}) {
  await waitForArcade(page, { seed });
  await launchToLoadout(page);
  await chooseLoadout(page, loadout);
  await playTransit(page);
  await playDescent(page);
  await playEva(page);
  await playAirlock(page);
  await playReturn(page);
  return page.evaluate(() => ({
    ending: window.__LP_GAME__.adapter.state.ending,
    cause: window.__LP_GAME__.adapter.state.debriefCause,
    revision: window.__LP_GAME__.revision,
    seed: window.__LP_GAME__.seed,
    history: window.__LP_GAME__.history.length,
    scores: window.__LP_GAME__.adapter.state.scores,
    stage: window.__LP_GAME__.stage,
    arcade: window.__LP_GAME__.arcade,
  }));
}