import assert from "node:assert/strict";
import test from "node:test";
import {
  migrateLegacyWorkspaceReferences,
  readBlocklyCamera,
  restoreBlocklyCamera,
  workspaceReferenceOptions,
} from "../src/frontend/blockly-editor.js";

test("workspace reference dropdowns expose matching elements and standard effects", () => {
  const elements = [
    { type: "gui", name: "Quest Screen", registryName: "quest_screen" },
    { type: "overlay", name: "HUD", registryName: "hud" },
    { type: "effect", name: "Moonlight", registryName: "moonlight" },
    { type: "item", name: "Wand", registryName: "wand" },
  ];

  assert.deepEqual(workspaceReferenceOptions("gui", elements), [["Quest Screen", "quest_screen"]]);

  const effects = workspaceReferenceOptions("effect", elements);
  assert.ok(effects.some(([label, value]) => label === "Speed" && value === "minecraft:speed"));
  assert.ok(effects.some(([label, value]) => label === "Moonlight" && value === "moonlight"));
  assert.ok(!effects.some(([, value]) => value === "wand"));
});

test("legacy text-shadow references migrate into dropdown fields", () => {
  const legacyState = {
    blocks: {
      blocks: [{
        type: "axoli_open_menu",
        inputs: {
          SCREEN: { shadow: { type: "text", fields: { TEXT: "quest_screen" } } },
          PLAYER: { block: { type: "axoli_event_player" } },
        },
        next: {
          block: {
            type: "axoli_apply_effect",
            inputs: {
              EFFECT: { shadow: { type: "text", fields: { TEXT: "minecraft:speed" } } },
              ENTITY: { block: { type: "axoli_event_entity" } },
            },
          },
        },
      }],
    },
  };

  const migrated = migrateLegacyWorkspaceReferences(legacyState);
  const openMenu = migrated.state.blocks.blocks[0];
  const applyEffect = openMenu.next.block;

  assert.equal(openMenu.fields.SCREEN, "quest_screen");
  assert.equal(openMenu.inputs.SCREEN, undefined);
  assert.equal(openMenu.inputs.PLAYER.block.type, "axoli_event_player");
  assert.equal(applyEffect.fields.EFFECT, "minecraft:speed");
  assert.equal(applyEffect.inputs.EFFECT, undefined);
  assert.deepEqual([...migrated.references.gui], ["quest_screen"]);
  assert.deepEqual([...migrated.references.effect], ["minecraft:speed"]);
  assert.ok(legacyState.blocks.blocks[0].inputs.SCREEN, "migration must not mutate saved input");
});

test("missing saved references remain selectable instead of being replaced", () => {
  const guiOptions = workspaceReferenceOptions("gui", [], ["removed_screen"]);
  const effectOptions = workspaceReferenceOptions("effect", [], ["other_mod:focus"]);

  assert.deepEqual(guiOptions, [["removed_screen (missing)", "removed_screen"]]);
  assert.ok(effectOptions.some(([label, value]) => label === "other_mod:focus (missing)" && value === "other_mod:focus"));
});

test("procedure cameras are retained as local view state", () => {
  const calls = [];
  const workspace = {
    scrollX: -240,
    scrollY: -96,
    getScale: () => 1.15,
    setScale: (scale) => calls.push(["scale", scale]),
    scroll: (x, y) => calls.push(["scroll", x, y]),
  };

  const camera = readBlocklyCamera(workspace);
  assert.deepEqual(camera, { scale: 1.15, scrollX: -240, scrollY: -96 });
  assert.equal(restoreBlocklyCamera(workspace, camera), true);
  assert.deepEqual(calls, [["scale", 1.15], ["scroll", -240, -96]]);
  assert.equal(restoreBlocklyCamera(workspace, { scale: 1, scrollX: NaN, scrollY: 0 }), false);
});
