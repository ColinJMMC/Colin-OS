# Agent Memory: Full Rework 2026-07-19

## Owner Request

Replace the current Axoli Creator completely. Preserve only the Axoli Creator name and the pink axolotl logo. The expected workflow is intentionally close to MCreator for workspaces, mod elements, procedures, variables, and Run Client.

## Non-Negotiable Decisions

- Standalone Tauri application; no browser-style workspace upload.
- Fixed target: Minecraft 1.21.1 and NeoForge 21.1.232.
- Workspace creation exposes only name, location, dev username, and memory.
- Multiple recent workspaces are first-class.
- Real Google Blockly must replace the custom HTML block-card system.
- The native runner prefers exact Java 21 and must not accept Java 8.
- Run Client must launch without leaving a terminal window open.
- Keep user workspaces outside the application installation folder.

## Source and License Study

The official MCreator repository states GPL-3.0 with section 7 exceptions. Its name, logo, Pylo brand files, and MCreator brand files are not GPL-covered. A literal source copy would make Axoli a GPL-derived work and require corresponding source, notices, and GPL distribution. The owner has not yet selected Axoli's license.

Google Blockly in the installed MCreator distribution is Apache-2.0. Use that real Blockly runtime and create Axoli-specific editor definitions and UI. Do not copy MCreator trademarks or branded assets.

## Architecture Contract

See `docs/FULL_REWORK_ARCHITECTURE.md`. Frontend and native process code must stay separated. Workspace files are the source of truth; local storage is only for recent-path pointers and window preferences. CRDT remains an adapter boundary until Yjs versus Automerge is chosen.

## Required Agent Handoff

Every agent must list files changed, tests run, unresolved risks, and any source path studied. Agents must not revert edits made by other agents. Future agents should append decisions to this file or a dated successor rather than replacing history.

## MCreator Source Anchors

The official source study used MCreator commit `5902cab041e53839eaf805d4a20392933f43950d` and compared behavior with local MCreator `2026.2.27711`. The local binary does not declare an exact source commit.

- Workspace: `MCreatorApplication.java`, `WorkspaceSelector.java`, `NewWorkspaceDialog.java`, `AbstractWorkspacePanel.java`, `NeoForgeWorkspacePanel.java`, `Workspace.java`, and `WorkspaceGeneratorSetup.java`.
- Elements: `WorkspacePanel.java`, `ModTypeDropdown.java`, `NewModElementDialog.java`, `ModElementType.java`, `ModElementTypeLoader.java`, and `ModElementGUI.java`.
- Blockly: `ProcedureGUI.java`, `BlocklyPanel.java`, `BlocklyJavascriptBridge.java`, `mcreator_blockly.js`, `toolbox_procedure.xml`, `BlocklyLoader.java`, `DynamicBlockLoader.java`, `BlocklyToProcedure.java`, and `BlocklyBlockCodeGenerator.java`.
- Runtime: `RunClientAction.java`, `GradleConsole.java`, `GradleUtils.java`, `Generator.java`, generator `generator.yaml`, and the NeoForge `workspacebase/build.gradle`.

Patterns to preserve are a file-backed workspace, supported-element filtering, registry-name preview, type-specific editors, real Blockly connections, visible procedure dependencies, managed Java, a single exclusive Gradle run, and integrated progress/error output. Axoli improves these with searchable element creation, stable block IDs, eventual CRDT graph sync, and an explicit saved snapshot before Run Client.

## Final Agent Handoff

### Frontend and workflow agent

- Replaced `index.html`, `styles.css`, and `src/app.js`; added focused modules under `src/frontend/` for Blockly, icons, project generation, persistence, storage, and texture editing.
- Vendored the Apache-2.0 Google Blockly browser runtime under `vendor/blockly/` and included its license.
- Added the workspace selector, native location flow, recent projects, compact element overview, eleven element types, real Blockly toolbox/flyout/connections, workspace variables, integrated run console, and continuous pointer-drag pixel painting.
- Verification: JavaScript syntax checks and `node scripts/build-dist.mjs` passed. Browser QA passed at 1024x700 and 1440x900; `.blocklySvg`, the flyout, six draggable flow blocks, variable creation, and zero browser warnings/errors were confirmed.

