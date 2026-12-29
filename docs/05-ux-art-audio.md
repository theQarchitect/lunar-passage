# UX, art, animation, and audio

## Canonical experience direction: noir pointillist spaceflight

Lunar Passage uses an original **film-noir spaceflight dossier** direction as its canonical production motif. Stark shadow, bounded pointillist material shading, engraved technical geometry, and clean case-file typography must remain recognizable across every phase and fallback.

It combines three visual languages:

1. **Mission dossier:** asymmetric evidence boards, planning records, crew recommendations, stamped labels, and consequence timelines.
2. **QomputeAI instrument layer:** precise status rules, orbital diagrams, measured traces, and revisioned decisions.
3. **Engraved hazard plate:** high-contrast vector silhouettes and cutaways that make a physical mechanism understandable in one glance.

The foundation is near-black with hard warm-white light and deep shadow. Signal red is reserved for an action, danger boundary, current decision, or irreversible threshold. Monospaced captions identify telemetry, IDs, choices, and evidence. A restrained system serif or sans may carry large narrative headlines. Halftone, crosshatch, dither, and scanline texture create material depth only outside reading surfaces.

This is modern editorial noir, not a replica of the supplied reference, a NASA console, pulp pastiche, or retro terminal. Compositions, spacecraft, terrain, cutaways, text, and vector assets must be original to Lunar Passage. See [ADR 0003](decisions/0003-film-noir-spaceflight.md).

## Screen architecture

### Persistent frame

- Top: mission phase and elapsed mission time
- Left or top on narrow screens: five primary meters
- Center: phase workspace or danger scene
- Right or drawer: crew recommendations, objective list, and forecast
- Bottom: mission log and explicit actions

At widths below 900 CSS pixels, side panels become drawers and the action panel remains in normal document order.

### Primary screens

- Campaign/mission briefing
- Solo or private-team mode choice
- Team lobby, invite/QR, roles, presence, reconnect, and host controls
- Planning board
- Cargo manifest
- Trajectory and site comparison
- Mission timeline
- Event decision with room revision/authority in team play
- Guided descent
- EVA map
- Consequence tableau
- Debrief cause chain
- Codex and sources
- Settings/accessibility/privacy

### Team and QomputeAI Mission Companion interaction

Team UI keeps the mission state primary. Presence, proposals, and optional chat occupy a secondary drawer and never obscure a safety threshold or Abort action. Every consequential control states who may commit, the current decision, and whether the view is current or reconnecting. Stale proposals are visibly disabled rather than silently updated.

The invite view marks links and locally rendered QR codes as sensitive, shows expiry/use scope, and provides copy, hide, regenerate, and revoke controls. It never displays the raw token as alt text or reads it aloud by default.

QomputeAI Mission Companion presence and scope are always visible. Structured proposals identify the Mission Companion seat and stable action label. Generated dialogue uses a distinct “QomputeAI Mission Companion” treatment and can be hidden independently. Authoritative events, fixed crew advice, participant chat, and Mission Companion dialogue must not share a visually ambiguous style.

## QomputeAI visual system

Player-facing computing surfaces carry purposeful QomputeAI labels: **QomputeAI FlightCore** for the main mission console, **QomputeAI Guidance** for flight-path and landing support, **QomputeAI Diagnostics** for system analysis, **QomputeAI SurfaceNav** for EVA routing, and **QomputeAI Mission Network** for team-room/realtime status. The optional seat is introduced as **QomputeAI Mission Companion** in each view before the short form **Mission Companion** appears. Ordinary physical hardware such as hatches, pumps, suits, batteries, and valves is not branded.

Use the official [`QomputeAI PNG lockup`](../art/brand/qompute-lockup-400.png) and [`official mark`](../art/brand/qompute-mark-512.png) as the canonical assets. Keep their supplied proportions and transparency unchanged, preserve clear space equal to the mark's inner aperture, and never redraw, trace, recolor, crop, stretch, add effects, or create partner-logo combinations. Accessible names and alt text use “QomputeAI,” pronounced “compute A-I,” without redundantly reading embedded visual text when adjacent text already names the system. QiChat and WebMCP appear only in connection/settings attribution such as “Connected through the QiChat adapter,” never as the visible companion brand. See the [QomputeAI brand standard](19-qomputeai-brand-standard.md) and the [asset provenance record](../art/brand/SOURCE.md).

### Production concept suite

The four 1600×900 vector targets define the shared composition, lighting, chrome, authority cues, and route language:

