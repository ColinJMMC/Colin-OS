# Axoli Creator

Axoli Creator is a local-first desktop app for building Minecraft mod workspaces, generating NeoForge Gradle projects, and launching a local Minecraft test client.

## Run

Run Axoli Creator as a Tauri desktop app after installing the app dependencies.

The first screen asks you to create or import a workspace. The app stores that workspace locally. Use `Export JSON` before clearing app data.

## Desktop App

This repo includes a Tauri app scaffold:

```powershell
npm install
npm run app:dev
```

You can also use the desktop shortcut named `Axoli Creator` once the app has been built.

The Tauri command `run_minecraft_client` writes the generated Gradle project files into the configured project folder and launches the configured command.

The generated NeoForge project expects Gradle to be installed on the machine and uses `gradle runClient` by default. Memory is user-configurable from workspace setup, project settings, and the Run screen.

## Current Slice

- Required workspace creation flow for project name, mod id, package, loader, Minecraft, and NeoForge versions
- Project metadata and mod element editor
- Searchable visual procedure blocks inspired by metadata/toolbox workflows
- GUI/Overlay designer with component palette, preview canvas, inspector, display conditions, events, and localization export
- NeoForge-oriented Java generation with an eject-to-code flow
- Pixel art editor with palette, brush, eraser, eyedropper, layers, PNG export, and texture binding preview
- Comments, checkpoints, activity, and mocked collaborator presence
- Full NeoForge Gradle project ZIP export, including interface design JSON and Java plan classes
- Run MC Test workflow with readiness checks, launch log, saved test folder, and user-configurable memory
- Project JSON import/export

## Team knowledge

- [MCreator source study and complete-overhaul checklist](MCREATOR_STUDY.md)
- [Append-only overhaul log and agent memory](OVERHAUL_LOG.md)

## Next Engineering Steps

- Replace mocked presence with a Yjs document and self-hosted y-websocket relay
- Promote GUI/overlay plan classes into real registered NeoForge screens and HUD layers
- Replace text-area Java editing with Monaco plus a Java language server bridge
- Add drag handles and snap guides to the GUI/overlay canvas
- Add deeper block categories for capabilities, inventories, data generation, and networking
