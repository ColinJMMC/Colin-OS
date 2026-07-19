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

## Entry 2026-07-12 — Bridge-reproductie en vaste runtime-target

- Datum: `2026-07-12`
- Agent: `run-devops` met `coordinator`
- Disciplines: `WORKFLOW`, `QA`, `MC-INFO`, `ARCHITECTURE`, `DEVOPS`, `A11Y-DEBUG`
- Wijziging: De geopende app is gereproduceerd met de opgeslagen melding `Desktop runner not connected`. Dat bleek een frontend/Tauri-bridgeprobleem: de webview kreeg geen globale `window.__TAURI__`-injectie. `src-tauri/tauri.conf.json` is daarom door de gedeelde runtime-debug wijziging voorzien van `app.withGlobalTauri = true`. De native runner normaliseert vóór launch de gegenereerde Gradle-workspace naar de bewezen vaste v1-target Minecraft `1.21.1` + NeoForge `21.1.232`, ongeacht oude versionvelden in de payload. De normalisatie schrijft `build.gradle`, `gradle.properties` en `neoforge.mods.toml`; de gekozen accountmodus/UUID blijven credentialloos en vast, zodat alleen dev-accountnaam en geheugen configureerbaar zijn. `run-status.json` vermeldt nu ook de vaste Minecraft-/NeoForge-target.
- Reden: De eerdere fout gebeurde vóór `run_minecraft_client`, waardoor native logdiagnose niet kon helpen. Daarnaast kon een oude workspaceconfiguratie de verkeerde NeoForge-versie starten. De nieuwe volgorde maakt bridgefout, workspacefout en Gradle/Minecraft-fout afzonderlijk zichtbaar.
- Bronbasis: De lokale MCreator 2026.2 NeoForge 1.21.1 workspacebase en de eerder uitgevoerde echte `runClient` smoke-test met NeoForge 21.1.232. De run-flow volgt het MCreator-patroon generate -> prepare -> launch -> observe.
- Verificatie: De actuele `tauri.conf.json` bevat `withGlobalTauri: true`. `cargo check --manifest-path src-tauri/Cargo.toml` slaagt na de native wijziging. De bestaande echte smoke-test blijft de baseline: `BUILD SUCCESSFUL`, NeoForge-mod geladen, dev-user ingesteld en wereld opgeslagen. Nieuwe runs schrijven de vaste target, aangevraagde target, Java, geheugen, accountnaam, PID en volledige Gradle-output naar `.axoli/run-status.json` en `.axoli/run.log`.
- Open: Een volledige klik-vanuit-de-Tauri-webview op de geopende gebruikersworkspace moet nog één keer worden uitgevoerd nadat de gebruiker de nieuwe executable heeft gestart; de bridge-injectie was de eerste blokkade. De UI-scope voor Blockly, workspaces en pixel painting valt buiten deze native taak.
- Vervolg: Laat QA een echte Run-knop-run uitvoeren en controleer eerst de bridgefallback, daarna `client_ready`, en tenslotte de Minecraft-window met de dev-user.

## Entry 2026-07-12 - Workspace launcher, Blockly canvas en brush input

