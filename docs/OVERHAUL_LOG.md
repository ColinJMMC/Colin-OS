# Complete-overhaul log

Dit bestand is append-only teamgeheugen. Voeg nieuwe entries onderaan toe. Bestaande entries worden niet herschreven; correcties komen als nieuwe entry met verwijzing naar de eerdere entry.

## Entry 2026-07-11 — MCreator-patroonstudie en agentgeheugen

- Datum: `2026-07-11`
- Agent: `product-knowledge-documentation`
- Disciplines: `MCREATOR-PORT`, `DOCS`, `ARCHITECTURE`, `WORKFLOW`, `CODEGEN`, `QA`, `DEVOPS`, `A11Y-DEBUG`, `SECURITY`
- Wijziging: `docs/MCREATOR_STUDY.md` toegevoegd met concrete patronen voor `BlocklyPanel`, `BlocklyEditorToolbar`, `BlocklyEditorType`, `ProcedureGUI`, `BlocklyToCode`, `RunClientAction` en `GradleErrorDecoder`. De mapping naar Axoli-modules, overnamegrenzen, run-contract, complete-overhaul checklist en vervolgvolgorde zijn vastgelegd. `.agents/README.md` uitgebreid met rollen, handoff-regels, append-only geheugenbeleid, bron-SHA-regels en bestandsconventies. `docs/README.md` verwijst naar de nieuwe kennislaag en log.
- Reden: Agents moeten onafhankelijk kunnen voortbouwen op dezelfde bronstudie en exact kunnen terugvinden wat onderzocht, besloten, geverifieerd en nog open is. De echte Minecraft-dev-client moet als pipeline worden behandeld; een mock of alleen geslaagde Gradle-start is onvoldoende.
- Bronbasis: MCreator `master`, gecontroleerd via GitHub Git-object API op concrete blob-SHA's die in `docs/MCREATOR_STUDY.md` staan. De studie vertaalt gedrag en architectuur, geen broncode.
- Verificatie: zeven gevraagde bronbestanden gevonden en gelezen; ontbrekende paden voor `RunClientAction` en `GradleErrorDecoder` gecorrigeerd naar `ui/action/impl/gradle` en `gradle`. Lokale Markdown-bestanden gecontroleerd als UTF-8. Geen bestanden buiten `.agents/` en `docs/` gewijzigd.
- Open: exacte v1 Minecraft/NeoForge-versie, volledige Blockly-API-dekking, assetopslag, CRDT-keuze, licentiemodel en veilige dev-profielstrategie blijven productbeslissingen. De checklist is nog niet afgevinkt als implementatiebewijs.
- Vervolg: laat `run-devops` eerst een echte `runClient`-readiness-test leveren; daarna `blockly-codegen`, `graphics-editor`, `qa-debug` en `collaboration-crdt` in die volgorde laten aansluiten. Elke agent voegt een nieuwe entry toe met eigen verificatie.

## Entry-template

Gebruik voor volgende entries exact deze velden:

- Datum:
- Agent:
- Disciplines:
- Wijziging:
- Reden:
- Bronbasis:
- Verificatie:
- Open:
- Vervolg:

## Entry 2026-07-11 — Runtime-accountintegratie en studio-visuals

