const MODEL_VERSION = 1;
const CANVAS_WIDTH = 320;
const CANVAS_HEIGHT = 180;
const ELEMENT_TYPES = ["text", "image", "button", "slot", "progress", "rectangle"];
const FIT_MODES = ["contain", "cover", "stretch", "tile"];
const mountedEditors = new WeakMap();
let idSequence = 0;

const ICONS = {
  add: '<path d="M12 5v14M5 12h14"/>',
  button: '<rect x="4" y="7" width="16" height="10" rx="1"/><path d="M8 12h8"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M15 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h3"/>',
  down: '<path d="m7 10 5 5 5-5"/>',
  eye: '<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2.5"/>',
  eyeOff: '<path d="m3 3 18 18M10.6 6.2A10 10 0 0 1 12 6c6.5 0 10 6 10 6a17 17 0 0 1-2.1 2.8M6.6 6.6C3.6 8.4 2 12 2 12s3.5 6 10 6a10 10 0 0 0 4-.8M9.8 9.8a3 3 0 0 0 4.4 4.4"/>',
  fit: '<path d="M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5"/>',
  grid: '<path d="M4 4h16v16H4zM4 10h16M4 16h16M10 4v16M16 4v16"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9" r="1.5"/><path d="m4 17 5-5 4 4 2-2 5 4"/>',
  layers: '<path d="m12 3-9 5 9 5 9-5-9-5Z"/><path d="m3 12 9 5 9-5M3 16l9 5 9-5"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  minus: '<path d="M5 12h14"/>',
  progress: '<rect x="3" y="8" width="18" height="8" rx="1"/><path d="M6 11h8v2H6z"/>',
  rectangle: '<rect x="4" y="5" width="16" height="14" rx="1"/>',
  slot: '<rect x="4" y="4" width="16" height="16" rx="1"/><path d="M7 7h10v10H7z"/>',
  text: '<path d="M5 5h14M12 5v14M8 19h8"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 15H6L5 6M10 11v6M14 11v6"/>',
  unlock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 7.5-2"/>',
  up: '<path d="m7 14 5-5 5 5"/>',
};

const TYPE_META = {
  text: { label: "Text", icon: "text" },
  image: { label: "Image", icon: "image" },
  button: { label: "Button", icon: "button" },
  slot: { label: "Slot", icon: "slot" },
  progress: { label: "Progress", icon: "progress" },
  rectangle: { label: "Rectangle", icon: "rectangle" },
};

