const FRAME_DOCUMENT_UPDATE = 0x01;
const FRAME_AWARENESS_UPDATE = 0x02;
const FRAME_DOCUMENT_SNAPSHOT = 0x03;
const MAX_DOCUMENT_BYTES = 8 * 1024 * 1024;
const MAX_AWARENESS_BYTES = 64 * 1024;
const MAX_CONNECTIONS = 64;
const PROTOCOL_VERSION = 2;

export default {
  async fetch(request, env) {
    try {
      if (request.method === "OPTIONS") return corsResponse(request, env, null, 204);
      const url = new URL(request.url);
      const route = parseRoute(url.pathname);

      if (request.method === "GET" && route.kind === "health") {
        return corsResponse(request, env, {
          ok: true,
          service: "axoli-collaboration",
          protocolVersion: PROTOCOL_VERSION,
          storageMode: "stateless-relay",
        });
      }

      if (request.method === "POST" && route.kind === "rooms") {
        const body = await readJson(request, 4096);
        const ownerToken = randomHex(32);
        const roomId = await roomIdForToken(ownerToken);
        return corsResponse(request, env, {
          roomId,
          roomName: normalizeRoomName(body.roomName),
          ownerToken,
          relayUrl: `${webSocketOrigin(url)}/collaboration/${roomId}`,
          stateless: true,
        }, 201);
      }

      if (route.roomId && !isRoomId(route.roomId)) return corsResponse(request, env, { error: "Invalid room id." }, 400);
      if (!route.roomId) return corsResponse(request, env, { error: "Not found." }, 404);

      const room = env.COLLABORATION_ROOMS.get(env.COLLABORATION_ROOMS.idFromName(route.roomId));
      if (request.method === "GET" && route.kind === "socket") {
        if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
          return corsResponse(request, env, { error: "A WebSocket upgrade is required." }, 426);
        }
        return room.fetch(request);
      }

      const token = bearerToken(request);
      if (!token || !(await tokenMatchesRoom(token, route.roomId))) {
        return corsResponse(request, env, { error: "Workspace access is required." }, 403);
      }
      if (request.method === "POST" && route.kind === "invites") {
        return corsResponse(request, env, { token, roomId: route.roomId, stateless: true });
      }
      if (request.method === "GET" && route.kind === "status") {
        return relayResponse(request, env, await room.fetch("https://room.internal/status"));
      }
      if (request.method === "DELETE" && route.kind === "room") {
        return relayResponse(request, env, await room.fetch("https://room.internal/room", { method: "DELETE" }));
      }
      return corsResponse(request, env, { error: "Not found." }, 404);
    } catch (error) {
      return corsResponse(request, env, { error: error instanceof Error ? error.message : "Unexpected collaboration error." }, 500);
    }
  },
};

export class CollaborationRoom {
  constructor(ctx) {
    this.ctx = ctx;
    this.operation = Promise.resolve();
    this.connectionRates = new Map();
    this.documentVersion = 0;
  }

  fetch(request) {
    return this.enqueue(() => this.handleFetch(request));
  }

  webSocketMessage(socket, message) {
    return this.enqueue(() => this.handleWebSocketMessage(socket, message));
  }

  webSocketClose(socket) {
    return this.enqueue(() => this.removeSocket(socket));
  }

  webSocketError(socket) {
    return this.enqueue(() => this.removeSocket(socket));
  }

  enqueue(operation) {
    this.operation = this.operation.then(operation, operation);
    return this.operation;
  }

  async handleFetch(request) {
    const path = new URL(request.url).pathname;
    if (request.method === "GET" && path.startsWith("/collaboration/")) return this.openSocket(request);
    if (request.method === "GET" && path === "/status") {
      return jsonResponse({
        connectedDevices: this.authenticatedSockets().length,
        documentVersion: this.documentVersion,
        encryptedBytes: 0,
        stateless: true,
      });
    }
    if (request.method === "DELETE" && path === "/room") return this.closeRoom();
    return jsonResponse({ error: "Not found." }, 404);
  }

  openSocket(request) {
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    server.serializeAttachment({
      authenticated: false,
      connectionId: crypto.randomUUID(),
      clientId: null,
      roomId: new URL(request.url).pathname.split("/").filter(Boolean).at(-1),
    });
    this.ctx.acceptWebSocket(server);
    server.send(JSON.stringify({ type: "auth-required", protocolVersion: PROTOCOL_VERSION }));
    return new Response(null, { status: 101, webSocket: client });
  }

  closeRoom() {
    for (const socket of this.ctx.getWebSockets()) {
      try {
        socket.send(JSON.stringify({ type: "room-deleted" }));
        socket.close(4004, "Live share closed");
      } catch {
        // The socket may already be gone.
      }
    }
    this.connectionRates.clear();
    this.documentVersion = 0;
    return jsonResponse({ ok: true, stateless: true });
  }