### Native runtime agent

- Split the Tauri backend into `src-tauri/src/main.rs`, `runner.rs`, and `workspace.rs`.
- Added native workspace create/open/save commands with atomic `.axoli/workspace.json` persistence and path/symlink/traversal validation.
- Replaced the run pipeline with fixed Minecraft 1.21.1, NeoForge 21.1.232, ModDevGradle 2.0.141, Gradle 9.6.1, Java 21 preference, duplicate-run protection, hidden process launch, persistent logs, structured status, and client-readiness detection.
- Root cause remembered: the failing workspace selected Amazon Corretto Java 8 (`jdk1.8.0_482`) and produced `The system cannot find the path specified.` Java candidates are now version-checked and Java 8 is rejected.
- Verification: `cargo fmt --check`, `cargo check`, `cargo clippy --all-targets -- -D warnings`, `cargo build`, Gradle wrapper startup, and all 16 Rust tests passed.

### Remaining acceptance risk

The runner project and Java/Gradle launch chain are covered, and the earlier NeoForge smoke fixture reached a visible Minecraft 1.21.1 dev client. This rework still needs one user-level Run Client click from the packaged Tauri executable to prove the complete webview-command-to-window path for a newly created workspace. Do not report that click path as complete until `.axoli/run-status.json` reaches `client_ready` in the packaged app.

## Integration Handoff 2026-07-19

### Run Client root cause and fix

- Observed user failure: NeoForge launched, then rejected `src/main/resources/META-INF/neoforge.mods.toml` because the file contained literal `${mod_id}` placeholders. Gradle exited successfully despite the in-game mod-loading crash.
- `src/frontend/project-builder.js` and `src-tauri/src/workspace.rs` now emit concrete TOML and pack format 34 for Minecraft 1.21.1. Native normalization replaces older placeholder manifests.
- `src-tauri/src/runner.rs` now overrides a successful Gradle exit when Minecraft crash markers are present. On Windows it waits for a real Minecraft window and rejects the NeoForge loading splash as readiness.
- Real QA proof: `.axoli-e2e-test` opened `Minecraft NeoForge* 1.21.1`, loaded `axoli_smoke`, used Java 21, and set `DevPlayer`. The QA process tree was closed after readiness.

### Editor rework

- `src/frontend/gui-editor.js` and `gui-editor.css` provide a 320 x 180 GUI/overlay canvas with text, image, button, slot, progress, and rectangle components; layer visibility/locking/reorder; multiselect; drag; eight resize handles; snap/grid/zoom; and a property inspector.
- `src/frontend/image-import.js` validates PNG/JPEG/WebP input and stores normalized PNG assets. `project-builder.js` writes imported GUI images into the generated NeoForge resource tree.
- `src/frontend/blockly-editor.js` and `procedure-catalog.js` provide real compact Blockly blocks, ranked search, typed procedure calls, local/workspace variables, dependency analysis, and 15 global triggers. All 13 event-backed trigger classes were checked inside the installed NeoForge 21.1.232 universal jar.
- Workspace variable creation now supports number, logic, string, item stack, entity, block state, direction, and vector; generated Java uses compile-safe Minecraft defaults.

### Collaboration

- Yjs is the selected v1 CRDT. `src/frontend/collaboration.js` keeps workspace/editor documents separate from Awareness presence and implements batching, replay, snapshots, and reconnect.
- `src-tauri/src/collaboration.rs` hosts token-authenticated, room-isolated WebSocket sessions with secure random invites, limits, replay versions, revocation, and local/LAN scopes.
- Local/LAN invites are trusted-network `ws://` only. External internet collaboration still requires a compatible hosted `wss://` relay and durable storage. Larger binary asset storage remains an owner decision.

