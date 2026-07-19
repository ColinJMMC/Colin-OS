export const YJS_IMPORT_PATH = "yjs";
export const Y_AWARENESS_IMPORT_PATH = "y-protocols/awareness.js";
export const DEFAULT_COLLABORATION_SERVICE_URL = "https://collab.axolicreator.fyi";

export const COLLABORATION_STATUS = Object.freeze({
  IDLE: "idle",
  CONNECTING: "connecting",
  SYNCING: "syncing",
  CONNECTED: "connected",
  RECONNECTING: "reconnecting",
  DISCONNECTED: "disconnected",
  ERROR: "error",
});

const FRAME = Object.freeze({
  DOCUMENT_UPDATE: 0x01,
  AWARENESS_UPDATE: 0x02,
  DOCUMENT_SNAPSHOT: 0x03,
});
const REMOTE_ORIGIN = Object.freeze({ source: "axoli-collaboration-remote" });
const NETWORK_BATCH_MS = 20;
const MAX_FRAME_BYTES = 8 * 1024 * 1024;
const DEFAULT_CONNECT_TIMEOUT_MS = 15_000;
const RECONNECT_MIN_MS = 500;
const RECONNECT_MAX_MS = 30_000;
const ENCRYPTION_VERSION = 0x01;
const ENCRYPTION_IV_BYTES = 12;
const ENCRYPTION_KEY_BYTES = 32;
const PRESENCE_COLORS = Object.freeze([
  "#ff6b8a",
  "#4cc9a7",
  "#f3b63f",
  "#5ba6ff",
  "#d27cff",
  "#ff8f5b",
  "#45c4dc",
  "#b6cf4b",
]);
const DEPENDENCY_IMPORTERS = Object.freeze({
  [YJS_IMPORT_PATH]: () => import("yjs"),
  [Y_AWARENESS_IMPORT_PATH]: () => import("y-protocols/awareness.js"),
});

let collaborationModulesPromise;

export async function loadCollaborationDependencies() {
  collaborationModulesPromise ||= Promise.all([
    DEPENDENCY_IMPORTERS[YJS_IMPORT_PATH](),
    DEPENDENCY_IMPORTERS[Y_AWARENESS_IMPORT_PATH](),
  ]).then(([Y, awarenessProtocol]) => ({ Y, awarenessProtocol }));
  return collaborationModulesPromise;
}

export class CollaborationSession extends EventTarget {
  static async create(options = {}) {
    const modules = await loadCollaborationDependencies();
    return new CollaborationSession(modules, options);
  }

  constructor({ Y, awarenessProtocol }, options = {}) {
    super();
    this.Y = Y;
    this.awarenessProtocol = awarenessProtocol;
    this.doc = options.doc || new Y.Doc({ guid: options.documentId });
    this.awareness = options.awareness || new awarenessProtocol.Awareness(this.doc);
    this.workspace = this.doc.getMap("workspace");
    this.editors = this.doc.getMap("editors");
    this.localOrigin = Object.freeze({ source: "axoli-collaboration-local", clientId: this.doc.clientID });
    this.historyOrigin = Object.freeze({ source: "axoli-collaboration-history", clientId: this.doc.clientID });
    this.undoManager = new Y.UndoManager([this.workspace, this.editors], {
      trackedOrigins: new Set([this.localOrigin]),
      captureTimeout: 450,
    });
    this.status = COLLABORATION_STATUS.IDLE;
    this.statusDetail = null;
    this.invite = null;
    this.roomId = null;
    this.connectionId = null;
    this.serverVersion = 0;
    this.socket = null;
    this.reconnectAttempt = 0;
    this.reconnectTimer = null;
    this.networkBatchTimer = null;
    this.snapshotTimer = null;
    this.documentEventQueued = false;
    this.pendingDocumentUpdates = [];
    this.inboundQueue = Promise.resolve();
    this.outboundQueue = Promise.resolve();
    this.encryptionKey = null;
    this.role = null;
    this.expiresAt = null;
    this.shouldReconnect = false;
    this.destroyed = false;
    this.user = normalizeUser(options.user);

    this._handleDocumentUpdate = this._handleDocumentUpdate.bind(this);
    this._handleAwarenessUpdate = this._handleAwarenessUpdate.bind(this);
    this.doc.on("update", this._handleDocumentUpdate);
    this.awareness.on("update", this._handleAwarenessUpdate);
    this.awareness.setLocalState({ user: this.user, editor: null, cursor: null });

    if (options.workspace) this.replaceWorkspace(options.workspace, "initial-workspace");
  }

  async connect(invite, options = {}) {
    this._assertActive();
    this.invite = normalizeInvite(invite);
    this.roomId = this.invite.roomId || roomIdFromUrl(this.invite.relayUrl);
    this.encryptionKey = this.invite.encryptionKey
      ? await importCollaborationKey(this.invite.encryptionKey)
      : null;
    this.shouldReconnect = options.reconnect !== false;
    this.reconnectAttempt = 0;
    if (!this.awareness.getLocalState()) {
      this.awareness.setLocalState({ user: this.user, editor: null, cursor: null });
    }
    this._clearReconnectTimer();
    this._openSocket(false);
    await this.waitUntilConnected(options.timeoutMs || DEFAULT_CONNECT_TIMEOUT_MS);
    return this;
  }

