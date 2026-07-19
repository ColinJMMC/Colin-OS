import {
  MEMORY,
  TARGET,
  className,
  createTexture,
  createWorkspace,
  escapeHtml,
  loadWorkspaces,
  persistWorkspace,
  registryName,
  removeWorkspace,
  uid,
} from "./frontend/storage.js";
import { icon } from "./frontend/icons.js";
import {
  blocklyCenter,
  blocklyRedo,
  blocklyUndo,
  disposeBlocklyEditor,
  flashBlocklyChanges,
  getBlocklyWorkspace,
  mountBlocklyEditor,
  saveBlocklyState,
  updateBlocklyRemotePresence,
} from "./frontend/blockly-editor.js";
import {
  disposeTextureEditor,
  drawTexture,
  flashTextureChanges,
  mountTextureEditor,
  updateTextureRemotePresence,
} from "./frontend/texture-editor.js";
import { mountGuiEditor } from "./frontend/gui-editor.js";
import { chooseImageAsset } from "./frontend/image-import.js";
import {
  COLLABORATION_STATUS,
  DEFAULT_COLLABORATION_SERVICE_URL,
  hostCollaboration,
  joinCollaboration,
  stopCollaborationHost,
} from "./frontend/collaboration.js";
import { buildRunPayload } from "./frontend/project-builder.js";
import {
  mergeCollaborativeWorkspace,
  nextCollaborationRevision,
  observeCollaborationClock,
} from "./frontend/collaboration-merge.js";
import {
  createNativeWorkspace,
  flushNativeWorkspaceSave,
  loadNativeWorkspace,
  normalizeWorkspaceCollections,
  scheduleNativeWorkspaceSave,
} from "./frontend/workspace-persistence.js";

const ELEMENT_TYPES = [
  { type: "item", label: "Item", icon: "file", tone: "teal" },
  { type: "block", label: "Block", icon: "block", tone: "green" },
  { type: "entity", label: "Living entity", icon: "variable", tone: "red" },
  { type: "gui", label: "GUI", icon: "grid", tone: "blue" },
  { type: "overlay", label: "Overlay", icon: "image", tone: "violet" },
  { type: "procedure", label: "Procedure", icon: "code", tone: "pink" },
  { type: "advancement", label: "Advancement", icon: "arrowLeft", tone: "amber" },
  { type: "effect", label: "Effect", icon: "refresh", tone: "violet" },
  { type: "particle", label: "Particle", icon: "more", tone: "orange" },
  { type: "recipe", label: "Recipe", icon: "grid", tone: "amber" },
  { type: "projectile", label: "Projectile", icon: "play", tone: "red" },
];

const SECTIONS = [
  { id: "workspace", label: "Workspace", icon: "home" },
  { id: "elements", label: "Mod elements", icon: "grid" },
  { id: "resources", label: "Resources", icon: "image" },
  { id: "variables", label: "Variables", icon: "variable" },
  { id: "console", label: "Run console", icon: "console" },
];

const PALETTE = [
  "#1f1d21", "#f3f0f4", "#7a4930", "#c64f55", "#ef7c49", "#e8bd55",
  "#63a85d", "#4ab5a2", "#4d86cf", "#7762b5", "#dd6f9f", "#9b98a0",
];

const app = document.querySelector("#app");
let workspaces = loadWorkspaces();
let workspace = null;
let screen = "startup";
let startupView = "recent";
let activeSection = "elements";
let activeElementId = null;
let selectedResourceId = null;
let modal = null;
let openMenu = null;
let elementSearch = "";
let textureTool = "brush";
let textureColor = PALETTE[10];
let runPoller = null;
let toastTimer = null;
let guiEditor = null;
let collaborationSession = null;
let collaborationUnsubscribe = null;
let collaborationInvite = null;
let collaborationIsHost = false;
let collaborationStatus = COLLABORATION_STATUS.IDLE;
let collaborationParticipants = [];
let applyingRemoteWorkspace = false;
let collaborationClock = Date.now();
let lastSharedWorkspaceSnapshot = "";
let cursorPresenceTimer = null;
let pendingCursorPresence = undefined;
let seenActivityIds = new Set();

const COLLABORATION_REGISTRY_KEY = "axoli-collaboration-workspaces-v1";
const CURSOR_PRESENCE_INTERVAL_MS = 24;

app.addEventListener("click", handleClick);
app.addEventListener("submit", handleSubmit);
app.addEventListener("change", handleChange);
app.addEventListener("input", handleInput);
window.addEventListener("beforeunload", () => {
  if (getBlocklyWorkspace()) saveBlocklyState(() => saveActive());
  flushNativeWorkspaceSave();
});

render();

function render() {
  try {
    if (getBlocklyWorkspace()) disposeBlocklyEditor(() => saveActive());
    disposeTextureEditor();
    guiEditor?.destroy();
    guiEditor = null;
    app.className = screen === "startup" ? "app-root startup-root" : "app-root ide-root";
    app.innerHTML = screen === "startup" ? renderStartup() : renderIde();
    mountInteractiveEditors();
    updateEditorPresence();
  } catch (error) {
    renderBootDiagnostic(error);
  }
}

function renderBootDiagnostic(error) {
  console.error("Axoli Creator render failed", error);
  const message = error?.stack || error?.message || String(error);
  app.className = "app-root diagnostic-root";
  app.innerHTML = `
    <main class="boot-diagnostic">
      <img src="./assets/pink_logo.png" alt="" />
      <span class="eyebrow">Startup diagnostic</span>
      <h1>Axoli Creator could not render</h1>
      <pre>${escapeHtml(message)}</pre>
      <button class="button primary" data-action="reload-app">Reload</button>
    </main>
  `;
}

function renderStartup() {
  return `
    <main class="startup-shell">
      <section class="startup-brand-panel">
        <div class="startup-brand">
          <img src="./assets/pink_logo.png" alt="" />
          <div>
            <h1>Axoli Creator</h1>
            <p>Collaborative Minecraft modding IDE</p>
          </div>
        </div>
        <dl class="target-facts">
          <div><dt>Minecraft</dt><dd>${TARGET.minecraft}</dd></div>
          <div><dt>Mod loader</dt><dd>${TARGET.loader}</dd></div>
          <div><dt>NeoForge</dt><dd>${TARGET.neoForge}</dd></div>
        </dl>
        <p class="startup-footnote">Local desktop workspaces</p>
      </section>
      <section class="startup-workspaces">
        ${startupView === "create" ? renderCreateWorkspace() : startupView === "join" ? renderJoinWorkspace() : renderRecentWorkspaces()}
      </section>
      <div class="toast" role="status" hidden></div>
    </main>
  `;
}

function renderRecentWorkspaces() {
  return `
    <div class="startup-heading">
      <div>
        <span class="eyebrow">Start</span>
        <h2>Workspaces</h2>
      </div>
      <div class="startup-actions">
        <button class="button secondary" data-action="join-workspace">${icon("users")} Join</button>
        <button class="button secondary" data-action="open-folder">${icon("folder")} Open</button>
        <button class="button primary" data-action="new-workspace">${icon("add")} New workspace</button>
      </div>
    </div>
    <div class="recent-panel">
      <div class="panel-title-row">
        <h3>Recent</h3>
        <span>${workspaces.length}</span>
      </div>
      <div class="recent-list">
        ${workspaces.length ? workspaces.map(renderRecentWorkspace).join("") : renderEmptyRecent()}
      </div>
    </div>
  `;
}

function renderJoinWorkspace() {
  return `
    <div class="startup-heading">
      <div><span class="eyebrow">Live collaboration</span><h2>Join workspace</h2></div>
      <button class="button ghost" type="button" data-action="cancel-new">${icon("arrowLeft")} Back</button>
    </div>
    <form class="workspace-form" data-form="join-workspace">
      <div class="form-section">
        <label class="field field-wide"><span>Invite link</span><input name="invite" autocomplete="off" placeholder="wss://collab.axolicreator.fyi/collaboration/..." required autofocus /></label>
        <label class="field field-wide"><span>Local workspace location</span><span class="input-with-button"><input name="location" autocomplete="off" placeholder="Choose where this workspace is stored" required /><button class="icon-button field-button" type="button" data-action="choose-join-location" title="Choose folder" aria-label="Choose folder">${icon("folder")}</button></span></label>
        <label class="field"><span>Your name</span><input name="username" value="DevPlayer" maxlength="16" pattern="[A-Za-z0-9_]+" required /></label>
        <label class="field memory-field"><span>Minecraft memory <output data-memory-output>${formatMemory(MEMORY.default)}</output></span><input name="memoryMb" type="range" min="${MEMORY.min}" max="${MEMORY.max}" step="${MEMORY.step}" value="${MEMORY.default}" /></label>
        <div class="fixed-target-row"><span>Minecraft ${TARGET.minecraft}</span><span>${TARGET.loader} ${TARGET.neoForge}</span></div>
      </div>
      <div class="form-actions"><button class="button ghost" type="button" data-action="cancel-new">Cancel</button><button class="button primary" type="submit">Join workspace</button></div>
    </form>
  `;
}

function renderRecentWorkspace(item) {
  return `
    <div class="recent-row">
      <button class="recent-open" data-action="activate-workspace" data-id="${item.id}">
        <span class="recent-logo">${icon("block", 20)}</span>
        <span class="recent-main">
          <strong>${escapeHtml(item.name)}</strong>
          <small>${escapeHtml(item.projectDir)}</small>
        </span>
        <span class="recent-version">MC ${TARGET.minecraft}</span>
      </button>
      <button class="icon-button quiet-button" data-action="remove-recent" data-id="${item.id}" title="Remove from recents" aria-label="Remove from recents">${icon("x", 16)}</button>
    </div>
  `;
}

function renderEmptyRecent() {
  return `
    <div class="empty-recent">
      ${icon("folder", 30)}
      <strong>No recent workspaces</strong>
    </div>
  `;
}

function renderCreateWorkspace() {
  return `
    <div class="startup-heading">
      <div>
        <span class="eyebrow">New workspace</span>
        <h2>Project setup</h2>
      </div>
      <button class="button ghost" type="button" data-action="cancel-new">${icon("arrowLeft")} Back</button>
    </div>
    <form class="workspace-form" data-form="create-workspace">
      <div class="form-section">
        <label class="field field-wide">
          <span>Name</span>
          <input name="name" maxlength="64" autocomplete="off" placeholder="My Minecraft Mod" required autofocus />
        </label>
        <label class="field field-wide">
          <span>Location</span>
          <span class="input-with-button">
            <input name="location" autocomplete="off" placeholder="Choose a parent folder" required />
            <button class="icon-button field-button" type="button" data-action="choose-create-location" title="Choose folder" aria-label="Choose folder">${icon("folder")}</button>
          </span>
        </label>
        <label class="field">
          <span>Dev username</span>
          <input name="username" value="DevPlayer" maxlength="16" pattern="[A-Za-z0-9_]+" required />
        </label>
        <label class="field memory-field">
          <span>Minecraft memory <output data-memory-output>${formatMemory(MEMORY.default)}</output></span>
          <input name="memoryMb" type="range" min="${MEMORY.min}" max="${MEMORY.max}" step="${MEMORY.step}" value="${MEMORY.default}" />
        </label>
      </div>
      <div class="fixed-target-row">
        <span>${icon("block", 16)} Minecraft ${TARGET.minecraft}</span>
        <span>${TARGET.loader} ${TARGET.neoForge}</span>
        <span>Java 21</span>
      </div>
      <div class="form-actions">
        <button class="button ghost" type="button" data-action="cancel-new">Cancel</button>
        <button class="button primary" type="submit">Create workspace</button>
      </div>
    </form>
  `;
}