export function mountGuiEditor(container, options = {}) {
  if (!(container instanceof Element)) {
    throw new TypeError("mountGuiEditor requires a DOM Element container.");
  }

  mountedEditors.get(container)?.destroy();
  ensureStylesheet();

  const state = {
    model: normalizeModel(options.value, options.preset),
    selected: new Set(),
    interaction: null,
    zoom: 1,
    zoomMode: "fit",
    destroyed: false,
    status: "",
    statusTimer: null,
    frame: null,
  };

  const callbacks = {
    onChange: typeof options.onChange === "function" ? options.onChange : null,
    onImportImage: typeof options.onImportImage === "function" ? options.onImportImage : null,
  };

  container.innerHTML = editorShell();
  const root = container.firstElementChild;
  const refs = {
    root,
    toolbar: root.querySelector('[data-region="toolbar"]'),
    palette: root.querySelector('[data-region="palette"]'),
    viewport: root.querySelector('[data-region="viewport"]'),
    layers: root.querySelector('[data-region="layers"]'),
    inspector: root.querySelector('[data-region="inspector"]'),
    status: root.querySelector('[data-region="status"]'),
  };

  const listeners = [];
  const listen = (target, type, handler, config) => {
    target.addEventListener(type, handler, config);
    listeners.push(() => target.removeEventListener(type, handler, config));
  };

  function emitChange(type, ids = []) {
    if (!callbacks.onChange) return;
    try {
      callbacks.onChange(clone(state.model), { type, ids: [...ids] });
    } catch (error) {
      console.error("Axoli GUI editor onChange callback failed", error);
    }
  }

  function setStatus(message, isError = false) {
    window.clearTimeout(state.statusTimer);
    state.status = message;
    refs.status.textContent = message;
    refs.status.classList.toggle("is-error", isError);
    if (!message) return;
    state.statusTimer = window.setTimeout(() => {
      state.status = "";
      refs.status.textContent = "";
      refs.status.classList.remove("is-error");
    }, 3200);
  }

  function renderAll() {
    renderToolbar();
    renderPalette();
    renderCanvas();
    renderLayers();
    renderInspector();
  }

  function renderToolbar() {
    const { canvas, preset } = state.model;
    refs.toolbar.innerHTML = `
      <div class="ax-ge__presets" role="group" aria-label="Editor preset">
        ${presetButton("gui", "GUI", preset)}
        ${presetButton("overlay", "Overlay", preset)}
      </div>
      <span class="ax-ge__toolbar-rule" aria-hidden="true"></span>
      <button class="ax-ge__tool-button ${canvas.showGrid ? "is-active" : ""}" type="button" data-action="toggle-grid" aria-pressed="${canvas.showGrid}" title="Toggle grid">
        ${svgIcon("grid")}<span>Grid</span>
      </button>
      <label class="ax-ge__compact-field" title="Grid size">
        <span>Size</span>
        <select data-control="grid-size" aria-label="Grid size">
          ${[2, 4, 8, 10, 16].map((size) => `<option value="${size}" ${canvas.gridSize === size ? "selected" : ""}>${size}px</option>`).join("")}
        </select>
      </label>
      <label class="ax-ge__toggle" title="Snap elements to grid">
        <input type="checkbox" data-control="snap" ${canvas.snap ? "checked" : ""} />
        <span aria-hidden="true"></span>
        Snap
      </label>
      <span class="ax-ge__toolbar-spacer"></span>
      <span class="ax-ge__selection-count">${state.selected.size ? `${state.selected.size} selected` : "No selection"}</span>
      <div class="ax-ge__zoom" role="group" aria-label="Canvas zoom">
        <button class="ax-ge__icon-button" type="button" data-action="zoom-out" title="Zoom out">${svgIcon("minus")}</button>
        <button class="ax-ge__zoom-value" type="button" data-action="zoom-fit" title="Fit canvas">${Math.round(state.zoom * 100)}%</button>
        <button class="ax-ge__icon-button" type="button" data-action="zoom-in" title="Zoom in">${svgIcon("add")}</button>
        <button class="ax-ge__icon-button ${state.zoomMode === "fit" ? "is-active" : ""}" type="button" data-action="zoom-fit" title="Fit canvas">${svgIcon("fit")}</button>
      </div>
    `;
  }

  function renderPalette() {
    refs.palette.innerHTML = `
      <div class="ax-ge__panel-heading">
        <span>Components</span>
        <small>${state.model.preset === "gui" ? "Screen" : "HUD"}</small>
      </div>
      <div class="ax-ge__component-list">
        ${ELEMENT_TYPES.map((type) => {
          const meta = TYPE_META[type];
          return `<button class="ax-ge__component" type="button" data-add-type="${type}" title="Add ${meta.label.toLowerCase()}">
            <span class="ax-ge__component-icon">${svgIcon(meta.icon)}</span>
            <span>${meta.label}</span>
            ${svgIcon("add", "ax-ge__component-add")}
          </button>`;
        }).join("")}
      </div>
      <div class="ax-ge__palette-note">320 x 180 logical pixels</div>
    `;
  }

  function renderCanvas() {
    if (state.destroyed) return;
    const { model } = state;
    const selection = state.selected;
    const elements = model.elements.map((element, index) => renderElement(element, index, selection.has(element.id), model.assets)).join("");
    const marquee = state.interaction?.type === "marquee" ? renderMarquee(state.interaction) : "";
    refs.viewport.innerHTML = `
      <div class="ax-ge__stage" style="width:${CANVAS_WIDTH * state.zoom}px;height:${CANVAS_HEIGHT * state.zoom}px">
        <div class="ax-ge__canvas is-${model.preset} ${model.canvas.showGrid ? "has-grid" : ""}" data-canvas tabindex="0" role="application" aria-label="Minecraft ${model.preset} layout canvas" style="--ax-zoom:${state.zoom};--ax-grid:${model.canvas.gridSize}px;transform:scale(${state.zoom})">
          <div class="ax-ge__backdrop" aria-hidden="true">
            <span class="ax-ge__sky"></span><span class="ax-ge__cloud cloud-one"></span><span class="ax-ge__cloud cloud-two"></span>
            <span class="ax-ge__horizon"></span><span class="ax-ge__ground"></span><span class="ax-ge__tree tree-one"></span><span class="ax-ge__tree tree-two"></span>
            <span class="ax-ge__scrim"></span><span class="ax-ge__gui-frame"></span>
          </div>
          <div class="ax-ge__element-plane">${elements}</div>
          ${marquee}
        </div>
      </div>
    `;
    refs.viewport.querySelectorAll("[data-tile-asset]").forEach((node) => {
      const asset = model.assets.find((candidate) => candidate.id === node.dataset.tileAsset);
      if (asset?.src) node.style.backgroundImage = `url(${JSON.stringify(asset.src)})`;
    });
  }

  function renderLayers() {
    const elements = [...state.model.elements].reverse();
    refs.layers.innerHTML = `
      <div class="ax-ge__section-heading">
        <div><span>Layers</span><small>${state.model.elements.length}</small></div>
        <div class="ax-ge__heading-actions">
          <button class="ax-ge__icon-button" type="button" data-action="duplicate" ${state.selected.size ? "" : "disabled"} title="Duplicate selected">${svgIcon("copy")}</button>
          <button class="ax-ge__icon-button danger" type="button" data-action="delete" ${state.selected.size ? "" : "disabled"} title="Delete selected">${svgIcon("trash")}</button>
        </div>
      </div>
      <div class="ax-ge__layer-list" role="listbox" aria-label="Layers" aria-multiselectable="true">
        ${elements.length ? elements.map((element) => renderLayer(element, state.selected.has(element.id))).join("") : '<div class="ax-ge__empty compact">Add a component to begin.</div>'}
      </div>
    `;
  }

  function renderInspector() {
    const selected = selectedElements();
    if (!selected.length) {
      refs.inspector.innerHTML = `
        <div class="ax-ge__section-heading"><div><span>Inspector</span></div></div>
        <div class="ax-ge__empty">Select a component to edit its layout and appearance.</div>
      `;
      return;
    }

    const primary = selected[selected.length - 1];
    const single = selected.length === 1;
    const heading = single ? TYPE_META[primary.type].label : `${selected.length} components`;
    refs.inspector.innerHTML = `
      <div class="ax-ge__section-heading">
        <div><span>Inspector</span><small>${escapeHtml(heading)}</small></div>
        <span class="ax-ge__id-label" title="Stable element ID">${single ? escapeHtml(shortId(primary.id)) : "Multiple"}</span>
      </div>
      <div class="ax-ge__inspector-scroll">
        ${single ? field("Name", "name", primary.name, "text") : ""}
        <section class="ax-ge__property-group" aria-labelledby="ax-ge-layout-label">
          <h3 id="ax-ge-layout-label">Layout</h3>
          <div class="ax-ge__property-grid">
            ${numberField("X", "x", commonValue(selected, "x"), 0, CANVAS_WIDTH)}
            ${numberField("Y", "y", commonValue(selected, "y"), 0, CANVAS_HEIGHT)}
            ${numberField("W", "width", commonValue(selected, "width"), 1, CANVAS_WIDTH)}
            ${numberField("H", "height", commonValue(selected, "height"), 1, CANVAS_HEIGHT)}
          </div>
        </section>
        <section class="ax-ge__property-group" aria-labelledby="ax-ge-appearance-label">
          <h3 id="ax-ge-appearance-label">Appearance</h3>
          <label class="ax-ge__range-field">
            <span>Opacity</span>
            <input type="range" min="0" max="100" step="1" value="${Math.round((Number(commonValue(selected, "opacity")) || 0) * 100)}" data-field="opacity-percent" />
            <output>${mixedValue(selected, "opacity") ? "Mixed" : `${Math.round(primary.opacity * 100)}%`}</output>
          </label>
          ${single ? renderSpecificInspector(primary) : ""}
        </section>
        <section class="ax-ge__property-group" aria-labelledby="ax-ge-layer-label">
          <h3 id="ax-ge-layer-label">Layer</h3>
          <div class="ax-ge__button-row">
            <button type="button" class="ax-ge__command-button" data-action="layer-up">${svgIcon("up")}Move up</button>
            <button type="button" class="ax-ge__command-button" data-action="layer-down">${svgIcon("down")}Move down</button>
          </div>
        </section>
      </div>
    `;
  }

  function renderSpecificInspector(element) {
    const colorControl = "color" in element ? colorField("Color", "color", element.color) : "";
    if (element.type === "text") {
      return `${textAreaField("Text", "text", element.text)}${colorControl}${numberField("Font size", "fontSize", element.fontSize, 6, 72)}${selectField("Align", "align", element.align, [["left", "Left"], ["center", "Center"], ["right", "Right"]])}`;
    }
    if (element.type === "button") {
      return `${textAreaField("Text", "text", element.text)}${colorControl}${colorField("Background", "background", element.background)}${numberField("Font size", "fontSize", element.fontSize, 6, 40)}`;
    }
    if (element.type === "image") {
      const options = state.model.assets.map((asset) => `<option value="${escapeAttr(asset.id)}" ${asset.id === element.assetId ? "selected" : ""}>${escapeHtml(asset.name)}</option>`).join("");
      return `
        <label class="ax-ge__field"><span>Image asset</span><select data-field="assetId"><option value="">No asset</option>${options}</select></label>
        <button type="button" class="ax-ge__command-button wide" data-action="import-image" ${callbacks.onImportImage ? "" : "disabled"}>${svgIcon("image")}Import image</button>
        ${selectField("Fit", "fit", element.fit, FIT_MODES.map((mode) => [mode, titleCase(mode)]))}
      `;
    }
    if (element.type === "progress") {
      return `${colorControl}${colorField("Track", "background", element.background)}${numberField("Value", "value", element.value, 0, 100)}`;
    }
    return colorControl;
  }

  function selectElements(ids, additive = false) {
    if (!additive) state.selected.clear();
    for (const id of ids) {
      if (state.model.elements.some((element) => element.id === id)) state.selected.add(id);
    }
    renderToolbar();
    renderCanvas();
    renderLayers();
    renderInspector();
  }

  function addElement(type, asset = null) {
    if (!ELEMENT_TYPES.includes(type)) return;
    if (asset) upsertAsset(asset);
    const element = createElement(type, state.model, asset);
    state.model.elements.push(element);
    state.selected = new Set([element.id]);
    renderAll();
    emitChange("add", [element.id]);
  }

  async function addImage() {
    if (callbacks.onImportImage) {
      const asset = await importImage();
      if (asset) addElement("image", asset);
      return;
    }
    addElement("image");
  }

  async function importImage() {
    if (!callbacks.onImportImage) return null;
    try {
      const result = await callbacks.onImportImage({
        accept: ["image/png", "image/jpeg", "image/webp"],
        preset: state.model.preset,
        assets: clone(state.model.assets),
      });
      if (!result) return null;
      const asset = normalizeImportedAsset(result, state.model.assets);
      upsertAsset(asset);
      setStatus(`${asset.name} imported`);
      return asset;
    } catch (error) {
      console.error("Axoli GUI editor image import failed", error);
      setStatus(error?.message || "Image import failed", true);
      return null;
    }
  }

  function upsertAsset(asset) {
    const index = state.model.assets.findIndex((candidate) => candidate.id === asset.id);
    if (index === -1) state.model.assets.push(asset);
    else state.model.assets[index] = asset;
  }

  function deleteSelected() {
    const removable = selectedElements().filter((element) => !element.locked).map((element) => element.id);
    if (!removable.length) {
      if (state.selected.size) setStatus("Unlock the selected layer before deleting it", true);
      return;
    }
    const ids = new Set(removable);
    state.model.elements = state.model.elements.filter((element) => !ids.has(element.id));
    removable.forEach((id) => state.selected.delete(id));
    renderAll();
    emitChange("delete", removable);
  }

  function duplicateSelected() {
    const selected = selectedElements();
    if (!selected.length) return;
    const duplicates = selected.map((element) => ({
      ...clone(element),
      id: createStableId(element.type, state.model.elements.map((candidate) => candidate.id)),
      name: uniqueName(`${element.name} copy`, state.model.elements),
      x: clamp(element.x + state.model.canvas.gridSize, 0, CANVAS_WIDTH - element.width),
      y: clamp(element.y + state.model.canvas.gridSize, 0, CANVAS_HEIGHT - element.height),
      locked: false,
    }));
    state.model.elements.push(...duplicates);
    state.selected = new Set(duplicates.map((element) => element.id));
    renderAll();
    emitChange("duplicate", [...state.selected]);
  }

  function reorderSelected(direction) {
    const selectedIds = [...state.selected];
    if (!selectedIds.length) return;
    const selected = new Set(selectedIds);
    let changed = false;
    if (direction > 0) {
      for (let index = state.model.elements.length - 2; index >= 0; index -= 1) {
        if (!selected.has(state.model.elements[index].id) || selected.has(state.model.elements[index + 1].id)) continue;
        [state.model.elements[index], state.model.elements[index + 1]] = [state.model.elements[index + 1], state.model.elements[index]];
        changed = true;
      }
    } else {
      for (let index = 1; index < state.model.elements.length; index += 1) {
        if (!selected.has(state.model.elements[index].id) || selected.has(state.model.elements[index - 1].id)) continue;
        [state.model.elements[index], state.model.elements[index - 1]] = [state.model.elements[index - 1], state.model.elements[index]];
        changed = true;
      }
    }
    if (!changed) return;
    renderCanvas();
    renderLayers();
    emitChange("reorder", selectedIds);
  }

  function nudgeSelected(dx, dy) {
    const changed = [];
    for (const element of selectedElements()) {
      if (element.locked) continue;
      const x = clamp(element.x + dx, 0, CANVAS_WIDTH - element.width);
      const y = clamp(element.y + dy, 0, CANVAS_HEIGHT - element.height);
      if (x === element.x && y === element.y) continue;
      element.x = x;
      element.y = y;
      changed.push(element.id);
    }
    if (!changed.length) return;
    renderCanvas();
    renderInspector();
    emitChange("nudge", changed);
  }

  function setZoom(next, mode = "manual") {
    state.zoom = clamp(Math.round(next * 20) / 20, 0.25, 3);
    state.zoomMode = mode;
    renderToolbar();
    renderCanvas();
  }

  function fitCanvas() {
    if (!refs.viewport.clientWidth || !refs.viewport.clientHeight) return;
    const horizontal = (refs.viewport.clientWidth - 72) / CANVAS_WIDTH;
    const vertical = (refs.viewport.clientHeight - 72) / CANVAS_HEIGHT;
    setZoom(Math.min(horizontal, vertical, 3), "fit");
  }

  function handleClick(event) {
    const addButton = event.target.closest("[data-add-type]");
    if (addButton) {
      if (addButton.dataset.addType === "image") addImage();
      else addElement(addButton.dataset.addType);
      return;
    }

    const preset = event.target.closest("[data-preset]")?.dataset.preset;
    if (preset) {
      if (preset === state.model.preset) return;
      state.model.preset = preset;
      renderAll();
      emitChange("preset", []);
      return;
    }

    const layerRow = event.target.closest("[data-layer-id]");
    if (layerRow && !event.target.closest("button")) {
      const id = layerRow.dataset.layerId;
      if (event.shiftKey || event.ctrlKey || event.metaKey) {
        if (state.selected.has(id)) state.selected.delete(id);
        else state.selected.add(id);
        selectElements([...state.selected]);
      } else selectElements([id]);
      return;
    }

    const actionButton = event.target.closest("[data-action]");
    if (!actionButton || actionButton.disabled) return;
    const { action, id } = actionButton.dataset;
    handleAction(action, id, actionButton);
  }

  async function handleAction(action, id) {
    if (action === "toggle-grid") {
      state.model.canvas.showGrid = !state.model.canvas.showGrid;
      renderToolbar();
      renderCanvas();
      emitChange("canvas", []);
    } else if (action === "zoom-in") setZoom(state.zoom + 0.25);
    else if (action === "zoom-out") setZoom(state.zoom - 0.25);
    else if (action === "zoom-fit") fitCanvas();
    else if (action === "duplicate") duplicateSelected();
    else if (action === "delete") deleteSelected();
    else if (action === "layer-up") reorderSelected(1);
    else if (action === "layer-down") reorderSelected(-1);
    else if (action === "visibility") toggleElement(id, "visible");
    else if (action === "lock") toggleElement(id, "locked");
    else if (action === "select-layer") selectElements([id]);
    else if (action === "import-image") {
      const asset = await importImage();
      const element = selectedElements()[0];
      if (!asset || element?.type !== "image") return;
      element.assetId = asset.id;
      renderCanvas();
      renderInspector();
      emitChange("update", [element.id]);
    }
  }

  function toggleElement(id, fieldName) {
    const element = findElement(id);
    if (!element) return;
    element[fieldName] = !element[fieldName];
    renderCanvas();
    renderLayers();
    renderInspector();
    emitChange("update", [id]);
  }

  function handleControl(event) {
    const control = event.target.dataset.control;
    if (!control) return;
    if (control === "grid-size") state.model.canvas.gridSize = clamp(integer(event.target.value, 8), 2, 32);
    if (control === "snap") state.model.canvas.snap = event.target.checked;
    renderToolbar();
    renderCanvas();
    emitChange("canvas", []);
  }

  function handleInspectorInput(event) {
    const fieldName = event.target.dataset.field;
    if (!fieldName) return;
    const selected = selectedElements();
    if (!selected.length) return;
    const changed = [];

    for (const element of selected) {
      if (element.locked && ["x", "y", "width", "height"].includes(fieldName)) continue;
      if (applyInspectorValue(element, fieldName, event.target.value)) changed.push(element.id);
    }

    if (!changed.length) return;
    renderCanvas();
    if (fieldName === "name") renderLayers();
    const output = event.target.closest(".ax-ge__range-field")?.querySelector("output");
    if (output && fieldName === "opacity-percent") output.textContent = `${Math.round(Number(event.target.value))}%`;
    if (event.target.type === "color") {
      const colorField = event.target.closest(".ax-ge__color-field");
      colorField?.querySelector("i")?.style.setProperty("background", event.target.value);
      if (colorField?.querySelector("code")) colorField.querySelector("code").textContent = event.target.value;
    }
    emitChange("update", changed);
  }

  function applyInspectorValue(element, fieldName, rawValue) {
    if (["x", "y", "width", "height", "fontSize", "value"].includes(fieldName) && rawValue === "") return false;
    if (fieldName === "x") element.x = clamp(integer(rawValue, element.x), 0, CANVAS_WIDTH - element.width);
    else if (fieldName === "y") element.y = clamp(integer(rawValue, element.y), 0, CANVAS_HEIGHT - element.height);
    else if (fieldName === "width") element.width = clamp(integer(rawValue, element.width), minimumSize(element).width, CANVAS_WIDTH - element.x);
    else if (fieldName === "height") element.height = clamp(integer(rawValue, element.height), minimumSize(element).height, CANVAS_HEIGHT - element.y);
    else if (fieldName === "opacity-percent") element.opacity = clamp(number(rawValue, element.opacity * 100) / 100, 0, 1);
    else if (fieldName === "fontSize") element.fontSize = clamp(integer(rawValue, element.fontSize), 6, 72);
    else if (fieldName === "value") element.value = clamp(number(rawValue, element.value), 0, 100);
    else if (fieldName === "fit") element.fit = FIT_MODES.includes(rawValue) ? rawValue : "contain";
    else if (fieldName === "align") element.align = ["left", "center", "right"].includes(rawValue) ? rawValue : "left";
    else if (fieldName === "color" || fieldName === "background") element[fieldName] = safeColor(rawValue, element[fieldName]);
    else if (fieldName === "assetId") element.assetId = state.model.assets.some((asset) => asset.id === rawValue) ? rawValue : "";
    else if (fieldName === "text") element.text = String(rawValue).slice(0, 2048);
    else if (fieldName === "name") element.name = String(rawValue).trim().slice(0, 80) || TYPE_META[element.type].label;
    else return false;
    return true;
  }

  function handlePointerDown(event) {
    if (event.button !== 0) return;
    const canvas = event.target.closest("[data-canvas]");
    if (!canvas) return;
    canvas.focus({ preventScroll: true });
    const point = pointOnCanvas(canvas, event);
    const handle = event.target.closest("[data-resize]");
    const elementNode = event.target.closest("[data-element-id]");

    if (handle) {
      const element = findElement(handle.closest("[data-element-id]").dataset.elementId);
      if (!element || element.locked) return;
      if (!state.selected.has(element.id)) selectElements([element.id]);
      state.interaction = {
        type: "resize",
        pointerId: event.pointerId,
        start: point,
        direction: handle.dataset.resize,
        elementId: element.id,
        snapshot: clone(element),
      };
      event.preventDefault();
      return;
    }

    if (elementNode) {
      const id = elementNode.dataset.elementId;
      const additive = event.shiftKey || event.ctrlKey || event.metaKey;
      if (additive) {
        if (state.selected.has(id)) state.selected.delete(id);
        else state.selected.add(id);
        selectElements([...state.selected]);
      } else if (!state.selected.has(id)) selectElements([id]);
      const movable = selectedElements().filter((element) => !element.locked);
      if (!state.selected.has(id) || !movable.length) return;
      state.interaction = {
        type: "drag",
        pointerId: event.pointerId,
        start: point,
        anchorId: id,
        snapshots: movable.map((element) => clone(element)),
      };
      event.preventDefault();
      return;
    }

    if (!event.shiftKey && !event.ctrlKey && !event.metaKey) state.selected.clear();
    state.interaction = { type: "marquee", pointerId: event.pointerId, start: point, current: point, additive: event.shiftKey || event.ctrlKey || event.metaKey };
    renderToolbar();
    renderCanvas();
    renderLayers();
    renderInspector();
    event.preventDefault();
  }

  function handlePointerMove(event) {
    const interaction = state.interaction;
    if (!interaction || event.pointerId !== interaction.pointerId) return;
    const canvas = refs.viewport.querySelector("[data-canvas]");
    if (!canvas) return;
    const point = pointOnCanvas(canvas, event);
    if (interaction.type === "drag") updateDrag(interaction, point);
    if (interaction.type === "resize") updateResize(interaction, point);
    if (interaction.type === "marquee") interaction.current = point;
    scheduleCanvasRender();
    event.preventDefault();
  }

  function handlePointerEnd(event) {
    const interaction = state.interaction;
    if (!interaction || event.pointerId !== interaction.pointerId) return;
    state.interaction = null;
    if (interaction.type === "marquee") {
      const box = normalizedBox(interaction.start, interaction.current);
      const ids = state.model.elements.filter((element) => element.visible && intersects(box, element)).map((element) => element.id);
      if (!interaction.additive) state.selected.clear();
      ids.forEach((id) => state.selected.add(id));
      renderAll();
      return;
    }
    const ids = interaction.type === "drag" ? interaction.snapshots.map((item) => item.id) : [interaction.elementId];
    renderAll();
    emitChange(interaction.type, ids);
  }

  function updateDrag(interaction, point) {
    const dx = point.x - interaction.start.x;
    const dy = point.y - interaction.start.y;
    const anchor = interaction.snapshots.find((element) => element.id === interaction.anchorId) || interaction.snapshots[0];
    const anchorX = snap(anchor.x + dx, state.model.canvas);
    const anchorY = snap(anchor.y + dy, state.model.canvas);
    let appliedX = anchorX - anchor.x;
    let appliedY = anchorY - anchor.y;
    const minX = Math.min(...interaction.snapshots.map((element) => element.x));
    const minY = Math.min(...interaction.snapshots.map((element) => element.y));
    const maxX = Math.max(...interaction.snapshots.map((element) => element.x + element.width));
    const maxY = Math.max(...interaction.snapshots.map((element) => element.y + element.height));
    appliedX = clamp(appliedX, -minX, CANVAS_WIDTH - maxX);
    appliedY = clamp(appliedY, -minY, CANVAS_HEIGHT - maxY);

    for (const initial of interaction.snapshots) {
      const element = findElement(initial.id);
      if (!element) continue;
      element.x = Math.round(initial.x + appliedX);
      element.y = Math.round(initial.y + appliedY);
    }
  }

  function updateResize(interaction, point) {
    const element = findElement(interaction.elementId);
    if (!element) return;
    const initial = interaction.snapshot;
    const direction = interaction.direction;
    const dx = point.x - interaction.start.x;
    const dy = point.y - interaction.start.y;
    const minimum = minimumSize(element);
    let left = initial.x;
    let top = initial.y;
    let right = initial.x + initial.width;
    let bottom = initial.y + initial.height;

    if (direction.includes("w")) left = snap(initial.x + dx, state.model.canvas);
    if (direction.includes("e")) right = snap(initial.x + initial.width + dx, state.model.canvas);
    if (direction.includes("n")) top = snap(initial.y + dy, state.model.canvas);
    if (direction.includes("s")) bottom = snap(initial.y + initial.height + dy, state.model.canvas);
    left = clamp(left, 0, right - minimum.width);
    top = clamp(top, 0, bottom - minimum.height);
    right = clamp(right, left + minimum.width, CANVAS_WIDTH);
    bottom = clamp(bottom, top + minimum.height, CANVAS_HEIGHT);
    element.x = Math.round(left);
    element.y = Math.round(top);
    element.width = Math.round(right - left);
    element.height = Math.round(bottom - top);
  }

  function scheduleCanvasRender() {
    if (state.frame) return;
    state.frame = requestAnimationFrame(() => {
      state.frame = null;
      renderCanvas();
    });
  }

  function handleKeyDown(event) {
    if (event.target.matches("input, textarea, select") || event.target.isContentEditable) return;
    const command = event.ctrlKey || event.metaKey;
    if (command && event.key.toLowerCase() === "a") {
      selectElements(state.model.elements.map((element) => element.id));
      event.preventDefault();
      return;
    }
    if (command && event.key.toLowerCase() === "d") {
      duplicateSelected();
      event.preventDefault();
      return;
    }
    if (event.key === "Delete" || event.key === "Backspace") {
      deleteSelected();
      event.preventDefault();
      return;
    }
    if (event.key === "Escape") {
      selectElements([]);
      return;
    }
    const step = event.shiftKey ? 10 : 1;
    const arrows = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (arrows[event.key]) {
      nudgeSelected(...arrows[event.key]);
      event.preventDefault();
    }
  }

  function handleWheel(event) {
    if (!(event.ctrlKey || event.metaKey) || !event.target.closest('[data-region="viewport"]')) return;
    setZoom(state.zoom + (event.deltaY < 0 ? 0.1 : -0.1));
    event.preventDefault();
  }

  function selectedElements() {
    return state.model.elements.filter((element) => state.selected.has(element.id));
  }

  function findElement(id) {
    return state.model.elements.find((element) => element.id === id);
  }

  listen(root, "click", handleClick);
  listen(root, "input", handleInspectorInput);
  listen(root, "change", handleControl);
  listen(root, "pointerdown", handlePointerDown);
  listen(window, "pointermove", handlePointerMove, { passive: false });
  listen(window, "pointerup", handlePointerEnd);
  listen(window, "pointercancel", handlePointerEnd);
  listen(root, "keydown", handleKeyDown);
  listen(root, "wheel", handleWheel, { passive: false });

  const resizeObserver = typeof ResizeObserver === "function" ? new ResizeObserver(() => {
    if (state.zoomMode === "fit") fitCanvas();
  }) : null;
  resizeObserver?.observe(refs.viewport);

  const api = {
    destroy() {
      if (state.destroyed) return;
      state.destroyed = true;
      listeners.splice(0).forEach((remove) => remove());
      resizeObserver?.disconnect();
      cancelAnimationFrame(state.frame);
      window.clearTimeout(state.statusTimer);
      container.replaceChildren();
      if (mountedEditors.get(container) === api) mountedEditors.delete(container);
    },
    getValue() {
      return clone(state.model);
    },
    setValue(value) {
      if (state.destroyed) return;
      state.model = normalizeModel(value, state.model.preset);
      state.selected.clear();
      renderAll();
      if (state.zoomMode === "fit") requestAnimationFrame(fitCanvas);
    },
  };

  mountedEditors.set(container, api);
  renderAll();
  requestAnimationFrame(fitCanvas);
  return api;
}

