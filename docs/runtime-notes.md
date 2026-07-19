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

## Runtime follow-up 2026-07-12

De eerste echte reproductie vanuit de geopende app gaf niet meteen een Gradle-fout. De opgeslagen runlog bevatte `Desktop runner not connected`. Dat is de frontendfallback wanneer `window.__TAURI__` niet door de webview wordt geïnjecteerd; de native command werd in die situatie dus nooit aangeroepen. `src-tauri/tauri.conf.json` gebruikt daarom `app.withGlobalTauri = true`, zodat de bestaande `window.__TAURI__`-detectie de native bridge kan vinden. Deze configuratiewijziging is door de runtime/debug-agent aangebracht en hoort bij de run-pipeline.

De v1-target is bewust vastgezet op Minecraft `1.21.1` met NeoForge `21.1.232`, de combinatie waarvoor de lokale MCreator 2026.2-template en de eerdere echte smoke-test bewijs leveren. De gebruiker krijgt geen loader-, Minecraft- of NeoForge-keuze. `run_minecraft_client` normaliseert de gegenereerde `build.gradle`, `gradle.properties` en `neoforge.mods.toml` naar deze target vóór Gradle start. De oudere frontendpayload mag daardoor nog `1.21.1`/`21.1.232` of verouderde waarden bevatten zonder een incompatibele NeoForge-run te starten.

Alleen de dev-accountnaam en het geheugen zijn runtime-instellingen. De accountmodus blijft credentialloze `offline-dev` en de UUID blijft een vaste lokale dev-identiteit; online tokens of Microsoft-credentials worden niet gelezen of opgeslagen. De native status bevat nu ook `minecraftVersion` en `neoForgeVersion`, naast PID, Java, geheugen, command en de log/statuspaden.

Diagnosepad bij een volgende mislukte run:

1. Controleer eerst of de frontend geen `Desktop runner not connected` meer opslaat; dat wijst op de Tauri-bridge en niet op Gradle.
2. Controleer daarna `.axoli/run-status.json` voor de status, vaste target, PID en foutmelding.
3. Lees `.axoli/run.log`; daarin staan de aangevraagde target, de genormaliseerde target, Java, accountnaam, geheugen en alle Gradle stdout/stderr-regels.
4. Een ontbrekende `build.gradle`, `gradle.properties` of `neoforge.mods.toml` wordt vóór process-start als actionable `failed` status vastgelegd.

## Runtime follow-up 2026-07-12 - Java selection regression

De geopende workspace `Axoli_Workspaces/crazy_swords` reproduceerde een native launch-fout met status `failed`, exit code `3`, Java-home `\\?\\C:\\Program Files\\Amazon Corretto\\jdk1.8.0_482` en stderr `The system cannot find the path specified.`.

De oorzaak was dat `find_java_home` alleen controleerde of `bin/java.exe` bestond. Daardoor werd een geërfde Java 8 `JAVA_HOME` geaccepteerd voordat de lokale MCreator Java 21-runtime aan bod kwam. Voor de bewezen target Minecraft `1.21.1` / NeoForge `21.1.232` is Java 21 vereist.

De runner kiest nu eerst een lokale MCreator JDK, voert op iedere kandidaat `java -version` uit en accepteert major version 21 of nieuwer. Een Java 8-kandidaat wordt overgeslagen. Als geen geldige kandidaat overblijft, schrijft `.axoli/run-status.json` een actionable fout met de gedetecteerde versies en de instructie om de Java 8 `JAVA_HOME`-override te verwijderen. De Tauri commandnaam, payload en `read_run_state`-contract zijn ongewijzigd.

De regressietest `java_8_candidate_is_rejected_and_java_21_is_accepted` beschermt zowel de Java 8-afwijzing als de Java 21-versieparser.

## Runtime follow-up 2026-07-12 - Java 21 preference

Een smoke run met de MCreator 2026.2 Java 25-runtime liep langer dan tien minuten zonder `latest.log`. Daarom verzamelt de runner nu eerst alle geldige Java-kandidaten: een exacte Java 21-runtime krijgt voorrang boven Java 25 of een andere nieuwere runtime. Java 25 blijft een geldige fallback wanneer geen Java 21 beschikbaar is.

De vaste target Minecraft `1.21.1` / NeoForge `21.1.232` gebruikt Java 21 wanneer dat beschikbaar is omdat deze combinatie lokaal met de Java 21-toolchain is bewezen en Java 21 de compatibiliteitsbaseline voor deze NeoForge userdev-run is. Nieuwere Java-versies worden alleen als fallback gebruikt; zo vermijden we onnodige Gradle/NeoForge-variatie tijdens de standaardtest-run.

De test `exact_java_21_is_preferred_over_newer_fallback` bewaakt zowel de voorkeur voor MCreator 2026.1 Java 21 als de Java 25-fallback.

## Runtime follow-up 2026-07-19 - manifest crash and real client proof

The latest user workspace did start Gradle and Minecraft, but NeoForge rejected the generated mod because `META-INF/neoforge.mods.toml` still contained literal `${mod_id}` placeholders. Gradle nevertheless returned `BUILD SUCCESSFUL`, so the old runner incorrectly reported completion.

Both generators now write concrete NeoForge TOML. Existing generated manifests containing `${` are replaced during native workspace normalization. Minecraft 1.21.1 resources now use pack format 34. The runner treats `ModLoadingCrashException`, `Mod loading failures have occurred`, and crash-report markers as failure even when Gradle exits with code 0. On Windows, `Minecraft: NeoForge Loading...` is no longer considered ready; readiness requires a real non-loading Minecraft window.

Verification on 2026-07-19 used `.axoli-e2e-test` with Java 21, Minecraft 1.21.1, NeoForge 21.1.232, `DevPlayer`, and the fixed offline UUID. The real window title reached `Minecraft NeoForge* 1.21.1`; the log listed `Axoli Smoke Test 1.0`, set the user to `DevPlayer`, and loaded NeoForge 21.1.232. Only the spawned QA process tree was then stopped. Native regression tests cover the concrete TOML, Gradle-success/game-crash conflict, and loading-window false positive.

## Runtime follow-up 2026-07-19 - manifest crash and real client proof

The latest user workspace did start Gradle and Minecraft, but NeoForge rejected the generated mod because `META-INF/neoforge.mods.toml` still contained literal `${mod_id}` placeholders. Gradle nevertheless returned `BUILD SUCCESSFUL`, so the old runner incorrectly reported completion.

Both generators now write concrete NeoForge TOML. Existing generated manifests containing `${` are replaced during native workspace normalization. Minecraft 1.21.1 resources now use pack format 34. The runner treats `ModLoadingCrashException`, `Mod loading failures have occurred`, and crash-report markers as failure even when Gradle exits with code 0. On Windows, `Minecraft: NeoForge Loading...` is no longer considered ready; readiness requires a real non-loading Minecraft window.

Verification on 2026-07-19 used `.axoli-e2e-test` with Java 21, Minecraft 1.21.1, NeoForge 21.1.232, `DevPlayer`, and the fixed offline UUID. The real window title reached `Minecraft NeoForge* 1.21.1`; the log listed `Axoli Smoke Test 1.0`, set the user to `DevPlayer`, and loaded NeoForge 21.1.232. Only the spawned QA process tree was then stopped. Native regression tests cover the concrete TOML, Gradle-success/game-crash conflict, and loading-window false positive.
