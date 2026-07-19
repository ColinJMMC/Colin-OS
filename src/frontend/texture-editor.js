let activeCleanup = null;
let activePresenceLayer = null;
let activePresenceTexture = null;
let activeRemoteParticipants = [];
let activeFlashTimers = [];

export function mountTextureEditor({
  canvas,
  preview,
  texture,
  tool,
  color,
  onChange,
  onColorPick,
  onPointerPresence,
  participants = [],
}) {
  activeCleanup?.();
  if (!canvas || !texture) return;

  drawTexture(canvas, texture, true);
  if (preview) drawTexture(preview, texture, false);

  let pointerId = null;
  let previousCell = null;
  let changed = false;
  const changedCells = new Map();
  let hoverTimer = null;
  activePresenceTexture = texture;
  activeRemoteParticipants = Array.isArray(participants) ? participants : [];
  activePresenceLayer = canvas.parentElement?.querySelector(".pixel-presence-layer") || null;

  const publishPresence = (event, state) => {
    const cell = cellAtPointer(canvas, texture, event);
    if (!cell) return;
    onPointerPresence?.({
      kind: "pixel",
      editorId: texture.id,
      pixel: cell,
      state,
      tool,
      color,
      updatedAt: Date.now(),
    });
  };

  const paint = (event) => {
    const cell = cellAtPointer(canvas, texture, event);
    if (!cell) return;
    if (tool === "eyedropper") {
      const sampled = texture.pixels[indexFor(texture, cell.x, cell.y)];
      if (sampled) onColorPick?.(sampled);
      return;
    }

    const nextColor = tool === "eraser" ? null : color;
    const cells = previousCell ? lineCells(previousCell, cell) : [cell];
    for (const point of cells) {
      const index = indexFor(texture, point.x, point.y);
      if (texture.pixels[index] !== nextColor) {
        texture.pixels[index] = nextColor;
        changed = true;
        changedCells.set(`${point.x}:${point.y}`, { x: point.x, y: point.y });
      }
    }
    previousCell = cell;
    drawTexture(canvas, texture, true);
    if (preview) drawTexture(preview, texture, false);
  };

  const pointerDown = (event) => {
    if (event.button !== 0) return;
    pointerId = event.pointerId;
    previousCell = null;
    changed = false;
    canvas.setPointerCapture(pointerId);
    publishPresence(event, "pressed");
    paint(event);
    event.preventDefault();
  };

  const pointerMove = (event) => {
    const painting = event.pointerId === pointerId;
    publishPresence(event, painting ? "painting" : "hover");
    if (painting && tool !== "eyedropper") {
      paint(event);
      event.preventDefault();
    }
  };

  const pointerEnd = (event) => {
    if (event.pointerId !== pointerId) return;
    if (canvas.hasPointerCapture(pointerId)) canvas.releasePointerCapture(pointerId);
    pointerId = null;
    previousCell = null;
    publishPresence(event, "click");
    window.clearTimeout(hoverTimer);
    hoverTimer = window.setTimeout(() => publishPresence(event, "hover"), 140);
    if (changed) {
      texture.updatedAt = new Date().toISOString();
      onChange?.(texture, { pixels: Array.from(changedCells.values()) });
    }
  };

  const pointerLeave = (event) => {
    if (event.pointerId === pointerId) return;
    onPointerPresence?.(null);
  };

  canvas.addEventListener("pointerdown", pointerDown);
  canvas.addEventListener("pointermove", pointerMove);
  canvas.addEventListener("pointerup", pointerEnd);
  canvas.addEventListener("pointercancel", pointerEnd);
  canvas.addEventListener("pointerleave", pointerLeave);

  renderTexturePresence();

  activeCleanup = () => {
    window.clearTimeout(hoverTimer);
    canvas.removeEventListener("pointerdown", pointerDown);
    canvas.removeEventListener("pointermove", pointerMove);
    canvas.removeEventListener("pointerup", pointerEnd);
    canvas.removeEventListener("pointercancel", pointerEnd);
    canvas.removeEventListener("pointerleave", pointerLeave);
    onPointerPresence?.(null);
    activePresenceLayer?.replaceChildren();
    activeFlashTimers.forEach((timer) => window.clearTimeout(timer));
    activeFlashTimers = [];
    activePresenceLayer = null;
    activePresenceTexture = null;
    activeRemoteParticipants = [];
  };
}

