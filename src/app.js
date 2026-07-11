const STORAGE_KEY = "axoli-creator-project-v2";
const MIN_MEMORY_MB = 1024;
const MAX_MEMORY_MB = 16384;
const MEMORY_STEP_MB = 512;

const PALETTE = [
  "#2f3337",
  "#ffffff",
  "#7b4a28",
  "#bd4b3d",
  "#e59f3a",
  "#f2d86b",
  "#3f8f53",
  "#53b6a8",
  "#4776b8",
  "#6d5aa8",
  "#d785a6",
  "#9aa0a6",
];

const BLOCK_CATEGORIES = [
  { value: "all", label: "All", description: "Every block in this workspace", icon: "*" },
  { value: "flow", label: "Flow", description: "Triggers, delays, and control", icon: "F" },
  { value: "world", label: "World", description: "Dimensions, blocks, and events", icon: "W" },
  { value: "player", label: "Player", description: "Player state and feedback", icon: "P" },
  { value: "item", label: "Item", description: "Inventory and held items", icon: "I" },
  { value: "effects", label: "Effects", description: "Particles, sound, and status", icon: "E" },
  { value: "gui", label: "GUI", description: "Screens and overlay hooks", icon: "G" },
  { value: "variables", label: "Variables", description: "Read and write workspace data", icon: "V" },
  { value: "logic", label: "Logic", description: "Conditions and comparisons", icon: "L" },
];

const BLOCKS = [
  {
    type: "condition",
    category: "player",
    opcode: "player_sneaking",
    title: "If player is sneaking",
    description: "Stops the procedure unless the player is holding sneak.",
    fields: { mode: "continue" },
  },
  {
    type: "condition",
    category: "logic",
    opcode: "random_chance",
    title: "Random chance",
    description: "Only lets the stack continue for a percent roll.",
    fields: { percent: 25 },
  },
  {
    type: "condition",
    category: "world",
    opcode: "dimension_check",
    title: "Only in dimension",
    description: "Stops the procedure outside a chosen dimension id.",
    fields: { dimension: "minecraft:overworld" },
  },
  {
    type: "flow",
    category: "flow",
    opcode: "delay_marker",
    title: "Delay marker",
    description: "Marks where a delayed action should be wired later.",
    fields: { ticks: 20, note: "Continue here after delay" },
  },
  {
    type: "action",
    category: "player",
    opcode: "send_message",
    title: "Send chat message",
    description: "Displays a short action-bar style message.",
    fields: { message: "The item hums softly." },
  },
  {
    type: "action",
    category: "item",
    opcode: "give_item",
    title: "Give item",
    description: "Adds a stack to the player's inventory.",
    fields: { item: "minecraft:diamond", count: 1 },
  },
  {
    type: "action",
    category: "item",
    opcode: "consume_item",
    title: "Consume held item",
    description: "Shrinks the selected hand stack by an amount.",
    fields: { amount: 1 },
  },
  {
    type: "action",
    category: "world",
    opcode: "set_block",
    title: "Place block at player",
    description: "Places a block at the player position.",
    fields: { block: "minecraft:stone" },
  },
  {
    type: "action",
    category: "world",
    opcode: "summon_lightning",
    title: "Summon lightning",
    description: "Creates a lightning bolt at the player.",
    fields: { visualOnly: "false" },
  },
  {
    type: "action",
    category: "effects",
    opcode: "spawn_particles",
    title: "Spawn particles",
    description: "Spawns a compact burst around the player.",
    fields: { particle: "minecraft:happy_villager", count: 8 },
  },
  {
    type: "action",
    category: "effects",
    opcode: "play_sound",
    title: "Play sound",
    description: "Plays a sound at the player location.",
    fields: { sound: "minecraft:block.amethyst_block.chime", volume: 0.8 },
  },
  {
    type: "action",
    category: "effects",
    opcode: "add_effect",
    title: "Apply effect",
    description: "Applies a potion effect to the player.",
    fields: { effect: "minecraft:glowing", seconds: 8, amplifier: 0 },
  },
  {
    type: "action",
    category: "gui",
    opcode: "open_screen_note",
    title: "Open GUI hook",
    description: "Adds a compile note where a generated screen hook should connect.",
    fields: { screen: "AxoliMenu" },
  },
  {
    type: "action",
    category: "gui",
    opcode: "overlay_ping",
    title: "Overlay signal",
    description: "Writes a placeholder hook for overlay state updates.",
    fields: { key: "energy", value: "100" },
  },
  {
    type: "action",
    category: "variables",
    opcode: "set_variable",
    title: "Set variable",
    description: "Stores a value in a workspace variable.",
    fields: { variable: "counter", value: "1" },
  },
  {
    type: "action",
    category: "variables",
    opcode: "change_variable",
    title: "Change number variable",
    description: "Adds or subtracts from a number variable.",
    fields: { variable: "counter", amount: 1 },
  },
  {
    type: "condition",
    category: "variables",
    opcode: "compare_variable",
    title: "If variable compares",
    description: "Stops the procedure unless a variable matches the rule.",
    fields: { variable: "counter", operator: ">", value: "0" },
  },
];

const UI_COMPONENT_TYPES = [
  { value: "label", label: "Label", icon: "Aa", width: 86, height: 18, text: "New label" },
  { value: "button", label: "Button", icon: "[]", width: 72, height: 22, text: "Button" },
  { value: "slot", label: "Slot", icon: "#", width: 18, height: 18, text: "" },
  { value: "image", label: "Image", icon: "Img", width: 48, height: 32, text: "pink_logo" },
  { value: "bar", label: "Progress", icon: "%", width: 84, height: 10, text: "energy" },
  { value: "tooltip", label: "Tooltip", icon: "?", width: 92, height: 20, text: "Helpful text" },
];

const UI_DISPLAY_CONDITIONS = [
  ["always", "Always"],
  ["player_sneaking", "Player sneaking"],
  ["has_item", "Holding item"],
  ["procedure_true", "Procedure returns true"],
];

const UI_TARGETS = [
  ["gui", "Inventory screen"],
  ["hud", "In-game HUD"],
  ["crosshair", "Crosshair area"],
  ["hotbar", "Hotbar area"],
];

const TRIGGERS = [
  { value: "right_click_item", label: "Right-click item" },
  { value: "block_break", label: "Block break" },
  { value: "entity_hurt", label: "Entity hurt" },
  { value: "player_tick", label: "Player tick" },
];

const ELEMENT_TYPES = [
  { value: "item", label: "Item", icon: "I", editor: "art", detail: "Texture, registry name, generated item model" },
  { value: "block", label: "Block", icon: "B", editor: "art", detail: "Texture, blockstate, generated block and item" },
  { value: "entity", label: "Entity", icon: "E", editor: "model", detail: "Entity planning and registry shell" },
  { value: "procedure", label: "Procedure", icon: "P", editor: "procedure", detail: "Visual logic with triggers, variables, and blocks" },
  { value: "gui", label: "GUI", icon: "G", editor: "interface", detail: "Screen layout, buttons, slots, images" },
  { value: "overlay", label: "Overlay", icon: "O", editor: "interface", detail: "HUD layout and render conditions" },
];

const VARIABLE_TYPES = [
  ["number", "Number"],
  ["logic", "Logic"],
  ["string", "String"],
  ["itemstack", "Item stack"],
  ["blockstate", "Block state"],
  ["direction", "Direction"],
  ["entity", "Entity"],
  ["vector", "Vector"],
];

const VARIABLE_SCOPES = [
  ["LOCAL", "Local"],
  ["GLOBAL_SESSION", "Global session"],
  ["PLAYER_PERSISTENT", "Player persistent"],
  ["GLOBAL_WORLD", "World persistent"],
];

const views = ["model", "procedure", "interface", "code", "art", "build"];

let state = loadProject();
let activeView = "procedure";
let isPointerDown = false;
let activeColor = PALETTE[6];
let activeTool = "brush";
let activeBlockCategory = "all";
let blockSearch = "";
let procedureDragId = "";
let uiPointerState = null;
let setupError = "";
let runStatePoller = null;
let procedureInspectorTab = "block";
let historyStack = [];
let redoStack = [];
let historyLabel = "No edits yet";
let historyRestoring = false;

if (state) resetHistory();

const app = document.querySelector("#app");
const importInput = document.querySelector("#project-import");

function createWorkspace(config) {
  const baseLayer = makeLayer("layer-base", "Base texture");
  const overlayLayer = makeLayer("layer-overlay", "Detail layer");
  const elementId = uid("element");
  const registryName = sanitizeRegistryName(config.firstElementRegistry || config.firstElementName || "first_item");
  const procedureName = `${sanitizeClassName(config.firstElementName || config.name)}Procedure`;

  return {
    createdByUser: true,
    name: config.name,
    modId: sanitizeRegistryName(config.modId),
    packageName: sanitizePackageName(config.packageName),
    loader: config.loader || "NeoForge",
    minecraftVersion: config.minecraftVersion,
    neoForgeVersion: config.neoForgeVersion,
    activeElementId: elementId,
    elements: [
      {
        id: elementId,
        type: config.firstElementType || "item",
        name: config.firstElementName || "First Item",
        registryName,
        textureId: "texture-main",
      },
    ],
    procedure: {
      name: procedureName,
      trigger: "right_click_item",
      blocks: [],
      selectedBlockId: "",
      snapToChain: true,
      zoom: 1,
    },
    variables: [
      makeVariable({
        id: "var-counter",
        name: "counter",
        type: "number",
        scope: "LOCAL",
        initialValue: "0",
      }),
    ],
    code: {
      ejected: false,
      manualSource: "",
    },
    pixelArt: {
      size: 16,
      palette: PALETTE,
      activeLayerId: baseLayer.id,
      layers: [baseLayer, overlayLayer],
    },
    comments: [],
    checkpoints: [],
    activity: [
      {
        id: uid("activity"),
        actor: "You",
        text: `Created ${config.loader || "NeoForge"} workspace`,
        createdAt: new Date().toISOString(),
      },
    ],
    collaborators: [
      { id: "you", name: "You", initials: "YO", role: "Owner", color: "#087d76", area: "Workspace" },
    ],
    testEnvironment: createTestEnvironment(config),
    interfaceDesign: createInterfaceDesign(config),
  };
}

function createTestEnvironment(config = {}) {
  return {
    status: "idle",
    lastRunAt: "",
    command: "gradlew.bat runClient",
    gameDir: config.gameDir || "run/client",
    memoryMb: Number(config.memoryMb) || 4096,
    projectDir: config.projectDir || "generated/neoforge",
    accountName: config.accountName || "DevPlayer",
    accountUuid: config.accountUuid || "8667ba71-b85a-4004-afb4-3e7c7b8c3d16",
    accountMode: config.accountMode || "offline-dev",
    log: ["No test run has been launched yet."],
  };
}

function makeVariable(overrides = {}) {
  const name = sanitizeJavaIdentifier(overrides.name || `variable_${Date.now().toString(36).slice(-3)}`);
  const scope = overrides.scope === "WORLD_PERSISTENT" ? "GLOBAL_WORLD" : overrides.scope;
  return {
    id: overrides.id || uid("variable"),
    name,
    type: VARIABLE_TYPES.some(([value]) => value === overrides.type) ? overrides.type : "number",
    scope: VARIABLE_SCOPES.some(([value]) => value === scope) ? scope : "LOCAL",
    initialValue: String(overrides.initialValue ?? defaultVariableValue(overrides.type || "number")),
  };
}

function createInterfaceDesign(config = {}) {
  const name = sanitizeClassName(`${config.name || "Axoli"}Interface`);
  return {
    mode: "gui",
    name,
    registryName: sanitizeRegistryName(`${config.name || "axoli"}_interface`),
    target: "gui",
    renderPriority: 10,
    background: "panel",
    showGrid: true,
    selectedComponentId: "ui-title",
    components: [
      makeUiComponent({
        id: "ui-title",
        type: "label",
        name: "Title",
        x: 14,
        y: 12,
        width: 112,
        height: 18,
        text: config.name || "Axoli Workspace",
      }),
      makeUiComponent({
        id: "ui-action",
        type: "button",
        name: "ActionButton",
        x: 14,
        y: 128,
        width: 72,
        height: 22,
        text: "Activate",
        event: "on_activate",
      }),
      makeUiComponent({
        id: "ui-slot",
        type: "slot",
        name: "InputSlot",
        x: 144,
        y: 122,
        width: 18,
        height: 18,
        text: "",
        event: "on_slot_changed",
      }),
    ],
  };
}

function makeUiComponent(overrides = {}) {
  const meta = UI_COMPONENT_TYPES.find((type) => type.value === overrides.type) || UI_COMPONENT_TYPES[0];
  return {
    id: overrides.id || uid("ui"),
    type: meta.value,
    name: overrides.name || sanitizeClassName(`${meta.label}${Date.now().toString(36).slice(-3)}`),
    x: Number(overrides.x ?? 16),
    y: Number(overrides.y ?? 16),
    width: Number(overrides.width ?? meta.width),
    height: Number(overrides.height ?? meta.height),
    text: overrides.text ?? meta.text,
    anchor: overrides.anchor || "top_left",
    displayCondition: overrides.displayCondition || "always",
    event: overrides.event || "",
    imageSource: overrides.imageSource || (meta.value === "image" ? "pink_logo" : ""),
    visible: overrides.visible !== false,
    opacity: clampNumber(overrides.opacity ?? 1, 0.1, 1),
  };
}

function makeLayer(id, name) {
  return {
    id,
    name,
    visible: true,
    opacity: 1,
    pixels: {},
  };
}

function loadProject() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (!saved) return null;

  try {
    const parsed = JSON.parse(saved);
    if (!parsed?.createdByUser) return null;
    return migrateProject(parsed);
  } catch {
    return null;
  }
}

function migrateProject(project) {
  const fallback = createWorkspace({
    name: project.name || "Untitled Mod",
    modId: project.modId || "untitled_mod",
    packageName: project.packageName || "com.example.untitled",
    loader: project.loader || "NeoForge",
    minecraftVersion: project.minecraftVersion || "1.21.1",
    neoForgeVersion: project.neoForgeVersion || "21.1.x",
    firstElementName: project.elements?.[0]?.name || "First Item",
    firstElementRegistry: project.elements?.[0]?.registryName || "first_item",
    firstElementType: project.elements?.[0]?.type || "item",
  });
  return {
    ...fallback,
    ...project,
    createdByUser: true,
    pixelArt: {
      ...fallback.pixelArt,
      ...(project.pixelArt || {}),
      palette: project.pixelArt?.palette?.length ? project.pixelArt.palette : PALETTE,
      layers: project.pixelArt?.layers?.length ? project.pixelArt.layers : fallback.pixelArt.layers,
    },
    code: { ...fallback.code, ...(project.code || {}) },
    variables: project.variables?.length
      ? project.variables.map((variable) => makeVariable(variable))
      : fallback.variables,
    comments: project.comments || [],
    checkpoints: project.checkpoints || [],
    activity: project.activity || [],
    collaborators: project.collaborators?.length ? project.collaborators : fallback.collaborators,
    testEnvironment: normalizeTestEnvironment({ ...fallback.testEnvironment, ...(project.testEnvironment || {}) }),
    procedure: {
      ...fallback.procedure,
      ...(project.procedure || {}),
      blocks: (project.procedure?.blocks || fallback.procedure.blocks).map((block) => ({
        ...block,
        id: block.id || uid("block"),
        parentId: block.parentId || null,
      })),
    },
    interfaceDesign: {
      ...fallback.interfaceDesign,
      ...(project.interfaceDesign || {}),
      selectedComponentId: project.interfaceDesign?.selectedComponentId || fallback.interfaceDesign.selectedComponentId,
      components: project.interfaceDesign?.components?.length
        ? project.interfaceDesign.components.map((component) => makeUiComponent(component))
        : fallback.interfaceDesign.components,
    },
  };
}

