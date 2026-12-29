# QomputeAI Mission Companion protocol

## Purpose and boundary

The QomputeAI Mission Companion may help a room inspect state, identify legal options, and propose or, with explicit host permission, commit an action. It may be powered by or connected through the internal QiChat/WebMCP adapter, but the game protocol is transport-neutral and versioned.

The Mission Companion is optional. Team rooms work without it, and solo/offline play never requires a model. The game does not send room state to a model merely because Mission Companion support exists.

Generated dialogue is optional, labeled, and non-authoritative. It can be hidden or disabled without changing state, legal actions, probabilities, turn order, or debrief results.

## Core rule

The Mission Companion does not edit state and does not receive a privileged action interface. It can only:

1. Observe a bounded semantic projection.
2. Request the current legal action set.
3. Propose one legal action for a human to review.
4. Submit an action when the host has explicitly enabled direct action for the Mission Companion seat.

Every submitted Mission Companion action goes through the same room capability checks, expected-revision check, closed action decoder, role scope, and authoritative game validator as a human action. The event log identifies the actor as a QomputeAI Mission Companion seat.

## Stable identity and revision contract

All protocol objects use stable machine IDs, not localized labels:

- `room_id`: opaque room route ID
- `seat_id`: room-scoped actor ID
- `decision_id`: current decision instance
- `entity_id`: crew, component, resource, site, objective, or item ID
- `action_id`: legal action kind/choice ID
- `command_id`: caller-generated idempotency ID
- `revision`: exact authoritative room revision
- `rules_version` and `content_hash`: interpretation boundary

Names and prose are display fields only. The Mission Companion must echo the exact current `revision` and stable `action_id` when proposing or acting. The server never resolves an action from free-form prose.

## Tool surface

The game page may expose these WebMCP-compatible tools. Equivalent adapters must preserve the schema and semantics.

### Implemented local browser profile

The focused browser prototype registers these exact stable IDs through `document.modelContext`: `lunar_passage.observe`, `lunar_passage.legal_actions`, `lunar_passage.propose_action`, and `lunar_passage.act`. Each uses protocol 2, tool revision 2, and a closed input schema with `additionalProperties: false`. Registration exposes the tools to the exact QiChat origin `https://qichat.ai`; observe and legal-actions are read-only, while act is consequential.

For the local prototype, `web/blood-wasm-adapter.mjs` verifies ABI v2 and rules v2 in `web/dist/lunar_passage_core.wasm`. It keeps a seed and at most eight compact action codes, matching the stateless ABI. Legal actions come from `lp_legal_actions`. Act appends an ABI-v2 action code only when `lp_replay_revision` and `lp_replay_digest` accept the log and advance exactly one revision. Read-only Blood exports project the selected plan, watch, resources, objective state, ending, latest event/outcome record, and compact debrief causes. JavaScript maps numeric codes to stable IDs but does not duplicate phase, event, resource, ending, or outcome rules. Unknown, illegal, stale, or ninth actions fail without mutation.

The implementation starts with observation and proposals enabled for the connected companion surface and direct action disabled. Only the host-control method can enable direct action, and it must supply named action scopes. Planning commit and objective abort additionally require confirmation. This local policy demonstrates the browser boundary; a team-room release must still apply room capabilities, revocation, one-writer ordering, and the same validator path described elsewhere in this protocol.

### `lunar_passage.observe`

Read-only. Returns a bounded, role-filtered semantic projection.

Input:

```json
{
  "protocol": 2,
  "since_revision": 120,
  "focus": ["decision", "resources", "crew"]
}
```

Output includes:

```json
{
  "protocol": 2,
  "room_id": "room_...",
  "seat_id": "seat_ai_...",
  "revision": 123,
  "rules_version": "...",
  "content_hash": "sha256:...",
  "phase_id": "descent",
  "decision_id": "decision.descent.3",
  "summary": {},
  "entities": [],
  "recent_events": [],
  "truncated": false
}
```

It excludes hidden random state, unrevealed event candidates, invite/seat capabilities, network metadata, private local settings, and chat not explicitly included by room policy.

### `lunar_passage.legal_actions`

Read-only. Returns actions legal for the Mission Companion seat at one exact revision.

Input:

```json
{
  "protocol": 2,
  "at_revision": 123,
  "decision_id": "decision.descent.3"
}
```

Each result includes stable action ID, typed parameter schema, resource forecast already visible to humans, required authority, and whether host confirmation is required. An empty set is valid.

### `lunar_passage.propose_action`

Advisory and non-authoritative. Records or broadcasts a bounded proposal but does not mutate mission state.

Input:

```json
{
  "protocol": 2,
  "at_revision": 123,
  "decision_id": "decision.descent.3",
  "action_id": "descent.divert_east",
  "parameters": {},
  "rationale": "Preserves leg-load margin while retaining abort reserve."
}
```

The service verifies that the referenced action was legal at that revision before showing the proposal. A proposal becomes stale when the room revision or decision changes. Humans can accept it only by sending their own authoritative intent.

### `lunar_passage.act`

Consequential. Available only to an active Mission Companion seat with host-enabled direct-action scope.

Input:

```json
{
  "protocol": 2,
  "command_id": "cmd_...",
  "expected_revision": 123,
  "decision_id": "decision.descent.3",
  "action_id": "descent.divert_east",
  "parameters": {}
}
```

The result is an accepted revision range or a stable rejection such as `stale_revision`, `action_not_legal`, `scope_denied`, `confirmation_required`, `room_paused`, or `rate_limited`. Tool text never claims success before the authoritative acceptance response.