- [`mission-screen.svg`](../art/concepts/mission-screen.svg) is the QomputeAI FlightCore and QomputeAI Guidance descent target. It keeps all five mission margins visible and gives the current action deck the strongest interaction weight.
- [`airlock-danger.svg`](../art/concepts/airlock-danger.svg) is the QomputeAI Diagnostics consequence target. It labels the physical boundary, measured loss, revised forecast, protected reserve, and response actions without relying on critical color alone.
- [`mission-network-team.svg`](../art/concepts/mission-network-team.svg) is the QomputeAI Mission Network team target. It separates ordered authoritative events and current revision confidence from the dashed advisory treatment used for a QomputeAI Mission Companion proposal. It also shows proposal-only host gating and the model handoff/origin-storage boundary.
- [`mission-route-dossier.svg`](../art/concepts/mission-route-dossier.svg) is the QomputeAI Guidance passage target. It separates Earth-departure, Earth–Moon, and lunar-local reference frames, labels every view schematic and not to scale, and joins waypoint state to SI telemetry, a system gate, an abort path, and an inter-level boundary.

Every major presentation begins with the full canonical QomputeAI lockup. Concept mastheads and subordinate surfaces may use the official mark beside a purposeful QomputeAI system name. The concept SVGs embed the exact official PNG mark bytes for reliable self-contained rendering and retain the canonical PNG files separately; no imitation mark geometry is permitted.

## Visual hierarchy

1. Current condition and required decision
2. Safety margin and irreversible threshold
3. Available actions and costs
4. Crew recommendation
5. Optional technical detail
6. Decorative telemetry

Decorative data cannot resemble an actionable alarm.

## Color system

Use a near-monochrome interface with one signal-red accent. The official QomputeAI cyan/gold may appear only inside the untouched official PNG logo.

| Token | Hex target | Use |
|---|---|---|
| Noir field | `#07080A` | App background and deepest shadow |
| Dossier | `#0D0F12` | Primary panels and evidence boards |
| Raised charcoal | `#141619` | Interactive and selected surfaces |
| Rule | `#66625A` | Dividers, inactive diagrams, frame edges |
| Paper | `#F0EADC` | Primary text, hard rim light, confirmed vectors |
| Paper dim | `#AAA59A` | Secondary copy and non-authoritative detail |
| Signal red | `#D9483B` | Action, danger boundary, current decision, irreversible threshold |
| Signal red high | `#FF7567` | Small red text on near-black where contrast needs reinforcement |

Signal red is not a general status palette. Nominal, connected, forecast, and other non-danger states use paper text plus a word, icon, line style, or pattern. Every red meaning also has text and an icon or structural cue. On a typical mission screen, red may occupy no more than 6% of visible pixels and no more than one primary action surface at a time. Red route nodes identify only the current accepted waypoint or an active irreversible boundary; visited and planned nodes remain warm white and rule gray. Final values must pass WCAG 2.2 AA in their actual combinations. Signal red must not carry small text on charcoal unless the tested foreground/background pair meets contrast; use `#FF7567` or paper text when needed.

## Typography

Use only system fonts:

- Telemetry, captions, IDs, status, and choices: `ui-monospace`, `SFMono-Regular`, `Menlo`, `Consolas`, monospace fallbacks
- Interface prose: `ui-sans-serif`, system sans fallback
- Large narrative headlines: restrained `ui-serif` or system sans
- Numbers: tabular figures where values align
- Body minimum: 16 CSS px at default zoom
- Technical captions: 12 CSS px minimum only when supplemental and never required to choose an action
- Line length: 55–75 characters for event prose

Uppercase and letter spacing belong to short labels, not paragraphs. Do not imitate restricted agency typography, mission patches, typewriter damage, or degraded photocopy text.

## Shape language

- Use square or 0–2 px corners, sharp rules, offset plates, stamped labels, and timeline nodes.
- Boxed signal-red tags identify actions or danger, never ordinary decoration.
- Confirmed routes and authority use solid paper lines; forecasts use dashed lines; uncertain or advisory content uses dots or patterned/dashed frames.
- Icons use simple geometry readable at 16 px and always accompany a word for status.
- Hazard illustrations use a large silhouette or cutaway, one highlighted failure boundary, and generous negative space.
- Advisory QomputeAI Mission Companion content uses a visibly separate dashed evidence frame and explicit non-authoritative language.

## Texture and lighting limits

- Hard light and deep shadow establish the focal plane. Rim light must remain physically coherent within each illustration.
- Halftone, dither, and crosshatch are bounded SVG patterns or masks, not raster photographs or external imagery. A texture mask must end at the illustrated body, terrain plane, suit, or cutaway material it describes.
- Use three maximum texture densities at 1×: sparse field texture covers at most 8% of a scene; material stipple uses dots no larger than 1.5 CSS px with at least 5 CSS px pitch; dense shadow stipple covers at most 35% of an illustrated object. Never combine dense stipple and crosshatch over the same area.
- No more than 18% of a full screen may carry visible texture at once. A reading panel keeps at least 24 CSS px of texture-free clearance outside its text bounds.
- Scanlines are fixed or static overlays at no more than 4% opacity. They disappear in forced colors and may disappear at 200% zoom.
- Texture never sits behind body copy, telemetry values, action labels, focus outlines, semantic table cells, or the official logo.
- No blur, glow, blend mode, filter, color overlay, or texture may touch the official QomputeAI PNGs.
- The official QomputeAI cyan/gold exception applies only to pixels already present inside the untouched PNG assets. No interface token may sample, repeat, or extend those colors.
- At 200% zoom, texture may crop away; information and hierarchy must remain intact.

