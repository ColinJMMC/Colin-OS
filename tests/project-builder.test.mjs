import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { buildProjectFiles } from "../src/frontend/project-builder.js";

function workspaceFixture() {
  return {
    name: "Manifest Test",
    modId: "manifest_test",
    packageName: "com.axoli.manifest_test",
    loader: "NeoForge",
    minecraftVersion: "1.21.1",
    neoForgeVersion: "21.1.232",
    memoryMb: 4096,
    projectDir: "C:\\Axoli\\ManifestTest",
    username: "DevPlayer",
    elements: [],
    resources: [],
    variables: [],
  };
}

function text(files, path) {
  const file = files.find((candidate) => candidate.path === path);
  assert.ok(file, `Expected generated file ${path}`);
  return new TextDecoder().decode(file.bytes);
}

test("NeoForge manifest is concrete and targets the fixed runtime", async () => {
  const files = await buildProjectFiles(workspaceFixture());
  const mods = text(files, "src/main/resources/META-INF/neoforge.mods.toml");
  assert.equal(mods.includes("${"), false);
  assert.match(mods, /modId="manifest_test"/);
  assert.match(mods, /\[\[dependencies\.manifest_test\]\]/);
  assert.match(mods, /versionRange="\[21\.1\.232,\)"/);
  assert.match(mods, /versionRange="\[1\.21\.1\]"/);
});

test("Minecraft 1.21.1 resources use pack format 34", async () => {
  const files = await buildProjectFiles(workspaceFixture());
  const pack = JSON.parse(text(files, "src/main/resources/pack.mcmeta"));
  assert.equal(pack.pack.pack_format, 34);
});

test("selected NeoForge global triggers generate real event subscribers", async () => {
  const workspace = workspaceFixture();
  workspace.elements.push({
    type: "procedure",
    name: "Player Tick",
    registryName: "player_tick",
    procedureState: { triggerId: "PLAYER_TICK" },
    blocklyState: {},
  });
  const files = await buildProjectFiles(workspace);
  const source = text(files, "src/main/java/com/axoli/manifest_test/procedures/PlayerTickProcedure.java");
  assert.match(source, /@EventBusSubscriber\(modid = "manifest_test"\)/);
  assert.match(source, /@SubscribeEvent/);
  assert.match(source, /PlayerTickEvent\.Post event/);
});

