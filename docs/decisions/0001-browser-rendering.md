# ADR 0001: Hybrid `ui.web` and custom 2D scene projection

- **Status:** Accepted for prototype
- **Date:** 2026-12-27

## Context

The project must showcase Blood's WebAssembly and native UI capability while rendering terrain, spacecraft, routes, particles, and large consequence illustrations. Blood's `ui.web` provides accessible controls, text, layout, focus, editing, WebGPU rendering, and Canvas2D fallback. Its documented `v.canvas` path is limited to 256 strokes and 128 triangles per canvas.

## Options

### All game visuals as `ui.View`/`v.canvas`

- Strongest direct showcase
- Simplest focus and overlay model
- Risks hitting geometry limits and creating too many retained nodes
- Weak fit for sprite batching and scene-specific effects

### All rendering and controls in JavaScript canvas/DOM

- Mature browser rendering options
- Easy asset and audio integration
- Fails the goal of showcasing Blood UI
- Duplicates state/projection logic and weakens shared native potential

### `ui.web` controls plus a Blood-owned custom scene projection

- Blood remains authoritative for simulation and projected visuals
- `ui.web` provides accessible UI and text
- Custom renderer can batch scene geometry efficiently
- Requires a narrow extra ABI and careful overlay alignment

## Decision

Use the hybrid option. Blood builds both semantic UI and custom scene commands. JavaScript draws the scene with WebGPU or Canvas2D and hosts `ui.web` controls above it. JavaScript does not decide outcomes.

## Consequences

- Milestone 0 must prove resize, DPR, focus, clipping, and fallback behavior.
- The custom command set stays small and versioned.
- Every custom scene needs a semantic text projection.
- Native builds may initially use a simpler `ui` projection rather than the exact browser scene renderer.
- If the integration proves unstable, fall back to `ui.web` image/triangle planes before replacing the Blood UI layer.
