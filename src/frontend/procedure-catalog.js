export const PROCEDURE_SCHEMA_VERSION = 2;

export const PROCEDURE_TARGET = Object.freeze({
  minecraft: "1.21.1",
  loader: "NeoForge",
  neoForge: "21.1.232",
});

export const PROCEDURE_TYPES = Object.freeze({
  void: "Void",
  any: "Any",
  number: "Number",
  boolean: "Boolean",
  string: "String",
  component: "AxoliComponent",
  level: "AxoliLevel",
  position: "AxoliBlockPos",
  entity: "AxoliEntity",
  player: "AxoliPlayer",
  item: "AxoliItemStack",
});

const T = PROCEDURE_TYPES;

export const PROCEDURE_CATEGORIES = deepFreeze([
  category("context", "Trigger context", "event_category", "#d95d8d"),
  category("flow", "Flow", "flow_category", "#d89049"),
  category("logic", "Logic", "logic_category", "#5c89cc"),
  category("math", "Math", "math_category", "#4c9ca9"),
  category("text", "Text", "text_category", "#56a36d"),
  category("world", "World", "world_category", "#5b9b68"),
  category("entity", "Entity", "entity_category", "#bd685f"),
  category("player", "Player", "player_category", "#4c9ca9"),
  category("item", "Item", "item_category", "#a67b52"),
  category("effects", "Effects", "effect_category", "#8a68bb"),
  category("gui", "GUI", "gui_category", "#cc6e9c"),
  category("variables", "Variables", "variable_category", "#a45aa8"),
  category("procedures", "Procedures", "procedure_category", "#d2618f"),
]);

export const TRIGGER_CATALOG = deepFreeze([
  trigger({
    id: "MANUAL",
    label: "No global trigger",
    group: "Procedure",
    kind: "procedure",
    side: "CALLER",
    description: "Runs only when called by another procedure or generated hook.",
  }),
  trigger({
    id: "RIGHT_CLICK_ITEM",
    label: "Player right-clicks item",
    group: "Player interaction",
    eventClass: "net.neoforged.neoforge.event.entity.player.PlayerInteractEvent.RightClickItem",
    side: "BOTH",
    cancellable: true,
    provides: ["level", "player", "entity", "itemStack", "hand", "position"],
  }),
  trigger({
    id: "RIGHT_CLICK_BLOCK",
    label: "Player right-clicks block",
    group: "Player interaction",
    eventClass: "net.neoforged.neoforge.event.entity.player.PlayerInteractEvent.RightClickBlock",
    side: "BOTH",
    cancellable: true,
    provides: ["level", "player", "entity", "itemStack", "hand", "position", "direction", "blockState"],
  }),
  trigger({
    id: "BLOCK_BREAK",
    label: "Player breaks block",
    group: "World",
    eventClass: "net.neoforged.neoforge.event.level.BlockEvent.BreakEvent",
    side: "SERVER",
    cancellable: true,
    provides: ["level", "player", "entity", "itemStack", "position", "blockState"],
  }),
  trigger({
    id: "BLOCK_PLACE",
    label: "Entity places block",
    group: "World",
    eventClass: "net.neoforged.neoforge.event.level.BlockEvent.EntityPlaceEvent",
    side: "SERVER",
    cancellable: true,
    provides: ["level", "entity", "position", "blockState"],
  }),
  trigger({
    id: "ENTITY_HURT",
    label: "Living entity is hurt",
    group: "Entity",
    eventClass: "net.neoforged.neoforge.event.entity.living.LivingIncomingDamageEvent",
    side: "SERVER",
    cancellable: true,
    provides: ["level", "entity", "sourceEntity", "position", "damageSource", "damageAmount"],
  }),
  trigger({
    id: "ENTITY_DIES",
    label: "Living entity dies",
    group: "Entity",
    eventClass: "net.neoforged.neoforge.event.entity.living.LivingDeathEvent",
    side: "SERVER",
    cancellable: true,
    provides: ["level", "entity", "sourceEntity", "position", "damageSource"],
  }),
  trigger({
    id: "ENTITY_JOINS_LEVEL",
    label: "Entity joins level",
    group: "Entity",
    eventClass: "net.neoforged.neoforge.event.entity.EntityJoinLevelEvent",
    side: "BOTH",
    cancellable: true,
    provides: ["level", "entity", "position"],
  }),
  trigger({
    id: "PLAYER_JOINS",
    label: "Player logs in",
    group: "Player lifecycle",
    eventClass: "net.neoforged.neoforge.event.entity.player.PlayerEvent.PlayerLoggedInEvent",
    side: "SERVER",
    provides: ["level", "player", "entity", "position"],
  }),
  trigger({
    id: "PLAYER_RESPAWNS",
    label: "Player respawns",
    group: "Player lifecycle",
    eventClass: "net.neoforged.neoforge.event.entity.player.PlayerEvent.PlayerRespawnEvent",
    side: "SERVER",
    provides: ["level", "player", "entity", "position"],
  }),
  trigger({
    id: "PLAYER_LOGS_OUT",
    label: "Player logs out",
    group: "Player lifecycle",
    eventClass: "net.neoforged.neoforge.event.entity.player.PlayerEvent.PlayerLoggedOutEvent",
    side: "SERVER",
    provides: ["level", "player", "entity", "position"],
  }),
  trigger({
    id: "PLAYER_CHANGES_DIMENSION",
    label: "Player changes dimension",
    group: "Player lifecycle",
    eventClass: "net.neoforged.neoforge.event.entity.player.PlayerEvent.PlayerChangedDimensionEvent",
    side: "SERVER",
    provides: ["level", "player", "entity", "position"],
  }),
  trigger({
    id: "PLAYER_PICKS_UP_ITEM",
    label: "Player picks up item",
    group: "Player interaction",
    eventClass: "net.neoforged.neoforge.event.entity.player.ItemEntityPickupEvent.Post",
    side: "SERVER",
    provides: ["level", "player", "entity", "position", "itemStack"],
  }),
  trigger({
    id: "LIVING_JUMPS",
    label: "Living entity jumps",
    group: "Entity",
    eventClass: "net.neoforged.neoforge.event.entity.living.LivingEvent.LivingJumpEvent",
    side: "BOTH",
    provides: ["level", "entity", "position"],
  }),
  trigger({
    id: "PLAYER_TICK",
    label: "Player tick finishes",
    group: "Tick",
    eventClass: "net.neoforged.neoforge.event.tick.PlayerTickEvent.Post",
    side: "BOTH",
    frequency: "PER_PLAYER_TICK",
    provides: ["level", "player", "entity", "itemStack", "position"],
  }),
  trigger({
    id: "ENTITY_TICK",
    label: "Entity tick finishes",
    group: "Tick",
    eventClass: "net.neoforged.neoforge.event.tick.EntityTickEvent.Post",
    side: "BOTH",
    frequency: "PER_ENTITY_TICK",
    provides: ["level", "entity", "position"],
  }),
  trigger({
    id: "LEVEL_TICK",
    label: "Level tick finishes",
    group: "Tick",
    eventClass: "net.neoforged.neoforge.event.tick.LevelTickEvent.Post",
    side: "BOTH",
    frequency: "PER_LEVEL_TICK",
    provides: ["level"],
  }),
  trigger({
    id: "SERVER_STARTED",
    label: "Server started",
    group: "Server lifecycle",
    eventClass: "net.neoforged.neoforge.event.server.ServerStartedEvent",
    side: "SERVER",
    provides: ["server"],
  }),
  trigger({
    id: "GUI_BUTTON_CLICKED",
    label: "GUI button clicked",
    group: "Generated hooks",
    kind: "generated-hook",
    hook: "menuButtonPacket",
    side: "SERVER",
    provides: ["level", "player", "entity", "position", "guiButtonId", "guiText"],
  }),
]);

