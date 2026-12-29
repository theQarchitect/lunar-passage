# Research and primary sources

**Research cutoff:** 2026-12-27

This file separates real-world references from fictional gameplay values. Artemis architecture and schedules change. The game uses fictional missions so a program update does not invalidate its rules.

Source material below is paraphrased for licensing compliance. Follow the linked originals for authoritative wording, context, and revision status.

## Blood

### Language and stability

- [Blood repository README](https://github.com/anomalyco/blood/blob/5428bcbc1f21a5d0383860e06a2f138682fb8858/README.md)  
  Blood compiles to native code and WebAssembly and includes UI, property testing, model checking, and typed effects. The project identifies itself as early pre-alpha and does not promise backward compatibility before 1.0.

- [Blood language guide](https://github.com/anomalyco/blood/blob/5428bcbc1f21a5d0383860e06a2f138682fb8858/docs/guide/language.md) and [ownership guide](https://github.com/anomalyco/blood/blob/5428bcbc1f21a5d0383860e06a2f138682fb8858/docs/guide/ownership.md)  
  Basis for package structure, enums for valid states, borrow/move conventions, views, and reusable buffers.

- [Packages guide](https://github.com/anomalyco/blood/blob/5428bcbc1f21a5d0383860e06a2f138682fb8858/docs/guide/packages.md)  
  Basis for explicit capabilities, compiler pinning, package locking, and full-commit dependency pins.

### Browser UI and WebAssembly

- [`ui` README](https://github.com/anomalyco/blood/blob/5428bcbc1f21a5d0383860e06a2f138682fb8858/pkg/ui/README.md)  
  Documents state/update UI, controls, stable keys, accessibility support, headless tests, and the `v.canvas` limit of 256 strokes and 128 triangles.

- [`ui.web` README](https://github.com/anomalyco/blood/blob/5428bcbc1f21a5d0383860e06a2f138682fb8858/pkg/ui/web/README.md)  
  Documents the zero-import browser adapter, growable frame planes, accessibility projection, portal placement, and input/edit bridge.

- [`ui-preview` README](https://github.com/anomalyco/blood/blob/5428bcbc1f21a5d0383860e06a2f138682fb8858/tools/ui-preview/README.md)  
  Documents the official Wasm UI wrapper, frame header, growable buffers, scheduling, focus IDs, text editing, WebGPU/Canvas2D rendering, and trap handling.

- [FFI and WebAssembly guide](https://github.com/anomalyco/blood/blob/5428bcbc1f21a5d0383860e06a2f138682fb8858/docs/guide/ffi.md) and [targets](https://github.com/anomalyco/blood/blob/5428bcbc1f21a5d0383860e06a2f138682fb8858/docs/targets.md)  
  Basis for `wasm32-unknown-unknown`, exported memory, C-compatible slices, JavaScript `BigInt` for `u64`, refreshing views after memory growth, and `wasm-ld` requirements.

### Testing and verification

- [Testing guide](https://github.com/anomalyco/blood/blob/5428bcbc1f21a5d0383860e06a2f138682fb8858/docs/guide/testing.md) and [`pkg/verify` README](https://github.com/anomalyco/blood/blob/5428bcbc1f21a5d0383860e06a2f138682fb8858/pkg/verify/README.md)  
  Basis for seeded tapes, shrinking, replay tokens, finite state exploration, liveness/refinement options, mutation gates, and the distinction between `.Proved`, `.Bounded`, `.Sampled`, `.Violated`, and `.Unknown`.

## Current Artemis architecture

NASA announced a revised architecture in 2026. The game does not require the player to reproduce that exact sequence, but the codex should explain the current snapshot.

- [NASA Strengthens Artemis, Adds Mission, Refines Overall Architecture](https://www.nasa.gov/directorates/esdmd/nasa-strengthens-artemis-adds-mission-refines-overall-architecture/), 2026-03-03  
  NASA described Artemis III as a 2027 low-Earth-orbit lander demonstration, targeted Artemis IV for a first landing in 2028, and described Artemis V as a later 2028 surface mission and Moon-base start. These are planning targets, not guaranteed dates.

- [NASA Human Exploration Architecture, Volume 01: Artemis](https://ntrs.nasa.gov/citations/20260011921), 2026-12-17  
  Primary architecture snapshot for mission sequence, transportation, surface capability progression, and exploration objectives.

- [NASA Human Landing Systems reference](https://www.nasa.gov/reference/human-landing-systems-2/) and [2028 lander development update](https://www.nasa.gov/missions/artemis/nasa-partners-accelerate-lander-development-for-2028-moon-missions/), 2026-10-26  
  Basis for the current provider-dependent landing profiles, two crew descending while two remain in Orion, early short surface sorties, and the requirement for uncrewed demonstrations.

### Design use

- Model a dependency chain across crew vehicle, lander, suits, relay, and ground preparation.
- Treat mission architecture as uncertain and date-stamped.
- Keep provider-specific tanker counts, dates, and contracts out of core balance.
- Use “no immediate rescue” as a reason to protect abort options, not as sensational threat text.

## Launch vehicle and crew vehicle

- [NASA Space Launch System reference](https://www.nasa.gov/reference/space-launch-system/)  
  Public Block 1 reference includes more than 27 metric tonnes toward the Moon, approximately 39,100 kN launch thrust, and a launch mass around 2.61 million kg. Later configuration figures may describe plans that have changed; the game does not use them as a hard current mission model.

- [Orion by the Numbers, 2026 edition](https://www.nasa.gov/wp-content/uploads/2026/01/orion-by-the-numbers-2026b.pdf) and [NASA crew module reference](https://www.nasa.gov/reference/crew-module/)  
  Useful scale anchors include four crew, up to 21 days undocked endurance, about 9.34 m³ habitable volume, about 11 kW solar-array power, and a cited 100 kg lunar-return payload allowance.

### Design use

- Constrain crew volume and duration.
- Make return sample mass a real trade-off.
- Use fictional payload allocations instead of pretending public launcher capacity equals playable cargo mass.

## Human landing systems and economics

- [NASA OIG: NASA’s Management of the Human Landing System Contracts](https://oig.nasa.gov/audits/nasas-management-of-the-human-landing-system-contracts/), 2026-03-10  
  The audit reported nearly $7 billion obligated since program start and more than $18 billion projected through FY2030 at that snapshot. It identified technical and schedule risks around cryogenic transfer/storage, launch cadence, interfaces, manual control, certification, and demonstrations.

- [NASA FY2027 budget request](https://www.nasa.gov/wp-content/uploads/2026/04/fiscal-year-2027-full-budget-request.pdf)  
  Public budget context for exploration, transportation, landers, and surface mobility. Requested amounts are not enacted spending and should never become direct game prices.

- [NASA OIG Artemis campaign systems memorandum](https://oig.nasa.gov/wp-content/uploads/2026/06/interim-memo-ml-26-002-nasas-management-of-programs-and-projects-after-mission-termination-artemis-campaign-systems.pdf), 2026-06-24  
  Context for architecture changes and terminated or repurposed development work.

### Design use

- Use fictional credits and schedule/workforce constraints.
- Show that tests, interfaces, demonstrations, and supply chains cost time as well as money.
- Keep named contractors and current political decisions in optional dated codex entries, not event villains.

## Gateway

- [NASA Gateway FAQ](https://www.nasa.gov/gateway-frequently-asked-questions/)  
  Legacy design reference includes a roughly 63-tonne assembled station, about 125 m³ habitable volume, up to four early crew, approximately 60 kW from the power/propulsion element, and a near-rectilinear halo orbit with a roughly 6.5-day period.

Gateway is not required in the current first-landing sequence described by the 2026 architecture snapshot. It may appear only as a clearly labeled legacy/alternate campaign branch.

## Suits and EVA

- [NASA OIG: Acquisition of Next Generation Spacesuit Services](https://oig.nasa.gov/wp-content/uploads/2026/04/final-report-ig-26-006-nasas-acquisition-of-next-generation-spacesuit-services.pdf), 2026-04-20  
  Context for the $3.1 billion contract ceiling, provider concentration, schedule risk, and unresolved interoperability concerns at that snapshot.

- [NASA Human Exploration Architecture, Volume 01](https://ntrs.nasa.gov/citations/20260011921)  
  Distinguishes early sortie and later broader-capability surface suits and emphasizes dust mitigation and vehicle integration.

### Design use

Track suit oxygen, carbon-dioxide removal, cooling, battery, integrity, communications, mobility, dust, and emergency reserve. Public sources do not provide an authoritative complete per-EVA consumables table for the specific fictional system, so gameplay capacities are labeled balance values.

## Lunar south-pole environment

- [NASA: Shadows Near the Moon’s South Pole](https://science.nasa.gov/resource/shadows-near-the-moons-south-pole/)  
  At the poles the Sun remains near the horizon, and distant terrain can cast long shadows. Permanently shadowed regions may receive no direct sunlight across long lunar cycles.

- [NASA Lunar Surface Data Book](https://ntrs.nasa.gov/citations/20250002845), 2025-03-18  
  Environmental and terrain reference. It includes very low permanently shadowed-region temperatures and slope distributions for high southern latitudes.

### Design use

- Site-specific illumination and darkness intervals
- Long shadows, glare, and black terrain occlusion
- Stored energy and mast-height trade-offs
- Slope, rocks, and route uncertainty
- Extreme cold in permanently shadowed regions

Do not claim that one authored site reproduces a specific real landing ellipse.

## Radiation

- [NASA-STD-3001 Volume 1, Revision C](https://standards.nasa.gov/sites/default/files/standards/NASA/C/nasa-std-3001-vol-1-rev-c-signature.pdf), approved 2023  
  Public health standard context includes a career effective-dose limit below 600 mSv and a design-reference solar-particle-event effective dose below 250 mSv, along with habitat design guidance.

### Design use

- Separate background dose from episodic solar events.
- Model warning time, shelter, shielding, and EVA exposure.
- Present standards as context, not as a “safe until exactly this number” health bar.

## Lunar dust

- [NASA: What Hazards Are Caused by Lunar Regolith?](https://science.nasa.gov/biological-physical/what-hazards-are-caused-by-lunar-regolith/), 2025  
  Describes angular, electrostatically adhesive grains and risks to mechanisms, seals, optics, thermal systems, and respiratory health.

- [NASA-STD-3001 Volume 2, Revision E](https://ntrs.nasa.gov/api/citations/20250004555/downloads/NASA-STD-3001%20Vol%202%20Rev%20E%20FINAL_05022025.pdf), approved 2025-05-01  
  Public standard context for controlling fine particulate exposure in habitable systems.

### Design use

Dust accumulates separately on suits, joints, seals, radiators, optics, arrays, tools, and cabin filters. Cleaning costs time and consumables. Dust is not one generic status penalty.

## Life support and logistics

- [NASA Logistics Rates and Assumptions for Future Human Spaceflight Missions Beyond LEO](https://ntrs.nasa.gov/citations/20230012635), 2023-09  
  Conceptual planning rates, explicitly not program requirements. Useful figures for the cited reference crew member include 0.84 kg/day surface oxygen, approximately 3.20 kg/day gross routine surface water before recycling, 1.08 kg/day carbon-dioxide output, 2.39 kg/day ordinary packaged food, and 2.94 kg/day on an EVA day.

- [NASA Achieves Water Recovery Milestone on ISS](https://www.nasa.gov/missions/station/iss-research/nasa-achieves-water-recovery-milestone-on-international-space-station/)  
  The ISS demonstrated about 98% overall water recovery with a brine processor. This does not imply that an early lunar vehicle carries the same system.

### Design use

- Build a detailed ledger but display a forecasted limiting margin.
- Make recycling equipment-specific.
- Model spares as coverage against uncertain failures, not a universal daily rate.
- Label all capacity and reliability values in the fictional scenario pack.

## Mission-route scale context

- [NASA Moon Facts](https://science.nasa.gov/moon/facts/), undated page, accessed 2026-12-27  
  Public mean scale context: the Moon is about 384,400 km from Earth on average and has an approximate radius of 1,740 km. Route data converts these context figures to metres. Mean distance does not define one trajectory, and the game's maneuver ranges remain fictional.

- [BIPM SI Brochure, 9th edition](https://www.bipm.org/en/publications/si-brochure), 2019, accessed 2026-12-27  
  Source for the exact SI speed of light, 299,792,458 m/s. The game derives ideal one-way vacuum signal-delay bands from authored distance ranges. Real communications also include geometry, relay, network, scheduling, and processing delays.

- [NASA Artemis II Map](https://www.nasa.gov/missions/artemis/artemis-ii-map/), 2023-02-28, accessed 2026-12-27  
  Dated public context for a crewed deep-space test around the Moon. It is not the source of Lunar Passage landing waypoints, burn targets, timing, or telemetry.

### Design use

The authored route runs from Earth launch through parking orbit, translunar injection, a free-return checkpoint, lunar arrival/capture, landing, surface operations, ascent/rendezvous, Earth return, entry, and recovery. Parking-orbit altitude, velocity bands, sphere-of-influence boundary, landing corridor, entry interface, and all timings are explicitly fictional scenario values. The map must say that it is neither live nor measured NASA mission telemetry.

## Source governance

Every codex record must include:

```text
id
claim_summary
source_title
source_url
publisher
publication_date
accessed_date
revision/status
units
applicability
volatility
reviewer
```

Review cadence:

- Check links and architecture claims before each public release.
- Update volatile schedule/contract facts at least every six months while maintained.
- Never silently rewrite old save outcomes when source facts change; version content packs.
- Archive the exact factual summary used by each released content pack.