  waitUntilConnected(timeoutMs = DEFAULT_CONNECT_TIMEOUT_MS) {
    if (this.status === COLLABORATION_STATUS.CONNECTED) return Promise.resolve(this);
    return new Promise((resolve, reject) => {
      const timeout = window.setTimeout(() => {
        cleanup();
        reject(new Error("The collaboration relay did not finish the initial sync in time."));
      }, timeoutMs);
      const onStatus = (event) => {
        if (event.detail.status === COLLABORATION_STATUS.CONNECTED) {
          cleanup();
          resolve(this);
        } else if (
          !this.shouldReconnect
          && [COLLABORATION_STATUS.ERROR, COLLABORATION_STATUS.DISCONNECTED].includes(event.detail.status)
        ) {
          cleanup();
          reject(new Error(event.detail.message || "The collaboration connection failed."));
        }
      };
      const cleanup = () => {
        window.clearTimeout(timeout);
        this.removeEventListener("statuschange", onStatus);
      };
      this.addEventListener("statuschange", onStatus);
    });
  }

  disconnect() {
    this.shouldReconnect = false;
    this._clearReconnectTimer();
    this._clearNetworkTimers();
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.awareness.setLocalState(null);
      this.socket.close(1000, "Client disconnected");
    } else {
      this.socket?.close();
    }
    this.socket = null;
    this._removeRemotePresence();
    this._setStatus(COLLABORATION_STATUS.DISCONNECTED);
  }

  destroy() {
    if (this.destroyed) return;
    this.disconnect();
    this.destroyed = true;
    this.doc.off("update", this._handleDocumentUpdate);
    this.awareness.off("update", this._handleAwarenessUpdate);
    this.awareness.destroy();
    this.undoManager.destroy();
    this.doc.destroy();
  }

  replaceWorkspace(workspace, origin = "workspace-replace") {
    assertJsonObject(workspace, "workspace");
    this.doc.transact(() => reconcileYMap(this.workspace, workspace, this.Y), origin);
  }

  replaceLocalWorkspace(workspace) {
    this.replaceWorkspace(workspace, this.localOrigin);
  }

  replaceHistoryWorkspace(workspace) {
    this.replaceWorkspace(workspace, this.historyOrigin);
  }

  undoLocalWorkspace() {
    this.undoManager.stopCapturing();
    this.undoManager.undo();
    return this.getWorkspaceSnapshot();
  }

  redoLocalWorkspace() {
    this.undoManager.stopCapturing();
    this.undoManager.redo();
    return this.getWorkspaceSnapshot();
  }

  canUndoLocalWorkspace() {
    return this.undoManager.undoStack.length > 0;
  }

  canRedoLocalWorkspace() {
    return this.undoManager.redoStack.length > 0;
  }

  getWorkspaceSnapshot() {
    return sharedValueToJson(this.workspace);
  }

  setWorkspaceValue(path, value, origin = "workspace-field") {
    const parts = normalizePath(path);
    if (!parts.length) throw new Error("A workspace field path is required.");
    this.doc.transact(() => {
      const parent = resolveYMapPath(this.workspace, parts.slice(0, -1), this.Y);
      parent.set(parts.at(-1), jsonToSharedValue(value, this.Y));
    }, origin);
  }

  deleteWorkspaceValue(path, origin = "workspace-field") {
    const parts = normalizePath(path);
    if (!parts.length) return false;
    let removed = false;
    this.doc.transact(() => {
      const parent = resolveYMapPath(this.workspace, parts.slice(0, -1), this.Y, false);
      removed = parent?.delete(parts.at(-1)) || false;
    }, origin);
    return removed;
  }

  deleteWorkspaceCollectionItem(collectionName, itemId, origin = "workspace-collection-delete") {
    const collectionKey = normalizeIdentifier(collectionName, "workspace collection");
    const identity = normalizeIdentity(itemId);
    if (!identity) throw new Error("A workspace collection item id is required.");
    let removed = false;
    this.doc.transact(() => {
      const collection = this.workspace.get(collectionKey);
      if (isIdentityCollection(collection)) {
        const items = collection.get(IDENTITY_COLLECTION_ITEMS);
        const order = collection.get(IDENTITY_COLLECTION_ORDER);
        removed = items instanceof this.Y.Map ? items.delete(identity) : false;
        if (order instanceof this.Y.Map) order.delete(identity);
        return;
      }
      if (collection instanceof this.Y.Array) {
        const index = collection.toArray().findIndex((entry) => normalizeIdentity(sharedValueToJson(entry)?.id) === identity);
        if (index >= 0) {
          collection.delete(index, 1);
          removed = true;
        }
      }
    }, origin);
    return removed;
  }

  getEditorMap(editorId) {
    const id = normalizeIdentifier(editorId, "editor id");
    let editor = this.editors.get(id);
    if (!(editor instanceof this.Y.Map)) {
      editor = new this.Y.Map();
      this.editors.set(id, editor);
    }
    return editor;
  }

  replaceEditorState(editorId, state, origin = "editor-state") {
    assertJsonObject(state, "editor state");
    const editor = this.getEditorMap(editorId);
    this.doc.transact(() => reconcileYMap(editor, state, this.Y), origin);
  }

  getEditorState(editorId) {
    const editor = this.editors.get(String(editorId));
    return editor instanceof this.Y.Map ? sharedValueToJson(editor) : null;
  }

  getEditorText(editorId, field = "content") {
    const editor = this.getEditorMap(editorId);
    const key = normalizeIdentifier(field, "editor text field");
    let text = editor.get(key);
    if (!(text instanceof this.Y.Text)) {
      text = new this.Y.Text(typeof text === "string" ? text : "");
      editor.set(key, text);
    }
    return text;
  }

  createUndoManager(scopes = [this.workspace, this.editors], options = {}) {
    return new this.Y.UndoManager(scopes, options);
  }

  subscribeWorkspace(listener, options = {}) {
    if (typeof listener !== "function") throw new TypeError("A workspace listener is required.");
    const handler = (event) => listener(event.detail.workspace, event.detail);
    this.addEventListener("documentchange", handler);
    if (options.emitCurrent !== false) listener(this.getWorkspaceSnapshot(), { initial: true });
    return () => this.removeEventListener("documentchange", handler);
  }

  setUser(user) {
    this.user = normalizeUser({ ...this.user, ...user });
    this.awareness.setLocalStateField("user", this.user);
  }

  setEditorPresence(editor) {
    this.awareness.setLocalStateField("editor", normalizeEditorPresence(editor));
  }

  setCursorPresence(cursor) {
    this.awareness.setLocalStateField("cursor", normalizeCursorPresence(cursor));
  }

  setPresence({ user, editor, cursor } = {}) {
    if (user !== undefined) this.user = normalizeUser({ ...this.user, ...user });
    const current = this.awareness.getLocalState() || {};
    this.awareness.setLocalState({
      ...current,
      user: this.user,
      editor: editor === undefined ? current.editor || null : normalizeEditorPresence(editor),
      cursor: cursor === undefined ? current.cursor || null : normalizeCursorPresence(cursor),
    });
  }

  getParticipants() {
    return Array.from(this.awareness.getStates(), ([clientId, state]) => ({
      clientId,
      isLocal: clientId === this.doc.clientID,
      user: normalizeRemoteUser(state?.user, clientId),
      editor: normalizeEditorPresence(state?.editor),
      cursor: normalizeCursorPresence(state?.cursor),
    })).sort((left, right) => Number(right.isLocal) - Number(left.isLocal)
      || left.user.name.localeCompare(right.user.name));
  }

  async createInvite(options = {}) {
    if (!this.roomId) throw new Error("Connect or host a room before creating another invite.");
    if (this.invite?.scope === "external") {
      if (this.role !== "owner") throw new Error("Only the shared workspace owner can create invitations.");
      const result = await collaborationRequest(
        `${httpOriginFromRelayUrl(this.invite.relayUrl)}/v1/rooms/${this.roomId}/invites`,
        { method: "POST", token: this.invite.authToken },
      );
      return normalizeInvite(createCloudInviteUrl(
        this.invite.relayUrl,
        result.token,
        this.invite.encryptionKey,
      ));
    }
    const result = await invokeNative("collaboration_create_invite", {
      roomId: this.roomId,
      advertisedHost: options.advertisedHost || null,
    });
    return normalizeInvite(result);
  }

  async revokeInvite(invite) {
    const normalized = normalizeInvite(invite);
    const token = new URL(normalized.relayUrl).searchParams.get("token");
    if (!token) throw new Error("The invite has no room token.");
    return invokeNative("collaboration_revoke_invite", { roomId: this.roomId, token });
  }

  async deleteSharedRoom() {
    if (this.invite?.scope !== "external") throw new Error("This is not a cloud shared workspace.");
    if (this.role !== "owner") throw new Error("Only the shared workspace owner can delete it.");
    return collaborationRequest(`${httpOriginFromRelayUrl(this.invite.relayUrl)}/v1/rooms/${this.roomId}`, {
      method: "DELETE",
      token: this.invite.authToken,
    });
  }

  _openSocket(isReconnect) {
    if (!this.invite || this.destroyed) return;
    const previous = this.socket;
    this.socket = null;
    if (previous && previous.readyState < WebSocket.CLOSING) previous.close(1000, "Replaced connection");

    this._setStatus(
      isReconnect ? COLLABORATION_STATUS.RECONNECTING : COLLABORATION_STATUS.CONNECTING,
      isReconnect ? `Reconnect attempt ${this.reconnectAttempt}` : null,
    );

    let socket;
    try {
      socket = new WebSocket(this.invite.relayUrl);
    } catch (error) {
      this._handleSocketFailure(error);
      return;
    }
    socket.binaryType = "arraybuffer";
    this.socket = socket;

    socket.addEventListener("open", () => {
      if (this.socket !== socket) return;
      this._setStatus(COLLABORATION_STATUS.SYNCING, "Authenticating and replaying room state");
      if (this.invite.tokenTransport === "fragment") this._sendAuthentication();
    });
    socket.addEventListener("message", (event) => {
      if (this.socket !== socket) return;
      this.inboundQueue = this.inboundQueue.then(async () => {
        if (this.socket !== socket) return;
        if (typeof event.data === "string") this._handleControlMessage(event.data);
        else await this._handleBinaryMessage(new Uint8Array(event.data));
      }).catch((error) => {
        this._emitError(error);
        socket.close(4002, "Invalid collaboration frame");
      });
    });
    socket.addEventListener("error", () => {
      if (this.socket === socket) this._emitError(new Error("The collaboration WebSocket reported a connection error."));
    });
    socket.addEventListener("close", (event) => {
      if (this.socket !== socket) return;
      this.socket = null;
      this._clearNetworkTimers();
      this.pendingDocumentUpdates.length = 0;
      this._removeRemotePresence();
      if (this.shouldReconnect && !this.destroyed && event.code !== 1000) {
        this._scheduleReconnect(event.reason || `Connection closed (${event.code})`);
      } else {
        this._setStatus(COLLABORATION_STATUS.DISCONNECTED, event.reason || null);
      }
    });
  }

  _handleControlMessage(raw) {
    if (raw.length > 4096) throw new Error("The relay sent an oversized control message.");
    const message = JSON.parse(raw);
    if (!message || typeof message.type !== "string") throw new Error("The relay sent an invalid control message.");

    if (message.type === "auth-required") {
      this._sendAuthentication();
    } else if (message.type === "welcome") {
      this.connectionId = String(message.connectionId || "");
      this.roomId = String(message.roomId || this.roomId || "");
      this.role = message.role ? String(message.role) : null;
      this.expiresAt = message.expiresAt ? Number(message.expiresAt) : null;
    } else if (message.type === "ready") {
      this.serverVersion = toSafeVersion(message.documentVersion);
      this.reconnectAttempt = 0;
      this._sendControl({ type: "presence-register", clientId: this.doc.clientID });
      this._sendAwarenessState();
      this._sendSnapshot();
      this._sendAcknowledgement();
      this._setStatus(COLLABORATION_STATUS.CONNECTED);
    } else if (message.type === "presence-refresh") {
      this._sendAwarenessState();
    } else if (message.type === "sync-request") {
      this._sendSnapshot();
    } else if (message.type === "participant-left") {
      const clientId = Number(message.clientId);
      if (Number.isSafeInteger(clientId) && clientId !== this.doc.clientID) {
        this.awarenessProtocol.removeAwarenessStates(this.awareness, [clientId], REMOTE_ORIGIN);
      }
    } else if (message.type === "snapshot-rejected") {
      this.serverVersion = Math.max(this.serverVersion, toSafeVersion(message.documentVersion));
      window.clearTimeout(this.snapshotTimer);
      this.snapshotTimer = null;
      this.snapshotTimer = window.setTimeout(() => this._sendSnapshot(), 2_000);
    } else if (message.type === "snapshot-required") {
      this.serverVersion = Math.max(this.serverVersion, toSafeVersion(message.documentVersion));
      this._sendSnapshot();
    } else if (message.type === "room-deleted") {
      this.shouldReconnect = false;
      throw new Error("This shared workspace was deleted by its owner.");
    } else if (message.type === "error") {
      throw new Error(String(message.message || "The collaboration relay rejected a message."));
    }
  }

  async _handleBinaryMessage(frame) {
    if (frame.byteLength < 2 || frame.byteLength > MAX_FRAME_BYTES) {
      throw new Error("The relay sent an invalid binary frame size.");
    }
    const kind = frame[0];
    if (kind === FRAME.AWARENESS_UPDATE) {
      const payload = await this._decryptFramePayload(kind, frame.subarray(1));
      this.awarenessProtocol.applyAwarenessUpdate(this.awareness, payload, REMOTE_ORIGIN);
      return;
    }
    if ((kind === FRAME.DOCUMENT_UPDATE || kind === FRAME.DOCUMENT_SNAPSHOT) && frame.byteLength > 9) {
      this.serverVersion = Math.max(this.serverVersion, readUint64(frame, 1));
      const payload = await this._decryptFramePayload(kind, frame.subarray(9));
      this.Y.applyUpdate(this.doc, payload, REMOTE_ORIGIN);
      this._scheduleDocumentEvent("remote");
      this._sendAcknowledgement();
      return;
    }
    throw new Error(`The relay sent unsupported binary frame type ${kind}.`);
  }

  _handleDocumentUpdate(update, origin) {
    this._scheduleDocumentEvent(origin === REMOTE_ORIGIN ? "remote" : "local");
    if (origin === REMOTE_ORIGIN || this.status !== COLLABORATION_STATUS.CONNECTED) return;
    this.pendingDocumentUpdates.push(update);
    if (!this.networkBatchTimer) {
      this.networkBatchTimer = window.setTimeout(() => this._flushDocumentUpdates(), NETWORK_BATCH_MS);
    }
  }

  _flushDocumentUpdates() {
    window.clearTimeout(this.networkBatchTimer);
    this.networkBatchTimer = null;
    if (!this.pendingDocumentUpdates.length || this.status !== COLLABORATION_STATUS.CONNECTED) return;
    const updates = this.pendingDocumentUpdates.splice(0);
    const merged = updates.length === 1 ? updates[0] : this.Y.mergeUpdates(updates);
    this._sendFrame(FRAME.DOCUMENT_UPDATE, merged);
  }

  _handleAwarenessUpdate({ added, updated, removed }, origin) {
    this._emitPresenceChange();
    if (origin === REMOTE_ORIGIN || this.status !== COLLABORATION_STATUS.CONNECTED) return;
    const clients = added.concat(updated, removed);
    if (!clients.length) return;
    const update = this.awarenessProtocol.encodeAwarenessUpdate(this.awareness, clients);
    this._sendFrame(FRAME.AWARENESS_UPDATE, update);
  }

  _sendAwarenessState() {
    const clients = Array.from(this.awareness.getStates().keys()).filter((id) => id === this.doc.clientID);
    if (!clients.length) return;
    this._sendFrame(
      FRAME.AWARENESS_UPDATE,
      this.awarenessProtocol.encodeAwarenessUpdate(this.awareness, clients),
    );
  }

  _sendSnapshot() {
    if (this.status !== COLLABORATION_STATUS.CONNECTED && this.status !== COLLABORATION_STATUS.SYNCING) return;
    window.clearTimeout(this.snapshotTimer);
    this.snapshotTimer = null;
    const update = this.Y.encodeStateAsUpdate(this.doc);
    const payload = new Uint8Array(8 + update.byteLength);
    writeUint64(payload, 0, this.serverVersion);
    payload.set(update, 8);
    this._sendFrame(FRAME.DOCUMENT_SNAPSHOT, payload);
  }

  _sendControl(message) {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
  }

  _sendAuthentication() {
    if (!this.invite?.authToken) return;
    this._sendControl({
      type: "authenticate",
      token: this.invite.authToken,
      deviceId: this.user.id,
      displayName: this.user.name,
      lastAckVersion: this.serverVersion,
    });
  }

  _sendAcknowledgement() {
    if (this.invite?.tokenTransport !== "fragment") return;
    this._sendControl({ type: "ack", documentVersion: this.serverVersion });
  }

  _sendFrame(kind, payload) {
    const socket = this.socket;
    if (socket?.readyState !== WebSocket.OPEN) return false;
    const bytes = payload instanceof Uint8Array ? payload : new Uint8Array(payload);
    if (bytes.byteLength + 1 > MAX_FRAME_BYTES) {
      throw new Error(`Collaboration frame exceeds the ${MAX_FRAME_BYTES} byte client limit.`);
    }
    this.outboundQueue = this.outboundQueue.then(async () => {
      if (this.socket !== socket || socket.readyState !== WebSocket.OPEN) return;
      let encoded = bytes;
      if (this.encryptionKey) {
        if (kind === FRAME.DOCUMENT_SNAPSHOT) {
          const encrypted = await encryptCollaborationPayload(
            this.encryptionKey,
            this.roomId,
            kind,
            bytes.subarray(8),
          );
          encoded = concatBytes(bytes.subarray(0, 8), encrypted);
        } else {
          encoded = await encryptCollaborationPayload(this.encryptionKey, this.roomId, kind, bytes);
        }
      }
      if (encoded.byteLength + 1 > MAX_FRAME_BYTES) throw new Error("Encrypted collaboration frame is too large.");
      const frame = new Uint8Array(encoded.byteLength + 1);
      frame[0] = kind;
      frame.set(encoded, 1);
      socket.send(frame);
    }).catch((error) => this._emitError(error));
    return true;
  }

  async _decryptFramePayload(kind, payload) {
    if (!this.encryptionKey) return payload;
    return decryptCollaborationPayload(this.encryptionKey, this.roomId, kind, payload);
  }

  _scheduleReconnect(reason) {
    this.reconnectAttempt += 1;
    const exponential = Math.min(RECONNECT_MAX_MS, RECONNECT_MIN_MS * (2 ** (this.reconnectAttempt - 1)));
    const delay = Math.round(exponential * (0.8 + Math.random() * 0.4));
    this._setStatus(COLLABORATION_STATUS.RECONNECTING, `${reason}. Retrying in ${delay} ms.`);
    this._clearReconnectTimer();
    this.reconnectTimer = window.setTimeout(() => this._openSocket(true), delay);
  }

  _handleSocketFailure(error) {
    this._emitError(error);
    if (this.shouldReconnect) this._scheduleReconnect(error?.message || "Connection failed");
    else this._setStatus(COLLABORATION_STATUS.ERROR, error?.message || String(error));
  }

  _setStatus(status, message = null) {
    if (this.status === status && this.statusDetail === message) return;
    this.status = status;
    this.statusDetail = message;
    this.dispatchEvent(new CustomEvent("statuschange", { detail: { status, message } }));
  }

  _scheduleDocumentEvent(source) {
    if (this.documentEventQueued) return;
    this.documentEventQueued = true;
    queueMicrotask(() => {
      this.documentEventQueued = false;
      if (this.destroyed) return;
      this.dispatchEvent(new CustomEvent("documentchange", {
        detail: { source, workspace: this.getWorkspaceSnapshot(), documentVersion: this.serverVersion },
      }));
    });
  }

  _emitPresenceChange() {
    this.dispatchEvent(new CustomEvent("presencechange", { detail: { participants: this.getParticipants() } }));
  }

  _emitError(error) {
    const normalized = error instanceof Error ? error : new Error(String(error));
    this.dispatchEvent(new CustomEvent("collaborationerror", { detail: { error: normalized } }));
  }

  _removeRemotePresence() {
    const remoteIds = Array.from(this.awareness.getStates().keys()).filter((id) => id !== this.doc.clientID);
    if (remoteIds.length) this.awarenessProtocol.removeAwarenessStates(this.awareness, remoteIds, REMOTE_ORIGIN);
  }

  _clearReconnectTimer() {
    window.clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
  }

  _clearNetworkTimers() {
    window.clearTimeout(this.networkBatchTimer);
    window.clearTimeout(this.snapshotTimer);
    this.networkBatchTimer = null;
    this.snapshotTimer = null;
  }

  _assertActive() {
    if (this.destroyed) throw new Error("This collaboration session has been destroyed.");
  }
}