- Datum: `2026-07-12`
- Agent: `coordinator` met `product-knowledge-documentation`
- Disciplines: `WORKFLOW`, `GRAPHICS`, `MCREATOR-PORT`, `ASSETS`, `QA`, `A11Y-DEBUG`, `DEVOPS`
- Wijziging: De startflow is herbouwd naar een recente-workspace launcher met New, Open, Import en Delete. Workspace-records worden apart bewaard van de actieve editorstate, oude single-workspace data wordt gemigreerd en een workspace-map kan als absolute locatie worden opgeslagen. De setup toont alleen workspace-identiteit, Java-package, workspace-map, dev-accountnaam en geheugen; Minecraft/NeoForge, UUID, accountmodus, testfolder en loader zijn vaste Axoli-runtimekeuzes. De procedure-editor gebruikt nu een MCreator-geinspireerde category rail, block palette, connected event-flow canvas en inspector. Pixel painting gebruikt pointer capture, pointermove en een stroke-commit bij pointerup zodat ingedrukt slepen blijft schilderen zonder per cel de editor opnieuw op te bouwen. De Tauri-global bridge staat aan en de release-map bevat alleen de app-EXE, icoon en korte README; installers staan apart.
- Reden: De oude app opende altijd dezelfde lokale workspace, gaf te veel versie/run-keuzes, viel in `Desktop runner not connected` en verloor brush strokes door DOM-rerenders tijdens pointerenter. De nieuwe flow volgt MCreator's selector/recent-entry-patroon en houdt de editorcontracten lokaal begrijpelijk.
- Bronbasis: `.agents/mcreator-rework-study-2026-07-12.md`, de officiele MCreator workspace-selector/panel- en Blockly-bronpaden, plus `src-tauri/tauri.conf.json` en de bewezen NeoForge smoke-test.
- Verificatie: `node --check src/app.js`, frontend build, `cargo fmt --check`, `cargo check`, `cargo test` (6/6) en release-build geslaagd. De nieuwe release-EXE is gestart zonder zichtbaar terminalvenster. De echte NeoForge smoke-test blijft de runtime-baseline; een interactieve klik-run vanuit de nieuwe EXE moet nog door QA worden bevestigd.
- Open: Native folder picker kan op sommige WebView2-versies alleen een pad uit de gekozen directory teruggeven; de setup ondersteunt daarom ook handmatig typen. Assetopslag, Blockly-API-dekking, CRDT-keuze en licentie blijven open productvragen.
- Vervolg: Start de nieuwe EXE, open een recente workspace, maak een tweede workspace op een andere map, druk Run MC en controleer `client_ready` plus `.axoli/run.log`.
## 2026-07-12 - Native workspace folder picker

- **Discipline:** `[ARCHITECTURE] [WORKFLOW] [DEVOPS] [SECURITY] [A11Y-DEBUG]`
- **Probleem:** de workspacekeuze gebruikte een HTML-directory-input. Windows behandelde dit als een browser-uploadflow en geselecteerde absolute paden waren niet betrouwbaar.
- **Gewijzigd:** `src-tauri/src/main.rs` heeft de Tauri-command `choose_workspace_folder`. Op Windows gebruikt die `windows-sys` en `SHBrowseForFolderW`/`SHGetPathFromIDListW`, valideert een bestaand absoluut pad en geeft annuleren als `None` terug. `index.html` bevat geen workspace-directory-input meer. `src/app.js` gebruikt uitsluitend `window.__TAURI__.core.invoke("choose_workspace_folder")` en normaliseert alleen slashes.
- **Waarom:** de workspace-lifecycle hoort bij de standalone desktop-shell, niet bij webplatform file APIs. De bestaande JSON-import blijft los en accepteert alleen projectbestanden.
- **Gecontroleerd:** `cargo fmt --check`, `cargo check`, `cargo test` (`7 passed`) en `node --check src/app.js` slagen. `windows-sys 0.61.2` was lokaal beschikbaar; er was geen netwerkblokkade.
- **Open:** interactieve Windows-folderdialogue kan niet betrouwbaar headless worden getest. De resterende QA-stap is handmatig op de release-`.exe`: New workspace -> Browse -> selecteer map -> controleer dat het absolute pad zichtbaar blijft en dat Create workspace daarin schrijft.

## 2026-07-12 - Java selection, compact element studio and standalone shell

- **Disciplines:** `[WORKFLOW] [GRAPHICS] [MCREATOR-PORT] [QA] [ARCHITECTURE] [DEVOPS]`
- **Run fix:** the runner no longer accepts inherited Java 8 just because `bin/java.exe` exists. It validates the Java major version, prefers the exact Java 21 runtime bundled with MCreator 2026.1, and uses newer compatible Java only as fallback. Rejected candidates are written to the run log.
- **Editor rework:** the model overview now has an MCreator-inspired category rail, search, add palette and compact tiles for items, blocks, entities, GUIs, overlays, procedures, advancements, effects, particles, recipes and projectiles. Procedures use a category palette, compact connected blocks, inline inputs, zoom controls and an inspector instead of oversized cards.
- **Standalone flow:** workspace folder selection is native through Tauri, not a browser upload control. The release folder contains the app executable, icon and README; installers remain separate. The generated `frontend-preview.png` is only a local preview artifact and is not part of the release.
- **Verification:** `node --check src/app.js`, frontend build, `cargo fmt --check`, `cargo check`, `cargo test` (`8 passed`) and the release build pass. A repeated external Gradle/userdev run timed out while preparing its dependency cache before producing a fresh client log; the previously completed NeoForge smoke test remains the runtime baseline. The app now reports the selected Java and full Gradle output rather than a generic blocked state.
- **Open:** the remaining acceptance check is a manual Run MC click from the newly built EXE, followed by checking `client_ready` and the Minecraft window. Asset storage, Blockly API coverage, CRDT choice and licensing remain product decisions.

