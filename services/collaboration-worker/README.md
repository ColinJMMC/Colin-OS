# Axoli stateless collaboration relay

This Cloudflare Worker is a live, end-to-end encrypted WebSocket switchboard. It validates room capabilities, rate-limits connections, and forwards opaque Yjs document and Awareness frames between devices that are connected at the same time.

It deliberately has no R2 binding and never calls Durable Object storage. Workspace JSON, procedures, textures, activity history, and snapshots are not persisted by Cloudflare. When the last socket leaves, there is no document state to replay. A first-time collaborator therefore needs at least one device that already has the workspace to be online; returning collaborators continue from their own local workspace files and merge live.

## Commands

```text
pnpm --dir services/collaboration-worker check
pnpm --dir services/collaboration-worker test
pnpm --dir services/collaboration-worker dev
pnpm --dir services/collaboration-worker deploy
```

The protocol integration test starts a local Worker, relays an opaque update between two sockets, disconnects every socket, reconnects, and asserts that no document frame is replayed.
