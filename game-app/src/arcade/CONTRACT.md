# Arcade game contract (all workers must follow)

Stack: Phaser 3.90 + Vite 7.3.8. Blood protocol v3 is the only authority.

## Shared objects (from `this.registry`)
- `controller` (GameController): `dispatch(actionIdOrCode, parameter0to100)` -> result `{accepted, state, action}`; `isLegal(id, p)`; `state` (parsed 64-word observation: `phaseCode`, `resources.*`, `descent.*`, `eva.{x,y,turns,objectives}`, `airlock.pressureKpa`, `pendingEvent`, `ending`, `scores`, `landingQuality`); `adapter`; `history()`; `settings` (`reduced_motion`, `no_timer`, `test_mode`, `muted`); `motionDuration(ms)`; `paused`; `announce(msg, assertive)`; `on(event, fn)` returns unsubscribe.
- `audio` (AudioDirector): `play(name)`; use existing names (`servo`, `confirm`, ...), unknown names must be harmless.
- Art helpers in `src/game/art.js` (NOIR palette, addSpaceBackground, drawLander, createAstronaut, animateAstronaut, addDust, addFilmTreatment, drawEarth, drawMoon, drawSpacecraft).
- UI helpers in `src/arcade/ArcadeUI.js`: `new ArcadeUI(scene, controller, {title, hint})`, `.update()`, `.setHint()`, `.setFeedback(msg, danger)`, `.setAccessibleActions([{id,label,disabled,run}])`; `arcadeButton(scene,x,y,label,handler,{width,key})`.
- Constants in `src/arcade/constants.js` (`LOADOUTS`, `ARCADE_SCENES`, `clamp`).

## Scene keys (exact)
`ArcadeTitleScene`, `ArcadeLoadoutScene`, `ArcadeFlightScene`, `ArcadeDescentScene`, `ArcadeEvaScene`, `ArcadeAirlockScene`, `ArcadeReturnScene`, `ArcadeDebriefScene`.
Each file: `src/arcade/scenes/<SceneKey>.js`, `export class <SceneKey> extends Phaser.Scene`.

## Routing rule
After every accepted Blood action a scene must call `routeByPhase(this)` from `src/arcade/route.js` (owned by shell worker) which starts the scene for `state.phaseCode` per `ARCADE_SCENES` if different from current. Scenes must resume correctly at ANY Blood checkpoint (new Phaser create() derives its starting sub-stage from `controller.state` only, never from transient memory).

## Rules
- Blood decides legality/resources/outcomes. Gameplay only produces bounded 0..100 performance parameters. NO JS resource/outcome formulas.
- A rejected dispatch must never crash or soft-lock; show feedback and let the player retry.
- Controls: keyboard (WASD/arrows, Space, E, 1/2/3, Esc pause) AND touch (virtual joystick/buttons drawn in canvas via `src/arcade/touch.js` helpers provided by shell worker: `createStick(scene)` -> `{x,y,active}` in -1..1 and `createButtons(scene,[{label,key}])`). Until shell worker lands, import them anyway; they will exist.
- Respect `controller.settings.reduced_motion` (no shake/flash) and `no_timer`/`test_mode` (test mode: `window.__LP_TEST_ASSIST__` true means the scene may expose `scene.testAutoplay()` that performs the stage with perfect input; tests call it; real play never uses it).
- Every scene exposes `getStageInfo()` returning `{stage, progress0to1}` and registers itself on `window.__LP_ARCADE_SCENE__` for tests.
- 60fps, no external assets, procedural art only, noir palette, pointillist/stipple shading like the Blood-lang astronaut demo (white stipple on black, thin red accent). Official logo only on Title/Loadout/Debrief.
- Mission lasts ~8-12 min of real play. Oregon-Trail spirit: travel, resource pressure, events with choices, landmarks, and consequences shown in-world.
