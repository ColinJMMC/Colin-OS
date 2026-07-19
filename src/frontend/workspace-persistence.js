const sessionWorkspaces = new Map();
let pendingSave = null;
let pendingTimer = null;

export async function createNativeWorkspace(workspace) {
  normalizeWorkspaceCollections(workspace);
  sessionWorkspaces.set(workspace.projectDir, structuredClone(workspace));
  const invoke = tauriInvoke();
  if (!invoke) return workspace;
  const json = await invoke("create_workspace", {
    projectDir: workspace.projectDir,
    manifestJson: JSON.stringify(workspace),
  });
  return parseWorkspace(json, workspace.projectDir);
}

export async function loadNativeWorkspace(projectDir) {
  const invoke = tauriInvoke();
  if (!invoke) {
    const cached = sessionWorkspaces.get(projectDir);
    if (!cached) throw new Error("Opening a workspace folder requires the Axoli Creator desktop app.");
    return structuredClone(cached);
  }
  const json = await invoke("load_workspace", { projectDir });
  return parseWorkspace(json, projectDir);
}

export function scheduleNativeWorkspaceSave(workspace, onError) {
  normalizeWorkspaceCollections(workspace);
  sessionWorkspaces.set(workspace.projectDir, structuredClone(workspace));
  pendingSave = { workspace: structuredClone(workspace), onError };
  window.clearTimeout(pendingTimer);
  pendingTimer = window.setTimeout(flushNativeWorkspaceSave, 180);
}

export async function flushNativeWorkspaceSave() {
  window.clearTimeout(pendingTimer);
  pendingTimer = null;
  const pending = pendingSave;
  pendingSave = null;
  if (!pending) return;
  const invoke = tauriInvoke();
  if (!invoke) return;
  try {
    await invoke("save_workspace", {
      projectDir: pending.workspace.projectDir,
      manifestJson: JSON.stringify(pending.workspace),
    });
  } catch (error) {
    pending.onError?.(error);
  }
}

function parseWorkspace(json, projectDir) {
  const parsed = typeof json === "string" ? JSON.parse(json) : json;
  if (!parsed || typeof parsed !== "object") throw new Error("The workspace manifest is not valid.");
  parsed.projectDir = projectDir;
  parsed.location ||= projectDir;
  parsed.elements = Array.isArray(parsed.elements) ? parsed.elements : [];
  parsed.resources = Array.isArray(parsed.resources) ? parsed.resources : [];
  parsed.variables = Array.isArray(parsed.variables) ? parsed.variables : [];
  parsed.activityLog = Array.isArray(parsed.activityLog) ? parsed.activityLog : [];
  parsed.run ||= { status: "idle", message: "Ready", log: [], lastRunAt: null };
  return normalizeWorkspaceCollections(parsed);
}

export function normalizeWorkspaceCollections(workspace) {
  if (!workspace || typeof workspace !== "object") return workspace;
  workspace.activityLog = Array.isArray(workspace.activityLog) ? workspace.activityLog.slice(-120) : [];
  normalizeValue(workspace, new Set());
  return workspace;
}

function normalizeValue(value, seen) {
  if (!value || typeof value !== "object" || seen.has(value)) return;
  seen.add(value);
  if (Array.isArray(value)) {
    if (value.length && value.every(hasStableId)) {
      const unique = new Map();
      for (const entry of value) {
        const previous = unique.get(entry.id);
        if (!previous || isNewerOrEqual(entry, previous)) unique.set(entry.id, entry);
      }
      value.splice(0, value.length, ...unique.values());
    }
    for (const entry of value) normalizeValue(entry, seen);
    return;
  }
  for (const entry of Object.values(value)) normalizeValue(entry, seen);
}

function hasStableId(value) {
  return value && typeof value === "object" && !Array.isArray(value)
    && typeof value.id === "string" && value.id.trim().length > 0;
}

function isNewerOrEqual(candidate, previous) {
  const candidateTime = Date.parse(candidate.updatedAt || "") || 0;
  const previousTime = Date.parse(previous.updatedAt || "") || 0;
  return candidateTime >= previousTime;
}

function tauriInvoke() {
  return window.__TAURI__?.core?.invoke || window.__TAURI__?.invoke || null;
}