function editorShell() {
  return `
    <section class="ax-ge" aria-label="GUI and overlay editor">
      <header class="ax-ge__toolbar" data-region="toolbar"></header>
      <aside class="ax-ge__palette" data-region="palette" aria-label="Components"></aside>
      <main class="ax-ge__workspace">
        <div class="ax-ge__viewport" data-region="viewport"></div>
        <div class="ax-ge__status" data-region="status" role="status" aria-live="polite"></div>
      </main>
      <aside class="ax-ge__sidebar" aria-label="Layers and inspector">
        <section class="ax-ge__layers" data-region="layers"></section>
        <section class="ax-ge__inspector" data-region="inspector"></section>
      </aside>
    </section>
  `;
}

function renderElement(element, index, selected, assets) {
  const asset = element.type === "image" ? assets.find((candidate) => candidate.id === element.assetId) : null;
  const classes = ["ax-ge__element", `is-${element.type}`, selected ? "is-selected" : "", element.locked ? "is-locked" : "", element.visible ? "" : "is-hidden"].filter(Boolean).join(" ");
  const style = `left:${element.x}px;top:${element.y}px;width:${element.width}px;height:${element.height}px;opacity:${element.opacity};z-index:${index + 1}`;
  const handles = selected && !element.locked ? resizeHandles() : "";
  let content = "";
  if (element.type === "text") content = `<span style="color:${element.color};font-size:${element.fontSize}px;text-align:${element.align}">${escapeHtml(element.text)}</span>`;
  if (element.type === "button") content = `<span style="color:${element.color};background:${element.background};font-size:${element.fontSize}px">${escapeHtml(element.text)}</span>`;
  if (element.type === "rectangle") content = `<span style="background:${element.color}"></span>`;
  if (element.type === "slot") content = `<span class="ax-ge__slot-inner" style="border-color:${element.color}"></span>`;
  if (element.type === "progress") content = `<span class="ax-ge__progress-track" style="background:${element.background}"><i style="width:${element.value}%;background:${element.color}"></i></span>`;
  if (element.type === "image") {
    const image = asset?.src ? `<img src="${escapeAttr(asset.src)}" alt="" draggable="false" class="fit-${element.fit}" />` : `<span class="ax-ge__image-placeholder">${svgIcon("image")}<small>No image</small></span>`;
    content = element.fit === "tile" && asset?.src ? `<span class="ax-ge__image-tile" data-tile-asset="${escapeAttr(asset.id)}"></span>` : image;
  }
  return `<div class="${classes}" data-element-id="${escapeAttr(element.id)}" style="${style}" aria-label="${escapeAttr(element.name)}">${content}${handles}</div>`;
}