function renderIde() {
  if (!workspace) return "";
  const activeElement = getActiveElement();
  return `
    <div class="ide-shell">
      ${renderMenuBar()}
      ${renderToolbar(activeElement)}
      <div class="presence-strip" data-presence-strip ${remoteParticipants().length ? "" : "hidden"}>${renderPresenceStrip()}</div>
      <div class="ide-body">
        ${renderSectionRail()}
        ${renderNavigator(activeElement)}
        <main class="editor-area">
          ${activeElement ? renderElementEditor(activeElement) : renderSectionView()}
        </main>
      </div>
      <footer class="status-bar">
        <span class="status-segment"><span class="status-dot ${runTone(workspace.run.status)}" data-run-status></span><span data-run-label>${escapeHtml(workspace.run.message || "Ready")}</span></span>
        <button class="status-collaboration ${collaborationStatus}" data-action="collaboration">${icon("users", 13)} ${collaborationStatus === COLLABORATION_STATUS.CONNECTED ? `${collaborationParticipants.length} connected` : collaborationStatus === COLLABORATION_STATUS.RECONNECTING ? "Reconnecting" : "Collaboration offline"}</button>
        <span class="status-spacer"></span>
        <span>${TARGET.loader} ${TARGET.neoForge}</span>
        <span>Minecraft ${TARGET.minecraft}</span>
        <span>${formatMemory(workspace.memoryMb)}</span>
      </footer>
      ${renderMenuPopup()}
      ${renderModal()}
      <div class="toast" role="status" hidden></div>
    </div>
  `;
}

function renderMenuBar() {
  return `
    <header class="menu-bar">
      <div class="menu-brand">
        <img src="./assets/pink_logo.png" alt="" />
        <strong>Axoli Creator</strong>
      </div>
      <nav class="menu-items" aria-label="Application menu">
        ${["File", "Workspace", "Build", "Help"].map((name) => `<button data-action="toggle-menu" data-menu="${name.toLowerCase()}" class="menu-item ${openMenu === name.toLowerCase() ? "active" : ""}">${name}</button>`).join("")}
      </nav>
      <div class="window-workspace">${escapeHtml(workspace.name)}</div>
    </header>
  `;
}

function renderToolbar(activeElement) {
  const procedureOpen = activeElement?.type === "procedure";
  const runActive = isRunActive(workspace.run.status);
  return `
    <div class="main-toolbar">
      <div class="toolbar-group">
        <button class="icon-button" data-action="add-element" title="New mod element" aria-label="New mod element">${icon("add")}</button>
        <button class="icon-button" data-action="save" title="Save workspace" aria-label="Save workspace">${icon("save")}</button>
      </div>
      <span class="toolbar-separator"></span>
      <div class="toolbar-group">
        <button class="icon-button" data-action="undo" title="Undo" aria-label="Undo" ${procedureOpen ? "" : "disabled"}>${icon("undo")}</button>
        <button class="icon-button" data-action="redo" title="Redo" aria-label="Redo" ${procedureOpen ? "" : "disabled"}>${icon("redo")}</button>
        <button class="icon-button" data-action="center-blockly" title="Fit procedure" aria-label="Fit procedure" ${procedureOpen ? "" : "disabled"}>${icon("refresh")}</button>
      </div>
      <div class="toolbar-path">
        <span>${escapeHtml(workspace.name)}</span>
        ${activeElement ? `<b>/</b><strong>${escapeHtml(activeElement.name)}</strong>` : `<b>/</b><strong>${escapeHtml(sectionLabel(activeSection))}</strong>`}
      </div>
      <button class="collaboration-button ${collaborationStatus}" data-action="collaboration" title="Live collaboration">
        <span class="collaboration-avatars">${renderParticipantAvatars()}</span>
        <span>${collaborationStatus === COLLABORATION_STATUS.CONNECTED ? `${collaborationParticipants.length} live` : "Collaborate"}</span>
      </button>
      <button class="run-button ${runTone(workspace.run.status)}" data-run-control data-action="${runActive ? "stop-client" : "run-client"}" ${workspace.run.status === "stopping" ? "disabled" : ""}>
        ${icon(runActive ? "stop" : "play", 17)} <span>${runActive ? "Stop client" : "Run client"}</span>
      </button>
    </div>
  `;
}

function renderParticipantAvatars() {
  if (!collaborationParticipants.length) return icon("users", 16);
  return collaborationParticipants.slice(0, 3).map((participant) => {
    const name = participant.user?.name || "User";
    const color = participant.user?.color || "#ed6f9e";
    const location = participant.editor?.label || "Workspace";
    return `<i style="--presence:${escapeHtml(color)}" title="${escapeHtml(`${name} · ${location}`)}">${escapeHtml(name.slice(0, 1).toUpperCase())}</i>`;
  }).join("");
}

function remoteParticipants() {
  return collaborationParticipants.filter((participant) => !participant.isLocal);
}

function renderPresenceStrip() {
  return remoteParticipants().map((participant) => {
    const name = participant.user?.name || "Collaborator";
    const location = participant.editor?.label || "Workspace";
    const kind = participant.editor?.kind || "workspace";
    return `<button class="presence-location" data-action="collaboration" style="--presence:${escapeHtml(participant.user?.color || "#ed6f9e")}" title="Open collaboration details"><i>${escapeHtml(name.slice(0, 1).toUpperCase())}</i><span><strong>${escapeHtml(name)}</strong><small>${escapeHtml(location)}</small></span><em>${escapeHtml(kind)}</em></button>`;
  }).join("");
}

function renderSectionRail() {
  return `
    <nav class="section-rail" aria-label="Workspace sections">
      ${SECTIONS.map((section) => `
        <button class="rail-button ${activeSection === section.id && !activeElementId ? "active" : ""}" data-action="select-section" data-section="${section.id}" title="${section.label}" aria-label="${section.label}">
          ${icon(section.icon, 20)}
          <span>${section.label}</span>
        </button>
      `).join("")}
      <div class="rail-spacer"></div>
      <button class="rail-button" data-action="workspace-settings" title="Workspace settings" aria-label="Workspace settings">${icon("settings", 20)}<span>Settings</span></button>
    </nav>
  `;
}

function renderNavigator(activeElement) {
  return `
    <aside class="navigator">
      <div class="navigator-heading">
        <div>
          <span class="navigator-kicker">${escapeHtml(workspace.modId)}</span>
          <h2>${escapeHtml(sectionLabel(activeSection))}</h2>
        </div>
        ${["elements", "resources", "variables"].includes(activeSection) ? `<button class="icon-button small" data-action="${activeSection === "elements" ? "add-element" : activeSection === "resources" ? "add-resource" : "add-variable"}" title="Add" aria-label="Add">${icon("add", 16)}</button>` : ""}
      </div>
      ${activeSection === "elements" ? renderElementNavigator(activeElement) : ""}
      ${activeSection === "resources" ? renderResourceNavigator() : ""}
      ${activeSection === "variables" ? renderVariableNavigator() : ""}
      ${activeSection === "workspace" ? renderWorkspaceNavigator() : ""}
      ${activeSection === "console" ? renderConsoleNavigator() : ""}
    </aside>
  `;
}

function renderElementNavigator(activeElement) {
  return `
    <label class="navigator-search">
      ${icon("search", 15)}
      <input value="${escapeHtml(elementSearch)}" data-role="element-search" placeholder="Filter elements" aria-label="Filter elements" />
    </label>
    <div class="navigator-list">
      ${filteredElements().map((element) => {
        const meta = elementMeta(element.type);
        return `<button class="navigator-row ${activeElement?.id === element.id ? "active" : ""}" data-action="open-element" data-id="${element.id}">
          <span class="element-glyph tone-${meta.tone}">${icon(meta.icon, 15)}</span>
          <span><strong>${escapeHtml(element.name)}</strong><small>${escapeHtml(meta.label)}</small></span>
        </button>`;
      }).join("") || `<p class="navigator-empty">No mod elements</p>`}
    </div>
  `;
}

function renderResourceNavigator() {
  return `
    <div class="tree-caption">Textures <span>${workspace.resources.length}</span></div>
    <div class="navigator-list">
      ${workspace.resources.map((resource) => `<button class="navigator-row ${selectedResourceId === resource.id ? "active" : ""}" data-action="select-resource" data-id="${resource.id}">
        <span class="element-glyph tone-violet">${icon("image", 15)}</span>
        <span><strong>${escapeHtml(resource.name)}</strong><small>${resource.width} x ${resource.height}</small></span>
      </button>`).join("")}
    </div>
  `;
}

function renderVariableNavigator() {
  return `
    <div class="tree-caption">Workspace variables <span>${workspace.variables.length}</span></div>
    <div class="navigator-list">
      ${workspace.variables.map((variable) => `<div class="navigator-row static-row">
        <span class="element-glyph tone-pink">${icon("variable", 15)}</span>
        <span><strong>${escapeHtml(variable.name)}</strong><small>${escapeHtml(variable.type)} / ${escapeHtml(variable.scope)}</small></span>
      </div>`).join("") || `<p class="navigator-empty">No variables</p>`}
    </div>
  `;
}

function renderWorkspaceNavigator() {
  return `
    <dl class="navigator-facts">
      <div><dt>Mod ID</dt><dd>${escapeHtml(workspace.modId)}</dd></div>
      <div><dt>Package</dt><dd>${escapeHtml(workspace.packageName)}</dd></div>
      <div><dt>Location</dt><dd title="${escapeHtml(workspace.projectDir)}">${escapeHtml(workspace.projectDir)}</dd></div>
    </dl>
  `;
}

function renderConsoleNavigator() {
  return `
    <div class="run-summary">
      <span class="run-state-large ${runTone(workspace.run.status)}"></span>
      <div><strong>${escapeHtml(statusTitle(workspace.run.status))}</strong><small>${workspace.run.lastRunAt ? formatDate(workspace.run.lastRunAt) : "Not run yet"}</small></div>
    </div>
  `;
}

function renderSectionView() {
  if (activeSection === "workspace") return renderWorkspaceOverview();
  if (activeSection === "resources") return renderResources();
  if (activeSection === "variables") return renderVariables();
  if (activeSection === "console") return renderConsole();
  return renderElements();
}