export const BLOCK_CATALOG = deepFreeze([
  customBlock("axoli_procedure_entry", "Procedure entry", "context", [], ["start", "root"]),
  customBlock("axoli_event", "Legacy event", "context", [], ["event", "trigger"], true),

  legacyBlock({ type: "axoli_wait", label: "Wait ticks", categoryId: "flow", message: "wait %1 ticks", args: [numberField("TICKS", 20, 1, 12000)], requires: ["level"] }),
  block({ type: "axoli_wait_ticks", label: "Wait tick value", categoryId: "flow", message: "wait %1 ticks", args: [value("TICKS", T.number)], statement: true, requires: ["level"], defaults: { TICKS: numberShadow(20) }, tooltip: "Continues this procedure after a server-side tick delay." }),
  block({ type: "axoli_stop_procedure", label: "Stop procedure", categoryId: "flow", message: "stop procedure", statement: true, terminal: true, tooltip: "Stops the current generated procedure path." }),
  block({ type: "axoli_for_each_nearby_entity", label: "For each nearby entity", categoryId: "flow", message: "for each entity within %1 blocks of %2 do %3", args: [value("RADIUS", T.number), value("POSITION", T.position), statementInput("DO")], statement: true, requires: ["level"], defaults: { RADIUS: numberShadow(8) }, tooltip: "Runs the nested blocks for each entity inside the radius." }),

  block({ type: "axoli_random_chance", label: "Random chance", categoryId: "logic", message: "random chance %1 %%", args: [numberField("CHANCE", 50, 0, 100)], output: T.boolean, legacy: true, tooltip: "True with the given percentage chance." }),
  block({ type: "axoli_random_chance_value", label: "Random chance value", categoryId: "logic", message: "chance %1 %%", args: [value("CHANCE", T.number)], output: T.boolean, defaults: { CHANCE: numberShadow(50) }, tooltip: "True with the given percentage chance using the level random source when available." }),
  block({ type: "axoli_is_server_side", label: "Is server side", categoryId: "logic", message: "%1 is server side", args: [value("LEVEL", T.level)], output: T.boolean, tooltip: "True when the level is on the logical server." }),
  block({ type: "axoli_resource_id_valid", label: "Valid resource ID", categoryId: "logic", message: "%1 is valid resource ID", args: [value("ID", T.string)], output: T.boolean, defaults: { ID: textShadow("minecraft:stone") }, tooltip: "Checks the namespace:path format used by Minecraft registries." }),

  block({ type: "axoli_random_integer", label: "Random integer", categoryId: "math", message: "random integer %1 to %2", args: [value("MIN", T.number), value("MAX", T.number)], output: T.number, defaults: { MIN: numberShadow(0), MAX: numberShadow(10) }, tooltip: "Returns an inclusive random integer between the two bounds." }),
  block({ type: "axoli_clamp_number", label: "Clamp number", categoryId: "math", message: "clamp %1 from %2 to %3", args: [value("VALUE", T.number), value("MIN", T.number), value("MAX", T.number)], output: T.number, defaults: { VALUE: numberShadow(0), MIN: numberShadow(0), MAX: numberShadow(1) }, tooltip: "Limits a number to the inclusive minimum and maximum." }),
  block({ type: "axoli_distance_positions", label: "Distance between positions", categoryId: "math", message: "distance %1 to %2", args: [value("A", T.position), value("B", T.position)], output: T.number, tooltip: "Returns the Euclidean distance between two block positions." }),

  block({ type: "axoli_translate_text", label: "Translated text", categoryId: "text", message: "translate %1", args: [value("KEY", T.string)], output: T.component, defaults: { KEY: textShadow("message.example") }, tooltip: "Creates a translatable text component from a language key." }),
  block({ type: "axoli_style_text", label: "Styled text", categoryId: "text", message: "%1 text %2", args: [dropdown("COLOR", [["white", "WHITE"], ["red", "RED"], ["green", "GREEN"], ["aqua", "AQUA"], ["gold", "GOLD"], ["gray", "GRAY"]]), value("TEXT", [T.string, T.component])], output: T.component, tooltip: "Creates a colored Minecraft text component." }),
  block({ type: "axoli_value_as_text", label: "Value as text", categoryId: "text", message: "%1 as text", args: [value("VALUE", null)], output: T.string, tooltip: "Converts a procedure value to plain text." }),

  block({ type: "axoli_context_level", label: "Event level", categoryId: "context", message: "event level", output: T.level, requires: ["level"], aliases: ["world", "dimension"], tooltip: "The level supplied by the selected trigger." }),
  block({ type: "axoli_context_position", label: "Event position", categoryId: "context", message: "event position", output: T.position, requires: ["position"], aliases: ["block pos", "coordinates"], tooltip: "The block position supplied or derived from the selected trigger." }),
  block({ type: "axoli_context_x", label: "Event X", categoryId: "context", message: "event X", output: T.number, requires: ["position"], tooltip: "The X coordinate of the trigger position." }),
  block({ type: "axoli_context_y", label: "Event Y", categoryId: "context", message: "event Y", output: T.number, requires: ["position"], tooltip: "The Y coordinate of the trigger position." }),
  block({ type: "axoli_context_z", label: "Event Z", categoryId: "context", message: "event Z", output: T.number, requires: ["position"], tooltip: "The Z coordinate of the trigger position." }),
  block({ type: "axoli_make_block_pos", label: "Block position", categoryId: "world", message: "position x %1 y %2 z %3", args: [value("X", T.number), value("Y", T.number), value("Z", T.number)], output: T.position, defaults: { X: numberShadow(0), Y: numberShadow(64), Z: numberShadow(0) }, tooltip: "Creates a BlockPos using floored coordinates." }),
  block({ type: "axoli_block_at", label: "Block at position", categoryId: "world", message: "block ID at %1 in %2", args: [value("POSITION", T.position), value("LEVEL", T.level)], output: T.string, requires: ["level"], tooltip: "Returns the registry ID of the block at a position." }),
  block({ type: "axoli_set_block_at", label: "Set block", categoryId: "world", message: "set %1 at %2 in %3", args: [value("BLOCK", T.string), value("POSITION", T.position), value("LEVEL", T.level)], statement: true, requires: ["level"], defaults: { BLOCK: textShadow("minecraft:stone") }, tooltip: "Sets a block with update flags suitable for normal world changes." }),
  block({ type: "axoli_destroy_block_at", label: "Destroy block", categoryId: "world", message: "destroy block at %1 drops %2", args: [value("POSITION", T.position), checkbox("DROPS", true)], statement: true, requires: ["level"], tooltip: "Destroys the block at a position and optionally creates drops." }),
  block({ type: "axoli_set_day_time", label: "Set day time", categoryId: "world", message: "set day time to %1", args: [value("TIME", T.number)], statement: true, requires: ["level"], defaults: { TIME: numberShadow(1000) }, tooltip: "Sets the day time on a server level." }),
  block({ type: "axoli_set_weather", label: "Set weather", categoryId: "world", message: "set weather %1 for %2 ticks", args: [dropdown("WEATHER", [["clear", "CLEAR"], ["rain", "RAIN"], ["thunder", "THUNDER"]]), value("TICKS", T.number)], statement: true, requires: ["level"], defaults: { TICKS: numberShadow(6000) }, tooltip: "Changes weather on a server level for the requested duration." }),
  block({ type: "axoli_create_explosion", label: "Create explosion", categoryId: "world", message: "explode at %1 power %2", args: [value("POSITION", T.position), value("POWER", T.number)], statement: true, requires: ["level"], defaults: { POWER: numberShadow(4) }, tooltip: "Creates a server-authoritative explosion at a position." }),
  block({ type: "axoli_level_day_time", label: "Current day time", categoryId: "world", message: "current day time", output: T.number, requires: ["level"], tooltip: "Returns the current day time for the trigger level." }),

  block({ type: "axoli_event_entity", label: "Event entity", categoryId: "entity", message: "event entity", output: T.entity, requires: ["entity"], tooltip: "The primary entity supplied by the selected trigger." }),
  block({ type: "axoli_source_entity", label: "Source entity", categoryId: "entity", message: "damage source entity", output: T.entity, requires: ["sourceEntity"], tooltip: "The direct or causing entity supplied by a damage trigger." }),
  block({ type: "axoli_damage_target", label: "Damage entity", categoryId: "entity", message: "damage %1 by %2", args: [value("ENTITY", [T.entity, T.player]), value("AMOUNT", T.number)], statement: true, defaults: { AMOUNT: numberShadow(2) }, tooltip: "Deals generic damage to an entity on the logical server." }),
  block({ type: "axoli_heal_target", label: "Heal entity", categoryId: "entity", message: "heal %1 by %2", args: [value("ENTITY", [T.entity, T.player]), value("AMOUNT", T.number)], statement: true, defaults: { AMOUNT: numberShadow(2) }, tooltip: "Heals a living entity by the given amount." }),
  block({ type: "axoli_teleport_entity", label: "Teleport entity", categoryId: "entity", message: "teleport %1 to %2", args: [value("ENTITY", [T.entity, T.player]), value("POSITION", T.position)], statement: true, requires: ["level"], tooltip: "Teleports an entity to the center of a block position." }),
  block({ type: "axoli_set_entity_fire", label: "Set entity on fire", categoryId: "entity", message: "set %1 on fire %2 sec", args: [value("ENTITY", [T.entity, T.player]), value("SECONDS", T.number)], statement: true, defaults: { SECONDS: numberShadow(5) }, tooltip: "Sets the remaining fire duration of an entity." }),
  block({ type: "axoli_remove_entity", label: "Remove entity", categoryId: "entity", message: "remove entity %1", args: [value("ENTITY", T.entity)], statement: true, tooltip: "Discards a non-player entity from the level." }),
  block({ type: "axoli_entity_health", label: "Entity health", categoryId: "entity", message: "health of %1", args: [value("ENTITY", [T.entity, T.player])], output: T.number, tooltip: "Returns current health, or zero for a non-living entity." }),
  block({ type: "axoli_entity_max_health", label: "Entity max health", categoryId: "entity", message: "max health of %1", args: [value("ENTITY", [T.entity, T.player])], output: T.number, tooltip: "Returns maximum health for a living entity." }),
  block({ type: "axoli_entity_type_id", label: "Entity type ID", categoryId: "entity", message: "type ID of %1", args: [value("ENTITY", [T.entity, T.player])], output: T.string, tooltip: "Returns the entity type registry ID." }),
  block({ type: "axoli_entity_alive", label: "Entity is alive", categoryId: "entity", message: "%1 is alive", args: [value("ENTITY", [T.entity, T.player])], output: T.boolean, tooltip: "True when the entity is alive and not removed." }),
  block({ type: "axoli_entity_on_fire", label: "Entity is on fire", categoryId: "entity", message: "%1 is on fire", args: [value("ENTITY", [T.entity, T.player])], output: T.boolean, tooltip: "True while the entity has remaining fire ticks." }),
  block({ type: "axoli_set_entity_velocity", label: "Set entity velocity", categoryId: "entity", message: "set velocity of %1 x %2 y %3 z %4", args: [value("ENTITY", [T.entity, T.player]), value("X", T.number), value("Y", T.number), value("Z", T.number)], statement: true, defaults: { X: numberShadow(0), Y: numberShadow(0), Z: numberShadow(0) }, tooltip: "Sets the entity delta movement and marks it for synchronization." }),
  block({ type: "axoli_knockback_entity", label: "Knock back entity", categoryId: "entity", message: "knock back %1 strength %2 x %3 z %4", args: [value("ENTITY", [T.entity, T.player]), value("STRENGTH", T.number), value("X", T.number), value("Z", T.number)], statement: true, defaults: { STRENGTH: numberShadow(0.5), X: numberShadow(1), Z: numberShadow(0) }, tooltip: "Applies living-entity knockback using a horizontal direction." }),

  block({ type: "axoli_event_player", label: "Event player", categoryId: "player", message: "event player", output: T.player, requires: ["player"], tooltip: "The player supplied by the selected trigger." }),
  block({ type: "axoli_message_player", label: "Send player message", categoryId: "player", message: "send %1 to %2", args: [value("MESSAGE", [T.string, T.component]), value("PLAYER", T.player)], statement: true, tooltip: "Sends a system message component to a player." }),
  block({ type: "axoli_give_experience", label: "Give experience", categoryId: "player", message: "give %1 XP to %2", args: [value("AMOUNT", T.number), value("PLAYER", T.player)], statement: true, defaults: { AMOUNT: numberShadow(1) }, tooltip: "Adds experience points to a server player." }),
  block({ type: "axoli_set_food", label: "Set food level", categoryId: "player", message: "set food of %1 to %2", args: [value("PLAYER", T.player), value("LEVEL", T.number)], statement: true, defaults: { LEVEL: numberShadow(20) }, tooltip: "Sets the player's food level from 0 through 20." }),
  block({ type: "axoli_set_game_mode", label: "Set game mode", categoryId: "player", message: "set %1 mode %2", args: [value("PLAYER", T.player), dropdown("MODE", [["survival", "SURVIVAL"], ["creative", "CREATIVE"], ["adventure", "ADVENTURE"], ["spectator", "SPECTATOR"]])], statement: true, tooltip: "Changes the game mode of a server player." }),
  block({ type: "axoli_player_sneaking", label: "Player is sneaking", categoryId: "player", message: "%1 is sneaking", args: [value("PLAYER", T.player)], output: T.boolean, tooltip: "True when the player is holding the sneak input." }),
  block({ type: "axoli_player_creative", label: "Player is creative", categoryId: "player", message: "%1 is creative", args: [value("PLAYER", T.player)], output: T.boolean, tooltip: "True when the player has creative-mode abilities." }),
  block({ type: "axoli_player_name", label: "Player name", categoryId: "player", message: "name of %1", args: [value("PLAYER", T.player)], output: T.string, tooltip: "Returns the player's score-board name." }),
  block({ type: "axoli_player_food", label: "Player food level", categoryId: "player", message: "food of %1", args: [value("PLAYER", T.player)], output: T.number, tooltip: "Returns the player's current food level." }),
  block({ type: "axoli_action_bar_player", label: "Send action bar", categoryId: "player", message: "show action bar %1 to %2", args: [value("MESSAGE", [T.string, T.component]), value("PLAYER", T.player)], statement: true, tooltip: "Shows a short client overlay message to a server player." }),

  block({ type: "axoli_held_item", label: "Event item stack", categoryId: "item", message: "event item stack", output: T.item, requires: ["itemStack"], tooltip: "The ItemStack supplied or derived by the selected trigger." }),
  block({ type: "axoli_create_item_stack", label: "Create item stack", categoryId: "item", message: "item %1 count %2", args: [value("ITEM", T.string), value("COUNT", T.number)], output: T.item, defaults: { ITEM: textShadow("minecraft:diamond"), COUNT: numberShadow(1) }, tooltip: "Creates an ItemStack from an item registry ID and count." }),
  block({ type: "axoli_give_stack", label: "Give item stack", categoryId: "item", message: "give %1 to %2", args: [value("STACK", T.item), value("PLAYER", T.player)], statement: true, tooltip: "Adds an item stack to a player's inventory or drops the remainder." }),
  block({ type: "axoli_shrink_stack", label: "Shrink item stack", categoryId: "item", message: "shrink %1 by %2", args: [value("STACK", T.item), value("COUNT", T.number)], statement: true, defaults: { COUNT: numberShadow(1) }, tooltip: "Reduces an ItemStack count without going below zero." }),
  block({ type: "axoli_set_custom_data", label: "Set item custom data", categoryId: "item", message: "set %1 custom %2 to %3", args: [value("STACK", T.item), value("KEY", T.string), value("VALUE", T.string)], statement: true, aliases: ["component", "custom data", "NBT"], tooltip: "Writes a string key through DataComponents.CUSTOM_DATA for Minecraft 1.21.1." }),
  block({ type: "axoli_stack_count", label: "Item stack count", categoryId: "item", message: "count of %1", args: [value("STACK", T.item)], output: T.number, tooltip: "Returns the current stack count." }),
  block({ type: "axoli_item_id", label: "Item ID", categoryId: "item", message: "item ID of %1", args: [value("STACK", T.item)], output: T.string, tooltip: "Returns the registered item ID of an ItemStack." }),
  block({ type: "axoli_item_damage", label: "Item damage", categoryId: "item", message: "damage of %1", args: [value("STACK", T.item)], output: T.number, tooltip: "Returns current durability damage from the item data component." }),
  block({ type: "axoli_item_has_tag", label: "Item has tag", categoryId: "item", message: "%1 is in tag %2", args: [value("STACK", T.item), value("TAG", T.string)], output: T.boolean, defaults: { TAG: textShadow("minecraft:tools") }, tooltip: "Checks an item against an item tag registry ID." }),
  block({ type: "axoli_set_stack_count", label: "Set item count", categoryId: "item", message: "set count of %1 to %2", args: [value("STACK", T.item), value("COUNT", T.number)], statement: true, defaults: { COUNT: numberShadow(1) }, tooltip: "Sets an ItemStack count, clamped to a non-negative value." }),
  block({ type: "axoli_item_empty", label: "Item stack is empty", categoryId: "item", message: "%1 is empty", args: [value("STACK", T.item)], output: T.boolean, tooltip: "True when the ItemStack is empty." }),

  block({ type: "axoli_spawn_particle_at", label: "Spawn particles", categoryId: "effects", message: "spawn %1 x %2 at %3", args: [value("PARTICLE", T.string), value("COUNT", T.number), value("POSITION", T.position)], statement: true, requires: ["level"], defaults: { PARTICLE: textShadow("minecraft:happy_villager"), COUNT: numberShadow(8) }, tooltip: "Sends particles from a ServerLevel to nearby clients." }),
  block({ type: "axoli_play_sound_at", label: "Play sound", categoryId: "effects", message: "play %1 at %2 volume %3", args: [value("SOUND", T.string), value("POSITION", T.position), value("VOLUME", T.number)], statement: true, requires: ["level"], defaults: { SOUND: textShadow("minecraft:block.amethyst_block.chime"), VOLUME: numberShadow(1) }, tooltip: "Plays a registered sound from the selected level and position." }),
  block({ type: "axoli_apply_effect", label: "Apply mob effect", categoryId: "effects", message: "apply %1 to %2 for %3 ticks", args: [value("EFFECT", T.string), value("ENTITY", [T.entity, T.player]), value("TICKS", T.number)], statement: true, defaults: { EFFECT: textShadow("minecraft:speed"), TICKS: numberShadow(200) }, tooltip: "Applies a registered MobEffectInstance to a living entity." }),
  block({ type: "axoli_remove_effect", label: "Remove mob effect", categoryId: "effects", message: "remove %1 from %2", args: [value("EFFECT", T.string), value("ENTITY", [T.entity, T.player])], statement: true, defaults: { EFFECT: textShadow("minecraft:speed") }, tooltip: "Removes a registered mob effect from a living entity." }),
  block({ type: "axoli_clear_effects", label: "Clear mob effects", categoryId: "effects", message: "clear all effects from %1", args: [value("ENTITY", [T.entity, T.player])], statement: true, tooltip: "Removes every active effect from a living entity." }),

  block({ type: "axoli_open_menu", label: "Open GUI", categoryId: "gui", message: "open GUI %1 for %2", args: [value("SCREEN", T.string), value("PLAYER", T.player)], statement: true, defaults: { SCREEN: textShadow("example_menu") }, tooltip: "Opens a generated menu for a server player using the menu provider path." }),
  block({ type: "axoli_close_menu", label: "Close GUI", categoryId: "gui", message: "close GUI for %1", args: [value("PLAYER", T.player)], statement: true, tooltip: "Closes the current container menu for a server player." }),
  block({ type: "axoli_gui_button_id", label: "Clicked button ID", categoryId: "gui", message: "clicked button ID", output: T.string, requires: ["guiButtonId"], tooltip: "The generated ID of the GUI button that invoked this procedure." }),
  block({ type: "axoli_gui_text_value", label: "GUI text value", categoryId: "gui", message: "GUI text %1", args: [field("FIELD", "text_field")], output: T.string, requires: ["guiText"], tooltip: "Reads a synchronized text field value from generated GUI context." }),

  customBlock("axoli_get_project_variable", "Get workspace variable", "variables", [], ["global", "saved data"]),
  customBlock("axoli_set_project_variable", "Set workspace variable", "variables", [], ["global", "saved data"]),
  customBlock("axoli_call_procedure", "Call procedure", "procedures", [], ["custom procedure", "execute"]),
  customBlock("axoli_call_procedure_value", "Procedure result", "procedures", [], ["custom procedure", "return"]),
  customBlock("axoli_return_value", "Return value", "procedures", [], ["custom procedure", "return"]),

  legacyBlock({ type: "axoli_send_message", label: "Send message to event player", categoryId: "player", message: "send message %1 to event player", args: [field("MESSAGE", "Hello from Axoli")], requires: ["player"] }),
  legacyBlock({ type: "axoli_give_item", label: "Give item to event player", categoryId: "item", message: "give %1 x %2 to event player", args: [numberField("COUNT", 1, 1, 64), field("ITEM", "minecraft:diamond")], requires: ["player"] }),
  legacyBlock({ type: "axoli_consume_item", label: "Consume held item", categoryId: "item", message: "consume %1 held item(s)", args: [numberField("COUNT", 1, 1, 64)], requires: ["itemStack"] }),
  legacyBlock({ type: "axoli_set_block", label: "Set block at event position", categoryId: "world", message: "set block at event position to %1", args: [field("BLOCK", "minecraft:stone")], requires: ["level", "position"] }),
  legacyBlock({ type: "axoli_spawn_particle", label: "Spawn particles at event", categoryId: "effects", message: "spawn %1 x %2 around event position", args: [numberField("COUNT", 8, 1, 256), field("PARTICLE", "minecraft:happy_villager")], requires: ["level", "position"] }),
  legacyBlock({ type: "axoli_play_sound", label: "Play sound at event", categoryId: "effects", message: "play sound %1 volume %2", args: [field("SOUND", "minecraft:block.amethyst_block.chime"), numberField("VOLUME", 1, 0, 4, 0.1)], requires: ["level", "position"] }),
  legacyBlock({ type: "axoli_damage_entity", label: "Damage event entity", categoryId: "entity", message: "deal %1 damage to event entity", args: [numberField("AMOUNT", 2, 0, 1024, 0.5)], requires: ["entity"] }),
  legacyBlock({ type: "axoli_open_screen", label: "Open screen for event player", categoryId: "gui", message: "open screen %1 for event player", args: [field("SCREEN", "example_screen")], requires: ["player"] }),
  block({ type: "axoli_is_sneaking", label: "Event player is sneaking", categoryId: "player", message: "event player is sneaking", output: T.boolean, requires: ["player"], legacy: true, tooltip: "True when the trigger player is sneaking." }),
  block({ type: "axoli_item_count", label: "Held item count", categoryId: "item", message: "held item count", output: T.number, requires: ["itemStack"], legacy: true, tooltip: "Returns the count of the trigger ItemStack." }),
]);