export async function hostCollaboration(options = {}) {
  if (!options.workspace) throw new Error("Hosting requires the current workspace JSON.");
  if (options.serviceUrl) return hostCloudCollaboration(options);
  const invite = normalizeInvite(await invokeNative("collaboration_start_host", {
    bindAddress: options.bindAddress || "127.0.0.1",
    port: Number.isInteger(options.port) ? options.port : 0,
    advertisedHost: options.advertisedHost || null,
    roomName: options.roomName || options.workspace.name || null,
  }));
  const session = await CollaborationSession.create({ workspace: options.workspace, user: options.user });
  await session.connect(invite, { timeoutMs: options.timeoutMs, reconnect: true });
  const editorInvite = await session.createInvite();
  return { invite: editorInvite, ownerInvite: invite, session };
}

export async function hostCloudCollaboration(options = {}) {
  if (!options.workspace) throw new Error("Sharing requires the current workspace JSON.");
  const serviceUrl = normalizeServiceUrl(options.serviceUrl || DEFAULT_COLLABORATION_SERVICE_URL);
  const created = await collaborationRequest(`${serviceUrl}/v1/rooms`, {
    method: "POST",
    body: {
      roomName: options.roomName || options.workspace.name || "Axoli workspace",
    },
  });
  const keyBytes = new Uint8Array(ENCRYPTION_KEY_BYTES);
  globalThis.crypto.getRandomValues(keyBytes);
  const invite = normalizeInvite({
    relayUrl: createCloudInviteUrl(
      localRelayOverride(created.relayUrl, serviceUrl),
      created.ownerToken,
      bytesToBase64Url(keyBytes),
    ),
    scope: "external",
  });
  const session = await CollaborationSession.create({ workspace: options.workspace, user: options.user });
  await session.connect(invite, { timeoutMs: options.timeoutMs, reconnect: true });
  return { invite, session };
}