test("right-click sneaking procedure opens a generated GUI from a legacy text shadow", async () => {
  const workspace = workspaceFixture();
  workspace.elements.push(
    {
      id: "gui-test",
      type: "gui",
      name: "Test GUI",
      registryName: "test_gui",
      guiDesign: { width: 215, height: 151, elements: [], assets: [] },
    },
    {
      id: "procedure-open-test",
      type: "procedure",
      name: "Open Test",
      registryName: "open_test",
      procedureState: { triggerId: "RIGHT_CLICK_BLOCK" },
      blocklyState: sneakingOpenGuiState("RIGHT_CLICK_BLOCK", {
        SCREEN: { shadow: { type: "text", fields: { TEXT: "test_gui" } } },
      }),
    },
  );

  const files = await buildProjectFiles(workspace);
  const procedure = text(files, "src/main/java/com/axoli/manifest_test/procedures/OpenTestProcedure.java");
  const mod = text(files, "src/main/java/com/axoli/manifest_test/ManifestTestMod.java");
  const menu = text(files, "src/main/java/com/axoli/manifest_test/gui/TestGUIMenu.java");
  const screen = text(files, "src/main/java/com/axoli/manifest_test/gui/TestGUIScreen.java");
  const client = text(files, "src/main/java/com/axoli/manifest_test/ManifestTestModClient.java");

  assert.match(procedure, /RightClickBlock event/);
  assert.match(procedure, /event\.getEntity\(\)\.isShiftKeyDown\(\)/);
  assert.match(procedure, /TestGUIMenu\.open\(serverPlayer\)/);
  assert.doesNotMatch(procedure, /Blockly statements are preserved/);
  assert.match(mod, /DeferredRegister<MenuType<\?>> MENUS/);
  assert.match(mod, /TEST_GUI_MENU = MENUS\.register/);
  assert.match(menu, /extends AbstractContainerMenu/);
  assert.match(menu, /player\.openMenu\(new SimpleMenuProvider/);
  assert.match(screen, /extends AbstractContainerScreen<TestGUIMenu>/);
  assert.match(screen, /this\.imageWidth = 215/);
  assert.match(client, /event\.register\(ManifestTestMod\.TEST_GUI_MENU\.get\(\), TestGUIScreen::new\)/);
});

test("block-break procedures and dropdown references generate executable GUI and effect actions", async () => {
  const workspace = workspaceFixture();
  workspace.elements.push(
    { id: "gui-test", type: "gui", name: "Test GUI", registryName: "test_gui", guiDesign: { elements: [], assets: [] } },
    {
      id: "procedure-break-test",
      type: "procedure",
      name: "Break Test",
      registryName: "break_test",
      procedureState: { triggerId: "RIGHT_CLICK_BLOCK" },
      blocklyState: sneakingOpenGuiState("BLOCK_BREAK", {}, { SCREEN: "gui-test" }),
    },
    {
      id: "procedure-effect-test",
      type: "procedure",
      name: "Effect Test",
      registryName: "effect_test",
      procedureState: { triggerId: "RIGHT_CLICK_BLOCK" },
      blocklyState: {
        blocks: {
          blocks: [{
            type: "axoli_procedure_entry",
            fields: { TRIGGER: "RIGHT_CLICK_BLOCK" },
            next: {
              block: {
                type: "axoli_apply_effect",
                fields: { EFFECT: "minecraft:speed" },
                inputs: {
                  ENTITY: { block: { type: "axoli_event_player" } },
                  TICKS: { shadow: { type: "math_number", fields: { NUM: 200 } } },
                },
                next: {
                  block: {
                    type: "axoli_remove_effect",
                    fields: { EFFECT: "minecraft:speed" },
                    inputs: { ENTITY: { block: { type: "axoli_event_player" } } },
                  },
                },
              },
            },
          }],
        },
      },
    },
  );

  const files = await buildProjectFiles(workspace);
  const breakProcedure = text(files, "src/main/java/com/axoli/manifest_test/procedures/BreakTestProcedure.java");
  const effectProcedure = text(files, "src/main/java/com/axoli/manifest_test/procedures/EffectTestProcedure.java");

  assert.match(breakProcedure, /BlockEvent\.BreakEvent event/);
  assert.match(breakProcedure, /event\.getPlayer\(\)\.isShiftKeyDown\(\)/);
  assert.match(breakProcedure, /TestGUIMenu\.open\(serverPlayer\)/);
  assert.match(effectProcedure, /ResourceLocation\.parse\("minecraft:speed"\)/);
  assert.match(effectProcedure, /new net\.minecraft\.world\.effect\.MobEffectInstance\(effect, Math\.max\(1, \(int\) \(200\)\)\)/);
  assert.match(effectProcedure, /ifPresent\(livingEntity::removeEffect\)/);
});

test("Minecraft variable types generate compile-safe Java defaults", async () => {
  const workspace = workspaceFixture();
  workspace.variables = [
    { name: "held_stack", type: "itemstack", initialValue: "automatic" },
    { name: "target", type: "entity", initialValue: "automatic" },
    { name: "state", type: "blockstate", initialValue: "automatic" },
    { name: "facing", type: "direction", initialValue: "south" },
    { name: "motion", type: "vector", initialValue: "automatic" },
  ];
  const files = await buildProjectFiles(workspace);
  const source = text(files, "src/main/java/com/axoli/manifest_test/ManifestTestModVariables.java");
  assert.match(source, /ItemStack held_stack = net\.minecraft\.world\.item\.ItemStack\.EMPTY/);
  assert.match(source, /Entity target = null/);
  assert.match(source, /BlockState state = net\.minecraft\.world\.level\.block\.Blocks\.AIR\.defaultBlockState\(\)/);
  assert.match(source, /Direction facing = net\.minecraft\.core\.Direction\.SOUTH/);
  assert.match(source, /Vec3 motion = net\.minecraft\.world\.phys\.Vec3\.ZERO/);
});

test("expanded procedure actions and typed returns generate executable Java", async () => {
  const workspace = JSON.parse(await readFile(new URL("./fixtures/procedure-coverage.workspace.json", import.meta.url), "utf8"));
  const files = await buildProjectFiles(workspace);
  const interaction = text(files, "src/main/java/com/axoli/procedure_coverage/procedures/InteractionFlowProcedure.java");
  const reward = text(files, "src/main/java/com/axoli/procedure_coverage/procedures/RewardValueProcedure.java");

  assert.doesNotMatch(interaction, /Unsupported procedure block/);
  assert.match(interaction, /setBlock\(event\.getPos\(\)/);
  assert.match(interaction, /setDeltaMovement\(0, 0\.35, 0\)/);
  assert.match(interaction, /displayClientMessage/);
  assert.match(interaction, /sendParticles/);
  assert.match(interaction, /playSound/);
  assert.match(interaction, /removeAllEffects/);
  assert.match(reward, /public static double execute\(\)/);
  assert.match(reward, /return 3;/);
});

function sneakingOpenGuiState(trigger, screenInput = {}, screenFields = {}) {
  return {
    blocks: {
      blocks: [{
        type: "axoli_procedure_entry",
        fields: { TRIGGER: trigger },
        next: {
          block: {
            type: "controls_if",
            inputs: {
              IF0: {
                block: {
                  type: "axoli_player_sneaking",
                  inputs: { PLAYER: { block: { type: "axoli_event_player" } } },
                },
              },
              DO0: {
                block: {
                  type: "axoli_open_menu",
                  fields: screenFields,
                  inputs: {
                    ...screenInput,
                    PLAYER: { block: { type: "axoli_event_player" } },
                  },
                },
              },
            },
          },
        },
      }],
    },
  };
}