export const NATIVE_BLOCK_CATALOG = deepFreeze([
  nativeBlock("controls_if", "If / else", "flow", ["condition", "branch"]),
  nativeBlock("controls_repeat_ext", "Repeat", "flow", ["loop"]),
  nativeBlock("controls_whileUntil", "While / until", "flow", ["loop"]),
  nativeBlock("logic_compare", "Compare", "logic"),
  nativeBlock("logic_operation", "And / or", "logic"),
  nativeBlock("logic_negate", "Not", "logic"),
  nativeBlock("logic_boolean", "True / false", "logic"),
  nativeBlock("logic_null", "Null", "logic"),
  nativeBlock("math_number", "Number", "math"),
  nativeBlock("math_arithmetic", "Arithmetic", "math", ["add", "subtract", "multiply", "divide", "power"]),
  nativeBlock("math_single", "Math function", "math", ["square root", "absolute"]),
  nativeBlock("math_round", "Round", "math"),
  nativeBlock("math_modulo", "Remainder", "math"),
  nativeBlock("text", "Text", "text", ["string"]),
  nativeBlock("text_join", "Join text", "text", ["concatenate"]),
  nativeBlock("text_length", "Text length", "text"),
  nativeBlock("text_isEmpty", "Text is empty", "text"),
  nativeBlock("text_changeCase", "Change text case", "text"),
]);

