import assert from "node:assert/strict";
import {
  hostCloudCollaboration,
  joinCollaboration,
} from "../src/frontend/collaboration.js";

globalThis.window ||= globalThis;
const serviceUrl = process.env.AXOLI_COLLAB_TEST_URL || "http://127.0.0.1:8787";
let host;
let guest;
let returningGuest;

try {
  const hosted = await hostCloudCollaboration({
    serviceUrl,
    roomName: "Encrypted client integration",
    user: { id: "device_owner_01", name: "Owner" },
    workspace: {
      name: "Encrypted workspace",
      elements: [],
      variables: [],
      resources: [],
    },
  });
  host = hosted.session;

  const guestInvite = await host.createInvite();
  guest = await joinCollaboration(guestInvite.inviteUrl, {
    user: { id: "device_editor_01", name: "Editor" },
  });
  await waitFor(() => guest.getWorkspaceSnapshot().name === "Encrypted workspace", "peer-provided encrypted snapshot");

  host.setWorkspaceValue(["variables"], [{ id: "score", type: "number", initialValue: "3" }]);
  await waitFor(() => guest.getWorkspaceSnapshot().variables?.[0]?.id === "score", "live encrypted update");
  guest.destroy();
  guest = null;

  host.setWorkspaceValue(["elements"], [{ id: "item-1", type: "item", name: "Shared tool" }]);

  returningGuest = await joinCollaboration(guestInvite.inviteUrl, {
    user: { id: "device_editor_01", name: "Editor" },
  });
  await waitFor(() => returningGuest.getWorkspaceSnapshot().elements?.[0]?.id === "item-1", "online peer resync");
  assert.equal(returningGuest.getWorkspaceSnapshot().variables?.[0]?.id, "score");

  await host.deleteSharedRoom();
  console.log("Encrypted Axoli client collaboration integration passed");
} finally {
  returningGuest?.destroy();
  guest?.destroy();
  host?.destroy();
}

function waitFor(predicate, label) {
  return new Promise((resolve, reject) => {
    const startedAt = Date.now();
    const timer = setInterval(() => {
      if (predicate()) {
        clearInterval(timer);
        resolve();
      } else if (Date.now() - startedAt > 5000) {
        clearInterval(timer);
        reject(new Error(`Timed out waiting for ${label}.`));
      }
    }, 20);
  });
}
