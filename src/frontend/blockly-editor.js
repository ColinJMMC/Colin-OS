import {
  BLOCK_CATALOG,
  NATIVE_BLOCK_CATALOG,
  PROCEDURE_CATEGORIES,
  PROCEDURE_SCHEMA_VERSION,
  PROCEDURE_TARGET,
  PROCEDURE_TYPES,
  TRIGGER_CATALOG,
  analyzeProcedureDependencies,
  getProcedureBlock,
  getProcedureCategory,
  getProcedureTrigger as getCatalogTrigger,
  normalizeProcedureCatalog,
  normalizeProcedureState,
  normalizeProcedureType,
  procedureTypeCheck,
  searchProcedureCatalog,
} from "./procedure-catalog.js";

const CALLBACKS = Object.freeze({
  context: "AXOLI_TRIGGER_CONTEXT",
  localVariables: "AXOLI_LOCAL_VARIABLES",
  procedures: "AXOLI_PROCEDURES",
  search: "AXOLI_SEARCH",
  templates: "AXOLI_TEMPLATES",
  workspaceVariables: "AXOLI_WORKSPACE_VARIABLES",
});

export const PROCEDURE_TEMPLATES = Object.freeze([
  { id: "sneak_open_gui", label: "Sneak to open a GUI", description: "Checks the trigger player and opens a generated GUI." },
  { id: "chance_particles", label: "Chance particle burst", description: "Runs a particle effect at the trigger position by chance." },
  { id: "heal_player", label: "Heal trigger player", description: "Heals the player supplied by the selected trigger." },
  { id: "send_message", label: "Send trigger message", description: "Sends a text component to the trigger player." },
  { id: "replace_block", label: "Replace trigger block", description: "Sets a block at the trigger position." },
  { id: "give_reward", label: "Give item reward", description: "Creates and gives an item stack to the trigger player." },
]);

const STYLE_ID = "axoli-procedure-editor-styles";
const NO_OPTION = "__none__";
const REFERENCE_BLOCKS = Object.freeze({
  axoli_open_menu: { field: "SCREEN", kind: "gui" },
  axoli_apply_effect: { field: "EFFECT", kind: "effect" },
  axoli_remove_effect: { field: "EFFECT", kind: "effect" },
});
const VANILLA_EFFECTS = Object.freeze([
  ["Speed", "minecraft:speed"],
  ["Slowness", "minecraft:slowness"],
  ["Haste", "minecraft:haste"],
  ["Mining Fatigue", "minecraft:mining_fatigue"],
  ["Strength", "minecraft:strength"],
  ["Instant Health", "minecraft:instant_health"],
  ["Instant Damage", "minecraft:instant_damage"],
  ["Jump Boost", "minecraft:jump_boost"],
  ["Nausea", "minecraft:nausea"],
  ["Regeneration", "minecraft:regeneration"],
  ["Resistance", "minecraft:resistance"],
  ["Fire Resistance", "minecraft:fire_resistance"],
  ["Water Breathing", "minecraft:water_breathing"],
  ["Invisibility", "minecraft:invisibility"],
  ["Blindness", "minecraft:blindness"],
  ["Night Vision", "minecraft:night_vision"],
  ["Hunger", "minecraft:hunger"],
  ["Weakness", "minecraft:weakness"],
  ["Poison", "minecraft:poison"],
  ["Wither", "minecraft:wither"],
  ["Health Boost", "minecraft:health_boost"],
  ["Absorption", "minecraft:absorption"],
  ["Saturation", "minecraft:saturation"],
  ["Glowing", "minecraft:glowing"],
  ["Levitation", "minecraft:levitation"],
  ["Luck", "minecraft:luck"],
  ["Bad Luck", "minecraft:unluck"],
  ["Slow Falling", "minecraft:slow_falling"],
  ["Conduit Power", "minecraft:conduit_power"],
  ["Dolphin's Grace", "minecraft:dolphins_grace"],
  ["Bad Omen", "minecraft:bad_omen"],
  ["Hero of the Village", "minecraft:hero_of_the_village"],
  ["Darkness", "minecraft:darkness"],
  ["Wind Charged", "minecraft:wind_charged"],
  ["Weaving", "minecraft:weaving"],
  ["Oozing", "minecraft:oozing"],
  ["Infested", "minecraft:infested"],
  ["Raid Omen", "minecraft:raid_omen"],
  ["Trial Omen", "minecraft:trial_omen"],
]);
const registeredRuntimes = new WeakSet();
const runtimeThemes = new WeakMap();
const localCameraByEditor = new Map();

let activeWorkspace = null;
let activeElement = null;
let activeContainer = null;
let activeProcedureState = null;
let activeSaveHandler = null;
let activeHooks = {};
let activeSearchQuery = "";
let activeSearchInput = null;
let activeDependencyAnalysis = null;
let saveTimer = null;
let resizeObserver = null;
let variablesProvider = () => [];
let proceduresProvider = () => [];
let elementsProvider = () => [];
let retainedReferences = { gui: new Set(), effect: new Set() };
let lastSavedProcedureSnapshot = null;
let activeCameraKey = null;
let activePointerCleanup = null;
let activePointerPresenceHandler = null;
let activeRemoteParticipants = [];
let activeCursorLayer = null;
let changedBlockIds = new Set();

export function mountProcedureEditor({
  container,
  element,
  variables = [],
  procedures = [],
  elements = [],
  onSave,
  onTriggerChange,
  onNavigateProcedure,
  onDependencyInspect,
  onPointerPresence,
  participants = [],
  cameraKey,
} = {}) {
  const Blockly = globalThis.window?.Blockly;
  if (!Blockly || !container || !element) return null;

  disposeBlocklyEditor();
  registerBlocks(Blockly);
  ensureEditorStyles();

  activeContainer = container;
  activeElement = element;
  activeSaveHandler = onSave || null;
  activeCameraKey = String(cameraKey || element.id || "procedure");
  activePointerPresenceHandler = typeof onPointerPresence === "function" ? onPointerPresence : null;
  activeRemoteParticipants = Array.isArray(participants) ? participants : [];
  activeHooks = { onTriggerChange, onNavigateProcedure, onDependencyInspect };
  variablesProvider = providerFor(variables, []);
  elementsProvider = providerFor(elements, []);
  const procedureSource = typeof procedures === "function"
    ? procedures
    : (Array.isArray(procedures) && procedures.length ? procedures : (element.availableProcedures || []));
  proceduresProvider = () => normalizeProcedureCatalog(providerFor(procedureSource, [])(), element);

  const hadProcedureState = Boolean(element.procedureState);
  activeProcedureState = normalizeProcedureState(
    element.procedureState || {},
    element.triggerId || extractLegacyTriggerId(element.blocklyState) || "MANUAL",
  );
  const migratedReferences = migrateLegacyWorkspaceReferences(element.blocklyState);
  retainedReferences = migratedReferences.references;

  activeWorkspace = Blockly.inject(container, {
    toolbox: createToolbox(),
    theme: getTheme(Blockly),
    renderer: "zelos",
    grid: {
      spacing: 20,
      length: 3,
      colour: "#3a3540",
      snap: true,
    },
    move: {
      scrollbars: true,
      drag: true,
      wheel: true,
    },
    zoom: {
      controls: true,
      wheel: true,
      startScale: 0.82,
      maxScale: 1.6,
      minScale: 0.38,
      scaleSpeed: 1.12,
      pinch: true,
    },
    trashcan: true,
    sounds: false,
    oneBasedIndex: false,
    horizontalLayout: false,
    toolboxPosition: "start",
  });

  registerFlyoutCallbacks(Blockly, activeWorkspace);
  loadWorkspaceState(Blockly, activeWorkspace, migratedReferences.state);
  migrateLegacyEventBlocks(Blockly, activeWorkspace, hadProcedureState);
  lastSavedProcedureSnapshot = procedureSnapshot(
    Blockly.serialization.workspaces.save(activeWorkspace),
    activeProcedureState,
  );
  createEditorControls(Blockly, container);
  setupProcedurePresence(container, element);
  refreshDependencyWarnings();

  activeWorkspace.addChangeListener((event) => {
    if (event.type === Blockly.Events.FINISHED_LOADING) return;
    if (Blockly.Events.isUiEvent?.(event)) {
      renderProcedurePresence();
      return;
    }
    refreshDynamicBlockShape(event);
    for (const blockId of blockIdsFromEvent(event)) changedBlockIds.add(blockId);
    refreshDependencyWarnings();
    scheduleSave();
  });

  resizeObserver = new ResizeObserver(() => {
    if (!activeWorkspace) return;
    Blockly.svgResize(activeWorkspace);
    sizeSearchControl();
  });
  resizeObserver.observe(container);
  Blockly.svgResize(activeWorkspace);
  sizeSearchControl();
  requestAnimationFrame(() => {
    restoreBlocklyCamera(activeWorkspace, localCameraByEditor.get(activeCameraKey));
    renderProcedurePresence();
  });
  return activeWorkspace;
}