function saveProject() {
  if (!state) return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function historySnapshot() {
  if (!state) return "";
  return JSON.stringify({
    ...state,
    checkpoints: [],
    activity: [],
  });
}

function resetHistory() {
  historyStack = [];
  redoStack = [];
  historyLabel = "No edits yet";
}

function recordHistory(label = "Edit") {
  if (!state || historyRestoring) return;
  const snapshot = historySnapshot();
  if (historyStack.at(-1)?.snapshot === snapshot) return;
  historyStack.push({ label, snapshot });
  historyStack = historyStack.slice(-80);
  redoStack = [];
  historyLabel = label;
}

function restoreHistorySnapshot(snapshot, label) {
  if (!snapshot) return;
  historyRestoring = true;
  try {
    state = migrateProject({
      ...JSON.parse(snapshot),
      checkpoints: state.checkpoints,
      activity: state.activity,
    });
    historyLabel = label;
    saveProject();
  } finally {
    historyRestoring = false;
  }
}

function undoEdit() {
  if (!state || !historyStack.length) return;
  const current = historySnapshot();
  const target = historyStack.pop();
  redoStack.push({ label: target.label, snapshot: current });
  restoreHistorySnapshot(target.snapshot, `Undo: ${target.label}`);
  historyLabel = `Undo: ${target.label}`;
}

function redoEdit() {
  if (!state || !redoStack.length) return;
  const current = historySnapshot();
  const target = redoStack.pop();
  historyStack.push({ label: target.label, snapshot: current });
  restoreHistorySnapshot(target.snapshot, `Redo: ${target.label}`);
  historyLabel = `Redo: ${target.label}`;
}

function historyState() {
  return {
    canUndo: Boolean(state) && historyStack.length > 0,
    canRedo: Boolean(state) && redoStack.length > 0,
    label: historyLabel,
  };
}

function uid(prefix) {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

function cloneBlock(opcode) {
  const block = BLOCKS.find((candidate) => candidate.opcode === opcode);
  if (!block) return null;
  return {
    id: uid("block"),
    type: block.type,
    category: block.category,
    opcode: block.opcode,
    title: block.title,
    description: block.description,
    fields: structuredClone(block.fields),
    parentId: null,
  };
}

function paintRect(layer, startX, startY, width, height, color) {
  for (let y = startY; y < startY + height; y += 1) {
    for (let x = startX; x < startX + width; x += 1) {
      setPixel(layer, x, y, color);
    }
  }
}

function setPixel(layer, x, y, color) {
  layer.pixels[`${x},${y}`] = color;
}

function clearPixel(layer, x, y) {
  delete layer.pixels[`${x},${y}`];
}

function activeElement() {
  return state.elements.find((element) => element.id === state.activeElementId) || state.elements[0];
}

function elementTypeMeta(type) {
  return ELEMENT_TYPES.find((candidate) => candidate.value === type) || ELEMENT_TYPES[0];
}

function elementRegistryHelp(element) {
  if (element.type === "procedure") return `Procedure class: ${sanitizeClassName(state.procedure.name)}.java`;
  if (element.type === "gui" || element.type === "overlay") return `Interface id: ${state.modId}:${state.interfaceDesign.registryName}`;
  if (element.type === "entity") return "Entity registry support is planned; use procedures, textures, and notes for now.";
  return `Generated registry path: ${state.modId}:${element.registryName}`;
}

function activeLayer() {
  return state.pixelArt.layers.find((layer) => layer.id === state.pixelArt.activeLayerId);
}

function render() {
  if (!state) {
    app.className = "setup-shell";
    app.innerHTML = renderSetup();
    bindEvents();
    return;
  }

  app.className = "app-shell";
  app.innerHTML = `
    ${renderSidebar()}
    <main class="workspace">
      ${renderTopbar()}
      ${renderTabs()}
      <div class="content">
        ${views.map((view) => `<section class="view ${activeView === view ? "active" : ""}" data-view-panel="${view}">${renderView(view)}</section>`).join("")}
      </div>
    </main>
  `;

  bindEvents();
  if (activeView === "art") {
    renderPixelBoard();
    renderTexturePreview();
  }
  if (activeView === "model") {
    renderTexturePreview();
  }
  if (activeView === "code") syncLineNumbers();
}

function renderSetup() {
  return `
    <main class="setup-screen">
      <section class="setup-rail">
        <div class="setup-brand">
          ${renderLogoMark()}
          <div>
            <h1 class="setup-title">Axoli Creator</h1>
            <div class="setup-subtitle">Minecraft mod workspace</div>
          </div>
        </div>
        <div class="setup-status-grid">
          <div class="setup-status-card">
            <span class="setup-kicker">Loader</span>
            <strong>NeoForge</strong>
          </div>
          <div class="setup-status-card">
            <span class="setup-kicker">Workspace</span>
            <strong>Local first</strong>
          </div>
          <div class="setup-status-card">
            <span class="setup-kicker">Output</span>
            <strong>Gradle app</strong>
          </div>
        </div>
      </section>

      <section class="setup-form-panel">
        <div class="setup-form-head">
          <div>
            <h2>New workspace</h2>
            <p>Choose the project identity before the studio opens.</p>
          </div>
          <button data-action="import-project">Import</button>
        </div>
        ${setupError ? `<div class="setup-error">${escapeHtml(setupError)}</div>` : ""}
        <form class="setup-form" data-setup-form>
          <div class="field-grid">
            <label>Project name
              <input data-create-field="name" placeholder="Mythic Machines" autocomplete="off" />
            </label>
            <label>Mod id
              <input data-create-field="modId" placeholder="mythic_machines" autocomplete="off" />
            </label>
            <label>Base package
              <input data-create-field="packageName" placeholder="com.yourname.mythicmachines" autocomplete="off" />
            </label>
            <label>Loader
              <select data-create-field="loader">
                <option value="NeoForge">NeoForge</option>
                <option value="Fabric" disabled>Fabric later</option>
              </select>
            </label>
            <label>Minecraft version
              <input data-create-field="minecraftVersion" placeholder="1.21.1" autocomplete="off" />
            </label>
            <label>NeoForge version
              <input data-create-field="neoForgeVersion" placeholder="21.1.x" autocomplete="off" />
            </label>
            <label>First element type
              <select data-create-field="firstElementType">
                ${ELEMENT_TYPES.map((type) => `<option value="${type.value}">${type.label}</option>`).join("")}
              </select>
            </label>
            <label>First element name
              <input data-create-field="firstElementName" placeholder="Copper Gear" autocomplete="off" />
            </label>
            <label>Test folder
              <input data-create-field="gameDir" placeholder="run/client" autocomplete="off" />
            </label>
            <label>Dev account name
              <input data-create-field="accountName" value="DevPlayer" placeholder="DevPlayer" autocomplete="off" />
            </label>
            <label>Dev account UUID
              <input data-create-field="accountUuid" value="8667ba71-b85a-4004-afb4-3e7c7b8c3d16" autocomplete="off" />
            </label>
            <label>Memory MB
              <div class="memory-picker">
                <input type="range" min="${MIN_MEMORY_MB}" max="${MAX_MEMORY_MB}" step="${MEMORY_STEP_MB}" value="4096" data-create-field="memoryMb" data-memory-slider />
                <div class="memory-scale">
                  <span>Min ${formatMemory(MIN_MEMORY_MB)}</span>
                  <strong data-memory-output>4 GB</strong>
                  <span>Max ${formatMemory(MAX_MEMORY_MB)}</span>
                </div>
              </div>
            </label>
          </div>
          <div class="setup-actions">
            <button class="primary large" data-action="create-workspace">Create workspace</button>
          </div>
        </form>
      </section>
    </main>
  `;
}

function renderSidebar() {
  return `
    <aside class="sidebar">
      <div class="brand">
        ${renderLogoMark()}
        <div>
          <h1 class="brand-title">Axoli Creator</h1>
          <div class="brand-meta">${escapeHtml(state.loader)} workspace</div>
        </div>
      </div>
      <div class="sync-strip">
        <span class="pulse" aria-hidden="true"></span>
        <div>
          <div class="sync-title">Local workspace</div>
          <div class="sync-caption">${escapeHtml(state.testEnvironment.status)} test environment</div>
        </div>
      </div>
      <div class="sidebar-metrics">
        <div><strong>${state.elements.length}</strong><span>elements</span></div>
        <div><strong>${state.procedure.blocks.length}</strong><span>blocks</span></div>
        <div><strong>${state.variables.length}</strong><span>vars</span></div>
        <div><strong>${state.pixelArt.layers.length}</strong><span>layers</span></div>
      </div>
      <div class="sidebar-scroll">
        <section class="sidebar-section">
          <div class="section-row">
            <div class="panel-title">Mod elements</div>
            <button class="icon small" title="Add element" data-action="add-element">+</button>
          </div>
          <ul class="asset-list">
            ${state.elements.map(renderElementButton).join("")}
          </ul>
        </section>
        <section class="sidebar-section">
          <div class="panel-title">Team</div>
          <ul class="collab-list">
            ${state.collaborators.map(renderCollaborator).join("")}
          </ul>
        </section>
        <section class="sidebar-section">
          <div class="panel-title">Activity</div>
          <ul class="activity-list">
            ${state.activity.slice(0, 5).map(renderActivity).join("")}
          </ul>
        </section>
      </div>
      <div class="footer-note">Stored in this browser profile</div>
    </aside>
  `;
}

function renderElementButton(element) {
  const meta = ELEMENT_TYPES.find((type) => type.value === element.type) || ELEMENT_TYPES[0];
  return `
    <li>
      <button class="asset-button ${element.id === state.activeElementId ? "active" : ""}" data-action="select-element" data-id="${element.id}">
        <span class="asset-icon">${meta.icon}</span>
        <span>
          <span class="asset-name">${escapeHtml(element.name)}</span>
          <span class="asset-meta">${escapeHtml(element.type)} / ${escapeHtml(element.registryName)}</span>
        </span>
      </button>
    </li>
  `;
}

function renderLogoMark() {
  return `<img class="brand-logo" src="./assets/pink_logo.png" alt="Axoli Creator" />`;
}

function renderCollaborator(user) {
  return `
    <li class="collab-item">
      <span class="avatar" style="background:${user.color}">${escapeHtml(user.initials)}</span>
      <span>
        <span class="collab-name">${escapeHtml(user.name)}</span>
        <span class="collab-role">${escapeHtml(user.role)} in ${escapeHtml(user.area)}</span>
      </span>
    </li>
  `;
}

function renderActivity(item) {
  return `
    <li class="activity-item">
      <div>${escapeHtml(item.text)}</div>
      <div class="activity-time">${formatRelative(item.createdAt)}</div>
    </li>
  `;
}

function renderTopbar() {
  const run = runStatusMeta();
  return `
    <header class="topbar">
      <div class="project-heading">
        <h2 class="project-title">${escapeHtml(state.name)}</h2>
        <div class="project-subtitle">${escapeHtml(state.modId)} / ${escapeHtml(state.packageName)} / MC ${escapeHtml(state.minecraftVersion)} / ${escapeHtml(state.neoForgeVersion)}</div>
      </div>
      <div class="top-actions">
        <span class="run-chip ${run.className}"><span></span>${escapeHtml(run.label)}</span>
        <button class="primary run-button" data-action="run-test">Run MC</button>
        <button data-action="download-gradle-project">Gradle ZIP</button>
        <button data-action="export-project">Export JSON</button>
        <button data-action="checkpoint">Checkpoint</button>
        <button data-action="import-project">Import</button>
        <button data-action="new-workspace">New</button>
      </div>
    </header>
  `;
}

function renderTabs() {
  const labels = {
    model: "Project",
    procedure: "Procedures",
    interface: "GUI/Overlay",
    code: "Java",
    art: "Texture",
    build: "Run",
  };

  return `
    <nav class="tabbar" aria-label="Workspace views">
      ${views.map((view) => `<button class="${activeView === view ? "active" : ""}" data-action="set-view" data-view="${view}">${labels[view]}</button>`).join("")}
    </nav>
  `;
}

function renderView(view) {
  if (view === "model") return renderModelView();
  if (view === "procedure") return renderProcedureView();
  if (view === "interface") return renderInterfaceView();
  if (view === "code") return renderCodeView();
  if (view === "art") return renderArtView();
  return renderBuildView();
}

function renderModelView() {
  const element = activeElement();
  const elementMeta = elementTypeMeta(element.type);
  const generatedElements = state.elements.filter((item) => item.type === "item" || item.type === "block").length;
  return `
    <div class="overview-grid">
      <section class="workspace-summary">
        <div>
          <span class="setup-kicker">Current workspace</span>
          <h2>${escapeHtml(state.name)}</h2>
          <p>${escapeHtml(state.loader)} ${escapeHtml(state.neoForgeVersion)} for Minecraft ${escapeHtml(state.minecraftVersion)} / ${generatedElements} generated registry element${generatedElements === 1 ? "" : "s"}</p>
        </div>
        <div class="summary-actions">
          <button class="primary" data-action="run-test">Run MC</button>
          <button data-action="checkpoint">Checkpoint</button>
        </div>
      </section>
      <section class="element-create-panel">
        <div>
          <span class="setup-kicker">Create mod element</span>
          <h3>Pick exactly what you are building</h3>
        </div>
        <div class="element-create-grid">
          ${ELEMENT_TYPES.map((type) => `
            <button class="create-card" data-action="add-element-type" data-type="${type.value}">
              <span class="asset-icon">${escapeHtml(type.icon)}</span>
              <strong>${escapeHtml(type.label)}</strong>
              <small>${escapeHtml(type.detail)}</small>
            </button>
          `).join("")}
        </div>
      </section>
    </div>
    <div class="two-column">
      <section class="panel">
        <div class="panel-header">
          <div>
            <div class="panel-title">Workspace settings</div>
            <div class="quiet">${escapeHtml(state.modId)} registry namespace</div>
          </div>
          <span class="pill good">${escapeHtml(state.loader)}</span>
        </div>
        <div class="panel-body">
          <div class="field-grid">
            ${textField("Project name", "name", state.name)}
            ${textField("Mod id", "modId", state.modId)}
            ${textField("Package", "packageName", state.packageName)}
            ${textField("Minecraft", "minecraftVersion", state.minecraftVersion)}
            ${textField("NeoForge", "neoForgeVersion", state.neoForgeVersion)}
            ${textField("Test folder", "testEnvironment:gameDir", state.testEnvironment.gameDir)}
            ${memoryField("Memory", "testEnvironment:memoryMb", state.testEnvironment.memoryMb)}
            ${textField("Generated project", "testEnvironment:projectDir", state.testEnvironment.projectDir)}
            <label>Loader
              <select data-field="loader">
                <option ${state.loader === "NeoForge" ? "selected" : ""}>NeoForge</option>
                <option disabled>Fabric later</option>
              </select>
            </label>
          </div>
        </div>
      </section>

      <section class="panel">
        <div class="panel-header">
          <div>
            <div class="panel-title">Selected element</div>
            <div class="quiet">${escapeHtml(elementMeta.detail)}</div>
          </div>
          <div class="row-actions">
            <button class="small" data-action="open-element-editor">Open editor</button>
            <button class="small danger" data-action="delete-element">Delete</button>
          </div>
        </div>
        <div class="panel-body">
          <div class="field-grid">
            ${selectField("Type", "element:type", element.type, ELEMENT_TYPES.map((type) => [type.value, type.label]))}
            ${textField("Name", "element:name", element.name)}
            ${textField("Registry name", "element:registryName", element.registryName)}
            ${["item", "block", "entity"].includes(element.type) ? textField("Texture binding", "element:textureId", element.textureId || "") : ""}
          </div>
          <div class="preview-box element-launch">
            ${["item", "block", "entity"].includes(element.type)
              ? `<canvas id="texture-preview-model" class="texture-preview" width="16" height="16"></canvas>`
              : `<span class="asset-icon large">${escapeHtml(elementMeta.icon)}</span>`}
            <div>
              <div class="section-title">${escapeHtml(element.name)}</div>
              <div class="quiet">${escapeHtml(elementRegistryHelp(element))}</div>
            </div>
          </div>
        </div>
      </section>
    </div>
  `;
}

function renderProcedureView() {
  const blocks = filteredBlocks();
  const selected = selectedProcedureBlock();
  const history = historyState();
  const errors = renderDiagnostics().filter((item) => item.level === "error").length;
  return `
    <div class="studio-grid" data-editor="procedure">
      <section class="panel">
        <div class="panel-header">
          <div>
            <div class="panel-title">Procedure toolbox</div>
            <div class="quiet">Pick a block, then place it in the flow.</div>
          </div>
          <span class="pill">${blocks.length} blocks</span>
        </div>
        <div class="panel-body">
          <label>Search toolbox
            <input data-block-search value="${escapeAttr(blockSearch)}" placeholder="Search actions, conditions, variables..." />
          </label>
          <div class="category-strip">
            ${BLOCK_CATEGORIES.map((category) => `
              <button class="category-chip ${activeBlockCategory === category.value ? "active" : ""}" title="${escapeAttr(category.description)}" data-action="set-block-category" data-category="${category.value}">
                <span>${escapeHtml(category.icon)}</span> ${escapeHtml(category.label)}
              </button>
            `).join("")}
          </div>
          <div class="block-palette">
            ${blocks.length ? blocks.map((block) => `
              <button class="block-add" draggable="true" data-action="add-block" data-opcode="${block.opcode}" title="Click to add. Drag onto the flow to place it there.">
                <span class="block-kind">${escapeHtml(block.category)} / ${escapeHtml(block.type)}</span>
                <strong>${escapeHtml(block.title)}</strong>
                <span>${escapeHtml(block.description)}</span>
              </button>
            `).join("") : `<div class="empty-state">No blocks match that search.</div>`}
          </div>
        </div>
      </section>

      <section class="panel">
        <div class="panel-header">
          <div>
            <div class="panel-title">${escapeHtml(state.procedure.name)} <span class="quiet">/ flow workspace</span></div>
            <div class="quiet">${escapeHtml(activeElement().name)} behavior / ${state.procedure.blocks.length} block${state.procedure.blocks.length === 1 ? "" : "s"}</div>
          </div>
          <div class="row-actions">
            <button class="small" data-action="undo" title="Undo last workspace edit" ${history.canUndo ? "" : "disabled"}>Undo</button>
            <button class="small" data-action="redo" title="Redo workspace edit" ${history.canRedo ? "" : "disabled"}>Redo</button>
            <button class="small" data-action="clear-blocks">Clear flow</button>
          </div>
        </div>
        <div class="panel-body">
          <div class="toolbar">
            ${selectField("Trigger", "procedure:trigger", state.procedure.trigger, TRIGGERS.map((trigger) => [trigger.value, trigger.label]))}
            <span class="pill ${errors ? "warn" : "good"}">${errors ? `${errors} issue${errors === 1 ? "" : "s"}` : "Compile-ready"}</span>
            <span class="quiet">${escapeHtml(history.label)}</span>
          </div>
          <div class="procedure-stack">
            <article class="procedure-block trigger">
              <div class="block-head" data-action="select-block" data-id="trigger">
                <h3 class="block-title">Trigger</h3>
                <span class="block-kind">entry point</span>
              </div>
              <div class="quiet">The generated NeoForge event starts here. Add connected actions below.</div>
            </article>
            ${state.procedure.blocks.map(renderProcedureBlock).join("")}
            <div class="empty-state" data-action="drop-procedure-block">${state.procedure.blocks.length ? "Drop a block here to append it to the chain." : "Choose a block from the toolbox to begin this procedure."}</div>
          </div>
        </div>
      </section>

      <section class="panel">
        <div class="panel-header">
          <div>
            <div class="panel-title">Procedure inspector</div>
            <div class="quiet">Selection, variables, and compile health stay together.</div>
          </div>
          <span class="pill ${selected ? "" : "warn"}">${selected ? escapeHtml(selected.title) : "Nothing selected"}</span>
        </div>
        <div class="panel-body">
          <div class="mode-switch">
            ${[["block", "Selected block"], ["variables", "Variables"], ["health", "Compile health"]].map(([value, label]) => `<button class="${procedureInspectorTab === value ? "active" : ""}" data-action="set-procedure-inspector" data-tab="${value}">${label}</button>`).join("")}
          </div>
          ${procedureInspectorTab === "block" ? renderProcedureInspector(selected) : ""}
          ${procedureInspectorTab === "variables" ? renderVariablesPanel() : ""}
          ${procedureInspectorTab === "health" ? `<div class="diagnostics">${renderDiagnostics().map(renderDiagnostic).join("")}</div>` : ""}
          ${renderComments("procedure")}
        </div>
      </section>
    </div>
  `;
}

function renderProcedureInspector(block) {
  return `
    <div class="inspector-grid">
      ${textField("Procedure class", "procedure:name", state.procedure.name)}
      ${block ? `
        <div class="preview-box">
          <div class="asset-icon">${escapeHtml((block.category || "flow").slice(0, 1).toUpperCase())}</div>
          <div>
            <div class="section-title">${escapeHtml(block.title)}</div>
            <div class="quiet">${escapeHtml(block.description || "Visual block")}</div>
          </div>
        </div>
        <div class="field-grid">${renderBlockFields(block, state.procedure.blocks.indexOf(block))}</div>
        <div class="row-actions">
          <button class="small" data-action="nest-block" data-id="${block.id}" ${state.procedure.blocks.indexOf(block) === 0 ? "disabled" : ""}>Nest under previous</button>
          <button class="small" data-action="outdent-block" data-id="${block.id}" ${block.parentId ? "" : "disabled"}>Outdent</button>
          <button class="small danger" data-action="remove-block" data-id="${block.id}">Remove block</button>
        </div>
      ` : `<div class="empty-state">Select a block in the workspace to edit its fields and connections.</div>`}
      <div class="procedure-health">
        ${procedureHealthCards()}
      </div>
    </div>
  `;
}

function procedureHealthCards() {
  const diagnostics = renderDiagnostics();
  return `
    <div><strong>${state.procedure.blocks.length}</strong><span>blocks</span></div>
    <div><strong>${new Set(state.procedure.blocks.map((block) => block.category || block.type)).size}</strong><span>systems touched</span></div>
    <div><strong>${diagnostics.filter((item) => item.level === "error").length}</strong><span>errors</span></div>
  `;
}

function filteredBlocks() {
  const query = blockSearch.trim().toLowerCase();
  return BLOCKS.filter((block) => {
    const categoryMatches = activeBlockCategory === "all" || block.category === activeBlockCategory;
    const haystack = `${block.title} ${block.type} ${block.category} ${block.description} ${Object.values(block.fields).join(" ")}`.toLowerCase();
    return categoryMatches && (!query || haystack.includes(query));
  });
}

function selectedProcedureBlock() {
  return state.procedure.blocks.find((block) => block.id === state.procedure.selectedBlockId) || null;
}

function procedureDepth(block) {
  let depth = 0;
  let parentId = block?.parentId;
  const seen = new Set();
  while (parentId && !seen.has(parentId) && depth < 8) {
    seen.add(parentId);
    const parent = state.procedure.blocks.find((candidate) => candidate.id === parentId);
    if (!parent) break;
    depth += 1;
    parentId = parent.parentId;
  }
  return depth;
}

function renderProcedureBlock(block, index) {
  const depth = procedureDepth(block);
  const selected = block.id === state.procedure.selectedBlockId ? "selected" : "";
  const parent = state.procedure.blocks.find((candidate) => candidate.id === block.parentId);
  return `
    <article class="procedure-block ${block.type} ${selected}" draggable="true" data-procedure-block-id="${block.id}" data-action="select-block" data-id="${block.id}" style="margin-left:${Math.min(depth, 5) * 18}px">
      <div class="block-connector top"></div>
      <div class="block-head">
        <div>
          <div class="block-kind">${escapeHtml(block.category || block.type)} / ${escapeHtml(block.type)}${parent ? ` / child of ${escapeHtml(parent.title)}` : " / chain action"}</div>
          <h3 class="block-title">${escapeHtml(block.title)}</h3>
          <div class="quiet">${escapeHtml(block.description || "")}</div>
        </div>
        <div class="inline-actions">
          <button class="icon small" title="Move earlier" data-action="move-block" data-id="${block.id}" data-direction="-1">Up</button>
          <button class="icon small" title="Move later" data-action="move-block" data-id="${block.id}" data-direction="1">Down</button>
          <button class="icon small" title="Nest under previous block" data-action="nest-block" data-id="${block.id}">Nest</button>
          <button class="icon small danger" title="Remove" data-action="remove-block" data-id="${block.id}">Remove</button>
        </div>
      </div>
      <div class="block-fields">
        ${renderBlockFields(block, index)}
      </div>
      <div class="quiet">${depth ? `Nested level ${depth}` : "Connected to trigger"} / drag to reorder</div>
      <div class="block-connector bottom"></div>
    </article>
  `;
}

function renderBlockFields(block, index) {
  return Object.entries(block.fields)
    .map(([key, value]) => {
      const fieldKey = `block:${index}:${key}`;
      if (key === "variable") {
        return selectField("Variable", fieldKey, value, variableOptions());
      }
      if (key === "operator") {
        return selectField("Operator", fieldKey, value, [["==", "Equals"], ["!=", "Not equals"], [">", "Greater than"], [">=", "Greater or equal"], ["<", "Less than"], ["<=", "Less or equal"]]);
      }
      if (typeof value === "number") {
        return `<label>${labelize(key)}<input type="number" data-field="${fieldKey}" value="${value}" /></label>`;
      }
      return `<label>${labelize(key)}<input data-field="${fieldKey}" value="${escapeAttr(value)}" /></label>`;
    })
    .join("");
}

function renderVariablesPanel() {
  return `
    <div class="variable-panel">
      <div class="section-row">
        <div>
          <div class="section-title">Variables</div>
          <div class="quiet">Use these from the variable blocks.</div>
        </div>
        <button class="small" data-action="add-variable">+ Variable</button>
      </div>
      <div class="variable-list">
        ${state.variables.length ? state.variables.map(renderVariableRow).join("") : `<div class="empty-state">Add a variable to store numbers, text, logic, items, or world data.</div>`}
      </div>
    </div>
  `;
}

function renderVariableRow(variable, index) {
  return `
    <article class="variable-row">
      <div class="field-grid single">
        ${textField("Name", `variable:${index}:name`, variable.name)}
        ${selectField("Type", `variable:${index}:type`, variable.type, VARIABLE_TYPES)}
        ${selectField("Scope", `variable:${index}:scope`, variable.scope, VARIABLE_SCOPES)}
        ${textField("Initial value", `variable:${index}:initialValue`, variable.initialValue)}
      </div>
      <button class="icon small danger" title="Delete variable" data-action="delete-variable" data-index="${index}">X</button>
    </article>
  `;
}

function renderInterfaceView() {
  const design = state.interfaceDesign;
  const selected = selectedUiComponent();
  const selectedIndex = design.components.findIndex((component) => component.id === design.selectedComponentId);
  const canvas = uiCanvasMeta();
  const visibleCount = design.components.filter((component) => component.visible !== false).length;

  return `
    <div class="interface-layout" data-editor="interface">
      <section class="panel">
        <div class="panel-header">
          <div>
            <div class="panel-title">${design.mode === "overlay" ? "Overlay" : "GUI"} toolbox</div>
            <div class="quiet">One component type per workspace.</div>
          </div>
          <span class="pill">${escapeHtml(design.mode.toUpperCase())}</span>
        </div>
        <div class="panel-body">
          <div class="mode-switch">
            <button class="${design.mode === "gui" ? "active" : ""}" data-action="set-interface-mode" data-mode="gui">GUI screen</button>
            <button class="${design.mode === "overlay" ? "active" : ""}" data-action="set-interface-mode" data-mode="overlay">HUD overlay</button>
          </div>
          <div class="section-row"><div class="section-title">Add component</div><span class="quiet">Click to place</span></div>
          <div class="component-palette">
            ${UI_COMPONENT_TYPES.map((type) => `
              <button data-action="add-ui-component" data-type="${type.value}" title="Add ${escapeAttr(type.label)} to the canvas">
                <span>${escapeHtml(type.icon)}</span>
                <strong>${escapeHtml(type.label)}</strong>
              </button>
            `).join("")}
          </div>
          <div class="field-grid single">
            ${textField("Design class", "interfaceDesign:name", design.name)}
            ${textField("Registry name", "interfaceDesign:registryName", design.registryName)}
            ${selectField("Target", "interfaceDesign:target", design.target, UI_TARGETS)}
            <label>Render priority
              <input type="number" min="0" step="1" data-field="interfaceDesign:renderPriority" value="${Number(design.renderPriority) || 0}" />
            </label>
          </div>
          <div class="quiet">${visibleCount} visible of ${design.components.length} layer${design.components.length === 1 ? "" : "s"}. Drag handles on the canvas to place and resize.</div>
        </div>
      </section>

      <section class="interface-stage">
        <div class="interface-stage-head">
          <div>
            <span class="setup-kicker">${escapeHtml(canvas.kicker)}</span>
            <h2>${escapeHtml(design.name)}</h2>
          </div>
          <div class="pill-row">
            <span class="pill">${canvas.width} x ${canvas.height}</span>
            <span class="pill">${design.components.length} components</span>
            <button class="small" data-action="toggle-interface-grid">${design.showGrid === false ? "Show grid" : "Hide grid"}</button>
          </div>
        </div>
        <div class="ui-canvas-frame ${design.mode} ${design.showGrid === false ? "no-grid" : ""}">
          <div class="ui-canvas" style="--ui-width:${canvas.width}; --ui-height:${canvas.height};">
            <div class="ui-canvas-bg" style="opacity:${design.showGrid === false ? 0 : 1}"></div>
            ${design.components.filter((component) => component.visible !== false).map((component) => renderUiComponent(component, canvas)).join("")}
          </div>
        </div>
      </section>

      <section class="panel">
          <div class="panel-header">
          <div>
            <div class="panel-title">Layers & inspector</div>
            <div class="quiet">${selected ? escapeHtml(selected.name) : "Select a component"}</div>
          </div>
          ${selected ? `<div class="row-actions"><button class="small" data-action="duplicate-ui-component">Duplicate</button><button class="small danger" data-action="delete-ui-component">Delete</button></div>` : ""}
        </div>
        <div class="panel-body">
          ${selected ? renderUiInspector(selected, selectedIndex) : `<div class="empty-state">Select a canvas component to edit it.</div>`}
          <div class="section-row"><div class="section-title">Component layers</div><span class="quiet">Top renders last</span></div>
          <div class="component-list">
            ${design.components.map(renderUiComponentListItem).join("")}
          </div>
          ${renderComments("interface")}
        </div>
      </section>
    </div>
  `;
}

function renderUiComponent(component, canvas) {
  const style = [
    `left:${(component.x / canvas.width) * 100}%`,
    `top:${(component.y / canvas.height) * 100}%`,
    `width:${(component.width / canvas.width) * 100}%`,
    `height:${(component.height / canvas.height) * 100}%`,
    `opacity:${Number(component.opacity) || 1}`,
  ].join(";");
  const selected = component.id === state.interfaceDesign.selectedComponentId ? "selected" : "";
  return `
    <button class="ui-component ${component.type} ${selected}" style="${style}" data-action="select-ui-component" data-id="${component.id}" title="${escapeAttr(component.name)}. Drag to move; use the corner handle to resize.">
      ${renderUiComponentContent(component)}
      <span class="ui-resize-handle" data-ui-resize="${component.id}" title="Resize"></span>
    </button>
  `;
}

function renderUiComponentContent(component) {
  if (component.type === "slot") return `<span class="slot-dot"></span>`;
  if (component.type === "image") return renderUiImage(component);
  if (component.type === "bar") return `<span class="bar-fill"></span><span>${escapeHtml(component.text || "bar")}</span>`;
  if (component.type === "tooltip") return `<span>${escapeHtml(component.text || "tooltip")}</span>`;
  return `<span>${escapeHtml(component.text || component.name)}</span>`;
}

function renderUiImage(component) {
  if (component.imageSource === "active_texture") {
    return `<span class="ui-image-placeholder">Texture</span>`;
  }
  if (component.imageSource === "blank_panel") {
    return `<span class="ui-image-placeholder">Panel</span>`;
  }
  return `<img src="./assets/pink_logo.png" alt="" />`;
}

function renderUiInspector(component, index) {
  return `
    <div class="field-grid">
      ${selectField("Type", `uiComponent:${index}:type`, component.type, UI_COMPONENT_TYPES.map((type) => [type.value, type.label]))}
      ${textField("Name", `uiComponent:${index}:name`, component.name)}
      ${component.type === "image" ? selectField("Image", `uiComponent:${index}:imageSource`, component.imageSource || "pink_logo", interfaceImageOptions()) : textField(component.type === "bar" ? "Binding" : "Text", `uiComponent:${index}:text`, component.text)}
      ${selectField("Display condition", `uiComponent:${index}:displayCondition`, component.displayCondition, UI_DISPLAY_CONDITIONS)}
      <label>X
        <input type="number" min="0" data-field="uiComponent:${index}:x" value="${Number(component.x) || 0}" />
      </label>
      <label>Y
        <input type="number" min="0" data-field="uiComponent:${index}:y" value="${Number(component.y) || 0}" />
      </label>
      <label>Width
        <input type="number" min="4" data-field="uiComponent:${index}:width" value="${Number(component.width) || 4}" />
      </label>
      <label>Height
        <input type="number" min="4" data-field="uiComponent:${index}:height" value="${Number(component.height) || 4}" />
      </label>
      ${textField("Event hook", `uiComponent:${index}:event`, component.event)}
      ${selectField("Anchor", `uiComponent:${index}:anchor`, component.anchor, [["top_left", "Top left"], ["top_right", "Top right"], ["bottom_left", "Bottom left"], ["bottom_right", "Bottom right"], ["center", "Center"]])}
      <label>Opacity
        <input type="range" min="0.1" max="1" step="0.05" data-field="uiComponent:${index}:opacity" value="${Number(component.opacity) || 1}" />
      </label>
      <label>Visible
        <select data-field="uiComponent:${index}:visible">
          <option value="true" ${component.visible !== false ? "selected" : ""}>Visible</option>
          <option value="false" ${component.visible === false ? "selected" : ""}>Hidden</option>
        </select>
      </label>
    </div>
  `;
}

function renderUiComponentListItem(component) {
  const active = component.id === state.interfaceDesign.selectedComponentId ? "active" : "";
  return `
    <div class="layer-item ${active}">
      <button class="component-list-item ${active}" data-action="select-ui-component" data-id="${component.id}">
        <span>${component.visible === false ? "Hidden / " : ""}${escapeHtml(component.name)}</span>
        <small>${escapeHtml(component.type)} / ${escapeHtml(component.displayCondition)}</small>
      </button>
      <div class="inline-actions">
        <button class="icon small" title="Move layer up" data-action="move-ui-component" data-id="${component.id}" data-direction="-1">Up</button>
        <button class="icon small" title="Move layer down" data-action="move-ui-component" data-id="${component.id}" data-direction="1">Down</button>
      </div>
    </div>
  `;
}

function selectedUiComponent() {
  const components = state.interfaceDesign.components;
  return components.find((component) => component.id === state.interfaceDesign.selectedComponentId) || components[0] || null;
}

function uiCanvasMeta() {
  if (state.interfaceDesign.mode === "overlay") {
    return { width: 320, height: 180, kicker: "Overlay preview" };
  }
  return { width: 176, height: 166, kicker: "Screen preview" };
}

function interfaceImageOptions() {
  return [
    ["pink_logo", "Axoli logo"],
    ["active_texture", `${activeElement().name} texture`],
    ["blank_panel", "Blank panel"],
  ];
}

function renderCodeView() {
  const source = getSource();
  const lineCount = source.split("\n").length;
  return `
    <div class="two-column">
      <section class="panel flush">
        <div class="toolbar">
          <button class="primary" data-action="eject-code">${state.code.ejected ? "Refresh generated code" : "Eject to code"}</button>
          <button data-action="download-java">Download Java</button>
          <span class="pill ${state.code.ejected ? "warn" : "good"}">${state.code.ejected ? "Manual source" : "Generated source"}</span>
        </div>
        <div class="code-wrap">
          <pre class="line-numbers" aria-hidden="true">${Array.from({ length: lineCount }, (_, index) => index + 1).join("\n")}</pre>
          <textarea class="code-editor" spellcheck="false" data-code-editor ${state.code.ejected ? "" : "readonly"}>${escapeHtml(source)}</textarea>
        </div>
      </section>
      <section class="panel">
        <div class="panel-header">
          <div class="panel-title">Java bridge</div>
          <span class="pill">${escapeHtml(javaFilePath())}</span>
        </div>
        <div class="panel-body">
          <div class="diagnostics">${renderDiagnostics().map(renderDiagnostic).join("")}</div>
          ${renderComments("code")}
        </div>
      </section>
    </div>
  `;
}

function renderArtView() {
  return `
    <div class="art-layout">
      <section class="panel">
        <div class="panel-header">
          <div class="panel-title">Tools</div>
          <span class="pill">16 x 16</span>
        </div>
        <div class="panel-body">
          <div class="toolbar">
            ${["brush", "eraser", "eyedropper"].map((tool) => `<button class="tool-button ${activeTool === tool ? "active" : ""}" data-action="set-tool" data-tool="${tool}">${labelize(tool)}</button>`).join("")}
          </div>
          <label>Color
            <input type="color" data-color-input value="${activeColor}" />
          </label>
          <div class="swatches">
            ${state.pixelArt.palette.map((color) => `<button class="swatch ${color === activeColor ? "active" : ""}" style="--swatch:${color}" title="${color}" data-action="set-swatch" data-color="${color}"></button>`).join("")}
          </div>
          <div class="preview-box">
            <canvas id="texture-preview" class="texture-preview" width="16" height="16"></canvas>
            <div>
              <div class="section-title">${escapeHtml(activeElement().name)}</div>
              <div class="quiet">Bound texture: texture-main</div>
            </div>
          </div>
          ${renderComments("art")}
        </div>
      </section>

      <section class="pixel-stage">
        <div id="pixel-board" class="pixel-board" aria-label="Pixel art canvas"></div>
      </section>

      <section class="panel">
        <div class="panel-header">
          <div class="panel-title">Layers</div>
          <button class="small" data-action="add-layer">+ Layer</button>
        </div>
        <div class="panel-body">
          <ul class="layer-list">
            ${state.pixelArt.layers.map(renderLayer).join("")}
          </ul>
          <div class="row-actions">
            <button data-action="clear-layer">Clear layer</button>
            <button data-action="download-png">Download PNG</button>
          </div>
        </div>
      </section>
    </div>
  `;
}

function renderLayer(layer) {
  return `
    <li class="layer-item ${layer.id === state.pixelArt.activeLayerId ? "active" : ""}">
      <button data-action="select-layer" data-id="${layer.id}">${escapeHtml(layer.name)}</button>
      <button class="icon small" title="${layer.visible ? "Hide" : "Show"}" data-action="toggle-layer" data-id="${layer.id}">${layer.visible ? "On" : "Off"}</button>
    </li>
  `;
}

function renderBuildView() {
  const run = runStatusMeta();
  const diagnostics = renderDiagnostics();
  const steps = [
    ["Project model", `${state.elements.length} mod element${state.elements.length === 1 ? "" : "s"} defined`, diagnostics.find((item) => item.title.includes("Mod id"))],
    ["Procedure graph", `${state.procedure.blocks.length} visual block${state.procedure.blocks.length === 1 ? "" : "s"} compile to Java`, diagnostics.find((item) => item.title === "Procedure class")],
    ["GUI and overlay", `${state.interfaceDesign.components.length} component${state.interfaceDesign.components.length === 1 ? "" : "s"} export as interface design`, diagnostics.find((item) => item.title.includes("Interface"))],
    ["Texture canvas", `${state.pixelArt.layers.length} layer${state.pixelArt.layers.length === 1 ? "" : "s"} bound to ${activeElement().name}`, null],
    ["Run target", `${state.testEnvironment.command} in ${state.testEnvironment.gameDir}`, diagnostics.find((item) => item.title === "Run target")],
    ["Dev account", `${state.testEnvironment.accountName} / ${state.testEnvironment.accountMode}`, diagnostics.find((item) => item.title === "Dev account")],
  ];
  const errors = diagnostics.filter((item) => item.level === "error");

  return `
    <div class="build-grid">
      <section class="run-panel">
        <div class="run-panel-header">
          <div>
            <span class="setup-kicker">Minecraft test environment</span>
            <h2>${escapeHtml(run.title)}</h2>
            <p>${escapeHtml(run.detail)}</p>
          </div>
          <span class="run-orb ${run.className}"></span>
        </div>
        <div class="run-controls">
          <button class="primary large" data-action="run-test">Run MC Test</button>
          <button data-action="download-gradle-project">Gradle project</button>
          <button data-action="download-run-plan">Run plan</button>
          <button data-action="download-java">Java</button>
          <button data-action="download-png">Texture</button>
        </div>
        <div class="run-command">
          <span>Command</span>
          <code>${escapeHtml(state.testEnvironment.command)}</code>
        </div>
        <div class="run-settings field-grid">
          ${memoryField("Memory", "testEnvironment:memoryMb", state.testEnvironment.memoryMb)}
          ${textField("Test folder", "testEnvironment:gameDir", state.testEnvironment.gameDir)}
          ${textField("Project folder", "testEnvironment:projectDir", state.testEnvironment.projectDir)}
          ${textField("Command", "testEnvironment:command", state.testEnvironment.command)}
          ${textField("Dev account name", "testEnvironment:accountName", state.testEnvironment.accountName)}
          ${textField("Dev account UUID", "testEnvironment:accountUuid", state.testEnvironment.accountUuid)}
          ${selectField("Account mode", "testEnvironment:accountMode", state.testEnvironment.accountMode, [["offline-dev", "Offline dev account"], ["online", "Online account hook"]])}
        </div>
        <div class="run-log" aria-label="Run log">
          ${state.testEnvironment.log.map((line) => `<div>${escapeHtml(line)}</div>`).join("")}
        </div>
      </section>

      <section class="panel">
        <div class="panel-header">
          <div class="panel-title">Readiness</div>
          <span class="pill ${errors.length ? "warn" : "good"}">${errors.length ? `${errors.length} fix${errors.length === 1 ? "" : "es"} needed` : "Ready to run"}</span>
        </div>
        <div class="panel-body">
          ${steps.map(([title, detail, diagnostic]) => `
            <div class="build-step">
              <span class="step-state">${diagnostic?.level === "error" ? "!" : diagnostic?.level === "warn" ? "~" : "OK"}</span>
              <div>
                <div class="section-title">${escapeHtml(title)}</div>
                <div class="quiet">${escapeHtml(detail)}</div>
              </div>
            </div>
          `).join("")}
          <div class="diagnostics">${renderDiagnostics().map(renderDiagnostic).join("")}</div>
        </div>
      </section>

      <section class="panel">
        <div class="panel-header">
          <div class="panel-title">Checkpoints</div>
          <button class="small" data-action="checkpoint">Checkpoint</button>
        </div>
        <div class="panel-body">
          <ul class="checkpoint-list">
            ${state.checkpoints.length ? state.checkpoints.map(renderCheckpoint).join("") : `<li class="quiet">No checkpoints yet</li>`}
          </ul>
        </div>
      </section>
    </div>
  `;
}

function renderCheckpoint(checkpoint) {
  return `
    <li class="checkpoint-item">
      <div class="section-title">${escapeHtml(checkpoint.name)}</div>
      <div class="quiet">${formatDate(checkpoint.createdAt)}</div>
      <div class="row-actions">
        <button class="small" data-action="restore-checkpoint" data-id="${checkpoint.id}">Restore</button>
      </div>
    </li>
  `;
}

function renderComments(target) {
  const comments = state.comments.filter((comment) => comment.target === target);
  return `
    <div class="panel flush">
      <div class="panel-header">
        <div class="panel-title">Comments</div>
      </div>
      <div class="panel-body">
        <ul class="comment-list">
          ${comments.length ? comments.map(renderComment).join("") : `<li class="quiet">No comments pinned here</li>`}
        </ul>
        <label>Add comment
          <textarea rows="3" data-comment-draft="${target}"></textarea>
        </label>
        <button data-action="add-comment" data-target="${target}">Add comment</button>
      </div>
    </div>
  `;
}

function renderComment(comment) {
  return `
    <li class="comment-item">
      <div>${escapeHtml(comment.text)}</div>
      <div class="quiet">${escapeHtml(comment.author)} / ${formatRelative(comment.createdAt)}</div>
    </li>
  `;
}

function renderDiagnostic(item) {
  return `
    <div class="diagnostic ${item.level}">
      <div class="section-title">${escapeHtml(item.title)}</div>
      <div class="diagnostic-meta">${escapeHtml(item.detail)}</div>
    </div>
  `;
}

function renderDiagnostics() {
  const diagnostics = [];
  const modIdOk = /^[a-z][a-z0-9_]*$/.test(state.modId);
  const registryOk = state.elements.every((element) => /^[a-z][a-z0-9_]*$/.test(element.registryName));
  const source = getSource();
  const interfaceRegistryOk = /^[a-z][a-z0-9_]*$/.test(state.interfaceDesign.registryName);
  const interfaceCanvas = uiCanvasMeta();
  const componentsInBounds = state.interfaceDesign.components.every((component) => (
    Number(component.x) >= 0
    && Number(component.y) >= 0
    && Number(component.x) + Number(component.width) <= interfaceCanvas.width
    && Number(component.y) + Number(component.height) <= interfaceCanvas.height
  ));

  diagnostics.push({
    level: modIdOk ? "ok" : "error",
    title: modIdOk ? "Mod id is valid" : "Mod id needs attention",
    detail: "Use lowercase letters, numbers, and underscores.",
  });
  diagnostics.push({
    level: registryOk ? "ok" : "error",
    title: registryOk ? "Registry names are valid" : "Registry names need attention",
    detail: "NeoForge registry paths must be lowercase and stable.",
  });
  diagnostics.push({
    level: interfaceRegistryOk ? "ok" : "error",
    title: interfaceRegistryOk ? "Interface id is valid" : "Interface id needs attention",
    detail: "GUI and overlay resource ids use lowercase letters, numbers, and underscores.",
  });
  diagnostics.push({
    level: componentsInBounds ? "ok" : "warn",
    title: componentsInBounds ? "Interface layout fits" : "Interface layout spills out",
    detail: `${state.interfaceDesign.components.length} component${state.interfaceDesign.components.length === 1 ? "" : "s"} checked against the ${interfaceCanvas.width} x ${interfaceCanvas.height} preview.`,
  });
  diagnostics.push({
    level: source.includes(`class ${state.procedure.name}`) ? "ok" : "warn",
    title: "Procedure class",
    detail: source.includes(`class ${state.procedure.name}`) ? "Class name matches the visual procedure." : "Manual code no longer matches the procedure name.",
  });
  diagnostics.push({
    level: bracesBalanced(source) ? "ok" : "error",
    title: "Brace balance",
    detail: bracesBalanced(source) ? "Generated source is structurally balanced." : "There is an unmatched brace in the source.",
  });

  const commandOk = Boolean(String(state.testEnvironment.command || "").trim());
  diagnostics.push({
    level: commandOk ? "ok" : "error",
    title: "Run target",
    detail: commandOk ? `The desktop runner will launch ${state.testEnvironment.command}.` : "Choose a Gradle run command before launching the client.",
  });

  const accountOk = /^[A-Za-z0-9_]{3,16}$/.test(state.testEnvironment.accountName || "")
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(state.testEnvironment.accountUuid || "");
  diagnostics.push({
    level: accountOk ? "ok" : "error",
    title: "Dev account",
    detail: accountOk ? `${state.testEnvironment.accountName} is ready for the local dev profile.` : "Use a 3-16 character name and a valid UUID for the dev profile.",
  });

  return diagnostics;
}

function textField(label, field, value) {
  return `<label>${escapeHtml(label)}<input data-field="${field}" value="${escapeAttr(value)}" /></label>`;
}

function selectField(label, field, value, options) {
  return `
    <label>${escapeHtml(label)}
      <select data-field="${field}">
        ${options.map(([optionValue, optionLabel]) => `<option value="${escapeAttr(optionValue)}" ${optionValue === value ? "selected" : ""}>${escapeHtml(optionLabel)}</option>`).join("")}
      </select>
    </label>
  `;
}

function memoryField(label, field, value) {
  const memory = clampMemory(value);
  return `
    <label>${escapeHtml(label)}
      <div class="memory-picker">
        <input type="range" min="${MIN_MEMORY_MB}" max="${MAX_MEMORY_MB}" step="${MEMORY_STEP_MB}" value="${memory}" data-field="${field}" data-memory-slider />
        <div class="memory-scale">
          <span>Min ${formatMemory(MIN_MEMORY_MB)}</span>
          <strong data-memory-output>${formatMemory(memory)}</strong>
          <span>Max ${formatMemory(MAX_MEMORY_MB)}</span>
        </div>
      </div>
    </label>
  `;
}

function bindEvents() {
  const setupForm = app.querySelector("[data-setup-form]");
  if (setupForm) {
    setupForm.addEventListener("submit", (event) => event.preventDefault());
  }

  app.querySelectorAll("[data-action]").forEach((node) => {
    node.addEventListener("click", handleAction);
  });

  app.querySelectorAll("[data-field]").forEach((node) => {
    node.addEventListener("input", handleField);
    node.addEventListener("change", handleField);
  });

  app.querySelectorAll("[data-memory-slider]").forEach((node) => {
    node.addEventListener("input", updateMemorySliderLabel);
  });

  const colorInput = app.querySelector("[data-color-input]");
  if (colorInput) {
    colorInput.addEventListener("input", (event) => {
      activeColor = event.target.value;
      render();
    });
  }

  const codeEditor = app.querySelector("[data-code-editor]");
  if (codeEditor) {
    codeEditor.addEventListener("input", (event) => {
      state.code.manualSource = event.target.value;
      saveProject();
      syncLineNumbers();
    });
  }

  const blockSearchInput = app.querySelector("[data-block-search]");
  if (blockSearchInput) {
    blockSearchInput.addEventListener("input", (event) => {
      blockSearch = event.target.value;
      render();
      requestAnimationFrame(() => {
        const nextInput = app.querySelector("[data-block-search]");
        if (nextInput) {
          nextInput.focus();
          nextInput.setSelectionRange(blockSearch.length, blockSearch.length);
        }
      });
    });
  }

  bindProcedureDragEvents();
  bindInterfaceCanvasEvents();

  if (!window.__axoliShortcutsBound) {
    window.__axoliShortcutsBound = true;
    window.addEventListener("keydown", (event) => {
      if (!(event.ctrlKey || event.metaKey) || !state) return;
      if (event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) redoEdit();
        else undoEdit();
        render();
      }
      if (event.key.toLowerCase() === "y") {
        event.preventDefault();
        redoEdit();
        render();
      }
    });
  }
}

function updateMemorySliderLabel(event) {
  const output = event.target.closest(".memory-picker")?.querySelector("[data-memory-output]");
  if (output) output.textContent = formatMemory(event.target.value);
}

function bindProcedureDragEvents() {
  app.querySelectorAll(".block-add[draggable='true']").forEach((node) => {
    node.addEventListener("dragstart", (event) => {
      procedureDragId = `palette:${node.dataset.opcode}`;
      event.dataTransfer.effectAllowed = "copy";
      event.dataTransfer.setData("text/plain", procedureDragId);
    });
  });

  app.querySelectorAll("[data-procedure-block-id]").forEach((node) => {
    node.addEventListener("dragstart", (event) => {
      procedureDragId = node.dataset.procedureBlockId;
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", procedureDragId);
      node.classList.add("dragging");
    });
    node.addEventListener("dragend", () => {
      procedureDragId = "";
      node.classList.remove("dragging");
      app.querySelectorAll(".procedure-drop-target").forEach((item) => item.classList.remove("procedure-drop-target"));
    });
    node.addEventListener("dragover", (event) => {
      event.preventDefault();
      node.classList.add("procedure-drop-target");
    });
    node.addEventListener("dragleave", () => node.classList.remove("procedure-drop-target"));
    node.addEventListener("drop", (event) => {
      event.preventDefault();
      const sourceId = event.dataTransfer.getData("text/plain") || procedureDragId;
      if (sourceId.startsWith("palette:")) addProcedureBlock(sourceId.slice("palette:".length), node.dataset.procedureBlockId);
      else reorderBlock(sourceId, node.dataset.procedureBlockId);
    });
  });

  const stack = app.querySelector(".procedure-stack");
  if (stack) {
    stack.addEventListener("dragover", (event) => event.preventDefault());
    stack.addEventListener("drop", (event) => {
      event.preventDefault();
      const sourceId = event.dataTransfer.getData("text/plain") || procedureDragId;
      if (sourceId.startsWith("palette:")) addProcedureBlock(sourceId.slice("palette:".length));
    });
  }
}

function bindInterfaceCanvasEvents() {
  app.querySelectorAll(".ui-component").forEach((node) => {
    node.addEventListener("pointerdown", (event) => {
      const id = node.dataset.id;
      if (!id) return;
      if (event.target.closest("[data-ui-resize]")) {
        beginUiPointer(event, id, "resize");
      } else {
        beginUiPointer(event, id, "move");
      }
    });
  });
}

function beginUiPointer(event, id, mode) {
  if (event.button !== 0) return;
  const component = state.interfaceDesign.components.find((item) => item.id === id);
  const canvasNode = app.querySelector(".ui-canvas");
  const componentNode = event.currentTarget;
  if (!component || !canvasNode || !componentNode) return;

  event.preventDefault();
  event.stopPropagation();
  recordHistory(mode === "resize" ? "Resize interface component" : "Move interface component");
  state.interfaceDesign.selectedComponentId = id;
  const canvasRect = canvasNode.getBoundingClientRect();
  uiPointerState = {
    mode,
    id,
    componentNode,
    canvasRect,
    startX: event.clientX,
    startY: event.clientY,
    original: {
      x: Number(component.x) || 0,
      y: Number(component.y) || 0,
      width: Number(component.width) || 4,
      height: Number(component.height) || 4,
    },
  };

  componentNode.setPointerCapture(event.pointerId);
  componentNode.classList.add(mode === "resize" ? "resizing" : "moving");
  componentNode.addEventListener("pointermove", updateUiPointer);
  componentNode.addEventListener("pointerup", endUiPointer, { once: true });
  componentNode.addEventListener("pointercancel", endUiPointer, { once: true });
}

function updateUiPointer(event) {
  if (!uiPointerState) return;
  const component = state.interfaceDesign.components.find((item) => item.id === uiPointerState.id);
  if (!component) return;
  const canvas = uiCanvasMeta();
  const dx = ((event.clientX - uiPointerState.startX) / uiPointerState.canvasRect.width) * canvas.width;
  const dy = ((event.clientY - uiPointerState.startY) / uiPointerState.canvasRect.height) * canvas.height;

  if (uiPointerState.mode === "resize") {
    component.width = clampNumber(Math.round(uiPointerState.original.width + dx), 4, canvas.width - component.x);
    component.height = clampNumber(Math.round(uiPointerState.original.height + dy), 4, canvas.height - component.y);
  } else {
    component.x = clampNumber(Math.round(uiPointerState.original.x + dx), 0, canvas.width - component.width);
    component.y = clampNumber(Math.round(uiPointerState.original.y + dy), 0, canvas.height - component.height);
  }

  updateUiComponentElement(component, canvas);
  updateUiInspectorInputs(component);
}

function endUiPointer(event) {
  if (!uiPointerState) return;
  try {
    uiPointerState.componentNode.releasePointerCapture(event.pointerId);
  } catch {
    // Ignore capture release races from cancelled pointer events.
  }
  uiPointerState.componentNode.classList.remove("moving", "resizing");
  uiPointerState.componentNode.removeEventListener("pointermove", updateUiPointer);
  saveProject();
  render();
  uiPointerState = null;
}

function updateUiComponentElement(component, canvas) {
  const node = uiPointerState?.componentNode;
  if (!node) return;
  node.style.left = `${(component.x / canvas.width) * 100}%`;
  node.style.top = `${(component.y / canvas.height) * 100}%`;
  node.style.width = `${(component.width / canvas.width) * 100}%`;
  node.style.height = `${(component.height / canvas.height) * 100}%`;
}

function updateUiInspectorInputs(component) {
  const index = state.interfaceDesign.components.findIndex((item) => item.id === component.id);
  if (index < 0) return;
  for (const key of ["x", "y", "width", "height"]) {
    const input = app.querySelector(`[data-field="uiComponent:${index}:${key}"]`);
    if (input) input.value = component[key];
  }
}

function handleAction(event) {
  event.preventDefault();
  const actionNode = event.target.closest("[data-action]");
  if (!actionNode) return;
  const action = actionNode.dataset.action;

  if (["add-block", "remove-block", "move-block", "nest-block", "outdent-block", "clear-blocks", "add-variable", "delete-variable", "add-ui-component", "delete-ui-component", "duplicate-ui-component", "move-ui-component", "set-interface-mode", "toggle-interface-grid", "add-element", "add-element-type", "delete-element", "set-tool", "set-swatch", "add-layer", "select-layer", "toggle-layer", "clear-layer", "add-comment", "checkpoint", "restore-checkpoint", "eject-code"].includes(action)) {
    recordHistory(labelize(action));
  }

  if (action === "create-workspace") {
    createWorkspaceFromForm();
    return;
  }
  if (action === "import-project") {
    importInput.click();
    return;
  }
  if (action === "new-workspace") {
    if (window.confirm("Close this workspace and start a new one? Export first if you need a copy.")) {
      localStorage.removeItem(STORAGE_KEY);
      state = null;
      setupError = "";
      activeView = "procedure";
      render();
    }
    return;
  }
  if (action === "run-test") {
    runTestEnvironment();
    return;
  }
  if (action === "undo") {
    undoEdit();
    render();
    return;
  }
  if (action === "redo") {
    redoEdit();
    render();
    return;
  }
  if (action === "download-run-plan") {
    downloadText(`${state.modId}-run-plan.txt`, buildRunPlan());
    return;
  }
  if (action === "download-gradle-project") {
    downloadGradleProject();
    return;
  }

  if (action === "set-view") activeView = actionNode.dataset.view;
  if (action === "set-block-category") activeBlockCategory = actionNode.dataset.category || "all";
  if (action === "select-element") {
    state.activeElementId = actionNode.dataset.id;
    openElementEditor(activeElement());
  }
  if (action === "add-element") addElement("item");
  if (action === "add-element-type") addElement(actionNode.dataset.type);
  if (action === "open-element-editor") openElementEditor();
  if (action === "delete-element") deleteElement();
  if (action === "add-block") addProcedureBlock(actionNode.dataset.opcode);
  if (action === "remove-block") removeBlock(actionNode.dataset.id);
  if (action === "move-block") moveBlock(actionNode.dataset.id, Number(actionNode.dataset.direction));
  if (action === "clear-blocks") state.procedure.blocks = [];
  if (action === "select-block") state.procedure.selectedBlockId = actionNode.dataset.id === "trigger" ? "" : actionNode.dataset.id;
  if (action === "set-procedure-inspector") procedureInspectorTab = actionNode.dataset.tab || "block";
  if (action === "nest-block") nestBlock(actionNode.dataset.id);
  if (action === "outdent-block") outdentBlock(actionNode.dataset.id);
  if (action === "add-variable") addVariable();
  if (action === "delete-variable") deleteVariable(actionNode.dataset.index);
  if (action === "eject-code") ejectCode();
  if (action === "download-java") downloadText(`${state.procedure.name}.java`, getSource());
  if (action === "export-project") exportProject();
  if (action === "checkpoint") createCheckpoint();
  if (action === "restore-checkpoint") restoreCheckpoint(actionNode.dataset.id);
  if (action === "set-tool") activeTool = actionNode.dataset.tool;
  if (action === "set-swatch") activeColor = actionNode.dataset.color;
  if (action === "add-layer") addLayer();
  if (action === "select-layer") state.pixelArt.activeLayerId = actionNode.dataset.id;
  if (action === "toggle-layer") toggleLayer(actionNode.dataset.id);
  if (action === "clear-layer") clearLayer();
  if (action === "download-png") downloadPng();
  if (action === "add-comment") addComment(actionNode.dataset.target);
  if (action === "set-interface-mode") setInterfaceMode(actionNode.dataset.mode);
  if (action === "add-ui-component") addUiComponent(actionNode.dataset.type);
  if (action === "select-ui-component") state.interfaceDesign.selectedComponentId = actionNode.dataset.id;
  if (action === "delete-ui-component") deleteUiComponent();
  if (action === "duplicate-ui-component") duplicateUiComponent();
  if (action === "move-ui-component") moveUiComponent(actionNode.dataset.id, Number(actionNode.dataset.direction));
  if (action === "toggle-interface-grid") state.interfaceDesign.showGrid = state.interfaceDesign.showGrid === false;

  saveProject();
  render();
}

function handleField(event) {
  const field = event.target.dataset.field;
  const value = event.target.type === "number" ? Number(event.target.value) : event.target.value;
  if (field && event.target.dataset.blockSearch !== "true") recordHistory(`Edit ${field.split(":")[0] || field}`);

  if (field.includes(":")) {
    const [scope, id, key] = field.split(":");
    if (scope === "element") {
      activeElement()[id] = value;
      if (id === "type") openElementEditor(activeElement());
      if (id === "name" || id === "registryName") syncElementEditorState(activeElement());
      note(`Updated ${id} on ${activeElement().name}`);
    }
    if (scope === "procedure") {
      state.procedure[id] = value;
      note(`Updated procedure ${id}`);
    }
    if (scope === "block") {
      state.procedure.blocks[Number(id)].fields[key] = value;
    }
    if (scope === "testEnvironment") {
      state.testEnvironment[id] = id === "memoryMb"
        ? clampMemory(value)
        : id === "accountName"
          ? sanitizePlayerName(value)
          : id === "accountMode"
            ? (value === "online" ? "online" : "offline-dev")
            : value;
      if (id === "gameDir" || id === "projectDir") {
        state.testEnvironment[id] = sanitizeRelativePath(state.testEnvironment[id]);
      }
      note(`Updated test ${id}`);
    }
    if (scope === "interfaceDesign") {
      state.interfaceDesign[id] = id === "renderPriority" ? Math.max(0, Number(value) || 0) : value;
      if (id === "name") state.interfaceDesign.name = sanitizeClassName(value);
      if (id === "registryName") state.interfaceDesign.registryName = sanitizeRegistryName(value);
    }
    if (scope === "uiComponent") {
      const component = state.interfaceDesign.components[Number(id)];
      if (component) {
        const numericKeys = new Set(["x", "y", "width", "height"]);
        component[key] = numericKeys.has(key)
          ? Math.max(key === "width" || key === "height" ? 4 : 0, Number(value) || 0)
          : key === "opacity"
            ? clampNumber(value, 0.1, 1)
            : key === "visible"
              ? value !== "false"
              : value;
        if (key === "type") resizeUiComponentForType(component);
      }
    }
    if (scope === "variable") {
      const variable = state.variables[Number(id)];
      if (variable) {
        const previousName = variable.name;
        variable[key] = key === "name" ? sanitizeJavaIdentifier(value) : value;
        if (key === "name") {
          state.procedure.blocks.forEach((block) => {
            if (block.fields?.variable === previousName) block.fields.variable = variable.name;
          });
        }
        if (key === "type") variable.initialValue = defaultVariableValue(value);
      }
    }
  } else {
    state[field] = value;
  }

  saveProject();
  if (activeView !== "code") render();
}

function createWorkspaceFromForm() {
  const fields = Object.fromEntries(
    [...app.querySelectorAll("[data-create-field]")].map((input) => [input.dataset.createField, input.value.trim()]),
  );
  const projectName = fields.name;
  const modId = fields.modId || slugify(projectName);
  const firstElementName = fields.firstElementName || "First Item";

  if (!projectName) {
    setupError = "Project name is required.";
    render();
    return;
  }
  if (!/^[a-z][a-z0-9_]*$/.test(modId)) {
    setupError = "Mod id must use lowercase letters, numbers, and underscores.";
    render();
    return;
  }

  const packageName = fields.packageName || `com.example.${modId.replaceAll("_", "")}`;
  if (!/^[a-z_][a-z0-9_]*(\.[a-z_][a-z0-9_]*)+$/.test(packageName)) {
    setupError = "Base package must look like com.name.modid.";
    render();
    return;
  }

  setupError = "";
  state = createWorkspace({
    name: projectName,
    modId,
    packageName,
    loader: fields.loader || "NeoForge",
    minecraftVersion: fields.minecraftVersion || "1.21.1",
    neoForgeVersion: fields.neoForgeVersion || "21.1.x",
    firstElementType: fields.firstElementType || "item",
    firstElementName,
    firstElementRegistry: slugify(firstElementName),
    gameDir: sanitizeRelativePath(fields.gameDir || "run/client"),
    memoryMb: clampMemory(fields.memoryMb),
    accountName: sanitizePlayerName(fields.accountName || "DevPlayer"),
    accountUuid: fields.accountUuid || "8667ba71-b85a-4004-afb4-3e7c7b8c3d16",
  });
  activeColor = state.pixelArt.palette[6];
  activeView = elementTypeMeta(state.elements[0].type).editor;
  resetHistory();
  saveProject();
  render();
}

function addElement(type = "item") {
  const meta = elementTypeMeta(type);
  const nextNumber = state.elements.length + 1;
  const baseName = `New ${meta.label} ${nextNumber}`;
  const element = {
    id: uid("element"),
    type: meta.value,
    name: baseName,
    registryName: sanitizeRegistryName(baseName),
    textureId: "texture-main",
  };
  state.elements.push(element);
  state.activeElementId = element.id;
  syncElementEditorState(element);
  activeView = meta.editor;
  note(`Added ${element.name}`);
}

function deleteElement() {
  if (state.elements.length === 1) return;
  const deleting = activeElement();
  state.elements = state.elements.filter((element) => element.id !== deleting.id);
  state.activeElementId = state.elements[0].id;
  syncElementEditorState(activeElement());
  activeView = elementTypeMeta(activeElement().type).editor;
  note(`Deleted ${deleting.name}`);
}

function addVariable() {
  const nextNumber = state.variables.length + 1;
  const variable = makeVariable({
    name: `variable_${nextNumber}`,
    type: "number",
    scope: "LOCAL",
    initialValue: "0",
  });
  state.variables.push(variable);
  note(`Added variable ${variable.name}`);
}

function addProcedureBlock(opcode, beforeId = "") {
  const block = cloneBlock(opcode);
  if (!block) return;
  const targetIndex = beforeId ? state.procedure.blocks.findIndex((candidate) => candidate.id === beforeId) : -1;
  if (targetIndex < 0) state.procedure.blocks.push(block);
  else state.procedure.blocks.splice(targetIndex, 0, block);
  const previous = state.procedure.blocks[Math.max(0, (targetIndex < 0 ? state.procedure.blocks.length - 1 : targetIndex) - 1)];
  if (previous && previous.id !== block.id && previous.type === "condition") block.parentId = previous.id;
  state.procedure.selectedBlockId = block.id;
  note(`Added ${block.title} to the procedure flow`);
}

function deleteVariable(index) {
  const variable = state.variables[Number(index)];
  if (!variable) return;
  state.variables.splice(Number(index), 1);
  note(`Deleted variable ${variable.name}`);
}

function openElementEditor(element = activeElement()) {
  syncElementEditorState(element);
  activeView = elementTypeMeta(element.type).editor;
}

function syncElementEditorState(element) {
  if (!element) return;
  if (element.type === "procedure") {
    state.procedure.name = sanitizeClassName(`${element.name}Procedure`);
  }
  if (element.type === "gui" || element.type === "overlay") {
    state.interfaceDesign.mode = element.type === "overlay" ? "overlay" : "gui";
    state.interfaceDesign.target = element.type === "overlay" ? "hud" : "gui";
    state.interfaceDesign.name = sanitizeClassName(`${element.name}Interface`);
    state.interfaceDesign.registryName = sanitizeRegistryName(element.registryName);
  }
}

function removeBlock(id) {
  const removed = state.procedure.blocks.find((block) => block.id === id);
  state.procedure.blocks = state.procedure.blocks.filter((block) => block.id !== id);
  state.procedure.blocks.forEach((block) => {
    if (block.parentId === id) block.parentId = removed?.parentId || null;
  });
  if (state.procedure.selectedBlockId === id) state.procedure.selectedBlockId = state.procedure.blocks[0]?.id || "";
  if (removed) note(`Removed ${removed.title}`);
}

function moveBlock(id, direction) {
  const index = state.procedure.blocks.findIndex((block) => block.id === id);
  const nextIndex = index + direction;
  if (index < 0 || nextIndex < 0 || nextIndex >= state.procedure.blocks.length) return;
  const [block] = state.procedure.blocks.splice(index, 1);
  state.procedure.blocks.splice(nextIndex, 0, block);
  note(`Moved ${block.title}`);
}

function nestBlock(id) {
  const index = state.procedure.blocks.findIndex((block) => block.id === id);
  if (index <= 0) return;
  const block = state.procedure.blocks[index];
  const previous = state.procedure.blocks[index - 1];
  if (!previous || previous.id === block.id) return;
  block.parentId = previous.id;
  note(`Nested ${block.title} under ${previous.title}`);
}

function outdentBlock(id) {
  const block = state.procedure.blocks.find((candidate) => candidate.id === id);
  if (!block?.parentId) return;
  const parent = state.procedure.blocks.find((candidate) => candidate.id === block.parentId);
  block.parentId = parent?.parentId || null;
  note(`Moved ${block.title} up one nesting level`);
}

function reorderBlock(sourceId, targetId) {
  if (!sourceId || !targetId || sourceId === targetId) return;
  const sourceIndex = state.procedure.blocks.findIndex((block) => block.id === sourceId);
  const targetIndex = state.procedure.blocks.findIndex((block) => block.id === targetId);
  if (sourceIndex < 0 || targetIndex < 0) return;
  const [block] = state.procedure.blocks.splice(sourceIndex, 1);
  state.procedure.blocks.splice(targetIndex, 0, block);
  state.procedure.selectedBlockId = block.id;
  note(`Moved ${block.title}`);
  saveProject();
  render();
}

function ejectCode() {
  state.code.ejected = true;
  state.code.manualSource = generateJava();
  note("Ejected visual procedure to Java");
}

function addLayer() {
  const layer = makeLayer(uid("layer"), `Layer ${state.pixelArt.layers.length + 1}`);
  state.pixelArt.layers.push(layer);
  state.pixelArt.activeLayerId = layer.id;
  note(`Added ${layer.name}`);
}

function toggleLayer(id) {
  const layer = state.pixelArt.layers.find((candidate) => candidate.id === id);
  if (layer) layer.visible = !layer.visible;
}

function clearLayer() {
  const layer = activeLayer();
  if (!layer) return;
  layer.pixels = {};
  note(`Cleared ${layer.name}`);
}

function addComment(target) {
  const input = app.querySelector(`[data-comment-draft="${target}"]`);
  const text = input?.value.trim();
  if (!text) return;

  state.comments.unshift({
    id: uid("comment"),
    target,
    author: "You",
    text,
    createdAt: new Date().toISOString(),
  });
  note(`Commented on ${target}`);
}

function setInterfaceMode(mode) {
  if (!["gui", "overlay"].includes(mode)) return;
  state.interfaceDesign.mode = mode;
  state.interfaceDesign.target = mode === "overlay" ? "hud" : "gui";
  note(`Switched interface designer to ${mode}`);
}

function addUiComponent(type) {
  const count = state.interfaceDesign.components.length + 1;
  const component = makeUiComponent({
    type,
    name: `${sanitizeClassName(labelize(type))}${count}`,
    x: state.interfaceDesign.mode === "overlay" ? 24 + count * 6 : 12 + count * 4,
    y: state.interfaceDesign.mode === "overlay" ? 24 + count * 5 : 18 + count * 6,
  });
  state.interfaceDesign.components.push(component);
  state.interfaceDesign.selectedComponentId = component.id;
  note(`Added ${component.name} to ${state.interfaceDesign.mode}`);
}

function duplicateUiComponent() {
  const selected = selectedUiComponent();
  if (!selected) return;
  const copy = makeUiComponent({
    ...selected,
    id: uid("ui"),
    name: `${selected.name}Copy`,
    x: Number(selected.x) + 8,
    y: Number(selected.y) + 8,
  });
  state.interfaceDesign.components.push(copy);
  state.interfaceDesign.selectedComponentId = copy.id;
  note(`Duplicated ${selected.name}`);
}

function moveUiComponent(id, direction) {
  const components = state.interfaceDesign.components;
  const index = components.findIndex((component) => component.id === id);
  const nextIndex = index + direction;
  if (index < 0 || nextIndex < 0 || nextIndex >= components.length) return;
  const [component] = components.splice(index, 1);
  components.splice(nextIndex, 0, component);
  state.interfaceDesign.selectedComponentId = id;
  note(`Moved ${component.name} layer`);
}

function deleteUiComponent() {
  const selected = selectedUiComponent();
  if (!selected) return;
  state.interfaceDesign.components = state.interfaceDesign.components.filter((component) => component.id !== selected.id);
  state.interfaceDesign.selectedComponentId = state.interfaceDesign.components[0]?.id || "";
  note(`Removed ${selected.name}`);
}

function resizeUiComponentForType(component) {
  const meta = UI_COMPONENT_TYPES.find((type) => type.value === component.type);
  if (!meta) return;
  component.width = meta.width;
  component.height = meta.height;
  if (!component.text) component.text = meta.text;
}

function createCheckpoint() {
  const snapshot = JSON.stringify({
    ...state,
    checkpoints: [],
    activity: [],
  });
  state.checkpoints.unshift({
    id: uid("checkpoint"),
    name: `${state.name} checkpoint ${state.checkpoints.length + 1}`,
    createdAt: new Date().toISOString(),
    snapshot,
  });
  state.checkpoints = state.checkpoints.slice(0, 10);
  note("Created checkpoint");
}

function restoreCheckpoint(id) {
  const checkpoint = state.checkpoints.find((item) => item.id === id);
  if (!checkpoint) return;

  const restored = JSON.parse(checkpoint.snapshot);
  state = migrateProject({
    ...restored,
    checkpoints: state.checkpoints,
    activity: state.activity,
  });
  note(`Restored ${checkpoint.name}`);
}

function exportProject() {
  downloadText(`${state.modId || "axoli-project"}.json`, JSON.stringify(state, null, 2));
}

async function runTestEnvironment() {
  const errors = renderDiagnostics().filter((item) => item.level === "error");
  if (errors.length) {
    state.testEnvironment.status = "failed";
    state.testEnvironment.lastRunAt = new Date().toISOString();
    state.testEnvironment.log = [
      `Launch blocked: ${errors.length} readiness issue${errors.length === 1 ? "" : "s"}.`,
      ...errors.map((error) => `${error.title}: ${error.detail}`),
    ];
    activeView = "build";
    saveProject();
    render();
    return;
  }

  state.testEnvironment.status = "launching";
  state.testEnvironment.lastRunAt = new Date().toISOString();
  state.testEnvironment.log = [
    `Preparing ${state.loader} client for ${state.name}.`,
    `Generated ${javaFilePath()}.`,
    `Packed ${state.interfaceDesign.components.length} GUI/overlay component definitions.`,
    `Wrote texture ${activeElement().registryName}.png to the launch plan.`,
    `Memory: ${Number(state.testEnvironment.memoryMb) || 4096} MB.`,
    `Test folder: ${state.testEnvironment.gameDir}.`,
    `Command: ${state.testEnvironment.command}`,
    "First launch can take a few minutes while Gradle and Minecraft libraries are downloaded.",
  ];
  activeView = "build";
  saveProject();
  render();

  const tauriInvoke = window.__TAURI__?.core?.invoke || window.__TAURI__?.invoke;
  if (tauriInvoke) {
    try {
      const generatedFiles = await buildGradleProjectFiles();
      const launchResult = await tauriInvoke("run_minecraft_client", {
        project: {
          name: state.name,
          modId: state.modId,
          packageName: state.packageName,
          loader: state.loader,
          minecraftVersion: state.minecraftVersion,
          neoForgeVersion: state.neoForgeVersion,
          command: state.testEnvironment.command,
          gameDir: state.testEnvironment.gameDir,
          memoryMb: Number(state.testEnvironment.memoryMb) || 4096,
          projectDir: state.testEnvironment.projectDir,
          accountName: state.testEnvironment.accountName,
          accountUuid: state.testEnvironment.accountUuid,
          accountMode: state.testEnvironment.accountMode,
          files: generatedFiles.map((file) => ({
            path: file.path,
            bytes: Array.from(file.bytes),
          })),
        },
      });
      state.testEnvironment.status = "running";
      state.testEnvironment.log.unshift(
        `Started dev account ${launchResult?.username || state.testEnvironment.accountName} (PID ${launchResult?.pid || "pending"}).`,
        `Wrote ${generatedFiles.length} Gradle wrapper/project files and launched the Minecraft dev client.`,
      );
      startRunStatePolling(tauriInvoke);
    } catch (error) {
      state.testEnvironment.status = "failed";
      state.testEnvironment.log.unshift(`Desktop runner failed: ${error?.message || error}`);
    }
  } else {
    window.setTimeout(() => {
      if (!state) return;
      state.testEnvironment.status = "ready";
      state.testEnvironment.log.unshift("Desktop runner not connected. Launch plan is ready for Tauri.");
      saveProject();
      render();
    }, 500);
    return;
  }

  saveProject();
  render();
}

function startRunStatePolling(tauriInvoke) {
  if (runStatePoller) window.clearInterval(runStatePoller);
  const refresh = async () => {
    if (!state || !tauriInvoke) return;
    try {
      const snapshot = await tauriInvoke("read_run_state", { projectDir: state.testEnvironment.projectDir });
      const parsed = snapshot?.statusJson ? JSON.parse(snapshot.statusJson) : null;
      const status = parsed?.status;
      if (status === "starting") state.testEnvironment.status = "launching";
      if (status === "running") state.testEnvironment.status = "running";
      if (status === "client_ready") state.testEnvironment.status = "client_ready";
      if (status === "completed") state.testEnvironment.status = "ready";
      if (status === "failed") state.testEnvironment.status = "failed";
      if (snapshot?.log) {
        state.testEnvironment.log = snapshot.log.trim().split(/\r?\n/).filter(Boolean).slice(-80).reverse();
      }
      saveProject();
      render();
      if (["completed", "failed"].includes(status)) {
        window.clearInterval(runStatePoller);
        runStatePoller = null;
      }
    } catch {
      // The native process can be between project creation and its first status file.
    }
  };
  refresh();
  runStatePoller = window.setInterval(refresh, 1000);
}

function buildRunPlan() {
  return [
    `Project: ${state.name}`,
    `Mod id: ${state.modId}`,
    `Loader: ${state.loader}`,
    `Minecraft: ${state.minecraftVersion}`,
    `NeoForge: ${state.neoForgeVersion}`,
    `Command: ${state.testEnvironment.command}`,
    `Game directory: ${state.testEnvironment.gameDir}`,
    `Memory: ${Number(state.testEnvironment.memoryMb) || 4096} MB`,
    `Dev account: ${state.testEnvironment.accountName} (${state.testEnvironment.accountMode})`,
    `Generated project: ${state.testEnvironment.projectDir}`,
    `Java source: ${javaFilePath()}`,
    `Texture: assets/${state.modId}/textures/${activeElement().type}/${activeElement().registryName}.png`,
    `Interface design: assets/${state.modId}/axoli_ui/interface.json`,
    "",
    "Desktop runner contract:",
    "run_minecraft_client({ project }) writes the generated Gradle workspace and starts the wrapper without opening an extra terminal.",
  ].join("\n");
}

async function downloadGradleProject() {
  const errors = renderDiagnostics().filter((item) => item.level === "error");
  if (errors.length) {
    state.testEnvironment.status = "failed";
    state.testEnvironment.log = [
      `Gradle export blocked: ${errors.length} readiness issue${errors.length === 1 ? "" : "s"}.`,
      ...errors.map((error) => `${error.title}: ${error.detail}`),
    ];
    activeView = "build";
    saveProject();
    render();
    return;
  }

  const files = await buildGradleProjectFiles();
  const zipBlob = makeZip(files);
  note("Generated full NeoForge Gradle project ZIP");
  state.testEnvironment.log = [
    `Generated ${files.length} project files.`,
    `Project folder: ${state.testEnvironment.projectDir}.`,
    `Run command: ${state.testEnvironment.command}.`,
    "The ZIP includes a Gradle wrapper, so the client run does not depend on a system Gradle install.",
    `Memory: ${Number(state.testEnvironment.memoryMb) || 4096} MB.`,
    `Test folder: ${state.testEnvironment.gameDir}.`,
  ];
  state.testEnvironment.status = "ready";
  saveProject();
  downloadUrl(`${state.modId}-neoforge-project.zip`, URL.createObjectURL(zipBlob), true);
  render();
}

async function buildGradleProjectFiles() {
  const textureBytes = await currentTexturePngBytes();
  const logoBytes = await fetchBytes("./assets/pink_logo.png");
  const wrapperFiles = await gradleWrapperFiles();
  const projectJson = JSON.stringify(state, null, 2);
  const testJson = JSON.stringify({
    command: state.testEnvironment.command,
    gameDir: state.testEnvironment.gameDir,
    memoryMb: Number(state.testEnvironment.memoryMb) || 4096,
    projectDir: state.testEnvironment.projectDir,
    account: {
      name: state.testEnvironment.accountName,
      uuid: state.testEnvironment.accountUuid,
      mode: state.testEnvironment.accountMode,
    },
    minecraftVersion: state.minecraftVersion,
    neoForgeVersion: state.neoForgeVersion,
  }, null, 2);
  const javaPath = `src/main/java/${state.packageName.replaceAll(".", "/")}`;
  const files = [
    ...wrapperFiles,
    textFile("settings.gradle", generateSettingsGradle()),
    textFile("build.gradle", generateBuildGradle()),
    textFile("mcreator.gradle", ""),
    textFile("gradle.properties", generateGradleProperties()),
    textFile("README.md", generateProjectReadme()),
    textFile("axoli.workspace.json", projectJson),
    textFile(".axoli/test-environment.json", testJson),
    textFile(".axoli/test-account.json", JSON.stringify({
      name: state.testEnvironment.accountName,
      uuid: state.testEnvironment.accountUuid,
      mode: state.testEnvironment.accountMode,
      note: "Local dev profile metadata. No online credentials are stored by Axoli Creator.",
    }, null, 2)),
    textFile(".axoli/procedure.xml", generateProcedureBlocklyXml()),
    textFile(`${state.testEnvironment.gameDir}/options.txt`, generateOptionsTxt()),
    textFile(`${state.testEnvironment.gameDir}/server.properties`, generateServerProperties()),
    textFile(`${state.testEnvironment.gameDir}/servers.dat`, ""),
    textFile(`src/main/resources/assets/${state.modId}/axoli_ui/interface.json`, generateInterfaceDesignJson()),
    textFile(`src/main/resources/assets/${state.modId}/axoli_ui/README.md`, generateInterfaceReadme()),
    textFile(`${javaPath}/${mainClassName()}.java`, generateMainModJava()),
    textFile(`${javaPath}/${mainClassName()}Variables.java`, generateVariablesJava()),
    textFile(`${javaPath}/${sanitizeClassName(state.procedure.name)}.java`, getSource()),
    textFile(`${javaPath}/client/gui/${interfaceClassName()}ScreenPlan.java`, generateInterfacePlanJava("ScreenPlan")),
    textFile(`${javaPath}/client/screens/${interfaceClassName()}OverlayPlan.java`, generateInterfacePlanJava("OverlayPlan")),
    textFile("src/main/resources/META-INF/neoforge.mods.toml", generateModsToml()),
    textFile("src/main/resources/pack.mcmeta", generatePackMcmeta()),
    textFile(`src/main/resources/assets/${state.modId}/lang/en_us.json`, generateLangJson()),
  ];

  if (logoBytes.length) {
    files.push(binaryFile(`src/main/resources/assets/${state.modId}/textures/gui/pink_logo.png`, logoBytes));
  }

  for (const element of state.elements.filter((item) => item.type === "item" || item.type === "block")) {
    const textureType = element.type === "block" ? "block" : "item";
    files.push(binaryFile(`src/main/resources/assets/${state.modId}/textures/${textureType}/${element.registryName}.png`, textureBytes));
    files.push(textFile(`src/main/resources/assets/${state.modId}/models/item/${element.registryName}.json`, generateItemModel(element)));
    if (element.type === "block") {
      files.push(textFile(`src/main/resources/assets/${state.modId}/blockstates/${element.registryName}.json`, generateBlockState(element)));
      files.push(textFile(`src/main/resources/assets/${state.modId}/models/block/${element.registryName}.json`, generateBlockModel(element)));
    }
  }

  return files;
}

async function gradleWrapperFiles() {
  const entries = [
    ["gradlew", "gradlew"],
    ["gradlew.bat", "gradlew.bat"],
    ["gradle/wrapper/gradle-wrapper.jar", "gradle-wrapper.jar"],
    ["gradle/wrapper/gradle-wrapper.properties", "gradle-wrapper.properties"],
  ];
  const files = [];
  for (const [path, source] of entries) {
    const bytes = await fetchBytes(`./assets/gradle-wrapper/${source}`);
    if (bytes.length) files.push(binaryFile(path, bytes));
  }
  return files;
}

function textFile(path, text) {
  return { path, bytes: new TextEncoder().encode(text) };
}

function binaryFile(path, bytes) {
  return { path, bytes };
}

function generateSettingsGradle() {
  return `pluginManagement {
    repositories {
        mavenLocal()
        gradlePluginPortal()
        maven { url = 'https://maven.neoforged.net/releases' }
    }
}

plugins {
    id 'org.gradle.toolchains.foojay-resolver-convention' version '1.0.0'
}

rootProject.name = '${state.modId}'
`;
}

function generateBuildGradle() {
  return `plugins {
    id 'eclipse'
    id 'net.neoforged.moddev' version '2.0.141'
}

version = '1.0'
group = '${state.packageName}'
base.archivesName = "${state.modId}"

java.toolchain.languageVersion = JavaLanguageVersion.of(21)

neoForge {
    version = "${state.neoForgeVersion}"

    runs {
        client {
            client()
            gameDirectory = project.file('${escapeGradleString(state.testEnvironment.gameDir)}')

            def axoliJvmOptions = System.getenv('AXOLI_JVM_OPTIONS') ?: System.getenv('MCREATOR_JVM_OPTIONS')
            if (axoliJvmOptions) {
                axoliJvmOptions.split("\\\\s+").findAll { it.trim() }.each { arg ->
                    jvmArgument(arg)
                }
            }

            def axoliDevUsername = System.getenv('AXOLI_TEST_USERNAME') ?: 'DevPlayer'
            def axoliDevUuid = System.getenv('AXOLI_TEST_UUID') ?: '8667ba71-b85a-4004-afb4-3e7c7b8c3d16'
            programArgument '--username'
            programArgument axoliDevUsername
            programArgument '--uuid'
            programArgument axoliDevUuid
        }
        server {
            server()
            gameDirectory = project.file('run/server')
        }

        configureEach {
            systemProperty 'forge.logging.markers', 'REGISTRIES'
            logLevel = org.slf4j.event.Level.DEBUG
        }
    }

    mods {
        "${state.modId}" {
            sourceSet sourceSets.main
        }
    }
}

tasks.withType(JavaCompile).configureEach {
    options.encoding = 'UTF-8'
}

apply from: 'mcreator.gradle'
`;
}

function generateGradleProperties() {
  return `org.gradle.jvmargs=-Xmx${Number(state.testEnvironment.memoryMb) || 4096}M
org.gradle.daemon=true
org.gradle.parallel=true
org.gradle.caching=true
org.gradle.configuration-cache=true

minecraft_version=${state.minecraftVersion}
neoforge_version=${state.neoForgeVersion}

mod_id=${state.modId}
mod_name=${state.name}
mod_license=All Rights Reserved
mod_version=1.0.0
mod_group_id=${state.packageName}
mod_authors=Axoli Creator
mod_description=Generated with Axoli Creator.
`;
}

function generateProjectReadme() {
  return `# ${state.name}

Generated by Axoli Creator.

## Run the Minecraft test client

\`\`\`powershell
.\\gradlew.bat runClient
\`\`\`

The test environment is stored in \`.axoli/test-environment.json\` and mirrored in \`axoli.workspace.json\`.

- Loader: ${state.loader}
- Minecraft: ${state.minecraftVersion}
- NeoForge: ${state.neoForgeVersion}
- Memory: ${Number(state.testEnvironment.memoryMb) || 4096} MB
- Test folder: ${state.testEnvironment.gameDir}
`;
}

function generateOptionsTxt() {
  return `bobView:false
fboEnable:true
lastServer:localhost:25463
renderDistance:5
fancyGraphics:false
entityShadows:true
enableVsync:false
maxFps:260
particles:0
renderClouds:false
ao:0
mipmapLevels:2
`;
}

function generateServerProperties() {
  return `generator-settings=
op-permission-level=4
allow-nether=true
level-name=world
enable-query=false
allow-flight=true
prevent-proxy-connections=false
server-port=25463
max-world-size=29999984
level-type=DEFAULT
enable-rcon=false
level-seed=
force-gamemode=false
server-ip=
network-compression-threshold=256
max-build-height=320
spawn-npcs=true
white-list=false
spawn-animals=true
hardcore=false
snooper-enabled=true
resource-pack-sha1=
online-mode=false
resource-pack=
pvp=true
difficulty=1
allow-cheats=true
enable-command-block=true
gamemode=1
player-idle-timeout=0
max-players=20
max-tick-time=60000
spawn-monsters=true
view-distance=10
generate-structures=true
motd=Integrated Axoli Testing Server
`;
}

function generateMainModJava() {
  const itemRegisters = state.elements
    .filter((element) => element.type === "item")
    .map((element) => `    public static final Supplier<Item> ${constantName(element.registryName)} = ITEMS.register("${element.registryName}", () -> new Item(new Item.Properties()));`)
    .join("\n");
  const blockRegisters = state.elements
    .filter((element) => element.type === "block")
    .map((element) => `    public static final Supplier<Block> ${constantName(element.registryName)} = BLOCKS.register("${element.registryName}", () -> new Block(BlockBehaviour.Properties.of().mapColor(MapColor.COLOR_PINK).strength(2.0F, 6.0F)));
    public static final Supplier<Item> ${constantName(element.registryName)}_ITEM = ITEMS.register("${element.registryName}", () -> new BlockItem(${constantName(element.registryName)}.get(), new Item.Properties()));`)
    .join("\n");

  return `package ${state.packageName};

import java.util.function.Supplier;

import net.minecraft.core.registries.Registries;
import net.minecraft.world.item.BlockItem;
import net.minecraft.world.item.Item;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.state.BlockBehaviour;
import net.minecraft.world.level.material.MapColor;
import net.neoforged.bus.api.IEventBus;
import net.neoforged.fml.common.Mod;
import net.neoforged.neoforge.registries.DeferredRegister;

@Mod(${mainClassName()}.MOD_ID)
public final class ${mainClassName()} {
    public static final String MOD_ID = "${state.modId}";

    public static final DeferredRegister<Item> ITEMS = DeferredRegister.create(Registries.ITEM, MOD_ID);
    public static final DeferredRegister<Block> BLOCKS = DeferredRegister.create(Registries.BLOCK, MOD_ID);

${itemRegisters || "    // Item registrations will appear here."}
${blockRegisters || "    // Block registrations will appear here."}

    public ${mainClassName()}(IEventBus modEventBus) {
        ITEMS.register(modEventBus);
        BLOCKS.register(modEventBus);
    }
}
`;
}

function generateVariablesJava() {
  const globals = state.variables.filter((variable) => variable.scope === "GLOBAL_SESSION" || variable.scope === "GLOBAL_WORLD");
  const globalFields = globals
    .map((variable) => `    public static ${javaTypeForVariable(variable.type)} ${sanitizeJavaIdentifier(variable.name)} = ${javaLiteralForVariable(variable)};`)
    .join("\n");

  return `package ${state.packageName};

public final class ${mainClassName()}Variables {
${globalFields || "    // Global variables will appear here."}

    private ${mainClassName()}Variables() {
    }
}
`;
}

function generateProcedureBlocklyXml() {
  const variablesXml = state.variables
    .filter((variable) => variable.scope === "LOCAL")
    .map((variable) => `  <variable id="${escapeXml(variable.name)}" type="${escapeXml(blocklyTypeForVariable(variable.type))}">${escapeXml(variable.name)}</variable>`)
    .join("\n");
  const blocksXml = state.procedure.blocks.map(procedureBlockToXml).join("");
  const blockChain = blocksXml ? `<next>${wrapNextBlocks(blocksXml)}</next>` : "";

  return `<xml xmlns="https://developers.google.com/blockly/xml">
${variablesXml ? `<variables>\n${variablesXml}\n</variables>` : ""}
<block type="event_trigger" deletable="false" x="20" y="20">
  <field name="trigger">${escapeXml(state.procedure.trigger)}</field>
  ${blockChain}
</block>
</xml>
`;
}

function wrapNextBlocks(blocksXml) {
  const blocks = blocksXml.split("<!--AXOLI_NEXT-->");
  return blocks.reduceRight((next, block) => {
    if (!block.trim()) return next;
    return next ? `${block}<next>${next}</next></block>` : `${block}</block>`;
  }, "");
}

function procedureBlockToXml(block) {
  if (block.opcode === "set_variable") {
    const variable = findVariable(block.fields.variable);
    const type = variable?.type || "number";
    return `<block type="variables_set_${escapeXml(type)}"><field name="VAR">${escapeXml(variableFieldName(variable || { name: block.fields.variable, scope: "LOCAL" }))}</field><value name="VAL">${valueBlockXml(type, block.fields.value)}</value><!--AXOLI_NEXT-->`;
  }
  if (block.opcode === "change_variable") {
    const variable = findVariable(block.fields.variable);
    const type = variable?.type || "number";
    return `<block type="variables_set_number"><field name="VAR">${escapeXml(variableFieldName(variable || { name: block.fields.variable, scope: "LOCAL" }))}</field><value name="VAL"><block type="math_dual_ops"><field name="OP">ADD</field><value name="a">${variableGetXml(variable || { name: block.fields.variable, type, scope: "LOCAL" })}</value><value name="b">${valueBlockXml("number", block.fields.amount)}</value></block></value><!--AXOLI_NEXT-->`;
  }
  if (block.opcode === "send_message") {
    return `<block type="text_print"><value name="TEXT">${valueBlockXml("string", block.fields.message)}</value><!--AXOLI_NEXT-->`;
  }
  return `<block type="${escapeXml(block.opcode)}">${Object.entries(block.fields || {}).map(([key, value]) => `<field name="${escapeXml(key)}">${escapeXml(value)}</field>`).join("")}<!--AXOLI_NEXT-->`;
}

function variableGetXml(variable) {
  return `<block type="variables_get_${escapeXml(variable.type || "number")}"><field name="VAR">${escapeXml(variableFieldName(variable))}</field></block>`;
}

function variableFieldName(variable) {
  return `${variable.scope === "LOCAL" ? "local" : "global"}:${variable.name}`;
}

function valueBlockXml(type, value) {
  if (type === "logic") return `<block type="logic_boolean"><field name="BOOL">${String(value) === "true" ? "TRUE" : "FALSE"}</field></block>`;
  if (type === "number") return `<block type="math_number"><field name="NUM">${escapeXml(Number(value) || 0)}</field></block>`;
  return `<block type="text"><field name="TEXT">${escapeXml(value)}</field></block>`;
}

function generateModsToml() {
  return `modLoader="javafml"
loaderVersion="[4,)"
license="\${mod_license}"

[[mods]]
modId="\${mod_id}"
version="\${mod_version}"
displayName="\${mod_name}"
authors="\${mod_authors}"
description='''\${mod_description}'''

[[dependencies.\${mod_id}]]
modId="neoforge"
type="required"
versionRange="[${state.neoForgeVersion},)"
ordering="NONE"
side="BOTH"

[[dependencies.\${mod_id}]]
modId="minecraft"
type="required"
versionRange="[${state.minecraftVersion}]"
ordering="NONE"
side="BOTH"
`;
}

function generatePackMcmeta() {
  return JSON.stringify({
    pack: {
      pack_format: 34,
      description: `${state.name} resources`,
    },
  }, null, 2);
}

function generateInterfaceDesignJson() {
  return JSON.stringify({
    modId: state.modId,
    project: state.name,
    ...state.interfaceDesign,
  }, null, 2);
}

function generateInterfaceReadme() {
  return `# ${state.name} interface design

This folder is generated by Axoli Creator.

- Mode: ${state.interfaceDesign.mode}
- Target: ${state.interfaceDesign.target}
- Components: ${state.interfaceDesign.components.length}
- Render priority: ${Number(state.interfaceDesign.renderPriority) || 0}

The JSON file is the source of truth for the GUI and overlay layout. The generated Java plan classes mirror the same structure in compile-safe source form.
`;
}

function generateInterfacePlanJava(suffix) {
  const packageName = suffix === "ScreenPlan" ? `${state.packageName}.client.gui` : `${state.packageName}.client.screens`;
  const className = `${interfaceClassName()}${suffix}`;
  const components = state.interfaceDesign.components
    .map((component) => `        new ComponentDef("${escapeJava(component.type)}", "${escapeJava(component.name)}", ${Number(component.x) || 0}, ${Number(component.y) || 0}, ${Number(component.width) || 0}, ${Number(component.height) || 0}, "${escapeJava(component.text)}", "${escapeJava(component.displayCondition)}", "${escapeJava(component.event)}")`)
    .join(",\n");

  return `package ${packageName};

public final class ${className} {
    public static final String MOD_ID = "${state.modId}";
    public static final String REGISTRY_NAME = "${state.interfaceDesign.registryName}";
    public static final String MODE = "${state.interfaceDesign.mode}";
    public static final String TARGET = "${state.interfaceDesign.target}";
    public static final int RENDER_PRIORITY = ${Number(state.interfaceDesign.renderPriority) || 0};

    public record ComponentDef(String type, String name, int x, int y, int width, int height, String text, String displayCondition, String eventHook) {
    }

    public static final ComponentDef[] COMPONENTS = new ComponentDef[] {
${components || "        "}
    };

    private ${className}() {
    }
}
`;
}

function generateLangJson() {
  const entries = {};
  for (const element of state.elements) {
    if (element.type === "block") {
      entries[`block.${state.modId}.${element.registryName}`] = element.name;
    } else if (element.type === "item") {
      entries[`item.${state.modId}.${element.registryName}`] = element.name;
    }
  }
  for (const component of state.interfaceDesign.components) {
    if (component.text && ["label", "button", "tooltip"].includes(component.type)) {
      entries[`gui.${state.modId}.${state.interfaceDesign.registryName}.${sanitizeRegistryName(component.name)}`] = component.text;
    }
  }
  return JSON.stringify(entries, null, 2);
}

function generateItemModel(element) {
  if (element.type === "block") {
    return JSON.stringify({ parent: `${state.modId}:block/${element.registryName}` }, null, 2);
  }

  return JSON.stringify({
    parent: "minecraft:item/generated",
    textures: {
      layer0: `${state.modId}:item/${element.registryName}`,
    },
  }, null, 2);
}

function generateBlockModel(element) {
  return JSON.stringify({
    parent: "minecraft:block/cube_all",
    textures: {
      all: `${state.modId}:block/${element.registryName}`,
    },
  }, null, 2);
}

function generateBlockState(element) {
  return JSON.stringify({
    variants: {
      "": {
        model: `${state.modId}:block/${element.registryName}`,
      },
    },
  }, null, 2);
}

async function currentTexturePngBytes() {
  const canvas = document.createElement("canvas");
  canvas.width = state.pixelArt.size;
  canvas.height = state.pixelArt.size;
  const context = canvas.getContext("2d");
  for (let y = 0; y < state.pixelArt.size; y += 1) {
    for (let x = 0; x < state.pixelArt.size; x += 1) {
      const color = compositePixel(x, y);
      if (color) {
        context.fillStyle = color;
        context.fillRect(x, y, 1, 1);
      }
    }
  }
  return new Uint8Array(await (await fetch(canvas.toDataURL("image/png"))).arrayBuffer());
}

async function fetchBytes(url) {
  try {
    const response = await fetch(url);
    if (!response.ok) return new Uint8Array();
    return new Uint8Array(await response.arrayBuffer());
  } catch {
    return new Uint8Array();
  }
}

function makeZip(files) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = new TextEncoder().encode(file.path.replaceAll("\\", "/"));
    const bytes = file.bytes;
    const crc = crc32(bytes);
    const localHeader = concatBytes(
      u32(0x04034b50),
      u16(20),
      u16(0x0800),
      u16(0),
      u16(0),
      u16(0),
      u32(crc),
      u32(bytes.length),
      u32(bytes.length),
      u16(nameBytes.length),
      u16(0),
      nameBytes,
    );
    localParts.push(localHeader, bytes);

    const centralHeader = concatBytes(
      u32(0x02014b50),
      u16(20),
      u16(20),
      u16(0x0800),
      u16(0),
      u16(0),
      u16(0),
      u32(crc),
      u32(bytes.length),
      u32(bytes.length),
      u16(nameBytes.length),
      u16(0),
      u16(0),
      u16(0),
      u16(0),
      u32(0),
      u32(offset),
      nameBytes,
    );
    centralParts.push(centralHeader);
    offset += localHeader.length + bytes.length;
  }

  const centralSize = centralParts.reduce((total, part) => total + part.length, 0);
  const end = concatBytes(
    u32(0x06054b50),
    u16(0),
    u16(0),
    u16(files.length),
    u16(files.length),
    u32(centralSize),
    u32(offset),
    u16(0),
  );

  return new Blob([...localParts, ...centralParts, end], { type: "application/zip" });
}

