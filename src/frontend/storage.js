export const TARGET = Object.freeze({
  loader: "NeoForge",
  minecraft: "1.21.1",
  neoForge: "21.1.232",
});

export const MEMORY = Object.freeze({ min: 1024, max: 16384, step: 512, default: 4096 });

const STORAGE_KEY = "axoli-creator-workspaces-v4";

export function loadWorkspaces() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.map(toRecentSummary).filter(Boolean).sort(sortByUpdatedAt);
  } catch {
    return [];
  }
}

export function saveWorkspaces(workspaces) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(workspaces.map(toRecentSummary).filter(Boolean)));
}

export function createWorkspace({ name, location, username, memoryMb, projectDir, opened = false }) {
  const cleanName = String(name || "Untitled Mod").trim() || "Untitled Mod";
  const modId = registryName(cleanName);
  const now = new Date().toISOString();
  const resolvedLocation = normalizePath(location);

  return {
    schemaVersion: 4,
    id: uid("workspace"),
    name: cleanName,
    location: resolvedLocation,
    projectDir: normalizePath(projectDir || (opened ? resolvedLocation : joinPath(resolvedLocation, modId))),
    modId,
    packageName: `com.axoli.${javaIdentifier(modId)}`,
    username: sanitizeUsername(username),
    memoryMb: clampMemory(memoryMb),
    loader: TARGET.loader,
    minecraftVersion: TARGET.minecraft,
    neoForgeVersion: TARGET.neoForge,
    elements: [],
    resources: [createTexture("mod_icon")],
    variables: [],
    activityLog: [],
    run: {
      status: "idle",
      message: "Ready",
      log: [],
      lastRunAt: null,
    },
    createdAt: now,
    updatedAt: now,
  };
}

export function createTexture(name = "new_texture") {
  return {
    id: uid("texture"),
    kind: "texture",
    name: registryName(name),
    width: 16,
    height: 16,
    pixels: Array(256).fill(null),
    updatedAt: new Date().toISOString(),
  };
}

export function persistWorkspace(workspaces, workspace) {
  workspace.updatedAt = new Date().toISOString();
  const summary = toRecentSummary(workspace);
  const index = workspaces.findIndex((candidate) => candidate.id === workspace.id || candidate.projectDir === workspace.projectDir);
  if (index === -1) workspaces.unshift(summary);
  else workspaces[index] = summary;
  workspaces.sort(sortByUpdatedAt);
  saveWorkspaces(workspaces);
}

export function removeWorkspace(workspaces, id) {
  const next = workspaces.filter((workspace) => workspace.id !== id);
  saveWorkspaces(next);
  return next;
}

export function registryName(value) {
  return String(value || "entry")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "") || "entry";
}

export function className(value) {
  const result = String(value || "Generated")
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join("");
  return /^[A-Za-z_]/.test(result) ? result : `Generated${result}`;
}

export function uid(prefix) {
  const token = globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  return `${prefix}-${token}`;
}

export function joinPath(base, child) {
  const separator = String(base).includes("\\") ? "\\" : "/";
  return `${String(base || "").replace(/[\\/]+$/, "")}${separator}${String(child || "").replace(/^[\\/]+/, "")}`;
}

export function directoryName(path) {
  return String(path || "")
    .replace(/[\\/]+$/, "")
    .split(/[\\/]/)
    .filter(Boolean)
    .pop() || "Opened Workspace";
}

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function toRecentSummary(workspace) {
  if (!workspace?.id || !workspace?.name || !workspace?.projectDir) return null;
  return {
    id: workspace.id,
    name: workspace.name,
    projectDir: workspace.projectDir,
    location: workspace.location || workspace.projectDir,
    modId: workspace.modId || registryName(workspace.name),
    target: {
      loader: workspace.target?.loader || workspace.loader || TARGET.loader,
      minecraftVersion: workspace.target?.minecraftVersion || workspace.minecraftVersion || TARGET.minecraft,
      neoForgeVersion: workspace.target?.neoForgeVersion || workspace.neoForgeVersion || TARGET.neoForge,
    },
    username: workspace.username || "DevPlayer",
    memoryMb: Number(workspace.memoryMb) || MEMORY.default,
    createdAt: workspace.createdAt || workspace.updatedAt || new Date().toISOString(),
    updatedAt: workspace.updatedAt || new Date().toISOString(),
  };
}

function normalizePath(path) {
  return String(path || "").trim().replace(/[\\/]+$/, "");
}

function sanitizeUsername(value) {
  const cleaned = String(value || "DevPlayer").replace(/[^A-Za-z0-9_]/g, "").slice(0, 16);
  return cleaned || "DevPlayer";
}

function clampMemory(value) {
  const rounded = Math.round((Number(value) || MEMORY.default) / MEMORY.step) * MEMORY.step;
  return Math.min(MEMORY.max, Math.max(MEMORY.min, rounded));
}

function javaIdentifier(value) {
  const cleaned = registryName(value).replace(/^[^a-z_]+/, "");
  return cleaned || "mod";
}

function sortByUpdatedAt(left, right) {
  return new Date(right.updatedAt || 0).getTime() - new Date(left.updatedAt || 0).getTime();
}