export function mountBlocklyEditor(options) {
  return mountProcedureEditor(options);
}

export function saveBlocklyState(onSave = activeSaveHandler) {
  const Blockly = globalThis.window?.Blockly;
  if (!activeWorkspace || !activeElement || !Blockly?.serialization) return null;
  const serialized = Blockly.serialization.workspaces.save(activeWorkspace);
  const procedureState = clone(normalizeProcedureState(activeProcedureState));
  const snapshot = procedureSnapshot(serialized, procedureState);
  const changed = snapshot !== lastSavedProcedureSnapshot;
  activeElement.blocklyState = serialized;
  activeElement.procedureState = procedureState;
  if (changed) {
    lastSavedProcedureSnapshot = snapshot;
    activeElement.updatedAt = new Date().toISOString();
    const blockIds = Array.from(changedBlockIds);
    changedBlockIds.clear();
    onSave?.(serialized, procedureState, { blockIds });
  }
  return { blocklyState: serialized, procedureState };
}

export function disposeBlocklyEditor(onSave = activeSaveHandler) {
  if (activeWorkspace && activeCameraKey) {
    const camera = readBlocklyCamera(activeWorkspace);
    if (camera) localCameraByEditor.set(activeCameraKey, camera);
  }
  if (activeWorkspace && activeElement) saveBlocklyState(onSave);
  globalThis.window?.clearTimeout(saveTimer);
  saveTimer = null;
  resizeObserver?.disconnect();
  resizeObserver = null;
  activeContainer?.querySelectorAll(".axoli-block-search").forEach((control) => control.remove());
  activeSearchInput = null;
  activePointerCleanup?.();
  activePointerCleanup = null;
  activePointerPresenceHandler?.(null);
  activePointerPresenceHandler = null;
  activeCursorLayer?.remove();
  activeCursorLayer = null;
  activeRemoteParticipants = [];
  activeCameraKey = null;
  activeContainer = null;
  activeWorkspace?.dispose();
  activeWorkspace = null;
  activeElement = null;
  activeProcedureState = null;
  activeSaveHandler = null;
  activeHooks = {};
  activeSearchQuery = "";
  activeDependencyAnalysis = null;
  variablesProvider = () => [];
  proceduresProvider = () => [];
  elementsProvider = () => [];
  retainedReferences = { gui: new Set(), effect: new Set() };
  lastSavedProcedureSnapshot = null;
  changedBlockIds = new Set();
}

export function blocklyUndo() {
  activeWorkspace?.undo(false);
}

export function blocklyRedo() {
  activeWorkspace?.undo(true);
}

export function blocklyCenter() {
  activeWorkspace?.zoomToFit();
}

export function getBlocklyWorkspace() {
  return activeWorkspace;
}

export function updateBlocklyRemotePresence(participants = []) {
  activeRemoteParticipants = Array.isArray(participants) ? participants : [];
  renderProcedurePresence();
}

export function flashBlocklyChanges(blockIds = [], color = "#ed6f9e") {
  if (!activeWorkspace) return;
  for (const blockId of new Set(blockIds)) {
    const root = activeWorkspace.getBlockById?.(blockId)?.getSvgRoot?.();
    if (!root) continue;
    root.style.setProperty("--presence", color);
    root.classList.remove("remote-change-flash");
    void root.getBoundingClientRect();
    root.classList.add("remote-change-flash");
    window.setTimeout(() => root.classList.remove("remote-change-flash"), 1000);
  }
}

export function readBlocklyCamera(workspace) {
  if (!workspace) return null;
  const scale = Number(workspace.getScale?.() ?? workspace.scale);
  const scrollX = Number(workspace.scrollX);
  const scrollY = Number(workspace.scrollY);
  if (![scale, scrollX, scrollY].every(Number.isFinite)) return null;
  return { scale, scrollX, scrollY };
}

export function restoreBlocklyCamera(workspace, camera) {
  if (!workspace || !camera) return false;
  const scale = Number(camera.scale);
  const scrollX = Number(camera.scrollX);
  const scrollY = Number(camera.scrollY);
  if (![scale, scrollX, scrollY].every(Number.isFinite)) return false;
  workspace.setScale?.(scale);
  workspace.scroll?.(scrollX, scrollY);
  return true;
}

export function getProcedureEditorState() {
  if (!activeElement || !activeProcedureState) return null;
  return {
    blocklyState: clone(activeElement.blocklyState),
    procedureState: clone(activeProcedureState),
    trigger: getCatalogTrigger(activeProcedureState.triggerId),
    dependencies: clone(activeDependencyAnalysis),
    searchQuery: activeSearchQuery,
  };
}

export function getProcedureTriggerState() {
  if (!activeProcedureState) return null;
  return {
    triggerId: activeProcedureState.triggerId,
    trigger: getCatalogTrigger(activeProcedureState.triggerId),
    dependencies: clone(activeDependencyAnalysis),
  };
}

export function setProcedureTrigger(triggerId, { save = true } = {}) {
  if (!activeProcedureState) return null;
  const trigger = getCatalogTrigger(triggerId);
  if (trigger.id === activeProcedureState.triggerId) return getProcedureTriggerState();
  activeProcedureState = { ...activeProcedureState, triggerId: trigger.id };
  if (activeElement) activeElement.procedureState = clone(activeProcedureState);
  updateTriggerControl();
  refreshDependencyWarnings();
  refreshSelectedDynamicFlyout();
  activeHooks.onTriggerChange?.(clone(activeProcedureState), trigger);
  if (save) saveBlocklyState();
  return getProcedureTriggerState();
}

export function setProcedureSignature(parameters = [], returnType = PROCEDURE_TYPES.void, { save = true } = {}) {
  if (!activeProcedureState) return null;
  activeProcedureState = normalizeProcedureState({
    ...activeProcedureState,
    parameters,
    returnType,
  });
  if (activeElement) activeElement.procedureState = clone(activeProcedureState);
  refreshAllProcedureBlocks();
  refreshDependencyWarnings();
  if (save) saveBlocklyState();
  return clone(activeProcedureState);
}

export function refreshProcedureCatalog(procedures = []) {
  proceduresProvider = () => normalizeProcedureCatalog(providerFor(procedures, [])(), activeElement);
  refreshAllProcedureBlocks();
  refreshToolboxForSearch();
  return proceduresProvider();
}

export function openProcedureSearch(query = "") {
  activeSearchQuery = String(query || "");
  if (activeSearchInput) activeSearchInput.value = activeSearchQuery;
  refreshToolboxForSearch();
  openSearchFlyout();
  activeSearchInput?.focus();
  return searchProcedureBlocks(activeSearchQuery);
}

export function searchProcedureBlocks(query, options = {}) {
  return searchProcedureCatalog(query, {
    procedures: options.procedures || proceduresProvider(),
    variables: options.variables || variablesProvider(),
    limit: options.limit,
  });
}

export function getProcedureTriggerCatalog() {
  return TRIGGER_CATALOG;
}

export function workspaceReferenceOptions(kind, elements = [], retained = []) {
  const normalizedKind = kind === "effect" ? "effect" : "gui";
  const options = normalizedKind === "effect" ? VANILLA_EFFECTS.map(([label, value]) => [label, value]) : [];
  const expectedType = normalizedKind === "effect" ? "effect" : "gui";
  for (const element of Array.isArray(elements) ? elements : []) {
    if (!element || element.type !== expectedType) continue;
    const value = String(element.registryName || element.name || "").trim();
    if (!value) continue;
    options.push([String(element.name || value).trim(), value]);
  }
  const knownValues = new Set(options.map(([, value]) => value));
  for (const retainedValue of retained || []) {
    const value = String(retainedValue || "").trim();
    if (!value || value === NO_OPTION || knownValues.has(value)) continue;
    options.push([`${value} (missing)`, value]);
    knownValues.add(value);
  }
  return uniqueDropdownOptions(options).length
    ? uniqueDropdownOptions(options)
    : [[normalizedKind === "gui" ? "no GUIs available" : "no effects available", NO_OPTION]];
}

export function migrateLegacyWorkspaceReferences(serialized) {
  const state = clone(serialized);
  const references = { gui: new Set(), effect: new Set() };
  walkSerialized(state, (value) => {
    const reference = REFERENCE_BLOCKS[value?.type];
    if (!reference) return;
    const legacyValue = serializedReferenceValue(value, reference.field);
    if (legacyValue) {
      value.fields = { ...(value.fields || {}), [reference.field]: legacyValue };
      references[reference.kind].add(legacyValue);
    }
    if (value.inputs && Object.prototype.hasOwnProperty.call(value.inputs, reference.field)) {
      delete value.inputs[reference.field];
      if (!Object.keys(value.inputs).length) delete value.inputs;
    }
  });
  return { state, references };
}

