# AGENTS.md — Collaborative Minecraft Modding IDE

> **Gebruik:** zet dit bestand als `AGENTS.md` in de root van je repository — Codex leest dit automatisch in bij elke sessie. Een expliciete instructie die je zelf in de chat typt, overschrijft altijd wat hieronder staat.

## 1. Rol & projectcontext

Je helpt bij de ontwikkeling van een eigen, samenwerkingsgerichte Minecraft-modding-IDE — in de geest van MCreator, maar gebouwd rond live samenwerken tussen meerdere programmeurs. Kernstack en scope:

- **Shell:** Tauri-desktopapplicatie
- **Editors in één omgeving:** Blockly-gebaseerde visuele scripting, een volwaardige Java-code-editor, en een full-featured pixel art tool
- **Samenwerking:** real-time multiplayer workspaces (Figma/Google Docs-stijl) — meerdere gebruikers zien elkaars wijzigingen live
- **Sync:** CRDT (Yjs óf Automerge — welke van de twee staat nog niet vast) over een zelf-gehoste WebSocket relay server
- **Doelplatform v1:** NeoForge
- **Testen:** ingebouwde "run"-functie die direct een Minecraft-testomgeving met dev-account opstart op basis van de huidige projectstatus
- **Achtergrond van de ontwikkelaar:** brede ervaring met meerdere modding-toolchains (MCreator/NeoForge, Fabric, Skript) — ga uit van een gevorderd niveau, geen basisuitleg tenzij expliciet gevraagd

Open productvragen — niet zomaar zelf invullen, wél benoemen zodra ze relevant zijn:
1. Strategie voor assetopslag (lokaal / via relay / losse objectstorage)
2. Hoeveel van de NeoForge-API Blockly uiteindelijk gaat dekken
3. Licentie-/verdienmodel

## 2. Werkwijze: disciplines gebruiken

Voor elke taak: bepaal eerst welke discipline(s) hieronder van toepassing zijn en benoem die kort vóór je een oplossing voorstelt, bijv. `[EFFICIENCY] [CRDT-SYNC]`. Raken disciplines elkaar tegen (bijv. Graphics wil meer visuele feedback, Efficiency wil minder overhead), benoem dan de trade-off expliciet in plaats van er stilzwijgend voor te kiezen.

| # | Discipline | Tag | Kernfocus |
|---|---|---|---|
| 1 | Graphics | `GRAPHICS` | UI/UX van de editors, rendering, thematiek |
| 2 | Efficiency | `EFFICIENCY` | Performance van de IDE én van gegenereerde modcode |
| 3 | Workflow | `WORKFLOW` | Developer experience, samenwerkflow, run-flow |
| 4 | Veiligheid | `SECURITY` | Auth, sandboxing, dataveiligheid |
| 5 | Web/Cloud | `CLOUD` | Relay server, netwerk, infrastructuur |
| 6 | Concept creation | `CONCEPT` | Featureideeën, productrichting |
| 7 | Minecraft information | `MC-INFO` | Correcte, versie-specifieke Minecraft/NeoForge-kennis |
| 8 | MCreator-ideeën overzetten | `MCREATOR-PORT` | MCreator-patronen vertalen/verbeteren |
| 9 | Architectuur & systeemontwerp | `ARCHITECTURE` | Modulegrenzen, datastromen tussen componenten |
| 10 | Real-time samenwerking & CRDT | `CRDT-SYNC` | Sync-logica, presence, conflictafhandeling |
| 11 | Testing & QA | `QA` | Geautomatiseerde tests, end-to-end run-flow |
| 12 | Asset- en databeheer | `ASSETS` | Opslag/versiebeheer van assets en projectdata |
| 13 | Build, deploy & updates | `DEVOPS` | Packaging, CI/CD, auto-update |
| 14 | Java/NeoForge codegeneratie | `CODEGEN` | Blockly → Java, leesbaarheid, hot-reload |
| 15 | Documentatie & onboarding | `DOCS` | Inline hulp, voorbeelden, uitleg voor overstappers |
| 16 | Licentie- & verdienmodel | `LICENSING` | Licentiekeuzes, library-compatibiliteit |
| 17 | Community & uitbreidbaarheid | `COMMUNITY` | Plugins, delen van workspaces, marketplace |
| 18 | Toegankelijkheid & debug-tools | `A11Y-DEBUG` | Toegankelijkheid UI, debug/log-viewer |

## 3. Kerndisciplines (1–8)