const CATEGORY_BY_ID = new Map(PROCEDURE_CATEGORIES.map((entry) => [entry.id, entry]));
const TRIGGER_BY_ID = new Map(TRIGGER_CATALOG.map((entry) => [entry.id, entry]));
const BLOCK_BY_TYPE = new Map([...BLOCK_CATALOG, ...NATIVE_BLOCK_CATALOG].map((entry) => [entry.type, entry]));

export function getProcedureCategory(id) {
  return CATEGORY_BY_ID.get(id) || null;
}

export function getProcedureTrigger(id) {
  return TRIGGER_BY_ID.get(normalizeLegacyTriggerId(id)) || TRIGGER_BY_ID.get("MANUAL");
}

export function getProcedureBlock(type) {
  return BLOCK_BY_TYPE.get(type) || null;
}

export function normalizeProcedureState(state = {}, fallbackTriggerId = "MANUAL") {
  const source = state && typeof state === "object" ? state : {};
  const triggerId = getProcedureTrigger(source.triggerId || source.trigger || fallbackTriggerId).id;
  const parameters = Array.isArray(source.parameters)
    ? source.parameters.map((parameter, index) => normalizeParameter(parameter, index)).filter(Boolean)
    : [];
  return {
    schemaVersion: PROCEDURE_SCHEMA_VERSION,
    triggerId,
    parameters: uniqueBy(parameters, (parameter) => parameter.id),
    returnType: normalizeProcedureType(source.returnType, T.void),
  };
}

