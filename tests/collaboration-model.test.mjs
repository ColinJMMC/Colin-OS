import assert from "node:assert/strict";
import test from "node:test";
import {
  CollaborationSession,
  decryptCollaborationPayload,
  encryptCollaborationPayload,
  importCollaborationKey,
  normalizeCollaborationInvite,
} from "../src/frontend/collaboration.js";
import { mergeCollaborativeWorkspace } from "../src/frontend/collaboration-merge.js";

globalThis.window ||= globalThis;

test("Yjs workspace model converges across structured editor data", async () => {
  const first = await CollaborationSession.create({ user: { name: "Host" } });
  const second = await CollaborationSession.create({ user: { name: "Guest" } });
  try {
    first.replaceWorkspace({
      name: "Shared mod",
      elements: [{ id: "gui-1", type: "gui", guiDesign: { elements: [{ id: "text-1", x: 24, y: 16 }] } }],
      variables: [{ id: "score", name: "score", type: "number", initialValue: "0" }],
    });
    first.replaceEditorState("procedure-1", {
      triggerId: "PLAYER_TICK",
      blocklyState: { blocks: { blocks: [{ type: "axoli_procedure_entry" }] } },
    });

    const update = first.Y.encodeStateAsUpdate(first.doc);
    second.Y.applyUpdate(second.doc, update, "test-remote");
    await Promise.resolve();

    assert.deepEqual(second.getWorkspaceSnapshot(), first.getWorkspaceSnapshot());
    assert.deepEqual(second.getEditorState("procedure-1"), first.getEditorState("procedure-1"));
    assert.equal(first.getParticipants()[0].user.name, "Host");
    assert.equal(second.getParticipants()[0].user.name, "Guest");
  } finally {
    first.destroy();
    second.destroy();
  }
});

test("concurrent full workspace replacements keep identity arrays deduplicated", async () => {
  const first = await CollaborationSession.create({ user: { name: "Host" } });
  const second = await CollaborationSession.create({ user: { name: "Guest" } });
  const elements = [
    { id: "procedure-shift", type: "procedure", name: "Shift", data: { revision: 1 } },
    { id: "item-sword", type: "item", name: "Sword", data: { revision: 1 } },
    { id: "gui-test", type: "gui", name: "Test", data: { revision: 1 } },
  ];

  const exchangeUpdates = () => {
    const firstUpdate = first.Y.encodeStateAsUpdate(first.doc, first.Y.encodeStateVector(second.doc));
    const secondUpdate = second.Y.encodeStateAsUpdate(second.doc, second.Y.encodeStateVector(first.doc));
    first.Y.applyUpdate(first.doc, secondUpdate, "test-remote");
    second.Y.applyUpdate(second.doc, firstUpdate, "test-remote");
  };

  try {
    first.replaceWorkspace({ name: "Shared mod", elements });
    second.Y.applyUpdate(second.doc, first.Y.encodeStateAsUpdate(first.doc), "test-initial-sync");

    for (let revision = 2; revision <= 12; revision += 1) {
      first.replaceWorkspace({
        name: "Shared mod",
        elements: elements.map((element) => ({ ...element, data: { revision, editor: "host" } })),
      });
      second.replaceWorkspace({
        name: "Shared mod",
        elements: elements.map((element) => ({ ...element, data: { revision, editor: "guest" } })),
      });
      exchangeUpdates();
      exchangeUpdates();

      const firstSnapshot = first.getWorkspaceSnapshot();
      const secondSnapshot = second.getWorkspaceSnapshot();
      assert.deepEqual(secondSnapshot, firstSnapshot);
      assert.equal(firstSnapshot.elements.length, elements.length);
      assert.equal(new Set(firstSnapshot.elements.map((element) => element.id)).size, elements.length);
    }
  } finally {
    first.destroy();
    second.destroy();
  }
});