## 2026-07-19 - Clean-room full product replacement

- **Disciplines:** `[GRAPHICS] [WORKFLOW] [MCREATOR-PORT] [ARCHITECTURE] [MC-INFO] [CODEGEN] [DEVOPS] [QA] [SECURITY]`
- **Changed:** the previous frontend and monolithic native backend were replaced. The new Tauri app opens with a recent-workspace selector, creates projects with only name/location/dev username/memory, fixes the target to Minecraft 1.21.1 plus NeoForge 21.1.232, separates element types, uses the real Google Blockly runtime, persists variables and procedure serialization in the workspace, supports continuous pixel-brush strokes, and embeds Run Client status and logs. The native backend now owns atomic workspace files, path validation, exact Java-version selection, Gradle 9.6.1, duplicate-run locking, hidden process launch, readiness detection, and useful diagnostics.
- **Source boundary:** official MCreator source at commit `5902cab041e53839eaf805d4a20392933f43950d` was studied for behavior and workflow. MCreator code and branded assets were not copied because MCreator is GPL-3.0 with Section 7 exceptions and Axoli's license is still an owner decision. Google Blockly is used under Apache-2.0.
- **Verification:** frontend syntax and distribution build passed; browser QA passed at 1024x700 and 1440x900 with real Blockly flyout/draggable blocks, variable creation, and no warnings. Native format, check, clippy, release build prerequisites, Gradle wrapper startup, and all 16 Rust tests passed.
- **Open:** one Run Client click from the final packaged executable must still reach `client_ready` before the new complete click path is considered proven. Asset storage, final Blockly NeoForge coverage, Yjs versus Automerge, and licensing remain product choices.

## 2026-07-19 - Runtime repair, visual editors, procedures and live collaboration

- **Disciplines:** `[WORKFLOW] [GRAPHICS] [MCREATOR-PORT] [MC-INFO] [CODEGEN] [CRDT-SYNC] [SECURITY] [QA] [DEVOPS]`
- **Run repair:** concrete NeoForge TOML replaces unresolved Gradle placeholders, resource pack format is 34, Minecraft crash markers override Gradle exit code 0, and the loading splash is no longer a ready signal. A real Java 21 client run reached `Minecraft NeoForge* 1.21.1`, loaded the Axoli smoke mod, and used `DevPlayer`.
- **GUI/overlay:** a dedicated 320 x 180 editor now supports image import, six component types, layer controls, drag, multiselect, eight resize handles, grid snapping, zoom, and a detailed inspector. Imported PNG assets are written into the generated mod resources.
- **Procedures/variables:** Blockly now has compact connected blocks, ranked search, 15 global triggers, dependency metadata, workspace/local variables, typed procedure calls, and a broad NeoForge-oriented catalog. Event-backed triggers generate real NeoForge subscribers. Minecraft variable types and safe defaults were added.
- **Collaboration:** Yjs workspace/editor documents and Awareness presence now use a token-authenticated Rust WebSocket relay with room isolation, live replay, snapshots, reconnect, limits, invite rotation/revocation, participant UI, and local/LAN hosting.
- **Verification:** 8/8 frontend tests and 26/26 native tests pass, including Yjs convergence and a real two-client socket exchange. Strict Clippy, distribution build, packaged visual QA, NeoForge event-class audit, and real client startup pass.
- **Open:** external internet invites require a hosted WSS relay; relay persistence, larger binary asset storage, final Blockly action-code coverage, and Axoli licensing remain owner decisions.

## 2026-07-19 - Production encrypted collaboration

