# Lunar Passage game protocol v3

## Purpose

Protocol v3 replaces the eight-action ABI v2 demo with a stateful, scene-based 10–15 minute mission. Blood remains authoritative. The browser owns presentation, audio, animation, and player-performance input only. Phaser is permitted for the presentation/gameplay layer.

## Stable action envelope

A command contains exactly:

```text
protocol: u32 = 3
command_id: bounded caller ID (JavaScript idempotency only)
expected_revision: u32
action: u32
parameter: u32
```

`action` is one of the stable action codes below. `parameter` is zero unless the action explicitly allows `0..100` performance/quality or a documented enum parameter. Blood validates the action, parameter, phase, and current state. Blood alone mutates resources, random streams, route, outcomes, and ending. Presentation never submits an outcome, resource delta, waypoint target, random draw, or ending.

The browser may retain the ordered `(action, parameter)` command log and replay it. The initial v3 ABI is intentionally stateless for robust save/reload:

```text
lp_v3_abi_version() -> u32
lp_v3_rules_version() -> u32
lp_v3_content_version() -> u32
lp_v3_max_commands() -> u32
lp_v3_observe(
  seed_lo: u32, seed_hi: u32,
  commands_ptr: u32, commands_count: u32,
  out_ptr: u32, out_words: u32
) -> u32
lp_v3_legal_actions(
  seed_lo: u32, seed_hi: u32,
  commands_ptr: u32, commands_count: u32,
  out_ptr: u32, out_words: u32
) -> u32
lp_v3_history(
  seed_lo: u32, seed_hi: u32,
  commands_ptr: u32, commands_count: u32,
  out_ptr: u32, out_words: u32
) -> u32
```

`commands_ptr` points to `commands_count * 2` consecutive little-endian u32 words: `(action, parameter)` pairs. The host allocates memory with `blood_alloc`, copies commands, calls the export, and refreshes memory views after any possible growth. `out_ptr` points to a host-allocated `u32` output array. Return `0` for invalid input or a full replay. Return the required word count for a query that needs more output capacity.

`lp_v3_observe` requires 64 output words. `lp_v3_legal_actions` returns a count followed by that many action codes in `[1, out_words)`. `lp_v3_history` returns a count followed by 8-word records in `[1, out_words)`.

Maximum commands: 160. Maximum action code: 127. Maximum parameter: 100 unless the action contract says otherwise.

## Observe layout

All words are little-endian u32. Physical values use the units below.

| Word | Value |
|---:|---|
| 0 | Protocol = 3 |
| 1 | Rules version = 3 |
| 2 | Content version = 1 |
| 3 | Valid = 1, invalid replay = 0 |
| 4 | Phase code |
| 5 | Revision |
| 6 | Route waypoint sequence (0–12) |
| 7 | Pending event code |
| 8 | Scene/beat/turn substate |
| 9 | Reserve gas grams |
| 10 | Propellant grams |
| 11 | Electrical energy watt-hours |
| 12 | Hardware condition basis points |
| 13 | Crew condition basis points |
| 14 | Science points |
| 15 | Funding credits |
| 16 | Schedule days remaining |
| 17 | Suit oxygen grams |
| 18 | Suit energy watt-hours |
| 19 | Dust ppm |
| 20 | Descent altitude meters |
| 21 | Descent vertical speed cm/s |
| 22 | Descent horizontal speed cm/s |
| 23 | Guidance confidence basis points |
| 24 | Target quality basis points |
| 25 | Landing leg load basis points |
| 26 | Landing quality: 0 unknown, 1 precision, 2 safe, 3 hard |
| 27 | Airlock pressure kPa |
| 28 | EVA x |
| 29 | EVA y |
| 30 | EVA turns |
| 31 | Objective bitfield |
| 32 | Ending code |
| 33 | Latest event code |
| 34 | Latest outcome code |
| 35 | Latest event draw ppm |
| 36 | Latest outcome draw ppm |
| 37 | State digest low |
| 38 | State digest high |
| 39 | Mission profile code |
| 40 | Pressure evidence code |
| 41 | Cargo code |
| 42 | Return policy code |
| 43 | Navigation resolution code |
| 44 | Current objective code |
| 45 | Surface objectives completed |
| 46 | Return step code |
| 47 | Debrief cause code |
| 48 | Debrief score: safety |
| 49 | Debrief score: science |
| 50 | Debrief score: cost |
| 51 | Debrief score: schedule |
| 52 | Debrief score: hardware |
| 53 | Debrief score: risk |
| 54 | Cue code for presentation/audio |
| 55 | Failure/rejection code for invalid replay |
| 56–63 | Reserved zero |

### Phase codes

1 planning, 2 launch, 3 transit, 4 lunar_approach, 5 descent, 6 surface_eva, 7 airlock_event, 8 ascent, 9 earth_return, 10 debrief.

### Pending event codes

0 none, 1 navigation_residual, 2 airlock_seal_contamination.

### Ending codes

0 not ended, 1 complete_success, 2 qualified_success, 3 safe_partial, 4 mission_failure.

## Stable action codes

