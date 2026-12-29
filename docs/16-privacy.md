# Privacy

## Principles

- Solo/offline play stays local and requires no room service.
- Collect the minimum data needed to operate an explicitly opened team room.
- Do not create accounts or profiles.
- Do not add analytics, advertising, tracking pixels, session replay, fingerprinting, or third-party fonts/scripts.
- Keep capabilities and message content out of logs.
- Make retention visible and deletion available to the host.
- Do not send room state from the QomputeAI Mission Companion to the QiChat adapter or another model without the user's explicit connection and host permission.

This is a product specification, not legal advice or a published privacy notice. Any public service needs jurisdiction-appropriate legal review before launch, especially because the audience includes ages 13+ and classroom use.

## Mode comparison

| Data | Solo/offline | Team room |
|---|---|---|
| Mission state, waypoint telemetry, and saves | Local Blood projection plus local IndexedDB/export only | Room Durable Object plus validated local read-only projection/cache |
| Authored mission route | Bundled versioned JSON; no external request | Same bundled content version; room sends only bounded waypoint snapshots/events |
| Settings/accessibility | Local browser | Local browser |
| Display name | Optional local value | Optional self-asserted room label |
| Chat/proposals | Not required | Optional, bounded, room-scoped |
| QomputeAI Mission Companion observations | None unless user invokes local tool | Only through explicit Mission Companion seat/tool connection |
| Final replay | Local export | Local download; optional immutable R2 artifact |
| Analytics/ads | None | None |

## Data processed for a team room

The room Durable Object may process:

- Opaque room ID and room status/expiry
- Hashed invite, host, and seat capability verifiers
- Random seat IDs, actor kind, self-chosen display name, and role scope
- Authoritative actions, events, state, revisions, and snapshots
- Mission waypoint IDs, authored/simulated SI telemetry snapshots, transition gate IDs, and route/content versions needed to project and replay shared state
- Host control/moderation events
- Optional room chat and proposal text
- Rules/content/protocol versions and state hashes
- Coarse timestamps needed for expiry, ordering metadata, and abuse limits

The application does not request or intentionally store real name, email, phone, address, contacts, payment details, government IDs, precise location, advertising identifiers, or social graph.

Cloudflare necessarily processes network metadata such as IP address and user agent to deliver requests. Application code should not copy those values into room state, replays, analytics, or participant-visible UI.

## Purposes

Process room data only to:

- Create and operate the requested room
- Authorize invite/seat capabilities
- Order and validate shared actions
- Reconnect participants to current state
- Apply host controls and abuse bounds
- Produce a final replay when the host opts in
- Diagnose short-lived service/security failures with redacted operational records

Do not use room content for advertising, user profiling, model training, sale, data brokerage, or unrelated product analytics.

## Retention

Proposed defaults, subject to legal and operational review:

| Data | Default retention |
|---|---:|
| Unused invite | Until expiry, then verifier removed within 24 hours |
| Active room state/events/snapshots | Room lifetime, maximum 24 hours after last activity |
| Ended room without R2 replay | 24 hours after end |
| Optional final R2 replay | 7 days, host may choose shorter/no upload |
| Redacted security/availability logs | 7 days maximum |
| Local browser saves/settings | Until the user deletes or browser eviction occurs |

The host can close and request early deletion. Deletion removes active room data and any room-created replay artifact as soon as practical, subject to provider backup behavior that must be documented before public operation. An immutable replay is immutable in content, not immortal; deletion removes the object rather than rewriting it.

A room UI shows the current expiry and replay expiry. Extending room retention requires explicit host action and remains within a documented maximum.

## Final replay privacy

A standard final replay contains:

- Game/rules/content versions and seed information needed for replay
- Ordered authoritative mission actions/events
- Actor pseudonyms such as seat ID or role, according to host export choice
- Outcome and causal debrief data

It excludes by default:

- Invite, host, seat, Mission Companion, or replay capabilities
- IP addresses, user agents, request IDs, and connection events
- Chat, typing/presence, proposal rationales, and generated Mission Companion dialogue
- Local settings, QiChat memory/profile, or browser storage data

Before optional R2 creation, the host sees a summary of included fields and retention. Local download remains available without R2.

## QomputeAI Mission Companion and QiChat adapter