function renderWorkspaceOverview() {
  return `
    <section class="section-view">
      ${sectionHeader("Workspace", workspace.name, "home")}
      <div class="workspace-dashboard">
        <div class="workspace-identity">
          <img src="./assets/pink_logo.png" alt="" />
          <div><span class="eyebrow">${escapeHtml(workspace.modId)}</span><h2>${escapeHtml(workspace.name)}</h2><p>${escapeHtml(workspace.projectDir)}</p></div>
        </div>
        <dl class="workspace-metrics">
          <div><dt>Elements</dt><dd>${workspace.elements.length}</dd></div>
          <div><dt>Textures</dt><dd>${workspace.resources.length}</dd></div>
          <div><dt>Variables</dt><dd>${workspace.variables.length}</dd></div>
          <div><dt>Memory</dt><dd>${formatMemory(workspace.memoryMb)}</dd></div>
        </dl>
        <div class="target-table">
          <div><span>Minecraft</span><strong>${TARGET.minecraft}</strong></div>
          <div><span>Generator</span><strong>${TARGET.loader}</strong></div>
          <div><span>NeoForge</span><strong>${TARGET.neoForge}</strong></div>
          <div><span>Dev account</span><strong>${escapeHtml(workspace.username)}</strong></div>
        </div>
      </div>
    </section>
  `;
}

function renderElements() {
  const elements = filteredElements();
  return `
    <section class="section-view">
      ${sectionHeader("Mod elements", `${workspace.elements.length} total`, "grid", `<button class="button primary compact" data-action="add-element">${icon("add", 16)} New element</button>`)}
      ${elements.length ? `<div class="element-grid">${elements.map(renderElementCard).join("")}</div>` : `
        <div class="empty-editor-state">
          <span class="empty-icon">${icon("grid", 28)}</span>
          <h3>No mod elements</h3>
          <button class="button primary" data-action="add-element">${icon("add")} Add mod element</button>
        </div>`}
    </section>
  `;
}

function renderElementCard(element) {
  const meta = elementMeta(element.type);
  return `
    <button class="element-card" data-action="open-element" data-id="${element.id}">
      <span class="element-glyph large tone-${meta.tone}">${icon(meta.icon, 19)}</span>
      <span class="element-card-main"><strong>${escapeHtml(element.name)}</strong><small>${escapeHtml(element.registryName)}</small></span>
      <span class="element-type">${escapeHtml(meta.label)}</span>
      ${icon("chevronDown", 15)}
    </button>
  `;
}

function renderResources() {
  const selected = selectedResource() || workspace.resources[0];
  if (selected && !selectedResourceId) selectedResourceId = selected.id;
  return `
    <section class="section-view resource-section">
      ${sectionHeader("Resources", "Texture workspace", "image", `<button class="button secondary compact" data-action="add-resource">${icon("add", 16)} New texture</button>`)}
      <div class="resource-layout">
        <div class="resource-browser">
          <div class="subsection-heading"><h3>Textures</h3><span>${workspace.resources.length}</span></div>
          <div class="resource-grid">
            ${workspace.resources.map((resource) => `<button class="resource-tile ${selected?.id === resource.id ? "active" : ""}" data-action="select-resource" data-id="${resource.id}">
              <canvas width="72" height="72" data-texture-thumb="${resource.id}"></canvas>
              <strong>${escapeHtml(resource.name)}</strong>
              <small>${resource.width} x ${resource.height}</small>
            </button>`).join("")}
          </div>
        </div>
        ${selected ? renderTextureEditor(selected) : ""}
      </div>
    </section>
  `;
}

function renderTextureEditor(texture) {
  return `
    <div class="texture-studio">
      <div class="texture-toolbar">
        <div class="tool-segment">
          ${toolButton("brush", "brush", "Brush")}
          ${toolButton("eraser", "eraser", "Eraser")}
          ${toolButton("eyedropper", "eyeDropper", "Pick color")}
        </div>
        <span class="toolbar-separator"></span>
        <label class="color-picker" title="Paint color"><input type="color" value="${textureColor}" data-role="texture-color" /><span style="--swatch:${textureColor}"></span></label>
        <div class="palette-row">${PALETTE.map((color) => `<button class="palette-swatch ${color === textureColor ? "active" : ""}" style="--swatch:${color}" data-action="select-color" data-color="${color}" title="${color}" aria-label="${color}"></button>`).join("")}</div>
        <span class="toolbar-spacer"></span>
        <button class="icon-button" data-action="clear-texture" title="Clear texture" aria-label="Clear texture">${icon("trash", 17)}</button>
      </div>
      <div class="texture-workspace">
        <div class="texture-canvas-wrap">
          <canvas id="texture-canvas" class="texture-canvas" width="512" height="512" aria-label="${escapeHtml(texture.name)} pixel canvas"></canvas>
          <div class="pixel-presence-layer" aria-hidden="true"></div>
        </div>
        <aside class="texture-inspector">
          <div class="texture-preview-frame"><canvas id="texture-preview" width="128" height="128"></canvas></div>
          <label class="field"><span>Texture name</span><input value="${escapeHtml(texture.name)}" data-resource-field="name" /></label>
          <dl class="compact-facts">
            <div><dt>Size</dt><dd>${texture.width} x ${texture.height}</dd></div>
            <div><dt>Format</dt><dd>RGBA PNG</dd></div>
            <div><dt>Namespace</dt><dd>${escapeHtml(workspace.modId)}</dd></div>
          </dl>
        </aside>
      </div>
    </div>
  `;
}

function renderVariables() {
  return `
    <section class="section-view">
      ${sectionHeader("Variables", `${workspace.variables.length} workspace variables`, "variable", `<button class="button primary compact" data-action="add-variable">${icon("add", 16)} New variable</button>`)}
      <div class="data-table variable-table">
        <div class="data-row data-head"><span>Name</span><span>Type</span><span>Scope</span><span>Initial value</span><span></span></div>
        ${workspace.variables.map((variable) => `<div class="data-row">
          <strong>${escapeHtml(variable.name)}</strong>
          <span class="type-chip">${escapeHtml(variable.type)}</span>
          <span>${escapeHtml(variable.scope)}</span>
          <code>${escapeHtml(variable.initialValue)}</code>
          <button class="icon-button small danger-button" data-action="delete-variable" data-id="${variable.id}" title="Delete variable" aria-label="Delete variable">${icon("trash", 15)}</button>
        </div>`).join("") || `<div class="table-empty">No workspace variables</div>`}
      </div>
    </section>
  `;
}

function renderConsole() {
  const log = workspace.run.log || [];
  const runActive = isRunActive(workspace.run.status);
  return `
    <section class="section-view console-section">
      ${sectionHeader("Run console", statusTitle(workspace.run.status), "console", `<button class="button ${runActive ? "danger" : "primary"} compact" data-run-control data-action="${runActive ? "stop-client" : "run-client"}" ${workspace.run.status === "stopping" ? "disabled" : ""}>${icon(runActive ? "stop" : "play", 16)} ${runActive ? "Stop client" : "Run client"}</button>`)}
      <div class="console-toolbar">
        <span class="status-dot ${runTone(workspace.run.status)}"></span>
        <strong>${escapeHtml(workspace.run.message)}</strong>
        <span>${escapeHtml(workspace.projectDir)}</span>
      </div>
      <pre class="run-console" data-run-log>${log.length ? escapeHtml(log.join("\n")) : "Axoli Creator run output will appear here."}</pre>
    </section>
  `;
}

function renderElementEditor(element) {
  if (element.type === "procedure") return renderProcedureEditor(element);
  if (["gui", "overlay"].includes(element.type)) return renderGuiElementEditor(element);
  const meta = elementMeta(element.type);
  const resourceOptions = workspace.resources.map((resource) => `<option value="${resource.id}" ${element.textureId === resource.id ? "selected" : ""}>${escapeHtml(resource.name)}</option>`).join("");
  return `
    <section class="section-view element-editor-view">
      <header class="editor-header">
        <button class="icon-button" data-action="close-element" title="Back" aria-label="Back">${icon("arrowLeft")}</button>
        <span class="element-glyph large tone-${meta.tone}">${icon(meta.icon, 20)}</span>
        <div><span class="eyebrow">${escapeHtml(meta.label)}</span><h1>${escapeHtml(element.name)}</h1></div>
        <div class="editor-header-actions">
          <button class="button danger subtle" data-action="delete-element" data-id="${element.id}">${icon("trash", 16)} Delete</button>
          <button class="button primary compact" data-action="save">${icon("save", 16)} Save</button>
        </div>
      </header>
      <div class="properties-layout">
        <div class="properties-main">
          <div class="property-section">
            <h2>Definition</h2>
            <div class="property-grid">
              <label class="field"><span>Name</span><input value="${escapeHtml(element.name)}" data-element-field="name" /></label>
              <label class="field"><span>Registry name</span><input value="${escapeHtml(element.registryName)}" data-element-field="registryName" /></label>
              ${["item", "block"].includes(element.type) ? `<label class="field field-wide"><span>Texture</span><select data-element-field="textureId">${resourceOptions}</select></label>` : ""}
              <label class="field field-wide"><span>Description</span><textarea rows="4" data-element-property="description">${escapeHtml(element.properties?.description || "")}</textarea></label>
            </div>
          </div>
          <div class="property-section">
            <h2>Generator target</h2>
            <div class="target-table compact-targets">
              <div><span>Minecraft</span><strong>${TARGET.minecraft}</strong></div>
              <div><span>Loader</span><strong>${TARGET.loader}</strong></div>
              <div><span>NeoForge</span><strong>${TARGET.neoForge}</strong></div>
            </div>
          </div>
        </div>
        <aside class="properties-aside">
          <span class="preview-glyph tone-${meta.tone}">${icon(meta.icon, 42)}</span>
          <h3>${escapeHtml(element.name)}</h3>
          <code>${escapeHtml(workspace.modId)}:${escapeHtml(element.registryName)}</code>
        </aside>
      </div>
    </section>
  `;
}

function renderGuiElementEditor(element) {
  const meta = elementMeta(element.type);
  return `
    <section class="gui-element-view">
      <header class="editor-header">
        <button class="icon-button" data-action="close-element" title="Back" aria-label="Back">${icon("arrowLeft")}</button>
        <span class="element-glyph large tone-${meta.tone}">${icon(meta.icon, 20)}</span>
        <div><span class="eyebrow">${escapeHtml(meta.label)} designer</span><h1>${escapeHtml(element.name)}</h1></div>
        <div class="editor-header-actions">
          <button class="button danger subtle" data-action="delete-element" data-id="${element.id}">${icon("trash", 16)} Delete</button>
          <button class="button primary compact" data-action="save">${icon("save", 16)} Save</button>
        </div>
      </header>
      <div id="gui-editor-workspace" class="gui-editor-host"></div>
    </section>
  `;
}

function renderProcedureEditor(element) {
  return `
    <section class="procedure-view">
      <header class="procedure-header">
        <button class="icon-button" data-action="close-element" title="Back" aria-label="Back">${icon("arrowLeft")}</button>
        <span class="element-glyph tone-pink">${icon("code", 17)}</span>
        <div><span class="eyebrow">Procedure</span><h1>${escapeHtml(element.name)}</h1></div>
        <div class="procedure-header-tools">
          <button class="icon-button" data-action="undo" title="Undo" aria-label="Undo">${icon("undo")}</button>
          <button class="icon-button" data-action="redo" title="Redo" aria-label="Redo">${icon("redo")}</button>
          <button class="icon-button" data-action="center-blockly" title="Fit blocks" aria-label="Fit blocks">${icon("refresh")}</button>
          <button class="button primary compact" data-action="save-procedure">${icon("save", 16)} Save</button>
        </div>
      </header>
      <div class="procedure-context-bar">
        <span>Connected procedure flow</span>
        <span class="context-separator"></span>
        <span>${workspace.variables.length} workspace variables</span>
        <span class="autosave-indicator"><i></i> Autosave</span>
      </div>
      <div id="blockly-workspace" class="blockly-host"></div>
    </section>
  `;
}