test("simultaneous additions converge without either peer rolling back", async () => {
  const first = await CollaborationSession.create({ user: { name: "Host" } });
  const second = await CollaborationSession.create({ user: { name: "Guest" } });
  try {
    first.replaceWorkspace({ name: "Shared mod", elements: [] });
    second.Y.applyUpdate(second.doc, first.Y.encodeStateAsUpdate(first.doc), "test-initial-sync");

    first.replaceWorkspace({ name: "Shared mod", elements: [{ id: "host-item", type: "item", name: "Host item" }] });
    second.replaceWorkspace({ name: "Shared mod", elements: [{ id: "guest-item", type: "item", name: "Guest item" }] });
    first.Y.applyUpdate(first.doc, second.Y.encodeStateAsUpdate(second.doc), "test-remote");
    second.Y.applyUpdate(second.doc, first.Y.encodeStateAsUpdate(first.doc), "test-remote");

    assert.deepEqual(first.getWorkspaceSnapshot(), second.getWorkspaceSnapshot());
    assert.deepEqual(first.getWorkspaceSnapshot().elements.map((element) => element.id).sort(), ["guest-item", "host-item"]);

    first.deleteWorkspaceCollectionItem("elements", "guest-item", "test-delete");
    second.Y.applyUpdate(second.doc, first.Y.encodeStateAsUpdate(first.doc), "test-remote");
    assert.deepEqual(second.getWorkspaceSnapshot().elements.map((element) => element.id), ["host-item"]);
  } finally {
    first.destroy();
    second.destroy();
  }
});

test("atomic element revisions can repair an out-of-order same-element edit", async () => {
  const first = await CollaborationSession.create({ user: { name: "Host" } });
  const second = await CollaborationSession.create({ user: { name: "Guest" } });
  const original = { id: "shared-procedure", name: "Original", _collaborationRevision: { clock: 1, actor: "host" } };
  const latest = { ...original, name: "Latest local edit", _collaborationRevision: { clock: 3, actor: "host" } };
  const delayed = { ...original, name: "Delayed coworker edit", _collaborationRevision: { clock: 2, actor: "guest" } };
  try {
    first.replaceWorkspace({ name: "Shared mod", elements: [original] });
    second.Y.applyUpdate(second.doc, first.Y.encodeStateAsUpdate(first.doc), "test-initial-sync");
    first.replaceWorkspace({ name: "Shared mod", elements: [latest] });
    second.replaceWorkspace({ name: "Shared mod", elements: [delayed] });
    first.Y.applyUpdate(first.doc, second.Y.encodeStateAsUpdate(second.doc), "test-remote");
    second.Y.applyUpdate(second.doc, first.Y.encodeStateAsUpdate(first.doc), "test-remote");

    const converged = first.getWorkspaceSnapshot().elements[0];
    assert.equal(
      converged.name,
      converged._collaborationRevision.clock === 3 ? "Latest local edit" : "Delayed coworker edit",
      "an atomic item must never mix one revision with another revision's content",
    );

    const repaired = mergeCollaborativeWorkspace({ name: "Shared mod", elements: [latest] }, first.getWorkspaceSnapshot());
    first.replaceWorkspace(repaired, "test-revision-repair");
    second.Y.applyUpdate(second.doc, first.Y.encodeStateAsUpdate(first.doc), "test-remote");
    assert.equal(second.getWorkspaceSnapshot().elements[0].name, "Latest local edit");
    assert.equal(second.getWorkspaceSnapshot().elements[0]._collaborationRevision.clock, 3);
  } finally {
    first.destroy();
    second.destroy();
  }
});

test("cloud invites keep secrets out of the WebSocket URL", () => {
  const key = "AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE";
  const token = "a".repeat(64);
  const invite = normalizeCollaborationInvite(`wss://collab.axolicreator.fyi/collaboration/${"b".repeat(32)}#token=${token}&key=${key}`);
  assert.equal(invite.relayUrl.includes("token="), false);
  assert.equal(invite.relayUrl.includes("key="), false);
  assert.equal(invite.inviteUrl.includes("#token="), true);
  assert.equal(invite.authToken, token);
  assert.equal(invite.tokenTransport, "fragment");
  assert.equal(invite.scope, "external");
});