export function extractLegacyTriggerId(serialized) {
  const validIds = new Set(TRIGGER_CATALOG.map((trigger) => trigger.id));
  let found = null;
  walkSerialized(serialized, (value) => {
    if (found || !value || typeof value !== "object") return;
    if (value.type !== "axoli_event") return;
    const eventId = String(value.fields?.EVENT || "").toUpperCase();
    if (validIds.has(eventId)) found = eventId;
  });
  return found;
}

export {
  PROCEDURE_CATEGORIES,
  PROCEDURE_SCHEMA_VERSION,
  PROCEDURE_TARGET,
  PROCEDURE_TYPES,
  TRIGGER_CATALOG,
  analyzeProcedureDependencies,
  normalizeProcedureState,
  searchProcedureCatalog,
};

function registerBlocks(Blockly) {
  if (registeredRuntimes.has(Blockly)) return;
  registeredRuntimes.add(Blockly);

  const staticDefinitions = BLOCK_CATALOG
    .map((metadata) => metadata.definition)
    .filter(Boolean);
  Blockly.defineBlocksWithJsonArray(staticDefinitions);
  registerWorkspaceReferenceBlocks(Blockly);

  Blockly.Blocks.axoli_procedure_entry = {
    init() {
      const block = this;
      const triggerField = new Blockly.FieldDropdown(triggerOptions, (triggerId) => {
        globalThis.queueMicrotask?.(() => {
          if (!block.workspace || block.isDisposed?.()) return;
          setProcedureTrigger(triggerId);
        });
        return triggerId;
      });
      this.appendDummyInput("ENTRY_HEADER").appendField("Event trigger");
      this.appendDummyInput("GLOBAL_TRIGGER")
        .appendField("when")
        .appendField(triggerField, "TRIGGER");
      this.setNextStatement(true);
      this.setStyle("context_blocks");
      this.setTooltip(() => procedureEntryTooltip());
      this.setDeletable(false);
      this.setFieldValue(getCatalogTrigger(activeProcedureState?.triggerId).id, "TRIGGER");
      this.customContextMenu = (options) => {
        options.push({
          text: "Clear global trigger",
          enabled: activeProcedureState?.triggerId !== "MANUAL",
          callback: () => setProcedureTrigger("MANUAL"),
        });
      };
    },
  };

  Blockly.Blocks.axoli_event = {
    init() {
      this.appendDummyInput()
        .appendField("legacy trigger")
        .appendField(new Blockly.FieldDropdown(triggerOptions), "EVENT");
      this.setNextStatement(true);
      this.setStyle("context_blocks");
      this.setTooltip("Legacy Axoli event block. Loading converts a single legacy event to the global trigger selector.");
    },
  };

  registerWorkspaceVariableBlocks(Blockly);
  registerProcedureCallBlock(Blockly, false);
  registerProcedureCallBlock(Blockly, true);
  registerReturnBlock(Blockly);
  registerWorkspaceContextMenus(Blockly);

  for (const metadata of BLOCK_CATALOG) {
    const definition = Blockly.Blocks[metadata.type];
    if (definition) definition.axoliMetadata = metadata;
  }
}

function registerWorkspaceReferenceBlocks(Blockly) {
  Blockly.Blocks.axoli_open_menu = {
    init() {
      this.appendDummyInput("GUI_REFERENCE")
        .appendField("open GUI")
        .appendField(referenceDropdown(Blockly, this, "gui"), "SCREEN");
      this.appendValueInput("PLAYER")
        .setCheck(procedureTypeCheck(PROCEDURE_TYPES.player))
        .appendField("for");
      configureReferenceStatement(this, "gui_blocks", "Opens a generated menu for the selected server player.");
    },
  };

  Blockly.Blocks.axoli_apply_effect = {
    init() {
      this.appendDummyInput("EFFECT_REFERENCE")
        .appendField("apply")
        .appendField(referenceDropdown(Blockly, this, "effect"), "EFFECT");
      this.appendValueInput("ENTITY")
        .setCheck(procedureTypeCheck(PROCEDURE_TYPES.entity))
        .appendField("to");
      this.appendValueInput("TICKS")
        .setCheck(procedureTypeCheck(PROCEDURE_TYPES.number))
        .appendField("for")
        .appendField("ticks");
      configureReferenceStatement(this, "effects_blocks", "Applies the selected registered effect to a living entity.");
    },
  };

  Blockly.Blocks.axoli_remove_effect = {
    init() {
      this.appendDummyInput("EFFECT_REFERENCE")
        .appendField("remove")
        .appendField(referenceDropdown(Blockly, this, "effect"), "EFFECT");
      this.appendValueInput("ENTITY")
        .setCheck(procedureTypeCheck(PROCEDURE_TYPES.entity))
        .appendField("from");
      configureReferenceStatement(this, "effects_blocks", "Removes the selected registered effect from a living entity.");
    },
  };
}

function configureReferenceStatement(block, style, tooltip) {
  block.setPreviousStatement(true);
  block.setNextStatement(true);
  block.setInputsInline(true);
  block.setStyle(style);
  block.setTooltip(tooltip);
}

function referenceDropdown(Blockly, block, kind) {
  block.retainedReference_ = null;
  return new Blockly.FieldDropdown(
    () => currentReferenceOptions(kind, block.retainedReference_ || block.getFieldValue?.(kind === "gui" ? "SCREEN" : "EFFECT")),
    (value) => {
      block.retainedReference_ = value;
      return value;
    },
  );
}

function currentReferenceOptions(kind, selectedValue) {
  const retained = new Set(retainedReferences[kind] || []);
  if (selectedValue) retained.add(selectedValue);
  return workspaceReferenceOptions(kind, elementsProvider(), retained);
}

function registerWorkspaceVariableBlocks(Blockly) {
  Blockly.Blocks.axoli_get_project_variable = {
    init() {
      this.appendDummyInput()
        .appendField("workspace")
        .appendField(variableDropdown(Blockly, this), "VARIABLE");
      this.setOutput(true);
      this.setStyle("variables_blocks");
      this.setTooltip(() => workspaceVariableTooltip(this.getFieldValue("VARIABLE"), "Reads"));
      this.updateVariableType_ = () => updateWorkspaceVariableType(this, true);
      this.customContextMenu = (options) => addVariableCounterpartMenu(Blockly, this, options, "axoli_set_project_variable", "Create setter");
      this.setOnChange(() => this.updateVariableType_());
      this.updateVariableType_();
    },
  };

  Blockly.Blocks.axoli_set_project_variable = {
    init() {
      this.appendValueInput("VALUE")
        .appendField("set workspace")
        .appendField(variableDropdown(Blockly, this), "VARIABLE")
        .appendField("to");
      this.setPreviousStatement(true);
      this.setNextStatement(true);
      this.setStyle("variables_blocks");
      this.setTooltip(() => workspaceVariableTooltip(this.getFieldValue("VARIABLE"), "Writes"));
      this.updateVariableType_ = () => updateWorkspaceVariableType(this, false);
      this.customContextMenu = (options) => addVariableCounterpartMenu(Blockly, this, options, "axoli_get_project_variable", "Create getter");
      this.setOnChange(() => this.updateVariableType_());
      this.updateVariableType_();
    },
  };
}

function registerProcedureCallBlock(Blockly, returnsValue) {
  const type = returnsValue ? "axoli_call_procedure_value" : "axoli_call_procedure";
  Blockly.Blocks[type] = {
    init() {
      this.procedureId_ = null;
      this.savedSignature_ = null;
      const block = this;
      const dropdownField = new Blockly.FieldDropdown(
        function procedureOptions() {
          return procedureDropdownOptions(returnsValue, block.procedureId_, block.savedSignature_);
        },
        (nextId) => {
          block.procedureId_ = nextId;
          globalThis.queueMicrotask?.(() => {
            if (!block.workspace || block.isDisposed?.()) return;
            block.updateProcedureShape_(nextId);
          });
          return nextId;
        },
      );
      this.appendDummyInput("HEADER")
        .appendField(returnsValue ? "result of" : "call")
        .appendField(dropdownField, "PROCEDURE");
      if (returnsValue) this.setOutput(true);
      else {
        this.setPreviousStatement(true);
        this.setNextStatement(true);
      }
      this.setStyle("procedures_blocks");
      this.setTooltip(() => procedureCallTooltip(this.procedureId_, returnsValue));
      this.updateProcedureShape_ = (procedureId = this.getFieldValue("PROCEDURE")) => updateProcedureCallShape(this, procedureId, returnsValue);
      this.saveExtraState = () => saveProcedureCallState(this, returnsValue);
      this.loadExtraState = (state) => loadProcedureCallState(this, state, returnsValue);
      this.customContextMenu = (options) => addProcedureCallContextMenu(this, options);
      this.updateProcedureShape_();
    },
  };
}

