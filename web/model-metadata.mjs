// Verified against QiChat's checked-in model-pins.json, variants.js, and NOTICE.txt.
export const QICHAT_ORIGIN = "https://qichat.ai";

export const MISSION_COMPANION_MODEL = Object.freeze({
  id: "qomputeai-gemma-4-e4b-q4-k-m",
  label: "Gemma 4 E4B · Q4_K_M",
  file: "QomputeAI-Google-Gemma-4-E4B-it-q4_k_m.gguf",
  sizeBytes: 5_335_291_136,
  sha256: "0cb0a99d3efa5e9b4ea63b52fe47eb6eac102a3bcab38ea4013b0390f606110e",
  license: "Apache-2.0",
  origin: QICHAT_ORIGIN,
});

export const MODEL_HANDOFF_COPY = Object.freeze({
  cacheNote:
    "QiChat stores this model in browser storage for qichat.ai. If it is already cached there, QiChat reuses it; otherwise QiChat obtains and loads it there.",
  isolationNote:
    "Browser origin isolation prevents Lunar Passage from inspecting or reading qichat.ai browser storage. Lunar Passage does not test whether the model is cached and does not download another copy.",
  connectionInstructions:
    "Open QiChat, load the local model, then open Settings → Tools and connect this Lunar Passage site. QiChat can then invoke the tools exposed by this page.",
});
