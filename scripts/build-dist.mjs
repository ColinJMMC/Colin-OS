import { copyFile, cp, mkdir, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { nodeResolve } from "@rollup/plugin-node-resolve";
import { rollup } from "rollup";

const files = [
  "index.html",
  "styles.css",
  "assets/pink_logo.png",
];

await rm("dist", { recursive: true, force: true });

for (const file of files) {
  const destination = join("dist", file);
  await mkdir(dirname(destination), { recursive: true });
  await copyFile(file, destination);
}

const bundle = await rollup({
  input: resolve("src/app.js"),
  plugins: [nodeResolve({ browser: true })],
  onwarn(warning, warn) {
    if (warning.code !== "MODULE_LEVEL_DIRECTIVE") warn(warning);
  },
});
await bundle.write({
  file: resolve("dist/src/app.js"),
  format: "es",
  inlineDynamicImports: true,
});
await bundle.close();
await mkdir("dist/src", { recursive: true });
await copyFile("src/frontend/gui-editor.css", "dist/src/gui-editor.css");

await cp("vendor/blockly", "dist/vendor/blockly", { recursive: true });
await mkdir("dist/licenses", { recursive: true });
await copyFile("node_modules/yjs/LICENSE", "dist/licenses/YJS-LICENSE.txt");
await copyFile("node_modules/y-protocols/LICENSE", "dist/licenses/Y-PROTOCOLS-LICENSE.txt");