  async handleWebSocketMessage(socket, message) {
    const attachment = socket.deserializeAttachment() || {};
    const bytes = typeof message === "string" ? message.length : message.byteLength;
    if (!this.withinRateLimit(attachment.connectionId, bytes)) {
      socket.close(4008, "Rate limit exceeded");
      return;
    }
    if (!attachment.authenticated) {
      if (typeof message !== "string") return socket.close(4003, "Authenticate first");
      return this.authenticateSocket(socket, attachment, message);
    }
    if (typeof message === "string") return this.handleControl(socket, attachment, message);
    return this.handleBinary(socket, new Uint8Array(message));
  }

  async authenticateSocket(socket, attachment, raw) {
    let message;
    try {
      message = JSON.parse(raw);
    } catch {
      return socket.close(4003, "Invalid authentication");
    }
    if (message?.type !== "authenticate" || !isToken(message.token)) return socket.close(4003, "Invalid authentication");

    // Cloudflare does not expose the original request URL from a hibernated socket.
    // The room id is attached by the worker path on first authentication below.
    const expectedRoomId = attachment.roomId;
    if (!expectedRoomId || !(await tokenMatchesRoom(message.token, expectedRoomId))) {
      return socket.close(4003, "Invalid workspace invitation");
    }
    if (this.authenticatedSockets().length >= MAX_CONNECTIONS) return socket.close(4013, "Workspace is full");

    const nextAttachment = {
      ...attachment,
      authenticated: true,
      clientId: null,
      roomId: expectedRoomId,
    };
    socket.serializeAttachment(nextAttachment);
    socket.send(JSON.stringify({
      type: "welcome",
      connectionId: attachment.connectionId,
      roomId: expectedRoomId,
      role: "owner",
      stateless: true,
    }));
    socket.send(JSON.stringify({ type: "ready", documentVersion: this.documentVersion, stateless: true }));
    this.broadcastControl({ type: "sync-request" }, socket);
    this.broadcastControl({ type: "presence-refresh" }, socket);
  }

  handleControl(socket, attachment, raw) {
    if (raw.length > 4096) return socket.close(4009, "Control message too large");
    let message;
    try {
      message = JSON.parse(raw);
    } catch {
      return socket.close(4002, "Invalid control message");
    }
    if (message.type === "presence-register") {
      const clientId = Number(message.clientId);
      if (!Number.isSafeInteger(clientId) || clientId < 0) return socket.close(4002, "Invalid client id");
      socket.serializeAttachment({ ...attachment, clientId });
    }
  }

  handleBinary(socket, frame) {
    if (frame.byteLength < 2 || frame.byteLength > MAX_DOCUMENT_BYTES + 9) {
      return socket.close(4009, "Invalid collaboration frame");
    }
    const kind = frame[0];
    if (kind === FRAME_AWARENESS_UPDATE) {
      if (frame.byteLength > MAX_AWARENESS_BYTES) return socket.close(4009, "Presence update too large");
      this.broadcastBinary(frame, socket);
      return;
    }
    if (kind !== FRAME_DOCUMENT_UPDATE && kind !== FRAME_DOCUMENT_SNAPSHOT) {
      return socket.close(4002, "Unsupported collaboration frame");
    }
    if (kind === FRAME_DOCUMENT_SNAPSHOT && frame.byteLength < 10) {
      return socket.close(4002, "Invalid snapshot frame");
    }
    const payload = kind === FRAME_DOCUMENT_SNAPSHOT ? frame.slice(9) : frame.slice(1);
    this.documentVersion += 1;
    this.broadcastBinary(serverDocumentFrame(kind, this.documentVersion, payload), socket);
  }

  removeSocket(socket) {
    const attachment = socket.deserializeAttachment() || {};
    this.connectionRates.delete(attachment.connectionId);
    if (Number.isSafeInteger(attachment.clientId)) {
      this.broadcastControl({ type: "participant-left", clientId: attachment.clientId }, socket);
    }
    if (!this.authenticatedSockets().length) this.documentVersion = 0;
  }

  authenticatedSockets() {
    return this.ctx.getWebSockets().filter((socket) => socket.deserializeAttachment()?.authenticated);
  }

  broadcastControl(message, excluded = null) {
    const encoded = JSON.stringify(message);
    for (const socket of this.authenticatedSockets()) {
      if (socket === excluded) continue;
      try { socket.send(encoded); } catch { /* Closed while broadcasting. */ }
    }
  }