function registerReturnBlock(Blockly) {
  Blockly.Blocks.axoli_return_value = {
    init() {
      this.appendValueInput("VALUE").appendField("return");
      this.setPreviousStatement(true);
      this.setStyle("procedures_blocks");
      this.setTooltip("Returns a typed value and stops the current procedure path.");
      this.updateReturnType_ = () => {
        const check = procedureTypeCheck(activeProcedureState?.returnType);
        this.getInput("VALUE")?.connection?.setCheck(check);
        this.setWarningText(
          activeProcedureState?.returnType === PROCEDURE_TYPES.void
            ? "This procedure has no return type. Set a signature before returning a value."
            : null,
          "axoli_return_type",
        );
      };
      this.setOnChange(() => this.updateReturnType_());
      this.updateReturnType_();
    },
  };
}

function registerWorkspaceContextMenus(Blockly) {
  const registry = Blockly.ContextMenuRegistry?.registry;
  const scope = Blockly.ContextMenuRegistry?.ScopeType?.WORKSPACE;
  if (!registry || !scope) return;
  const items = [
    {
      id: "axoli_search_procedure_blocks",
      displayText: "Search procedure blocks",
      callback: () => openProcedureSearch(activeSearchQuery),
      weight: 5,
    },
    {
      id: "axoli_add_procedure_entry",
      displayText: "Add procedure entry",
      callback: (menuScope) => createProcedureEntry(Blockly, menuScope?.workspace || activeWorkspace),
      preconditionFn: () => activeWorkspace?.getBlocksByType("axoli_procedure_entry", false).length ? "disabled" : "enabled",
      weight: 6,
    },
  ];
  for (const item of items) {
    try {
      registry.register({
        ...item,
        scopeType: scope,
        preconditionFn: item.preconditionFn || (() => activeWorkspace ? "enabled" : "hidden"),
      });
    } catch {
      // A shared Blockly runtime may already contain the Axoli menu item.
    }
  }
}

function registerFlyoutCallbacks(Blockly, workspace) {
  workspace.registerToolboxCategoryCallback(CALLBACKS.search, () => searchFlyoutContents());
  workspace.registerToolboxCategoryCallback(CALLBACKS.context, () => contextFlyoutContents());
  workspace.registerToolboxCategoryCallback(CALLBACKS.workspaceVariables, () => workspaceVariableFlyoutContents());
  workspace.registerToolboxCategoryCallback(CALLBACKS.procedures, () => procedureFlyoutContents());
  workspace.registerToolboxCategoryCallback(CALLBACKS.localVariables, (targetWorkspace) => {
    const callback = Blockly.Variables?.flyoutCategory || Blockly.VariablesDynamic?.flyoutCategory;
    return callback ? callback(targetWorkspace) : [];
  });
  for (const template of PROCEDURE_TEMPLATES) {
    workspace.registerButtonCallback?.(templateCallbackKey(template.id), () => applyProcedureTemplate(Blockly, workspace, template.id));
  }
  workspace.registerButtonCallback?.("CREATE_VARIABLE", (button) => {
    Blockly.Variables.createVariableButtonHandler(button.getTargetWorkspace(), null, "");
  });
}

function setupProcedurePresence(container, element) {
  activeCursorLayer = document.createElement("div");
  activeCursorLayer.className = "procedure-presence-layer";
  activeCursorLayer.setAttribute("aria-hidden", "true");
  container.appendChild(activeCursorLayer);

  let pressed = null;
  let hoverTimer = null;
  const publish = (event, state) => {
    const point = workspacePointFromPointer(event);
    if (!point) return;
    const blockId = blockIdFromEventTarget(event.target) || pressed?.blockId || null;
    const block = blockId ? activeWorkspace?.getBlockById?.(blockId) : null;
    const blockPosition = block?.getRelativeToSurfaceXY?.();
    const blockSize = block?.getHeightWidth?.();
    activePointerPresenceHandler?.({
      kind: "procedure",
      editorId: element.id,
      x: point.x,
      y: point.y,
      blockId,
      blockX: Number(blockPosition?.x),
      blockY: Number(blockPosition?.y),
      blockWidth: Number(blockSize?.width),
      blockHeight: Number(blockSize?.height),
      state,
      updatedAt: Date.now(),
    });
  };
  const pointerDown = (event) => {
    if (event.button !== 0) return;
    pressed = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      blockId: blockIdFromEventTarget(event.target),
    };
    publish(event, "pressed");
  };
  const pointerMove = (event) => {
    let state = "hover";
    if (pressed?.pointerId === event.pointerId && (event.buttons & 1) === 1) {
      const distance = Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y);
      state = distance >= 3 && pressed.blockId ? "dragging" : "pressed";
    }
    publish(event, state);
  };
  const pointerUp = (event) => {
    if (pressed?.pointerId !== event.pointerId) return;
    publish(event, pressed.blockId ? "click" : "hover");
    pressed = null;
    window.clearTimeout(hoverTimer);
    hoverTimer = window.setTimeout(() => publish(event, "hover"), 140);
  };
  const pointerLeave = (event) => {
    if (pressed?.pointerId === event.pointerId) return;
    activePointerPresenceHandler?.(null);
  };

  const textInput = (event) => {
    if (!(event.target instanceof HTMLInputElement) || !event.target.classList.contains("blocklyHtmlInput")) return;
    const block = activeWorkspace?.getSelected?.() || globalThis.window?.Blockly?.getSelected?.();
    const blockId = block?.id;
    const position = block?.getRelativeToSurfaceXY?.();
    const size = block?.getHeightWidth?.();
    if (!blockId || !position) return;
    activePointerPresenceHandler?.({
      kind: "procedure",
      editorId: element.id,
      blockId,
      blockX: Number(position.x),
      blockY: Number(position.y),
      blockWidth: Number(size?.width),
      blockHeight: Number(size?.height),
      text: event.target.value,
      state: "typing",
      updatedAt: Date.now(),
    });
  };

  container.addEventListener("pointerdown", pointerDown, true);
  container.addEventListener("pointermove", pointerMove, true);
  container.addEventListener("pointerup", pointerUp, true);
  container.addEventListener("pointercancel", pointerUp, true);
  container.addEventListener("pointerleave", pointerLeave, true);
  document.addEventListener("input", textInput, true);
  activePointerCleanup = () => {
    window.clearTimeout(hoverTimer);
    container.removeEventListener("pointerdown", pointerDown, true);
    container.removeEventListener("pointermove", pointerMove, true);
    container.removeEventListener("pointerup", pointerUp, true);
    container.removeEventListener("pointercancel", pointerUp, true);
    container.removeEventListener("pointerleave", pointerLeave, true);
    document.removeEventListener("input", textInput, true);
  };
  renderProcedurePresence();
}

function workspacePointFromPointer(event) {
  const canvas = activeWorkspace?.getCanvas?.();
  const matrix = canvas?.getScreenCTM?.();
  if (!matrix) return null;
  try {
    const point = canvas.ownerSVGElement.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;
    return point.matrixTransform(matrix.inverse());
  } catch {
    return null;
  }
}

function blockIdFromEventTarget(target) {
  const node = target instanceof Element ? target.closest("[data-id]") : null;
  return node?.getAttribute("data-id") || null;
}

