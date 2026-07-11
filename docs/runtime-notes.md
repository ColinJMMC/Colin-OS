# Axoli runtime-notes

Bijgewerkt: 2026-07-11  
Eigenaar: MCreator-runtime agent  
Scope: uitsluitend src-tauri/src/main.rs

## Wat is bestudeerd

De runtime is gespiegeld aan de openbare MCreator-patronen in:

- [RunClientAction.java](https://github.com/MCreator/MCreator/blob/master/src/main/java/net/mcreator/ui/action/impl/gradle/RunClientAction.java)
- [GradleErrorDecoder.java](https://github.com/MCreator/MCreator/blob/master/src/main/java/net/mcreator/gradle/GradleErrorDecoder.java)
- De lokale bronreferentie in .reference/mcreator-source/, inclusief de NeoForge workspace-template.

Belangrijkste lessen:

1. MCreator bereidt resource- en codegeneratie voor voordat de run-task start.
2. De run-actie draait buiten de UI-thread en markeert de Gradle-console als actief totdat de task klaar is.
3. De NeoForge-template gebruikt client() als dev-client run-configuratie en leest MCREATOR_JVM_OPTIONS uit de omgeving.
4. De foutdecoder normaliseert output en maakt onderscheid tussen netwerkproblemen, kapotte caches, geheugenproblemen, ongeldige JVM-waarden, JVM-crashes, client-crashes en algemene buildfouten.
5. De console-output blijft beschikbaar voor diagnose; een succesvolle start is niet hetzelfde als een succesvolle Minecraft-run.

## Native keuzes

src-tauri/src/main.rs doet nu het volgende:

- schrijft alle door de frontend gegenereerde workspace-bestanden vóór de process-start;
- gebruikt de gegenereerde projectmap als current_dir;
- weigert absolute of parent-paden in gegenereerde bestanden en testmappen;
- gebruikt gradlew.bat op Windows en ./gradlew op Unix wanneer de opdracht Gradle/Gradle Wrapper is;
- geeft een duidelijke fout als de wrapper ontbreekt;
- zoekt Java in deze volgorde:
  - expliciete javaHome uit de command-payload;
  - AXOLI_JAVA_HOME, MCREATOR_JAVA_HOME en JAVA_HOME;
  - de bekende MCreator 2026.1/2026.2 JDK-mappen;
  - een Java executable op PATH;
- zet JAVA_HOME en de Java bin-map voor het child-process;
- gebruikt -Xms op de helft van het ingestelde maximum, met minimaal 512 MB, en -Xmx op de ingestelde maximumwaarde;
- zet de dev-account standaard op Dev, met optionele payloadwaarde username;
- publiceert account-, project-, game-directory- en geheugenwaarden ook als AXOLI_*/MCREATOR_* environment variables;
- start Windows-processen met CREATE_NO_WINDOW, zodat er geen extra terminalvenster verschijnt;
- pompt stdout en stderr gelijktijdig naar .axoli/run.log;
- schrijft machine-leesbare toestand naar .axoli/run-status.json;
- gebruikt .axoli/run.lock om dubbele Minecraft-runs te voorkomen en verwijdert een lock wanneer een eerder proces niet meer bestaat;
- bewaart alleen een begrensde output-tail in geheugen voor foutclassificatie, terwijl het volledige logbestand beschikbaar blijft.

De runtime blijft bewust onafhankelijk van de frontend. src/app.js hoeft alleen de bestaande run_minecraft_client({ project })-aanroep te blijven doen. De returnwaarde bevat extra diagnostische velden voor toekomstige UI/agents, maar bestaande callers mogen die negeren.

## Dev-account en NeoForge

De huidige frontend genereert een NeoForge ModDevGradle-run met client(). In de MCreator-template is de dev-user een eigenschap van de userdev run-configuratie; er is geen echte Microsoft-login nodig. Axoli legt de gekozen naam vast als Dev en geeft die daarnaast mee als:

- AXOLI_TEST_USERNAME
- MCREATOR_TEST_USERNAME
- ORG_GRADLE_PROJECT_username

De huidige build.gradle van de frontend gebruikt client(), MCREATOR_JVM_OPTIONS en expliciete `programArgument('--username')`/`programArgument('--uuid')`-waarden uit de native environment. Daarmee krijgt de offline dev-client dezelfde vaste identiteit bij iedere run. Er worden geen Microsoft-tokens of online credentials opgeslagen.

## Foutdiagnose

De native decoder is een kleine, UI-vrije vertaling van de categorieën uit MCreator:

- ongeldige Xms/Xmx;
- onvoldoende JVM-heap of native geheugen;
- ontbrekende netwerkverbinding of niet-resolvebare dependency;
- corrupte/incomplete Gradle-cache;
- JVM-crash buiten de normale Java-flow;
- runClient-crash;
- algemene Gradle/build-failure;
- succesvolle process-exit.

De decoder beslist alleen over de eindstatus. De volledige oorzaak staat in .axoli/run.log, inclusief de originele stdout/stderr-regels.

## Reproductie voor volgende agents

1. Controleer de frontend-payload bij window.__TAURI__ in src/app.js.
2. Genereer of exporteer een workspace met gradlew.bat, gradle/wrapper/gradle-wrapper.jar en een NeoForge build.gradle.
3. Roep run_minecraft_client aan met een absolute projectDir als de caller een specifieke workspace-locatie wil afdwingen; relatieve paden worden relatief aan de Axoli-app/current directory opgelost.
4. Controleer direct de returnwaarde voor pid, javaHome, logFile en statusFile.
5. Volg .axoli/run.log tijdens Gradle-downloads en Minecraft-start.
6. Lees .axoli/run-status.json na process-exit voor status, exitCode en de gecategoriseerde message.
7. Test zowel een ontbrekende wrapper als ontbrekende Java. Beide moeten vóór een zichtbare terminalstart falen met een duidelijke status.
8. Voer na wijzigingen cargo check uit vanuit src-tauri; voor een gebruikersbuild npm run app:build.

## Bekende grenzen en risico's

- De native runtime kan Gradle en Minecraft niet offline laten werken als dependencies nog niet lokaal gecachet zijn.
- De frontend leest tijdens een run `.axoli/run-status.json` en `.axoli/run.log` via `read_run_state` en werkt de Run-view periodiek bij. Tauri-events zijn daardoor nog niet nodig voor de huidige workflow.
- De run-lock voorkomt parallelle runs, maar biedt nog geen stop/cancel-command. Een volgende runtime-uitbreiding kan een stop_minecraft_client command toevoegen dat eerst het child-PID en daarna diens process tree beëindigt.
- De Java-versie wordt op aanwezigheid van bin/java(.exe) gecontroleerd, niet door de native laag tegen de NeoForge-versie te vergelijken. De huidige templates zijn gericht op Java 21; afwijkende versies worden door Gradle/NeoForge zelf gerapporteerd.
- De assetopslagstrategie en Blockly-API-dekking vallen buiten deze runtime-scope.

## Runtime follow-up 2026-07-11

De frontend gebruikt nu `read_run_state` om status en native log terug te lezen. De eerdere beperking dat alleen pre-launch logregels zichtbaar waren is daarmee opgelost. Een echte Minecraft client-ready status blijft een volgende verbetering; `running` betekent nu dat Gradle/NeoForge gestart is, terwijl `completed`/`failed` de process-exit classificeren.