function renderMenuPopup() {
  if (!openMenu) return "";
  const menus = {
    file: [
      ["new-workspace", "New workspace", "add"],
      ["open-folder", "Open folder", "folder"],
      ["save", "Save", "save"],
      ["close-workspace", "Close workspace", "close"],
    ],
    workspace: [
      ["add-element", "New mod element", "add"],
      ["add-resource", "New texture", "image"],
      ["add-variable", "New variable", "variable"],
      ["workspace-settings", "Workspace settings", "settings"],
    ],
    build: [
      [isRunActive(workspace.run.status) ? "stop-client" : "run-client", isRunActive(workspace.run.status) ? "Stop Minecraft client" : "Run Minecraft client", isRunActive(workspace.run.status) ? "stop" : "play"],
      ["open-console", "Run console", "console"],
    ],
    help: [["about", "About Axoli Creator", "file"]],
  };
  const menuIndex = { file: 0, workspace: 1, build: 2, help: 3 }[openMenu] || 0;
  return `<div class="menu-popup" style="--menu-index:${menuIndex}">${(menus[openMenu] || []).map(([action, label, iconName]) => `<button data-action="${action}">${icon(iconName, 15)}<span>${label}</span></button>`).join("")}</div>`;
}

function renderModal() {
  if (!modal) return "";
  if (modal.kind === "element") return renderElementModal();
  if (modal.kind === "resource") return renderResourceModal();
  if (modal.kind === "variable") return renderVariableModal();
  if (modal.kind === "settings") return renderSettingsModal();
  if (modal.kind === "collaboration") return renderCollaborationModal();
  if (modal.kind === "about") return renderAboutModal();
  return "";
}

function renderCollaborationModal() {
  const connected = collaborationStatus === COLLABORATION_STATUS.CONNECTED;
  const participantRows = renderParticipantRows();
  if (connected) {
    return modalShell("Live collaboration", `
      <div class="collaboration-connected">
        <div class="collaboration-state"><span class="status-dot success"></span><div><strong>Shared workspace</strong><small>${collaborationIsHost ? "Owner" : "Editor"} · End-to-end encrypted</small></div></div>
        ${collaborationIsHost && collaborationInvite ? `<label class="field field-wide"><span>Editor invite</span><span class="input-with-button"><input readonly value="${escapeHtml(collaborationInvite.inviteUrl || collaborationInvite.relayUrl || "")}" data-collaboration-invite /><button class="icon-button field-button" type="button" data-action="copy-invite" title="Copy invite" aria-label="Copy invite">${icon("copy")}</button></span></label>` : ""}
        ${collaborationIsHost ? `<button class="button secondary compact" data-action="new-invite">${icon("link", 15)} New invite</button>` : ""}
        <div class="participant-panel" data-participant-panel><div class="panel-title-row"><h3>Participants</h3><span>${collaborationParticipants.length}</span></div><div data-participant-rows>${participantRows || `<div class="table-empty">Waiting for participants</div>`}</div></div>
        <div class="participant-panel activity-panel" data-activity-panel><div class="panel-title-row"><h3>Recent activity</h3><span>${workspace.activityLog?.length || 0}</span></div><div class="activity-feed" data-activity-feed>${renderActivityFeed()}</div></div>
        <div class="form-actions">${collaborationIsHost && collaborationInvite?.scope === "external" ? `<button class="button danger subtle" data-action="delete-collaboration-room">${icon("close", 15)} Delete share</button>` : ""}<button class="button secondary" data-action="disconnect-collaboration">${icon("disconnect", 15)} Go offline</button><button class="button primary" data-action="close-modal">Done</button></div>
      </div>
    `, "collaboration-dialog");
  }
  return modalShell("Live collaboration", `
    <div class="collaboration-setup">
      <form class="collaboration-option" data-form="host-collaboration">
        <span class="modal-icon tone-pink">${icon("users", 27)}</span><h3>Share workspace</h3>
        <div class="modal-facts"><span>End-to-end encrypted</span><span>Live relay only</span><span>Saved on devices</span></div>
        <button class="button primary" type="submit">Create shared workspace</button>
      </form>
      <div class="collaboration-divider"><span>or</span></div>
      <form class="collaboration-option" data-form="join-collaboration">
        <span class="modal-icon tone-teal">${icon("link", 27)}</span><h3>Join workspace</h3>
        <label class="field field-wide"><span>Invite link</span><input name="invite" placeholder="wss://collab.axolicreator.fyi/collaboration/..." required /></label>
        <button class="button secondary" type="submit">Join session</button>
      </form>
    </div>
  `, "collaboration-dialog");
}

function renderActivityFeed() {
  const entries = (workspace?.activityLog || []).slice(-80).reverse();
  if (!entries.length) return `<div class="table-empty">No shared edits yet</div>`;
  return entries.map((entry) => `<div class="activity-row" style="--presence:${escapeHtml(entry.userColor || "#ed6f9e")}"><i></i><span><strong>${escapeHtml(entry.message || "Updated the workspace")}</strong><small>${escapeHtml(entry.userName || "Collaborator")}</small></span><time datetime="${escapeHtml(entry.createdAt || "")}">${escapeHtml(relativeActivityTime(entry.createdAt))}</time></div>`).join("");
}

function relativeActivityTime(value) {
  const elapsed = Math.max(0, Date.now() - (Date.parse(value || "") || Date.now()));
  if (elapsed < 60_000) return "now";
  if (elapsed < 3_600_000) return `${Math.floor(elapsed / 60_000)}m`;
  if (elapsed < 86_400_000) return `${Math.floor(elapsed / 3_600_000)}h`;
  return `${Math.floor(elapsed / 86_400_000)}d`;
}

function renderParticipantRows() {
  return collaborationParticipants.map((participant) => {
    const location = participant.editor?.label || (participant.isLocal ? "This device" : "Workspace");
    const activity = participant.cursor?.state === "dragging" ? "Dragging block"
      : participant.cursor?.state === "painting" ? `Painting · ${participant.cursor.tool || "brush"}`
        : participant.isLocal ? "You" : "Live";
    return `<div class="participant-row"><i style="--presence:${escapeHtml(participant.user?.color || "#ed6f9e")}">${escapeHtml((participant.user?.name || "U").slice(0, 1).toUpperCase())}</i><span><strong>${escapeHtml(participant.user?.name || "User")}</strong><small>${escapeHtml(location)}</small></span><em>${escapeHtml(activity)}</em></div>`;
  }).join("");
}

function renderElementModal() {
  const selected = modal.type ? elementMeta(modal.type) : null;
  return modalShell("Add mod element", `
    <div class="element-dialog-layout">
      <div class="element-type-grid">
        ${ELEMENT_TYPES.map((type) => `<button class="element-type-button ${modal.type === type.type ? "active" : ""}" data-action="select-element-type" data-type="${type.type}">
          <span class="element-glyph large tone-${type.tone}">${icon(type.icon, 19)}</span>
          <strong>${type.label}</strong>
        </button>`).join("")}
      </div>
      <form class="element-create-form" data-form="create-element">
        ${selected ? `
          <span class="element-glyph dialog-glyph tone-${selected.tone}">${icon(selected.icon, 26)}</span>
          <span class="eyebrow">${selected.label}</span>
          <label class="field"><span>Name</span><input name="name" maxlength="64" autocomplete="off" placeholder="New ${selected.label}" required autofocus /></label>
          <input type="hidden" name="type" value="${selected.type}" />
          <button class="button primary" type="submit">Create ${selected.label.toLowerCase()}</button>
        ` : `<div class="dialog-placeholder"><span>${icon("grid", 28)}</span><strong>Select an element type</strong></div>`}
      </form>
    </div>
  `, "wide-dialog");
}

function renderResourceModal() {
  return modalShell("New texture", `
    <form class="simple-modal-form" data-form="create-resource">
      <span class="modal-icon tone-violet">${icon("image", 28)}</span>
      <label class="field"><span>Texture name</span><input name="name" value="new_texture" autocomplete="off" required autofocus /></label>
      <div class="modal-facts"><span>16 x 16</span><span>RGBA PNG</span></div>
      <div class="form-actions"><button class="button ghost" type="button" data-action="close-modal">Cancel</button><button class="button primary" type="submit">Create texture</button></div>
    </form>
  `);
}

function renderVariableModal() {
  return modalShell("New variable", `
    <form class="simple-modal-form" data-form="create-variable">
      <label class="field"><span>Name</span><input name="name" value="new_variable" autocomplete="off" required autofocus /></label>
      <div class="two-fields">
        <label class="field"><span>Type</span><select name="type"><option value="number">Number</option><option value="logic">Logic</option><option value="string">String</option><option value="itemstack">Item stack</option><option value="entity">Entity</option><option value="blockstate">Block state</option><option value="direction">Direction</option><option value="vector">Vector</option></select></label>
        <label class="field"><span>Scope</span><select name="scope"><option value="global">Global</option><option value="world">World</option><option value="player">Player persistent</option></select></label>
      </div>
      <label class="field"><span>Initial value</span><input name="initialValue" value="0" /></label>
      <div class="form-actions"><button class="button ghost" type="button" data-action="close-modal">Cancel</button><button class="button primary" type="submit">Create variable</button></div>
    </form>
  `);
}

function renderSettingsModal() {
  return modalShell("Workspace settings", `
    <form class="simple-modal-form" data-form="workspace-settings">
      <label class="field"><span>Dev username</span><input name="username" value="${escapeHtml(workspace.username)}" maxlength="16" pattern="[A-Za-z0-9_]+" required /></label>
      <label class="field memory-field"><span>Minecraft memory <output data-memory-output>${formatMemory(workspace.memoryMb)}</output></span><input name="memoryMb" type="range" min="${MEMORY.min}" max="${MEMORY.max}" step="${MEMORY.step}" value="${workspace.memoryMb}" /></label>
      <div class="fixed-target-row"><span>Minecraft ${TARGET.minecraft}</span><span>${TARGET.loader} ${TARGET.neoForge}</span></div>
      <div class="form-actions"><button class="button ghost" type="button" data-action="close-modal">Cancel</button><button class="button primary" type="submit">Save settings</button></div>
    </form>
  `);
}

function renderAboutModal() {
  return modalShell("About Axoli Creator", `
    <div class="about-content">
      <img src="./assets/pink_logo.png" alt="" />
      <h2>Axoli Creator</h2>
      <p>Version 0.2.0</p>
      <div class="license-note"><strong>Google Blockly</strong><span>Licensed under the Apache License 2.0. Attribution is included in <code>vendor/blockly/LICENSE.txt</code>.</span></div>
      <button class="button primary" data-action="close-modal">Close</button>
    </div>
  `);
}