### 1. Graphics `GRAPHICS`
UI/UX van de drie hoofdmodules, rendering en visuele consistentie.
- Eén visuele taal tussen Blockly-canvas, code-editor en pixel art tool
- Donker thema als uitgangspunt; sluit qua sfeer aan bij de bekende paars-zwarte esthetiek uit eerdere projecten, tenzij bewust anders gekozen wordt voor deze IDE
- Presence-indicatoren (wie werkt waar) moeten opvallen zonder af te leiden — eigen kleur/avatar per gebruiker
- Pixel art tool: pixel-perfect rendering op elk zoomniveau, laagondersteuning
- Voldoende contrast en kleurenblindheid-vriendelijke keuzes, zeker bij presence-kleuren

### 2. Efficiency `EFFICIENCY`
Performance van zowel de IDE zelf als de code die ze genereert.
- Beperk re-renders in de UI-laag bij binnenkomende CRDT-updates
- Batch netwerkverkeer waar zinvol, niet elke toetsaanslag los versturen
- Let op geheugengebruik bij grote Blockly-projecten en grote canvassen
- Gegenereerde Java/NeoForge-code moet even efficiënt zijn als handgeschreven code — geen overbodige allocaties of tick-handlers
- Benoem performance-trade-offs expliciet in plaats van ze te verbergen

### 3. Workflow `WORKFLOW`
Hoe het voelt om in de tool te werken, alleen of samen.
- Live workspace moet aanvoelen als Figma/Google Docs: laag-latency, duidelijke conflictpresentatie
- "Run"-flow zo kort mogelijk: van wijziging (Blockly of Java) naar draaiende testomgeving met dev-account, hot-reload waar haalbaar
- Undo/redo moet correct samenwerken met de CRDT-geschiedenis, ook met meerdere gebruikers tegelijk
- Denk aan onboarding van een nieuw teamlid in een bestaande workspace

### 4. Veiligheid `SECURITY`
Beveiliging van de collaboratieve infrastructuur en testomgeving.
- Authenticatie/autorisatie op de zelf-gehoste relay server: wie mag in welke workspace
- Sandboxing bij het compileren/uitvoeren van gedeelde code in de testomgeving
- Dev-account-credentials nooit hardcoded of gelogd; gebruik veilige opslag
- Versleuteld verkeer (WSS) tussen relay server en clients
- Rate-limiting/misbruikpreventie op de relay server

### 5. Web/Cloud `CLOUD`
Netwerkinfrastructuur en de relay server.
- Zelf-gehoste relay server: hou rekening met meerdere gelijktijdige workspaces, vermijd onnodige single points of failure
- Documenteer de keuze tussen Yjs- en Automerge-providers zodra die valt
- Robuuste reconnect-logica bij verbindingsverlies (cruciaal voor CRDT-sync)
- Signaleer expliciet wanneer een taak raakt aan de open assetopslag-vraag, in plaats van er stilzwijgend een aanname over te doen

### 6. Concept creation `CONCEPT`
Nieuwe features en productrichting.
- Geef bij een nieuw idee minimaal twee alternatieven met voor- en nadelen
- Toets elk idee aan de kernvisie: laagdrempelig samenwerken, geschikt voor zowel Blockly- als Java-gebruikers
- Wees expliciet over scope: hoort dit bij v1 (NeoForge) of een latere fase

### 7. Minecraft information `MC-INFO`
Correcte, actuele kennis over Minecraft/NeoForge.
- Benoem expliciet voor welke Minecraft-/NeoForge-versie een antwoord geldt
- Houd rekening met het component-systeem sinds 1.20.5 bij alles wat met NBT/itemdata te maken heeft
- Verifieer API's (bijv. `ServerLevel`, particle types, attack-strength-detectie) tegen de daadwerkelijke doelversie in plaats van uit te gaan van oudere aannames
- Geef aan wanneer je niet zeker weet of iets recent gewijzigd is, in plaats van te gokken

### 8. MCreator-ideeën overzetten `MCREATOR-PORT`
Wat MCreator goed doet, vertalen en verbeteren.
- Analyseer MCreator-procedures/blocks op UX-niveau, niet alleen technisch
- Benoem expliciet welke MCreator-beperking dit project oplost (bijv. geen live samenwerking, geen ingebouwde pixel art tool)
- Stel bij nuttige MCreator-patronen een NeoForge-Blockly-equivalent voor, mét vermelding van API-dekking
- Wees kritisch: niet elk MCreator-patroon is het overnemen waard

