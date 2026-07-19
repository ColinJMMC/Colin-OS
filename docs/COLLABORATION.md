# Collaboration architecture

Axoli Creator uses Yjs for shared project state and Yjs Awareness for ephemeral presence. Every workspace remains a normal local project folder. Collaboration is peer-synchronized through an end-to-end encrypted, stateless relay at `wss://collab.axolicreator.fyi`.

## Data ownership

- Procedures, variables, GUI layouts, textures, and the bounded activity log are saved in each device's workspace manifest.
- Device paths, memory, dev username, run state, and the room key remain machine-local.
- Cursor positions, active editor, drag coordinates, field typing previews, tools, and colors use Awareness and are never saved in project files.
- The Cloudflare Worker has no R2 binding and never uses Durable Object storage. It cannot replay a workspace after every peer disconnects.

This is the deliberate stateless trade-off: a first-time collaborator needs one existing workspace device online for the initial encrypted transfer. Returning collaborators can open their own local copy while nobody else is online, then merge when another device reconnects.

## Shared model

The Yjs document contains `workspace` and `editors` maps. Identity collections (`elements`, `resources`, `variables`, and `activityLog`) are represented as id-keyed maps plus stable order metadata so simultaneous additions converge without duplicate rows. Element/resource records carry monotonic actor revisions; tombstones prevent delayed updates from restoring deleted records.

Local app writes use a unique Yjs transaction origin. Each session's `UndoManager` tracks only that origin, so undo and redo cannot reverse remote transactions. A history result receives fresh actor revisions before it is broadcast, making an undo an ordinary newer shared edit.

The activity log is capped at 120 entries and coalesces repeated edits by the same user and target. It is client data, not relay data. Activity metadata can carry changed block ids or pixel coordinates so a receiving editor briefly flashes the exact remote change.

## Presence and smoothness

Awareness traffic is throttled to roughly 42 Hz and patched into dedicated overlay layers without rebuilding the editor.

- Procedure cursors carry workspace coordinates, block id, block position/size, pointer state, and a short live field value while typing.
- Remote cursor and block outlines reuse keyed DOM nodes and interpolate positions over 70 ms.
- Pixel cursors carry cell, tool, color, and paint state; keyed markers interpolate between cells.
- Camera position is local-only. Opening or editing a shared procedure never changes another person's viewport.

## Stateless Worker protocol

Room ids are the first 128 bits of SHA-256 over a random 256-bit capability token. The token stays in the invite URL fragment and is sent only in the first WebSocket authentication control message. The room encryption key is also fragment-only. Cloudflare sees opaque encrypted frames.

| Frame | Client payload | Relay behavior |
|---|---|---|
| `0x01` | encrypted Yjs update | add an in-memory sequence number and forward to connected peers |
| `0x02` | encrypted Awareness update | forward to connected peers |
| `0x03` | base version plus encrypted full Yjs state | strip the base version, add an in-memory sequence number, forward to connected peers |

When a peer joins, the relay emits `sync-request` to existing sockets. Existing devices answer with their encrypted full Yjs state; the joining device also sends its local state. Yjs merges them. The relay keeps only socket attachments and rate-limit counters required for the live connection. Document sequence numbers reset after the room becomes empty.

Limits are 8 MiB per document frame, 64 KiB per Awareness frame, 64 connected devices, and 160 messages per second per connection. Reconnect uses exponential backoff from about 500 ms to 30 seconds.

## Verification

Run:

```text
node --test "tests/*.test.mjs"
node --test services/collaboration-worker/test/protocol.test.mjs
```

The local Worker integration test proves opaque two-peer delivery and then disconnects all peers before reconnecting and asserting that no document frame is replayed. Frontend tests cover concurrent additions, actor revisions, encrypted room binding, user-scoped undo, drag/typing Awareness data, and fixed footer grid placement.