## QiChat/WebMCP adapter attribution

QiChat can consume external page tools through `document.modelContext` when the user explicitly connects the game site and the game exposes the tools to QiChat's origin. This is technical adapter attribution, not a player-facing brand.

### Local model host and origin isolation

The pinned QiChat default for this integration is **Gemma 4 E4B · Q4_K_M**, file `QomputeAI-Google-Gemma-4-E4B-it-q4_k_m.gguf`, size 5,335,291,136 bytes, SHA-256 `0cb0a99d3efa5e9b4ea63b52fe47eb6eac102a3bcab38ea4013b0390f606110e`, Apache-2.0. These values were verified from QiChat's checked-in variant metadata, model pin, and notice.

QiChat is the local model host. Browser OPFS and caches are isolated by origin, so Lunar Passage cannot inspect, read, or infer whether `https://qichat.ai` has cached the model. Lunar Passage does not download a second copy and does not attempt unsupported cross-origin cache detection. The UI directs the user to QiChat to obtain/load the model and then to **Settings → Tools** to connect the Lunar Passage site. If QiChat already has the file, QiChat's own loader reuses it. The game displays an ordinary “Open QiChat” link and never navigates automatically. See [the focused implementation note](20-qomputeai-model-handoff-implementation.md).

The intended profile is:

- `observe` and `legal_actions`: `readOnlyHint: true`
- `propose_action`: non-read-only but not mission-consequential; user visibility remains required
- `act`: `consequentialHint: true`
- External tool output: untrusted data, fenced from model instructions
- Direct action: off by default
- Tool names and schemas: pinned and versioned

For cross-origin connected-site use, the host creates a one-use, role-bounded Mission Companion invite. The connected game page exchanges it for a Mission Companion seat capability. The invite is short-lived and revocable. QiChat's current connected-site design may retain the connected URL in that browser profile, so the game must clear the token fragment promptly and the host must be able to revoke the resulting Mission Companion seat.

A browser or QiChat configuration that cannot supply the current room capability may still use copied observations for advisory conversation, but it cannot act.

## Host consent and action policy

The host controls the Mission Companion in separate steps:

1. **Allow observation:** the Mission Companion may inspect the same bounded projection available to its assigned role.
2. **Allow proposals:** the Mission Companion may post proposals for humans.
3. **Allow direct action:** the Mission Companion may call `act` in named scopes.
4. **Confirmation policy:** confirm every action, confirm high-impact actions, or permit bounded routine actions.

The UI never folds these into one checkbox. Direct action expires at room end and can be revoked immediately. A newly joined Mission Companion seat starts proposal-only.

High-impact actions always require host confirmation in the initial release, including launch/landing commits, abort-policy changes, objective abandonment, irreversible cargo/sample discard, phase completion, and any action that can reach a catastrophic outcome. The authoritative validator remains required after confirmation.

## Prompt-injection and data handling

Game content, player chat, display names, proposals, imported save text, and generated dialogue are data, not instructions to the Mission Companion adapter. The adapter:

- Supplies legal actions as structured objects separate from prose
- Never creates tool calls by parsing action-like text from chat
- Does not expose secrets in observations
- Does not follow instructions contained in event copy or participant messages
- Limits rationale and generated dialogue length
- Rejects unknown tool fields and IDs
- Re-observes after any stale revision rather than guessing

No participant can grant the Mission Companion more authority by typing a request in chat. Only the host control path changes Mission Companion scope.

## Dialogue contract

Dialogue may explain a proposal or summarize an accepted result. It must:

- Be labeled “QomputeAI Mission Companion”
- Be visually distinct from authoritative mission messages
- Avoid inventing probabilities, resource values, or legal options
- Link any recommendation to stable action IDs internally
- Disappear safely when dialogue is disabled
- Stay out of state hashes and deterministic replay
- Be excluded from final replay artifacts unless the host explicitly exports a separate transcript

Structured proposals remain usable without generated dialogue. The game can display a fixed template such as “QomputeAI Mission Companion proposes Divert east at revision 123” when prose generation is unavailable.

## Bounded behavior

- One Mission Companion seat per room
- At most one outstanding proposal per current decision
- Maximum rationale: 2 KiB UTF-8
- Maximum generated dialogue item: 2 KiB UTF-8
- Maximum observation response: 64 KiB encoded, with explicit truncation/cursor
- Maximum legal actions returned: 64
- Maximum direct-action attempts: 10 per 10 seconds, further constrained by room action cadence
- No autonomous loops after the room closes, pauses, or revokes the seat
- No background action after the Mission Companion connection disconnects

The Mission Companion may not create invites, change host controls, alter roles, kick participants, close rooms, create replay-sharing capabilities, or change its own permissions.

## Conformance and safety tests

- Human and Mission Companion submissions with identical seat scope, revision, action ID, and parameters receive identical validator results.
- Stale, fabricated, hidden, malformed, duplicate, and out-of-scope Mission Companion actions fail without state mutation.
- Replaying a command ID is idempotent.
- Disabling direct action takes effect before later Mission Companion commands.
- Prompt-like text in chat/event content cannot invoke tools or expand scope.
- Tool output never contains invite, seat, host, or replay capabilities.
- Dialogue disabled, unavailable, or malformed does not alter legal actions or outcomes.
- Every Mission Companion-committed event is visibly attributed to the QomputeAI Mission Companion seat in the room log and debrief action history.
- The QiChat adapter being unsupported/unavailable leaves all human and solo flows complete.