function renderProcedurePresence() {
  if (!activeCursorLayer || !activeContainer || !activeWorkspace || !activeElement) return;
  const containerRect = activeContainer.getBoundingClientRect();
  const canvasMatrix = activeWorkspace.getCanvas?.()?.getScreenCTM?.();
  if (!canvasMatrix) return;

  const liveKeys = new Set();

  for (const participant of activeRemoteParticipants) {
    const cursor = participant?.cursor;
    if (participant?.isLocal || cursor?.kind !== "procedure" || cursor.editorId !== activeElement.id) continue;
    if ((!Number.isFinite(cursor.x) || !Number.isFinite(cursor.y)) && !Number.isFinite(cursor.blockX)) continue;
    const svg = activeWorkspace.getParentSvg?.();
    const point = svg?.createSVGPoint?.();
    if (!point) continue;
    point.x = Number.isFinite(cursor.x) ? cursor.x : cursor.blockX;
    point.y = Number.isFinite(cursor.y) ? cursor.y : cursor.blockY;
    const screenPoint = point.matrixTransform(canvasMatrix);
    const color = participant.user?.color || "#ed6f9e";
    const state = ["pressed", "dragging", "click"].includes(cursor.state) ? cursor.state : "hover";
    const key = String(participant.clientId);
    liveKeys.add(key);
    let marker = activeCursorLayer.querySelector(`[data-live-cursor="${CSS.escape(key)}"]`);
    if (!marker) {
      marker = document.createElement("div");
      marker.dataset.liveCursor = key;
      const arrow = document.createElement("span");
      arrow.className = "procedure-live-cursor-arrow";
      const label = document.createElement("span");
      label.className = "procedure-live-cursor-label";
      marker.append(arrow, label);
      activeCursorLayer.appendChild(marker);
    }
    marker.className = `procedure-live-cursor ${state}`;
    marker.style.setProperty("--presence", color);
    marker.style.transform = `translate3d(${screenPoint.x - containerRect.left}px, ${screenPoint.y - containerRect.top}px, 0)`;
    const label = marker.querySelector(".procedure-live-cursor-label");
    label.textContent = participant.user?.name || "Collaborator";

    const block = cursor.blockId ? activeWorkspace.getBlockById?.(cursor.blockId) : null;
    const root = block?.getSvgRoot?.();
    let outline = activeCursorLayer.querySelector(`[data-live-block="${CSS.escape(key)}"]`);
    if ((root || Number.isFinite(cursor.blockX)) && ["pressed", "dragging", "click"].includes(state)) {
      if (!outline) {
        outline = document.createElement("div");
        outline.dataset.liveBlock = key;
        activeCursorLayer.appendChild(outline);
      }
      const bounds = root?.getBoundingClientRect?.();
      const blockPoint = Number.isFinite(cursor.blockX) && Number.isFinite(cursor.blockY)
        ? screenPointForWorkspace(svg, canvasMatrix, cursor.blockX, cursor.blockY)
        : null;
      const scale = Math.hypot(canvasMatrix.a, canvasMatrix.b) || 1;
      outline.className = `procedure-live-block ${state}`;
      outline.style.setProperty("--presence", color);
      outline.style.left = `${(blockPoint?.x ?? bounds?.left ?? containerRect.left) - containerRect.left}px`;
      outline.style.top = `${(blockPoint?.y ?? bounds?.top ?? containerRect.top) - containerRect.top}px`;
      outline.style.width = `${Number.isFinite(cursor.blockWidth) ? cursor.blockWidth * scale : bounds?.width || 1}px`;
      outline.style.height = `${Number.isFinite(cursor.blockHeight) ? cursor.blockHeight * scale : bounds?.height || 1}px`;
    } else outline?.remove();

    let typing = activeCursorLayer.querySelector(`[data-live-typing="${CSS.escape(key)}"]`);
    if (cursor.state === "typing" && cursor.text != null && (root || Number.isFinite(cursor.blockX))) {
      if (!typing) {
        typing = document.createElement("div");
        typing.dataset.liveTyping = key;
        typing.className = "procedure-live-typing";
        activeCursorLayer.appendChild(typing);
      }
      const bounds = root?.getBoundingClientRect?.();
      const blockPoint = Number.isFinite(cursor.blockX) && Number.isFinite(cursor.blockY)
        ? screenPointForWorkspace(svg, canvasMatrix, cursor.blockX, cursor.blockY)
        : null;
      typing.style.setProperty("--presence", color);
      typing.style.left = `${(blockPoint?.x ?? bounds?.left ?? containerRect.left) - containerRect.left}px`;
      const typingTop = blockPoint
        ? blockPoint.y - containerRect.top + (bounds?.height || 28)
        : (bounds?.bottom ?? containerRect.top) - containerRect.top;
      typing.style.top = `${typingTop + 4}px`;
      typing.textContent = `${participant.user?.name || "Collaborator"}: ${cursor.text}`;
    } else typing?.remove();
  }

  activeCursorLayer.querySelectorAll("[data-live-cursor]").forEach((node) => {
    if (!liveKeys.has(node.dataset.liveCursor)) node.remove();
  });
  activeCursorLayer.querySelectorAll("[data-live-block]").forEach((node) => {
    if (!liveKeys.has(node.dataset.liveBlock)) node.remove();
  });
  activeCursorLayer.querySelectorAll("[data-live-typing]").forEach((node) => {
    if (!liveKeys.has(node.dataset.liveTyping)) node.remove();
  });
}

function screenPointForWorkspace(svg, matrix, x, y) {
  const point = svg?.createSVGPoint?.();
  if (!point) return null;
  point.x = x;
  point.y = y;
  return point.matrixTransform(matrix);
}

function blockIdsFromEvent(event) {
  const ids = [];
  if (typeof event?.blockId === "string") ids.push(event.blockId);
  for (const id of Array.isArray(event?.ids) ? event.ids : []) {
    if (typeof id === "string") ids.push(id);
  }
  return ids;
}

function loadWorkspaceState(Blockly, workspace, serialized) {
  const workspaceState = serialized?.workspace && !serialized?.blocks
    ? serialized.workspace
    : serialized;
  if (workspaceState) {
    try {
      Blockly.serialization.workspaces.load(workspaceState, workspace);
      return;
    } catch (error) {
      console.warn("Could not restore Blockly procedure state", error);
    }
  }
  seedWorkspace(Blockly, workspace);
}

function migrateLegacyEventBlocks(Blockly, workspace, hadProcedureState) {
  const eventBlocks = workspace.getBlocksByType("axoli_event", false);
  if (!eventBlocks.length) return;
  if (!hadProcedureState) {
    const legacyTrigger = getCatalogTrigger(eventBlocks[0].getFieldValue("EVENT"));
    activeProcedureState = { ...activeProcedureState, triggerId: legacyTrigger.id };
  }
  if (eventBlocks.length !== 1) {
    for (const block of eventBlocks) {
      block.setWarningText("Multiple legacy event roots cannot be folded into one global trigger. Split them into separate procedures.", "axoli_legacy_trigger");
    }
    return;
  }

  Blockly.Events.disable();
  try {
    const legacy = eventBlocks[0];
    const location = legacy.getRelativeToSurfaceXY();
    const next = legacy.getNextBlock();
    legacy.nextConnection?.disconnect();
    const entry = createProcedureEntry(Blockly, workspace, location);
    if (next?.previousConnection && entry?.nextConnection) entry.nextConnection.connect(next.previousConnection);
    legacy.dispose(false);
  } finally {
    Blockly.Events.enable();
  }
}

function createEditorControls(Blockly, container) {
  activeSearchInput = createSearchControl(container);
  updateTriggerControl();
  requestAnimationFrame(() => {
    sizeSearchControl();
    Blockly.svgResize(activeWorkspace);
  });
}

function createSearchControl(container) {
  const wrapper = document.createElement("div");
  wrapper.className = "axoli-block-search";
  wrapper.setAttribute("role", "search");

  const input = document.createElement("input");
  input.type = "search";
  input.placeholder = "Search blocks";
  input.setAttribute("aria-label", "Search procedure blocks");
  input.autocomplete = "off";
  input.spellcheck = false;

  const count = document.createElement("span");
  count.className = "axoli-block-search-count";
  count.setAttribute("aria-live", "polite");

  input.addEventListener("input", () => {
    activeSearchQuery = input.value;
    const result = searchProcedureBlocks(activeSearchQuery);
    count.textContent = activeSearchQuery ? String(result.total) : "";
    refreshToolboxForSearch();
    openSearchFlyout();
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      input.value = "";
      activeSearchQuery = "";
      count.textContent = "";
      refreshToolboxForSearch();
      event.stopPropagation();
    } else if (event.key === "Enter") {
      openSearchFlyout();
      event.preventDefault();
    }
  });

  wrapper.append(input, count);
  container.appendChild(wrapper);
  return input;
}

function updateTriggerControl() {
  if (!activeWorkspace || !activeProcedureState) return;
  const trigger = getCatalogTrigger(activeProcedureState.triggerId);
  const missingCount = activeDependencyAnalysis?.missing?.length || 0;
  for (const entry of activeWorkspace.getBlocksByType("axoli_procedure_entry", false)) {
    if (entry.getFieldValue("TRIGGER") !== trigger.id) {
      const Blockly = globalThis.window?.Blockly;
      Blockly?.Events?.disable();
      try {
        entry.setFieldValue(trigger.id, "TRIGGER");
      } finally {
        Blockly?.Events?.enable();
      }
    }
    entry.setWarningText(
      missingCount ? `Selected trigger does not provide: ${activeDependencyAnalysis.missing.join(", ")}.` : null,
      "axoli_trigger_context",
    );
  }
}

function refreshToolboxForSearch() {
  if (!activeWorkspace) return;
  try {
    activeWorkspace.updateToolbox(createToolbox(activeSearchQuery));
    sizeSearchControl();
  } catch (error) {
    console.warn("Could not refresh the Blockly toolbox", error);
  }
}