function concatBytes(...parts) {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    merged.set(part, offset);
    offset += part.length;
  }
  return merged;
}

function u16(value) {
  return new Uint8Array([value & 255, (value >> 8) & 255]);
}

function u32(value) {
  return new Uint8Array([value & 255, (value >> 8) & 255, (value >> 16) & 255, (value >> 24) & 255]);
}

function crc32(bytes) {
  let crc = -1;
  for (const byte of bytes) {
    crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ byte) & 255];
  }
  return (crc ^ -1) >>> 0;
}

const CRC_TABLE = (() => {
  const table = [];
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function runStatusMeta() {
  const status = state?.testEnvironment?.status || "idle";
  const meta = {
    idle: {
      label: "Not run",
      title: "Ready to launch",
      detail: "The workspace has not started a Minecraft test client yet.",
      className: "idle",
    },
    launching: {
      label: "Launching",
      title: "Launching client",
      detail: "Sources and assets are being prepared for the local client.",
      className: "launching",
    },
    running: {
      label: "Running",
      title: "Minecraft is running",
      detail: "The desktop runner accepted the launch request.",
      className: "running",
    },
    client_ready: {
      label: "Client ready",
      title: "Minecraft dev client is ready",
      detail: "NeoForge loaded the configured dev account and mod environment.",
      className: "running",
    },
    ready: {
      label: "Plan ready",
      title: "Launch plan ready",
      detail: "The wrapper project is ready to run from the desktop app.",
      className: "ready",
    },
    failed: {
      label: "Blocked",
      title: "Launch blocked",
      detail: "Resolve the readiness issues and run again.",
      className: "failed",
    },
  };

  return meta[status] || meta.idle;
}

importInput.addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    state = migrateProject(JSON.parse(text));
    resetHistory();
    activeColor = state.pixelArt.palette[6] || PALETTE[6];
    note(`Imported ${file.name}`);
    saveProject();
    setupError = "";
    activeView = "model";
    render();
  } catch {
    setupError = "That project file could not be imported.";
    render();
  } finally {
    importInput.value = "";
  }
});

