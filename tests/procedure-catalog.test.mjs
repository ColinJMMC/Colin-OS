import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  BLOCK_CATALOG,
  TRIGGER_CATALOG,
  analyzeProcedureDependencies,
  getProcedureTrigger,
  searchProcedureCatalog,
} from "../src/frontend/procedure-catalog.js";
import { PROCEDURE_TEMPLATES } from "../src/frontend/blockly-editor.js";

test("procedure catalog exposes a broad compact block library and global triggers", () => {
  assert.ok(BLOCK_CATALOG.length >= 60);
  assert.ok(TRIGGER_CATALOG.length >= 15);
  assert.ok(PROCEDURE_TEMPLATES.length >= 6);
  assert.ok(TRIGGER_CATALOG.some((trigger) => trigger.id === "PLAYER_PICKS_UP_ITEM"));
  assert.ok(BLOCK_CATALOG.some((block) => block.type === "axoli_set_entity_velocity"));
  assert.equal(
    getProcedureTrigger("ENTITY_HURT").eventClass,
    "net.neoforged.neoforge.event.entity.living.LivingIncomingDamageEvent",
  );
});

test("ranked procedure search finds relevant NeoForge actions", () => {
  const results = searchProcedureCatalog("damage entity");
  assert.ok(results.total >= 2);
  assert.ok(results.results.some((entry) => entry.type === "axoli_damage_target"));
});

test("trigger dependency analysis distinguishes supplied and missing context", () => {
  const complete = analyzeProcedureDependencies(["axoli_event_player"], "PLAYER_TICK");
  assert.deepEqual(complete.missing, []);

  const incomplete = analyzeProcedureDependencies(["axoli_gui_button_id"], "PLAYER_TICK");
  assert.deepEqual(incomplete.missing, ["guiButtonId"]);
});

test("the procedure entry block owns the global trigger selector", () => {
  const editorSource = readFileSync(
    new URL("../src/frontend/blockly-editor.js", import.meta.url),
    "utf8",
  );
  assert.ok(editorSource.includes('.appendField(triggerField, "TRIGGER")'));
  assert.ok(editorSource.includes('appendDummyInput("GLOBAL_TRIGGER")'));
  assert.ok(!editorSource.includes("function createTriggerControl"));
  assert.ok(!editorSource.includes("axoli-trigger-control"));
});
