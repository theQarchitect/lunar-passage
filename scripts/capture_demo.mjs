// Dependency-free Chrome DevTools Protocol capture for a locally served demo.
import { mkdir, writeFile } from "node:fs/promises";

const cdpUrl = process.env.CDP_URL ?? "http://127.0.0.1:9222";
const demoUrl = process.env.DEMO_URL ?? "http://127.0.0.1:8000/web/demo/";
const output = process.env.DEMO_CAPTURE_DIR ?? ".preview-demo";
await mkdir(output, { recursive: true });

const targets = await (await fetch(`${cdpUrl}/json`)).json();
const target = targets.find((item) => item.type === "page") ?? targets[0];
if (!target?.webSocketDebuggerUrl) throw new Error("No Chrome page target is available.");
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  socket.addEventListener("open", resolve, { once: true });
  socket.addEventListener("error", reject, { once: true });
});
let id = 0;
const pending = new Map();
socket.addEventListener("message", ({ data }) => {
  const message = JSON.parse(data);
  const request = pending.get(message.id);
  if (!request) return;
  pending.delete(message.id);
  message.error ? request.reject(new Error(JSON.stringify(message.error))) : request.resolve(message.result);
});
function call(method, params = {}) {
  const requestId = ++id;
  socket.send(JSON.stringify({ id: requestId, method, params }));
  return new Promise((resolve, reject) => pending.set(requestId, { resolve, reject }));
}
const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));
async function evaluate(expression) {
  const result = await call("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
  return result.result.value;
}
async function screenshot(name) {
  const result = await call("Page.captureScreenshot", { format: "png", fromSurface: true, captureBeyondViewport: false });
  await writeFile(`${output}/${name}.png`, Buffer.from(result.data, "base64"));
}
async function metrics() {
  return evaluate(`(() => {
    const buttons = [...document.querySelectorAll('button:not([hidden]), .file-button')].filter((node) => node.getClientRects().length);
    const unexpectedClipped = [...document.querySelectorAll('main *')].filter((node) => {
      if (node.closest('.mission-map__table-wrap')) return false;
      const rect = node.getBoundingClientRect();
      return rect.width > 0 && (rect.right > document.documentElement.clientWidth + 1 || rect.left < -1);
    }).slice(0, 12).map((node) => node.id || node.className || node.tagName);
    const margin = (id) => ({ value: document.querySelector('#margin-' + id)?.textContent, meta: document.querySelector('#margin-' + id + '-meta')?.textContent });
    return {
      phase: document.querySelector('#phase-stamp')?.textContent,
      revision: document.querySelector('#revision')?.textContent,
      ending: document.querySelector('#ending-class')?.textContent,
      endingKind: document.querySelector('#ending-kind')?.textContent,
      endingColor: document.querySelector('#ending-class') ? getComputedStyle(document.querySelector('#ending-class')).color : null,
      viewport: [innerWidth, innerHeight],
      visualViewport: visualViewport ? [visualViewport.width, visualViewport.height, visualViewport.scale] : null,
      pageOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      minTargetHeight: Math.min(...buttons.map((node) => node.getBoundingClientRect().height)),
      unexpectedClipped,
      planningStatus: document.querySelector('#planning-status-title')?.textContent,
      currentTask: document.querySelector('#current-task-title')?.textContent,
      nextTask: document.querySelector('#next-task')?.textContent,
      margins: [margin('gas'), margin('propellant'), margin('hardware'), margin('science')],
      feedback: document.querySelector('#latest-action-feedback')?.textContent,
      feedbackCount: document.querySelector('#feedback-count')?.textContent,
      activeElement: document.activeElement?.id || document.activeElement?.dataset?.actionId || document.activeElement?.tagName,
      debriefRows: document.querySelectorAll('#debrief-margin-rows tr').length,
      causalSteps: document.querySelectorAll('#causal-chain li').length,
      mapWaypoint: document.querySelector('#mission-map')?.dataset.currentWaypointId,
      externalResources: performance.getEntriesByType('resource').map((entry) => entry.name).filter((url) => !url.startsWith(location.origin)),
      consoleBoot: document.querySelector('#boot-status')?.textContent,
    };
  })()`);
}
async function waitReady() {
  for (let count = 0; count < 60; count += 1) {
    if (await evaluate(`!document.querySelector('#main-content')?.hidden`)) return;
    await sleep(100);
  }
  throw new Error("Demo did not become ready.");
}
async function resetRun(seed = "42") {
  await call("Page.navigate", { url: demoUrl });
  await sleep(200);
  await evaluate(`localStorage.removeItem('lunar-passage.demo.save.v1'); true`);
  await call("Page.navigate", { url: `${demoUrl}?capture=${Date.now()}` });
  await sleep(250);
  await waitReady();
  if (seed !== "2026") {
    await evaluate(`(() => { const input = document.querySelector('#seed-input'); if (!input) throw new Error('Seed input unavailable'); input.value = ${JSON.stringify(seed)}; input.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    await sleep(80);
  }
}
async function click(selector) {
  const clicked = await evaluate(`(() => { const node = document.querySelector(${JSON.stringify(selector)}); if (!node || node.disabled) return false; node.click(); return true; })()`);
  if (!clicked) throw new Error(`Could not click ${selector}`);
  await sleep(80);
}
const clickAction = (actionId) => click(`[data-action-id="${actionId}"]`);
const plans = Object.freeze({
  protected: ["planning.profile.margin_first", "planning.pressure.repeat_cycle_test", "planning.cargo.seal_kit"],
  exposed: ["planning.profile.margin_first", "planning.pressure.accept_operating_limit", "planning.cargo.volatiles_instrument"],
  qualified: ["planning.profile.science_forward", "planning.pressure.accept_operating_limit", "planning.cargo.volatiles_instrument"],
});
async function selectPlan(plan) { for (const actionId of plan) await clickAction(actionId); }
async function reachEvent(plan) {
  await selectPlan(plan);
  await click("#commit-plan");
  await clickAction("transit.advance_watch");
}
async function completeRun() {
  await clickAction("event.navigation.protect_free_return");
  await clickAction("transit.advance_watch");
  await clickAction("event.seal.use_reserve_gas");
  await click("#skip-route");
}
async function qualifiedRun() {
  await clickAction("event.seal.use_reserve_gas");
  await clickAction("transit.advance_watch");
  await clickAction("event.navigation.correct_now");
  await click("#skip-route");
}
async function scrollTo(selector) {
  await evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'start', behavior:'instant'}); true`);
  await sleep(80);
}
async function captureState(name, selector) {
  await scrollTo(selector);
  await screenshot(name);
  return metrics();
}

await call("Page.enable");
await call("Runtime.enable");
const report = {};
for (const view of [
  { name: "desktop-1440x900", width: 1440, height: 900, scale: 1, mobile: false },
  { name: "mobile-390x844", width: 390, height: 844, scale: 1, mobile: true },
  { name: "zoom200-reflow", width: 720, height: 450, scale: 2, mobile: false },
]) {
  await call("Emulation.setDeviceMetricsOverride", { width: view.width, height: view.height, deviceScaleFactor: view.scale, mobile: view.mobile, screenWidth: view.width, screenHeight: view.height });
  await call("Emulation.setEmulatedMedia", { media: "", features: [] });
  await resetRun();
  const planning = await captureState(`${view.name}-planning`, "#mission-actions-title");
  await selectPlan(plans.protected);
  const planningReady = await captureState(`${view.name}-planning-ready`, "#mission-actions-title");

  await resetRun();
  await reachEvent(plans.protected);
  const eventNavigation = await captureState(`${view.name}-event-navigation`, "#mission-actions-title");

  await resetRun();
  await reachEvent(plans.exposed);
  const eventSeal = await captureState(`${view.name}-event-seal`, "#mission-actions-title");

  await resetRun();
  await reachEvent(plans.protected);
  await completeRun();
  const endingComplete = await captureState(`${view.name}-ending-complete`, "#debrief");

  await resetRun();
  await reachEvent(plans.qualified);
  await qualifiedRun();
  const endingQualified = await captureState(`${view.name}-ending-qualified`, "#debrief");

  await resetRun("2026");
  await reachEvent(plans.protected);
  await evaluate(`globalThis.confirm = () => true; true`);
  await clickAction("mission.abort_objective");
  const abort = await captureState(`${view.name}-abort`, "#debrief");
  await call("Page.navigate", { url: `${demoUrl}?resume-capture=${Date.now()}` });
  await sleep(250);
  await waitReady();
  const abortResumed = await captureState(`${view.name}-abort-resumed`, "#debrief");

  report[view.name] = { planning, planningReady, eventNavigation, eventSeal, endingComplete, endingQualified, abort, abortResumed };
}

await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true, screenWidth: 390, screenHeight: 844 });
await call("Emulation.setEmulatedMedia", { media: "", features: [{ name: "prefers-reduced-motion", value: "reduce" }, { name: "forced-colors", value: "active" }] });
await resetRun();
report.forcedReduced = await evaluate(`({ animations: document.getAnimations().length, grain: getComputedStyle(document.querySelector('.grain')).display, texture: getComputedStyle(document.querySelector('.event-illustration .texture')).display, motionChecked: document.querySelector('#reduce-motion').checked })`);
await screenshot("mobile-forced-colors-reduced-motion");
const blockedStorage = await call("Page.addScriptToEvaluateOnNewDocument", {
  source: `for (const name of ['getItem', 'setItem', 'removeItem']) Object.defineProperty(Storage.prototype, name, { configurable: true, value() { throw new DOMException('Storage blocked for capture', 'SecurityError'); } });`,
});
await call("Page.navigate", { url: `${demoUrl}?blocked-storage-capture=${Date.now()}` });
await sleep(250);
await waitReady();
report.storageBlocked = { mainReady: await evaluate(`!document.querySelector('#main-content')?.hidden`), phase: await evaluate(`document.querySelector('#phase-stamp')?.textContent`), externalResources: await evaluate(`performance.getEntriesByType('resource').map((entry) => entry.name).filter((url) => !url.startsWith(location.origin))`) };
await call("Page.removeScriptToEvaluateOnNewDocument", { identifier: blockedStorage.identifier });
await writeFile(`${output}/report.json`, `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
socket.close();
