# Live Co-Testing Sessions — Design

Date: 2026-06-12
Status: approved (verbal walkthrough; user requested implementation with judgment latitude)

## What this is

A "group call" for testing: team members see who is online in a navbar
dropdown, invite each other (or request to join) into a **live session**, and
while in a session every participant's *ephemeral* interaction state mirrors
to everyone else in real time — form fields as they're typed, read/write
results, endpoint Play responses, floating panels opening/moving, and backend
auth tokens. Persistent team data (contracts, endpoints, bindings, workspace)
already syncs through the server and is unchanged.

## Decisions (from brainstorming)

- **Join behavior**: joining snapshots your current ephemeral state, then the
  session's state takes over. On leave (or being removed) you choose **Keep**
  (continue from the session's work) or **Clear** (restore your snapshot).
- **Consent**: both directions need a yes — INVITE an online member (they
  accept/decline) or REQUEST to join their session (owner accepts/declines).
- **Session model**: the starter owns the session. Owner can remove members;
  owner leaving ends the session for everyone. Mirroring itself is equal.
- **Navigation**: state mirrors regardless of route; the dropdown shows each
  member's current page with one-click "go there". No forced navigation.
- **Tokens**: backend auth tokens mirror **inside the session only**. They are
  stripped from persistent workspace sync (fixes an existing bug where tokens
  reached the DB and hydration stomped other members' local tokens).
- A team may run multiple sessions; a user is in at most one; concurrent
  edits resolve last-write-wins.

## Architecture

Transport reuses the hardened SSE stack: team-scoped stream, `globalThis`
event hub, per-tab origin filtering, `runWithRemoteApply` echo guard.

### Server (all in-memory, relay-only — server never stores session state)

- `lib/events.ts`: `EventMessage` gains optional `recipients: userId[]`.
  The SSE route forwards a message only if the connection's user is listed.
  One mechanism for invites (one user), session events (room members), kicks.
- `lib/live/presence.ts`: `teamId → userId → {name, email, clientIds, route,
  sessionId}` registered/unregistered by the SSE route's connect/cleanup.
  Changes broadcast `presence:update` (full roster) to the team. Initial
  roster rides in the SSE `connected` hello.
- `lib/live/rooms.ts`: `sessionId → {teamId, ownerId, members}` plus pending
  invites/requests with 60s TTL. Owner leave/end ends the room.
- `POST /api/sessions` (zod discriminated union): `invite`, `request`,
  `respond` (accept/decline), `leave`, `kick`, `event` (channel patch relay),
  `snapshot` (full state to a specific joiner).
- `POST /api/presence`: `{route}` — page reporting for "go to their page".

### Client

- `lib/stores/live-session-store.ts`: roster, my session (id/owner/members),
  status. UI reads only this store.
- `lib/live/channels.ts`: the reusability core. A **channel** describes one
  mirrored slice as record fields + scalar fields over a zustand store:
  `values` (bindings-store values/arrayCounts/bindings), `results`
  (contract-results), `responses` (endpoint Play responses), `panels`
  (panels/zTop, immediate), `auth` (profiles incl. tokens, defaultProfileId,
  assignments). Adding a future channel is one descriptor object.
- `lib/live/mirror.ts`: engine. Outgoing: store subscriptions diff the slice,
  send only changed/removed keys, throttled ~250ms per channel, BigInt-safe.
  Incoming: merge patches under `runWithRemoteApply` (no echo, no
  workspace-sync feedback). Snapshot: union of channel slices, saved to
  localStorage on join, restored on "Clear".
- `components/hooks/use-sse.ts`: handles `presence:update`, `session:*`
  events; invite/request arrive as action toasts (Accept / Decline).
- `components/live/online-members-dropdown.tsx`: navbar (before the tools
  icon): online members with green dot + current page + Invite/Request
  actions; in-session panel with members, owner Remove, Leave/End; trigger
  shows a live badge while in a session.
- Leave/removed/ended all funnel into one **Keep or Clear** dialog.

## Flows

- **Invite**: A invites B → room created if needed → `session:invite` toast
  to B → B accepts → server adds B, tells everyone `session:member-joined`,
  asks A's client for a snapshot → A posts snapshot targeted at B → B saves
  its own pre-join snapshot locally, applies A's.
- **Request**: B requests A → toast to A (owner) → accept → same join path.
- **Leave/kick/end**: member leaves → `session:member-left`. Owner removes →
  `session:removed` to target. Owner leaves → `session:ended` to all.
  In every case the affected client stops mirroring and shows Keep/Clear.

## Edge cases

- Wallets never mirror — each member signs writes with their own wallet;
  the resulting receipts/results mirror like any other result.
- Same user in two tabs: events filter by origin tab, so their second tab
  mirrors too (consistent view per person).
- Owner briefly offline (refresh): room persists; presence shows them
  offline; mirroring among remaining members continues.
- Server restart: rooms/presence are in-memory → sessions end, but every
  participant keeps their local state (snapshot intact). Acceptable.
- BigInt in results: serialized as digit strings end-to-end (same convention
  as the rest of the app).

## Out of scope

Cursor/pointer presence, voice/video, persistence of sessions across server
restarts, cross-team sessions, conflict merging beyond last-write-wins.