function createToolbox(query = "") {
  const search = String(query || "").trim();
  if (search) {
    const result = searchProcedureBlocks(search);
    return {
      kind: "categoryToolbox",
      contents: [
        dynamicCategory("Search", "context_category", CALLBACKS.search),
        ...result.categories.map((categoryEntry) => category(
          categoryEntry.label,
          categoryEntry.style,
          categoryEntry.results.map(searchResultToolboxItem).filter(Boolean),
        )),
      ],
    };
  }

  const staticCategory = (categoryId) => {
    const metadata = getProcedureCategory(categoryId);
    const contents = [...NATIVE_BLOCK_CATALOG, ...BLOCK_CATALOG]
      .filter((entry) => entry.categoryId === categoryId && !entry.deprecated && !entry.legacy)
      .map((entry) => toolboxBlock(entry.type));
    return category(metadata.label, metadata.style, contents);
  };

  return {
    kind: "categoryToolbox",
    contents: [
      dynamicCategory("Search", "context_category", CALLBACKS.search),
      category("Templates", "procedure_category", PROCEDURE_TEMPLATES.map((template) => ({
        kind: "button",
        text: template.label,
        callbackKey: templateCallbackKey(template.id),
      }))),
      dynamicCategory("Trigger context", "context_category", CALLBACKS.context),
      staticCategory("flow"),
      staticCategory("logic"),
      staticCategory("math"),
      staticCategory("text"),
      { kind: "sep" },
      staticCategory("world"),
      staticCategory("entity"),
      staticCategory("player"),
      staticCategory("item"),
      staticCategory("effects"),
      staticCategory("gui"),
      { kind: "sep" },
      dynamicCategory("Workspace variables", "variable_category", CALLBACKS.workspaceVariables),
      dynamicCategory("Local variables", "variable_category", CALLBACKS.localVariables),
      dynamicCategory("Procedures", "procedure_category", CALLBACKS.procedures),
    ],
  };
}

function templateCallbackKey(id) {
  return `AXOLI_TEMPLATE_${String(id).toUpperCase()}`;
}

function applyProcedureTemplate(Blockly, workspace, templateId) {
  const state = procedureTemplateState(templateId);
  if (!state || !Blockly.serialization?.blocks?.append) return null;
  const existing = new Set(workspace.getAllBlocks(false).map((block) => block.id));
  Blockly.Events.setGroup(true);
  try {
    Blockly.serialization.blocks.append(state, workspace);
    const created = workspace.getTopBlocks(false).find((block) => !existing.has(block.id));
    const entry = workspace.getBlocksByType("axoli_procedure_entry", false)[0];
    if (created && entry?.nextConnection && !entry.getNextBlock() && created.previousConnection) {
      entry.nextConnection.connect(created.previousConnection);
    } else if (created) {
      const entryLocation = entry?.getRelativeToSurfaceXY?.() || { x: 260, y: 70 };
      const offset = workspace.getTopBlocks(false).filter((block) => block !== entry).length;
      const location = created.getRelativeToSurfaceXY();
      created.moveBy(entryLocation.x + 40 - location.x, entryLocation.y + 90 + offset * 26 - location.y);
    }
    scheduleSave();
    return created || null;
  } finally {
    Blockly.Events.setGroup(false);
  }
}

function procedureTemplateState(templateId) {
  const player = () => ({ type: "axoli_event_player" });
  const position = () => ({ type: "axoli_context_position" });
  const level = () => ({ type: "axoli_context_level" });
  if (templateId === "sneak_open_gui") {
    const gui = workspaceReferenceOptions("gui", elementsProvider())[0]?.[1] || NO_OPTION;
    return {
      type: "controls_if",
      inputs: {
        IF0: { block: { type: "axoli_player_sneaking", inputs: { PLAYER: { block: player() } } } },
        DO0: { block: { type: "axoli_open_menu", fields: { SCREEN: gui }, inputs: { PLAYER: { block: player() } } } },
      },
    };
  }
  if (templateId === "chance_particles") {
    return {
      type: "controls_if",
      inputs: {
        IF0: { block: { type: "axoli_random_chance_value", inputs: { CHANCE: { shadow: { type: "math_number", fields: { NUM: 25 } } } } } },
        DO0: { block: { type: "axoli_spawn_particle_at", inputs: {
          PARTICLE: { shadow: { type: "text", fields: { TEXT: "minecraft:happy_villager" } } },
          COUNT: { shadow: { type: "math_number", fields: { NUM: 12 } } },
          POSITION: { block: position() },
        } } },
      },
    };
  }
  if (templateId === "heal_player") {
    return { type: "axoli_heal_target", inputs: { ENTITY: { block: player() }, AMOUNT: { shadow: { type: "math_number", fields: { NUM: 4 } } } } };
  }
  if (templateId === "send_message") {
    return { type: "axoli_message_player", inputs: {
      MESSAGE: { shadow: { type: "text", fields: { TEXT: "Hello from Axoli" } } },
      PLAYER: { block: player() },
    } };
  }
  if (templateId === "replace_block") {
    return { type: "axoli_set_block_at", inputs: {
      BLOCK: { shadow: { type: "text", fields: { TEXT: "minecraft:gold_block" } } },
      POSITION: { block: position() },
      LEVEL: { block: level() },
    } };
  }
  if (templateId === "give_reward") {
    return { type: "axoli_give_stack", inputs: {
      STACK: { block: { type: "axoli_create_item_stack", inputs: {
        ITEM: { shadow: { type: "text", fields: { TEXT: "minecraft:diamond" } } },
        COUNT: { shadow: { type: "math_number", fields: { NUM: 1 } } },
      } } },
      PLAYER: { block: player() },
    } };
  }
  return null;
}

function category(name, categorystyle, contents) {
  return { kind: "category", name, categorystyle, contents };
}

function dynamicCategory(name, categorystyle, custom) {
  return { kind: "category", name, categorystyle, custom };
}

function toolboxBlock(type, fields = {}) {
  const metadata = getProcedureBlock(type);
  const item = { kind: "block", type };
  const reference = REFERENCE_BLOCKS[type];
  const resolvedFields = { ...fields };
  if (reference && !resolvedFields[reference.field]) {
    resolvedFields[reference.field] = currentReferenceOptions(reference.kind)[0][1];
  }
  if (Object.keys(resolvedFields).length) item.fields = resolvedFields;
  if (metadata?.defaults && Object.keys(metadata.defaults).length) {
    const inputDefaults = Object.entries(metadata.defaults)
      .filter(([name]) => name !== reference?.field)
      .map(([name, shadow]) => [name, { shadow }]);
    if (inputDefaults.length) item.inputs = Object.fromEntries(inputDefaults);
  }
  return item;
}

function searchResultToolboxItem(result) {
  if (result.kind === "procedure") return toolboxBlock("axoli_call_procedure", { PROCEDURE: result.procedure.id });
  if (result.kind === "variable") return toolboxBlock("axoli_get_project_variable", { VARIABLE: result.variable.id });
  return toolboxBlock(result.type);
}

function searchFlyoutContents() {
  const result = searchProcedureBlocks(activeSearchQuery);
  if (!activeSearchQuery.trim()) return [flyoutLabel("Type in Search blocks")];
  if (!result.results.length) return [flyoutLabel("No matching blocks")];
  const contents = [];
  for (const categoryEntry of result.categories) {
    contents.push(flyoutLabel(categoryEntry.label));
    contents.push(...categoryEntry.results.map(searchResultToolboxItem).filter(Boolean));
  }
  return contents;
}

function contextFlyoutContents() {
  const trigger = getCatalogTrigger(activeProcedureState?.triggerId);
  const provided = new Set(trigger.provides.map((dependency) => dependency.id));
  for (const parameter of activeProcedureState?.parameters || []) {
    const type = normalizeProcedureType(parameter.type);
    const dependencies = {
      [PROCEDURE_TYPES.level]: ["level"],
      [PROCEDURE_TYPES.position]: ["position"],
      [PROCEDURE_TYPES.entity]: ["entity", "level", "position"],
      [PROCEDURE_TYPES.player]: ["player", "entity", "level", "position"],
      [PROCEDURE_TYPES.item]: ["itemStack"],
    }[type] || [];
    dependencies.forEach((dependency) => provided.add(dependency));
  }
  const blocks = BLOCK_CATALOG
    .filter((entry) => entry.categoryId === "context" && entry.type !== "axoli_procedure_entry" && !entry.deprecated)
    .filter((entry) => entry.requires.every((dependency) => provided.has(dependency)))
    .map((entry) => toolboxBlock(entry.type));
  return blocks.length ? blocks : [flyoutLabel("No trigger values available")];
}

