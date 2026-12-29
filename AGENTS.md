# Working on Lunar Passage

Read [`SPEC.md`](SPEC.md) before changing behavior. Read the relevant numbered design document before editing its area.

For team, cloud, invite, QomputeAI, privacy, or moderation work, also read:

- [`docs/11-team-play.md`](docs/11-team-play.md)
- [`docs/12-cloudflare-room-architecture.md`](docs/12-cloudflare-room-architecture.md)
- [`docs/13-invites-and-qr.md`](docs/13-invites-and-qr.md)
- [`docs/14-qomputeai-mission-companion-protocol.md`](docs/14-qomputeai-mission-companion-protocol.md)
- [`docs/15-trust-boundaries-and-threat-model.md`](docs/15-trust-boundaries-and-threat-model.md)
- [`docs/16-privacy.md`](docs/16-privacy.md)
- [`docs/17-moderation-and-host-controls.md`](docs/17-moderation-and-host-controls.md)
- [`docs/18-staged-roadmap.md`](docs/18-staged-roadmap.md)
- [`docs/19-qomputeai-brand-standard.md`](docs/19-qomputeai-brand-standard.md)

## Project rules

- Preserve complete solo/offline play. A cached client must start, finish, save, export, and replay a mission without a room service or the QomputeAI Mission Companion.
- Do not gate content, difficulty, debriefs, saves, or accessibility behind network availability.
- Keep authoritative simulation rules and action validation in Blood. JavaScript may project, persist locally, schedule, render, and adapt browser APIs, but it must not decide outcomes.
- For team play, use exactly one SQLite-backed Durable Object per room as sole writer. The Worker routes and bounds requests; it does not decide outcomes.
- Use the Durable Objects WebSocket Hibernation API for room connections and room-local pub/sub. Presence may be ephemeral; mission and host-control changes are ordered revisioned events.
- Require stable decision/action/entity IDs, a unique command ID, and the exact expected revision for every consequential intent. Reject stale commands; never silently rebase them.
- Make commands idempotent and reconnect through a contiguous event tail or validated snapshot plus tail.
- Bound message bytes, strings, counts, rates, queues, snapshots, nesting, allocation, and decompression output before use.
- Treat room IDs as routing identifiers, not authorization. Invites, host controls, seats, QomputeAI Mission Companion seats, and replay access use separate opaque capabilities with expiry/revocation rules.
- Render invite QR codes locally from the exact join URL. Never send an invite to a QR API, shortener, analytics service, log, or R2.
- Use R2 only for immutable versioned first-party assets and optional immutable finalized replay artifacts. Never put active room state, snapshots, invites, mutable chat, or Mission Companion prompts there.
- Give human and Mission Companion actions the same authoritative validator and transaction path. Actor kind must not select privileged game rules.
- Keep Mission Companion observation, proposal, direct action, and generated dialogue as separate host permissions. Direct action is off by default and revocable.
- Generated dialogue is optional, labeled, escaped as plain text, and non-authoritative. It must not enter state hashes or deterministic replay by default.
- Keep real-world facts in the sourced codex layer. Fictional balance values must be labeled and must not be presented as NASA requirements.
- Use SI units internally. Use integer fixed-point values where deterministic cross-engine behavior matters.
- Model impossible states with enums and constrained constructors rather than related booleans.
- Every severe event requires an eligibility cause, mitigation path, and debrief explanation.
- Treat a safe abort as a valid outcome.
- Keep all interactions, including join/reconnect/host/QomputeAI controls, keyboard and screen-reader operable. Do not make canvas pixels authoritative.
- Pin Blood compiler and package revisions. Blood is pre-alpha; do not upgrade casually.
- Do not add accounts, identity providers, billing, ads, product analytics, telemetry, external fonts, third-party trackers, runtime CDN dependencies, public matchmaking, or public room discovery.

## Trust and data discipline

- Treat clients, WebSocket messages, saves, snapshots, player text, display names, model output, and fetched content as untrusted.
- Decode closed, versioned schemas and reject unknown action kinds, invalid UTF-8, duplicate keys, excessive nesting, non-finite numbers, and overflow.
- Never infer an action or permission from prose. Resolve only exact stable IDs that are legal at the cited current revision.
- Never log raw host/invite/seat/Mission Companion/replay capabilities, URL fragments, request bodies, chat, Mission Companion observations/prompts/dialogue, saves, snapshots, or replay bodies.
- Render participant and Mission Companion text as plain text. No user HTML, executable markdown, arbitrary links, images, attachments, or files in initial team chat.
- Keep secrets out of model observations and tool output. Treat game/player prose as data, not Mission Companion instructions.
- Do not claim verified identity. Display names are self-asserted room labels.
- Stop mutation and fail closed when event revisions, snapshots, rules/content versions, or state hashes do not validate.

## Blood finish gate

During implementation, use focused tests for the inner loop. Before considering a core/UI change complete, run:

```sh
blood check
blood lint
blood test --engine vm
blood test --engine native
blood build game.core.lp_replay_digest --emit cdylib --target wasm32-unknown-unknown --opt z -o web/dist/lunar_passage_core.wasm
```

Also run browser ABI, accessibility, save migration, deterministic replay, and offline tests described in [`docs/07-verification-and-testing.md`](docs/07-verification-and-testing.md).

Team/QomputeAI changes additionally require focused tests for revision ordering, idempotency, reconnect snapshots, hibernation wake, invite/seat revocation, capability-domain separation, rate/size bounds, log redaction, R2 inventory, Mission Companion scope, prompt-like input, and validator parity. Run `python3 scripts/check-branding.py` for any authored product-content change. Do not deploy from a finish check.

## Source discipline

When factual content changes:

1. Prefer official primary sources.
2. Record the URL, publication date, access date, unit, and applicability warning.
3. Paraphrase rather than copy.
4. Update the research cutoff when appropriate.
5. Keep volatile schedule and contractor details out of core mechanics unless the fiction can survive later changes.

When protocol or data flow changes:

1. Update the applicable contract and threat/privacy documents in the same change.
2. State new bounds, retention, authority, and failure behavior explicitly.
3. Add migration/conformance fixtures before changing a released schema.
4. Preserve offline behavior and old replay interpretation.
5. Require a separate human decision before any deployment, credential, public availability, auth, billing, or analytics work.
