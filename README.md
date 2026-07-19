# Axoli Creator

Axoli Creator is a standalone Minecraft modding IDE for NeoForge. It combines real Blockly visual procedures, drag-and-resize GUI/overlay design, Minecraft-aware variables, texture editing, invite-based Yjs collaboration, Java generation, and a built-in Minecraft development client in one Tauri desktop application.

The current v1 runtime is intentionally fixed to Minecraft 1.21.1, NeoForge 21.1.232, and Java 21. Users choose only the workspace name and location, development username, and memory allocation.

## Current Product Flow

1. Launch `Axoli Creator.exe`.
2. Create a workspace, open an existing workspace folder, or select a recent workspace.
3. Add an item, block, entity, GUI, overlay, procedure, advancement, effect, particle, recipe, or projectile from the element overview.
4. Edit procedures in the embedded Google Blockly workspace with draggable connected blocks, ranked search, reusable templates, typed procedure calls, workspace/local variables, and NeoForge global triggers.
5. Design GUIs and overlays on a 320 x 180 Minecraft canvas with image import, layers, drag, resize handles, snapping, and an inspector.
6. Share or rejoin an end-to-end encrypted live workspace from the Collaborate button. Presence locations, procedure cursors, block gestures, and pixel-art tools are visible live without changing another user's camera.
7. Press Run Client to save the workspace, generate the Gradle project, and start the NeoForge development client.

## Repository Layout

- `src/` - modular desktop frontend and editors
- `vendor/blockly/` - packaged Google Blockly runtime and license
- `src-tauri/` - native workspace, collaboration relay, Java, Gradle, logging, and process lifecycle
- `assets/` - Axoli branding and Gradle resources
- `docs/` - architecture, runtime, roadmap, and decisions
- `.agents/` - append-only implementation memory for Codex agents

## Development

```powershell
pnpm install
pnpm run app:dev
```

Build the Windows desktop release with:

```powershell
pnpm run app:build
```

## Source References and Licensing

The workflow is informed by the open-source MCreator project. MCreator source is GPL-3.0 with project-specific section 7 terms, and its trademarks and branded assets are excluded. Axoli does not use MCreator trademarks or branded artwork.

The visual editor runtime is Google Blockly, distributed under Apache-2.0. Its license is included with the vendored runtime. Axoli's final project license and monetization model remain an owner decision; directly copying GPL-covered MCreator implementation code would require a deliberate GPL-compatible release decision.

Minecraft mappings and generated NeoForge projects remain subject to their respective Microsoft, Mojang, NeoForge, Gradle, and dependency terms.

## Open Product Decisions

- durable asset storage beyond the current workspace/Yjs representation
- final NeoForge API coverage exposed through Blockly
- Axoli license and monetization model

See `docs/FULL_REWORK_ARCHITECTURE.md` for the current system contract and `.agents/full-rework-2026-07-19.md` for the implementation memory.
