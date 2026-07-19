# MCreator rework study: Axoli Creator

- Datum: `2026-07-12`
- Agentrol: `product-knowledge-documentation`
- Disciplines: `MCREATOR-PORT`, `GRAPHICS`, `WORKFLOW`, `ARCHITECTURE`, `MC-INFO`, `QA`, `DOCS`, `DEVOPS`, `A11Y-DEBUG`
- Scope: studie en ontwerpcontract voor de volgende overhaul
- Productiecode gewijzigd: nee
- Nieuwe scope meegenomen: multi-workspace picker en recente projecten, vaste NeoForge-target, selecteerbare workspace-root, schone distributiemap, Blockly/procedure UX, gescheiden GUI/overlay editors, run-client UX en brush-draggedrag.

## 1. Onderzoeksgrens en bronbasis

De officiele MCreator-bron is onderzocht op commit `f5d7032965eb7aa9b99efa8dbf6df1c50dcd5fd6` op `2026-07-12`. Er is alleen gekeken naar structuur, gedrag en UX-patronen. Geen MCreator-broncode of assets worden gekopieerd naar Axoli.

Bronrepository: [MCreator/MCreator](https://github.com/MCreator/MCreator/tree/f5d7032965eb7aa9b99efa8dbf6df1c50dcd5fd6)

### Workspace-selectie

| MCreator-bron | Blob-SHA | Geobserveerd patroon |
| --- | --- | --- |
| `src/main/java/net/mcreator/ui/workspace/selector/WorkspaceSelector.java` | `62cb9452e3ea5c8a870b40879f3847b51a8aa996` | Eerste scherm met New, Open, Import en een aparte lijst met recente workspaces. Dubbelklik, Enter, Delete, contextmenu en drag/drop zijn onderdeel van dezelfde flow. |
| `src/main/java/net/mcreator/ui/workspace/selector/RecentWorkspaces.java` | `040034fe4f5034095f6ffac90ab90373e3eaca07` | Kleine persistente collectie van recent entries, geen volledige workspace-documenten. |
| `src/main/java/net/mcreator/ui/workspace/selector/RecentWorkspaceEntry.java` | `43d59f817351dec979098df1d2cf8bc598c02cba` | Entry bevat naam, bestandspad, generator-type en MCreator-versie; equality/update maakt herschikken en bijwerken voorspelbaar. |
| `src/main/java/net/mcreator/ui/workspace/selector/RecentWorkspacesRenderer.java` | `36f4ae0963bc971b3b3030fd129969df74f2aa21` | Recente items tonen naam, pad, type-icoon en versie met selectie-state en tooltip. |
| `src/main/java/net/mcreator/ui/dialogs/workspace/NewWorkspaceDialog.java` | `dfa69f4db0b30af936ee373277427482c552ced8` | New-workspace flow kiest eerst een generator-type en laat daarna het type-specifieke formulier zien. Validatie gebeurt voor de workspace wordt gemaakt. |
| `src/main/java/net/mcreator/ui/MCreatorApplication.java` | `6a3edbbc5b3a0f68d194f3886be8b8aded4fa8f7` | Applicatie initialiseert de selector, opent een workspace uit launch-argumenten of toont de selector, en registreert een workspace pas na succesvol openen. |
| `src/main/java/net/mcreator/ui/workspace/WorkspacePanel.java` | `b473022e17122dee4c7da172d66521935c17eece` | Binnen een geopende workspace zijn elementen en folders een aparte browse-laag met zoeken, sorteren, drag/drop naar folders, dubbelklik voor editor en toetsenbordacties. |

### Blockly en procedures

| MCreator-bron | Blob-SHA | Geobserveerd patroon |
| --- | --- | --- |
| `src/main/java/net/mcreator/ui/blockly/BlocklyEditorType.java` | `9eec2b0841db0c26ba1c23fe47a2cf44b9fb8f0f` | Editor types zijn expliciete contracts met registry name, template extension en required start block. Procedure is dus niet alleen een view maar een bekend graph-type. |
| `src/main/java/net/mcreator/ui/blockly/BlocklyPanel.java` | `5207132f84d4542459f193ca23a37730d46adcdd` | Webview/Blockly lifecycle heeft een loaded-queue, een typed bridge, initial XML, validatie van XML en een last-valid snapshot bij een onbruikbare bridge response. Local/global variables worden via een duidelijke grens bijgewerkt. |
| `src/main/java/net/mcreator/ui/blockly/BlocklyEditorToolbar.java` | `ea94699ce5d0d3bcb083019cbc6534e90bf818f5` | Elke Blockly-editor krijgt dezelfde toolbar-conventie: template library, search, import/export en editor-type-specifieke hulp. Zoeken is een invoer in de editorflow, geen los filter zonder context. |
| `src/main/java/net/mcreator/ui/modgui/ProcedureGUI.java` | `37c6b29ce292cf855bf42472fe5e4cd3cc847a1e` | ProcedureGUI orkestreert Blockly, local variables, external trigger dependencies, compile notes, validation, save/get-element en regeneration van callers. De procedure-editor is een eigen elementgrens. |

### Run-client en diagnose

| MCreator-bron | Blob-SHA | Geobserveerd patroon |
| --- | --- | --- |
| `src/main/java/net/mcreator/ui/action/impl/gradle/RunClientAction.java` | `693bda5d6572141b3b08fd465dc501676fee26c6` | Run doet resource setup en base generation voor Gradle start. De generator bepaalt de echte `run_client` task. De console wordt tijdens generatie geblokkeerd en na succes verborgen; bij fouten wordt hij vrijgegeven en gelogd. |
| `src/main/java/net/mcreator/gradle/GradleErrorDecoder.java` | `96c2d41423c64ed4290f9f83260f82214cd889ba` | Output wordt eerst genormaliseerd en daarna in vaste prioriteit geclassificeerd: netwerk/cache, geheugen, JVM, gameplay-crash en algemene build failure. De gebruiker krijgt een status die herstelbaar is, niet alleen een generieke fout. |

## 2. Huidige Axoli-bevindingen

De volgende punten zijn vastgesteld door lokale inspectie van de huidige implementatie. Dit is geen oordeel over eerdere agenten; het beschrijft de concrete startpositie voor deze overhaul.

### Workspace lifecycle

- `src/app.js:1`, `src/app.js:231`, `src/app.js:428-494` bewaren een enkel project onder een enkele `localStorage`-key (`axoli-creator-project-v2`). Er is geen catalogus van meerdere workspace roots.
- `src/app.js:618-743` toont bij ontbrekende state direct het formulier `New workspace`. Er is geen home/selectorscherm met recente projecten, Open folder en New project als gelijkwaardige acties.
- `src/app.js:1959-1967` maakt New workspace door de huidige storage-key te verwijderen. Daarmee is de huidige workspace geen zelfstandig geopend document en kan de gebruiker niet tussen projecten wisselen.
- `src/app.js:649-740` toont opties voor Loader, Minecraft version, NeoForge version, First element type, Test folder, account UUID en account mode. Dat botst met de nieuwe scope: v1 heeft slechts een vaste NeoForge-target en alleen dev-account name en memory als runkeuzes.
- `src/app.js:2108-2214` neemt de formulierkeuzes direct over in workspace-state. Er bestaat nog geen `WorkspaceCatalog`, `WorkspaceDescriptor` of migratie van een workspace-root naar een zelfstandig projectbestand.

### Blockly/procedure UX

- `src/app.js:978-1209` rendert procedures als HTML-kaarten in een lijst. Plaatsing gebruikt click/drag/reorder/nest-logica in JavaScript, maar de blokken hebben geen echte typed statement/value connectors, graph viewport, connector feedback of Blockly-serialisatie.
- De huidige `BLOCKS`-array rond `src/app.js:33-170` is een kleine opcode-catalogus. De inhoud kan later opnieuw worden gebruikt als seed, maar is niet het MCreator-achtige block model met required root, input sockets, statement sockets, output types, context dependencies en block IDs in diagnostics.
- `src/app.js:1716-1830` bindt drag events rechtstreeks aan gerenderde DOM-elementen. Dat maakt de interaction state afhankelijk van de huidige render en maakt een grote graph, keyboard navigation, reconnect na rerender en CRDT merge kwetsbaar.
- `src/app.js:464-490` migreert `procedure.blocks`, maar niet een versioned graph schema met stable node IDs, connector IDs, viewport state en last-valid snapshot.
- `src/app.js:464-490` en `src/app.js:978-1209` mengen proceduredata, inspectorstate, historystate en compile diagnostics in dezelfde frontend state. De volgende versie moet document-state, editor-state, analysis-state en collaboration-state scheiden.

### GUI en overlay

- `src/app.js:1210-1428` gebruikt een `interfaceDesign.mode` toggle voor GUI en overlay in een gedeelde editor. Dat maakt het makkelijk om een verkeerd target of een verkeerd procedure hook te kiezen.
- De huidige editor heeft al bruikbare ideeen: canvas selection, component list, drag, resize handle, z-order, image source en visibility. Deze interacties moeten worden behouden als UX-inspiratie, maar achter een apart `GuiElementEditor` en `OverlayElementEditor` contract komen.
- `src/app.js:599-611`, `src/app.js:796-809` en `src/app.js:2216-2220` kiezen een editor op basis van elementtype, maar de algemene workspace-state blijft gedeeld. De elementlijst en de editor moeten in de nieuwe architectuur dezelfde type registry gebruiken, zodat een item nooit GUI-velden toont en een GUI nooit procedurevelden toont.

### Run-client

- `src/app.js:2419-2563` maakt een run-plan, roept `run_minecraft_client` aan en pollt daarna `read_run_state`. De keten bestaat dus, maar de frontend laat nog te veel runconfiguratie aan de gebruiker over en maakt de preflight niet als een afzonderlijke, scanbare stap zichtbaar.
- `src-tauri/src/main.rs:88-452` schrijft het project, zoekt Java, start de wrapper zonder zichtbaar Windows-consolevenster, schrijft `.axoli/run.log` en `.axoli/run-status.json`, en herkent `client_ready`. Dit is de juiste native grens om te behouden.
- `src-tauri/src/main.rs:687-865` accepteert nog een vrije run command, zoekt Java op meerdere plaatsen en ondersteunt meerdere configvelden. Voor de vaste v1-target moet de gebruiker geen Gradle/loader/version keus krijgen; de runner moet een door Axoli gegenereerde projectmanifest + vaste wrappertaak uitvoeren.
- `src-tauri/src/main.rs:1131-1205` schrijft status en registreert Tauri commands, maar de UI moet fouten als `preflight_failed`, `generation_failed`, `launch_failed`, `client_crashed`, `client_ready` en `cancelled` als aparte states tonen. Een status `running` alleen bewijst niet dat Minecraft zichtbaar is gestart.
- De run kan mislukken voordat een nuttige logregel in de webview staat. De nieuwe flow moet project-root, Java, wrapper, disk/memory en de exacte statusfile vooraf tonen en moet altijd een klikbare loglocatie en herstelactie bieden.

### Pixel art

- `src/app.js:3311-3371` gebruikt `pointerdown`, `pointerenter` en een globale `pointerup`. Dat is een goede eerste poging voor held-down painting, maar pointerenter kan gaten geven bij snelle beweging over cellen en een rerender kan pointer capture en de actuele brush stroke onderbreken.
- De volgende editor moet een canvas/pointer pipeline gebruiken die pointer capture op de hele artboard houdt, rastercoordinaten uit de pointerpositie berekent, tussenpunten interpoleert en pas na een stroke history/save commit uitvoert. Preview updates mogen tijdens de stroke gebatcht worden.

### Distributie

- De repository-root bevat naast broncode ook `Axoli Creator.exe`; `app/` bevat meerdere distributie-artifacts; `dist/` is frontend build output; `installers/` bevat tooling; `src-tauri/target/` is build output. Veel hiervan is ignored, maar de map is voor een gebruiker niet een duidelijke source/release-layout.
- `package.json:7-9` bouwt frontend en Tauri, terwijl `src-tauri/tauri.conf.json:6-29` `../dist` als frontendDist gebruikt en alle bundletargets activeert. De volgende release-layout moet build output en handmatig deelbare releasebestanden fysiek scheiden.

## 3. Wat Axoli conceptueel moet overnemen

### A. Multi-workspace startscherm

Neem het idee van `WorkspaceSelector` over als een echte app-state, niet als een modal bovenop een bestaand project:

1. Bij starten opent Axoli een home screen.
2. De hoofdacties zijn `New workspace`, `Open workspace` en `Import workspace`.
3. Daaronder staan recente projecten met naam, root, laatste open-tijd, target en health-state.
4. Dubbelklik of Enter opent; contextmenu biedt verwijderen uit recents, root openen en project verwijderen na bevestiging.
5. Een workspace wordt pas recent geregistreerd nadat het document succesvol is geladen en gemigreerd.
6. De app kan meerdere workspace-documenten achter elkaar openen zonder localStorage van het vorige project te wissen.

Axoli moet MCreator's bestandspad-centrische recente lijst verbeteren met een portable descriptor. Een recent item mag een verdwenen root tonen als `Missing`, maar mag niet stilzwijgend worden verwijderd. De catalogus hoort geen volledige procedures of secrets te bevatten.

### B. Vaste v1-target

De gebruiker heeft nu gevraagd om alleen de bestaande NeoForge-doelomgeving te gebruiken en geen versie- of loaderkeuzes te tonen. De target moet daarom centraal en versioned zijn:

```text
Target profile: neoforge-v1
Display: NeoForge 1.21.11
Minecraft/NeoForge coordinates: pinned in the generator profile, not editable in the UI
```

De exacte Minecraft- en NeoForge-coordinates moeten door `MC-INFO` worden geverifieerd voordat de generator wordt aangepast. `1.21.11` is hier de door de gebruiker opgegeven target-label; het mag niet worden aangevuld met een gok naar een NeoForge buildnummer.

UI-keuzes bij New workspace:

- Workspace name
- Project root
- Mod name/mod id en package, alleen als die voor de generator nodig zijn
- Dev account name
- Memory size

Niet tonen bij v1:

- Loader selector
- Minecraft version
- NeoForge version
- Account UUID
- Account mode
- Vrije Gradle command

### C. MCreator-achtige Blockly flow zonder broncode te kopieren

De nieuwe editor krijgt drie vaste zones:

- Toolbox: categorieen, zoekveld, templates en eventueel recent gebruikte blocks.
- Canvas: echte graph viewport met pan/zoom, typed puzzle connectors, block selection, insertion preview, root/start block en trash/drop zone.
- Inspector: selected block fields, variables, dependencies, warnings en help voor de actuele context.

De gebruiker moet kunnen:

- een block uit de toolbox slepen naar een connector of lege canvas-positie;
- statement blocks in elkaar klikken en value blocks in passende inputs klikken;
- een chain loshalen zonder willekeurige DOM-volgorde te repareren;
- dupliceren, verwijderen, reconnecten, collapse/expand en undo/redo gebruiken;
- zoeken zonder de actuele categorie/context te verliezen;
- een procedure template invoegen en daarna de trigger/variables inspecteren;
- een ongeldig graph op block-ID en connector-ID laten diagnosticeren.

Het Axoli-documentmodel moet minstens bevatten:

```text
procedure.id
procedure.editorType = procedure
procedure.schemaVersion
procedure.rootBlockId
procedure.nodes[nodeId] = { type, fields, inputs, next, parent, x, y, collapsed }
procedure.variables[] = { id, name, type, scope, initialValue }
procedure.viewport = { x, y, scale }
procedure.lastValidSnapshot
```

De frontend mag een canvas library gebruiken, maar moet de contracten boven de visuals houden. Een statische kaart met `parentId` is geen vervanging voor typed connectors.

### D. Gescheiden element editors

MCreator gebruikt elementtypes en eigen GUI-orchestration. Axoli moet dit expliciet maken:

| Elementtype | Eigen editor | Eigen data | Eigen validatie |
| --- | --- | --- | --- |
| Item | Item editor | registry, texture, properties, hooks | item fields + resource checks |
| Block | Block editor | texture, block properties, drops | block/resource checks |
| Procedure | Procedure/Blockly editor | graph, variables, dependencies | root, connector types, codegen diagnostics |
| GUI | GUI designer | screen size, components, layers, hooks | component types, bounds, assets |
| Overlay | Overlay designer | HUD anchor, components, visibility, hooks | anchor/render rules, assets |
| Texture/pixel art | Art editor | image, layers, palette | dimensions, export format |

GUI en Overlay mogen dezelfde component primitives delen, maar niet dezelfde element-mode toggle. De editor-shell moet het elementtype tonen, en een procedure-actie die een GUI opent moet verwijzen naar een GUI-element-ID in plaats van naar globale `interfaceDesign` state.

### E. Run als zichtbare pipeline

De Run-view moet MCreator's generate -> Gradle run gedrag vertalen naar een begrijpelijke pipeline:

1. `Preflight`: target, root, Java 21, wrapper, disk, memory en project health.
2. `Snapshot`: immutable workspace revision en input hash maken.
3. `Generate`: mod sources, resources, procedure output en GUI/overlay output schrijven.
4. `Prepare`: Gradle cache/game directory/run manifest voorbereiden.
5. `Launch`: vaste wrappertaak `runClient` starten zonder zichtbaar terminalvenster.
6. `Observe`: ruwe stdout/stderr, process lifetime, user name, NeoForge loading en mod loading volgen.
7. `Finish`: ready, crash, failure, cancel of exit bewaren met run ID.

De enige run-instellingen in de UI zijn `Dev account name` en `Memory size`. De dev account blijft credentialloos/offline. Geen UUID of token mag in workspace JSON, logs, Git of generated source terechtkomen.

## 4. Wat Axoli moet verbeteren ten opzichte van MCreator

- Recents moeten meerdere roots, missing-state, last-opened revision en project health tonen; MCreator's oude lijst heeft geen collaboratieve revision context.
- De vaste v1-target moet verborgen zijn als keuze maar zichtbaar zijn als read-only status, zodat een run altijd reproduceerbaar blijft.
- De workspace root moet expliciet gekozen worden en niet impliciet `generated/neoforge` in frontend state blijven.
- Blockly moet source-map/block-ID diagnostics voorbereiden voor agents en Java-codegen; MCreator's XML is een goed persistence-patroon, maar Axoli heeft een versioned JSON/CRDT-grens nodig.
- GUI/Overlay moeten aparte editor routes hebben. Een gedeelde component library is gewenst; een gedeeld typeveld voor beide editors is verwarrend.
- Run diagnostics moeten een herstelactie tonen: Java kiezen, root openen, wrapper herstellen, geheugen verlagen, cache opnieuw proberen of het falende block openen.
- Pixel art painting moet strokes modelleren in plaats van alleen `pointerenter` per DOM-cell.
- Distribution moet een gebruiker niet dwingen te raden welke exe, MSI, installer-tool of buildmap de juiste is.

## 5. Voorstel voor Axoli-modules in de overhaul

De volgende namen zijn ontwerpcontracten, geen productiecodewijzigingen in deze studie:

```text
WorkspaceCatalog
  - listRecent()
  - registerOpened(descriptor)
  - forget(descriptorId)
  - validateRoot(root)

WorkspaceDocument
  - root
  - metadata
  - elements[]
  - variables[]
  - revision/schemaVersion

EditorDefinitionRegistry
  - item, block, procedure, gui, overlay, texture
  - serializer, validator, editor route, codegen impact

BlocklyWorkspaceController
  - load -> ready lifecycle
  - required root block
  - last valid snapshot
  - connector/variable bridge
  - undo/redo boundary

RunOrchestrator
  - preflight -> snapshot -> generate -> prepare -> launch -> observe -> finish

DistributionLayout
  - source root: source/docs only
  - build root: ignored temporary output
  - release root: shareable exe/installer plus checksums and README
```

### Workspace storage choices

Dit is nog een open productkeuze uit `AGENTS.md`, niet stilzwijgend opgelost in deze studie:

- Optie A: projectdocumenten volledig lokaal onder de gekozen root; eenvoudig en offline, maar minder geschikt voor meerdere machines.
- Optie B: metadata lokaal en grote assets via een relay/object store; beter voor samenwerking, maar vereist auth, versioning en cleanup.

Voor de eerste overhaul is lokale workspace storage de laagste-risico implementatie, mits de documentgrens vanaf dag een geschikt is voor Yjs of Automerge. De definitieve assetstrategie blijft `OPEN`.

## 6. Acceptance criteria voor implementatie

### Workspace picker

- [ ] Een nieuwe app-start toont altijd de workspace picker wanneer geen workspace via launch-argument is opgegeven.
- [ ] De picker heeft `New workspace`, `Open workspace` en recente projecten.
- [ ] Er kunnen minimaal drie onafhankelijke workspaces worden aangemaakt en daarna afzonderlijk opnieuw worden geopend.
- [ ] Recent entries bewaren naam, absolute root, last-opened timestamp, vaste target en health-state.
- [ ] Een ontbrekende root blijft zichtbaar als `Missing` en kan worden verwijderd zonder andere entries te beschadigen.
- [ ] De gebruiker kan een bestaande root kiezen; de app maakt geen verborgen project naast de bronroot tenzij dat expliciet in het projectmanifest staat.
- [ ] Oude single-project `localStorage`-state wordt gemigreerd of duidelijk als legacy import aangeboden; er is geen stille data loss.

### Fixed target and project creation

- [ ] New workspace toont geen loader, Minecraft version, NeoForge version, account UUID, account mode of vrije Gradle command.
- [ ] De target wordt read-only getoond als de afgesproken NeoForge 1.21.11 profile.
- [ ] De exacte coordinates en Java major version zijn in een versioned target profile vastgelegd en door een test gecontroleerd.
- [ ] Workspace name en project root zijn verplicht en worden veilig gevalideerd.
- [ ] Alleen dev-account name en memory size zijn configureerbaar in de run settings.
- [ ] Generated projects worden onder de gekozen root gemaakt en bevatten de vaste `runClient`-configuratie.

### Blockly/procedure editor

- [ ] De editor heeft een toolbox, zoekveld, graph canvas en inspector met vaste layout.
- [ ] Blocks hebben visueel en programmatisch onderscheiden statement-, value- en event-connectors.
- [ ] Er is precies een valide required root/start block per procedure.
- [ ] Dragging naar connectors toont insertion feedback; loslaten op een ongeldige connector weigert voorspelbaar.
- [ ] Connect, disconnect, duplicate, delete, nest, unnest, pan, zoom, collapse en undo/redo zijn getest.
- [ ] Toolbox insertion, templates en search zijn editor-type-specifiek maar visueel consistent.
- [ ] Variables hebben stable ID, naam, type, scope en initial value; rename/delete werkt door naar blocks met diagnostics bij conflict.
- [ ] Save/reopen bewaart graph, connectors, viewport en selected element zonder reshuffle.
- [ ] Unknown/disabled blocks leveren een diagnostic met block ID en herstelactie; ze verdwijnen niet stil.
- [ ] Een procedure zonder geldige root blokkeert Run.

### GUI and overlay editors

- [ ] GUI en Overlay zijn afzonderlijke elementtypes en routes; er is geen gedeelde mode-toggle die het documenttype verandert.
- [ ] Een component kan via palette of drag worden toegevoegd, geselecteerd, verplaatst, geschaald, verborgen, gedupliceerd en geordend.
- [ ] Selection box, resize handles, snap/grid feedback en keyboard nudging werken zonder layout shift.
- [ ] Image source selection toont thumbnails/preview en verwijst naar een asset-ID, niet naar een hardcoded globale texture.
- [ ] GUI bounds en overlay anchors worden apart gevalideerd.
- [ ] Procedure hooks kunnen alleen naar een passend GUI/Overlay element verwijzen.

### Pixel art

- [ ] Brush blijft schilderen zolang de pointer wordt ingedrukt, ook bij snelle beweging.
- [ ] Een stroke gebruikt pointer capture en raster-interpolatie zodat er geen gaten tussen cellen ontstaan.
- [ ] Een volledige stroke is een enkele undo/redo history entry en een enkele persistente commit.
- [ ] Er zijn minimaal brush, eraser, eyedropper, layers en pixel-perfect preview.
- [ ] Testen omvatten mouse, touch/pen pointer events en pointer release buiten het canvas.

### Run-client

- [ ] Preflight toont expliciet target, gekozen root, Java, wrapper, memory en verwachte game directory.
- [ ] Run start altijd de gegenereerde NeoForge dev-client met `runClient` en een credentialloze dev-user.
- [ ] Windows krijgt geen zichtbaar extra terminalvenster.
- [ ] De UI toont live stdout/stderr en een logbestandpad in de app.
- [ ] De statusflow onderscheidt minstens `preflight`, `generating`, `launching`, `client_ready`, `failed`, `client_crashed`, `cancelled` en `completed`.
- [ ] `client_ready` vereist logbewijs van de Minecraft-client, de dev-account en NeoForge/mod loading; een gestart Gradle-proces is onvoldoende.
- [ ] Een mislukte run toont een geclassificeerde fout en concrete herstelactie.
- [ ] Een run gebruikt een immutable workspace revision/input hash, zodat agents dezelfde run kunnen reproduceren.
- [ ] Een schone workspace op de gekozen vaste target is getest van New workspace tot zichtbaar Minecraft-clientvenster.

### Distribution

- [ ] Bronroot bevat geen los gegenereerd exe-, MSI-, installer- of target-artifact.
- [ ] Een vaste `release/`-map bevat alleen de deelbare exe/installer, icon, checksum en korte startinstructie.
- [ ] `dist/` en Rust/Gradle build output zijn tijdelijke buildmappen of staan buiten de bron-distributie.
- [ ] Een eindgebruiker kan de exe starten zonder PowerShell- of Gradle-terminalvenster.
- [ ] De release build en desktop shortcut wijzen naar dezelfde actuele executable.

## 7. Agent handoff en blijvend geheugen

Deze studie is nieuw en overschrijft geen eerdere kennis. Volgende agents moeten dit bestand lezen voordat zij aan de overhaul beginnen en hun resultaten aanvullen in `docs/OVERHAUL_LOG.md` volgens het bestaande template.

Verplichte handoff per implementatiestap:

1. Noem de discipline-tags en het gebruikersprobleem.
2. Noem exact welke productie- en documentbestanden zijn gewijzigd.
3. Noem de bron-SHA en doelversie waarop NeoForge/MCreator-kennis is gebaseerd.
4. Noem de uitgevoerde test, inclusief onderscheid tussen static check, UI-test, native run en echte Minecraft-client-test.
5. Noem resterende risico's en open keuzes, vooral assets, Blockly API-dekking, CRDT en licentie.
6. Voeg de kleinste logische vervolgstap toe voor de volgende agent.

Aanbevolen werkvolgorde:

1. `architecture-workflow`: WorkspaceCatalog, root lifecycle, fixed target profile en distribution layout.
2. `run-devops`: preflight en echte `runClient`-flow op de vaste target, inclusief readiness.
3. `blockly-codegen`: BlocklyWorkspaceController, connectors, schema, variables en diagnostics.
4. `graphics-editor`: picker visuals, Blockly canvas/toolbox, gescheiden GUI/Overlay en art stroke UX.
5. `qa-debug`: multi-workspace, connector, brush en full run E2E-regressies.
6. `collaboration-crdt`: documentmodel, presence en conflictregels per editor nadat de lokale contracts stabiel zijn.

## 8. Open vragen die zichtbaar moeten blijven

- `OPEN / MC-INFO`: bevestig dat de door de gebruiker genoemde `NeoForge 1.21.11` exact de gewenste Minecraft/NeoForge target-label is en pin daarna de echte dependency coordinates.
- `OPEN / ASSETS`: lokaal, relay of object storage voor grote texture/pixel-art assets.
- `OPEN / CODEGEN`: hoeveel NeoForge API coverage Blockly v1 krijgt; documenteer de eerste subset en de gaten.
- `OPEN / CRDT-SYNC`: Yjs of Automerge en het graph/pixel/text datamodel per editor.
- `OPEN / LICENSING`: open-source, freemium of commercieel model en library compatibility.

## 9. Verificatie van deze studie

- Officiele MCreator-bestanden zijn gelezen op de commit hierboven; blob-SHA's staan per bestand in dit document.
- Lokale Axoli-paden, functies en bestaande run/editor state zijn gecontroleerd met repository search en gerichte source reads.
- Alleen dit nieuwe rapport is toegevoegd. `src/app.js`, `styles.css`, `src-tauri/src/main.rs`, buildbestanden en distributie-artifacts zijn voor deze studie niet gewijzigd.
- De volgende implementatie-agent moet deze acceptatiecriteria uitvoeren; dit rapport claimt niet dat de overhaul al klaar is.