function modalShell(title, body, extraClass = "") {
  return `
    <div class="modal-backdrop" data-action="close-modal">
      <section class="modal-dialog ${extraClass}" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}" data-modal-panel>
        <header class="modal-header"><h2>${escapeHtml(title)}</h2><button class="icon-button" data-action="close-modal" title="Close" aria-label="Close">${icon("close", 17)}</button></header>
        <div class="modal-body">${body}</div>
      </section>
    </div>
  `;
}

function sectionHeader(title, subtitle, iconName, actions = "") {
  return `<header class="section-header"><span class="section-icon">${icon(iconName, 19)}</span><div><h1>${escapeHtml(title)}</h1><p>${escapeHtml(subtitle)}</p></div><div class="section-actions">${actions}</div></header>`;
}

function toolButton(tool, iconName, label) {
  return `<button class="icon-button ${textureTool === tool ? "active" : ""}" data-action="select-texture-tool" data-tool="${tool}" title="${label}" aria-label="${label}">${icon(iconName, 17)}</button>`;
}

function mountInteractiveEditors() {
  if (screen !== "ide" || !workspace) return;
  const element = getActiveElement();
  if (element?.type === "procedure") {
    const container = document.querySelector("#blockly-workspace");
    requestAnimationFrame(() => mountBlocklyEditor({
      container,
      element,
      variables: workspace.variables,
      elements: () => workspace?.elements || [],
      procedures: workspace.elements.filter((candidate) => candidate.type === "procedure"),
      onSave: (_blocklyState, _procedureState, details) => {
        touchCollaborativeRecord(element);
        recordActivity(`Updated ${element.name}`, "procedure", element.id, details);
        saveActive();
      },
      onNavigateProcedure: (procedureId) => {
        if (!workspace.elements.some((candidate) => candidate.id === procedureId && candidate.type === "procedure")) return;
        activeElementId = procedureId;
        render();
      },
      onDependencyInspect: (analysis) => {
        const missing = analysis?.missing || analysis?.missingDependencies || [];
        showToast(missing.length ? `Missing trigger context: ${missing.join(", ")}` : "Trigger context is complete", missing.length > 0);
      },
      cameraKey: `${workspace.id}:${element.id}`,
      participants: collaborationParticipants,
      onPointerPresence: publishCursorPresence,
    }));
  }

  if (["gui", "overlay"].includes(element?.type)) {
    const container = document.querySelector("#gui-editor-workspace");
    guiEditor = mountGuiEditor(container, {
      value: element.guiDesign,
      preset: element.type,
      onChange: (value) => {
        element.guiDesign = value;
        element.type = value.preset === "overlay" ? "overlay" : "gui";
        touchCollaborativeRecord(element);
        recordActivity(`Updated ${element.name}`, element.type, element.id);
        saveActive();
      },
      onImportImage: async () => {
        const asset = await chooseImageAsset();
        if (!asset) return null;
        return {
          id: asset.id,
          name: asset.name,
          src: asset.dataUrl,
          width: asset.width,
          height: asset.height,
        };
      },
    });
  }

  document.querySelectorAll("[data-texture-thumb]").forEach((canvas) => {
    const texture = workspace.resources.find((resource) => resource.id === canvas.dataset.textureThumb);
    if (texture) drawTexture(canvas, texture, false);
  });

  const selected = selectedResource();
  const canvas = document.querySelector("#texture-canvas");
  if (selected && canvas) {
    mountTextureEditor({
      canvas,
      preview: document.querySelector("#texture-preview"),
      texture: selected,
      tool: textureTool,
      color: textureColor,
      participants: collaborationParticipants,
      onPointerPresence: publishCursorPresence,
      onChange: (texture, details) => {
        touchCollaborativeRecord(texture);
        recordActivity(`Painted ${texture.name}`, "texture", texture.id, details);
        saveActive();
      },
      onColorPick: (color) => {
        textureColor = color;
        textureTool = "brush";
        render();
      },
    });
  }
}

async function handleClick(event) {
  const target = event.target.closest("[data-action]");
  if (!target) {
    if (openMenu) {
      openMenu = null;
      render();
    }
    return;
  }
  if (target.closest("[data-modal-panel]") && target.dataset.action === "close-modal" && target === target.closest("[data-modal-panel]")) return;
  const action = target.dataset.action;

  if (action === "new-workspace") {
    if (screen === "ide") closeWorkspace();
    startupView = "create";
    render();
  } else if (action === "join-workspace") {
    startupView = "join";
    render();
  } else if (action === "cancel-new") {
    startupView = "recent";
    render();
  } else if (action === "open-folder") {
    await openNativeWorkspace();
  } else if (action === "choose-create-location") {
    await chooseCreateLocation();
  } else if (action === "choose-join-location") {
    const selected = await chooseWorkspaceFolder();
    const input = document.querySelector("form[data-form='join-workspace'] [name='location']");
    if (selected && input) input.value = selected;
  } else if (action === "activate-workspace") {
    await activateWorkspace(target.dataset.id);
  } else if (action === "remove-recent") {
    workspaces = removeWorkspace(workspaces, target.dataset.id);
    render();
  } else if (action === "toggle-menu") {
    openMenu = openMenu === target.dataset.menu ? null : target.dataset.menu;
    render();
  } else if (action === "select-section") {
    activeSection = target.dataset.section;
    activeElementId = null;
    openMenu = null;
    if (activeSection === "resources" && !selectedResourceId) selectedResourceId = workspace.resources[0]?.id || null;
    render();
  } else if (action === "add-element") {
    openMenu = null;
    modal = { kind: "element", type: null };
    render();
  } else if (action === "select-element-type") {
    modal = { kind: "element", type: target.dataset.type };
    render();
  } else if (action === "open-element") {
    activeSection = "elements";
    activeElementId = target.dataset.id;
    render();
  } else if (action === "close-element") {
    activeElementId = null;
    render();
  } else if (action === "delete-element") {
    const deleted = workspace.elements.find((element) => element.id === target.dataset.id);
    markCollaborativeDeletion("elements", target.dataset.id);
    workspace.elements = workspace.elements.filter((element) => element.id !== target.dataset.id);
    recordActivity(`Deleted ${deleted?.name || "mod element"}`, deleted?.type || "element", target.dataset.id);
    activeElementId = null;
    saveActive();
    render();
  } else if (action === "save" || action === "save-procedure") {
    if (getBlocklyWorkspace()) saveBlocklyState(() => saveActive());
    saveActive();
    await flushNativeWorkspaceSave();
    showToast("Workspace saved");
  } else if (action === "undo") {
    if (collaborationSession) undoCollaborativeEdit(false);
    else blocklyUndo();
  } else if (action === "redo") {
    if (collaborationSession) undoCollaborativeEdit(true);
    else blocklyRedo();
  } else if (action === "center-blockly") {
    blocklyCenter();
  } else if (action === "add-resource") {
    openMenu = null;
    modal = { kind: "resource" };
    render();
  } else if (action === "select-resource") {
    activeSection = "resources";
    activeElementId = null;
    selectedResourceId = target.dataset.id;
    render();
  } else if (action === "select-texture-tool") {
    textureTool = target.dataset.tool;
    render();
  } else if (action === "select-color") {
    textureColor = target.dataset.color;
    textureTool = "brush";
    render();
  } else if (action === "clear-texture") {
    const texture = selectedResource();
    if (texture) texture.pixels.fill(null);
    touchCollaborativeRecord(texture);
    recordActivity(`Cleared ${texture.name}`, "texture", texture.id, {
      pixels: texture.pixels.map((_, index) => ({ x: index % texture.width, y: Math.floor(index / texture.width) })),
    });
    saveActive();
    render();
  } else if (action === "add-variable") {
    openMenu = null;
    modal = { kind: "variable" };
    render();
  } else if (action === "delete-variable") {
    const deleted = workspace.variables.find((variable) => variable.id === target.dataset.id);
    markCollaborativeDeletion("variables", target.dataset.id);
    workspace.variables = workspace.variables.filter((variable) => variable.id !== target.dataset.id);
    recordActivity(`Deleted variable ${deleted?.name || "variable"}`, "variable", target.dataset.id);
    saveActive();
    render();
  } else if (action === "workspace-settings") {
    modal = { kind: "settings" };
    openMenu = null;
    render();
  } else if (action === "collaboration") {
    modal = { kind: "collaboration" };
    openMenu = null;
    render();
  } else if (action === "copy-invite") {
    await copyCollaborationInvite();
  } else if (action === "new-invite") {
    await createAnotherInvite();
  } else if (action === "disconnect-collaboration") {
    await disconnectCollaboration();
    modal = null;
    render();
  } else if (action === "delete-collaboration-room") {
    await deleteSharedWorkspace();
  } else if (action === "close-modal") {
    if (target.classList.contains("modal-backdrop") && event.target !== target) return;
    modal = null;
    render();
  } else if (action === "about") {
    openMenu = null;
    modal = { kind: "about" };
    render();
  } else if (action === "close-workspace") {
    closeWorkspace();
  } else if (action === "open-console") {
    activeSection = "console";
    activeElementId = null;
    openMenu = null;
    render();
  } else if (action === "run-client") {
    openMenu = null;
    await runMinecraftClient();
  } else if (action === "stop-client") {
    openMenu = null;
    await stopMinecraftClient();
  } else if (action === "reload-app") {
    window.location.reload();
  }
}

async function handleSubmit(event) {
  const form = event.target.closest("form[data-form]");
  if (!form) return;
  event.preventDefault();
  const values = Object.fromEntries(new FormData(form));

  if (form.dataset.form === "create-workspace") {
    const created = createWorkspace(values);
    try {
      const persisted = await createNativeWorkspace(created);
      openWorkspaceSession(persisted);
    } catch (error) {
      showToast(error?.message || String(error), true);
    }
  } else if (form.dataset.form === "join-workspace") {
    await joinWorkspaceFromStartup(values);
  } else if (form.dataset.form === "create-element") {
    createElement(values);
  } else if (form.dataset.form === "create-resource") {
    const texture = createTexture(values.name);
    touchCollaborativeRecord(texture);
    workspace.resources.push(texture);
    recordActivity(`Created texture ${texture.name}`, "texture", texture.id);
    selectedResourceId = texture.id;
    activeSection = "resources";
    modal = null;
    saveActive();
    render();
  } else if (form.dataset.form === "create-variable") {
    const variable = {
      id: uid("variable"),
      name: registryName(values.name),
      type: values.type,
      scope: values.scope,
      initialValue: String(values.initialValue ?? defaultVariableValue(values.type)),
    };
    touchCollaborativeRecord(variable);
    workspace.variables.push(variable);
    recordActivity(`Created variable ${variable.name}`, "variable", variable.id);
    modal = null;
    activeSection = "variables";
    saveActive();
    render();
  } else if (form.dataset.form === "workspace-settings") {
    workspace.username = sanitizeUsername(values.username);
    workspace.memoryMb = Number(values.memoryMb) || MEMORY.default;
    modal = null;
    saveActive();
    render();
  } else if (form.dataset.form === "host-collaboration") {
    await startHostingCollaboration(values);
  } else if (form.dataset.form === "join-collaboration") {
    await joinCurrentWorkspace(values.invite);
  }
}