export async function joinCollaboration(invite, options = {}) {
  const session = await CollaborationSession.create({ user: options.user, documentId: options.documentId });
  await session.connect(invite, { timeoutMs: options.timeoutMs, reconnect: options.reconnect !== false });
  return session;
}

export async function createCollaborationInvite(roomId, options = {}) {
  return normalizeInvite(await invokeNative("collaboration_create_invite", {
    roomId: normalizeIdentifier(roomId, "room id"),
    advertisedHost: options.advertisedHost || null,
  }));
}

export async function stopCollaborationHost() {
  return invokeNative("collaboration_stop_host");
}

export async function getCollaborationHostStatus() {
  return invokeNative("collaboration_host_status");
}

const IDENTITY_COLLECTION_MARKER = "__axoli_identity_collection__";
const IDENTITY_COLLECTION_ITEMS = "items";
const IDENTITY_COLLECTION_ORDER = "order";
const IDENTITY_COLLECTION_KEYS = new Set(["elements", "resources", "variables", "assets"]);

function reconcileYMap(target, source, Y) {
  const sourceKeys = new Set(Object.keys(source));
  for (const key of target.keys()) {
    if (!sourceKeys.has(key)) target.delete(key);
  }
  for (const [key, value] of Object.entries(source)) {
    const current = target.get(key);
    if (isPlainObject(value) && current instanceof Y.Map) {
      reconcileYMap(current, value, Y);
    } else if (Array.isArray(value) && shouldUseIdentityCollection(value, current, key)) {
      if (isIdentityCollection(current)) {
        reconcileIdentityCollection(current, value, Y);
      } else {
        target.set(key, createIdentityCollection(value, Y));
      }
    } else if (Array.isArray(value) && current instanceof Y.Array) {
      if (!jsonValuesEqual(current.toJSON(), value)) {
        current.delete(0, current.length);
        if (value.length) current.insert(0, value.map((entry) => jsonToSharedValue(entry, Y)));
      }
    } else if (!jsonValuesEqual(sharedValueToJson(current), value)) {
      target.set(key, jsonToSharedValue(value, Y));
    }
  }
}