  broadcastBinary(frame, excluded = null) {
    for (const socket of this.authenticatedSockets()) {
      if (socket === excluded) continue;
      try { socket.send(frame); } catch { /* Closed while broadcasting. */ }
    }
  }

  withinRateLimit(connectionId, bytes) {
    const now = Date.now();
    const current = this.connectionRates.get(connectionId) || { startedAt: now, messages: 0, bytes: 0 };
    if (now - current.startedAt >= 1000) {
      current.startedAt = now;
      current.messages = 0;
      current.bytes = 0;
    }
    current.messages += 1;
    current.bytes += bytes;
    this.connectionRates.set(connectionId, current);
    return current.messages <= 160 && current.bytes <= MAX_DOCUMENT_BYTES;
  }
}

export function parseRoute(pathname) {
  const parts = pathname.split("/").filter(Boolean);
  if (parts.length === 1 && parts[0] === "health") return { kind: "health" };
  if (parts.length === 2 && parts[0] === "v1" && parts[1] === "rooms") return { kind: "rooms" };
  if (parts.length === 2 && parts[0] === "collaboration") return { kind: "socket", roomId: parts[1] };
  if (parts.length === 3 && parts[0] === "v1" && parts[1] === "rooms") return { kind: "room", roomId: parts[2] };
  if (parts.length === 4 && parts[0] === "v1" && parts[1] === "rooms" && parts[3] === "invites") return { kind: "invites", roomId: parts[2] };
  if (parts.length === 4 && parts[0] === "v1" && parts[1] === "rooms" && parts[3] === "status") return { kind: "status", roomId: parts[2] };
  return { kind: "missing" };
}

export function serverDocumentFrame(kind, version, payload) {
  const bytes = payload instanceof Uint8Array ? payload : new Uint8Array(payload);
  const frame = new Uint8Array(9 + bytes.byteLength);
  frame[0] = kind;
  new DataView(frame.buffer).setBigUint64(1, BigInt(version), false);
  frame.set(bytes, 9);
  return frame;
}

export function normalizeRoomName(value) {
  const normalized = String(value || "Axoli workspace").trim().replace(/[\u0000-\u001f\u007f]/g, "");
  return normalized.slice(0, 96) || "Axoli workspace";
}

export function isRoomId(value) {
  return /^[0-9a-f]{32}$/.test(String(value || ""));
}

export async function roomIdForToken(token) {
  if (!isToken(token)) throw new Error("Invalid collaboration token.");
  return (await hashToken(token)).slice(0, 32);
}

async function tokenMatchesRoom(token, roomId) {
  return isToken(token) && isRoomId(roomId) && (await roomIdForToken(token)) === roomId;
}

function isToken(value) {
  return /^[0-9a-f]{64}$/.test(String(value || ""));
}

function bearerToken(request) {
  const authorization = request.headers.get("authorization") || "";
  return authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : null;
}

async function hashToken(token) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return bytesToHex(new Uint8Array(digest));
}

function randomHex(bytes) {
  const value = new Uint8Array(bytes);
  crypto.getRandomValues(value);
  return bytesToHex(value);
}

function bytesToHex(bytes) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function webSocketOrigin(url) {
  return `${url.protocol === "https:" ? "wss:" : "ws:"}//${url.host}`;
}

async function readJson(request, maxBytes) {
  const text = await request.text();
  if (text.length > maxBytes) throw new Error("Request body is too large.");
  if (!text) return {};
  const value = JSON.parse(text);
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

async function relayResponse(request, env, response) {
  const body = response.status === 204 ? null : await response.text();
  const headers = corsHeaders(request, env);
  const contentType = response.headers.get("content-type");
  if (contentType) headers.set("content-type", contentType);
  return new Response(body, { status: response.status, headers });
}

function corsResponse(request, env, value, status = 200) {
  return new Response(value == null ? null : JSON.stringify(value), {
    status,
    headers: corsHeaders(request, env, value == null ? null : "application/json; charset=utf-8"),
  });
}

function corsHeaders(request, env, contentType = "application/json; charset=utf-8") {
  const headers = new Headers();
  if (contentType) headers.set("content-type", contentType);
  headers.set("cache-control", "no-store");
  headers.set("access-control-allow-methods", "GET,POST,DELETE,OPTIONS");
  headers.set("access-control-allow-headers", "authorization,content-type");
  const origin = request.headers.get("origin");
  const allowed = String(env.ALLOWED_ORIGINS || "").split(",").map((entry) => entry.trim()).filter(Boolean);
  if (origin && (allowed.includes(origin) || allowed.includes("*"))) {
    headers.set("access-control-allow-origin", origin);
    headers.set("vary", "origin");
  }
  return headers;
}

function jsonResponse(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}
