import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("IDE footer is pinned to a fixed grid row even when presence is hidden", async () => {
  const css = await readFile(new URL("../styles.css", import.meta.url), "utf8");
  assert.match(css, /\.status-bar\s*\{\s*grid-row:\s*5;/);
  assert.match(css, /\.status-bar\s*\{[\s\S]*?height:\s*22px;[\s\S]*?max-height:\s*22px;[\s\S]*?contain:\s*size layout paint;/);
  assert.match(css, /\.ide-body\s*\{\s*grid-row:\s*4;/);
});