export function normalizeProcedureCatalog(procedures = [], currentProcedure = null) {
  const source = Array.isArray(procedures) ? procedures.slice() : [];
  if (currentProcedure && !source.some((procedure) => procedure?.id === currentProcedure.id)) source.push(currentProcedure);
  return uniqueBy(source.map((procedure, index) => normalizeProcedure(procedure, index)).filter(Boolean), (procedure) => procedure.id);
}

export function searchProcedureCatalog(query, { procedures = [], variables = [], limit = 80 } = {}) {
  const normalizedQuery = normalizeSearchText(query);
  const tokens = normalizedQuery.split(" ").filter(Boolean);
  if (!tokens.length) return { query: "", categories: [], results: [], total: 0 };

  const categoryMatches = new Set(PROCEDURE_CATEGORIES
    .filter((entry) => matchesTokens(entry.searchText, tokens))
    .map((entry) => entry.id));
  const entries = [...BLOCK_CATALOG, ...NATIVE_BLOCK_CATALOG]
    .filter((entry) => !entry.deprecated)
    .map((entry) => searchResult(entry, tokens, categoryMatches.has(entry.categoryId)))
    .filter(Boolean);

  for (const procedure of normalizeProcedureCatalog(procedures)) {
    const entry = dynamicSearchEntry("procedure", procedure.id, procedure.name, "procedures", [procedure.registryName, ...procedure.parameters.map((parameter) => parameter.name)]);
    const result = searchResult(entry, tokens, categoryMatches.has("procedures"));
    if (result) entries.push({ ...result, procedure });
  }

  for (const variable of normalizeVariables(variables)) {
    const entry = dynamicSearchEntry("variable", variable.id, variable.name, "variables", [variable.scope, variable.type]);
    const result = searchResult(entry, tokens, categoryMatches.has("variables"));
    if (result) entries.push({ ...result, variable });
  }

  entries.sort((left, right) => right.score - left.score || left.label.localeCompare(right.label));
  const results = entries.slice(0, Math.max(1, Number(limit) || 80));
  const grouped = new Map();
  for (const result of results) {
    const list = grouped.get(result.categoryId) || [];
    list.push(result);
    grouped.set(result.categoryId, list);
  }
  const categories = PROCEDURE_CATEGORIES
    .filter((entry) => grouped.has(entry.id))
    .map((entry) => ({ ...entry, results: grouped.get(entry.id) }));
  return { query: normalizedQuery, categories, results, total: entries.length };
}

