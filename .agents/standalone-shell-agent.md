# Standalone shell handoff

Datum: 2026-07-12
Rol: architecture-workflow / devops
Discipline-tags: `[ARCHITECTURE] [WORKFLOW] [DEVOPS] [SECURITY] [A11Y-DEBUG]`

## Besluit

Workspace-locaties worden via een native Tauri-command gekozen. De webfrontend gebruikt geen directory upload-input. Op Windows gebruikt Rust de Shell-folderdialoog en retourneert een bestaand absoluut pad; de frontend past alleen slash-normalisatie toe.

## Contract

`window.__TAURI__.core.invoke("choose_workspace_folder")` retourneert `string | null`.

- `null`: gebruiker annuleerde de dialoog.
- `string`: bestaand absoluut Windows-pad.
- reject: native dialoog of padvalidatie faalde; de setup-view toont dit in-app.

De Tauri-config moet `withGlobalTauri: true` behouden. De standalone `.exe` is de ondersteunde runtime; een gewone `index.html` openen levert bewust geen native picker op.

## Verificatie

`windows-sys 0.61.2`, `cargo check`, `cargo test` (7 tests), `cargo fmt --check` en `node --check src/app.js` zijn gecontroleerd op 2026-07-12.

## Vervolg

Voer een handmatige release-QA uit op Windows en controleer een absolute padkeuze, annuleren, onbereikbare mapfout en daadwerkelijk schrijven van `axoli.workspace.json` in de gekozen map.