## Main mission view

The visual focal point changes by phase:

- Transit: spacecraft profile, trajectory arc, Sun orientation
- Orbit: lunar limb, site footprint, illumination wedge
- Descent: lander and terrain profile
- Surface: topographic EVA map
- Return: Earth corridor and remaining maneuver reserve

The status frame remains stable so players do not relearn navigation.

## Consequence tableaux

A consequence scene uses a three-layer composition:

1. **Physical scene:** airlock, suit joint, lander leg, radiator, or crew shelter.
2. **QomputeAI Diagnostics overlay:** one cutaway, vector, trace, or highlighted boundary.
3. **Consequence card:** exact loss, revised forecast, and next decision.

Example layout:

```text
┌─────────────────────────────────────────────────────────┐
│ AIRLOCK LEAK ABOVE PLAN                  MET +04:18:22   │
│                                                         │
│     [cutaway illustration]     LEAK  0.34 kg/day        │
│                                O₂ margin 31h → 23h      │
│                                                         │
│ Dust crossed the outer seal during ingress.             │
│ [Clean seal] [Isolate airlock] [Spend reserve gas]      │
└─────────────────────────────────────────────────────────┘
```

The Continue/action controls are available without waiting for animation.

## Illustration style

- Original high-contrast vector geometry, never traced photographs, copied spacecraft, copied compositions, or external imagery
- Near-black silhouettes with warm-white engraving, hard rim light, and selective signal-red boundaries or vectors
- SVG halftone, dither, and crosshatch patterns kept away from labels and values
- Physically coherent light direction and deliberately deep shadow
- 16:9 master composition with safe crops for 4:3 and portrait
- Separate layers for background, vehicle, crew, hazard, diagnostics, texture, and semantic labels
- SVG source for interface scenes; raster atlases only after profiling

Production art prioritizes a readable mechanism: a seal gap, shadow boundary, tether vector, loaded landing leg, or room-authority boundary. Texture supports the mechanism and may never compete with it.

## Animation

### Principles

- Motion explains state change or spatial relationship and remains restrained enough for a case-file composition.
- A route dash may drift slowly; a timeline node may advance once; stamped labels do not jitter, flicker, or simulate damaged film.
- Alarms pulse once or at a slow bounded rate; no continuous flashing.
- Meters interpolate visually but labels update immediately.
- Reduced-motion mode removes line travel, parallax, flicker, and scale. It uses an instant state change or a short opacity change.
- Instant-motion mode removes all nonessential animation.

### Targets

- UI transitions: 120–180 ms
- Dossier or tableau reveal: 180–320 ms
- Landing maneuver: 600–1200 ms per beat, skippable
- Route movement: 1500–2200 ms per accepted segment, batch-skippable; the route line draws during the first 72% and the marker uses a deliberate hold/ease curve `cubic-bezier(.42, 0, .18, 1)`
- Current-waypoint pulse: two 3200 ms pulse/hold cycles maximum, then static
- Inter-level camera transition: one 2.5% scale reduction with no more than 8 CSS px translation, returning to the settled frame during the accepted segment duration
- System-gate telemetry change: 420 ms maximum opacity/3 CSS px translation after text updates; the text value changes before motion starts
- Reduced-motion route update: linear opacity crossfade, 120 ms maximum, with no scale, travel, parallax, line drawing, or pulse
- Motion-withheld, reconnect, hidden-tab recovery, unsupported-animation, or Skip visual motion state: instant settled projection
- Decorative dash cycle: at least 6 seconds, never required to understand direction
- Debrief cause chain: user-stepped, not autoplayed

### Map scale transitions

The mission route uses separate named views rather than one continuously zoomed literal map: Earth-fixed/Earth-centered departure, Earth–Moon rotating passage, Moon-centered arrival/orbit, Moon-local descent/surface, and Earth-centered/local return. Each view labels its reference frame and says **schematic / not to scale**. Inter-level motion may pan or reduce scale briefly to explain a handoff, but it must settle on the accepted waypoint, preserve the complete table, and never imply that drawn body sizes or waypoint spacing share one scale. The Skip visual motion control finishes only the presentation timeline.

Animation frame rate never affects simulation.

## Graphics architecture implications

Use `ui.web` for text, panels, controls, focus, and accessible projections. Use a custom batched scene plane for terrain, vehicle silhouettes, route lines, particles, and large tableaux.