export function disposeTextureEditor() {
  activeCleanup?.();
  activeCleanup = null;
}

export function updateTextureRemotePresence(participants = []) {
  activeRemoteParticipants = Array.isArray(participants) ? participants : [];
  renderTexturePresence();
}

export function flashTextureChanges(pixels = [], color = "#ed6f9e") {
  if (!activePresenceLayer || !activePresenceTexture) return;
  const texture = activePresenceTexture;
  for (const pixel of pixels.slice(0, 256)) {
    const x = Number(pixel?.x);
    const y = Number(pixel?.y);
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x >= texture.width || y >= texture.height) continue;
    const marker = document.createElement("div");
    marker.className = "pixel-change-flash";
    marker.style.setProperty("--presence", color);
    marker.style.left = `${(x / texture.width) * 100}%`;
    marker.style.top = `${(y / texture.height) * 100}%`;
    marker.style.width = `${100 / texture.width}%`;
    marker.style.height = `${100 / texture.height}%`;
    activePresenceLayer.appendChild(marker);
    const timer = window.setTimeout(() => {
      marker.remove();
      activeFlashTimers = activeFlashTimers.filter((candidate) => candidate !== timer);
    }, 950);
    activeFlashTimers.push(timer);
  }
}

function renderTexturePresence() {
  if (!activePresenceLayer || !activePresenceTexture) return;
  const texture = activePresenceTexture;
  const stale = new Map(Array.from(activePresenceLayer.querySelectorAll("[data-pixel-cursor]"), (node) => [node.dataset.pixelCursor, node]));
  for (const participant of activeRemoteParticipants) {
    const cursor = participant?.cursor;
    if (participant?.isLocal || cursor?.kind !== "pixel" || cursor.editorId !== texture.id || !cursor.pixel) continue;
    const x = Number(cursor.pixel.x);
    const y = Number(cursor.pixel.y);
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x >= texture.width || y >= texture.height) continue;
    const key = String(participant.clientId);
    const marker = stale.get(key) || document.createElement("div");
    stale.delete(key);
    marker.dataset.pixelCursor = key;
    marker.replaceChildren();
    marker.className = `pixel-live-cursor ${cursor.state === "painting" ? "painting" : cursor.state === "click" ? "click" : ""}`;
    marker.style.setProperty("--presence", participant.user?.color || "#ed6f9e");
    marker.style.left = `${(x / texture.width) * 100}%`;
    marker.style.top = `${(y / texture.height) * 100}%`;
    marker.style.width = `${100 / texture.width}%`;
    marker.style.height = `${100 / texture.height}%`;
    const label = document.createElement("span");
    const swatch = document.createElement("i");
    swatch.style.setProperty("--cursor-color", cursor.color || "transparent");
    const text = document.createElement("b");
    text.textContent = `${participant.user?.name || "Collaborator"} · ${cursor.tool || "brush"}`;
    label.append(swatch, text);
    marker.appendChild(label);
    activePresenceLayer.appendChild(marker);
  }
  stale.forEach((node) => node.remove());
}