- Datum: `2026-07-11`
- Agent: `coordinator` met `run-devops` en `graphics-editor`
- Disciplines: `DEVOPS`, `MCREATOR-PORT`, `GRAPHICS`, `WORKFLOW`, `A11Y-DEBUG`, `QA`
- Wijziging: De native Tauri-runner accepteert nu het door de frontend gekozen offline dev-profiel met accountnaam, UUID en modus, zet `AXOLI_TEST_USERNAME`, `AXOLI_TEST_UUID` en JVM-geheugen door naar Gradle, en geeft de client expliciete `--username`/`--uuid` launch arguments. De nieuwe `read_run_state`-command leest status en log terug naar de Run-view. De frontend pollt `.axoli/run-status.json` en `.axoli/run.log`, toont PID en dev-account, en bewaart de runstatus. De Axoli Studio stylesheet is herwerkt naar een donkere, contrastrijke editoromgeving met vaste toolbox/canvas/inspector-hierarchie, pink action accent, GUI-selectiefeedback en responsive states.
- Reden: MCreator behandelt `runClient` als een generate -> prepare -> launch -> observe pipeline. Axoli had eerder wel projectgeneratie maar koppelde het testaccount niet echt aan de launch en toonde native uitvoer niet terug in de app. De visuele laag moest de nieuwe procedure- en GUI-workflows scanbaar maken.
- Bronbasis: MCreator `RunClientAction`, `GradleErrorDecoder`, `BlocklyPanel` en `BlocklyEditorToolbar`, vastgelegd in `docs/MCREATOR_STUDY.md`.
- Verificatie: `cargo fmt --check`, `cargo check --manifest-path src-tauri/Cargo.toml` en `cargo build --release --manifest-path src-tauri/Cargo.toml` geslaagd. Frontend-syntax en frontend-build waren eerder door de UI-agent geslaagd; lokale end-to-end Minecraft-launch blijft afhankelijk van een werkelijk ingevulde workspace en Gradle dependency-downloads.
- Open: Native logs zijn via polling beschikbaar, maar een echte client-ready detectie kan nog specifieker worden gemaakt op basis van de NeoForge-logregel en de gekozen loader-versie. Online account mode blijft bewust credentialloos en is geen login-integratie.
- Vervolg: Start vanuit een nieuwe workspace met de MCreator Java 21 JDK, druk `Run MC`, controleer `.axoli/run-status.json` en voeg de eerste echte client-ready logmatch toe aan `RunDiagnostics`.

## Entry 2026-07-11 — Echte NeoForge dev-client smoke-test

- Datum: `2026-07-11`
- Agent: `coordinator` met `run-devops`
- Disciplines: `DEVOPS`, `MCREATOR-PORT`, `QA`, `SECURITY`
- Wijziging: Een genegeerde lokale NeoForge smoke-fixture is opgebouwd met ModDevGradle 2.0.141, NeoForge 21.1.232 en Minecraft 1.21.1. De run gebruikt Java 21 uit MCreator 2026.2, `-Xms1024M -Xmx2048M`, `AXOLI_TEST_USERNAME=DevPlayer` en UUID `8667ba71-b85a-4004-afb4-3e7c7b8c3d16`. De native runtime schrijft nu een aparte `client_ready` status zodra de log zowel de dev-user als NeoForge-modloading bevat.
- Reden: De eerdere build- en Gradle-checks waren onvoldoende bewijs voor het gevraagde einddoel. De smoke-test moest laten zien dat Minecraft werkelijk opent, de mod wordt ontdekt, het dev-account wordt gebruikt en een wereld kan laden.
- Bronbasis: De lokale MCreator NeoForge 1.21.1 workspacebase en officiële ModDevGradle run-DSL; dezelfde `client()`/`gameDirectory`/`programArgument`-keten wordt door Axoli gegenereerd.
- Verificatie: `gradlew.bat --no-daemon tasks` en `gradlew.bat --no-daemon runClient --stacktrace` eindigden met `BUILD SUCCESSFUL`. `latest.log` toont `Axoli Smoke Test 1.0`, `NeoForge mod loading`, `Setting user: DevPlayer`, de opgegeven UUID, geïntegreerde serverstart, `DevPlayer joined the game` en wereldopslag. De Minecraft-window had titel `Minecraft NeoForge* 1.21.1` en is daarna netjes gesloten.
- Open: De smoke-fixture bewijst de NeoForge-runnerketen en het accountcontract; een volledige Run-knop-end-to-end vanuit de Tauri-webview blijft een aparte UI-automatiseringscontrole. De native code voor status, logpolling, accountvelden en hidden process is wel gecompileerd en getest met `cargo check`, `cargo test` en release-build.
- Vervolg: Laat de volgende agent een Tauri-integratietest toevoegen die een gegenereerde projectpayload aan `run_minecraft_client` voert en `client_ready` uit `read_run_state` verifieert zonder een online account of credentials.
