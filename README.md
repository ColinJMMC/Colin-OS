# Axoli Creator

Axoli Creator is a collaborative Minecraft modding IDE in progress: a Tauri desktop app that combines visual procedure editing, Java code generation, GUI/overlay design, pixel art tooling, and a built-in Minecraft test run flow for NeoForge.

## Current focus

- NeoForge-first workspace generation
- MCreator-inspired procedure and GUI workflows, adapted for a cleaner custom app
- A built-in run flow that generates a Gradle wrapper project and starts a local Minecraft dev client
- A foundation for future live collaboration with CRDT sync

## Repository notes

- [AGENTS.md](C:\Users\colin\Desktop\Axoli Creator\AGENTS.md) defines the standing Codex instructions for this repo
- [.agents/README.md](C:\Users\colin\Desktop\Axoli Creator\.agents\README.md) is the shared entry point for repository agents
- [docs/ARCHITECTURE.md](C:\Users\colin\Desktop\Axoli Creator\docs\ARCHITECTURE.md) explains the app and runtime boundaries
- [docs/AGENT_WORKFLOW.md](C:\Users\colin\Desktop\Axoli Creator\docs\AGENT_WORKFLOW.md) defines handoffs and verification
- [docs/QUESTIONS.md](C:\Users\colin\Desktop\Axoli Creator\docs\QUESTIONS.md) tracks the open product and engineering decisions

## Run locally

```powershell
npm install
npm run app:dev
```

For a built desktop app, use:

```powershell
npm run app:build
```

## Project layout

- `src/` - frontend workspace UI
- `src-tauri/` - desktop shell and native launch commands
- `assets/` - packaged app assets and Gradle wrapper resources
- `scripts/` - local build helpers
- `docs/` - product and engineering notes
- `.agents/` - local agent instructions and markdown support files

## Status

The local repository is linked to `https://github.com/ColinJMMC/Colin-OS.git`. Keep generated output out of commits and let CI validate the frontend and native shell on every change.
