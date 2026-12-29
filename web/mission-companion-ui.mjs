import { MISSION_COMPANION_MODEL, MODEL_HANDOFF_COPY, QICHAT_ORIGIN } from "./model-metadata.mjs";

export function handoffState(status) {
  if (!status?.wasmReady) return Object.freeze({ code: "wasm_loading", message: "Local Blood Wasm is loading." });
  if (!status.webMcpSupported) return Object.freeze({
    code: "webmcp_unsupported",
    message: "Local Blood Wasm is ready. This browser does not support document.modelContext tool registration. You can still open QiChat for advisory conversation, but it cannot call this page’s mission tools here.",
  });
  if (!status.toolsExposed) return Object.freeze({ code: "tools_pending", message: "Local Blood Wasm is ready. QomputeAI Mission Companion tools are not exposed yet." });
  if (!status.connected) return Object.freeze({
    code: "waiting_for_qichat",
    message: "Local Blood Wasm is ready and WebMCP tools are exposed. No tool call has connected yet. Open QiChat, then use Settings → Tools to connect this Lunar Passage site.",
  });
  return Object.freeze({
    code: "connected",
    message: `QiChat has called a QomputeAI Mission Companion tool. Current authority mode: ${status.mode}.`,
  });
}

function element(documentObject, tag, text, attributes = {}) {
  const node = documentObject.createElement(tag);
  if (text !== undefined) node.textContent = text;
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
}

export function mountMissionCompanionHandoff(root, companion, { pageUrl = globalThis.location?.href ?? "this Lunar Passage URL" } = {}) {
  if (!root?.ownerDocument) throw new TypeError("A DOM root is required");
  const documentObject = root.ownerDocument;
  root.replaceChildren();
  root.setAttribute("aria-labelledby", "qomputeai-companion-title");

  const heading = element(documentObject, "h2", "QomputeAI Mission Companion", { id: "qomputeai-companion-title" });
  const intro = element(documentObject, "p", "Use QiChat’s local QomputeAI model as the optional mission companion. Generated model prose is advisory and never changes authoritative game state.");
  const status = element(documentObject, "p", "Local Blood Wasm is loading.", { role: "status", "aria-live": "polite", "data-companion-status": "wasm_loading" });

  const modelHeading = element(documentObject, "h3", "Pinned local model");
  const model = element(documentObject, "p", `${MISSION_COMPANION_MODEL.label} · ${MISSION_COMPANION_MODEL.file} · ${MISSION_COMPANION_MODEL.sizeBytes.toLocaleString("en-US")} bytes · ${MISSION_COMPANION_MODEL.license}`);
  const pin = element(documentObject, "p", `SHA-256 ${MISSION_COMPANION_MODEL.sha256}`);
  const cache = element(documentObject, "p", MODEL_HANDOFF_COPY.cacheNote);
  const isolation = element(documentObject, "p", MODEL_HANDOFF_COPY.isolationNote);

  const stepsHeading = element(documentObject, "h3", "Connect through QiChat");
  const steps = element(documentObject, "ol");
  for (const text of [
    `Open ${QICHAT_ORIGIN} and obtain or load ${MISSION_COMPANION_MODEL.label}.`,
    "In QiChat, open Settings → Tools.",
    `Connect this Lunar Passage site: ${pageUrl}`,
    "Return here and keep direct action disabled unless the host deliberately grants a bounded action scope.",
  ]) steps.append(element(documentObject, "li", text));
  const link = element(documentObject, "a", "Open QiChat", { href: QICHAT_ORIGIN, target: "_blank", rel: "noopener noreferrer" });
  const navigation = element(documentObject, "p", "Lunar Passage never opens QiChat automatically. Use the link when you are ready.");

  root.append(heading, intro, status, modelHeading, model, pin, cache, isolation, stepsHeading, steps, link, navigation);
  const update = (nextStatus) => {
    const state = handoffState(nextStatus);
    status.textContent = state.message;
    status.setAttribute("data-companion-status", state.code);
  };
  const unsubscribe = companion.subscribe(update);
  return () => unsubscribe();
}