- **Disciplines:** `[CLOUD] [SECURITY] [CRDT-SYNC] [ASSETS] [ARCHITECTURE] [QA] [DEVOPS]`
- **Changed:** deployed the Cloudflare Worker, room-scoped Durable Object, and temporary R2 store-and-forward layer to `collab.axolicreator.fyi`. Axoli cloud invites use owner/editor capabilities plus a client-only AES-256-GCM room key. The app reconnects from local workspace metadata, syncs offline edits, and lets an owner permanently delete the temporary cloud room.
- **Lifecycle:** local workspaces remain authoritative. Cloudflare receives opaque encrypted frames and limited transport metadata. Snapshots compact old R2 updates, explicit deletion removes room state, and inactive rooms expire after 30 days.
- **Deployment:** Worker `axoli-collaboration`, version `78e7cc71-eef8-4d4f-912c-45866b924612`, custom-domain-only with `workers_dev` disabled. DNS uses Cloudflare nameservers `colette` and `garret`; TLS and the `collab` record are managed by the Worker custom domain.
- **Verification:** production health, protocol replay, encrypted owner/editor transfer, disconnect, offline edits, reconnect, and convergence all pass. Local checks pass with 10 frontend tests, 3 Worker tests, 26 Rust tests, and a fresh frontend build.
- **Security closeout:** the temporary Wrangler OAuth session was logged out and its local credential file removed after verification.
- **Open:** large binary assets still need content-addressed encrypted object transfer beyond the current 8 MiB Yjs-frame ceiling. Blockly NeoForge coverage and Axoli licensing remain owner decisions.

## 2026-07-19 - Collaboration identity repair and executable procedures

- **Disciplines:** `[CRDT-SYNC] [CODEGEN] [MC-INFO] [WORKFLOW] [QA] [DEVOPS]`
- **Collaboration:** workspace collections now synchronize through stable IDs instead of concurrent whole-array replacement. Existing duplicate manifests are normalized before saving, sharing, and applying remote state.
- **Procedures:** `RIGHT_CLICK_BLOCK` and `BLOCK_BREAK` flows now generate executable NeoForge event code. Sneaking checks, GUI open/close actions, and vanilla effect apply/remove actions are generated instead of comments.
- **Editor:** GUI and effect references are dropdowns populated from the workspace and the Minecraft effect registry. Legacy typed references migrate without data loss.
- **GUI runtime:** GUI elements generate registered menu and screen classes, allowing procedure actions to open a real server-backed screen.
- **Verification:** 18 frontend tests and 27 Rust tests pass. The repaired Swords workspace contains three unique elements, and its generated Minecraft 1.21.1 / NeoForge 21.1.232 project passes `compileJava`.

## 2026-07-19 - Concurrent creation convergence and Stop Client

- **Disciplines:** `[CRDT-SYNC] [WORKFLOW] [QA] [DEVOPS]`
- **Sync:** identity collections now distinguish an absent item from an intentional deletion. Regular saves only upsert known IDs, while Delete uses an explicit CRDT removal operation. Simultaneous additions from two peers therefore converge without either side being rolled back.
- **Run lifecycle:** active runs expose Stop Client in the toolbar, Build menu, and run console. The native command terminates the Gradle/Minecraft process tree, clears the run lock/readiness state, and reports `stopped` without opening a console window.
- **Verification:** 19 frontend tests and 28 Rust tests pass, including simultaneous different-element creation and deliberate run-stop state cleanup.

## 2026-07-19 - Revision-aware editor synchronization

- **Disciplines:** `[CRDT-SYNC] [WORKFLOW] [QA]`
- **Root cause:** remote updates could force a render inside Blockly's autosave delay, discarding the active local object. Element fields and their timestamp were also merged independently, allowing content from one peer to be paired with another peer's revision.
- **Changed:** active Blockly state is flushed before remote application; unchanged saves are ignored; elements/resources/variables carry monotonic actor revisions; identity records are atomic in Yjs; delayed snapshots are resolved by whole-record revision; local editors remain mounted when their version wins.
- **Deletion:** explicit deletions carry revisioned shared tombstones, preventing stale peers from resurrecting removed records.
- **Verification:** delayed older edits, causal newer edits, equal-clock deterministic convergence, atomic same-element updates, simultaneous additions, and stale-record deletion are covered by frontend regression tests.

## 2026-07-19 - Presence, local cameras, auto-rejoin, and procedure coverage