function handleChange(event) {
  const element = getActiveElement();
  if (event.target.matches("[data-element-field]") && element) {
    const field = event.target.dataset.elementField;
    element[field] = field === "registryName" ? registryName(event.target.value) : event.target.value;
    touchCollaborativeRecord(element);
    recordActivity(`Updated ${element.name}`, element.type, element.id);
    saveActive();
    render();
  }
  if (event.target.matches("[data-element-property]") && element) {
    element.properties ||= {};
    element.properties[event.target.dataset.elementProperty] = event.target.value;
    touchCollaborativeRecord(element);
    recordActivity(`Updated ${element.name}`, element.type, element.id);
    saveActive();
  }
  if (event.target.matches("[data-resource-field]")) {
    const resource = selectedResource();
    if (!resource) return;
    resource[event.target.dataset.resourceField] = registryName(event.target.value);
    touchCollaborativeRecord(resource);
    recordActivity(`Renamed texture to ${resource.name}`, "texture", resource.id);
    saveActive();
    render();
  }
  if (event.target.matches("[data-role='texture-color']")) {
    textureColor = event.target.value;
    textureTool = "brush";
    render();
  }
}

function handleInput(event) {
  if (event.target.matches("[data-role='element-search']")) {
    elementSearch = event.target.value;
    const list = document.querySelector(".navigator-list");
    if (list) list.innerHTML = filteredElements().map((element) => {
      const meta = elementMeta(element.type);
      return `<button class="navigator-row" data-action="open-element" data-id="${element.id}"><span class="element-glyph tone-${meta.tone}">${icon(meta.icon, 15)}</span><span><strong>${escapeHtml(element.name)}</strong><small>${escapeHtml(meta.label)}</small></span></button>`;
    }).join("") || `<p class="navigator-empty">No matching elements</p>`;
  }
  if (event.target.name === "memoryMb") {
    const output = event.target.closest("label")?.querySelector("[data-memory-output]");
    if (output) output.textContent = formatMemory(event.target.value);
  }
  if (event.target.name === "type" && event.target.closest("[data-form='create-variable']")) {
    const initial = event.target.form.elements.initialValue;
    if (initial) initial.value = defaultVariableValue(event.target.value);
  }
}

function createElement(values) {
  const meta = elementMeta(values.type);
  const name = String(values.name || `New ${meta.label}`).trim();
  const element = {
    id: uid("element"),
    type: meta.type,
    name,
    registryName: registryName(name),
    textureId: workspace.resources[0]?.id || null,
    properties: { description: "" },
    blocklyState: null,
    guiDesign: ["gui", "overlay"].includes(meta.type) ? { version: 1, preset: meta.type, elements: [], assets: [] } : null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  touchCollaborativeRecord(element);
  workspace.elements.push(element);
  recordActivity(`Created ${meta.label.toLowerCase()} ${element.name}`, element.type, element.id);
  activeSection = "elements";
  activeElementId = element.id;
  modal = null;
  saveActive();
  render();
}

async function chooseCreateLocation() {
  const selected = await chooseWorkspaceFolder();
  if (!selected) return;
  const input = document.querySelector("form[data-form='create-workspace'] [name='location']");
  if (input) input.value = selected;
}

async function startHostingCollaboration(values) {
  if (!workspace) return;
  try {
    const result = await hostCollaboration({
      workspace: sharedWorkspaceSnapshot(workspace),
      user: collaborationUser(),
      serviceUrl: DEFAULT_COLLABORATION_SERVICE_URL,
      roomName: workspace.name,
    });
    rememberCollaboration(result.ownerInvite || result.session.invite, true);
    attachCollaborationSession(result.session, result.invite, true);
    modal = { kind: "collaboration" };
    render();
  } catch (error) {
    showToast(error?.message || String(error), true);
  }
}

async function joinCurrentWorkspace(invite) {
  if (!workspace) return;
  try {
    const session = await joinCollaboration(String(invite || "").trim(), { user: collaborationUser() });
    rememberCollaboration(session.invite, false);
    attachCollaborationSession(session, null, false);
    applyRemoteWorkspace(session.getWorkspaceSnapshot());
    modal = { kind: "collaboration" };
    render();
  } catch (error) {
    showToast(error?.message || String(error), true);
  }
}

async function joinWorkspaceFromStartup(values) {
  let session;
  try {
    session = await joinCollaboration(String(values.invite || "").trim(), {
      user: collaborationUser(values.username),
    });
    const remote = await waitForSharedWorkspace(session);
    const local = createWorkspace({
      name: remote.name,
      location: values.location,
      username: values.username,
      memoryMb: values.memoryMb,
    });
    local.elements = [];
    local.resources = [];
    local.variables = [];
    const joined = mergeRemoteWorkspace(local, remote);
    const persisted = await createNativeWorkspace(joined);
    openWorkspaceSession(persisted, { restoreCollaboration: false });
    rememberCollaboration(session.invite, false);
    attachCollaborationSession(session, null, false);
    render();
  } catch (error) {
    session?.destroy();
    showToast(error?.message || String(error), true);
  }
}

function waitForSharedWorkspace(session, timeoutMs = 12_000) {
  const current = session.getWorkspaceSnapshot();
  if (current?.name) return Promise.resolve(current);
  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      unsubscribe();
      reject(new Error("No collaborator with this workspace is online. The relay stores no project data, so one existing device must be connected for the first transfer."));
    }, timeoutMs);
    const unsubscribe = session.subscribeWorkspace((snapshot) => {
      if (!snapshot?.name) return;
      window.clearTimeout(timeout);
      unsubscribe();
      resolve(snapshot);
    }, { emitCurrent: false });
  });
}

function attachCollaborationSession(session, invite, isHost) {
  collaborationUnsubscribe?.();
  collaborationSession?.destroy();
  collaborationSession = session;
  collaborationInvite = invite || session.invite || null;
  collaborationIsHost = isHost;
  collaborationStatus = session.status;
  collaborationParticipants = session.getParticipants();
  seenActivityIds = new Set([
    ...(workspace?.activityLog || []).map((entry) => entry.id),
    ...(session.getWorkspaceSnapshot()?.activityLog || []).map((entry) => entry.id),
  ]);
  lastSharedWorkspaceSnapshot = canonicalSnapshot(sharedWorkspaceSnapshot(workspace));
  collaborationUnsubscribe = session.subscribeWorkspace((snapshot, detail) => {
    if (detail?.source === "local" || !workspace) return;
    applyRemoteWorkspace(snapshot);
  }, { emitCurrent: false });
  session.addEventListener("statuschange", (event) => {
    collaborationStatus = event.detail.status;
    updateCollaborationUi();
  });
  session.addEventListener("presencechange", (event) => {
    const previous = collaborationParticipants.map((participant) => `${participant.clientId}:${participant.user?.name}:${participant.editor?.label}`).join("|");
    collaborationParticipants = event.detail.participants || [];
    const next = collaborationParticipants.map((participant) => `${participant.clientId}:${participant.user?.name}:${participant.editor?.label}`).join("|");
    updateLivePresenceUi();
    if (previous !== next) updateCollaborationUi();
  });
  session.addEventListener("collaborationerror", (event) => showToast(event.detail.error?.message || "Collaboration error", true));
  updateEditorPresence();
  updateLivePresenceUi();
}

async function disconnectCollaboration() {
  const wasHost = collaborationIsHost;
  const wasExternal = collaborationSession?.invite?.scope === "external";
  collaborationUnsubscribe?.();
  collaborationUnsubscribe = null;
  collaborationSession?.destroy();
  collaborationSession = null;
  collaborationInvite = null;
  collaborationIsHost = false;
  collaborationStatus = COLLABORATION_STATUS.IDLE;
  collaborationParticipants = [];
  window.clearTimeout(cursorPresenceTimer);
  cursorPresenceTimer = null;
  pendingCursorPresence = undefined;
  lastSharedWorkspaceSnapshot = "";
  updateBlocklyRemotePresence([]);
  updateTextureRemotePresence([]);
  if (wasHost && !wasExternal) {
    try {
      await stopCollaborationHost();
    } catch (error) {
      showToast(error?.message || String(error), true);
    }
  }
}

async function deleteSharedWorkspace() {
  if (!collaborationSession || !collaborationIsHost) return;
  try {
    await collaborationSession.deleteSharedRoom();
    if (workspace) {
      delete workspace.collaboration;
      saveActive();
    }
    await disconnectCollaboration();
    modal = null;
    render();
    showToast("Shared workspace deleted; local files were kept");
  } catch (error) {
    showToast(error?.message || String(error), true);
  }
}

async function createAnotherInvite() {
  if (!collaborationSession || !collaborationIsHost) return;
  try {
    collaborationInvite = await collaborationSession.createInvite();
    render();
  } catch (error) {
    showToast(error?.message || String(error), true);
  }
}

async function copyCollaborationInvite() {
  const value = collaborationInvite?.inviteUrl || collaborationInvite?.relayUrl;
  if (!value) return;
  try {
    await navigator.clipboard.writeText(value);
    showToast("Invite copied");
  } catch {
    const input = document.querySelector("[data-collaboration-invite]");
    input?.select();
    document.execCommand("copy");
    showToast("Invite copied");
  }
}

function collaborationUser(name = workspace?.username) {
  const key = "axoli-collaboration-user-id";
  let id = localStorage.getItem(key);
  if (!id) {
    id = uid("user");
    localStorage.setItem(key, id);
  }
  return { id, name: sanitizeUsername(name || "DevPlayer") };
}

function sharedWorkspaceSnapshot(source) {
  const shared = structuredClone(source);
  for (const key of ["id", "location", "projectDir", "username", "memoryMb", "run", "collaboration", "updatedAt"]) delete shared[key];
  return normalizeWorkspaceCollections(shared);
}

function rememberCollaboration(invite, isHost = collaborationIsHost) {
  if (!workspace || !invite?.inviteUrl) return;
  workspace.collaboration = {
    inviteUrl: invite.inviteUrl,
    roomId: invite.roomId,
    scope: invite.scope,
    isHost: Boolean(isHost),
    savedAt: new Date().toISOString(),
  };
  writeCollaborationRegistry(workspace, workspace.collaboration);
  saveActive();
}

async function restoreWorkspaceCollaboration() {
  const remembered = workspace?.collaboration || readCollaborationRegistry(workspace);
  const inviteUrl = remembered?.inviteUrl;
  if (!inviteUrl || collaborationSession) return;
  collaborationStatus = COLLABORATION_STATUS.CONNECTING;
  updateCollaborationUi();
  try {
    const session = await joinCollaboration(inviteUrl, { user: collaborationUser() });
    if (!workspace) {
      session.destroy();
      return;
    }
    applyRemoteWorkspace(session.getWorkspaceSnapshot());
    rememberCollaboration(session.invite || remembered, Boolean(remembered.isHost));
    attachCollaborationSession(session, null, Boolean(remembered.isHost));
    showToast("Rejoined live workspace");
  } catch (error) {
    collaborationStatus = COLLABORATION_STATUS.DISCONNECTED;
    updateCollaborationUi();
    showToast(`Local workspace opened; collaboration is offline: ${error?.message || error}`, true);
  }
}