export function analyzeProcedureDependencies(blockTypes, triggerId, { parameters = [], extraProvides = [] } = {}) {
  const triggerEntry = getProcedureTrigger(triggerId);
  const provided = new Set([...(triggerEntry.provides || []).map((dependency) => dependency.id), ...extraProvides]);
  for (const parameter of parameters) {
    for (const dependency of dependenciesForType(parameter?.type)) provided.add(dependency);
  }

  const missingByBlock = {};
  const required = new Set();
  for (const blockType of blockTypes || []) {
    const metadata = getProcedureBlock(blockType);
    if (!metadata) continue;
    const missing = (metadata.requires || []).filter((dependency) => !provided.has(dependency));
    if (!missing.length) continue;
    missingByBlock[blockType] = missing;
    missing.forEach((dependency) => required.add(dependency));
  }
  return {
    trigger: triggerEntry,
    provided: [...provided],
    missing: [...required].sort(),
    missingByBlock,
    valid: required.size === 0,
  };
}

export function normalizeProcedureType(type, fallback = T.any) {
  const key = String(type || "").trim().toLowerCase();
  return {
    void: T.void,
    any: T.any,
    number: T.number,
    numeric: T.number,
    logic: T.boolean,
    boolean: T.boolean,
    string: T.string,
    text: T.string,
    component: T.component,
    textcomponent: T.component,
    level: T.level,
    world: T.level,
    position: T.position,
    blockpos: T.position,
    entity: T.entity,
    player: T.player,
    item: T.item,
    itemstack: T.item,
  }[key] || (Object.values(T).includes(type) ? type : fallback);
}