function jsonToSharedValue(value, Y) {
  if (Array.isArray(value)) {
    if (isIdentityArray(value)) return createIdentityCollection(value, Y);
    const array = new Y.Array();
    if (value.length) array.insert(0, value.map((entry) => jsonToSharedValue(entry, Y)));
    return array;
  }
  if (isPlainObject(value)) {
    const map = new Y.Map();
    for (const [key, entry] of Object.entries(value)) map.set(key, jsonToSharedValue(entry, Y));
    return map;
  }
  if (value === null || ["string", "number", "boolean"].includes(typeof value)) return value;
  throw new TypeError("Collaboration state must contain JSON-compatible values only.");
}

function sharedValueToJson(value) {
  if (isIdentityCollection(value)) {
    const items = value.get(IDENTITY_COLLECTION_ITEMS);
    const order = value.get(IDENTITY_COLLECTION_ORDER);
    if (!items || typeof items.entries !== "function") return [];
    return Array.from(items.entries())
      .sort(([leftId], [rightId]) => {
        const leftOrder = Number(order?.get?.(leftId));
        const rightOrder = Number(order?.get?.(rightId));
        const normalizedLeft = Number.isFinite(leftOrder) ? leftOrder : Number.MAX_SAFE_INTEGER;
        const normalizedRight = Number.isFinite(rightOrder) ? rightOrder : Number.MAX_SAFE_INTEGER;
        return normalizedLeft - normalizedRight || leftId.localeCompare(rightId);
      })
      .map(([, item]) => identityItemToJson(item));
  }
  if (value && typeof value.entries === "function" && typeof value.get === "function") {
    return Object.fromEntries(Array.from(value.entries(), ([key, entry]) => [key, sharedValueToJson(entry)]));
  }
  if (value && typeof value.toArray === "function") {
    return value.toArray().map((entry) => sharedValueToJson(entry));
  }
  return value;
}