function renderPixelBoard() {
  const board = document.querySelector("#pixel-board");
  if (!board) return;

  board.innerHTML = "";
  const size = state.pixelArt.size;
  board.style.gridTemplateColumns = `repeat(${size}, minmax(16px, 1fr))`;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const cell = document.createElement("button");
      cell.className = "pixel-cell";
      cell.type = "button";
      cell.dataset.x = x;
      cell.dataset.y = y;
      cell.style.background = compositePixel(x, y) || "transparent";
      cell.addEventListener("pointerdown", (event) => {
        isPointerDown = true;
        cell.setPointerCapture(event.pointerId);
        paintAtCell(cell);
      });
      cell.addEventListener("pointerenter", () => {
        if (isPointerDown) paintAtCell(cell);
      });
      cell.addEventListener("pointerup", () => {
        isPointerDown = false;
      });
      board.append(cell);
    }
  }

  document.addEventListener("pointerup", () => {
    isPointerDown = false;
  }, { once: true });
}

function paintAtCell(cell) {
  const layer = activeLayer();
  if (!layer || !layer.visible) return;

  const x = Number(cell.dataset.x);
  const y = Number(cell.dataset.y);
  if (activeTool === "eyedropper") {
    activeColor = compositePixel(x, y) || activeColor;
    render();
    return;
  }

  if (activeTool === "eraser") {
    clearPixel(layer, x, y);
  } else {
    setPixel(layer, x, y, activeColor);
  }
  cell.style.background = compositePixel(x, y) || "transparent";
  renderTexturePreview();
  saveProject();
}

