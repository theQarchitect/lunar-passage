import test from "node:test";
import assert from "node:assert/strict";
import { readFile, access } from "node:fs/promises";
import { createHash } from "node:crypto";
import { SCENE_MANIFEST, EVA_BLOCKED, EVA_HEIGHT, EVA_WIDTH } from "../../game-app/src/game/content.js";

const root = new URL("../../game-app/", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const expectedScenes = [
  "TitleScene", "BriefingScene", "PlanningScene", "LaunchScene", "TransitScene",
  "DescentScene", "EvaScene", "AirlockScene", "ReturnScene", "DebriefScene",
];

test("scene manifest names ten distinct full-screen Phaser scenes in mission order", () => {
  assert.deepEqual(SCENE_MANIFEST.map((scene) => scene.key), expectedScenes);
  assert.equal(new Set(SCENE_MANIFEST.map((scene) => scene.key)).size, 10);
  assert.equal(new Set(SCENE_MANIFEST.map((scene) => scene.file)).size, 10);
});

test("Vite project pins exact Phaser, Vite, and Playwright versions", async () => {
  const pkg = JSON.parse(await read("package.json"));
  const lock = JSON.parse(await read("package-lock.json"));
  assert.equal(pkg.dependencies.phaser, "3.90.0");
  assert.equal(pkg.devDependencies.vite, "7.3.8");
  assert.equal(pkg.devDependencies["@playwright/test"], "1.66.1");
  assert.equal(lock.packages[""].dependencies.phaser, "3.90.0");
  assert.equal(lock.packages[""].devDependencies.vite, "7.3.8");
  assert.equal(lock.packages["node_modules/phaser"].version, "3.90.0");
  assert.equal(lock.packages["node_modules/vite"].version, "7.3.8");
});

test("the official QomputeAI lockup is copied byte-identical and never modified", async () => {
  const source = await readFile(new URL("../../art/brand/qompute-lockup-400.png", import.meta.url));
  const publicCopy = await readFile(new URL("public/brand/qompute-lockup-400.png", root));
  const builtCopy = await readFile(new URL("../play/brand/qompute-lockup-400.png", import.meta.url));
  assert.equal(sha256(source), "7ce92d66ddbb2c12cdef7bf9b7a70f5cff4faf7d4e9878e199f73787da2324b6");
  assert.deepEqual(publicCopy, source);
  assert.deepEqual(builtCopy, source);
});

test("the Wasm is copied from game-core-v3 without reimplementation", async () => {
  const source = await readFile(new URL("../../game-core-v3/target/lunar_passage_v3.wasm", import.meta.url));
  const publicCopy = await readFile(new URL("public/wasm/lunar_passage_v3.wasm", root));
  const builtCopy = await readFile(new URL("../play/wasm/lunar_passage_v3.wasm", import.meta.url));
  assert.deepEqual(publicCopy, source);
  assert.deepEqual(builtCopy, source);
  const adapterSource = await read("src/runtime/BloodV3Adapter.js");
  assert.match(adapterSource, /lp_v3_observe/);
  assert.match(adapterSource, /lp_v3_legal_actions/);
  assert.match(adapterSource, /lp_v3_history/);
  assert.match(adapterSource, /blood_alloc/);
  assert.match(adapterSource, /blood_free/);
  assert.match(adapterSource, /new DataView\(this\.exports\.memory\.buffer\)/);
  assert.match(adapterSource, /MAX_COMMANDS = 160/);
  assert.match(adapterSource, /32 \* 1024/);
});

test("every scene source exists and exposes its required Blood actions and mechanics", async () => {
  for (const scene of SCENE_MANIFEST) await access(new URL(scene.file, root));
  const title = await read("src/game/scenes/TitleScene.js");
  assert.match(title, /qompute-lockup/);
  assert.match(title, /Continue saved mission/);
  const planning = await read("src/game/scenes/PlanningScene.js");
  for (const action of [
    "planning.profile.margin_first", "planning.profile.science_forward",
    "planning.pressure.repeat_cycle_test", "planning.pressure.accept_operating_limit",
    "planning.cargo.seal_kit", "planning.cargo.volatiles_instrument",
    "planning.return_policy.protected", "planning.return_policy.extended", "planning.commit",
  ]) assert.match(planning, new RegExp(action.replaceAll(".", "\\.")));
  const launch = await read("src/game/scenes/LaunchScene.js");
  assert.match(launch, /launch\.checkout/);
  assert.match(launch, /Skip cinematic/);
  assert.match(launch, /stage/i);
  const transit = await read("src/game/scenes/TransitScene.js");
  for (const action of [
    "transit.commit_tli", "transit.advance_watch", "transit.navigation.correct_now",
    "transit.navigation.gather_observation", "transit.navigation.protect_free_return",
    "transit.continue_lunar_coast", "approach.capture_lunar_orbit", "approach.commit_landing",
    "airlock.clean_and_inspect", "airlock.isolate", "airlock.use_reserve_gas", "airlock.shorten_surface_ops",
  ]) assert.match(transit, new RegExp(action.replaceAll(".", "\\.")));
  assert.match(transit, /ReticleMinigame/);
  assert.match(transit, /anomaly_seal/);
  const descent = await read("src/game/scenes/DescentScene.js");
  for (let beat = 1; beat <= 6; beat += 1) assert.match(descent, new RegExp(`beat === ${beat}`));
  for (const action of [
    "descent.target.primary", "descent.target.alternate", "descent.braking.balanced",
    "descent.hazard.divert", "descent.hazard.scan", "descent.approach.correct_drift",
    "descent.dust.reduce_rate", "descent.commit.touchdown", "descent.commit.final_correction", "descent.abort",
  ]) assert.match(descent, new RegExp(action.replaceAll(".", "\\.")));
  assert.match(descent, /spaceDown/);
  assert.match(descent, /drawBoulders/);
  assert.match(descent, /TimingMinigame/);
  const eva = await read("src/game/scenes/EvaScene.js");
  const evaContent = await read("src/game/content.js");
  for (const action of [
    "surface.eva.begin", "surface.eva.move_north", "surface.eva.move_east", "surface.eva.move_south",
    "surface.eva.move_west", "surface.eva.collect_sample", "surface.eva.deploy_relay",
    "surface.eva.collect_volatiles", "surface.eva.return_to_lander", "surface.eva.ingress",
  ]) assert.ok(eva.includes(action) || evaContent.includes(action), action);
  assert.match(eva, /keydown|bindDomKey/);
  assert.match(eva, /wasd/);
  assert.match(eva, /forecastRows/);
  assert.match(eva, /returnForecast/);
  assert.match(eva, /startFollow/);
  assert.match(eva, /footprintGraphics/);
  const airlock = await read("src/game/scenes/AirlockScene.js");
  for (const action of ["airlock.clean_and_inspect", "airlock.isolate", "airlock.use_reserve_gas", "airlock.shorten_surface_ops"]) {
    assert.match(airlock, new RegExp(action.replaceAll(".", "\\.")));
  }
  assert.match(airlock, /procedure/i);
  const returnScene = await read("src/game/scenes/ReturnScene.js");
  for (const action of [
    "return.departure.commit", "return.ascent_rendezvous.commit", "return.tei.commit",
    "return.entry.commit", "return.recover", "mission.abort_objective",
  ]) assert.match(returnScene, new RegExp(action.replaceAll(".", "\\.")));
  assert.match(returnScene, /playRecovery/);
  const debrief = await read("src/game/scenes/DebriefScene.js");
  assert.match(debrief, /history\(\)/);
  assert.match(debrief, /lp_v3_history/);
  assert.match(debrief, /restartSameSeed|restart\("same"\)/);
  assert.match(debrief, /newSeed|restart\("new"\)/);
  assert.match(debrief, /Import/);
});

test("the authoritative EVA map is 9 by 7 with the contract landmarks and blocked cells", () => {
  assert.equal(EVA_WIDTH, 9);
  assert.equal(EVA_HEIGHT, 7);
  assert.deepEqual([...EVA_BLOCKED].sort(), ["2,1", "3,1", "4,2", "4,3", "5,4", "6,4", "7,2"]);
});

test("accessible DOM shell covers live status, focus, settings, and 44px controls", async () => {
  const html = await read("classic.html");
  const css = await read("src/styles.css");
  assert.match(html, /aria-live="polite"/);
  assert.match(html, /aria-live="assertive"/);
  assert.match(html, /role="alert"/);
  assert.match(html, /<main/);
  assert.match(html, /Skip to mission actions/);
  assert.match(html, /id="scene-title" tabindex="-1"/);
  assert.match(html, /id="setting-reduced"/);
  assert.match(html, /id="setting-no-timer"/);
  assert.match(html, /id="setting-muted"/);
  assert.match(html, /id="setting-sfx"/);
  assert.match(html, /id="setting-ambient"/);
  assert.match(html, /aria-label="Mission actions"/);
  assert.match(css, /min-height: 44px/);
  assert.match(css, /@media \(forced-colors: active\)/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /@media \(max-width: 640px\)/);
  assert.match(css, /:focus-visible/);
  const ui = await read("src/game/ui/AccessibleUI.js");
  assert.match(ui, /focusHeading/);
  assert.match(ui, /announce\(/);
  assert.match(ui, /confirm\(/);
  assert.match(ui, /role|aria-pressed|aria-live/);
});

test("audio is procedural, gesture-unlocked, independently toggled, and captioned", async () => {
  const audio = await read("src/game/AudioDirector.js");
  assert.match(audio, /createOscillator/);
  assert.match(audio, /createBuffer/);
  assert.match(audio, /unlock\(\)/);
  assert.match(audio, /muted/);
  assert.match(audio, /sfx/);
  assert.match(audio, /ambient/);
  assert.match(audio, /setSoundCaption/);
  assert.doesNotMatch(audio, /fetch\(|https?:\/\//);
});

test("built static output has no external runtime assets and includes local Wasm and logo", async () => {
  const html = await readFile(new URL("../play/index.html", import.meta.url), "utf8");
  assert.doesNotMatch(html, /<(?:script|img|link|iframe)[^>]+(?:src|href)=["']https?:\/\//i);
  assert.doesNotMatch(html, /@import\s+url\(["']?https?:/i);
  assert.doesNotMatch(html, /fonts\.(?:googleapis|gstatic)\.com/);
  assert.match(html, /assets\/index-.*\.js/);
  const files = [
    "../play/wasm/lunar_passage_v3.wasm",
    "../play/brand/qompute-lockup-400.png",
    "../play/index.html",
  ];
  for (const file of files) await access(new URL(file, import.meta.url));
  await access(new URL("../play/classic.html", import.meta.url));
  const arcadeHtml = await readFile(new URL("../play/index.html", import.meta.url), "utf8");
  const classicHtml = await readFile(new URL("../play/classic.html", import.meta.url), "utf8");
  assert.doesNotMatch(arcadeHtml, /id="scene-panel"/);
  assert.match(classicHtml, /id="scene-panel"/);
});

test("test mode only changes presentation pacing, not Blood commands", async () => {
  const controller = await read("src/game/GameController.js");
  assert.match(controller, /motionDuration\(milliseconds\)/);
  assert.match(controller, /test_mode/);
  assert.match(controller, /milliseconds \* 0\.08/);
  const adapter = await read("src/runtime/BloodV3Adapter.js");
  assert.doesNotMatch(adapter, /motionDuration|setTimeout|tween/);
});