function shouldUseIdentityCollection(value, current, key) {
  return isIdentityCollection(current) || isIdentityArray(value) || IDENTITY_COLLECTION_KEYS.has(key);
}

function isIdentityArray(value) {
  return value.length > 0 && value.every((entry) => isPlainObject(entry) && normalizeIdentity(entry.id));
}

function isIdentityCollection(value) {
  return Boolean(value && typeof value.get === "function" && value.get(IDENTITY_COLLECTION_MARKER) === true);
}

function createIdentityCollection(value, Y) {
  const collection = new Y.Map();
  const items = new Y.Map();
  const order = new Y.Map();
  collection.set(IDENTITY_COLLECTION_MARKER, true);
  collection.set(IDENTITY_COLLECTION_ITEMS, items);
  collection.set(IDENTITY_COLLECTION_ORDER, order);
  deduplicateIdentityArray(value).forEach((entry, index) => {
    const id = normalizeIdentity(entry.id);
    items.set(id, JSON.stringify(entry));
    order.set(id, index);
  });
  return collection;
}

function reconcileIdentityCollection(collection, value, Y) {
  let items = collection.get(IDENTITY_COLLECTION_ITEMS);
  if (!(items instanceof Y.Map)) {
    items = new Y.Map();
    collection.set(IDENTITY_COLLECTION_ITEMS, items);
  }
  let order = collection.get(IDENTITY_COLLECTION_ORDER);
  if (!(order instanceof Y.Map)) {
    order = new Y.Map();
    collection.set(IDENTITY_COLLECTION_ORDER, order);
  }

  const entries = deduplicateIdentityArray(value);
  entries.forEach((entry, index) => {
    const id = normalizeIdentity(entry.id);
    const current = items.get(id);
    if (!jsonValuesEqual(identityItemToJson(current), entry)) items.set(id, JSON.stringify(entry));
    if (order.get(id) !== index) order.set(id, index);
  });
}