function compositePixel(x, y) {
  const key = `${x},${y}`;
  for (let index = state.pixelArt.layers.length - 1; index >= 0; index -= 1) {
    const layer = state.pixelArt.layers[index];
    if (layer.visible && layer.pixels[key]) return layer.pixels[key];
  }
  return "";
}

function renderTexturePreview() {
  const canvases = [
    document.querySelector("#texture-preview"),
    document.querySelector("#texture-preview-model"),
  ].filter(Boolean);

  canvases.forEach((canvas) => {
    const context = canvas.getContext("2d");
    context.clearRect(0, 0, canvas.width, canvas.height);
    for (let y = 0; y < state.pixelArt.size; y += 1) {
      for (let x = 0; x < state.pixelArt.size; x += 1) {
        const color = compositePixel(x, y);
        if (color) {
          context.fillStyle = color;
          context.fillRect(x, y, 1, 1);
        }
      }
    }
  });
}

function downloadPng() {
  const canvas = document.createElement("canvas");
  canvas.width = state.pixelArt.size;
  canvas.height = state.pixelArt.size;
  const context = canvas.getContext("2d");
  for (let y = 0; y < state.pixelArt.size; y += 1) {
    for (let x = 0; x < state.pixelArt.size; x += 1) {
      const color = compositePixel(x, y);
      if (color) {
        context.fillStyle = color;
        context.fillRect(x, y, 1, 1);
      }
    }
  }
  downloadUrl(`${activeElement().registryName}.png`, canvas.toDataURL("image/png"));
}

