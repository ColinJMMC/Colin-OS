# MCreator-bronstudie voor Axoli Creator

Status: blijvende productkennis voor de complete overhaul  
Agent: `product-knowledge-documentation`  
Studiedatum: `2026-07-11`  
Bron: [MCreator/MCreator](https://github.com/MCreator/MCreator), branch `master` op de hieronder genoemde blob-SHA's

## Leeswijzer

Dit document beschrijft gedrag en architectuurpatronen uit MCreator. Het is geen kopieerplan. We nemen de gebruikersflow en de nuttige systeemgrenzen over, maar bouwen Axoli's eigen Tauri/web/NeoForge-implementatie. MCreator is GPL-3.0; iedere code- of librarykeuze die verder gaat dan patroonstudie moet door de licentie-eigenaar worden gecontroleerd.

De studie is uitgevoerd tegen concrete bronobjecten, niet alleen tegen screenshots:

- [`BlocklyPanel.java`](https://github.com/MCreator/MCreator/blob/5207132f84d4542459f193ca23a37730d46adcdd/src/main/java/net/mcreator/ui/blockly/BlocklyPanel.java)
- [`BlocklyEditorToolbar.java`](https://github.com/MCreator/MCreator/blob/ea94699ce5d0d3bcb083019cbc6534e90bf818f5/src/main/java/net/mcreator/ui/blockly/BlocklyEditorToolbar.java)
- [`BlocklyEditorType.java`](https://github.com/MCreator/MCreator/blob/9eec2b0841db0c26ba1c23fe47a2cf44b9fb8f0f/src/main/java/net/mcreator/ui/blockly/BlocklyEditorType.java)
- [`ProcedureGUI.java`](https://github.com/MCreator/MCreator/blob/37c6b29ce292cf855bf42472fe5e4cd3cc847a1e/src/main/java/net/mcreator/ui/modgui/ProcedureGUI.java)
- [`BlocklyToCode.java`](https://github.com/MCreator/MCreator/blob/756cb01dbab1e08ca722b678aa4687e32c9e721e/src/main/java/net/mcreator/blockly/BlocklyToCode.java)
- [`RunClientAction.java`](https://github.com/MCreator/MCreator/blob/693bda5d6572141b3b08fd465dc501676fee26c6/src/main/java/net/mcreator/ui/action/impl/gradle/RunClientAction.java)
- [`GradleErrorDecoder.java`](https://github.com/MCreator/MCreator/blob/96c2d41423c64ed4290f9f83260f82214cd889ba/src/main/java/net/mcreator/gradle/GradleErrorDecoder.java)

## Samenvatting

MCreator voelt samenhangend omdat het geen losse Blockly-canvas is. Het heeft een expliciet editor-type, een panel dat de webeditor levenscyclus beheert, een toolbar die templates/zoeken/import/export aanbiedt, een element-GUI dat validatie en codegeneratie orkestreert, en een runactie die eerst genereert en daarna de generator-gedefinieerde Gradle-taak uitvoert. Axoli moet dezelfde keten zichtbaar maken:

`elementtype -> editorcontract -> workspace state -> validatie/codegen -> run-plan -> dev-client -> diagnose`

De grootste Axoli-kans is de samenwerking: MCreator's editorcontracten, compile-notes en typed dependencies kunnen als CRDT-events en presence-context worden uitgebreid. De grootste waarschuwing is dat een mock-preview of geslaagde Gradle-start niet hetzelfde is als een werkelijk geladen NeoForge-dev-client.

## 1. BlocklyPanel: één lifecycle-adapter rond de editor

### Wat MCreator doet

`BlocklyPanel` is een Swing-adapter rond een embedded webview. Bij laden worden het editor-type, een JavaScript bridge en Blockly-configuratie geregistreerd. Daarna worden kernscripts, plugin-scripts en variable-scripts geladen. Acties die vóór het laden zijn aangevraagd gaan in een queue en worden na `loaded` uitgevoerd.

Belangrijke patronen uit `BlocklyPanel.java`:

- een expliciete `loaded`-status en `addTaskToRunAfterLoaded(...)` voorkomen race conditions bij initial XML, toolbox en triggers;
- `getXML()` valideert de teruggegeven XML en bewaart `lastValidXML` als de webview een ongeldige of lege respons geeft;
- `setInitialXML(...)` kan vóór of na webview-load worden aangeroepen en wist daarna de Blockly-undo-stack;
- `addBlocksFromXML(...)` behandelt meerdere ketens apart zodat ingevoegde blokken niet over elkaar heen vallen;
- global variables, local variables en external triggers hebben verschillende bridge-operaties;
- de panel exposeert change listeners, een lokale script-ingang en een nette `close()`.

### Wat Axoli overneemt

- Maak één `BlocklyWorkspaceController` met dezelfde expliciete toestanden: `created`, `loading`, `ready`, `dirty`, `invalid`, `closing`.
- Laat alle initialisatie- en mutatiecommando's via een queued commandlaag lopen; nooit direct DOM aanpassen vanuit willekeurige UI-code.
- Bewaar altijd `lastKnownGoodDocument` naast de live CRDT-documentversie.
- Scheid `global`, `local`, `event/context` en `dependency` data in het documentmodel.
- Laat de webview en Tauri-command alleen een typed bridge spreken; geen ad-hoc stringconversie per component.

### Wat Axoli niet overneemt

- Geen Swing- of JCEF-architectuur in de Tauri-webapp.
- Geen blind vertrouwen in XML als enige bronformaat. Axoli gebruikt bij voorkeur een versioned JSON graph en exporteert Blockly-XML alleen als compatibiliteitslaag.
- Geen `executeScript`-API die ongecontroleerde strings samenbouwt. Gebruik gestructureerde berichten en valideer block- en variabele-ID's.

### Mapping naar Axoli

| MCreator-patroon | Axoli-module | Acceptatiecriterium |
| --- | --- | --- |
| loaded queue | `src` Blockly controller + editor state | Een block/variable-import vóór load wordt één keer, in volgorde, toegepast |
| last valid XML | workspace snapshot/recovery | Ongeldige editorrespons kan de laatste geldige workspace niet overschrijven |
| global/local variables | `WorkspaceDocument.variables` | Scope en type blijven behouden bij save, sync en codegen |
| external trigger bridge | trigger registry + plugin API | Trigger wordt pas zichtbaar wanneer zijn capability geregistreerd is |
| close lifecycle | Tauri/webview dispose | Geen listeners, timers of child-process subscriptions blijven actief |

## 2. BlocklyEditorType: editors zijn geregistreerde contracten

### Wat MCreator doet

`BlocklyEditorType` is een record met `registryName`, template-extensie en `startBlockName`. Statische editor-types registreren zichzelf in een map; dubbele registry-namen worden geweigerd. Codegen en toolbox-loading gebruiken dit type als contract.

Dat voorkomt de verwarrende situatie waarin een item-, GUI- en procedure-editor door elkaar lopen: ieder element opent een editor met een eigen documentvorm, startblok, toolbox, templateformaat en generator.

### Axoli-besluit

Axoli krijgt een `EditorDefinition`-contract met minimaal:

- `elementType`: `procedure`, `gui`, `overlay`, `item`, `block`, enzovoort;
- `documentSchemaVersion`;
- `rootNodeKind` of procedure entrypoint;
- toolbox/capability-set;
- serializer en validator;
- codegen provider;
- run-impact (`none`, `resource`, `compile`, `client`).

Een elementtype mag geen controls tonen voor een andere editor. Een item kan naar een gekoppelde procedure verwijzen, maar opent de procedure als eigen document in een eigen tab/context.

### Overnamegrens

Wel overnemen: registry, typecontract, duplicate guard en expliciete startstructuur. Niet overnemen: vaste statische globals als enige pluginstrategie. Axoli moet definitions versioneren en vanuit plugins kunnen registreren zonder de UI te herstarten waar dat veilig kan.

## 3. BlocklyEditorToolbar: zoeken, templates en toevoegen horen bij de canvas

### Wat MCreator doet

De toolbar is onderdeel van elke Blockly-editor en bevat template library, import/export en een zoekveld. Zoeken is niet alleen tekstfiltering: het gebruikt een 100 ms debounce, normaliseert zoektermen, matcht zichtbare en machine-namen, toont gecachte menu-items en voegt een gekozen block daadwerkelijk aan de workspace toe. Bij import worden lokale variabelen uit de XML gehaald en toegevoegd voordat de blocks worden ingevoegd.

### Axoli overname

- Toolbox, zoekresultaat en canvas delen één commandmodel: `insertBlock`, `insertTemplate`, `importGraph`.
- Zoek zowel op gebruikersnaam als stabiele block-ID, met categorie/context in elk resultaat.
- Voeg preview, aansluit-type en benodigde dependencies toe aan zoekresultaten; de gebruiker moet kunnen zien of een block past vóór plaatsing.
- Templates moeten variabele-declaraties en benodigde capabilities meeleveren.
- Debounce zoekwerk en cache blockmetagegevens; veranderende CRDT-state mag niet de hele toolbox renderen.
- Na invoeging selecteert en centreert Axoli het nieuwe block en geeft een korte, niet-blokkerende statusmelding.

### Axoli-verbetering

MCreator's zoekresultaat is effectief maar menu-gebaseerd. Axoli kan dit verbeteren met een dockable palette, keyboard-first navigatie, categoriechips, typecompatibiliteit en een "waarom kan dit hier niet?"-uitleg. De UX blijft direct: zoeken leidt tot invoegen, niet tot een tweede configuratiescherm.

## 4. ProcedureGUI: element-editor als orchestration boundary

### Wat MCreator doet

`ProcedureGUI` koppelt het elementmodel, de Blockly-panel, toolbar, variabelenlijsten, dependencies, externe triggers, compile-notes en validatie. Bij een wijziging wordt XML opnieuw naar `BlocklyToProcedure` gestuurd. Dependencies worden gecontroleerd op lokale-variabeleconflicten, nieuwe afhankelijkheden en trigger-capabilities. UI-updates lopen terug op de UI-thread; regeneratie gebeurt afzonderlijk.

Bij initialisatie worden internal, dynamic en external blocks geladen, globale variabelen toegevoegd en een change listener geregistreerd. Nieuwe procedures krijgen default XML; bestaande procedures laden hun XML en lokale variabelen. De GUI valideert lazy en bewaart het element als XML plus instellingen. Bij veranderde dependencies worden refererende procedures opnieuw gegenereerd met een recursion lock.

### Axoli overname

- Behandel elk elementtype als een eigen editor orchestration boundary.
- Houd drie toestromen apart: documentwijziging, analyse/codegen en UI-notificatie.
- Toon compile-notes met severity, block-ID en herstelactie.
- Maak dependencies typed en scopebewust; een lokale variabele mag geen dependency schaduwen.
- Registreer trigger-capabilities en vereiste NeoForge-API's expliciet.
- Herbereken afhankelijke elementen deterministisch en bescherm cycli met een visited-set.
- Laat Save/Run dezelfde validatie gebruiken; Run mag niet ongemerkt een afwijkend document genereren.

### Axoli-verbetering

Maak van MCreator's verborgen orchestration een zichtbare editorstatusbalk: `Saved`, `Unsynced`, `Needs codegen`, `Compile warnings`, `Run blocked`. De gebruiker ziet daardoor waarom de Run-knop wel of niet actief is.

## 5. BlocklyToCode: typed generators, diagnostics en dependencies

### Wat MCreator doet

`BlocklyToCode` bouwt een map van block-type naar generator. Interne generators worden eerst geladen, externe generators daarna zodat extensies kunnen overrulen. XML wordt geparsed, een vereist startblok wordt gezocht, pre/post hooks worden uitgevoerd en procedure/output blocks worden verschillend verwerkt.

Tijdens codegen houdt de klasse onder meer bij:

- generated code en additional code;
- compile-notes;
- typed dependencies met deduplicatie;
- gebruikte blocks en templates;
- dependency-provider stack voor contextafhankelijke inputs;
- head/tail sections voor procedurele code;
- block count met een waarschuwing boven 4000 blocks.

Onbekende of disabled blocks worden niet stil genegeerd: procedurele blocks leveren een warning op, output-blocks een error wanneer verwijdering nodig is. Exceptions worden vertaald naar compile-notes of een generatorfout.

### Axoli overname

- Gebruik een versioned intermediate representation (IR) tussen graph en Java, zodat Java-codegen en toekomstige andere backends dezelfde analyse delen.
- Registry-resolutie: built-ins, workspace plugins en project overrides met expliciete precedence.
- Genereer `Diagnostic { severity, blockId, path, message, fix }` en bewaar block-ID's in comments/source maps.
- Houd `usedBlocks`, `usedCapabilities`, `dependencies` en `generatedFiles` apart voor inzichtelijke builds.
- Gebruik pre/post passes voor imports, registraties, event wiring en resourcebestanden.
- Maak output- en statement-contexten typeveilig; valideer verbindingen vóór Java-emissie.
- Stop of markeer onbekende blocks afhankelijk van compatibiliteitsmodus; nooit stil laten verdwijnen in een release-build.

### Axoli-verbetering

MCreator's generator is rijk maar XML- en template-centrisch. Axoli moet codegen reproduceerbaar maken met een build manifest, schema-versie, input-hash, generator-versie en diagnostics-artifact. Daardoor kunnen agents exact terugvinden waarom twee runs verschillen.

## 6. RunClientAction: de dev-client is een pipeline, geen knop

### Wat MCreator doet

De actie markeert de Gradle-console als running vóór de generatie begint. Daarna worden resource-setup en base-generation uitgevoerd. De generator bepaalt de eigenlijke `run_client` Gradle-taak. Die taak wordt via de Gradle-console gestart; bij succes wordt de console verborgen, bij exceptions wordt de console vrijgegeven en wordt gelogd. De actie is alleen enabled wanneer de generator een run-client-taak heeft.

Belangrijk: deze klasse laat zien dat MCreator de Minecraft-dev-omgeving via de gegenereerde generator en Gradle-taak runt. Ze bevat geen hardcoded gebruikerscredentials. "Dev account" betekent dus een gecontroleerde ontwikkelprofiel/configuratie van de runomgeving, niet een accountwachtwoord in de IDE.

### Axoli-runcontract

Een Axoli Run moet altijd deze fasen rapporteren:

1. `preflight`: Java, wrapper, versie, geheugen, projectmap en poorten;
2. `generate`: workspace snapshot vastzetten en mod/resource-code genereren;
3. `prepare`: dependencies/assets/run-config/cache voorbereiden;
4. `launch`: projectgebonden `runClient` starten met dev-profiel en game directory;
5. `observe`: stdout/stderr, child-process lifecycle en Minecraft readiness detecteren;
6. `finish`: status, exit code, logs en reproduceerbaar manifest bewaren.

De Run-knop is disabled zolang preflight of validatie faalt. Een proces dat alleen Gradle start telt niet als geslaagde test; Axoli moet minimaal de dev-client readiness herkennen en de gegenereerde mod in de clientlog kunnen terugvinden.

### Veiligheidsgrens

Dev-accountgegevens mogen nooit in workspace JSON, logs, Git of generated source terechtkomen. Gebruik een lokaal profiel/username voor development en veilige OS-opslag voor eventuele tokens. De exacte NeoForge/Minecraft-versie blijft een open productkeuze tot de workspace deze expliciet vastlegt.

## 7. GradleErrorDecoder: foutdiagnose op statuscodes

### Wat MCreator doet

`GradleErrorDecoder` normaliseert eerst non-breaking spaces en analyseert stdout en stderr samen. De decoder werkt in een prioriteitsvolgorde: reobfuscation, netwerk, corrupte/verouderde caches, JVM-heap, ongeldige XMX/XMS, native JVM-crash, gameplay-crash en algemene build failure. Herkenbare fouten krijgen een getypeerde status en een passende dialoog. Runtime-crashes krijgen een aparte status zodat ze niet als Gradle-infrastructuurfout worden gepresenteerd. Extra helpers herkennen corrupte caches, een voorgestelde rerun en JMX-poortconflicten.

### Axoli overname

- Normaliseer logregels voor diagnose, maar bewaar de ruwe logs ook.
- Classificeer op `RunFailureCode` met prioriteit en bron (`stdout`, `stderr`, readiness, exit code).
- Geef per fout een herstelactie: wrapper opnieuw proberen, netwerk controleren, cache herstellen, geheugen verlagen, poort wijzigen, codeblock openen.
- Bewaar `runId`, workspace input-hash, Java/Gradle/NeoForge-versie en memory settings bij iedere run.
- Maak een logviewer met filters en een link van diagnostics naar het oorspronkelijke block of element.
- Scheid build failure, launch failure, client crash en user cancellation.

### Axoli-verbetering

Een decoder moet niet alleen een dialoog tonen maar een herstelbare run-state opleveren. Agents moeten een failed run kunnen reproduceren uit het manifest zonder credentials of machinepaden te lekken.

## 8. Geconsolideerde Axoli-modulemapping

| MCreator-bronpatroon | Axoli-doelmodule | Eerste implementatie-eis |
| --- | --- | --- |
| `BlocklyEditorType` | `EditorDefinitionRegistry` | procedure/GUI/overlay/item zijn aparte contracts |
| `BlocklyPanel` | `BlocklyWorkspaceController` | queued lifecycle, snapshot recovery, typed bridge |
| `BlocklyEditorToolbar` | `ToolboxDock` + `CommandPalette` | debounced search, templates, typed insertion |
| `ProcedureGUI` | `ElementEditorShell` | diagnostics, dependencies, validation en save-state |
| `BlocklyToCode` | `GraphAnalyzer` + `NeoForgeCodegen` | IR, generator registry, diagnostics, manifests |
| `RunClientAction` | `RunOrchestrator` | preflight -> generate -> launch -> readiness |
| `GradleErrorDecoder` | `RunDiagnostics` | typed failure codes, raw logs, repair actions |

## 9. Complete-overhaul checklist

### Product en architectuur

- [ ] Elk elementtype heeft een eigen editorcontract, serializer, validator en codegen/run-impact.
- [ ] De workspace heeft een versioned documentmodel met migrations en input-hash.
- [ ] UI-state, document-state, CRDT-state en process-state zijn gescheiden.
- [ ] Open keuzes over assetopslag, Blockly-API-dekking en licentie zijn zichtbaar als `OPEN`.

### Graphics en editor-UX

- [ ] Eén consistente Axoli-visuele taal voor Blockly, code, GUI/overlay en pixel art.
- [ ] Toolbox is doorzoekbaar, keyboard-bedienbaar, contextgevoelig en toont compatibiliteit.
- [ ] Blocks kunnen verplaatsen, verbinden, dupliceren, verwijderen, groeperen en undo/redo'en.
- [ ] GUI/overlay heeft palette, lagen, selectie, drag, resize handles, snap guides, z-order en assetvarianten.
- [ ] Item-, GUI-, overlay- en procedure-werkruimtes kunnen niet per ongeluk door elkaar worden geopend.
- [ ] Contrast, focus states, toetsenbordnavigatie en foutmeldingen zijn gecontroleerd.

### Blockly, variabelen en codegen

- [ ] Root/start block en editor-type worden vóór codegen gevalideerd.
- [ ] Statement-, value- en event-connectors zijn typeveilig.
- [ ] Variabelen hebben type, scope, default value, stable ID en rename/delete-beleid.
- [ ] Unknown/disabled blocks leveren diagnostics met block-ID op.
- [ ] Generated Java is reproduceerbaar, leesbaar en voorzien van source mapping.
- [ ] Dependencies, capabilities, templates en generated files worden in een build manifest opgeslagen.

### Run environment

- [ ] Preflight controleert Java, Gradle wrapper, Minecraft/NeoForge-versie, memory, disk en poorten.
- [ ] De gegenereerde NeoForge-workspace bevat een werkende `runClient` taak voor de gekozen versie.
- [ ] De run gebruikt een projectgebonden game directory en veilig dev-profiel zonder credentials in bestanden.
- [ ] Stdout/stderr blijven beschikbaar in de app; geen zichtbaar terminalvenster op Windows.
- [ ] Readiness detecteert dat de Minecraft-client werkelijk gestart is en de mod geladen is.
- [ ] Build-, launch-, crash- en cancel-statussen zijn afzonderlijk zichtbaar.
- [ ] Ten minste één end-to-end run test Blockly/Java-wijziging tot zichtbare clientuitkomst.

### Samenwerking en geheugen

- [ ] CRDT-documentmodel voor graph, tekst, assets en UI-layout is expliciet gekozen.
- [ ] Presence staat los van persisted documentdata.
- [ ] Gelijktijdige edits van hetzelfde block, variabele en pixel zijn getest.
- [ ] Elke agent schrijft handoff, verificatie en vervolg in de afgesproken vorm.
- [ ] `docs/OVERHAUL_LOG.md` blijft append-only en bevat geen credentials of machinegeheimen.
- [ ] Agents kunnen een besluit, bron-SHA en verificatie terugvinden zonder eerdere chatcontext.

### QA, security en release

- [ ] Unit tests dekken registry, schema, variable scopes, codegen diagnostics en error decoding.
- [ ] Integratietests dekken projectgeneratie, wrapper, `runClient` en log-readiness.
- [ ] E2E-test draait op een schone workspace met configureerbaar geheugen.
- [ ] Shared code wordt vóór uitvoering gesandboxed of expliciet begrensd.
- [ ] CI controleert documentlinks, formatting, tests, packaging en verboden artifacts.
- [ ] Release-build en desktop shortcut starten zonder extra terminalvenster.

## Vervolg voor de implementatie-agents

1. `run-devops` maakt het RunOrchestrator-contract en bewijst een echte NeoForge-dev-client-start op de gekozen workspaceversie.
2. `blockly-codegen` maakt het EditorDefinition/IR/diagnostics-contract en koppelt variabelen aan stable IDs.
3. `graphics-editor` herbouwt toolbox, canvas, GUI/overlay designer en statusfeedback rond die contracts.
4. `qa-debug` schrijft de run-flow E2E-test en de regressietests voor failure codes.
5. `collaboration-crdt` legt vast welke delen van het document per editor synchroniseren en hoe snapshots/migrations werken.

Elke stap moet de checklist bijwerken en een entry toevoegen aan `docs/OVERHAUL_LOG.md`.
