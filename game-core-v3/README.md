# game.core_v3

Authoritative Blood implementation of the Lunar Passage protocol v3 contract in
`protocol/game-v3-contract.md`. The package is deterministic: a 64-bit seed and
the ordered `(action, parameter)` command log are the only inputs.

## Layout

- `types.blood` — stable action/phase/event/ending codes and state shapes.
- `rng.blood` — independent event and outcome Park-Miller streams.
- `map.blood` — authoritative 9x7 EVA grid, terrain costs, and return-cost closure.
- `rules.blood` — parameter class, resource costs, phase legality, EVA protection,
  airlock eligibility, and return-gate policy.
- `simulation.blood` — every action, descent beats, EVA, airlock, return, ending,
  debrief, strict replay, and causal history.
- `digest.blood` — deterministic FNV-1a state digest.
- `projection.blood` — exact 64-word observe projection, legal actions, history.
- `abi.blood` — `lp_v3_*` wasm exports and native entry point.
- `v3_tests.blood` — phase, event-order, EVA, ending, rejection, replay, and
  256-seed tests.
- `smoke/fixtures.json` — exact initial and 55-command mission outputs.
- `smoke/smoke.cjs` — Node integration test and report writer.

## Build

Run from the workspace root with the pinned compiler and linker:

```sh
BLOOD_WASM_LD="$PWD/.tools/lld-bottle/lld/23.1.8/bin/wasm-ld" \
  .tools/blood-0.0.25/blood build game.core_v3.lp_v3_observe \
  --emit cdylib --target wasm32-unknown-unknown --opt z \
  -o game-core-v3/target/lunar_passage_v3.wasm
```

The module has zero imports. It exports `memory`, `blood_alloc`, `blood_free`,
and the protocol functions `lp_v3_abi_version`, `lp_v3_rules_version`,
`lp_v3_content_version`, `lp_v3_max_commands`, `lp_v3_observe`,
`lp_v3_legal_actions`, and `lp_v3_history`.

## Verify

```sh
.tools/blood-0.0.25/blood check
.tools/blood-0.0.25/blood lint
.tools/blood-0.0.25/blood test --engine vm
.tools/blood-0.0.25/blood test --engine native
node game-core-v3/smoke/smoke.cjs
```

Regenerate the exact fixtures only after an intentional protocol-affecting
change:

```sh
node game-core-v3/smoke/generate-fixtures.cjs
node game-core-v3/smoke/smoke.cjs
```

`smoke/report.json` records the wasm hash, exports, fixture revision/ending,
and each integration check.

## Integration notes

- Command buffers contain `commands_count * 2` little-endian u32 words:
  `(action, parameter)` pairs. Replay assigns expected revision `i` to pair
  `i`, so a caller revision mismatch can never be silently rebased.
- `lp_v3_observe` writes exactly 64 words on success and returns 64. If the
  output capacity is below 64 it returns 64 without writing. An invalid replay
  writes a 64-word diagnostic projection with word 3 = 0 and the failure code in
  word 55, then returns 0. Invalid input returns 0.
- `lp_v3_legal_actions` and `lp_v3_history` return their required word count
  (`1 + count` and `1 + count*8`) and do not write when capacity is short.
- Failure codes in observe word 55: 1 too many commands, 2 invalid action,
  3 invalid parameter, 4 illegal action/state, 5 stale revision, 6 invalid
  output.
- Transit presents two anomalies. The first is selected by the event stream
  from planning pressure/cargo; the second is the other anomaly. This is why a
  mission can resolve navigation then seal, or seal then navigation. Airlock
  response actions 47–50 are legal in Transit only while the seal anomaly is
  pending, and in `airlock_event` after EVA.
- Descent abort (35) is legal while propellant/energy remain, transitions to
  the ascent rendezvous step, and skips surface objectives. A hard landing is
  survivable; only the warned extreme touchdown state produces vehicle loss.
- EVA movement uses the contract grid exactly. Terrain costs are:
  class 0 = 160 g O2 / 40 Wh, class 1 = 220 g / 60 Wh, class 2 = 280 g / 80 Wh,
  class 3 = 240 g / 65 Wh. A move is rejected if the shortest return to the
  lander would leave less than 400 g O2 and 120 Wh protected reserve.
- Debrief score words 48–53 are basis-point-style 0..10000 values. Cue word 54
  is a stable presentation hint, not an authoritative outcome. Latest outcome
  codes are assigned per action family (10–12 navigation, 20–36 descent,
  40–48 EVA/airlock, 50–54 airlock response, 60–65 return, 70 abort, 90 loss).

No protocol contract correction was required.