- **Disciplines:** `[CRDT-SYNC] [GRAPHICS] [WORKFLOW] [EFFICIENCY] [MC-INFO] [CODEGEN] [QA]`
- **Camera fix:** Blockly scale and scroll offsets are retained locally per workspace/procedure. They never enter shared workspace data, so a collaborator opening or editing the same graph cannot reset another user's view.
- **Presence:** the app shows each collaborator's current editor in a compact global strip. Blockly awareness renders live pointers plus press/click/block-drag feedback; pixel awareness renders the active pixel, brush state, tool, and color.
- **Sessions:** encrypted invite capabilities are retained in the workspace manifest with a local registry fallback. Opening a previously shared workspace immediately rejoins its room from either side.
- **Performance:** cursor traffic is capped at roughly 30 Hz, presence patches dedicated overlays instead of calling the full renderer, and unchanged canonical workspace snapshots skip Yjs reconciliation.
- **Procedures:** added six insertable templates, four verified global triggers, seven new blocks, typed manual returns/calls, and executable Java generation across common flow, world, entity, player, item, effects, variables, math, logic, and text actions.
- **Verification:** 27 frontend tests pass. Both an existing real workspace and a dedicated expanded-procedure fixture compile successfully against Minecraft 1.21.1 / NeoForge 21.1.232.

## 2026-07-19 - Revision-aware editor synchronization

- **Disciplines:** `[CRDT-SYNC] [WORKFLOW] [QA]`
- **Root cause:** remote updates could force a render inside Blockly's autosave delay, discarding the active local object. Element fields and their timestamp were also merged independently, allowing content from one peer to be paired with another peer's revision.
- **Changed:** active Blockly state is flushed before remote application; unchanged saves are ignored; elements/resources/variables carry monotonic actor revisions; identity records are atomic in Yjs; delayed snapshots are resolved by whole-record revision; local editors remain mounted when their version wins.
- **Deletion:** explicit deletions carry revisioned shared tombstones, preventing stale peers from resurrecting removed records.
- **Verification:** delayed older edits, causal newer edits, equal-clock deterministic convergence, atomic same-element updates, simultaneous additions, and stale-record deletion are covered by frontend regression tests.

## 2026-07-19 - Collaboration quality, stateless relay, and macOS export

- **Disciplines:** `[GRAPHICS] [CRDT-SYNC] [WORKFLOW] [EFFICIENCY] [CLOUD] [SECURITY] [QA] [DEVOPS]`
- **Layout:** pinned every IDE frame component to an explicit grid row and contained the 22 px status bar, fixing the hidden-presence footer expansion regression.
- **Live editing:** procedure cursors now include dragged-block geometry and live field previews; keyed procedure/pixel presence nodes interpolate instead of being recreated; cursor publication runs at roughly 42 Hz.
- **Change awareness:** added collaborator-colored block, row, and pixel flashes plus a bounded client-side recent-activity feed.
- **History:** local app writes have a per-client Yjs origin and each UndoManager tracks only that origin, preserving coworker edits during undo/redo.
- **Cloud:** replaced R2/store-and-forward with a stateless capability-authenticated relay. It has no project-data binding or storage writes; connected devices exchange encrypted full Yjs state when a peer joins.
- **Distribution:** added a native GitHub macOS ARM64 portable export with an embedded Java 21 runtime and release verification.
- **macOS signing:** the exporter makes only the staged app bundle writable before ad-hoc signing, allowing Temurin's read-only shared-class archive to be signed without modifying the runner JDK.
- **macOS verification:** outer-app signing preserves Temurin's nested signatures and avoids treating dotted Java legal-module directories as bundles; the completed app is still checked with strict deep verification.
- **macOS bundle layout:** Java now lives under `Contents/Resources/jdk`, with a tested native lookup path. This keeps executable-marked JDK documentation out of the app-code directory while Windows retains its beside-EXE runtime.
- **macOS archive QA:** ZIP contents are listed once and checked from a file, avoiding false `pipefail` failures from `unzip | grep -q` while retaining required-file and development-file exclusion checks.
- **macOS executable QA:** verification accepts Tauri's internal Rust executable name beneath `Contents/MacOS` while still requiring the exact `Axoli Creator.app` bundle and embedded Java path.
- **macOS release proof:** native run `29705252962` completed successfully; artifact `8447719763` was downloaded and re-verified locally. The final 0.3.0 ARM64 ZIP contains 557 entries, embedded Java 21, no development files, and SHA-256 `73D52D752D5C24B410C86F0F4CEF1BCB4BCC750ED3CAC9120C656AA24537495D`.