Blood's `v.canvas` is suitable for modest diagrams but has documented per-canvas limits of 256 strokes and 128 triangles. The world renderer should therefore consume compact render commands rather than represent every terrain or particle element as a UI node.

The custom renderer needs:

- Orthographic camera
- Quad/sprite batches
- Solid and dashed polylines
- Triangle fills
- Clip/scissor regions
- Signed-distance or atlas icons
- Optional soft light and dust particles
- Canvas2D fallback that preserves composition

No shader effect may encode authoritative information unavailable in fallback or text.

## Audio direction

Audio carries the same restraint as the noir image without imitating old film sound. The canonical mood is **dry orbital machinery under long silence**: low continuous equipment tone, isolated relay transients, close mechanical impacts, and sparse sustained harmony. It avoids lush scoring and period-noir signifiers.

- Low, dry equipment hum by phase, with enough silence to preserve dynamic contrast
- Short relay/transmission cues tied to visible status changes
- Suit breathing during EVA, adjustable or removable
- Compact alarm families by severity, with no cinematic stinger over a decision
- Mechanical hatch, pump, and latch cues with close, hard transients
- Sparse tonal music during planning and debrief; no period-jazz parody, projector noise, vinyl crackle, or constant tape hiss
- Silence during critical decisions so the action and consequence remain primary
- Operational beds target at least 12 dB below action cues; no looping bed may mask speech or an alarm
- Repeating alarm cues use at least a 2.5-second interval and stop when the visible alarm state clears; no audio tremolo or rapid pulse imitates visual flicker

Audio never supplies ambience merely to compensate for a static dossier composition.

### Audio accessibility

- Independent master, music, effects, voice-like cues, and breathing controls
- Captions/text indicators for every operational sound
- No information available only through stereo position
- Dynamic-range compression option
- Alarm preview in settings
- Respect browser autoplay restrictions; start after explicit user action

## Accessibility implementation

### Focus, targets, zoom, and semantics

- One page-level heading and logical section hierarchy
- Actions are buttons; choices are radio groups only when mutually exclusive
- Pointer and touch targets are at least 44 by 44 CSS pixels, including compact timeline and drawer controls
- Keyboard focus uses a solid 3 CSS px paper outline with at least 2 CSS px separation from the control; signal red is not the only focus cue
- Meters expose name, value, limit, trend, and forecast text
- Event updates use a polite live region; critical state changes use assertive announcements sparingly
- Focus moves to the event heading after a phase transition and returns predictably after dialogs
- At 200% browser zoom, content reflows without clipped values, overlapping labels, hidden actions, or horizontal page scrolling at the minimum supported viewport
- `forced-colors: active` removes decorative texture, preserves semantic borders, and allows system colors to carry text and focus
- The official logo may retain its supplied colors in forced-colors mode, but adjacent text always names QomputeAI

### Maps and charts

Every visual map has:

- Named locations
- A route list with distance, slope, lighting, communication, and cost
- Current position text
- A “describe current map” action
- Pattern-coded hazards
- Keyboard node traversal

The real-space mission map additionally exposes current, visited, and planned waypoints; level and phase; elapsed-time, distance, altitude, velocity, and ideal signal-delay ranges in SI units; system gates; and abort options. Its SVG is schematic and paired with a complete table. A valid revisioned waypoint event may trigger slow marker travel and restrained parallax. Reduced motion uses at most a short crossfade, and motion-withheld or reconnect updates are instant. All text and telemetry update before animation, which remains skippable and non-authoritative. See [the mission route specification](21-mission-route-waypoints-and-telemetry.md).

Every chart has a summary sentence and data table on demand.

### Motion and cognition

- `prefers-reduced-motion` selects reduced motion by default
- Pausing stops visual motion and simulation advancement
- Technical detail is expandable
- Terms are consistent across HUD, events, and codex
- Confirmation appears before irreversible actions
- The player can save and leave at every decision

## Asset pipeline

Source assets:

```text
art/
  concepts/       design targets
  source/         editable SVG and layered originals
  icons/          monochrome SVG
  atlases/        generated outputs
  audio/          source and encoded outputs
  manifests/      license, creator, hash, dimensions, alt text
```

Build requirements:

- Deterministic atlas generation
- Content hashes in the build manifest
- No runtime third-party CDN
- Explicit license and attribution record for every external asset
- Alt text stored beside asset metadata
- Pixel-density variants only where SVG is unsuitable

## Concept acceptance

A visual target is approved only if:

- A new player identifies the physical problem within three seconds.
- The key number and next action remain readable at 200% zoom.
- Grayscale and common color-vision simulations preserve meaning.
- Reduced-motion and Canvas2D fallback preserve the same information.
- The scene remains understandable from alt text alone.