function renderLayer(element, selected) {
  const meta = TYPE_META[element.type];
  return `
    <div class="ax-ge__layer ${selected ? "is-selected" : ""} ${element.visible ? "" : "is-muted"} ${element.locked ? "is-locked" : ""}" data-layer-id="${escapeAttr(element.id)}" role="option" aria-selected="${selected}">
      <span class="ax-ge__layer-icon">${svgIcon(meta.icon)}</span>
      <button type="button" class="ax-ge__layer-name" data-action="select-layer" data-id="${escapeAttr(element.id)}" title="Select ${escapeAttr(element.name)}">
        <strong>${escapeHtml(element.name)}</strong><small>${meta.label}</small>
      </button>
      <button type="button" class="ax-ge__icon-button bare" data-action="visibility" data-id="${escapeAttr(element.id)}" title="${element.visible ? "Hide" : "Show"} layer">${svgIcon(element.visible ? "eye" : "eyeOff")}</button>
      <button type="button" class="ax-ge__icon-button bare" data-action="lock" data-id="${escapeAttr(element.id)}" title="${element.locked ? "Unlock" : "Lock"} layer">${svgIcon(element.locked ? "lock" : "unlock")}</button>
    </div>
  `;
}

function renderMarquee(interaction) {
  const box = normalizedBox(interaction.start, interaction.current);
  return `<div class="ax-ge__marquee" style="left:${box.x}px;top:${box.y}px;width:${box.width}px;height:${box.height}px"></div>`;
}

