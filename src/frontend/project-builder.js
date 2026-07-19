import { className, registryName } from "./storage.js";
import { getProcedureTrigger } from "./procedure-catalog.js";
import { textureToPngBytes } from "./texture-editor.js";

const ACCOUNT_UUID = "8667ba71-b85a-4004-afb4-3e7c7b8c3d16";

export async function buildRunPayload(workspace) {
  const files = await buildProjectFiles(workspace);
  return {
    name: workspace.name,
    modId: workspace.modId,
    packageName: workspace.packageName,
    loader: workspace.loader,
    minecraftVersion: workspace.minecraftVersion,
    neoForgeVersion: workspace.neoForgeVersion,
    command: "gradlew.bat runClient",
    gameDir: "run/client",
    memoryMb: Number(workspace.memoryMb) || 4096,
    projectDir: workspace.projectDir,
    username: workspace.username,
    accountName: workspace.username,
    accountUuid: ACCOUNT_UUID,
    accountMode: "offline-dev",
    files: files.map((file) => ({ path: file.path, bytes: Array.from(file.bytes) })),
  };
}

export async function buildProjectFiles(workspace) {
  const javaRoot = `src/main/java/${workspace.packageName.replaceAll(".", "/")}`;
  const files = [
    textFile("settings.gradle", settingsGradle(workspace)),
    textFile("build.gradle", buildGradle(workspace)),
    textFile("gradle.properties", gradleProperties(workspace)),
    textFile("README.md", projectReadme(workspace)),
    textFile("axoli.workspace.json", JSON.stringify(workspace, null, 2)),
    textFile(".axoli/test-environment.json", JSON.stringify(testEnvironment(workspace), null, 2)),
    textFile("run/client/options.txt", clientOptions()),
    textFile(`${javaRoot}/${mainClass(workspace)}.java`, mainModJava(workspace)),
    textFile(`${javaRoot}/${mainClass(workspace)}Variables.java`, variablesJava(workspace)),
    textFile("src/main/resources/META-INF/neoforge.mods.toml", modsToml(workspace)),
    textFile("src/main/resources/pack.mcmeta", packMcmeta(workspace)),
    textFile(`src/main/resources/assets/${workspace.modId}/lang/en_us.json`, langJson(workspace)),
  ];

  for (const procedure of workspace.elements.filter((element) => element.type === "procedure")) {
    files.push(textFile(`.axoli/procedures/${procedure.registryName}.blockly.json`, JSON.stringify(procedure.blocklyState || {}, null, 2)));
    files.push(textFile(`${javaRoot}/procedures/${className(procedure.name)}Procedure.java`, procedureJava(workspace, procedure)));
  }

  for (const gui of workspace.elements.filter((element) => element.type === "gui")) {
    const guiClass = className(gui.name);
    files.push(textFile(`${javaRoot}/gui/${guiClass}Menu.java`, guiMenuJava(workspace, gui)));
    files.push(textFile(`${javaRoot}/gui/${guiClass}Screen.java`, guiScreenJava(workspace, gui)));
  }

  if (workspace.elements.some((element) => element.type === "gui")) {
    files.push(textFile(`${javaRoot}/${mainClass(workspace)}Client.java`, clientRegistrationJava(workspace)));
  }

  for (const layout of workspace.elements.filter((element) => element.type === "gui" || element.type === "overlay")) {
    const design = layout.guiDesign || { version: 1, preset: layout.type, elements: [], assets: [] };
    files.push(textFile(`.axoli/layouts/${layout.registryName}.${layout.type}.json`, JSON.stringify(design, null, 2)));
    for (const asset of design.assets || []) {
      const bytes = pngDataUrlBytes(asset.src);
      if (!bytes) continue;
      files.push(binaryFile(
        `src/main/resources/assets/${workspace.modId}/textures/gui/${layout.registryName}/${registryName(asset.name)}.png`,
        bytes,
      ));
    }
  }

  for (const texture of workspace.resources.filter((resource) => resource.kind === "texture")) {
    files.push(binaryFile(`src/main/resources/assets/${workspace.modId}/textures/axoli/${registryName(texture.name)}.png`, await textureToPngBytes(texture)));
  }

  for (const element of workspace.elements.filter((candidate) => candidate.type === "item" || candidate.type === "block")) {
    const texture = workspace.resources.find((resource) => resource.id === element.textureId) || workspace.resources[0];
    const textureFolder = element.type === "block" ? "block" : "item";
    if (texture) {
      files.push(binaryFile(`src/main/resources/assets/${workspace.modId}/textures/${textureFolder}/${element.registryName}.png`, await textureToPngBytes(texture)));
    }
    files.push(textFile(`src/main/resources/assets/${workspace.modId}/models/item/${element.registryName}.json`, itemModel(workspace, element)));
    if (element.type === "block") {
      files.push(textFile(`src/main/resources/assets/${workspace.modId}/models/block/${element.registryName}.json`, blockModel(workspace, element)));
      files.push(textFile(`src/main/resources/assets/${workspace.modId}/blockstates/${element.registryName}.json`, blockState(workspace, element)));
    }
  }

  return files;
}

function textFile(path, content) {
  return { path, bytes: new TextEncoder().encode(content) };
}

function binaryFile(path, bytes) {
  return { path, bytes };
}

