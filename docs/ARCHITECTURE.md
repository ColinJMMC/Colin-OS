# Axoli Creator architectuur

Axoli Creator is een lokale desktopapp met een Tauri-shell, een webfrontend en een gegenereerde NeoForge-projectlaag.

## Lagen

- `src/app.js`: workspace-state, editors, procedure/GUI/overlay-interactie, projectgeneratie en run-flow.
- `styles.css`: visuele taal, layout en responsive editor-states.
- `src-tauri/src/main.rs`: native commands, projectbestanden schrijven en verborgen processtart op Windows.
- `assets/gradle-wrapper`: wrapper-assets die in een gegenereerd project worden gekopieerd.
- `docs/`: gebruikers- en ontwikkelaarsdocumentatie.
- `.agents/`: taakgerichte instructies voor parallelle agents.

## Workspace-document

De workspace wordt lokaal opgeslagen met projectmetadata, elementtypes, variabelen, testomgeving, GUI-layouts en proceduredata. JSON-export is de overdraagbare grens voor samenwerking en toekomstige CRDT-sync.

## Run-flow

1. De gebruiker maakt een workspace met loader, Minecraft- en NeoForge-versie.
2. Axoli genereert een Gradle-project met mod metadata, Java-planbestanden, assets en wrapper.
3. De native Tauri-command schrijft de bestanden naar de gekozen projectmap.
4. De wrapper start `runClient` met de ingestelde geheugenlimiet en game directory.
5. Procesuitvoer komt terug in de Run-view; Windows krijgt geen extra zichtbaar consolevenster.

## Ontwerpgrenzen

Editors blijven per elementtype gescheiden. Een item opent dus geen GUI- of procedure-editor. Codegeneratie moet deterministisch blijven, zodat agents dezelfde workspace veilig kunnen inspecteren en aanpassen.