function identityItemToJson(value) {
  if (typeof value === "string") {
    try {
      return JSON.parse(value);
    } catch {
      return null;
    }
  }
  return sharedValueToJson(value);
}

function deduplicateIdentityArray(value) {
  const entries = new Map();
  for (const entry of value) {
    const id = normalizeIdentity(entry?.id);
    if (id) entries.set(id, entry);
  }
  return Array.from(entries.values());
}

function normalizeIdentity(value) {
  const identity = typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
  return identity || null;
}

function resolveYMapPath(root, parts, Y, create = true) {
  let current = root;
  for (const part of parts) {
    let next = current.get(part);
    if (!(next instanceof Y.Map)) {
      if (!create) return null;
      next = new Y.Map();
      current.set(part, next);
    }
    current = next;
  }
  return current;
}

export function normalizeCollaborationInvite(invite) {
  return normalizeInvite(invite);
}

function normalizeInvite(invite) {
  const raw = typeof invite === "string" ? { relayUrl: invite } : { ...invite };
  const relayUrl = String(raw.relayUrl || raw.inviteUrl || "").trim();
  let parsed;
  try {
    parsed = new URL(relayUrl);
  } catch {
    throw new Error("The collaboration invite does not contain a valid relay URL.");
  }
  if (!['ws:', 'wss:'].includes(parsed.protocol)) throw new Error("Collaboration invites must use ws:// or wss://.");
  const fragment = new URLSearchParams(parsed.hash.slice(1));
  const queryToken = parsed.searchParams.get("token");
  const fragmentToken = fragment.get("token");
  const authToken = String(raw.authToken || fragmentToken || queryToken || "");
  const encryptionKey = String(raw.encryptionKey || fragment.get("key") || "") || null;
  if (!authToken) throw new Error("The collaboration invite is missing its room token.");
  if (encryptionKey && base64UrlToBytes(encryptionKey).byteLength !== ENCRYPTION_KEY_BYTES) {
    throw new Error("The collaboration invite contains an invalid encryption key.");
  }
  const inviteUrl = parsed.toString();
  parsed.hash = "";
  return Object.freeze({
    relayUrl: parsed.toString(),
    inviteUrl,
    roomId: String(raw.roomId || roomIdFromUrl(parsed.toString()) || ""),
    roomName: raw.roomName ? String(raw.roomName) : null,
    scope: raw.scope ? String(raw.scope) : parsed.protocol === "wss:" ? "external" : "local-or-lan",
    authToken,
    encryptionKey,
    tokenTransport: fragmentToken ? "fragment" : "query",
  });
}

function roomIdFromUrl(relayUrl) {
  const parts = new URL(relayUrl).pathname.split("/").filter(Boolean);
  return parts[0] === "collaboration" ? parts[1] || null : null;
}

function normalizeUser(user = {}) {
  const id = String(user.id || globalThis.crypto?.randomUUID?.() || `user-${Date.now().toString(36)}`).slice(0, 128);
  const name = String(user.name || "Collaborator").trim().slice(0, 64) || "Collaborator";
  const color = /^#[0-9a-f]{6}$/i.test(String(user.color || ""))
    ? String(user.color).toLowerCase()
    : PRESENCE_COLORS[stableHash(id) % PRESENCE_COLORS.length];
  return Object.freeze({ id, name, color });
}

function normalizeRemoteUser(user, clientId) {
  try {
    return normalizeUser({ ...user, id: user?.id || `client-${clientId}` });
  } catch {
    return normalizeUser({ id: `client-${clientId}`, name: "Collaborator" });
  }
}

function normalizeEditorPresence(editor) {
  if (!editor) return null;
  return Object.freeze({
    kind: String(editor.kind || editor.type || "workspace").slice(0, 32),
    id: String(editor.id || "workspace").slice(0, 128),
    label: editor.label == null ? null : String(editor.label).slice(0, 128),
  });
}

function normalizeCursorPresence(cursor) {
  if (!cursor) return null;
  const normalized = {};
  for (const key of ["anchor", "head", "x", "y", "line", "column", "updatedAt", "blockX", "blockY", "blockWidth", "blockHeight"]) {
    if (Number.isFinite(cursor[key])) normalized[key] = Number(cursor[key]);
  }
  for (const key of ["blockId", "editorId", "field", "kind", "layerId", "state", "tool"]) {
    if (cursor[key] != null) normalized[key] = String(cursor[key]).slice(0, 128);
  }
  if (cursor.text != null) normalized.text = String(cursor.text).slice(0, 512);
  if (/^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i.test(String(cursor.color || ""))) {
    normalized.color = String(cursor.color).toLowerCase();
  }
  if (cursor.pixel && Number.isFinite(cursor.pixel.x) && Number.isFinite(cursor.pixel.y)) {
    normalized.pixel = { x: Number(cursor.pixel.x), y: Number(cursor.pixel.y) };
  }
  return Object.freeze(normalized);
}

