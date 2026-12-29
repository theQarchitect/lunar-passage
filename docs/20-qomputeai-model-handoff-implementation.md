# QomputeAI Mission Companion model handoff implementation

## Decision

Lunar Passage does not download or store a second model file. The browser isolates origin-private file system (OPFS) and cache storage by origin, so the Lunar Passage origin cannot safely inspect, read, or infer the contents of `https://qichat.ai` storage. The integration therefore does not attempt cross-origin cache detection.

QiChat remains the local model host. The user opens QiChat and loads its default **Gemma 4 E4B · Q4_K_M** model. In QiChat Settings → Tools, the user connects the Lunar Passage site. QiChat then invokes the versioned WebMCP tools that Lunar Passage registers through `document.modelContext`. If QiChat already has the pinned model in its own origin storage, QiChat's existing loader reuses it. If it does not, QiChat obtains and loads the model at its own origin. Lunar Passage neither reads those bytes nor downloads another copy.

This is a user-directed handoff. Lunar Passage provides an ordinary “Open QiChat” link and never automatically navigates. The connection state means that a registered tool has been called; it is not a claim that Lunar Passage inspected QiChat's model cache.

## Verified model pin

The integration metadata was checked against QiChat's checked-in `web/src/lib/model-pins.json`, `web/src/lib/variants.js`, and model notice:

| Field | Pinned value |
|---|---|
| QiChat origin | `https://qichat.ai` |
| Default variant | Gemma 4 E4B · Q4_K_M |
| File | `QomputeAI-Google-Gemma-4-E4B-it-q4_k_m.gguf` |
| Size | 5,335,291,136 bytes |
| SHA-256 | `0cb0a99d3efa5e9b4ea63b52fe47eb6eac102a3bcab38ea4013b0390f606110e` |
| License | Apache-2.0 |

Lunar Passage pins this metadata for disclosure and compatibility. It does not fetch the GGUF file or call a remote model API.

## Browser modules

- `web/model-metadata.mjs` owns the verified pin and handoff wording.
- `web/blood-wasm-adapter.mjs` loads `web/dist/lunar_passage_core.wasm`, verifies Blood ABI v2 and rules v2, and owns only the seed and compact ordered action-code log.
- `web/mission-companion.mjs` registers the four protocol-v2/revision-2 WebMCP tools and enforces closed inputs, exact state revisions, host scope, confirmation, and proposal-only defaults.
- `web/mission-companion-ui.mjs` renders accessible readiness, fallback, connection, model, storage-isolation, and user-directed handoff state.
- `web/prototype/mission-companion-bootstrap.mjs` wires the prototype to the local Wasm module. It performs no model download and no automatic navigation.

## Blood ABI v2 action mapping

The JavaScript mapping is an ABI adapter for `game-core/replay.blood`; it does not decide whether an action is legal. `lp_legal_actions` supplies the legal bitmask, and `lp_replay_revision` plus `lp_replay_digest` must validate the appended action log before a mutation is accepted.

| ABI code | Stable action ID |
|---:|---|
| 1 | `planning.profile.margin_first` |
| 2 | `planning.profile.science_forward` |
| 3 | `planning.pressure.repeat_cycle_test` |
| 4 | `planning.pressure.accept_operating_limit` |
| 5 | `planning.cargo.seal_kit` |
| 6 | `planning.cargo.volatiles_instrument` |
| 7 | `planning.commit` |
| 8 | `transit.advance_watch` |
| 9 | `event.seal.clean_and_inspect` |
| 10 | `event.seal.isolate_airlock` |
| 11 | `event.seal.use_reserve_gas` |
| 12 | `event.navigation.correct_now` |
| 13 | `event.navigation.gather_observation` |
| 14 | `event.navigation.protect_free_return` |
| 15 | `mission.abort_objective` |

ABI v2 preserves the stateless eight-action log from ABI v1. A full demo uses all eight slots when the player explicitly selects profile, evidence, and cargo before commit, then advances and resolves both seeded anomalies. The second resolution ends automatically, so no ninth completion action is needed. The adapter rejects a ninth action instead of inventing a JavaScript transition.

ABI v2 adds read-only scalar exports for selected profile/evidence/cargo, watch, four resources, objective state, ending class, latest event/outcome and random draws, and compact debrief event/outcome/cause codes. The adapter maps these closed numeric enums to stable IDs. Blood remains the only code that selects events, applies costs, classifies endings, or constructs the causal debrief.

### ABI v2 projection codes

| Projection | Codes |
|---|---|
| profile | `1 margin_first`, `2 science_forward` |
| evidence | `1 repeat_cycle_test`, `2 accept_operating_limit` |
| cargo | `1 seal_kit`, `2 volatiles_instrument` |
| event | `0 none`, `1 cabin_seal_trend`, `2 navigation_residual` |
| objective | `1 open`, `2 reduced` |
| ending | `0 in_progress`, `1 complete_success`, `2 qualified_success`, `3 safe_partial` |
| debrief cause | `0 none`, `1 full_objectives_preserved`, `2 margins_reduced`, `3 airlock_isolated`, `4 safe_abort` |

Outcome codes are compact authored records: `1/2` clean-and-inspect success/degradation, `3` isolate airlock, `4` reserve-gas response, `10` correct navigation, `11` gather observation, `12` protect free return, `20/21` seal/navigation event selection, and `30` safe abort. The adapter exposes these as data and does not interpret them into effects.

The ABI exports resource values in grams, basis points, and fictional science milli-points. Invalid replays retain the existing fail-closed sentinels: digest `0`, revision or `u64` scalar `u64::MAX`, and enum code `0` where `0` is not a valid live value.

## Tool and authority profile

The page exposes these exact IDs:

- `lunar_passage.observe`
- `lunar_passage.legal_actions`
- `lunar_passage.propose_action`
- `lunar_passage.act`

Every tool is protocol 2, tool revision 2, has a closed input schema, and is exposed to `https://qichat.ai`. Observe and legal-actions are read-only. Observe includes the bounded ABI-v2 plan, watch, resource, objective, latest-record, ending, and debrief projection. Propose-action records advisory data without changing the Blood action log. Act is marked consequential, starts disabled, requires a host-granted action scope, checks the exact decision and revision, and sends only a stable action ID through the Blood replay validator. Planning commit and objective abort additionally require host confirmation.

Generated model prose remains labeled, optional, untrusted, and non-authoritative. It cannot create an action, expand scope, alter a state digest, or enter deterministic replay by default.

## Verification

Run the focused browser-module and real-Wasm tests with:

```sh
node --test --test-reporter=spec web/test/mission-companion.test.mjs
```

The test covers the model pin, real Wasm legal actions, stale revisions, registration schemas, QiChat origin exposure, proposal-only default, host gating, unsupported WebMCP fallback, waiting-for-first-tool-call state, and explicit-link/no-auto-navigation behavior.