| Code | Stable ID | Parameter |
|---:|---|---|
| 1 | planning.profile.margin_first | 0 |
| 2 | planning.profile.science_forward | 0 |
| 3 | planning.pressure.repeat_cycle_test | 0 |
| 4 | planning.pressure.accept_operating_limit | 0 |
| 5 | planning.cargo.seal_kit | 0 |
| 6 | planning.cargo.volatiles_instrument | 0 |
| 7 | planning.return_policy.protected | 0 |
| 8 | planning.return_policy.extended | 0 |
| 9 | planning.commit | 0 |
| 10 | launch.checkout | 0 |
| 11 | transit.commit_tli | 0 |
| 12 | transit.advance_watch | 0 |
| 13 | transit.navigation.correct_now | 0–100 alignment quality |
| 14 | transit.navigation.gather_observation | 0–100 alignment quality |
| 15 | transit.navigation.protect_free_return | 0 |
| 16 | transit.continue_lunar_coast | 0 |
| 17 | approach.capture_lunar_orbit | 0–100 capture quality |
| 18 | approach.commit_landing | 0 |
| 19 | descent.target.primary | 0 |
| 20 | descent.target.alternate | 0 |
| 21 | descent.braking.efficient | 0–100 control quality |
| 22 | descent.braking.balanced | 0–100 control quality |
| 23 | descent.braking.conservative | 0–100 control quality |
| 24 | descent.hazard.divert | 0–100 control quality |
| 25 | descent.hazard.scan | 0 |
| 26 | descent.hazard.continue_primary | 0–100 control quality |
| 27 | descent.approach.correct_drift | 0–100 control quality |
| 28 | descent.approach.vertical_priority | 0–100 control quality |
| 29 | descent.approach.preserve_propellant | 0 |
| 30 | descent.dust.trust_inertial | 0–100 control quality |
| 31 | descent.dust.reduce_rate | 0–100 control quality |
| 32 | descent.dust.shift_clear | 0–100 control quality |
| 33 | descent.commit.touchdown | 0–100 final control quality |
| 34 | descent.commit.final_correction | 0–100 final control quality |
| 35 | descent.abort | 0 |
| 36 | surface.eva.begin | 0 |
| 37 | surface.eva.move_north | 0 |
| 38 | surface.eva.move_east | 0 |
| 39 | surface.eva.move_south | 0 |
| 40 | surface.eva.move_west | 0 |
| 41 | surface.eva.collect_sample | 0–100 procedure quality |
| 42 | surface.eva.deploy_relay | 0–100 procedure quality |
| 43 | surface.eva.collect_volatiles | 0–100 procedure quality |
| 44 | surface.eva.clean_suit | 0 |
| 45 | surface.eva.return_to_lander | 0 |
| 46 | surface.eva.ingress | 0 |
| 47 | airlock.clean_and_inspect | 0–100 procedure quality |
| 48 | airlock.isolate | 0 |
| 49 | airlock.use_reserve_gas | 0 |
| 50 | airlock.shorten_surface_ops | 0 |
| 51 | return.departure.commit | 0 |
| 52 | return.ascent_rendezvous.commit | 0–100 rendezvous quality |
| 53 | return.tei.commit | 0–100 navigation quality |
| 54 | return.entry.commit | 0–100 entry quality |
| 55 | return.recover | 0 |
| 56 | mission.abort_objective | 0 |

## History records

`lp_v3_history` returns `[1 + count*8, ...]` with each record:

```text
sequence, phase_before, action_code, event_code,
outcome_code, gas_after, propellant_after, digest_low
```

JavaScript maps closed event/outcome/action codes to authored copy. History is what drives the debrief cause chain. Generated prose never enters this log.

## Scene/beat substate

- Planning: 0
- Launch: 0
- Transit: 0 before navigation event, 1 while unresolved, 2 after resolution
- Lunar approach: 0 before capture, 1 after capture
- Descent beats: 1 target, 2 braking, 3 hazard, 4 approach, 5 dust, 6 commit
- Surface EVA: x/y/turn plus objective bitfield; observe word 8 is the EVA substate (0 prep, 1 outside, 2 back at lander, 3 complete)
- Airlock event: 1 unresolved
- Return: 0 departure, 1 rendezvous, 2 TEI, 3 entry, 4 recovery

## Objective bits

1 sample collected, 2 relay deployed, 4 volatiles collected, 8 returned to lander, 16 airlock resolved, 32 crew inside, 64 landing completed.

## EVA map

The authoritative grid is 9×7. Coordinates are x=0..8 west→east and y=0..6 north→south. Lander is `(1,5)`. Sample Ridge is `(3,3)`. Relay Shelf is `(6,2)`. Volatile Outcrop is `(7,5)`. Return Cache is `(4,5)`.

Blocked cells are `(2,1), (3,1), (4,2), (4,3), (5,4), (6,4), (7,2)`. Every move costs one EVA turn and suit oxygen/energy by terrain class. Blood rejects movement outside the map or into blocked cells. Blood also rejects a move that would leave no reachable return to the lander with protected suit reserves. `return_to_lander` is legal only on the lander cell and after at least one surface objective. `ingress` is legal only at the lander cell with crew outside.

## Determinism

- Event and outcome RNG use separate named streams.
- Player-performance parameters are bounded inputs recorded in the command log.
- Presentation frame rate, pointer timing, particles, and audio never affect state.
- Replaying seed + ordered commands reproduces every projection and digest.
- A rejected action does not advance revision or consume RNG.

## Save bounds

A v3 save envelope contains protocol/rules/content versions, decimal seed, at most 160 command pairs, and local settings. It is bounded to 32 KiB, validated by replaying through Blood, and imported atomically. Malformed or unsupported saves never replace current state.