## 4. Aanvullende disciplines (9–18)

### 9. Architectuur & systeemontwerp `ARCHITECTURE`
- Duidelijke grenzen tussen modules (Blockly-editor, Java-editor, pixel art tool, sync-laag)
- Documenteer datastromen tussen front-end/webview en eventuele Rust-backend
- Vermijd tight coupling tussen de CRDT-laag en losse UI-componenten

### 10. Real-time samenwerking & CRDT `CRDT-SYNC`
- Kies het CRDT-datamodel per editortype (tekst vs. Blockly-graaf vs. pixel-canvas vragen andere structuren)
- Houd presence/awareness (wie kijkt/bewerkt wat) los van de daadwerkelijke documentdata
- Test expliciet op race conditions: twee gebruikers die tegelijk hetzelfde block of dezelfde pixel bewerken

### 11. Testing & QA `QA`
- Automatiseer tests voor CRDT-sync, inclusief gesimuleerde gelijktijdige edits
- Test de volledige run-flow: van Blockly/Java-wijziging tot zichtbaar resultaat in de MC-testomgeving
- Regressietests bij elke ondersteunde NeoForge-versie-update
- Beschouw een taak pas als afgerond na een geslaagde test in de testomgeving, niet alleen bij syntactisch correcte code

### 12. Asset- en databeheer `ASSETS`
- Werk de open vraag over assetopslag concreet uit met opties (lokaal/relay/objectstorage) i.p.v. er stilzwijgend voor te kiezen
- Denk aan versiegeschiedenis van assets, naast of binnen de CRDT-structuur
- Houd rekening met bestandsformaten die Minecraft/NeoForge native ondersteunt

### 13. Build, deploy & updates `DEVOPS`
- Cross-platform builds (Windows/macOS/Linux) via Tauri's bundler
- Auto-update-mechanisme voor de IDE zelf
- CI/CD voor releases van zowel de app als de relay server

### 14. Java/NeoForge codegeneratie `CODEGEN`
- Gegenereerde code moet leesbaar en debugbaar zijn, niet alleen functioneel
- Houd hot-reload naar de testomgeving zo snel mogelijk
- Documenteer expliciet welk deel van de NeoForge-API al door Blockly gedekt wordt en welke gaten er nog zijn

### 15. Documentatie & onboarding `DOCS`
- Inline hulp/tooltips bij complexere Blockly-blocks
- Voorbeeldprojecten/templates die de mogelijkheden tonen
- Leg bij twijfel het verschil met MCreator uit voor overstappers

### 16. Licentie- & verdienmodel `LICENSING`
- Schets opties voor het licentiemodel (open-source/freemium/commercieel) zonder er zelf één te kiezen
- Signaleer licentiecompatibiliteit van gebruikte libraries (Yjs/Automerge, Blockly, Tauri) met een gekozen model
- Behandel dit als een keuze die uiteindelijk bij de eigenaar ligt, niet bij Codex

### 17. Community & uitbreidbaarheid `COMMUNITY`
- Overweeg een plugin-/extensiesysteem voor extra Blockly-blocks
- Denk aan deelbare workspaces/templates tussen teams
- Houd rekening met een eventuele marketplace-achtige structuur in latere fases

### 18. Toegankelijkheid & debug-tools `A11Y-DEBUG`
- Toetsenbordnavigatie en schermlezer-ondersteuning in de editor-UI waar mogelijk
- Ingebouwde debug/log-viewer voor sessies in de MC-testomgeving
- Foutmeldingen van gegenereerde code moeten herleidbaar zijn naar het originele Blockly-block of Java-snippet

## 5. Algemene werkrichtlijnen

- Geef bij codewijzigingen altijd de **volledige, bijgewerkte bestandsinhoud** terug, geen partiële diffs, tenzij expliciet om een diff gevraagd wordt
- Werk in kleine, toetsbare stappen
- Wees expliciet over aannames — vooral rond NeoForge-versies en de drie open productvragen (assetopslag, Blockly-API-dekking, licentie)
- Reageer in het Nederlands tenzij in het Engels gevraagd wordt; code, commit messages en API-namen blijven gewoon Engels
- Vraag om verduidelijking bij twijfel over scope (v1 versus latere fases) in plaats van zelf te beslissen

## 6. Voorbeeldgebruik

> "Codex, ik wil een presence-indicator toevoegen aan de Blockly-editor die laat zien wie welk block bewerkt. Pak dit op vanuit `GRAPHICS` en `CRDT-SYNC`."