function resizeHandles() {
  return ["nw", "n", "ne", "e", "se", "s", "sw", "w"].map((direction) => `<i class="ax-ge__handle is-${direction}" data-resize="${direction}" aria-hidden="true"></i>`).join("");
}

function normalizeModel(value, fallbackPreset = "gui") {
  let source = value;
  if (typeof value === "string") {
    try {
      source = JSON.parse(value);
    } catch {
      source = {};
    }
  }
  if (!source || typeof source !== "object" || Array.isArray(source)) source = {};
  const preset = ["gui", "overlay"].includes(source.preset) ? source.preset : (fallbackPreset === "overlay" ? "overlay" : "gui");
  const assets = normalizeAssets(source.assets);
  const usedIds = [];
  const elements = Array.isArray(source.elements) ? source.elements.map((element) => normalizeElement(element, usedIds, assets)).filter(Boolean) : [];
  return {
    version: MODEL_VERSION,
    preset,
    canvas: {
      width: CANVAS_WIDTH,
      height: CANVAS_HEIGHT,
      showGrid: source.canvas?.showGrid !== false,
      snap: source.canvas?.snap !== false,
      gridSize: clamp(integer(source.canvas?.gridSize, 8), 2, 32),
    },
    assets,
    elements,
  };
}

function normalizeAssets(items) {
  const assets = [];
  const used = [];
  if (!Array.isArray(items)) return assets;
  for (const item of items) {
    if (!item || typeof item !== "object") continue;
    const id = uniqueStableId(item.id, "asset", used);
    used.push(id);
    assets.push({
      id,
      name: String(item.name || `Image ${assets.length + 1}`).slice(0, 120),
      src: String(item.src || item.url || item.dataUrl || item.path || ""),
      width: clamp(integer(item.width, 0), 0, 16384),
      height: clamp(integer(item.height, 0), 0, 16384),
    });
  }
  return assets;
}

