// Shared pause: Esc / P toggles controller.paused, shows a DOM overlay and pauses
// every running Phaser scene. While paused, arrows/WASD move focus through the overlay
// buttons (Resume / Restart / Mute / Title) and Enter/Space activate the focused one. Installed once by main.js; scenes need no code.
import { ARCADE_SCENES } from "./constants.js";
export function installPause(game, controller) {
  const overlay = document.querySelector("#arcade-pause-overlay");
  const button = document.querySelector("#arcade-pause");
  const resume = document.querySelector("#arcade-resume");
  const apply = (paused) => {
    if (overlay) overlay.hidden = !paused;
    if (button) { button.textContent = paused ? "Resume" : "Pause"; button.setAttribute("aria-pressed", String(paused)); }
    for (const scene of game.scene.getScenes(false)) {
      const key = scene.scene.key;
      if (paused && game.scene.isActive(key)) { scene.scene.pause(); scene.__pausedByShell = true; }
      else if (!paused && scene.__pausedByShell) { scene.__pausedByShell = false; scene.scene.resume(); }
    }
    if (paused) resume?.focus({ preventScroll: true });
    controller.announce(paused ? "Paused." : "Resumed.");
  };
  const restart = document.querySelector("#arcade-restart");
  const muteBtn = document.querySelector("#arcade-pause-mute");
  const titleBtn = document.querySelector("#arcade-title");
  const buttons = () => [resume, restart, muteBtn, titleBtn].filter((b) => b && !b.disabled);
  const syncMute = () => { if (muteBtn) muteBtn.textContent = controller.settings.muted ? "Unmute" : "Mute"; };
  const leaveTo = (pick) => {
    const active = game.scene.getScenes(false).find((s) => s.__pausedByShell) ?? game.scene.getScenes(true)[0];
    controller.setPaused(false);
    const target = pick();
    if (active && target) active.scene.start(target);
  };
  if (restart) restart.onclick = () => leaveTo(() => { controller.restartSameSeed(); return ARCADE_SCENES[controller.state.phaseCode] ?? "ArcadeLoadoutScene"; });
  if (titleBtn) titleBtn.onclick = () => leaveTo(() => "ArcadeTitleScene");
  if (muteBtn) muteBtn.onclick = () => controller.setSettings({ muted: !controller.settings.muted });
  const unsubscribeSettings = controller.on("settings", syncMute);
  syncMute();
  const unsubscribe = controller.on("pause", ({ paused }) => apply(paused));
  const toggle = () => controller.setPaused(!controller.paused);
  const onKey = (event) => {
    const t = event.target;
    if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t?.isContentEditable) return;
    if (event.repeat) return;
    const key = event.key;
    if (key === "Escape" || key === "p" || key === "P") { event.preventDefault(); toggle(); }
    else if ((key === "m" || key === "M") && !controller.paused) controller.setSettings({ muted: !controller.settings.muted });
  };
  window.addEventListener("keydown", onKey);
  let swallowUp = false;
  const NAV_PREV = new Set(["arrowup", "arrowleft", "w", "a"]);
  const NAV_NEXT = new Set(["arrowdown", "arrowright", "s", "d"]);
  const onNav = (event) => {
    if (!controller.paused || !overlay || overlay.hidden) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const key = String(event.key).toLowerCase();
    const list = buttons();
    const at = list.indexOf(document.activeElement);
    const go = (step) => {
      event.preventDefault(); event.stopImmediatePropagation();
      if (!list.length) return;
      const next = list[(((at < 0 ? (step > 0 ? -1 : 0) : at) + step) % list.length + list.length) % list.length];
      next.focus({ preventScroll: true });
    };
    if (NAV_PREV.has(key)) go(-1);
    else if (NAV_NEXT.has(key)) go(1);
    else if (key === "enter" || key === " " || key === "spacebar") {
      event.preventDefault(); event.stopImmediatePropagation();
      if (event.repeat) return;
      swallowUp = true;
      (at >= 0 ? list[at] : resume)?.click();
    }
  };
  const onNavUp = (event) => {
    if (swallowUp && (event.key === " " || event.key === "Enter")) { swallowUp = false; event.preventDefault(); }
  };
  window.addEventListener("keydown", onNav, true);
  window.addEventListener("keyup", onNavUp, true);
  if (button) button.onclick = toggle;
  if (resume) resume.onclick = toggle;
  return () => { unsubscribe(); unsubscribeSettings?.(); window.removeEventListener("keydown", onKey); window.removeEventListener("keydown", onNav, true); window.removeEventListener("keyup", onNavUp, true); };
}