test("awareness preserves editor gestures and pixel-tool presence", async () => {
  const session = await CollaborationSession.create({ user: { name: "Artist" } });
  try {
    session.setPresence({
      editor: { kind: "resources", id: "texture-one", label: "Ruby texture" },
      cursor: {
        kind: "pixel",
        editorId: "texture-one",
        pixel: { x: 7, y: 4 },
        state: "painting",
        tool: "brush",
        color: "#ed6f9e",
        updatedAt: 42,
      },
    });
    const participant = session.getParticipants()[0];
    assert.deepEqual(participant.editor, { kind: "resources", id: "texture-one", label: "Ruby texture" });
    assert.deepEqual(participant.cursor, {
      updatedAt: 42,
      editorId: "texture-one",
      kind: "pixel",
      state: "painting",
      tool: "brush",
      color: "#ed6f9e",
      pixel: { x: 7, y: 4 },
    });
  } finally {
    session.destroy();
  }
});

test("per-user undo leaves a coworker's concurrent edit intact", async () => {
  const first = await CollaborationSession.create({ user: { name: "Alice" } });
  const second = await CollaborationSession.create({ user: { name: "Bob" } });
  try {
    first.replaceWorkspace({ name: "Shared mod", elements: [] });
    second.Y.applyUpdate(second.doc, first.Y.encodeStateAsUpdate(first.doc), "test-initial-sync");
    first.replaceLocalWorkspace({ name: "Shared mod", elements: [{ id: "alice", name: "Alice item" }] });
    second.replaceLocalWorkspace({ name: "Shared mod", elements: [{ id: "bob", name: "Bob item" }] });
    first.Y.applyUpdate(first.doc, second.Y.encodeStateAsUpdate(second.doc), "test-remote");
    second.Y.applyUpdate(second.doc, first.Y.encodeStateAsUpdate(first.doc), "test-remote");

    assert.deepEqual(first.getWorkspaceSnapshot().elements.map((item) => item.id).sort(), ["alice", "bob"]);
    first.undoLocalWorkspace();
    second.Y.applyUpdate(second.doc, first.Y.encodeStateAsUpdate(first.doc), "test-remote");
    assert.deepEqual(first.getWorkspaceSnapshot().elements.map((item) => item.id), ["bob"]);
    assert.deepEqual(second.getWorkspaceSnapshot().elements.map((item) => item.id), ["bob"]);

    first.redoLocalWorkspace();
    assert.deepEqual(first.getWorkspaceSnapshot().elements.map((item) => item.id).sort(), ["alice", "bob"]);
  } finally {
    first.destroy();
    second.destroy();
  }
});

test("procedure awareness carries smooth drag coordinates and live field text", async () => {
  const session = await CollaborationSession.create({ user: { name: "Editor" } });
  try {
    session.setCursorPresence({
      kind: "procedure",
      editorId: "procedure-one",
      blockId: "block-one",
      blockX: 120.5,
      blockY: 84.25,
      blockWidth: 160,
      blockHeight: 48,
      state: "typing",
      text: "Hello coworker",
    });
    assert.deepEqual(session.getParticipants()[0].cursor, {
      blockX: 120.5,
      blockY: 84.25,
      blockWidth: 160,
      blockHeight: 48,
      blockId: "block-one",
      editorId: "procedure-one",
      kind: "procedure",
      state: "typing",
      text: "Hello coworker",
    });
  } finally {
    session.destroy();
  }
});

test("encrypted collaboration payloads round-trip and are room bound", async () => {
  const encodedKey = "AgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgI";
  const key = await importCollaborationKey(encodedKey);
  const payload = Uint8Array.from([1, 3, 3, 7, 9]);
  const encrypted = await encryptCollaborationPayload(key, "room-one", 0x01, payload);
  assert.notDeepEqual(Array.from(encrypted), Array.from(payload));
  assert.deepEqual(
    Array.from(await decryptCollaborationPayload(key, "room-one", 0x01, encrypted)),
    Array.from(payload),
  );
  await assert.rejects(
    decryptCollaborationPayload(key, "different-room", 0x01, encrypted),
    /cannot decrypt/,
  );
});
