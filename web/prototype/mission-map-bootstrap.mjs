import {
  createDesignPreviewAdapter,
  loadMissionRoute,
  mountMissionMap,
} from "../mission-map.mjs";

const root = document.querySelector("#mission-map");
if (root) {
  try {
    const route = await loadMissionRoute(new URL("../../data/mission-route.v1.json", import.meta.url));
    const previewAdapter = createDesignPreviewAdapter(route, { motionPermitted: true });
    const view = mountMissionMap(root, route, previewAdapter);
    globalThis.lunarPassageMissionMapPreview = Object.freeze({
      kind: "design_preview",
      view,
      adapter: previewAdapter,
    });
  } catch (error) {
    root.setAttribute("role", "alert");
    root.dataset.mapError = error?.code ?? "load_error";
    root.textContent = `Mission map design preview could not load: ${String(error?.message || error)}`;
  }
}
