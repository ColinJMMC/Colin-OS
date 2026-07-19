import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildProjectFiles } from "../src/frontend/project-builder.js";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(scriptDir, "..");
const [manifestPath, outputPath = resolve(projectRoot, ".tmp", "generated-project-check")] = process.argv.slice(2);
if (!manifestPath) throw new Error("Usage: node scripts/verify-generated-project.mjs <workspace.json> [output-directory]");

const workspace = JSON.parse((await readFile(resolve(manifestPath), "utf8")).replace(/^\uFEFF/, ""));
workspace.resources = [];
const output = resolve(outputPath);
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });

for (const file of await buildProjectFiles(workspace)) {
  const destination = resolve(output, file.path);
  await mkdir(dirname(destination), { recursive: true });
  await writeFile(destination, file.bytes);
}

await cp(resolve(projectRoot, "src-tauri", "resources", "gradle-wrapper", "gradlew.bat"), resolve(output, "gradlew.bat"));
await cp(resolve(projectRoot, "src-tauri", "resources", "gradle-wrapper", "gradlew"), resolve(output, "gradlew"));
await mkdir(resolve(output, "gradle", "wrapper"), { recursive: true });
await cp(resolve(projectRoot, "src-tauri", "resources", "gradle-wrapper", "gradle-wrapper.jar"), resolve(output, "gradle", "wrapper", "gradle-wrapper.jar"));
await cp(resolve(projectRoot, "src-tauri", "resources", "gradle-wrapper", "gradle-wrapper.properties"), resolve(output, "gradle", "wrapper", "gradle-wrapper.properties"));

console.log(output);