function normalizePath(path) {
  const parts = Array.isArray(path) ? path : String(path || "").split(".");
  return parts.map((part) => normalizeIdentifier(part, "path segment"));
}

function normalizeIdentifier(value, label) {
  const normalized = String(value ?? "").trim();
  if (!normalized || normalized.length > 128 || normalized === "__proto__" || normalized === "constructor") {
    throw new Error(`Invalid ${label}.`);
  }
  return normalized;
}

function assertJsonObject(value, label) {
  if (!isPlainObject(value)) throw new TypeError(`${label} must be a JSON object.`);
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}

function jsonValuesEqual(left, right) {
  if (Object.is(left, right)) return true;
  if ((Array.isArray(left) && Array.isArray(right)) || (isPlainObject(left) && isPlainObject(right))) {
    return JSON.stringify(left) === JSON.stringify(right);
  }
  return false;
}

function stableHash(value) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function toSafeVersion(value) {
  const version = Number(value);
  return Number.isSafeInteger(version) && version >= 0 ? version : 0;
}

function readUint64(bytes, offset) {
  const value = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getBigUint64(offset, false);
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("Relay document version exceeds JavaScript's safe range.");
  return Number(value);
}

function writeUint64(bytes, offset, value) {
  new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).setBigUint64(offset, BigInt(toSafeVersion(value)), false);
}

export async function importCollaborationKey(encodedKey) {
  const raw = base64UrlToBytes(encodedKey);
  if (raw.byteLength !== ENCRYPTION_KEY_BYTES) throw new Error("Collaboration keys must be 256 bits.");
  return globalThis.crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

export async function encryptCollaborationPayload(key, roomId, kind, payload) {
  const bytes = payload instanceof Uint8Array ? payload : new Uint8Array(payload);
  const iv = new Uint8Array(ENCRYPTION_IV_BYTES);
  globalThis.crypto.getRandomValues(iv);
  const encrypted = await globalThis.crypto.subtle.encrypt({
    name: "AES-GCM",
    iv,
    additionalData: encryptionContext(roomId, kind),
  }, key, bytes);
  return concatBytes(Uint8Array.of(ENCRYPTION_VERSION), iv, new Uint8Array(encrypted));
}

export async function decryptCollaborationPayload(key, roomId, kind, payload) {
  const bytes = payload instanceof Uint8Array ? payload : new Uint8Array(payload);
  if (bytes.byteLength < 1 + ENCRYPTION_IV_BYTES + 16 || bytes[0] !== ENCRYPTION_VERSION) {
    throw new Error("The collaboration payload is not valid encrypted Axoli data.");
  }
  const iv = bytes.subarray(1, 1 + ENCRYPTION_IV_BYTES);
  const ciphertext = bytes.subarray(1 + ENCRYPTION_IV_BYTES);
  try {
    const decrypted = await globalThis.crypto.subtle.decrypt({
      name: "AES-GCM",
      iv,
      additionalData: encryptionContext(roomId, kind),
    }, key, ciphertext);
    return new Uint8Array(decrypted);
  } catch {
    throw new Error("This invite cannot decrypt the shared workspace. Ask its owner for a new invite.");
  }
}

function encryptionContext(roomId, kind) {
  return new TextEncoder().encode(`axoli-collaboration-v1|${roomId}|${kind}`);
}

function createCloudInviteUrl(relayUrl, token, encryptionKey) {
  const url = new URL(relayUrl);
  url.search = "";
  url.hash = new URLSearchParams({ token, key: encryptionKey }).toString();
  return url.toString();
}

function httpOriginFromRelayUrl(relayUrl) {
  const url = new URL(relayUrl);
  url.protocol = url.protocol === "wss:" ? "https:" : "http:";
  url.pathname = "";
  url.search = "";
  url.hash = "";
  return url.toString().replace(/\/$/, "");
}

function normalizeServiceUrl(value) {
  const url = new URL(String(value || ""));
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error("The collaboration service must use HTTPS.");
  url.pathname = "";
  url.search = "";
  url.hash = "";
  return url.toString().replace(/\/$/, "");
}

function localRelayOverride(relayUrl, serviceUrl) {
  const service = new URL(serviceUrl);
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(service.hostname)) return relayUrl;
  const relay = new URL(relayUrl);
  relay.protocol = service.protocol === "https:" ? "wss:" : "ws:";
  relay.host = service.host;
  return relay.toString();
}

async function collaborationRequest(url, options = {}) {
  const headers = new Headers({ accept: "application/json" });
  if (options.body) headers.set("content-type", "application/json");
  if (options.token) headers.set("authorization", `Bearer ${options.token}`);
  const response = await fetch(url, {
    method: options.method || "GET",
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || `Collaboration service returned ${response.status}.`);
  return payload;
}

function concatBytes(...parts) {
  const size = parts.reduce((total, part) => total + part.byteLength, 0);
  const output = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.byteLength;
  }
  return output;
}

function bytesToBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return globalThis.btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(value) {
  const normalized = String(value || "").replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  let binary;
  try {
    binary = globalThis.atob(padded);
  } catch {
    throw new Error("The collaboration invite contains an invalid encryption key.");
  }
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function invokeNative(command, args = {}) {
  const invoke = window.__TAURI__?.core?.invoke || window.__TAURI__?.invoke;
  if (!invoke) throw new Error(`${command} requires the Axoli Creator desktop app.`);
  return invoke(command, args);
}
