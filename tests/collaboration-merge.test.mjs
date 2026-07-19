import assert from "node:assert/strict";
import test from "node:test";
import {
  mergeCollaborativeWorkspace,
  nextCollaborationRevision,
  observeCollaborationClock,
} from "../src/frontend/collaboration-merge.js";

test("a causally newer local edit survives a delayed coworker snapshot", () => {
  const remote = { elements: [{ id: "procedure", name: "Coworker", _collaborationRevision: { clock: 100, actor: "b" } }] };
  const localRecord = { id: "procedure", name: "My latest edit", _collaborationRevision: { clock: 101, actor: "a" } };
  const merged = mergeCollaborativeWorkspace({ elements: [localRecord] }, remote);
  assert.equal(merged.elements[0].name, "My latest edit");
});

test("the next local revision advances beyond every observed remote clock", () => {
  const remote = { elements: [{ id: "procedure", _collaborationRevision: { clock: 9000, actor: "coworker" } }] };
  const observed = observeCollaborationClock(remote, 50);
  const revision = nextCollaborationRevision({ id: "procedure" }, "me", observed, 100);
  assert.deepEqual(revision, { clock: 9001, actor: "me" });
});

test("concurrent equal clocks resolve deterministically on both peers", () => {
  const first = { id: "procedure", name: "First", _collaborationRevision: { clock: 42, actor: "a" } };
  const second = { id: "procedure", name: "Second", _collaborationRevision: { clock: 42, actor: "b" } };
  const left = mergeCollaborativeWorkspace({ elements: [first] }, { elements: [second] });
  const right = mergeCollaborativeWorkspace({ elements: [second] }, { elements: [first] });
  assert.deepEqual(left.elements, right.elements);
  assert.equal(left.elements[0].name, "Second");
});

test("a newer explicit deletion beats a stale record on another peer", () => {
  const stale = { id: "old-item", name: "Stale", _collaborationRevision: { clock: 7, actor: "a" } };
  const deleted = {
    elements: [],
    _collaborationTombstones: { elements: { "old-item": { clock: 8, actor: "b" } } },
  };
  const merged = mergeCollaborativeWorkspace({ elements: [stale] }, deleted);
  assert.deepEqual(merged.elements, []);
  assert.deepEqual(merged._collaborationTombstones.elements["old-item"], { clock: 8, actor: "b" });
});
