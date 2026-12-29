# ADR 0003: Film-noir spaceflight visual direction

- **Status:** Accepted
- **Date:** 2026-12-27

## Context

Lunar Passage needs a distinct visual language that makes margins, physical failure, and human authority legible under pressure. The prior dark science-interface palette used several status colors, soft gradients, and rounded cards. It communicated polish but did not give the project a specific editorial voice, and its many colors competed with the official QomputeAI cyan/gold mark.

The game also needs one treatment that works across mission state, consequence cutaways, team authority, the browser presentation, reduced motion, forced colors, and Canvas2D fallback.

## Options

### Continue the multi-color contemporary mission interface

- Familiar application patterns
- Easy category color coding
- Weak distinction between game state, decoration, and official brand color
- Less suited to physical cutaways and causal evidence

### Retro terminal or pulp-science-fiction pastiche

- Strong immediate theme
- Risks parody, degraded legibility, and borrowed period conventions
- Encourages fake wear, flicker, and decorative noise

### Original film-noir spaceflight dossier

- Hard light and deep shadow reinforce risk and evidence
- Warm off-white linework supports cutaways, terrain, and telemetry
- One signal-red layer gives actions and danger boundaries a stable visual role
- Dossier and timeline structures separate authoritative state from advice
- Requires strict texture, contrast, and motion limits

## Decision

Adopt an original film-noir spaceflight dossier as the production visual direction.

Use `#07080A` and `#0D0F12` foundations, `#F0EADC` primary paper, `#AAA59A` secondary paper, and `#D9483B` signal red. Use `#FF7567` only where small red text requires additional contrast. Official QomputeAI cyan/gold appears only inside the untouched official PNG assets.

Use system monospace for telemetry, captions, IDs, statuses, and choices. A restrained system serif or sans may carry large narrative headlines. Use original SVG silhouettes, cutaways, bounded pointillist masks, halftone, dither, and crosshatch patterns. Keep scanlines at or below 4% opacity and outside reading surfaces. Keep visible texture under 18% of the screen and dense stipple under 35% of any illustrated object.

The motif supports the causal and technical tone because it treats each state as evidence: a hard-lit mechanism shows what changed, a thin rule connects the mechanism to measured telemetry, and a case-file action block records what remains legal. Deep shadow removes unrelated detail while warm-white engineering lines expose load paths, pressure boundaries, routes, and revision order. Signal red then marks the one active danger, action, current waypoint, or irreversible threshold. This sequence mirrors the game’s cause → measurement → forecast → decision loop.

Legibility takes priority over mood. Texture is material shading, never information. Reading panels remain solid and texture-free; authoritative and advisory state differ through wording, border style, and structure; every red cue has text and geometry; and every map has a semantic table. Reduced motion, forced colors, 200% zoom, SVG failure, and Canvas2D fallback preserve the same facts and controls.

## Consequences

- New major presentations use the full official QomputeAI lockup first. A mark may identify a subordinate QomputeAI surface when adjacent text names it.
- Never recolor, trace, distort, filter, texture, or combine the official logo with other marks.
- Status systems cannot depend on a rainbow palette. Non-danger state uses words, icons, and patterns in off-white.
- Controls remain at least 44 by 44 CSS pixels with visible focus.
- The interface must reflow at 200% zoom without clipping or horizontal page scrolling at supported widths.
- Reduced-motion mode removes route travel, parallax, flicker, and scaling. Forced-colors mode removes decorative overlays and preserves borders and state text.
- Audio remains restrained, dry, and operational. It does not imitate film hiss, projector noise, or melodramatic noir scoring.
- Reference material may guide broad mood only. Lunar Passage does not copy another work’s composition, characters, spacecraft, celestial body, text, code, or assets.