function normalizeImportedAsset(value, existing) {
  const source = typeof value === "string" ? { src: value } : value;
  if (!source || typeof source !== "object") throw new TypeError("onImportImage must return an asset object, URL string, or null.");
  const src = String(source.src || source.url || source.dataUrl || source.path || "");
  const inferredName = src.split(/[\\/]/).pop()?.split(/[?#]/)[0] || "Imported image";
  return {
    id: uniqueStableId(source.id, "asset", existing.map((asset) => asset.id)),
    name: String(source.name || inferredName).slice(0, 120),
    src,
    width: clamp(integer(source.width, 0), 0, 16384),
    height: clamp(integer(source.height, 0), 0, 16384),
  };
}

function normalizeElement(source, usedIds, assets) {
  if (!source || typeof source !== "object" || !ELEMENT_TYPES.includes(source.type)) return null;
  const type = source.type;
  const defaults = elementDefaults(type);
  const id = uniqueStableId(source.id, type, usedIds);
  usedIds.push(id);
  const width = clamp(integer(source.width, defaults.width), minimumSize({ type }).width, CANVAS_WIDTH);
  const height = clamp(integer(source.height, defaults.height), minimumSize({ type }).height, CANVAS_HEIGHT);
  const element = {
    id,
    type,
    name: String(source.name || TYPE_META[type].label).slice(0, 80),
    x: clamp(integer(source.x, defaults.x), 0, CANVAS_WIDTH - width),
    y: clamp(integer(source.y, defaults.y), 0, CANVAS_HEIGHT - height),
    width,
    height,
    opacity: clamp(number(source.opacity, 1), 0, 1),
    visible: source.visible !== false,
    locked: source.locked === true,
  };

  if (type === "text") Object.assign(element, {
    text: String(source.text ?? "New text").slice(0, 2048),
    color: safeColor(source.color, "#ffffff"),
    fontSize: clamp(integer(source.fontSize, 12), 6, 72),
    align: ["left", "center", "right"].includes(source.align) ? source.align : "left",
  });
  if (type === "button") Object.assign(element, {
    text: String(source.text ?? "Button").slice(0, 2048),
    color: safeColor(source.color, "#ffffff"),
    background: safeColor(source.background, "#71344d"),
    fontSize: clamp(integer(source.fontSize, 10), 6, 40),
  });
  if (type === "rectangle") element.color = safeColor(source.color, "#24202a");
  if (type === "slot") element.color = safeColor(source.color, "#8b8490");
  if (type === "progress") Object.assign(element, {
    color: safeColor(source.color, "#ed6f9e"),
    background: safeColor(source.background, "#201b23"),
    value: clamp(number(source.value, 65), 0, 100),
  });
  if (type === "image") Object.assign(element, {
    assetId: assets.some((asset) => asset.id === source.assetId) ? source.assetId : "",
    fit: FIT_MODES.includes(source.fit) ? source.fit : "contain",
  });
  return element;
}

function createElement(type, model, asset) {
  const defaults = elementDefaults(type);
  const offset = (model.elements.filter((element) => element.type === type).length % 6) * model.canvas.gridSize;
  const element = normalizeElement({
    type,
    name: uniqueName(TYPE_META[type].label, model.elements),
    x: defaults.x + offset,
    y: defaults.y + offset,
    width: defaults.width,
    height: defaults.height,
    assetId: asset?.id || "",
  }, model.elements.map((candidate) => candidate.id), model.assets);
  return element;
}

function elementDefaults(type) {
  const sizes = {
    text: [80, 18], image: [64, 64], button: [72, 22], slot: [18, 18], progress: [96, 10], rectangle: [80, 48],
  };
  const [width, height] = sizes[type] || [48, 24];
  return { x: Math.round((CANVAS_WIDTH - width) / 2), y: Math.round((CANVAS_HEIGHT - height) / 2), width, height };
}

function minimumSize(element) {
  if (element.type === "slot") return { width: 12, height: 12 };
  if (element.type === "progress") return { width: 16, height: 4 };
  if (element.type === "text") return { width: 8, height: 8 };
  return { width: 10, height: 10 };
}

function pointOnCanvas(canvas, event) {
  const bounds = canvas.getBoundingClientRect();
  return {
    x: clamp((event.clientX - bounds.left) * (CANVAS_WIDTH / bounds.width), 0, CANVAS_WIDTH),
    y: clamp((event.clientY - bounds.top) * (CANVAS_HEIGHT / bounds.height), 0, CANVAS_HEIGHT),
  };
}

function normalizedBox(start, end) {
  const x = Math.min(start.x, end.x);
  const y = Math.min(start.y, end.y);
  return { x, y, width: Math.abs(end.x - start.x), height: Math.abs(end.y - start.y) };
}

function intersects(first, second) {
  return first.x <= second.x + second.width && first.x + first.width >= second.x && first.y <= second.y + second.height && first.y + first.height >= second.y;
}

function snap(value, canvas) {
  return canvas.snap ? Math.round(value / canvas.gridSize) * canvas.gridSize : value;
}

function commonValue(elements, fieldName) {
  return mixedValue(elements, fieldName) ? "" : elements[0][fieldName];
}

function mixedValue(elements, fieldName) {
  return elements.some((element) => element[fieldName] !== elements[0][fieldName]);
}

function uniqueName(base, elements) {
  const names = new Set(elements.map((element) => element.name.toLowerCase()));
  if (!names.has(base.toLowerCase())) return base;
  let suffix = 2;
  while (names.has(`${base} ${suffix}`.toLowerCase())) suffix += 1;
  return `${base} ${suffix}`;
}

function createStableId(prefix, existing = []) {
  return uniqueStableId("", prefix, existing);
}

function uniqueStableId(candidate, prefix, existing) {
  const used = new Set(existing);
  const cleaned = String(candidate || "").trim().slice(0, 128);
  if (cleaned && !used.has(cleaned)) return cleaned;
  let id;
  do {
    const random = globalThis.crypto?.randomUUID?.().replaceAll("-", "") || `${Date.now().toString(36)}${(++idSequence).toString(36)}`;
    id = `${prefix}_${random}`;
  } while (used.has(id));
  return id;
}

function presetButton(value, label, active) {
  return `<button type="button" class="ax-ge__preset ${active === value ? "is-active" : ""}" data-preset="${value}" aria-pressed="${active === value}">${label}</button>`;
}

function field(label, name, value, type) {
  return `<label class="ax-ge__field"><span>${label}</span><input type="${type}" value="${escapeAttr(value)}" data-field="${name}" /></label>`;
}

function numberField(label, name, value, min, max) {
  return `<label class="ax-ge__field is-number"><span>${label}</span><input type="number" min="${min}" max="${max}" step="1" value="${escapeAttr(value)}" placeholder="Mixed" data-field="${name}" /></label>`;
}

function textAreaField(label, name, value) {
  return `<label class="ax-ge__field"><span>${label}</span><textarea rows="3" data-field="${name}">${escapeHtml(value)}</textarea></label>`;
}

function colorField(label, name, value) {
  return `<label class="ax-ge__field"><span>${label}</span><span class="ax-ge__color-field"><input type="color" value="${escapeAttr(value)}" data-field="${name}" /><i style="background:${escapeAttr(value)}"></i><code>${escapeHtml(value)}</code></span></label>`;
}

function selectField(label, name, value, options) {
  return `<label class="ax-ge__field"><span>${label}</span><select data-field="${name}">${options.map(([optionValue, optionLabel]) => `<option value="${escapeAttr(optionValue)}" ${value === optionValue ? "selected" : ""}>${escapeHtml(optionLabel)}</option>`).join("")}</select></label>`;
}

function svgIcon(name, extraClass = "") {
  return `<svg class="ax-ge__icon ${extraClass}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ICONS.rectangle}</svg>`;
}

function ensureStylesheet() {
  if (document.querySelector('link[data-axoli-gui-editor-style], style[data-axoli-gui-editor-style]')) return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = new URL("./gui-editor.css", import.meta.url).href;
  link.dataset.axoliGuiEditorStyle = "";
  document.head.append(link);
}

function titleCase(value) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function shortId(value) {
  return value.length > 14 ? `${value.slice(0, 6)}...${value.slice(-5)}` : value;
}

function safeColor(value, fallback) {
  const color = String(value || "").trim();
  return /^#[0-9a-f]{6}$/i.test(color) ? color.toLowerCase() : fallback;
}

function number(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function integer(value, fallback) {
  return Math.round(number(value, fallback));
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function clone(value) {
  return typeof structuredClone === "function" ? structuredClone(value) : JSON.parse(JSON.stringify(value));
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[character]);
}

function escapeAttr(value) {
  return escapeHtml(value);
}