function collaborationRegistryKey(source) {
  if (!source) return null;
  return source.id || normalizeComparePath(source.projectDir || "") || null;
}

function readCollaborationRegistry(source) {
  const key = collaborationRegistryKey(source);
  if (!key) return null;
  try {
    const registry = JSON.parse(localStorage.getItem(COLLABORATION_REGISTRY_KEY) || "{}");
    return registry[key] || null;
  } catch {
    return null;
  }
}

function writeCollaborationRegistry(source, collaboration) {
  const key = collaborationRegistryKey(source);
  if (!key || !collaboration?.inviteUrl) return;
  try {
    const registry = JSON.parse(localStorage.getItem(COLLABORATION_REGISTRY_KEY) || "{}");
    registry[key] = { ...collaboration, savedAt: new Date().toISOString() };
    localStorage.setItem(COLLABORATION_REGISTRY_KEY, JSON.stringify(registry));
  } catch {
    // Workspace manifests remain the primary reconnect source if local storage is unavailable.
  }
}

function mergeRemoteWorkspace(local, remote) {
  collaborationClock = observeCollaborationClock(remote, collaborationClock);
  const preserved = {
    id: local.id,
    location: local.location,
    projectDir: local.projectDir,
    username: local.username,
    memoryMb: local.memoryMb,
    run: local.run,
  };
  return normalizeWorkspaceCollections({ ...mergeCollaborativeWorkspace(local, remote), ...preserved });
}

function applyRemoteWorkspace(remote) {
  if (!workspace || !remote?.name) return;
  const incomingActivity = (remote.activityLog || []).filter((entry) => entry?.id && !seenActivityIds.has(entry.id));
  incomingActivity.forEach((entry) => seenActivityIds.add(entry.id));
  if (getBlocklyWorkspace()) saveBlocklyState();
  const activeBefore = getActiveElement();
  const resourceBefore = selectedResource();
  applyingRemoteWorkspace = true;
  const merged = mergeRemoteWorkspace(workspace, remote);
  const mergedActive = activeBefore ? merged.elements.find((element) => element.id === activeBefore.id) : null;
  const mergedResource = resourceBefore ? merged.resources.find((resource) => resource.id === resourceBefore.id) : null;
  const keepActiveEditor = Boolean(activeBefore && mergedActive && jsonEqual(activeBefore, mergedActive));
  const keepResourceEditor = Boolean(!activeBefore && activeSection === "resources"
    && resourceBefore && mergedResource && jsonEqual(resourceBefore, mergedResource));
  if (keepActiveEditor) merged.elements[merged.elements.indexOf(mergedActive)] = activeBefore;
  if (keepResourceEditor) merged.resources[merged.resources.indexOf(mergedResource)] = resourceBefore;
  workspace = merged;
  persistWorkspace(workspaces, workspace);
  scheduleNativeWorkspaceSave(workspace, (error) => showToast(error?.message || String(error), true));
  if (activeElementId && !workspace.elements.some((element) => element.id === activeElementId)) activeElementId = null;
  if (!keepActiveEditor && !keepResourceEditor) render();
  applyingRemoteWorkspace = false;
  const mergedShared = sharedWorkspaceSnapshot(workspace);
  if (collaborationSession && !jsonEqual(mergedShared, remote)) {
    collaborationSession.replaceWorkspace(mergedShared, "axoli-app-revision-repair");
  }
  lastSharedWorkspaceSnapshot = canonicalSnapshot(mergedShared);
  if (incomingActivity.length) requestAnimationFrame(() => flashRemoteActivities(incomingActivity));
}

function updateEditorPresence() {
  if (!collaborationSession) return;
  const element = getActiveElement();
  collaborationSession.setPresence({
    editor: {
      kind: element?.type || activeSection || "workspace",
      id: element?.id || activeSection || "workspace",
      label: element?.name || sectionLabel(activeSection),
    },
    cursor: null,
  });
}

function publishCursorPresence(cursor) {
  if (!collaborationSession) return;
  if (cursor == null || ["pressed", "click"].includes(cursor.state)) {
    window.clearTimeout(cursorPresenceTimer);
    cursorPresenceTimer = null;
    pendingCursorPresence = undefined;
    collaborationSession.setCursorPresence(cursor);
    return;
  }
  pendingCursorPresence = cursor;
  if (cursorPresenceTimer) return;
  cursorPresenceTimer = window.setTimeout(() => {
    cursorPresenceTimer = null;
    const next = pendingCursorPresence;
    pendingCursorPresence = undefined;
    collaborationSession?.setCursorPresence(next || null);
  }, CURSOR_PRESENCE_INTERVAL_MS);
}

function updateLivePresenceUi() {
  updateBlocklyRemotePresence(collaborationParticipants);
  updateTextureRemotePresence(collaborationParticipants);
  const strip = document.querySelector("[data-presence-strip]");
  if (strip) {
    strip.innerHTML = renderPresenceStrip();
    strip.hidden = remoteParticipants().length === 0;
  }
  const participantRows = document.querySelector("[data-participant-rows]");
  if (participantRows) participantRows.innerHTML = renderParticipantRows() || `<div class="table-empty">Waiting for participants</div>`;
  const count = document.querySelector("[data-participant-panel] .panel-title-row span");
  if (count) count.textContent = String(collaborationParticipants.length);
  const activityFeed = document.querySelector("[data-activity-feed]");
  if (activityFeed) activityFeed.innerHTML = renderActivityFeed();
  const activityCount = document.querySelector("[data-activity-panel] .panel-title-row span");
  if (activityCount) activityCount.textContent = String(workspace?.activityLog?.length || 0);
}

function updateCollaborationUi() {
  if (!workspace || screen !== "ide") return;
  const button = document.querySelector(".collaboration-button");
  if (button) {
    button.className = `collaboration-button ${collaborationStatus}`;
    button.innerHTML = `<span class="collaboration-avatars">${renderParticipantAvatars()}</span><span>${collaborationStatus === COLLABORATION_STATUS.CONNECTED ? `${collaborationParticipants.length} live` : "Collaborate"}</span>`;
  }
  const status = document.querySelector(".status-collaboration");
  if (status) {
    status.className = `status-collaboration ${collaborationStatus}`;
    status.innerHTML = `${icon("users", 13)} ${collaborationStatus === COLLABORATION_STATUS.CONNECTED ? `${collaborationParticipants.length} connected` : collaborationStatus === COLLABORATION_STATUS.RECONNECTING ? "Reconnecting" : "Collaboration offline"}`;
  }
  updateLivePresenceUi();
}

async function openNativeWorkspace() {
  const selected = await chooseWorkspaceFolder();
  if (!selected) return;
  const normalized = normalizeComparePath(selected);
  const existing = workspaces.find((candidate) => normalizeComparePath(candidate.projectDir) === normalized);
  if (existing) {
    await activateWorkspace(existing.id);
    return;
  }
  try {
    const opened = await loadNativeWorkspace(selected);
    openWorkspaceSession(opened);
  } catch (error) {
    showToast(error?.message || String(error), true);
  }
}

async function chooseWorkspaceFolder() {
  const invoke = tauriInvoke();
  if (!invoke) {
    showToast("Native folder selection is available in the desktop app", true);
    return null;
  }
  try {
    return await invoke("choose_workspace_folder");
  } catch (error) {
    showToast(error?.message || String(error), true);
    return null;
  }
}

async function activateWorkspace(id) {
  const recent = workspaces.find((candidate) => candidate.id === id);
  if (!recent) return;
  try {
    const loaded = await loadNativeWorkspace(recent.projectDir);
    openWorkspaceSession(loaded);
  } catch (error) {
    showToast(error?.message || String(error), true);
  }
}

function openWorkspaceSession(loaded, options = {}) {
  if (collaborationSession) void disconnectCollaboration();
  workspace = loaded;
  workspace.activityLog ||= [];
  seenActivityIds = new Set(workspace.activityLog.map((entry) => entry.id));
  collaborationClock = observeCollaborationClock(workspace, Date.now());
  screen = "ide";
  startupView = "recent";
  activeSection = "elements";
  activeElementId = null;
  selectedResourceId = workspace.resources[0]?.id || null;
  saveActive();
  render();
  if (options.restoreCollaboration !== false) void restoreWorkspaceCollaboration();
}

function closeWorkspace() {
  if (getBlocklyWorkspace()) disposeBlocklyEditor(() => saveActive());
  saveActive();
  flushNativeWorkspaceSave();
  stopRunPolling();
  void disconnectCollaboration();
  workspace = null;
  screen = "startup";
  startupView = "recent";
  activeElementId = null;
  openMenu = null;
  modal = null;
  render();
}

async function runMinecraftClient() {
  if (!workspace) return;
  if (getBlocklyWorkspace()) saveBlocklyState(() => saveActive());
  const invoke = tauriInvoke();
  if (!invoke) {
    workspace.run.status = "failed";
    workspace.run.message = "Desktop runner unavailable";
    workspace.run.log = ["Run requires the Axoli Creator Tauri desktop app."];
    workspace.run.lastRunAt = new Date().toISOString();
    saveActive();
    updateRunUi();
    return;
  }

  workspace.run.status = "preparing";
  workspace.run.message = "Generating NeoForge workspace";
  workspace.run.lastRunAt = new Date().toISOString();
  workspace.run.log = [
    `Generating ${workspace.name}`,
    `Minecraft ${TARGET.minecraft} / NeoForge ${TARGET.neoForge}`,
    `Workspace: ${workspace.projectDir}`,
  ];
  saveActive();
  updateRunUi();

  try {
    const project = await buildRunPayload(workspace);
    workspace.run.log.push(`Writing ${project.files.length} project files`);
    updateRunUi();
    const result = await invoke("run_minecraft_client", { project });
    workspace.run.status = result?.status || "starting";
    workspace.run.message = `Minecraft client starting (PID ${result?.pid || "pending"})`;
    workspace.run.log.push(`Started ${result?.command || project.command}`);
    saveActive();
    updateRunUi();
    startRunPolling(invoke);
  } catch (error) {
    workspace.run.status = "failed";
    workspace.run.message = "Minecraft launch failed";
    workspace.run.log.push(error?.message || String(error));
    saveActive();
    updateRunUi();
  }
}

async function stopMinecraftClient() {
  if (!workspace || !isRunActive(workspace.run.status)) return;
  const invoke = tauriInvoke();
  if (!invoke) {
    showToast("Stop Client requires the Axoli Creator desktop app.", true);
    return;
  }
  workspace.run.status = "stopping";
  workspace.run.message = "Stopping Minecraft client";
  workspace.run.log.push("Stopping the Minecraft client and Gradle process tree...");
  saveActive();
  updateRunUi();
  try {
    const result = await invoke("stop_minecraft_client", { projectDir: workspace.projectDir });
    workspace.run.status = result?.status || "stopped";
    workspace.run.message = result?.message || "Minecraft client stopped";
    workspace.run.log.push(workspace.run.message);
    stopRunPolling();
  } catch (error) {
    workspace.run.status = "failed";
    workspace.run.message = "Could not stop Minecraft client";
    workspace.run.log.push(error?.message || String(error));
  }
  saveActive();
  updateRunUi();
}

