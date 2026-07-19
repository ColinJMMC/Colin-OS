# Axoli Creator architectuur

Axoli Creator is een lokale desktopapp met een Tauri-shell, een webfrontend en een gegenereerde NeoForge-projectlaag.

## Lagen

- `src/app.js`: workspace-state, editorintegratie, navigatie, collaboration-UI en run-flow.
- `src/frontend/blockly-editor.js` en `procedure-catalog.js`: Blockly, zoekfunctie, triggers, variabelen en dependency-analyse.
- `src/frontend/gui-editor.js`: GUI/overlay-canvas, image assets, lagen, drag/resize en inspector.
- `src/frontend/collaboration.js`: Yjs-documenten, Awareness-presence, batching en reconnect.
- `src/frontend/project-builder.js`: deterministische NeoForge-projectgeneratie.
- `styles.css`: visuele taal, layout en responsive editor-states.
- `src-tauri/src/workspace.rs`: native workspace-persistentie en veilige projectnormalisatie.
- `src-tauri/src/runner.rs`: Java/Gradle-selectie, verborgen processtart, logging, readiness en crashdiagnose.
- `src-tauri/src/collaboration.rs`: token-authenticated WebSocket relay voor lokale/LAN-sessies.
- `assets/gradle-wrapper`: wrapper-assets die in een gegenereerd project worden gekopieerd.
- `docs/`: gebruikers- en ontwikkelaarsdocumentatie.
- `.agents/`: taakgerichte instructies voor parallelle agents.

## Workspace-document

De workspace wordt lokaal opgeslagen met projectmetadata, elementtypes, variabelen, testomgeving, GUI-layouts en proceduredata. Voor live samenwerking spiegelt Yjs gedeelde workspace- en editorstate; machine-lokale paden, geheugen, dev-user en runstatus blijven lokaal. Awareness bewaart presence en cursors apart van persistente data.

Blockly-camera's zijn lokale editorstate, gecachet per workspace/procedure en nooit opgenomen in Yjs. Awareness verstuurt maximaal ongeveer 30 cursorupdates per seconde en bevat alleen editorlocatie, werkruimtecoordinaten, gesture-state en voor pixel-art de tool/kleur. Presence-updates patchen alleen de cursorlagen, locatiebalk en deelnemerslijst; ze reconstrueren de editors niet. Bekende room-capabilities worden lokaal per workspace onthouden, zodat beide kanten na heropenen automatisch dezelfde encrypted room hervatten.

Normale workspace-saves vergelijken eerst een canonieke gedeelde snapshot. Als alleen runstatus, geheugen of andere lokale metadata veranderde, wordt geen Yjs-reconcile uitgevoerd. Dit voorkomt netwerk- en renderwerk tijdens run polling.

De workspace-locatie wordt uitsluitend via de native Tauri-command `choose_workspace_folder` gekozen. Op Windows opent Rust de Shell-folderdialoog (`SHBrowseForFolderW`) en geeft een bestaand absoluut pad terug. De frontend normaliseert alleen slashes voor opslag; drive letters, UNC-paden en de absolute betekenis blijven behouden. Een webdirectory-input of upload-flow is geen onderdeel van de workspace-lifecycle.

De Tauri-frontend gebruikt `window.__TAURI__.core.invoke("choose_workspace_folder")`. Als de bridge ontbreekt, toont de setup-view een fout die de gebruiker naar de standalone `.exe` terugstuurt. Dit beschermt tegen per ongeluk openen als gewone website.

## Run-flow

1. De gebruiker maakt een workspace met naam, mod-id, Java-package, absolute workspace-locatie, dev-accountnaam en geheugenlimiet. Minecraft/NeoForge blijven de vaste ondersteunde Axoli-target.
2. Axoli genereert een Gradle-project met mod metadata, Java-planbestanden, assets en wrapper.
3. De native Tauri-command schrijft de bestanden naar de gekozen projectmap.
4. De wrapper start `runClient` met de ingestelde geheugenlimiet en game directory.
5. Procesuitvoer komt terug in de Run-view; Windows krijgt geen extra zichtbaar consolevenster.

## Ontwerpgrenzen

Editors blijven per elementtype gescheiden. Een item opent dus geen GUI- of procedure-editor. Codegeneratie moet deterministisch blijven, zodat agents dezelfde workspace veilig kunnen inspecteren en aanpassen.