export function procedureTypeCheck(type) {
  const normalized = normalizeProcedureType(type);
  if (normalized === T.any || normalized === T.void) return null;
  if (normalized === T.entity) return [T.entity, T.player];
  if (normalized === T.component) return [T.component, T.string];
  return normalized;
}

export function normalizeSearchText(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[_:/.-]+/g, " ")
    .replace(/\s+/g, " ");
}

function category(id, label, style, colour) {
  return { id, label, style, colour, searchText: normalizeSearchText(`${label} ${id}`) };
}

function trigger({ id, label, group, kind = "neoforge-event", eventClass = null, hook = null, bus = "GAME", side = "SERVER", cancellable = false, frequency = "ON_EVENT", provides = [], description = "" }) {
  return {
    id,
    label,
    group,
    kind,
    eventClass,
    hook,
    bus,
    side,
    cancellable,
    frequency,
    provides: provides.map((dependency) => dependencyMetadata(dependency)),
    description: description || `${eventClass || hook || "Procedure call"} on ${side.toLowerCase()}.`,
    target: PROCEDURE_TARGET,
  };
}

function dependencyMetadata(id) {
  const types = {
    server: T.any,
    level: T.level,
    position: T.position,
    direction: T.string,
    blockState: T.string,
    entity: T.entity,
    sourceEntity: T.entity,
    player: T.player,
    itemStack: T.item,
    hand: T.string,
    damageSource: T.string,
    damageAmount: T.number,
    guiButtonId: T.string,
    guiText: T.string,
  };
  return { id, type: types[id] || T.any };
}

function block({ type, label, categoryId, message, args = [], output = null, statement = false, terminal = false, requires = [], aliases = [], defaults = {}, tooltip, legacy = false }) {
  const definition = {
    type,
    message0: message,
    args0: args,
    inputsInline: args.length <= 2,
    style: `${categoryId}_blocks`,
    tooltip,
    helpUrl: "",
  };
  if (output) definition.output = output;
  if (statement) definition.previousStatement = null;
  if (statement && !terminal) definition.nextStatement = null;
  return catalogEntry({ type, label, categoryId, definition, requires, aliases, defaults, legacy });
}