- The QomputeAI Mission Companion is off by default.
- The host explicitly authorizes a Mission Companion seat and chooses observation/proposal/action scope.
- Participants see that a QomputeAI Mission Companion seat is present and what role it has.
- The observation tool exposes only bounded room data required for that role.
- It never exposes capabilities, hidden random state, private browser settings, or unrelated chats/documents.
- The pinned local model handoff is QiChat's default **Gemma 4 E4B · Q4_K_M**, `QomputeAI-Google-Gemma-4-E4B-it-q4_k_m.gguf`, 5,335,291,136 bytes, SHA-256 `0cb0a99d3efa5e9b4ea63b52fe47eb6eac102a3bcab38ea4013b0390f606110e`, Apache-2.0.
- QiChat hosts and loads the model at `https://qichat.ai`. Lunar Passage does not fetch the GGUF file, call a remote model API, receive the model bytes, or create a second model copy.
- Browser origin isolation prevents Lunar Passage from inspecting or reading QiChat's OPFS/cache. Lunar Passage does not perform cache detection and does not report whether QiChat has the model. If the model is already cached, QiChat's own loader reuses it.
- The user explicitly opens QiChat and connects the Lunar Passage site from **Settings → Tools**. Lunar Passage never navigates automatically. A “connected” state means a page tool was called, not that Lunar Passage inspected QiChat storage.
- QiChat may process observations locally in its browser model as documented by QiChat. A different adapter may have different data handling and must disclose it before connection.
- Lunar Passage names the destination origin and scope before observation begins. The prototype exposes tools only to `https://qichat.ai` through `document.modelContext`.
- Mission Companion dialogue and observations are not retained in the authoritative replay by default.

See [QomputeAI Mission Companion model handoff implementation](20-qomputeai-model-handoff-implementation.md) for the origin and data-flow boundary.

## Participant controls

A participant can:

- Use no display name or a room-only alias
- Inspect whether chat and the Mission Companion are enabled
- Leave the room and clear the local seat capability/cache
- Mute another seat locally
- Hide generated Mission Companion dialogue
- Export the authoritative room history available to their seat, excluding secrets
- Ask the host to remove their seat or delete the room

Because there are no accounts, the service cannot locate all rooms associated with a person or offer account-wide export/deletion. Capabilities and room IDs are the only room handles.

## Host controls and transparency

The host can disable chat, Mission Companion observations, proposals, and dialogue. Host moderation actions are visible in the room event log. The host cannot inspect participants' local storage, QiChat profile/memory, device files, or unrelated browsing.

The service must not present the host as an administrator of participant devices or a verified trusted adult.

## Children and classrooms

The intended audience begins at age 13. Before any public team service:

- Confirm age-related obligations in supported regions.
- Avoid collecting date of birth or school roster data merely to infer age.
- Provide a classroom configuration with chat and the Mission Companion off by default.
- Do not require student accounts, email addresses, or external identity providers.
- Give educators a local code/link distribution path without uploading a class list.
- Publish plain-language participant and educator notices.

If compliance cannot be established, limit the online team feature to an appropriate audience or keep it disabled; offline play remains available.

## Logging rules

Never log:

- Request bodies or WebSocket payloads
- URL fragments
- Authorization/capability headers or raw tokens
- Chat, proposals, Mission Companion prompts/observations/dialogue
- Snapshots, save files, or replay bodies

Allowlisted operational fields may include timestamp, coarse route/operation, response class, duration bucket, byte-count bucket, and a non-reversible short-lived room correlation value. Disable default platform logging that would capture secrets where possible, and document unavoidable provider logs.

## No analytics

“Operational metrics” means service health such as aggregate errors, CPU, storage, and rate-limit counts. It does not mean tracking players, screens, decisions, retention, conversion, engagement, funnels, cohorts, or model interactions. Product balancing uses opt-in local exports or structured playtests outside the live service specification.

## Privacy acceptance criteria

- A full solo run creates no network request after cached start.
- The mission map loads only bundled first-party route data; it makes no NASA, map, analytics, model, qichat, or qimed request.
- Opening/closing an invite QR makes no third-party request.
- Captured application logs contain no raw capability or message content.
- Standard replay artifacts contain none of the excluded fields.
- Room and replay expiry/deletion behavior passes automated lifecycle tests.
- QomputeAI Mission Companion connection UI names the destination origin and scope before observation begins.
- Rooms with chat or the Mission Companion disabled send no corresponding content.
- A dependency/network audit finds no analytics, ads, remote fonts, trackers, or third-party runtime scripts.
