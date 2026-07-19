import assert from "node:assert/strict";

const origin = process.env.AXOLI_COLLAB_TEST_URL || "http://127.0.0.1:8787";
const createdResponse = await fetch(`${origin}/v1/rooms`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ roomName: "Integration workspace" }),
});
assert.equal(createdResponse.status, 201);
const created = await createdResponse.json();
assert.match(created.roomId, /^[0-9a-f]{32}$/);
assert.match(created.ownerToken, /^[0-9a-f]{64}$/);
assert.equal(created.stateless, true);
const relayUrl = `${origin.replace(/^http/, "ws")}/collaboration/${created.roomId}`;

const first = await connect(relayUrl, created.ownerToken, "device-owner");
const second = await connect(relayUrl, created.ownerToken, "device-editor");
assert.equal(first.welcome.stateless, true);
assert.equal(second.ready.stateless, true);

const opaqueUpdate = Uint8Array.from([1, 4, 7, 10, 13, 16]);
const updateFrame = new Uint8Array(1 + opaqueUpdate.length);
updateFrame[0] = 0x01;
updateFrame.set(opaqueUpdate, 1);
first.socket.send(updateFrame);
const relayed = await second.messages.nextBinary();
assert.equal(relayed[0], 0x01);
assert.deepEqual(Array.from(relayed.slice(9)), Array.from(opaqueUpdate));

const inviteResponse = await fetch(`${origin}/v1/rooms/${created.roomId}/invites`, {
  method: "POST",
  headers: { authorization: `Bearer ${created.ownerToken}` },
});
assert.equal(inviteResponse.status, 200);
assert.equal((await inviteResponse.json()).token, created.ownerToken);

await closeSocket(first.socket);
await closeSocket(second.socket);
const afterDisconnect = await connect(relayUrl, created.ownerToken, "device-returning");
await assert.rejects(afterDisconnect.messages.nextBinary(250), /Timed out/);
await closeSocket(afterDisconnect.socket);

const deleteResponse = await fetch(`${origin}/v1/rooms/${created.roomId}`, {
  method: "DELETE",
  headers: { authorization: `Bearer ${created.ownerToken}` },
});
assert.equal(deleteResponse.status, 200);
console.log("Stateless Cloudflare collaboration integration passed");

async function connect(url, token, deviceId) {
  const socket = new WebSocket(url);
  socket.binaryType = "arraybuffer";
  const messages = messageQueue(socket);
  await once(socket, "open");
  socket.send(JSON.stringify({ type: "authenticate", token, deviceId, displayName: deviceId, lastAckVersion: 0 }));
  let welcome;
  let ready;
  while (!ready) {
    const value = await messages.next();
    if (typeof value !== "string") continue;
    const control = JSON.parse(value);
    if (control.type === "welcome") welcome = control;
    if (control.type === "ready") ready = control;
  }
  return { socket, messages, welcome, ready };
}

function messageQueue(socket) {
  const queued = [];
  const waiting = [];
  socket.addEventListener("message", (event) => {
    const resolve = waiting.shift();
    if (resolve) resolve(event.data);
    else queued.push(event.data);
  });
  return {
    next(timeoutMs = 5000) {
      if (queued.length) return Promise.resolve(queued.shift());
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("Timed out waiting for collaboration message.")), timeoutMs);
        waiting.push((value) => { clearTimeout(timer); resolve(value); });
      });
    },
    async nextBinary(timeoutMs = 5000) {
      while (true) {
        const value = await this.next(timeoutMs);
        if (typeof value !== "string") return new Uint8Array(value);
      }
    },
  };
}

function once(target, type) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${type}.`)), 5000);
    target.addEventListener(type, (event) => { clearTimeout(timer); resolve(event); }, { once: true });
    target.addEventListener("error", () => { clearTimeout(timer); reject(new Error("WebSocket failed.")); }, { once: true });
  });
}

function closeSocket(socket) {
  if (socket.readyState === WebSocket.CLOSED) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, 1000);
    socket.addEventListener("close", () => { clearTimeout(timer); resolve(); }, { once: true });
    socket.close(1000, "Integration complete");
  });
}