function legacyBlock(options) {
  return block({
    ...options,
    statement: true,
    legacy: true,
    tooltip: `${options.label}. Kept compatible with existing Axoli Blockly data.`,
  });
}

function customBlock(type, label, categoryId, requires = [], aliases = [], deprecated = false) {
  return catalogEntry({ type, label, categoryId, definition: null, requires, aliases, deprecated });
}

function nativeBlock(type, label, categoryId, aliases = []) {
  return catalogEntry({ type, label, categoryId, definition: null, aliases, native: true });
}

function catalogEntry({ type, label, categoryId, definition, requires = [], aliases = [], defaults = {}, legacy = false, deprecated = false, native = false }) {
  const categoryEntry = PROCEDURE_CATEGORIES.find((entry) => entry.id === categoryId);
  return {
    kind: native ? "native-block" : "block",
    type,
    label,
    categoryId,
    definition,
    requires,
    defaults,
    legacy,
    deprecated,
    native,
    generatorKey: native ? null : type.replace(/^axoli_/, ""),
    searchText: normalizeSearchText([label, type, categoryEntry?.label, ...aliases].join(" ")),
  };
}

function value(name, check) {
  return { type: "input_value", name, ...(check ? { check } : {}) };
}

function statementInput(name) {
  return { type: "input_statement", name };
}

function field(name, text) {
  return { type: "field_input", name, text };
}

function numberField(name, value, min, max, precision = 1) {
  return { type: "field_number", name, value, min, max, precision };
}

function dropdown(name, options) {
  return { type: "field_dropdown", name, options };
}

function checkbox(name, checked) {
  return { type: "field_checkbox", name, checked: Boolean(checked) };
}

function numberShadow(value) {
  return { type: "math_number", fields: { NUM: value } };
}

function textShadow(value) {
  return { type: "text", fields: { TEXT: value } };
}

function normalizeProcedure(procedure, index) {
  if (!procedure || typeof procedure !== "object") return null;
  const id = String(procedure.id || procedure.registryName || `procedure-${index}`).trim();
  if (!id) return null;
  const state = normalizeProcedureState(procedure.procedureState || procedure);
  return {
    id,
    name: String(procedure.name || procedure.registryName || `Procedure ${index + 1}`).trim(),
    registryName: String(procedure.registryName || procedure.name || id).trim(),
    parameters: state.parameters,
    returnType: state.returnType,
    triggerId: state.triggerId,
  };
}

function normalizeParameter(parameter, index) {
  if (!parameter || typeof parameter !== "object") return null;
  const name = String(parameter.name || `parameter_${index + 1}`).trim();
  const id = String(parameter.id || normalizeIdentifier(name) || `parameter_${index + 1}`).trim();
  if (!id) return null;
  return {
    id,
    name,
    type: normalizeProcedureType(parameter.type),
    optional: Boolean(parameter.optional),
  };
}

function normalizeVariables(variables) {
  if (!Array.isArray(variables)) return [];
  return variables.filter(Boolean).map((variable, index) => ({
    id: String(variable.id || `variable-${index}`),
    name: String(variable.name || `variable_${index + 1}`),
    type: normalizeProcedureType(variable.type),
    scope: String(variable.scope || "global"),
  }));
}

function dynamicSearchEntry(kind, id, label, categoryId, aliases) {
  const categoryEntry = getProcedureCategory(categoryId);
  return {
    kind,
    id,
    type: kind === "procedure" ? "axoli_call_procedure" : "axoli_get_project_variable",
    label,
    categoryId,
    searchText: normalizeSearchText([label, categoryEntry?.label, ...aliases].join(" ")),
  };
}

function searchResult(entry, tokens, categoryMatched) {
  if (!categoryMatched && !matchesTokens(entry.searchText, tokens)) return null;
  const label = normalizeSearchText(entry.label);
  const exact = label === tokens.join(" ");
  const prefix = label.startsWith(tokens[0]);
  const score = (exact ? 100 : 0) + (prefix ? 30 : 0) + (categoryMatched ? 8 : 0) + tokens.reduce((total, token) => total + (label.includes(token) ? 6 : 2), 0);
  return {
    kind: entry.kind,
    id: entry.id || entry.type,
    type: entry.type,
    label: entry.label,
    categoryId: entry.categoryId,
    categoryLabel: getProcedureCategory(entry.categoryId)?.label || entry.categoryId,
    score,
  };
}

function matchesTokens(searchText, tokens) {
  return tokens.every((token) => searchText.includes(token));
}

function dependenciesForType(type) {
  const normalized = normalizeProcedureType(type);
  return {
    [T.level]: ["level"],
    [T.position]: ["position"],
    [T.entity]: ["entity", "level", "position"],
    [T.player]: ["player", "entity", "level", "position"],
    [T.item]: ["itemStack"],
  }[normalized] || [];
}

function normalizeLegacyTriggerId(id) {
  const key = String(id || "MANUAL").trim().toUpperCase();
  return {
    NONE: "MANUAL",
    CALL: "MANUAL",
    BLOCK_BROKEN: "BLOCK_BREAK",
    ENTITY_HURT_EVENT: "ENTITY_HURT",
    PLAYER_TICK_END: "PLAYER_TICK",
  }[key] || key;
}

function normalizeIdentifier(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function uniqueBy(values, keyFn) {
  const seen = new Set();
  return values.filter((value) => {
    const key = keyFn(value);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function deepFreeze(value) {
  if (!value || typeof value !== "object" || Object.isFrozen(value)) return value;
  Object.freeze(value);
  Object.values(value).forEach(deepFreeze);
  return value;
}