function getSource() {
  return state.code.ejected ? state.code.manualSource : generateJava();
}

function generateJava() {
  const element = activeElement();
  const className = sanitizeClassName(state.procedure.name);
  const methodName = triggerMethodName(state.procedure.trigger);
  const eventType = triggerEventType(state.procedure.trigger);
  const context = triggerContext(state.procedure.trigger);
  const variableSetup = generateVariableSetup();
  const body = state.procedure.blocks.map((block) => generateBlock(block)).join("\n");

  return `package ${state.packageName};

import net.minecraft.core.particles.ParticleTypes;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.sounds.SoundSource;
import net.minecraft.world.item.ItemStack;
import net.neoforged.bus.api.SubscribeEvent;
import net.neoforged.fml.common.EventBusSubscriber;
import net.neoforged.neoforge.event.entity.player.PlayerInteractEvent;

@EventBusSubscriber(modid = ${mainClassName()}.MOD_ID)
public final class ${className} {
  private ${className}() {
  }

  @SubscribeEvent
  public static void ${methodName}(${eventType} event) {
${indent(context, 4)}
    var elementId = ResourceLocation.fromNamespaceAndPath("${state.modId}", "${element.registryName}");
${variableSetup ? `\n${indent(variableSetup, 4)}` : ""}

${indent(body || "    // Add visual blocks to generate behavior.", 4)}
  }
}
`;
}