function pngDataUrlBytes(source) {
  const match = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(String(source || ""));
  if (!match) return null;
  const binary = atob(match[1]);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function mainClass(workspace) {
  return className(`${workspace.name} Mod`);
}

function settingsGradle(workspace) {
  return `pluginManagement {
    repositories {
        mavenLocal()
        gradlePluginPortal()
        maven { url = 'https://maven.neoforged.net/releases' }
    }
}

plugins {
    id 'org.gradle.toolchains.foojay-resolver-convention' version '1.0.0'
}

rootProject.name = '${escapeGradle(workspace.modId)}'
`;
}

function buildGradle(workspace) {
  return `plugins {
    id 'eclipse'
    id 'net.neoforged.moddev' version '2.0.141'
}

version = '1.0.0'
group = '${escapeGradle(workspace.packageName)}'
base.archivesName = '${escapeGradle(workspace.modId)}'

java.toolchain.languageVersion = JavaLanguageVersion.of(21)

neoForge {
    version = "${workspace.neoForgeVersion}"

    runs {
        client {
            client()
            gameDirectory = project.file('run/client')

            def axoliJvmOptions = System.getenv('AXOLI_JVM_OPTIONS')
            if (axoliJvmOptions) {
                axoliJvmOptions.split('\\\\s+').findAll { it.trim() }.each { argument -> jvmArgument(argument) }
            }

            programArgument '--username'
            programArgument(System.getenv('AXOLI_TEST_USERNAME') ?: 'DevPlayer')
            programArgument '--uuid'
            programArgument(System.getenv('AXOLI_TEST_UUID') ?: '${ACCOUNT_UUID}')
        }

        configureEach {
            systemProperty 'forge.logging.markers', 'REGISTRIES'
            logLevel = org.slf4j.event.Level.INFO
        }
    }

    mods {
        "${workspace.modId}" {
            sourceSet sourceSets.main
        }
    }
}

tasks.withType(JavaCompile).configureEach {
    options.encoding = 'UTF-8'
}
`;
}

function gradleProperties(workspace) {
  const memoryMb = Number.isFinite(Number(workspace.memoryMb)) ? Math.max(2048, Math.round(Number(workspace.memoryMb))) : 4096;
  return `org.gradle.jvmargs=-Xmx${memoryMb}M
org.gradle.daemon=true
org.gradle.parallel=true
org.gradle.caching=true
org.gradle.configuration-cache=true

minecraft_version=${workspace.minecraftVersion}
neoforge_version=${workspace.neoForgeVersion}
mod_id=${workspace.modId}
mod_name=${workspace.name}
mod_license=All Rights Reserved
mod_version=1.0.0
mod_group_id=${workspace.packageName}
mod_authors=Axoli Creator
mod_description=Generated with Axoli Creator.
`;
}

function projectReadme(workspace) {
  return `# ${workspace.name}

Generated with Axoli Creator for Minecraft ${workspace.minecraftVersion} and NeoForge ${workspace.neoForgeVersion}.

Run the local development client with \`.\\gradlew.bat runClient\`.
`;
}

function testEnvironment(workspace) {
  return {
    command: "gradlew.bat runClient",
    gameDir: "run/client",
    memoryMb: workspace.memoryMb,
    projectDir: workspace.projectDir,
    account: { name: workspace.username, uuid: ACCOUNT_UUID, mode: "offline-dev" },
    minecraftVersion: workspace.minecraftVersion,
    neoForgeVersion: workspace.neoForgeVersion,
  };
}

function mainModJava(workspace) {
  const items = workspace.elements.filter((element) => element.type === "item");
  const blocks = workspace.elements.filter((element) => element.type === "block");
  const guis = workspace.elements.filter((element) => element.type === "gui");
  const itemRegistrations = items.map((element) => `    public static final Supplier<Item> ${constantName(element.registryName)} = ITEMS.register("${element.registryName}", () -> new Item(new Item.Properties()));`).join("\n");
  const blockRegistrations = blocks.map((element) => `    public static final Supplier<Block> ${constantName(element.registryName)} = BLOCKS.register("${element.registryName}", () -> new Block(BlockBehaviour.Properties.of().strength(2.0F, 6.0F)));
    public static final Supplier<Item> ${constantName(element.registryName)}_ITEM = ITEMS.register("${element.registryName}", () -> new BlockItem(${constantName(element.registryName)}.get(), new Item.Properties()));`).join("\n");
  const menuRegistrations = guis.map((gui) => `    public static final Supplier<MenuType<${className(gui.name)}Menu>> ${constantName(gui.registryName)}_MENU = MENUS.register("${gui.registryName}", () -> new MenuType<>(${className(gui.name)}Menu::new, FeatureFlags.DEFAULT_FLAGS));`).join("\n");

  return `package ${workspace.packageName};

import java.util.function.Supplier;
import net.minecraft.core.registries.Registries;
import net.minecraft.world.flag.FeatureFlags;
import net.minecraft.world.inventory.MenuType;
import net.minecraft.world.item.BlockItem;
import net.minecraft.world.item.Item;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.state.BlockBehaviour;
import net.neoforged.bus.api.IEventBus;
import net.neoforged.fml.common.Mod;
import net.neoforged.neoforge.registries.DeferredRegister;
${guis.map((gui) => `import ${workspace.packageName}.gui.${className(gui.name)}Menu;`).join("\n")}

@Mod(${mainClass(workspace)}.MOD_ID)
public final class ${mainClass(workspace)} {
    public static final String MOD_ID = "${workspace.modId}";
    public static final DeferredRegister<Item> ITEMS = DeferredRegister.create(Registries.ITEM, MOD_ID);
    public static final DeferredRegister<Block> BLOCKS = DeferredRegister.create(Registries.BLOCK, MOD_ID);
    public static final DeferredRegister<MenuType<?>> MENUS = DeferredRegister.create(Registries.MENU, MOD_ID);

${itemRegistrations || "    // Item registrations are generated here."}
${blockRegistrations || "    // Block registrations are generated here."}
${menuRegistrations || "    // Menu registrations are generated here."}

    public ${mainClass(workspace)}(IEventBus modEventBus) {
        ITEMS.register(modEventBus);
        BLOCKS.register(modEventBus);
        MENUS.register(modEventBus);
    }
}
`;
}

function variablesJava(workspace) {
  const fields = workspace.variables.map((variable) => `    public static ${javaType(variable.type)} ${javaVariable(variable.name)} = ${javaDefault(variable)};`).join("\n");
  return `package ${workspace.packageName};

public final class ${mainClass(workspace)}Variables {
${fields || "    // Workspace variables are generated here."}

    private ${mainClass(workspace)}Variables() {
    }
}
`;
}

function procedureJava(workspace, procedure) {
  const procedureClass = `${className(procedure.name)}Procedure`;
  const triggerId = procedureTriggerId(procedure);
  const trigger = getProcedureTrigger(triggerId);
  const eventType = trigger?.eventClass || null;
  const generatedBody = compileProcedureBody(workspace, procedure, triggerId, eventType ? "event" : null);
  const returnType = eventType ? "void" : procedureJavaType(procedure.procedureState?.returnType);
  const parameters = eventType ? [] : (procedure.procedureState?.parameters || []);
  const parameterList = parameters.map((parameter) => `${procedureJavaType(parameter.type)} ${javaVariable(parameter.name)}`).join(", ");
  const fallbackReturn = returnType === "void" || /^\s*return\b[^;]*;\s*$/.test(generatedBody)
    ? ""
    : `\n        return ${procedureJavaDefault(procedure.procedureState?.returnType)};`;
  const eventImports = eventType ? `
import net.neoforged.bus.api.SubscribeEvent;
import net.neoforged.fml.common.EventBusSubscriber;
` : "";
  const eventAnnotation = eventType ? `@EventBusSubscriber(modid = "${workspace.modId}")\n` : "";
  const eventHandler = eventType ? `
    @SubscribeEvent
    public static void onGlobalTrigger(${eventType} event) {
        execute(event);
    }

    public static void execute(${eventType} event) {
${indentJava(generatedBody || "// This procedure has no connected statements.", 8)}
    }

    public static void execute() {
        execute(null);
    }
` : `
    public static ${returnType} execute(${parameterList}) {
${indentJava(generatedBody || "// This procedure has no connected statements.", 8)}
${fallbackReturn}
    }
`;

  return `package ${workspace.packageName}.procedures;
${eventImports}

/** Generated from ${procedure.name}. The Blockly graph is stored under .axoli/procedures. */
${eventAnnotation}public final class ${procedureClass} {
    private ${procedureClass}() {
    }
${eventHandler}
}
`;
}

function guiMenuJava(workspace, gui) {
  const guiClass = className(gui.name);
  return `package ${workspace.packageName}.gui;

import net.minecraft.network.chat.Component;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.entity.player.Inventory;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.inventory.AbstractContainerMenu;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.SimpleMenuProvider;
import ${workspace.packageName}.${mainClass(workspace)};

public final class ${guiClass}Menu extends AbstractContainerMenu {
    public ${guiClass}Menu(int containerId, Inventory playerInventory) {
        super(${mainClass(workspace)}.${constantName(gui.registryName)}_MENU.get(), containerId);
    }

    public static void open(ServerPlayer player) {
        player.openMenu(new SimpleMenuProvider(
            (containerId, inventory, menuPlayer) -> new ${guiClass}Menu(containerId, inventory),
            Component.literal("${escapeJava(gui.name)}")
        ));
    }

    @Override
    public boolean stillValid(Player player) {
        return true;
    }

    @Override
    public ItemStack quickMoveStack(Player player, int slotIndex) {
        return ItemStack.EMPTY;
    }
}
`;
}

function guiScreenJava(workspace, gui) {
  const guiClass = className(gui.name);
  const width = clampInteger(gui.guiDesign?.width, 64, 512, 176);
  const height = clampInteger(gui.guiDesign?.height, 64, 512, 166);
  return `package ${workspace.packageName}.gui;

import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.inventory.AbstractContainerScreen;
import net.minecraft.network.chat.Component;
import net.minecraft.world.entity.player.Inventory;

public final class ${guiClass}Screen extends AbstractContainerScreen<${guiClass}Menu> {
    public ${guiClass}Screen(${guiClass}Menu menu, Inventory playerInventory, Component title) {
        super(menu, playerInventory, title);
        this.imageWidth = ${width};
        this.imageHeight = ${height};
        this.inventoryLabelY = this.imageHeight - 94;
    }

    @Override
    protected void renderBg(GuiGraphics graphics, float partialTick, int mouseX, int mouseY) {
        graphics.fill(this.leftPos, this.topPos, this.leftPos + this.imageWidth, this.topPos + this.imageHeight, 0xEE17141C);
        graphics.fill(this.leftPos, this.topPos, this.leftPos + this.imageWidth, this.topPos + 2, 0xFFFF6FAE);
    }
}
`;
}

function clientRegistrationJava(workspace) {
  const registrations = workspace.elements
    .filter((element) => element.type === "gui")
    .map((gui) => `        event.register(${mainClass(workspace)}.${constantName(gui.registryName)}_MENU.get(), ${className(gui.name)}Screen::new);`)
    .join("\n");
  const imports = workspace.elements
    .filter((element) => element.type === "gui")
    .map((gui) => `import ${workspace.packageName}.gui.${className(gui.name)}Screen;`)
    .join("\n");
  return `package ${workspace.packageName};

import net.neoforged.api.distmarker.Dist;
import net.neoforged.bus.api.SubscribeEvent;
import net.neoforged.fml.common.EventBusSubscriber;
import net.neoforged.neoforge.client.event.RegisterMenuScreensEvent;
${imports}

@EventBusSubscriber(modid = ${mainClass(workspace)}.MOD_ID, bus = EventBusSubscriber.Bus.MOD, value = Dist.CLIENT)
public final class ${mainClass(workspace)}Client {
    private ${mainClass(workspace)}Client() {
    }

    @SubscribeEvent
    public static void registerScreens(RegisterMenuScreensEvent event) {
${registrations}
    }
}
`;
}

function procedureTriggerId(procedure) {
  const roots = procedure.blocklyState?.blocks?.blocks || [];
  const entry = roots.find((block) => block.type === "axoli_procedure_entry" || block.type === "axoli_event");
  return entry?.fields?.TRIGGER || entry?.fields?.EVENT || procedure.procedureState?.triggerId || "MANUAL";
}

function compileProcedureBody(workspace, procedure, triggerId, eventVariable) {
  const roots = procedure.blocklyState?.blocks?.blocks || [];
  const entry = roots.find((block) => block.type === "axoli_procedure_entry" || block.type === "axoli_event");
  const first = entry?.next?.block || roots.find((block) => block !== entry);
  const context = { workspace, procedure, triggerId, eventVariable };
  return compileStatementChain(first, context);
}

function compileStatementChain(block, context) {
  const statements = [];
  let current = block;
  const visited = new Set();
  while (current && !visited.has(current.id || current)) {
    visited.add(current.id || current);
    statements.push(compileStatement(current, context));
    current = current.next?.block;
  }
  return statements.filter(Boolean).join("\n");
}

function compileStatement(block, context) {
  if (!block) return "";
  if (block.type === "controls_if") {
    const branches = [];
    for (let index = 0; block.inputs?.[`IF${index}`]; index += 1) {
      const condition = compileExpression(inputBlock(block, `IF${index}`), context);
      const body = compileStatementChain(inputBlock(block, `DO${index}`), context) || "// No connected actions.";
      branches.push(`${index === 0 ? "if" : "else if"} (${condition}) {\n${indentJava(body, 4)}\n}`);
    }
    if (block.inputs?.ELSE) {
      const body = compileStatementChain(inputBlock(block, "ELSE"), context) || "// No connected actions.";
      branches.push(`else {\n${indentJava(body, 4)}\n}`);
    }
    return branches.join(" ");
  }
  if (block.type === "axoli_open_menu") {
    const player = compileExpression(inputBlock(block, "PLAYER"), context);
    const guiReference = referenceValue(block, "SCREEN");
    const gui = findWorkspaceElement(context.workspace, "gui", guiReference);
    if (!gui) return `// GUI '${escapeJava(guiReference)}' no longer exists in this workspace.`;
    return `if (${player} instanceof net.minecraft.server.level.ServerPlayer serverPlayer) {\n    ${context.workspace.packageName}.gui.${className(gui.name)}Menu.open(serverPlayer);\n}`;
  }
  if (block.type === "axoli_close_menu") {
    const player = compileExpression(inputBlock(block, "PLAYER"), context);
    return `if (${player} instanceof net.minecraft.server.level.ServerPlayer serverPlayer) {\n    serverPlayer.closeContainer();\n}`;
  }
  if (block.type === "axoli_apply_effect") {
    const entity = compileExpression(inputBlock(block, "ENTITY"), context);
    const ticks = compileExpression(inputBlock(block, "TICKS"), context);
    const effect = escapeJava(referenceValue(block, "EFFECT") || "minecraft:speed");
    return `if (${entity} instanceof net.minecraft.world.entity.LivingEntity livingEntity) {\n    net.minecraft.core.registries.BuiltInRegistries.MOB_EFFECT.getHolder(net.minecraft.resources.ResourceLocation.parse("${effect}"))\n        .ifPresent(effect -> livingEntity.addEffect(new net.minecraft.world.effect.MobEffectInstance(effect, Math.max(1, (int) (${ticks})))));\n}`;
  }
  if (block.type === "axoli_remove_effect") {
    const entity = compileExpression(inputBlock(block, "ENTITY"), context);
    const effect = escapeJava(referenceValue(block, "EFFECT") || "minecraft:speed");
    return `if (${entity} instanceof net.minecraft.world.entity.LivingEntity livingEntity) {\n    net.minecraft.core.registries.BuiltInRegistries.MOB_EFFECT.getHolder(net.minecraft.resources.ResourceLocation.parse("${effect}"))\n        .ifPresent(livingEntity::removeEffect);\n}`;
  }
  if (block.type === "axoli_stop_procedure") return "return;";
  if (block.type === "axoli_set_block_at") {
    const level = compileExpression(inputBlock(block, "LEVEL"), context);
    const position = compileExpression(inputBlock(block, "POSITION"), context);
    const blockId = compileExpression(inputBlock(block, "BLOCK"), context);
    return `if (${level} != null && ${position} != null) {\n    net.minecraft.core.registries.BuiltInRegistries.BLOCK.getOptional(net.minecraft.resources.ResourceLocation.tryParse(String.valueOf(${blockId})))\n        .ifPresent(blockValue -> ${level}.setBlock(${position}, blockValue.defaultBlockState(), 3));\n}`;
  }
  if (block.type === "axoli_destroy_block_at") {
    const level = eventLevelExpression(context);
    const position = compileExpression(inputBlock(block, "POSITION"), context);
    const drops = block.fields?.DROPS === false || block.fields?.DROPS === "FALSE" ? "false" : "true";
    return `if (${level} != null && ${position} != null) ${level}.destroyBlock(${position}, ${drops});`;
  }
  if (block.type === "axoli_set_day_time") {
    const level = eventLevelExpression(context);
    const time = compileExpression(inputBlock(block, "TIME"), context);
    return `if (${level} instanceof net.minecraft.server.level.ServerLevel serverLevel) serverLevel.setDayTime(Math.max(0L, (long) (${time})));`;
  }
  if (block.type === "axoli_set_weather") {
    const level = eventLevelExpression(context);
    const ticks = compileExpression(inputBlock(block, "TICKS"), context);
    const weather = block.fields?.WEATHER || "CLEAR";
    const raining = weather === "RAIN" || weather === "THUNDER";
    const thundering = weather === "THUNDER";
    return `if (${level} instanceof net.minecraft.server.level.ServerLevel serverLevel) serverLevel.setWeatherParameters(${raining ? 0 : `Math.max(1, (int) (${ticks}))`}, ${raining ? `Math.max(1, (int) (${ticks}))` : 0}, ${raining}, ${thundering});`;
  }
  if (block.type === "axoli_create_explosion") {
    const level = eventLevelExpression(context);
    const position = compileExpression(inputBlock(block, "POSITION"), context);
    const power = compileExpression(inputBlock(block, "POWER"), context);
    return `if (${level} != null && ${position} != null) ${level}.explode(null, ${position}.getX() + 0.5D, ${position}.getY() + 0.5D, ${position}.getZ() + 0.5D, Math.max(0F, (float) (${power})), net.minecraft.world.level.Level.ExplosionInteraction.TNT);`;
  }
  if (["axoli_damage_target", "axoli_heal_target"].includes(block.type)) {
    const entity = compileExpression(inputBlock(block, "ENTITY"), context);
    const amount = compileExpression(inputBlock(block, "AMOUNT"), context);
    if (block.type === "axoli_heal_target") return `if (${entity} instanceof net.minecraft.world.entity.LivingEntity livingEntity) livingEntity.heal(Math.max(0F, (float) (${amount})));`;
    return `if (${entity} != null) ${entity}.hurt(${entity}.damageSources().generic(), Math.max(0F, (float) (${amount})));`;
  }
  if (block.type === "axoli_teleport_entity") {
    const entity = compileExpression(inputBlock(block, "ENTITY"), context);
    const position = compileExpression(inputBlock(block, "POSITION"), context);
    return `if (${entity} != null && ${position} != null) ${entity}.teleportTo(${position}.getX() + 0.5D, ${position}.getY(), ${position}.getZ() + 0.5D);`;
  }
  if (block.type === "axoli_set_entity_fire") {
    const entity = compileExpression(inputBlock(block, "ENTITY"), context);
    const seconds = compileExpression(inputBlock(block, "SECONDS"), context);
    return `if (${entity} != null) ${entity}.setRemainingFireTicks(Math.max(0, (int) (${seconds} * 20D)));`;
  }
  if (block.type === "axoli_remove_entity") {
    const entity = compileExpression(inputBlock(block, "ENTITY"), context);
    return `if (${entity} != null && !(${entity} instanceof net.minecraft.world.entity.player.Player)) ${entity}.discard();`;
  }
  if (block.type === "axoli_set_entity_velocity") {
    const entity = compileExpression(inputBlock(block, "ENTITY"), context);
    const x = compileExpression(inputBlock(block, "X"), context);
    const y = compileExpression(inputBlock(block, "Y"), context);
    const z = compileExpression(inputBlock(block, "Z"), context);
    return `if (${entity} != null) { ${entity}.setDeltaMovement(${x}, ${y}, ${z}); ${entity}.hasImpulse = true; }`;
  }
  if (block.type === "axoli_knockback_entity") {
    const entity = compileExpression(inputBlock(block, "ENTITY"), context);
    const strength = compileExpression(inputBlock(block, "STRENGTH"), context);
    const x = compileExpression(inputBlock(block, "X"), context);
    const z = compileExpression(inputBlock(block, "Z"), context);
    return `if (${entity} instanceof net.minecraft.world.entity.LivingEntity livingEntity) livingEntity.knockback(Math.max(0D, ${strength}), ${x}, ${z});`;
  }
  if (block.type === "axoli_message_player") {
    const player = compileExpression(inputBlock(block, "PLAYER"), context);
    const messageBlock = inputBlock(block, "MESSAGE");
    return `if (${player} != null) ${player}.sendSystemMessage(${compileComponent(messageBlock, context)});`;
  }
  if (block.type === "axoli_action_bar_player") {
    const player = compileExpression(inputBlock(block, "PLAYER"), context);
    const message = compileComponent(inputBlock(block, "MESSAGE"), context);
    return `if (${player} instanceof net.minecraft.server.level.ServerPlayer serverPlayer) serverPlayer.displayClientMessage(${message}, true);`;
  }
  if (block.type === "axoli_give_experience") {
    const player = compileExpression(inputBlock(block, "PLAYER"), context);
    const amount = compileExpression(inputBlock(block, "AMOUNT"), context);
    return `if (${player} != null) ${player}.giveExperiencePoints((int) (${amount}));`;
  }
  if (block.type === "axoli_set_food") {
    const player = compileExpression(inputBlock(block, "PLAYER"), context);
    const amount = compileExpression(inputBlock(block, "LEVEL"), context);
    return `if (${player} != null) ${player}.getFoodData().setFoodLevel(net.minecraft.util.Mth.clamp((int) (${amount}), 0, 20));`;
  }
  if (block.type === "axoli_set_game_mode") {
    const player = compileExpression(inputBlock(block, "PLAYER"), context);
    const mode = ["SURVIVAL", "CREATIVE", "ADVENTURE", "SPECTATOR"].includes(block.fields?.MODE) ? block.fields.MODE : "SURVIVAL";
    return `if (${player} instanceof net.minecraft.server.level.ServerPlayer serverPlayer) serverPlayer.setGameMode(net.minecraft.world.level.GameType.${mode});`;
  }
  if (block.type === "axoli_give_stack") {
    const stack = compileExpression(inputBlock(block, "STACK"), context);
    const player = compileExpression(inputBlock(block, "PLAYER"), context);
    return `if (${player} != null && ${stack} != null && !${stack}.isEmpty()) {\n    net.minecraft.world.item.ItemStack copy = ${stack}.copy();\n    if (!${player}.addItem(copy)) ${player}.drop(copy, false);\n}`;
  }
  if (block.type === "axoli_shrink_stack") {
    const stack = compileExpression(inputBlock(block, "STACK"), context);
    const count = compileExpression(inputBlock(block, "COUNT"), context);
    return `if (${stack} != null) ${stack}.shrink(Math.max(0, (int) (${count})));`;
  }
  if (block.type === "axoli_set_stack_count") {
    const stack = compileExpression(inputBlock(block, "STACK"), context);
    const count = compileExpression(inputBlock(block, "COUNT"), context);
    return `if (${stack} != null) ${stack}.setCount(Math.max(0, (int) (${count})));`;
  }
  if (block.type === "axoli_spawn_particle_at") {
    const level = eventLevelExpression(context);
    const particle = compileExpression(inputBlock(block, "PARTICLE"), context);
    const count = compileExpression(inputBlock(block, "COUNT"), context);
    const position = compileExpression(inputBlock(block, "POSITION"), context);
    return `if (${level} instanceof net.minecraft.server.level.ServerLevel serverLevel && ${position} != null) {\n    var particleType = net.minecraft.core.registries.BuiltInRegistries.PARTICLE_TYPE.get(net.minecraft.resources.ResourceLocation.tryParse(String.valueOf(${particle})));\n    if (particleType instanceof net.minecraft.core.particles.ParticleOptions particleOptions) serverLevel.sendParticles(particleOptions, ${position}.getX() + 0.5D, ${position}.getY() + 0.5D, ${position}.getZ() + 0.5D, Math.max(1, (int) (${count})), 0.25D, 0.25D, 0.25D, 0.02D);\n}`;
  }
  if (block.type === "axoli_play_sound_at") {
    const level = eventLevelExpression(context);
    const sound = compileExpression(inputBlock(block, "SOUND"), context);
    const position = compileExpression(inputBlock(block, "POSITION"), context);
    const volume = compileExpression(inputBlock(block, "VOLUME"), context);
    return `if (${level} != null && ${position} != null) {\n    var soundEvent = net.minecraft.core.registries.BuiltInRegistries.SOUND_EVENT.get(net.minecraft.resources.ResourceLocation.tryParse(String.valueOf(${sound})));\n    ${level}.playSound(null, ${position}, soundEvent, net.minecraft.sounds.SoundSource.MASTER, Math.max(0F, (float) (${volume})), 1F);\n}`;
  }
  if (block.type === "axoli_clear_effects") {
    const entity = compileExpression(inputBlock(block, "ENTITY"), context);
    return `if (${entity} instanceof net.minecraft.world.entity.LivingEntity livingEntity) livingEntity.removeAllEffects();`;
  }
  if (block.type === "axoli_set_project_variable") {
    const variable = findWorkspaceVariable(context.workspace, block.fields?.VARIABLE);
    if (!variable) return "// The selected workspace variable no longer exists.";
    return `${context.workspace.packageName}.${mainClass(context.workspace)}Variables.${javaVariable(variable.name)} = ${compileExpression(inputBlock(block, "VALUE"), context)};`;
  }
  if (block.type === "axoli_call_procedure") {
    const called = findWorkspaceElement(context.workspace, "procedure", block.fields?.PROCEDURE);
    return called ? `${className(called.name)}Procedure.execute(${compileProcedureArguments(block, called, context)});` : "// The selected procedure no longer exists.";
  }
  if (block.type === "axoli_return_value") {
    return !context.eventVariable && context.procedure?.procedureState?.returnType && context.procedure.procedureState.returnType !== "Void"
      ? `return ${compileExpression(inputBlock(block, "VALUE"), context)};`
      : "return;";
  }
  if (block.type === "axoli_send_message") {
    const player = eventPlayerExpression(context);
    return `if (${player} != null) ${player}.sendSystemMessage(net.minecraft.network.chat.Component.literal("${escapeJava(block.fields?.MESSAGE || "")}"));`;
  }
  if (block.type === "axoli_give_item") {
    const player = eventPlayerExpression(context);
    const item = escapeJava(block.fields?.ITEM || "minecraft:diamond");
    const count = Math.max(1, Number(block.fields?.COUNT) || 1);
    return `if (${player} != null) ${player}.addItem(new net.minecraft.world.item.ItemStack(net.minecraft.core.registries.BuiltInRegistries.ITEM.get(net.minecraft.resources.ResourceLocation.parse("${item}")), ${count}));`;
  }
  if (block.type === "axoli_consume_item") return `${eventItemStackExpression(context)}.shrink(${Math.max(1, Number(block.fields?.COUNT) || 1)});`;
  if (block.type === "axoli_set_block") {
    const level = eventLevelExpression(context);
    const position = eventPositionExpression(context);
    const blockId = escapeJava(block.fields?.BLOCK || "minecraft:stone");
    return `if (${level} != null && ${position} != null) ${level}.setBlock(${position}, net.minecraft.core.registries.BuiltInRegistries.BLOCK.get(net.minecraft.resources.ResourceLocation.parse("${blockId}")).defaultBlockState(), 3);`;
  }
  if (block.type === "axoli_damage_entity") {
    const entity = eventEntityExpression(context);
    const amount = Math.max(0, Number(block.fields?.AMOUNT) || 0);
    return `if (${entity} != null) ${entity}.hurt(${entity}.damageSources().generic(), ${amount}F);`;
  }
  if (block.type === "axoli_open_screen") {
    const gui = findWorkspaceElement(context.workspace, "gui", block.fields?.SCREEN);
    const player = eventPlayerExpression(context);
    return gui ? `if (${player} instanceof net.minecraft.server.level.ServerPlayer serverPlayer) ${context.workspace.packageName}.gui.${className(gui.name)}Menu.open(serverPlayer);` : "// The selected GUI no longer exists.";
  }
  return `// Unsupported procedure block: ${escapeJava(block.type || "unknown")}`;
}

function compileExpression(block, context) {
  if (!block) return "null";
  if (block.type === "axoli_event_player") return eventPlayerExpression(context);
  if (block.type === "axoli_event_entity") return eventEntityExpression(context);
  if (block.type === "axoli_source_entity") return eventSourceEntityExpression(context);
  if (block.type === "axoli_context_level") return eventLevelExpression(context);
  if (block.type === "axoli_context_position") return eventPositionExpression(context);
  if (block.type === "axoli_context_x") return `(${eventPositionExpression(context)} == null ? 0D : ${eventPositionExpression(context)}.getX())`;
  if (block.type === "axoli_context_y") return `(${eventPositionExpression(context)} == null ? 0D : ${eventPositionExpression(context)}.getY())`;
  if (block.type === "axoli_context_z") return `(${eventPositionExpression(context)} == null ? 0D : ${eventPositionExpression(context)}.getZ())`;
  if (block.type === "axoli_held_item") return eventItemStackExpression(context);
  if (block.type === "axoli_player_sneaking") {
    const player = compileExpression(inputBlock(block, "PLAYER"), context);
    return `(${player} != null && ${player}.isShiftKeyDown())`;
  }
  if (block.type === "logic_boolean") return block.fields?.BOOL === "FALSE" ? "false" : "true";
  if (block.type === "logic_negate") return `!(${compileExpression(inputBlock(block, "BOOL"), context)})`;
  if (block.type === "logic_compare") {
    const left = compileExpression(inputBlock(block, "A"), context);
    const right = compileExpression(inputBlock(block, "B"), context);
    const operator = { EQ: "==", NEQ: "!=", LT: "<", LTE: "<=", GT: ">", GTE: ">=" }[block.fields?.OP] || "==";
    return `(${left} ${operator} ${right})`;
  }
  if (block.type === "logic_operation") {
    const operator = block.fields?.OP === "OR" ? "||" : "&&";
    return `(${compileExpression(inputBlock(block, "A"), context)} ${operator} ${compileExpression(inputBlock(block, "B"), context)})`;
  }
  if (block.type === "math_number") return String(Number(block.fields?.NUM) || 0);
  if (block.type === "math_arithmetic") {
    const left = compileExpression(inputBlock(block, "A"), context);
    const right = compileExpression(inputBlock(block, "B"), context);
    if (block.fields?.OP === "POWER") return `Math.pow(${left}, ${right})`;
    const operator = { ADD: "+", MINUS: "-", MULTIPLY: "*", DIVIDE: "/" }[block.fields?.OP] || "+";
    return `(${left} ${operator} ${right})`;
  }
  if (block.type === "math_round") {
    const value = compileExpression(inputBlock(block, "NUM"), context);
    return block.fields?.OP === "ROUNDUP" ? `Math.ceil(${value})` : block.fields?.OP === "ROUNDDOWN" ? `Math.floor(${value})` : `Math.round(${value})`;
  }
  if (block.type === "math_modulo") return `(${compileExpression(inputBlock(block, "DIVIDEND"), context)} % ${compileExpression(inputBlock(block, "DIVISOR"), context)})`;
  if (block.type === "text") return `"${escapeJava(block.fields?.TEXT || "")}"`;
  if (block.type === "text_join") {
    const inputs = Object.keys(block.inputs || {}).filter((name) => name.startsWith("ADD")).sort();
    return inputs.length ? inputs.map((name) => `String.valueOf(${compileExpression(inputBlock(block, name), context)})`).join(" + ") : `""`;
  }
  if (block.type === "text_length") return `String.valueOf(${compileExpression(inputBlock(block, "VALUE"), context)}).length()`;
  if (block.type === "text_isEmpty") return `String.valueOf(${compileExpression(inputBlock(block, "VALUE"), context)}).isEmpty()`;
  if (block.type === "axoli_random_chance" || block.type === "axoli_random_chance_value") {
    const chance = block.type === "axoli_random_chance"
      ? String(Number(block.fields?.CHANCE) || 0)
      : compileExpression(inputBlock(block, "CHANCE"), context);
    return `(net.minecraft.util.RandomSource.create().nextDouble() * 100D < ${chance})`;
  }
  if (block.type === "axoli_is_server_side") {
    const level = compileExpression(inputBlock(block, "LEVEL"), context);
    return `(${level} != null && !${level}.isClientSide())`;
  }
  if (block.type === "axoli_resource_id_valid") return `net.minecraft.resources.ResourceLocation.tryParse(String.valueOf(${compileExpression(inputBlock(block, "ID"), context)})) != null`;
  if (block.type === "axoli_random_integer") {
    const minimum = compileExpression(inputBlock(block, "MIN"), context);
    const maximum = compileExpression(inputBlock(block, "MAX"), context);
    return `net.minecraft.util.Mth.nextInt(net.minecraft.util.RandomSource.create(), (int) Math.min(${minimum}, ${maximum}), (int) Math.max(${minimum}, ${maximum}))`;
  }
  if (block.type === "axoli_clamp_number") return `net.minecraft.util.Mth.clamp(${compileExpression(inputBlock(block, "VALUE"), context)}, ${compileExpression(inputBlock(block, "MIN"), context)}, ${compileExpression(inputBlock(block, "MAX"), context)})`;
  if (block.type === "axoli_distance_positions") {
    const left = compileExpression(inputBlock(block, "A"), context);
    const right = compileExpression(inputBlock(block, "B"), context);
    return `(${left} == null || ${right} == null ? 0D : Math.sqrt(${left}.distSqr(${right})))`;
  }
  if (block.type === "axoli_translate_text") return `net.minecraft.network.chat.Component.translatable(String.valueOf(${compileExpression(inputBlock(block, "KEY"), context)}))`;
  if (block.type === "axoli_style_text") {
    const color = ["WHITE", "RED", "GREEN", "AQUA", "GOLD", "GRAY"].includes(block.fields?.COLOR) ? block.fields.COLOR : "WHITE";
    return `net.minecraft.network.chat.Component.literal(String.valueOf(${compileExpression(inputBlock(block, "TEXT"), context)})).withStyle(net.minecraft.ChatFormatting.${color})`;
  }
  if (block.type === "axoli_value_as_text") return `String.valueOf(${compileExpression(inputBlock(block, "VALUE"), context)})`;
  if (block.type === "axoli_make_block_pos") return `net.minecraft.core.BlockPos.containing(${compileExpression(inputBlock(block, "X"), context)}, ${compileExpression(inputBlock(block, "Y"), context)}, ${compileExpression(inputBlock(block, "Z"), context)})`;
  if (block.type === "axoli_block_at") {
    const position = compileExpression(inputBlock(block, "POSITION"), context);
    const level = compileExpression(inputBlock(block, "LEVEL"), context);
    return `(${level} == null || ${position} == null ? "minecraft:air" : net.minecraft.core.registries.BuiltInRegistries.BLOCK.getKey(${level}.getBlockState(${position}).getBlock()).toString())`;
  }
  if (block.type === "axoli_level_day_time") {
    const level = eventLevelExpression(context);
    return `(${level} == null ? 0L : ${level}.getDayTime())`;
  }
  if (["axoli_entity_health", "axoli_entity_max_health"].includes(block.type)) {
    const entity = compileExpression(inputBlock(block, "ENTITY"), context);
    const method = block.type === "axoli_entity_max_health" ? "getMaxHealth" : "getHealth";
    return `(${entity} instanceof net.minecraft.world.entity.LivingEntity livingEntity ? livingEntity.${method}() : 0D)`;
  }
  if (block.type === "axoli_entity_type_id") {
    const entity = compileExpression(inputBlock(block, "ENTITY"), context);
    return `(${entity} == null ? "minecraft:pig" : net.minecraft.core.registries.BuiltInRegistries.ENTITY_TYPE.getKey(${entity}.getType()).toString())`;
  }
  if (block.type === "axoli_entity_alive") {
    const entity = compileExpression(inputBlock(block, "ENTITY"), context);
    return `(${entity} != null && ${entity}.isAlive() && !${entity}.isRemoved())`;
  }
  if (block.type === "axoli_entity_on_fire") {
    const entity = compileExpression(inputBlock(block, "ENTITY"), context);
    return `(${entity} != null && ${entity}.isOnFire())`;
  }
  if (block.type === "axoli_player_creative") {
    const player = compileExpression(inputBlock(block, "PLAYER"), context);
    return `(${player} != null && ${player}.getAbilities().instabuild)`;
  }
  if (block.type === "axoli_player_name") return `${compileExpression(inputBlock(block, "PLAYER"), context)}.getScoreboardName()`;
  if (block.type === "axoli_player_food") return `${compileExpression(inputBlock(block, "PLAYER"), context)}.getFoodData().getFoodLevel()`;
  if (block.type === "axoli_create_item_stack") return `new net.minecraft.world.item.ItemStack(net.minecraft.core.registries.BuiltInRegistries.ITEM.get(net.minecraft.resources.ResourceLocation.tryParse(String.valueOf(${compileExpression(inputBlock(block, "ITEM"), context)}))), Math.max(0, (int) (${compileExpression(inputBlock(block, "COUNT"), context)})))`;
  if (block.type === "axoli_stack_count") return `${compileExpression(inputBlock(block, "STACK"), context)}.getCount()`;
  if (block.type === "axoli_item_id") return `net.minecraft.core.registries.BuiltInRegistries.ITEM.getKey(${compileExpression(inputBlock(block, "STACK"), context)}.getItem()).toString()`;
  if (block.type === "axoli_item_damage") return `${compileExpression(inputBlock(block, "STACK"), context)}.getDamageValue()`;
  if (block.type === "axoli_item_has_tag") return `${compileExpression(inputBlock(block, "STACK"), context)}.is(net.minecraft.tags.TagKey.create(net.minecraft.core.registries.Registries.ITEM, net.minecraft.resources.ResourceLocation.tryParse(String.valueOf(${compileExpression(inputBlock(block, "TAG"), context)}))))`;
  if (block.type === "axoli_item_empty") return `(${compileExpression(inputBlock(block, "STACK"), context)} == null || ${compileExpression(inputBlock(block, "STACK"), context)}.isEmpty())`;
  if (block.type === "axoli_is_sneaking") return `(${eventPlayerExpression(context)} != null && ${eventPlayerExpression(context)}.isShiftKeyDown())`;
  if (block.type === "axoli_item_count") return `${eventItemStackExpression(context)}.getCount()`;
  if (block.type === "axoli_get_project_variable") {
    const variable = findWorkspaceVariable(context.workspace, block.fields?.VARIABLE);
    return variable ? `${context.workspace.packageName}.${mainClass(context.workspace)}Variables.${javaVariable(variable.name)}` : "null";
  }
  if (block.type === "axoli_call_procedure_value") {
    const called = findWorkspaceElement(context.workspace, "procedure", block.fields?.PROCEDURE);
    return called ? `${className(called.name)}Procedure.execute(${compileProcedureArguments(block, called, context)})` : "null";
  }
  return "null";
}

function eventPlayerExpression(context) {
  if (!context.eventVariable) return "null";
  if (context.triggerId === "BLOCK_BREAK") return `${context.eventVariable}.getPlayer()`;
  if (context.triggerId === "PLAYER_PICKS_UP_ITEM") return `${context.eventVariable}.getPlayer()`;
  if (["RIGHT_CLICK_ITEM", "RIGHT_CLICK_BLOCK", "PLAYER_JOINS", "PLAYER_RESPAWNS", "PLAYER_LOGS_OUT", "PLAYER_CHANGES_DIMENSION", "PLAYER_TICK"].includes(context.triggerId)) {
    return `${context.eventVariable}.getEntity()`;
  }
  return "null";
}

function eventEntityExpression(context) {
  if (!context.eventVariable) return "null";
  if (context.triggerId === "BLOCK_BREAK") return `${context.eventVariable}.getPlayer()`;
  if (context.triggerId === "PLAYER_PICKS_UP_ITEM") return `${context.eventVariable}.getPlayer()`;
  if (["SERVER_STARTED", "LEVEL_TICK"].includes(context.triggerId)) return "null";
  return `${context.eventVariable}.getEntity()`;
}

function eventSourceEntityExpression(context) {
  if (!context.eventVariable || !["ENTITY_HURT", "ENTITY_DIES"].includes(context.triggerId)) return "null";
  return `${context.eventVariable}.getSource().getEntity()`;
}

function eventLevelExpression(context) {
  if (!context.eventVariable) return "null";
  if (context.triggerId === "SERVER_STARTED") return `${context.eventVariable}.getServer().overworld()`;
  if (context.triggerId === "LEVEL_TICK") return `${context.eventVariable}.getLevel()`;
  if (["RIGHT_CLICK_ITEM", "RIGHT_CLICK_BLOCK", "BLOCK_BREAK", "BLOCK_PLACE"].includes(context.triggerId)) {
    return `${context.eventVariable}.getLevel()`;
  }
  const entity = eventEntityExpression(context);
  return entity === "null" ? "null" : `${entity}.level()`;
}

function eventPositionExpression(context) {
  if (!context.eventVariable) return "null";
  if (["RIGHT_CLICK_BLOCK", "BLOCK_BREAK", "BLOCK_PLACE"].includes(context.triggerId)) return `${context.eventVariable}.getPos()`;
  const entity = eventEntityExpression(context);
  return entity === "null" ? "null" : `${entity}.blockPosition()`;
}

function eventItemStackExpression(context) {
  if (!context.eventVariable) return "net.minecraft.world.item.ItemStack.EMPTY";
  if (["RIGHT_CLICK_ITEM", "RIGHT_CLICK_BLOCK"].includes(context.triggerId)) return `${context.eventVariable}.getItemStack()`;
  const player = eventPlayerExpression(context);
  return player === "null" ? "net.minecraft.world.item.ItemStack.EMPTY" : `${player}.getMainHandItem()`;
}

function compileComponent(block, context) {
  if (["axoli_translate_text", "axoli_style_text"].includes(block?.type)) return compileExpression(block, context);
  return `net.minecraft.network.chat.Component.literal(String.valueOf(${compileExpression(block, context)}))`;
}

function inputBlock(block, name) {
  return block?.inputs?.[name]?.block || block?.inputs?.[name]?.shadow || null;
}

function referenceValue(block, name) {
  const direct = block?.fields?.[name];
  if (direct != null && String(direct).trim()) return String(direct).trim();
  const nested = inputBlock(block, name);
  return String(nested?.fields?.[name] ?? nested?.fields?.TEXT ?? "").trim();
}

function findWorkspaceElement(workspace, type, reference) {
  const normalized = registryName(reference || "");
  return workspace.elements.find((element) => element.type === type && (
    element.id === reference || element.registryName === reference || registryName(element.name) === normalized || registryName(element.registryName) === normalized
  ));
}

function findWorkspaceVariable(workspace, reference) {
  return workspace.variables.find((variable) => variable.id === reference || variable.name === reference || registryName(variable.name) === registryName(reference || ""));
}

function compileProcedureArguments(block, procedure, context) {
  return (procedure.procedureState?.parameters || [])
    .map((parameter) => compileExpression(inputBlock(block, `ARG_${String(parameter.id || "value").replace(/[^A-Za-z0-9_]/g, "_")}`), context))
    .join(", ");
}

function indentJava(source, spaces) {
  const prefix = " ".repeat(spaces);
  return String(source).split("\n").map((line) => `${prefix}${line}`).join("\n");
}

function escapeJava(value) {
  return String(value ?? "").replaceAll("\\", "\\\\").replaceAll('"', '\\"').replaceAll("\r", "\\r").replaceAll("\n", "\\n");
}

function clampInteger(value, minimum, maximum, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(maximum, Math.max(minimum, Math.round(number))) : fallback;
}

function modsToml(workspace) {
  return `modLoader="javafml"
loaderVersion="[4,)"
license="All Rights Reserved"

[[mods]]
modId="${workspace.modId}"
version="1.0.0"
displayName="${tomlBasicString(workspace.name)}"
authors="Axoli Creator"
description='''Generated with Axoli Creator.'''

[[dependencies.${workspace.modId}]]
modId="neoforge"
type="required"
versionRange="[${workspace.neoForgeVersion},)"
ordering="NONE"
side="BOTH"

[[dependencies.${workspace.modId}]]
modId="minecraft"
type="required"
versionRange="[${workspace.minecraftVersion}]"
ordering="NONE"
side="BOTH"
`;
}

function tomlBasicString(value) {
  return String(value ?? "")
    .replaceAll("\\", "\\\\")
    .replaceAll('"', '\\"')
    .replace(/[\r\n]+/g, " ");
}

function packMcmeta(workspace) {
  return JSON.stringify({ pack: { pack_format: 34, description: `${workspace.name} resources` } }, null, 2);
}

function langJson(workspace) {
  const entries = {};
  for (const element of workspace.elements) {
    if (element.type === "item") entries[`item.${workspace.modId}.${element.registryName}`] = element.name;
    if (element.type === "block") entries[`block.${workspace.modId}.${element.registryName}`] = element.name;
  }
  return JSON.stringify(entries, null, 2);
}

function itemModel(workspace, element) {
  if (element.type === "block") return JSON.stringify({ parent: `${workspace.modId}:block/${element.registryName}` }, null, 2);
  return JSON.stringify({ parent: "minecraft:item/generated", textures: { layer0: `${workspace.modId}:item/${element.registryName}` } }, null, 2);
}

function blockModel(workspace, element) {
  return JSON.stringify({ parent: "minecraft:block/cube_all", textures: { all: `${workspace.modId}:block/${element.registryName}` } }, null, 2);
}

function blockState(workspace, element) {
  return JSON.stringify({ variants: { "": { model: `${workspace.modId}:block/${element.registryName}` } } }, null, 2);
}

function clientOptions() {
  return "renderDistance:6\nfancyGraphics:false\nenableVsync:false\nmaxFps:120\nparticles:1\nmipmapLevels:2\n";
}

function constantName(value) {
  return registryName(value).toUpperCase();
}

function javaVariable(value) {
  const cleaned = registryName(value);
  return /^[A-Za-z_]/.test(cleaned) ? cleaned : `value_${cleaned}`;
}

function javaType(type) {
  return {
    number: "double",
    logic: "boolean",
    string: "String",
    itemstack: "net.minecraft.world.item.ItemStack",
    entity: "net.minecraft.world.entity.Entity",
    blockstate: "net.minecraft.world.level.block.state.BlockState",
    direction: "net.minecraft.core.Direction",
    vector: "net.minecraft.world.phys.Vec3",
  }[type] || "String";
}

function procedureJavaType(type) {
  return {
    Void: "void",
    Any: "Object",
    Number: "double",
    Boolean: "boolean",
    String: "String",
    AxoliComponent: "net.minecraft.network.chat.Component",
    AxoliLevel: "net.minecraft.world.level.Level",
    AxoliBlockPos: "net.minecraft.core.BlockPos",
    AxoliEntity: "net.minecraft.world.entity.Entity",
    AxoliPlayer: "net.minecraft.world.entity.player.Player",
    AxoliItemStack: "net.minecraft.world.item.ItemStack",
  }[type] || "void";
}

function procedureJavaDefault(type) {
  return {
    Number: "0D",
    Boolean: "false",
    String: "\"\"",
    AxoliComponent: "net.minecraft.network.chat.Component.empty()",
    AxoliBlockPos: "net.minecraft.core.BlockPos.ZERO",
    AxoliItemStack: "net.minecraft.world.item.ItemStack.EMPTY",
  }[type] || "null";
}

function javaDefault(variable) {
  if (variable.type === "number") return `${Number(variable.initialValue) || 0}D`;
  if (variable.type === "logic") return String(variable.initialValue) === "true" ? "true" : "false";
  if (variable.type === "itemstack") return "net.minecraft.world.item.ItemStack.EMPTY";
  if (variable.type === "entity") return "null";
  if (variable.type === "blockstate") return "net.minecraft.world.level.block.Blocks.AIR.defaultBlockState()";
  if (variable.type === "direction") {
    const direction = String(variable.initialValue || "north").toUpperCase();
    return `net.minecraft.core.Direction.${["DOWN", "UP", "NORTH", "SOUTH", "WEST", "EAST"].includes(direction) ? direction : "NORTH"}`;
  }
  if (variable.type === "vector") return "net.minecraft.world.phys.Vec3.ZERO";
  return `"${String(variable.initialValue || "").replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
}

function escapeGradle(value) {
  return String(value || "").replaceAll("\\", "\\\\").replaceAll("'", "\\'");
}