function workspaceVariableFlyoutContents() {
  const variables = normalizedWorkspaceVariables();
  if (!variables.length) return [flyoutLabel("No workspace variables")];
  return variables.flatMap((variable) => [
    toolboxBlock("axoli_get_project_variable", { VARIABLE: variable.id }),
    toolboxBlock("axoli_set_project_variable", { VARIABLE: variable.id }),
  ]);
}

function procedureFlyoutContents() {
  const procedures = proceduresProvider();
  const contents = [];
  for (const procedure of procedures) {
    contents.push(toolboxBlock("axoli_call_procedure", { PROCEDURE: procedure.id }));
    if (procedure.returnType !== PROCEDURE_TYPES.void) {
      contents.push(toolboxBlock("axoli_call_procedure_value", { PROCEDURE: procedure.id }));
    }
  }
  if (activeProcedureState?.returnType !== PROCEDURE_TYPES.void) contents.push(toolboxBlock("axoli_return_value"));
  return contents.length ? contents : [flyoutLabel("No procedures available")];
}

function flyoutLabel(text) {
  return { kind: "label", text };
}

function openSearchFlyout() {
  if (!activeWorkspace) return;
  const toolbox = activeWorkspace.getToolbox?.();
  const searchCategory = toolbox?.getToolboxItems?.().find((item) => item.getName?.() === "Search");
  if (searchCategory && toolbox.setSelectedItem) {
    toolbox.setSelectedItem(searchCategory);
    return;
  }
  activeWorkspace.getFlyout?.()?.show?.(searchFlyoutContents());
}

function refreshSelectedDynamicFlyout() {
  const toolbox = activeWorkspace?.getToolbox?.();
  const selected = toolbox?.getSelectedItem?.();
  const name = selected?.getName?.();
  if (["Trigger context", "Workspace variables", "Procedures", "Search"].includes(name)) {
    toolbox.refreshSelection?.();
  }
}

function refreshDependencyWarnings() {
  if (!activeWorkspace || !activeProcedureState) return;
  const blocks = activeWorkspace.getAllBlocks(false);
  activeDependencyAnalysis = analyzeProcedureDependencies(
    blocks.map((block) => block.type),
    activeProcedureState.triggerId,
    { parameters: activeProcedureState.parameters },
  );

  for (const block of blocks) {
    const missing = new Set(activeDependencyAnalysis.missingByBlock[block.type] || []);
    if (["axoli_get_project_variable", "axoli_set_project_variable"].includes(block.type)) {
      const variable = workspaceVariableById(block.getFieldValue("VARIABLE"));
      if (variable?.scope === "player" && !activeDependencyAnalysis.provided.includes("player")) missing.add("player");
      if (variable?.scope === "world" && !activeDependencyAnalysis.provided.includes("level")) missing.add("level");
    }
    if (["axoli_call_procedure", "axoli_call_procedure_value"].includes(block.type) && !procedureForCall(block)) {
      missing.add("procedure definition");
    }
    block.setWarningText(
      missing.size ? `Selected trigger does not provide: ${[...missing].join(", ")}.` : null,
      "axoli_dependency",
    );
  }
  updateTriggerControl();
  activeHooks.onDependencyInspect?.(clone(activeDependencyAnalysis));
}

function refreshDynamicBlockShape(event) {
  if (!activeWorkspace || !event) return;
  const block = event.blockId ? activeWorkspace.getBlockById(event.blockId) : null;
  block?.updateVariableType_?.();
  if (block?.updateProcedureShape_ && event.name === "PROCEDURE") block.updateProcedureShape_();
  block?.updateReturnType_?.();
}

function refreshAllProcedureBlocks() {
  if (!activeWorkspace) return;
  for (const block of activeWorkspace.getAllBlocks(false)) {
    block.updateProcedureShape_?.();
    block.updateReturnType_?.();
  }
  refreshSelectedDynamicFlyout();
}

function updateProcedureCallShape(block, procedureId, returnsValue) {
  const procedure = procedureById(procedureId) || block.savedSignature_;
  block.procedureId_ = procedureId || NO_OPTION;
  const parameters = procedure?.parameters || [];
  const wantedInputs = new Set(parameters.map((parameter) => parameterInputName(parameter.id)));
  for (const input of [...block.inputList]) {
    if (input.name.startsWith("ARG_") && !wantedInputs.has(input.name)) block.removeInput(input.name, true);
  }
  for (const parameter of parameters) {
    const inputName = parameterInputName(parameter.id);
    let input = block.getInput(inputName);
    if (!input) input = block.appendValueInput(inputName).appendField(parameter.name);
    input.connection?.setCheck(procedureTypeCheck(parameter.type));
  }
  block.setInputsInline(parameters.length <= 1);
  if (returnsValue) block.outputConnection?.setCheck(procedureTypeCheck(procedure?.returnType));
  block.savedSignature_ = procedure ? clone(procedure) : block.savedSignature_;
  if (block.rendered) block.render();
}

function saveProcedureCallState(block, returnsValue) {
  const procedure = procedureForCall(block) || block.savedSignature_;
  return {
    schemaVersion: 1,
    procedureId: block.getFieldValue("PROCEDURE") || block.procedureId_ || NO_OPTION,
    parameters: clone(procedure?.parameters || []),
    returnType: returnsValue ? (procedure?.returnType || PROCEDURE_TYPES.any) : PROCEDURE_TYPES.void,
  };
}

function loadProcedureCallState(block, state, returnsValue) {
  const source = state && typeof state === "object" ? state : {};
  block.procedureId_ = String(source.procedureId || NO_OPTION);
  block.savedSignature_ = {
    id: block.procedureId_,
    name: String(source.name || "Missing procedure"),
    parameters: normalizeProcedureState({ parameters: source.parameters }).parameters,
    returnType: normalizeProcedureType(source.returnType, returnsValue ? PROCEDURE_TYPES.any : PROCEDURE_TYPES.void),
  };
  block.updateProcedureShape_?.(block.procedureId_);
}

function addProcedureCallContextMenu(block, options) {
  const procedureId = block.getFieldValue("PROCEDURE") || block.procedureId_;
  options.push({
    text: "Open called procedure",
    enabled: Boolean(procedureById(procedureId) && activeHooks.onNavigateProcedure),
    callback: () => activeHooks.onNavigateProcedure?.(procedureId),
  });
  options.push({
    text: "Refresh procedure signature",
    enabled: Boolean(procedureById(procedureId)),
    callback: () => block.updateProcedureShape_?.(procedureId),
  });
}

function procedureCallTooltip(procedureId, returnsValue) {
  const procedure = procedureById(procedureId);
  if (!procedure) return "Calls a custom procedure. The saved typed signature is retained when its source is unavailable.";
  const signature = procedure.parameters.map((parameter) => `${parameter.name}: ${parameter.type}`).join(", ") || "no parameters";
  return `${returnsValue ? "Reads" : "Calls"} ${procedure.name} (${signature})${returnsValue ? ` -> ${procedure.returnType}` : ""}.`;
}

function procedureDropdownOptions(returnsValue, selectedId, savedSignature) {
  const procedures = proceduresProvider().filter((procedure) => !returnsValue || procedure.returnType !== PROCEDURE_TYPES.void);
  const options = procedures.map((procedure) => [truncate(procedure.name, 30), procedure.id]);
  if (selectedId && selectedId !== NO_OPTION && !procedures.some((procedure) => procedure.id === selectedId)) {
    options.push([truncate(savedSignature?.name || "Missing procedure", 30), selectedId]);
  }
  return options.length ? options : [["no procedures", NO_OPTION]];
}

function procedureForCall(block) {
  return procedureById(block.getFieldValue?.("PROCEDURE") || block.procedureId_);
}

function procedureById(id) {
  return proceduresProvider().find((procedure) => procedure.id === id) || null;
}

function parameterInputName(id) {
  return `ARG_${String(id || "value").replace(/[^A-Za-z0-9_]/g, "_")}`;
}

function variableDropdown(Blockly, block) {
  return new Blockly.FieldDropdown(workspaceVariableOptions, (value) => {
    globalThis.queueMicrotask?.(() => block.updateVariableType_?.());
    return value;
  });
}

function updateWorkspaceVariableType(block, getter) {
  const variable = workspaceVariableById(block.getFieldValue("VARIABLE"));
  const check = procedureTypeCheck(variable?.type);
  if (getter) block.outputConnection?.setCheck(check);
  else block.getInput("VALUE")?.connection?.setCheck(check);
}

function workspaceVariableOptions() {
  const variables = normalizedWorkspaceVariables();
  if (!variables.length) return [["no variables", NO_OPTION]];
  return variables.map((variable) => [truncate(variable.name, 26), variable.id]);
}