function generateVariableSetup() {
  return [
    ...state.variables
      .filter((variable) => variable.scope === "LOCAL")
      .map((variable) => `${javaTypeForVariable(variable.type)} ${sanitizeJavaIdentifier(variable.name)} = ${javaLiteralForVariable(variable)};`),
    ...state.variables
      .filter((variable) => variable.scope === "PLAYER_PERSISTENT")
      .map(generatePlayerPersistentInit)
      .filter(Boolean),
  ].join("\n");
}

function generateBlock(block) {
  if (block.opcode === "player_sneaking") {
    return `if (!player.isShiftKeyDown()) {
  return;
}`;
  }
  if (block.opcode === "random_chance") {
    const percent = Math.max(0, Math.min(100, Number(block.fields.percent) || 0));
    return `if (level.getRandom().nextInt(100) >= ${percent}) {
  return;
}`;
  }
  if (block.opcode === "dimension_check") {
    return `if (!level.dimension().location().equals(ResourceLocation.parse("${escapeJava(block.fields.dimension)}"))) {
  return;
}`;
  }
  if (block.opcode === "delay_marker") {
    return `// Delay marker: wait ${Math.max(1, Number(block.fields.ticks) || 20)} ticks before "${escapeJava(block.fields.note)}".`;
  }
  if (block.opcode === "send_message") {
    return `player.displayClientMessage(Component.literal("${escapeJava(block.fields.message)}"), true);`;
  }
  if (block.opcode === "give_item") {
    return `player.getInventory().add(new ItemStack(net.minecraft.core.registries.BuiltInRegistries.ITEM.get(ResourceLocation.parse("${escapeJava(block.fields.item)}")), ${Number(block.fields.count) || 1}));`;
  }
  if (block.opcode === "consume_item") {
    return `player.getMainHandItem().shrink(${Math.max(1, Number(block.fields.amount) || 1)});`;
  }
  if (block.opcode === "set_block") {
    return `var blockState = net.minecraft.core.registries.BuiltInRegistries.BLOCK.get(ResourceLocation.parse("${escapeJava(block.fields.block)}")).defaultBlockState();
level.setBlock(player.blockPosition(), blockState, 3);`;
  }
  if (block.opcode === "summon_lightning") {
    return `if (level instanceof ServerLevel serverLevel) {
  var lightning = net.minecraft.world.entity.EntityType.LIGHTNING_BOLT.create(serverLevel);
  if (lightning != null) {
    lightning.moveTo(player.getX(), player.getY(), player.getZ());
    lightning.setVisualOnly(Boolean.parseBoolean("${escapeJava(block.fields.visualOnly)}"));
    serverLevel.addFreshEntity(lightning);
  }
}`;
  }
  if (block.opcode === "spawn_particles") {
    return `if (level instanceof ServerLevel serverLevel) {
  serverLevel.sendParticles(ParticleTypes.HAPPY_VILLAGER, player.getX(), player.getY() + 1.0D, player.getZ(), ${Number(block.fields.count) || 1}, 0.35D, 0.45D, 0.35D, 0.02D);
}`;
  }
  if (block.opcode === "play_sound") {
    return `var soundEvent = net.minecraft.core.registries.BuiltInRegistries.SOUND_EVENT.get(ResourceLocation.parse("${escapeJava(block.fields.sound)}"));
level.playSound(null, player.blockPosition(), soundEvent, SoundSource.PLAYERS, ${Number(block.fields.volume) || 1}F, 1.0F);`;
  }
  if (block.opcode === "add_effect") {
    return `var effect = net.minecraft.core.registries.BuiltInRegistries.MOB_EFFECT.get(ResourceLocation.parse("${escapeJava(block.fields.effect)}"));
player.addEffect(new net.minecraft.world.effect.MobEffectInstance(effect, ${Math.max(1, Number(block.fields.seconds) || 1) * 20}, ${Math.max(0, Number(block.fields.amplifier) || 0)}));`;
  }
  if (block.opcode === "open_screen_note") {
    return `// GUI hook: open or update ${sanitizeClassName(block.fields.screen)}Screen from the generated interface package.`;
  }
  if (block.opcode === "overlay_ping") {
    return `// Overlay signal: ${escapeJava(block.fields.key)} = ${escapeJava(block.fields.value)}.`;
  }
  if (block.opcode === "set_variable") {
    const variable = findVariable(block.fields.variable);
    if (!variable) return `// Missing variable "${escapeJava(block.fields.variable)}". Add it in the Variables panel.`;
    return variableAssignment(variable, javaValueForAssignment(variable, block.fields.value));
  }
  if (block.opcode === "change_variable") {
    const variable = findVariable(block.fields.variable);
    if (!variable) return `// Missing variable "${escapeJava(block.fields.variable)}". Add it in the Variables panel.`;
    if (variable.type !== "number") return `// ${escapeJava(variable.name)} is ${escapeJava(variable.type)}, so it cannot use a number change block.`;
    return variableAssignment(variable, `${variableReference(variable)} + ${Number(block.fields.amount) || 0}D`);
  }
  if (block.opcode === "compare_variable") {
    const variable = findVariable(block.fields.variable);
    const operator = ["==", "!=", ">", ">=", "<", "<="].includes(block.fields.operator) ? block.fields.operator : "==";
    if (!variable) return `// Missing variable "${escapeJava(block.fields.variable)}". Add it in the Variables panel.`;
    const reference = variableReference(variable);
    if (variable.type === "string") {
      const comparison = `"${escapeJava(block.fields.value)}".equals(${reference})`;
      return `if (${operator === "!=" ? comparison : `!${comparison}`}) {
  return;
}`;
    }
    if (!["number", "logic"].includes(variable.type)) {
      return `// Variable compare for ${escapeJava(variable.type)} is a generated hook. Use number, logic, or string for direct comparisons.`;
    }
    return `if (!(${reference} ${operator} ${javaValueForAssignment(variable, block.fields.value)})) {
  return;
}`;
  }
  return "";
}

