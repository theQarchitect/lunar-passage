import { createMissionCompanion } from "../mission-companion.mjs";
import { mountMissionCompanionHandoff } from "../mission-companion-ui.mjs";

const root = document.querySelector("#qomputeai-mission-companion");
if (root) {
  try {
    const companion = await createMissionCompanion({
      wasmUrl: new URL("../dist/lunar_passage_core.wasm", import.meta.url),
      hostPolicy: { observationEnabled: true, proposalsEnabled: true, directActionEnabled: false, actionScopes: [] },
    });
    mountMissionCompanionHandoff(root, companion, { pageUrl: location.href.split("#", 1)[0] });
    await companion.register(document);
    globalThis.lunarPassageMissionCompanion = companion;
  } catch (error) {
    root.setAttribute("role", "alert");
    root.textContent = `QomputeAI Mission Companion could not load the local Blood Wasm core: ${String(error?.message || error)}`;
  }
}