export function drawTexture(canvas, texture, showGrid = false) {
  if (!canvas || !texture) return;
  const context = canvas.getContext("2d", { alpha: true });
  const displayWidth = canvas.width;
  const displayHeight = canvas.height;
  const cellWidth = displayWidth / texture.width;
  const cellHeight = displayHeight / texture.height;

  context.clearRect(0, 0, displayWidth, displayHeight);
  drawCheckerboard(context, displayWidth, displayHeight, Math.max(4, Math.floor(cellWidth / 2)));
  context.imageSmoothingEnabled = false;

  texture.pixels.forEach((pixel, index) => {
    if (!pixel) return;
    const x = index % texture.width;
    const y = Math.floor(index / texture.width);
    context.fillStyle = pixel;
    context.fillRect(Math.floor(x * cellWidth), Math.floor(y * cellHeight), Math.ceil(cellWidth), Math.ceil(cellHeight));
  });

  if (showGrid && cellWidth >= 8 && cellHeight >= 8) {
    context.beginPath();
    context.strokeStyle = "rgba(10, 8, 12, 0.34)";
    context.lineWidth = 1;
    for (let x = 1; x < texture.width; x += 1) {
      const position = Math.round(x * cellWidth) + 0.5;
      context.moveTo(position, 0);
      context.lineTo(position, displayHeight);
    }
    for (let y = 1; y < texture.height; y += 1) {
      const position = Math.round(y * cellHeight) + 0.5;
      context.moveTo(0, position);
      context.lineTo(displayWidth, position);
    }
    context.stroke();
  }
}

export async function textureToPngBytes(texture) {
  const canvas = document.createElement("canvas");
  canvas.width = texture.width;
  canvas.height = texture.height;
  const context = canvas.getContext("2d");
  const image = context.createImageData(texture.width, texture.height);

  texture.pixels.forEach((pixel, index) => {
    if (!pixel) return;
    const [red, green, blue, alpha] = parseColor(pixel);
    image.data[index * 4] = red;
    image.data[index * 4 + 1] = green;
    image.data[index * 4 + 2] = blue;
    image.data[index * 4 + 3] = alpha;
  });
  context.putImageData(image, 0, 0);

  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((result) => result ? resolve(result) : reject(new Error("Texture PNG encoding failed.")), "image/png");
  });
  return new Uint8Array(await blob.arrayBuffer());
}

function cellAtPointer(canvas, texture, event) {
  const bounds = canvas.getBoundingClientRect();
  const x = Math.floor(((event.clientX - bounds.left) / bounds.width) * texture.width);
  const y = Math.floor(((event.clientY - bounds.top) / bounds.height) * texture.height);
  if (x < 0 || y < 0 || x >= texture.width || y >= texture.height) return null;
  return { x, y };
}

function indexFor(texture, x, y) {
  return y * texture.width + x;
}

function lineCells(start, end) {
  const points = [];
  let x = start.x;
  let y = start.y;
  const dx = Math.abs(end.x - start.x);
  const sx = start.x < end.x ? 1 : -1;
  const dy = -Math.abs(end.y - start.y);
  const sy = start.y < end.y ? 1 : -1;
  let error = dx + dy;

  while (true) {
    points.push({ x, y });
    if (x === end.x && y === end.y) break;
    const doubled = 2 * error;
    if (doubled >= dy) {
      error += dy;
      x += sx;
    }
    if (doubled <= dx) {
      error += dx;
      y += sy;
    }
  }
  return points;
}

function drawCheckerboard(context, width, height, size) {
  context.fillStyle = "#d8d5da";
  context.fillRect(0, 0, width, height);
  context.fillStyle = "#a9a5ad";
  for (let y = 0; y < height; y += size) {
    for (let x = 0; x < width; x += size) {
      if ((x / size + y / size) % 2 === 0) context.fillRect(x, y, size, size);
    }
  }
}

function parseColor(value) {
  const hex = String(value || "#000000").replace("#", "");
  if (hex.length === 3) {
    return [
      parseInt(hex[0] + hex[0], 16),
      parseInt(hex[1] + hex[1], 16),
      parseInt(hex[2] + hex[2], 16),
      255,
    ];
  }
  if (hex.length === 8) {
    return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16), parseInt(hex.slice(6, 8), 16)];
  }
  return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16), 255];
}