### Verification and files

- Frontend: 8/8 Node tests pass, including Yjs convergence, procedure search/dependencies, concrete TOML, event-subscriber generation, pack format, and Minecraft variable code generation.
- Native: 26/26 Rust tests pass after adding a real two-client WebSocket exchange. `cargo fmt`, strict Clippy, and the real NeoForge client smoke run pass.
- Visual packaged QA confirmed the workspace selector, element chooser, professional collaboration modal, GUI/overlay component creation, drag, resize, inspector, compact Blockly canvas, trigger selection, ranked search, and variable workflow.
- Production uses Rollup with inlined dynamic Yjs imports. Keep `dist/src/gui-editor.css` beside the bundled `dist/src/app.js`.

This handoff supersedes the earlier remaining-risk note for the Minecraft runtime chain. The final release executable still needs to be rebuilt from this exact source state and launched after packaging on every future task.

## Cloud Collaboration Production Handoff 2026-07-19

- Deployed `services/collaboration-worker/` as Worker `axoli-collaboration` version `78e7cc71-eef8-4d4f-912c-45866b924612` on `collab.axolicreator.fyi`.
- Cloudflare bindings are the `CollaborationRoom` Durable Object and R2 Standard buckets `axoli-collaboration-temp` plus `axoli-collaboration-temp-preview`.
- The service is custom-domain-only. The account-level `axoli-creator.workers.dev` name exists only because Cloudflare requires one-time Workers onboarding; `workers_dev` is disabled in `wrangler.jsonc`.
- Production QA passed `/health`, authenticated room creation, encrypted snapshot storage, editor replay, owner/editor disconnect, offline edits, reconnect, and convergence.
- Local regression QA passed 10 frontend tests, 3 Worker tests, 26 Rust tests, and the frontend distribution build.
- DNS is delegated to `colette.ns.cloudflare.com` and `garret.ns.cloudflare.com`. Cloudflare automatically owns the `collab` DNS record and certificate through the Worker custom domain.
- The temporary Wrangler OAuth login was revoked after deployment and the local credential file was removed. A future deployment requires a fresh `wrangler login`.
- Preserve the storage contract: local workspace files are authoritative; Cloudflare holds only encrypted store-and-forward state, compacted on snapshots and removed on owner deletion or after 30 inactive days.

## Collaboration identity and procedure runtime repair 2026-07-19

- Never synchronize workspace element/resource/variable arrays with concurrent delete-and-reinsert operations. `collaboration.js` stores object arrays with stable `id` values as identity-keyed Yjs collections and keeps ordering separately.
- `workspace-persistence.js` is the local recovery boundary: it removes repeated identities before load/save/share. The damaged Swords manifest was backed up and reduced from 10,752 repeated entries to its three genuine IDs.
- GUI/effect procedure references are Blockly dropdown fields. Legacy text shadows migrate into fields and missing references stay visible instead of silently changing.
- `project-builder.js` now emits executable right-click/block-break handlers, sneaking checks, menu open/close, vanilla effects, generated menu/screen classes, and registration code.
- Proof for this change: 18 frontend tests, 27 native tests, production frontend build, and a real `compileJava` of the generated Swords NeoForge 21.1.232 project all pass.

## Concurrent edits and Stop Client 2026-07-19

- Identity collection reconciliation must be upsert-only for routine full workspace saves. Absence can mean network latency, so deletion is exclusively `deleteWorkspaceCollectionItem` from an explicit user action.
- The regression test creates different elements on two disconnected peers, exchanges their Yjs updates, and requires both IDs to survive; it then verifies explicit deletion still converges.
- Active Minecraft runs use `stop_minecraft_client`. The backend writes a stop request, kills the whole process tree, waits for exit, clears locks/readiness state, and lets the monitor preserve a final `stopped` status.
- The frontend exposes the same Run/Stop control in the main toolbar, Build menu, and run console.

