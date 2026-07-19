# Axoli Creator Full Rework Architecture

Date: 2026-07-19

## Product Boundary

Axoli Creator is a standalone Tauri desktop IDE. The rework keeps only the Axoli Creator name and `assets/pink_logo.png`. The previous screen hierarchy, custom block-card editor, and browser-style directory selection are not part of the new product.

The first supported runtime target is fixed:

- Minecraft 1.21.1
- NeoForge 21.1.232
- Java 21 preferred; compatible Java versions newer than 21 are fallback only

The wording "NeoForge 1.21.11" is treated as the already proven Minecraft 1.21.1 target. The runtime target is not exposed in workspace creation.

## Desktop Flow

1. The app opens to a native workspace selector.
2. The user opens a recent workspace, opens an existing folder, or creates a workspace.
3. New workspace input is limited to name, location, development username, and memory.
4. The IDE opens the mod-element overview, not a landing page.
5. The Run Client command saves editor state, generates the Gradle project, launches `runClient`, and streams state to the built-in console.
6. Collaboration can be hosted or joined from the workspace with a token-authenticated local/LAN invite.

## Module Boundaries

- `src/app.js`: application state, routing, recent workspaces, commands, and editor integration.
- `src/frontend/blockly-editor.js` and `procedure-catalog.js`: real Google Blockly workspace, search, triggers, variables, and serialization.
- `src/frontend/gui-editor.js`: GUI/overlay canvas, image assets, layers, drag/resize, and inspector.
- `src/frontend/texture-editor.js`: continuous pixel painting and texture export.
- `src/frontend/collaboration.js`: Yjs documents, Awareness presence, batching, replay, and reconnect.
- `src/frontend/project-builder.js`: deterministic NeoForge project and resource generation.
- `src-tauri`: native folder selection, project persistence, authenticated WebSocket relay, Java/Gradle process lifecycle, and logging.

The CRDT transport stays outside editor rendering. Yjs is the selected v1 provider: persisted workspace/editor data lives in shared maps, while Awareness keeps participant, editor, and cursor presence ephemeral.

## Workspace Data

Workspace metadata belongs in the selected workspace folder, not browser local storage. Local storage may cache only recent-workspace pointers and transient window preferences.

The workspace owns:

- project identity and fixed target metadata
- mod element manifests
- Blockly serialization
- variables
- assets and texture layers
- generated Gradle source
- `.axoli/run-status.json` and `.axoli/run.log`

## Procedure Editor

The editor uses the official Google Blockly runtime. Blocks must drag freely, snap through Blockly connections, support toolbox categories, variables, undo/redo, zoom, keyboard deletion, and stable serialization. MCreator is the workflow reference, but no MCreator name, logo, or branded artwork is copied.

## Run Client Contract

The frontend calls `run_minecraft_client` with the absolute workspace path, generated file payload, dev username, account UUID, and memory limits. The native runner validates the path and Java version, prevents duplicate runs, uses the Gradle wrapper, hides the terminal window, and writes structured status transitions.

Expected states are `preparing`, `building`, `launching`, `client_ready`, `stopped`, and `failed`. Every failure must include the selected Java path, command, log path, and actionable reason.

## Acceptance Checks

- No browser upload control is used for workspace folders.
- A new workspace can be created outside the Axoli installation folder.
- Recent workspaces persist and invalid paths are reported clearly.
- The element add dialog creates only the selected element type.
- Blockly blocks drag and snap using the real Blockly engine.
- Procedure search and global trigger metadata remain visible without covering the toolbox.
- Variables appear in the Blockly toolbox and survive reopen.
- GUI/overlay components accept imported images and support drag, corner resize, layers, snapping, and property editing.
- Two authenticated collaboration clients converge on live workspace/editor updates.
- Holding the pixel brush paints continuously.
- Run Client uses Java 21 and produces visible status/log output.
- The release starts from `Axoli Creator.exe` without a console window.

## Open Product Decisions

- Asset storage: local-only, relay-backed, or object storage.
- Final Blockly coverage of the NeoForge API.
- Durable internet relay hosting, TLS, and persistence beyond trusted local/LAN sessions.
- Axoli licensing and monetization.

Directly copying MCreator GPL source would require a deliberate GPL-compatible distribution decision. Until the owner chooses that license, the rework uses MCreator as a behavior reference and the Apache-2.0 Blockly runtime as the visual-programming engine.
