import { registryName, uid } from "./storage.js";

const MAX_SOURCE_BYTES = 8 * 1024 * 1024;
const MAX_DIMENSION = 2048;

export async function chooseImageAsset() {
  const file = await pickImageFile();
  if (!file) return null;
  if (file.size > MAX_SOURCE_BYTES) {
    throw new Error("Images must be 8 MB or smaller.");
  }

  const sourceUrl = await readAsDataUrl(file);
  const image = await loadImage(sourceUrl);
  const scale = Math.min(1, MAX_DIMENSION / Math.max(image.naturalWidth, image.naturalHeight));
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { alpha: true });
  context.imageSmoothingEnabled = false;
  context.drawImage(image, 0, 0, width, height);

  return {
    id: uid("image"),
    kind: "image",
    name: registryName(file.name.replace(/\.[^.]+$/, "")),
    mime: "image/png",
    width,
    height,
    dataUrl: canvas.toDataURL("image/png"),
    updatedAt: new Date().toISOString(),
  };
}

function pickImageFile() {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/png,image/jpeg,image/webp";
    input.hidden = true;
    input.addEventListener("change", () => {
      resolve(input.files?.[0] || null);
      input.remove();
    }, { once: true });
    input.addEventListener("cancel", () => {
      resolve(null);
      input.remove();
    }, { once: true });
    document.body.append(input);
    input.click();
  });
}

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => resolve(String(reader.result)), { once: true });
    reader.addEventListener("error", () => reject(new Error("The selected image could not be read.")), { once: true });
    reader.readAsDataURL(file);
  });
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.addEventListener("load", () => resolve(image), { once: true });
    image.addEventListener("error", () => reject(new Error("The selected file is not a readable image.")), { once: true });
    image.src = url;
  });
}