function startRunPolling(invoke) {
  stopRunPolling();
  const refresh = async () => {
    if (!workspace) return;
    try {
      const snapshot = await invoke("read_run_state", { projectDir: workspace.projectDir });
      const status = snapshot?.statusJson ? JSON.parse(snapshot.statusJson) : null;
      if (status?.status) {
        workspace.run.status = status.status;
        workspace.run.message = status.message || statusTitle(status.status);
      }
      if (snapshot?.log) workspace.run.log = snapshot.log.trim().split(/\r?\n/).filter(Boolean).slice(-250);
      saveActive();
      updateRunUi();
      if (["completed", "failed", "stopped"].includes(status?.status)) stopRunPolling();
    } catch {
      // Status files appear shortly after the native process starts.
    }
  };
  refresh();
  runPoller = window.setInterval(refresh, 1000);
}

function stopRunPolling() {
  if (runPoller) window.clearInterval(runPoller);
  runPoller = null;
}

function updateRunUi() {
  const dot = document.querySelector("[data-run-status]");
  const label = document.querySelector("[data-run-label]");
  const consoleOutput = document.querySelector("[data-run-log]");
  if (dot) dot.className = `status-dot ${runTone(workspace.run.status)}`;
  if (label) label.textContent = workspace.run.message;
  if (consoleOutput) consoleOutput.textContent = workspace.run.log.join("\n");
  const runActive = isRunActive(workspace.run.status);
  for (const button of document.querySelectorAll("[data-run-control]")) {
    button.dataset.action = runActive ? "stop-client" : "run-client";
    button.disabled = workspace.run.status === "stopping";
    button.innerHTML = `${icon(runActive ? "stop" : "play", 16)} <span>${runActive ? "Stop client" : "Run client"}</span>`;
  }
}

function saveActive() {
  if (!workspace) return;
  normalizeWorkspaceCollections(workspace);
  persistWorkspace(workspaces, workspace);
  scheduleNativeWorkspaceSave(workspace, (error) => showToast(error?.message || String(error), true));
  if (collaborationSession && !applyingRemoteWorkspace) {
    const shared = sharedWorkspaceSnapshot(workspace);
    const snapshot = canonicalSnapshot(shared);
    if (snapshot !== lastSharedWorkspaceSnapshot) {
      lastSharedWorkspaceSnapshot = snapshot;
      collaborationSession.replaceLocalWorkspace(shared);
    }
  }
}

function recordActivity(message, targetType = "workspace", targetId = "workspace", details = null) {
  if (!workspace) return null;
  workspace.activityLog ||= [];
  const user = collaborationUser();
  const now = new Date().toISOString();
  const previous = workspace.activityLog.at(-1);
  if (previous?.userId === user.id && previous.targetId === targetId && previous.message === message
    && Date.now() - (Date.parse(previous.updatedAt || previous.createdAt || "") || 0) < 2_500) {
    previous.details = mergeActivityDetails(previous.details, details);
    previous.updatedAt = now;
    touchCollaborativeRecord(previous);
    seenActivityIds.add(previous.id);
    return previous;
  }
  const entry = {
    id: uid("activity"),
    userId: user.id,
    userName: user.name,
    userColor: collaborationParticipants.find((participant) => participant.isLocal)?.user?.color || "#ed6f9e",
    message: String(message || "Updated the workspace").slice(0, 180),
    targetType: String(targetType || "workspace"),
    targetId: String(targetId || "workspace"),
    details: mergeActivityDetails(null, details),
    createdAt: now,
    updatedAt: now,
  };
  touchCollaborativeRecord(entry);
  workspace.activityLog.push(entry);
  if (workspace.activityLog.length > 120) workspace.activityLog.splice(0, workspace.activityLog.length - 120);
  seenActivityIds.add(entry.id);
  return entry;
}

function mergeActivityDetails(previous, next) {
  if (!previous && !next) return null;
  const merged = { ...(previous || {}), ...(next || {}) };
  for (const key of ["blockIds", "pixels"]) {
    if (!previous?.[key] && !next?.[key]) continue;
    const values = [...(previous?.[key] || []), ...(next?.[key] || [])];
    const keyed = new Map(values.map((value) => [typeof value === "string" ? value : `${value?.x}:${value?.y}`, value]));
    merged[key] = Array.from(keyed.values()).slice(-256);
  }
  return merged;
}

function flashRemoteActivities(entries) {
  for (const entry of entries) {
    const color = entry.userColor || collaborationParticipants.find((participant) => participant.user?.id === entry.userId)?.user?.color || "#ed6f9e";
    if (entry.targetType === "procedure" && entry.targetId === activeElementId) {
      flashBlocklyChanges(entry.details?.blockIds || [], color);
      continue;
    }
    if (entry.targetType === "texture" && entry.targetId === selectedResourceId) {
      flashTextureChanges(entry.details?.pixels || [], color);
      continue;
    }
    const row = document.querySelector(`[data-id="${CSS.escape(entry.targetId)}"]`);
    if (!row) continue;
    row.style.setProperty("--presence", color);
    row.classList.add("remote-line-flash");
    window.setTimeout(() => row.classList.remove("remote-line-flash"), 950);
  }
  updateLivePresenceUi();
}

function undoCollaborativeEdit(redo) {
  if (!collaborationSession) return;
  if (getBlocklyWorkspace()) saveBlocklyState(() => saveActive());
  const available = redo
    ? collaborationSession.canRedoLocalWorkspace()
    : collaborationSession.canUndoLocalWorkspace();
  if (!available) {
    showToast(redo ? "Nothing of yours to redo" : "Nothing of yours to undo");
    return;
  }
  const snapshot = redo
    ? collaborationSession.redoLocalWorkspace()
    : collaborationSession.undoLocalWorkspace();
  applyCollaborativeHistorySnapshot(snapshot);
  showToast(redo ? "Redid your change" : "Undid your change");
}

function applyCollaborativeHistorySnapshot(snapshot) {
  if (!workspace || !snapshot?.name) return;
  const before = sharedWorkspaceSnapshot(workspace);
  const preserved = {
    id: workspace.id,
    location: workspace.location,
    projectDir: workspace.projectDir,
    username: workspace.username,
    memoryMb: workspace.memoryMb,
    run: workspace.run,
    collaboration: workspace.collaboration,
  };
  const next = normalizeWorkspaceCollections({ ...structuredClone(snapshot), ...preserved });
  next._collaborationTombstones ||= {};
  for (const collection of ["elements", "resources", "variables", "activityLog"]) {
    next._collaborationTombstones[collection] ||= {};
    const beforeById = new Map((before[collection] || []).map((record) => [record.id, record]));
    const nextById = new Map((next[collection] || []).map((record) => [record.id, record]));
    for (const [id, record] of nextById) {
      if (!jsonEqual(record, beforeById.get(id))) touchCollaborativeRecord(record);
    }
    for (const id of beforeById.keys()) {
      if (nextById.has(id)) continue;
      const revision = nextCollaborationRevision(null, collaborationUser().id, collaborationClock);
      collaborationClock = revision.clock;
      next._collaborationTombstones[collection][id] = revision;
    }
  }
  workspace = next;
  persistWorkspace(workspaces, workspace);
  scheduleNativeWorkspaceSave(workspace, (error) => showToast(error?.message || String(error), true));
  const shared = sharedWorkspaceSnapshot(workspace);
  collaborationSession.replaceHistoryWorkspace(shared);
  lastSharedWorkspaceSnapshot = canonicalSnapshot(shared);
  seenActivityIds = new Set((workspace.activityLog || []).map((entry) => entry.id));
  render();
}

function touchCollaborativeRecord(record) {
  if (!record || typeof record !== "object") return;
  const revision = nextCollaborationRevision(record, collaborationUser().id, collaborationClock);
  collaborationClock = revision.clock;
  record._collaborationRevision = revision;
  record.updatedAt = new Date().toISOString();
}

function markCollaborativeDeletion(collection, id) {
  if (!workspace || !id) return;
  const revision = nextCollaborationRevision(null, collaborationUser().id, collaborationClock);
  collaborationClock = revision.clock;
  workspace._collaborationTombstones ||= {};
  workspace._collaborationTombstones[collection] ||= {};
  workspace._collaborationTombstones[collection][id] = revision;
}

function jsonEqual(left, right) {
  return canonicalSnapshot(left) === canonicalSnapshot(right);
}

function canonicalSnapshot(value) {
  return JSON.stringify(canonicalJson(value));
}

function canonicalJson(value) {
  if (Array.isArray(value)) return value.map(canonicalJson);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonicalJson(value[key])]));
}

function showToast(message, error = false) {
  const toast = document.querySelector(".toast");
  if (!toast) return;
  window.clearTimeout(toastTimer);
  toast.textContent = message;
  toast.className = `toast ${error ? "error" : ""}`;
  toast.hidden = false;
  toastTimer = window.setTimeout(() => {
    toast.hidden = true;
  }, 2800);
}

function getActiveElement() {
  return workspace?.elements.find((element) => element.id === activeElementId) || null;
}

function selectedResource() {
  return workspace?.resources.find((resource) => resource.id === selectedResourceId) || null;
}

function filteredElements() {
  const query = elementSearch.trim().toLowerCase();
  if (!query) return workspace.elements;
  return workspace.elements.filter((element) => `${element.name} ${element.registryName} ${element.type}`.toLowerCase().includes(query));
}

function elementMeta(type) {
  return ELEMENT_TYPES.find((candidate) => candidate.type === type) || ELEMENT_TYPES[0];
}

function sectionLabel(section) {
  return SECTIONS.find((candidate) => candidate.id === section)?.label || "Workspace";
}

function defaultVariableValue(type) {
  if (type === "logic") return "false";
  if (type === "string") return "";
  if (type === "direction") return "north";
  if (["itemstack", "entity", "blockstate", "vector"].includes(type)) return "automatic";
  return "0";
}

function sanitizeUsername(value) {
  return String(value || "DevPlayer").replace(/[^A-Za-z0-9_]/g, "").slice(0, 16) || "DevPlayer";
}

function tauriInvoke() {
  return window.__TAURI__?.core?.invoke || window.__TAURI__?.invoke || null;
}

function normalizeComparePath(path) {
  return String(path || "").replaceAll("\\", "/").replace(/\/+$/, "").toLowerCase();
}

function formatMemory(value) {
  const memory = Number(value) || 0;
  return memory >= 1024 ? `${Number((memory / 1024).toFixed(1))} GB` : `${memory} MB`;
}

function formatDate(value) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

function runTone(status) {
  if (["running", "client_ready", "completed"].includes(status)) return "success";
  if (["preparing", "starting", "launching", "stopping"].includes(status)) return "working";
  if (status === "failed") return "failed";
  return "idle";
}

function statusTitle(status) {
  const titles = {
    idle: "Ready",
    preparing: "Generating project",
    starting: "Starting client",
    launching: "Starting client",
    running: "Minecraft running",
    client_ready: "Client ready",
    stopping: "Stopping client",
    stopped: "Client stopped",
    completed: "Run completed",
    failed: "Run failed",
  };
  return titles[status] || className(status || "Ready");
}

function isRunActive(status) {
  return ["preparing", "starting", "launching", "running", "client_ready", "stopping"].includes(status);
}
