import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  isRoomId,
  normalizeRoomName,
  parseRoute,
  roomIdForToken,
  serverDocumentFrame,
} from "../src/index.js";

test("collaboration routes are strict and room scoped", () => {
  const roomId = "a".repeat(32);
  assert.deepEqual(parseRoute("/health"), { kind: "health" });
  assert.deepEqual(parseRoute("/v1/rooms"), { kind: "rooms" });
  assert.deepEqual(parseRoute(`/collaboration/${roomId}`), { kind: "socket", roomId });
  assert.deepEqual(parseRoute(`/v1/rooms/${roomId}/invites`), { kind: "invites", roomId });
  assert.deepEqual(parseRoute("/v1/rooms/not-a-room/invites"), { kind: "invites", roomId: "not-a-room" });
  assert.equal(isRoomId(roomId), true);
  assert.equal(isRoomId("not-a-room"), false);
});

test("versioned document frames preserve opaque encrypted bytes", () => {
  const payload = Uint8Array.from([9, 8, 7, 6]);
  const frame = serverDocumentFrame(0x01, 42, payload);
  assert.equal(frame[0], 0x01);
  assert.equal(new DataView(frame.buffer).getBigUint64(1, false), 42n);
  assert.deepEqual(Array.from(frame.slice(9)), Array.from(payload));
});

test("room names are compact and control-character free", () => {
  assert.equal(normalizeRoomName("  Shared\u0000 Workspace  "), "Shared Workspace");
  assert.equal(normalizeRoomName(""), "Axoli workspace");
  assert.equal(normalizeRoomName("x".repeat(120)).length, 96);
});

test("room capabilities derive a deterministic room without persisted metadata", async () => {
  const token = "ab".repeat(32);
  const roomId = await roomIdForToken(token);
  assert.match(roomId, /^[0-9a-f]{32}$/);
  assert.equal(roomId, await roomIdForToken(token));
});

test("relay source has no workspace persistence binding or storage writes", async () => {
  const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  const config = await readFile(new URL("../wrangler.jsonc", import.meta.url), "utf8");
  assert.doesNotMatch(source, /ctx\.storage|ROOM_DATA|\.put\(/);
  assert.doesNotMatch(config, /r2_buckets|ROOM_DATA|RETENTION/);
});