function normalizedWorkspaceVariables() {
  const values = variablesProvider();
  if (!Array.isArray(values)) return [];
  return values.filter(Boolean).map((variable, index) => ({
    id: String(variable.id || `variable-${index}`),
    name: String(variable.name || `variable_${index + 1}`),
    type: normalizeProcedureType(variable.type),
    scope: String(variable.scope || "global"),
  }));
}

function workspaceVariableById(id) {
  return normalizedWorkspaceVariables().find((variable) => variable.id === id) || null;
}

function workspaceVariableTooltip(id, verb) {
  const variable = workspaceVariableById(id);
  if (!variable) return `${verb} a typed Axoli workspace variable.`;
  return `${verb} ${variable.name}: ${variable.type} (${variable.scope} scope).`;
}

function addVariableCounterpartMenu(Blockly, block, options, counterpartType, text) {
  options.push({
    text,
    enabled: Boolean(workspaceVariableById(block.getFieldValue("VARIABLE"))),
    callback: () => {
      const counterpart = activeWorkspace?.newBlock(counterpartType);
      if (!counterpart) return;
      counterpart.setFieldValue(block.getFieldValue("VARIABLE"), "VARIABLE");
      counterpart.initSvg();
      counterpart.render();
      const location = block.getRelativeToSurfaceXY();
      counterpart.moveBy(location.x + 36, location.y + 36);
    },
  });
}

function getTheme(Blockly) {
  const cached = runtimeThemes.get(Blockly);
  if (cached) return cached;
  const styles = {
    context_blocks: blockStyle("#d95d8d", "#ad416d"),
    flow_blocks: blockStyle("#d89049", "#ad6930"),
    logic_blocks: blockStyle("#5c89cc", "#416cad"),
    math_blocks: blockStyle("#4c9ca9", "#357c87"),
    text_blocks: blockStyle("#56a36d", "#3e7e51"),
    world_blocks: blockStyle("#5b9b68", "#3f7c4b"),
    entity_blocks: blockStyle("#bd685f", "#994b44"),
    player_blocks: blockStyle("#4c9ca9", "#357c87"),
    item_blocks: blockStyle("#a67b52", "#805b39"),
    effects_blocks: blockStyle("#8a68bb", "#684a96"),
    gui_blocks: blockStyle("#cc6e9c", "#a04d78"),
    variables_blocks: blockStyle("#a45aa8", "#7e4083"),
    procedures_blocks: blockStyle("#d2618f", "#a33f6b"),
  };
  const categoryStyles = Object.fromEntries(PROCEDURE_CATEGORIES.map((categoryEntry) => [
    categoryEntry.style,
    { colour: categoryEntry.colour },
  ]));
  const theme = Blockly.Theme.defineTheme("axoliProcedureDark", {
    base: Blockly.Themes.Classic,
    blockStyles: styles,
    categoryStyles,
    componentStyles: {
      workspaceBackgroundColour: "#151319",
      toolboxBackgroundColour: "#211d26",
      toolboxForegroundColour: "#e9e4eb",
      flyoutBackgroundColour: "#29242e",
      flyoutForegroundColour: "#e9e4eb",
      flyoutOpacity: 0.98,
      scrollbarColour: "#5c5363",
      scrollbarOpacity: 0.65,
      insertionMarkerColour: "#f47aa7",
      insertionMarkerOpacity: 0.45,
      cursorColour: "#f6a4c1",
      selectedGlowColour: "#f47aa7",
      selectedGlowOpacity: 0.3,
      replacementGlowColour: "#65c8b8",
      replacementGlowOpacity: 0.35,
    },
    fontStyle: {
      family: "Inter, Segoe UI, sans-serif",
      weight: "600",
      size: 10,
    },
    startHats: true,
  });
  runtimeThemes.set(Blockly, theme);
  return theme;
}

function blockStyle(primary, tertiary) {
  return { colourPrimary: primary, colourSecondary: tertiary, colourTertiary: tertiary };
}

function triggerOptions() {
  return TRIGGER_CATALOG.map((trigger) => [trigger.label, trigger.id]);
}

function procedureEntryTooltip() {
  const trigger = getCatalogTrigger(activeProcedureState?.triggerId);
  const details = [
    trigger.description,
    `${trigger.side} / ${trigger.bus}`,
    trigger.eventClass || trigger.hook || "Direct procedure call",
    `Provides: ${trigger.provides.map((dependency) => dependency.id).join(", ") || "typed parameters"}`,
  ];
  if (trigger.cancellable) details.push("This event can be cancelled.");
  if (trigger.frequency !== "ON_EVENT") details.push(`Frequency: ${trigger.frequency}`);
  return details.filter(Boolean).join("\n");
}

function seedWorkspace(Blockly, workspace) {
  Blockly.Events.disable();
  try {
    createProcedureEntry(Blockly, workspace, { x: 48, y: 48 });
  } finally {
    Blockly.Events.enable();
  }
}

function createProcedureEntry(Blockly, workspace, location = { x: 48, y: 48 }) {
  if (!workspace) return null;
  const existing = workspace.getBlocksByType("axoli_procedure_entry", false)[0];
  if (existing) return existing;
  const entry = workspace.newBlock("axoli_procedure_entry");
  entry.initSvg();
  entry.render();
  const x = Number.isFinite(Number(location.x)) ? Number(location.x) : 48;
  const y = Number.isFinite(Number(location.y)) ? Number(location.y) : 48;
  entry.moveBy(x, y);
  return entry;
}

function scheduleSave() {
  globalThis.window?.clearTimeout(saveTimer);
  saveTimer = globalThis.window?.setTimeout(() => saveBlocklyState(), 300);
}

function providerFor(value, fallback) {
  if (typeof value === "function") return () => value() ?? fallback;
  return () => value ?? fallback;
}

function refreshProcedureSearchCount() {
  const count = activeContainer?.querySelector(".axoli-block-search-count");
  if (count) count.textContent = activeSearchQuery ? String(searchProcedureBlocks(activeSearchQuery).total) : "";
}

function sizeSearchControl() {
  const control = activeContainer?.querySelector(".axoli-block-search");
  const toolbox = activeContainer?.querySelector(".blocklyToolbox, .blocklyToolboxDiv");
  if (!control || !toolbox) return;
  const width = Math.max(150, Math.min(238, toolbox.getBoundingClientRect().width - 12));
  control.style.width = `${width}px`;
  refreshProcedureSearchCount();
}

function ensureEditorStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `
    .blockly-host .blocklyTreeRoot,
    .blockly-host .blocklyToolboxCategoryGroup {
      box-sizing: border-box;
      padding-top: 39px !important;
    }
    .blockly-host .blocklyText { font-size: 10px !important; }
    .axoli-block-search {
      position: absolute; z-index: 71; top: 6px; left: 6px; display: grid;
      grid-template-columns: minmax(0, 1fr) auto; align-items: center; height: 29px;
      box-sizing: border-box; border: 1px solid #46404b; border-radius: 4px;
      background: #17141b; box-shadow: 0 2px 7px rgba(0, 0, 0, .25);
    }
    .axoli-block-search:focus-within { border-color: #d2618f; }
    .axoli-block-search input {
      min-width: 0; width: 100%; height: 27px; border: 0; outline: 0;
      background: transparent; color: #eee9ef; padding: 0 7px; font: 600 10px Inter, Segoe UI, sans-serif;
    }
    .axoli-block-search-count { min-width: 20px; color: #9f97a5; padding-right: 7px; font: 700 8px Inter, Segoe UI, sans-serif; text-align: right; }
  `;
  document.head.appendChild(style);
}

function walkSerialized(value, visitor, seen = new Set()) {
  if (!value || typeof value !== "object" || seen.has(value)) return;
  seen.add(value);
  visitor(value);
  for (const child of Object.values(value)) walkSerialized(child, visitor, seen);
}

function serializedReferenceValue(block, fieldName) {
  const directValue = block?.fields?.[fieldName];
  if (directValue != null && String(directValue).trim()) return String(directValue).trim();
  const legacyInput = block?.inputs?.[fieldName];
  for (const candidate of [legacyInput?.block, legacyInput?.shadow]) {
    const value = candidate?.fields?.TEXT ?? candidate?.fields?.VALUE ?? candidate?.fields?.[fieldName];
    if (value != null && String(value).trim()) return String(value).trim();
  }
  return "";
}

function uniqueDropdownOptions(options) {
  const seen = new Set();
  return options.filter(([, value]) => {
    const key = String(value);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function truncate(value, length) {
  const text = String(value || "");
  return text.length <= length ? text : `${text.slice(0, length - 3)}...`;
}

function clone(value) {
  if (value == null) return value;
  if (globalThis.structuredClone) return globalThis.structuredClone(value);
  return JSON.parse(JSON.stringify(value));
}

function procedureSnapshot(blocklyState, procedureState) {
  return JSON.stringify([blocklyState || null, normalizeProcedureState(procedureState || {})]);
}