## Revision-aware collaboration repair 2026-07-19

- The remaining rollback bug was caused by a remote render landing inside Blockly's 300 ms autosave window and by nested Y.Map fields resolving independently.
- Before applying remote state, flush the active editor. Blockly saves now detect unchanged serialization so remote renders do not create fake revisions.
- Each identity record is stored atomically as JSON inside its Yjs identity map and carries `_collaborationRevision: { clock, actor }`. The app observes remote clocks and advances its logical clock before every causal local edit.
- Whole records are selected by revision. Equal concurrent clocks use actor ID as a deterministic tie-break. Explicit deletion uses revisioned `_collaborationTombstones`.
- When the local active record wins, keep its object reference and editor mount alive; do not bounce the user through a remote re-render.

## Local camera and awareness presence overhaul 2026-07-19

- Blockly viewport scale/scroll is device-local state keyed by workspace and procedure. Capture it before disposal and restore it after injection; never serialize it into Yjs or a procedure record.
- Cursor/presence belongs exclusively in Yjs Awareness. The procedure cursor uses Blockly workspace coordinates so it tracks the same blocks through different local cameras. Pixel presence uses texture-cell coordinates and includes tool/color.
- Awareness rendering must remain incremental. Update the presence strip, participant rows, Blockly overlay, and pixel overlay directly; never call the application-wide `render()` for cursor movement.
- Cursor publishing is capped to about 30 Hz, while press/click/clear transitions bypass the queue. Changing editor clears the old cursor atomically with the new editor location.
- Previously shared rooms auto-rejoin from workspace collaboration metadata, with a local registry fallback. This supports both owner and editor reopening the same known encrypted room; unknown rooms are intentionally not discoverable without a capability.
- Shared snapshot hashing prevents run polling and local-only metadata changes from causing Yjs reconciliation.
- Procedure coverage now includes six templates, four additional NeoForge 1.21.1 triggers, seven new catalog blocks, typed manual procedure returns/calls, and broad executable Java generation. The dedicated `tests/fixtures/procedure-coverage.workspace.json` project must keep passing real NeoForge `compileJava`.

## macOS export signing repair 2026-07-19

- The native Apple Silicon Tauri build succeeds on `macos-14`; the first portable packaging run failed only during ad-hoc signing because Temurin preserves `lib/server/classes.jsa` as read-only.
- `scripts/export-macos.sh` must normalize write permission on the staged `.app` copy after embedding Java and before `codesign`. Never change permissions inside the source JDK supplied by the runner.
- Do not use `codesign --deep` when signing the outer app. It interprets dotted Temurin legal-module directories as malformed nested bundles. Sign the outer app envelope, preserve the JDK's existing nested signatures, then run strict deep verification.
- Embed the macOS JDK at `Contents/Resources/jdk`, not under `Contents/MacOS`. Anything beneath `Contents/MacOS` can be interpreted as app code; executable-marked JDK documentation then breaks strict verification. Windows continues to discover `jdk` beside the EXE.
- With `set -o pipefail`, never pipe a large `unzip -Z1` listing into `grep -q`: early grep success gives unzip SIGPIPE and falsely fails the export. Materialize the listing once, then run exact content checks against the file.
- The `.app` display name and its internal Tauri executable name can differ. Archive QA should require one direct file beneath `Contents/MacOS`, while keeping the bundle and embedded-JDK paths exact.
- Final proof: GitHub Actions run `29705252962` succeeded on native Apple Silicon, artifact `8447719763` downloaded and matched GitHub's outer digest, and `Axoli Creator 0.3.0 macOS arm64.zip` has SHA-256 `73D52D752D5C24B410C86F0F4CEF1BCB4BCC750ED3CAC9120C656AA24537495D`. Local inspection found 557 entries, the native executable, embedded Java, and no development-only paths.