function variableOptions() {
  if (!state.variables.length) return [["counter", "counter"]];
  return state.variables.map((variable) => [variable.name, `${variable.name} (${labelize(variable.type)})`]);
}

function findVariable(name) {
  return state.variables.find((variable) => variable.name === name);
}

function defaultVariableValue(type) {
  const defaults = {
    number: "0",
    logic: "false",
    string: "",
    itemstack: "empty",
    blockstate: "player_block",
    direction: "north",
    entity: "player",
    vector: "zero",
  };
  return defaults[type] ?? "";
}

function javaTypeForVariable(type) {
  const types = {
    number: "double",
    logic: "boolean",
    string: "String",
    itemstack: "net.minecraft.world.item.ItemStack",
    blockstate: "net.minecraft.world.level.block.state.BlockState",
    direction: "net.minecraft.core.Direction",
    entity: "net.minecraft.world.entity.Entity",
    vector: "net.minecraft.world.phys.Vec3",
  };
  return types[type] || "String";
}

function blocklyTypeForVariable(type) {
  const types = {
    number: "Number",
    logic: "Boolean",
    string: "String",
    itemstack: "MCItem",
    blockstate: "MCItemBlock",
    direction: "Direction",
    entity: "Entity",
    vector: "Vector",
  };
  return types[type] || "String";
}

function javaLiteralForVariable(variable) {
  return javaValueForAssignment(variable, variable.initialValue);
}

function javaValueForAssignment(variable, value) {
  if (variable.type === "number") return `${Number(value) || 0}D`;
  if (variable.type === "logic") return String(value) === "true" ? "true" : "false";
  if (variable.type === "string") return `"${escapeJava(value)}"`;
  if (variable.type === "itemstack") return "net.minecraft.world.item.ItemStack.EMPTY";
  if (variable.type === "blockstate") return "level.getBlockState(player.blockPosition())";
  if (variable.type === "direction") return "net.minecraft.core.Direction.NORTH";
  if (variable.type === "entity") return "player";
  if (variable.type === "vector") return "net.minecraft.world.phys.Vec3.ZERO";
  return `"${escapeJava(value)}"`;
}

function variableReference(variable) {
  const name = sanitizeJavaIdentifier(variable.name);
  if (variable.scope === "LOCAL") return name;
  if (variable.scope === "GLOBAL_SESSION" || variable.scope === "GLOBAL_WORLD") {
    return `${mainClassName()}Variables.${name}`;
  }
  if (variable.scope === "PLAYER_PERSISTENT") {
    return playerPersistentGetter(variable);
  }
  return name;
}

function variableAssignment(variable, valueExpression) {
  const name = sanitizeJavaIdentifier(variable.name);
  if (variable.scope === "PLAYER_PERSISTENT") {
    return playerPersistentSetter(variable, valueExpression);
  }
  if (variable.scope === "GLOBAL_SESSION" || variable.scope === "GLOBAL_WORLD") {
    return `${mainClassName()}Variables.${name} = ${valueExpression};`;
  }
  return `${name} = ${valueExpression};`;
}

function playerPersistentKey(variable) {
  return `${state.modId}.${sanitizeRegistryName(variable.name)}`;
}

function generatePlayerPersistentInit(variable) {
  if (!["number", "logic", "string"].includes(variable.type)) {
    return `// Player persistent ${variable.type} variable "${escapeJava(variable.name)}" is reserved for advanced generated support.`;
  }
  const key = playerPersistentKey(variable);
  return `if (!player.getPersistentData().contains("${key}")) {
  ${playerPersistentSetter(variable, javaLiteralForVariable(variable))}
}`;
}

function playerPersistentGetter(variable) {
  const key = playerPersistentKey(variable);
  if (variable.type === "number") return `player.getPersistentData().getDouble("${key}")`;
  if (variable.type === "logic") return `player.getPersistentData().getBoolean("${key}")`;
  if (variable.type === "string") return `player.getPersistentData().getString("${key}")`;
  return javaLiteralForVariable(variable);
}

function playerPersistentSetter(variable, valueExpression) {
  const key = playerPersistentKey(variable);
  if (variable.type === "number") return `player.getPersistentData().putDouble("${key}", ${valueExpression});`;
  if (variable.type === "logic") return `player.getPersistentData().putBoolean("${key}", ${valueExpression});`;
  if (variable.type === "string") return `player.getPersistentData().putString("${key}", ${valueExpression});`;
  return `// Player persistent ${escapeJava(variable.type)} variable "${escapeJava(variable.name)}" is reserved for advanced generated support.`;
}

function triggerContext(trigger) {
  if (trigger === "block_break") {
    return `var player = event.getPlayer();
var level = player.level();`;
  }

  if (trigger === "entity_hurt") {
    return `if (!(event.getSource().getEntity() instanceof net.minecraft.world.entity.player.Player player)) {
  return;
}
var level = player.level();`;
  }

  return `var player = event.getEntity();
var level = player.level();`;
}

function triggerMethodName(trigger) {
  const names = {
    right_click_item: "onRightClickItem",
    block_break: "onBlockBreak",
    entity_hurt: "onEntityHurt",
    player_tick: "onPlayerTick",
  };
  return names[trigger] || "onEvent";
}

function triggerEventType(trigger) {
  const types = {
    right_click_item: "PlayerInteractEvent.RightClickItem",
    block_break: "net.neoforged.neoforge.event.level.BlockEvent.BreakEvent",
    entity_hurt: "net.neoforged.neoforge.event.entity.living.LivingDamageEvent.Post",
    player_tick: "net.neoforged.neoforge.event.tick.PlayerTickEvent.Post",
  };
  return types[trigger] || "PlayerInteractEvent.RightClickItem";
}

function javaFilePath() {
  return `${state.packageName.replaceAll(".", "/")}/${sanitizeClassName(state.procedure.name)}.java`;
}

function interfaceClassName() {
  return sanitizeClassName(state.interfaceDesign?.name || `${state.name}Interface`);
}

function mainClassName() {
  return sanitizeClassName(`${state.name || state.modId}Mod`);
}

function constantName(value) {
  return String(value || "ENTRY")
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toUpperCase() || "ENTRY";
}

function sanitizeClassName(value) {
  const cleaned = String(value || "GeneratedProcedure").replace(/[^A-Za-z0-9_]/g, "");
  return /^[A-Za-z_]/.test(cleaned) ? cleaned : `Procedure${cleaned}`;
}

function sanitizeJavaIdentifier(value) {
  const cleaned = String(value || "variable")
    .replace(/[^A-Za-z0-9_]/g, "_")
    .replace(/^_+|_+$/g, "");
  return /^[A-Za-z_]/.test(cleaned) ? cleaned : `var_${cleaned || "value"}`;
}

function sanitizeRegistryName(value) {
  const cleaned = slugify(value || "entry");
  return /^[a-z]/.test(cleaned) ? cleaned : `entry_${cleaned}`;
}

function sanitizePackageName(value) {
  const cleaned = String(value || "com.example.mod")
    .toLowerCase()
    .replace(/[^a-z0-9_.]/g, "")
    .replace(/\.+/g, ".")
    .replace(/^\.|\.$/g, "");
  return /^[a-z_][a-z0-9_]*(\.[a-z_][a-z0-9_]*)+$/.test(cleaned) ? cleaned : "com.example.mod";
}

function slugify(value) {
  const cleaned = String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return cleaned || "untitled_mod";
}

function sanitizeRelativePath(value) {
  const cleaned = String(value || "")
    .replaceAll("\\", "/")
    .split("/")
    .map((part) => part.trim().replace(/[^A-Za-z0-9._-]/g, "_"))
    .filter((part) => part && part !== "." && part !== "..")
    .join("/");
  return cleaned || "run/client";
}

function normalizeTestEnvironment(testEnvironment) {
  const normalized = {
    ...testEnvironment,
    memoryMb: clampMemory(testEnvironment.memoryMb),
    gameDir: sanitizeRelativePath(testEnvironment.gameDir || "run/client"),
    projectDir: sanitizeRelativePath(testEnvironment.projectDir || "generated/neoforge"),
    accountName: sanitizePlayerName(testEnvironment.accountName || "DevPlayer"),
    accountUuid: String(testEnvironment.accountUuid || "8667ba71-b85a-4004-afb4-3e7c7b8c3d16"),
    accountMode: testEnvironment.accountMode === "online" ? "online" : "offline-dev",
  };
  normalized.command = String(normalized.command || "").trim();
  if (!normalized.command || normalized.command === "gradle runClient") {
    normalized.command = "gradlew.bat runClient";
  }
  return normalized;
}

function sanitizePlayerName(value) {
  const cleaned = String(value || "DevPlayer").replace(/[^A-Za-z0-9_]/g, "").slice(0, 16);
  return cleaned || "DevPlayer";
}

function clampNumber(value, min, max) {
  return Math.min(max, Math.max(min, Number(value) || min));
}

function clampMemory(value) {
  return clampNumber(Math.round((Number(value) || 4096) / MEMORY_STEP_MB) * MEMORY_STEP_MB, MIN_MEMORY_MB, MAX_MEMORY_MB);
}

function formatMemory(value) {
  const memory = Number(value) || 0;
  return memory >= 1024 ? `${Number((memory / 1024).toFixed(1)).toString()} GB` : `${memory} MB`;
}

function escapeGradleString(value) {
  return String(value ?? "").replaceAll("\\", "\\\\").replaceAll("'", "\\'");
}

function indent(text, spaces) {
  const pad = " ".repeat(spaces);
  return text
    .split("\n")
    .map((line) => `${pad}${line}`)
    .join("\n");
}

function bracesBalanced(text) {
  let balance = 0;
  for (const char of text) {
    if (char === "{") balance += 1;
    if (char === "}") balance -= 1;
    if (balance < 0) return false;
  }
  return balance === 0;
}

function note(text) {
  state.activity.unshift({
    id: uid("activity"),
    actor: "You",
    text,
    createdAt: new Date().toISOString(),
  });
  state.activity = state.activity.slice(0, 20);
}

function syncLineNumbers() {
  const editor = app.querySelector("[data-code-editor]");
  const lines = app.querySelector(".line-numbers");
  if (!editor || !lines) return;
  const lineCount = editor.value.split("\n").length;
  lines.textContent = Array.from({ length: lineCount }, (_, index) => index + 1).join("\n");
}

function downloadText(filename, text) {
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  downloadUrl(filename, URL.createObjectURL(blob), true);
}

function downloadUrl(filename, url, revoke = false) {
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  if (revoke) URL.revokeObjectURL(url);
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function escapeXml(value) {
  return escapeHtml(value);
}

function escapeAttr(value) {
  return escapeHtml(value).replaceAll("\n", " ");
}

function escapeJava(value) {
  return String(value ?? "").replaceAll("\\", "\\\\").replaceAll('"', '\\"');
}

function labelize(value) {
  return String(value)
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatRelative(isoDate) {
  const delta = Date.now() - new Date(isoDate).getTime();
  const minutes = Math.max(0, Math.round(delta / 60000));
  if (minutes < 1) return "just now";
  if (minutes === 1) return "1 minute ago";
  if (minutes < 60) return `${minutes} minutes ago`;
  const hours = Math.round(minutes / 60);
  if (hours === 1) return "1 hour ago";
  return `${hours} hours ago`;
}

function formatDate(isoDate) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(isoDate));
}

render();
