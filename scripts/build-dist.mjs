import { copyFile, mkdir, rm } from "node:fs/promises";
import { dirname, join } from "node:path";

const files = [
  "index.html",
  "styles.css",
  "src/app.js",
  "assets/pink_logo.png",
  "assets/gradle-wrapper/gradlew",
  "assets/gradle-wrapper/gradlew.bat",
  "assets/gradle-wrapper/gradle-wrapper.jar",
  "assets/gradle-wrapper/gradle-wrapper.properties",
];

await rm("dist", { recursive: true, force: true });

for (const file of files) {
  const destination = join("dist", file);
  await mkdir(dirname(destination), { recursive: true });
  await copyFile(file, destination);
}
