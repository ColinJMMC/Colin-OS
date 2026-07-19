import assert from "node:assert/strict";
import test from "node:test";
import { normalizeWorkspaceCollections } from "../src/frontend/workspace-persistence.js";

test("workspace normalization removes repeated identities without touching pixel arrays", () => {
  const older = { id: "element-a", name: "Old", updatedAt: "2026-01-01T00:00:00.000Z" };
  const newer = { id: "element-a", name: "New", updatedAt: "2026-02-01T00:00:00.000Z" };
  const workspace = {
    elements: [older, { id: "element-b", name: "Other" }, newer, newer],
    resources: [{ id: "texture-a", pixels: [null, "#ffffff", null] }],
  };

  normalizeWorkspaceCollections(workspace);

  assert.deepEqual(workspace.elements.map((element) => element.id), ["element-a", "element-b"]);
  assert.equal(workspace.elements[0].name, "New");
  assert.deepEqual(workspace.resources[0].pixels, [null, "#ffffff", null]);
});
