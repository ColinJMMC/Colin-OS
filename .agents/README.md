# Agents workspace

Deze map bevat de taakgerichte instructies voor agents die samen aan Axoli Creator werken. Houd elk bestand menselijk leesbaar, klein genoeg om gericht te laden en beperkt tot één verantwoordelijkheid. Gegenereerde output, build-artifacts en tijdelijke logs horen hier niet thuis.

## Rollen

Gebruik de volgende rollen als eigenaar van een taak. Een agent mag samenwerken met andere rollen, maar schrijft alleen in de bestanden die in de opdracht zijn toegestaan.

| Rol | Verantwoordelijkheid | Typische bestanden |
| --- | --- | --- |
| `product-knowledge-documentation` | MCreator-studie, productbeslissingen, teamgeheugen, handoffs | `.agents/`, `docs/` |
| `architecture-workflow` | Modulegrenzen, workspace lifecycle, element- en run-flow | `docs/`, architectuurmodules |
| `graphics-editor` | Visuele taal, Blockly/GUi/pixel-editor UX, toegankelijkheid | `styles.css`, frontend-editorbestanden |
| `blockly-codegen` | Blockmodel, toolbox, variabelen, XML/JSON-serialisatie, NeoForge-codegen | Blockly- en codegenmodules |
| `run-devops` | Gradle-wrapper, Java/NeoForge dev-client, packaging, updates | Tauri- en buildmodules |
| `collaboration-crdt` | Presence, relay, CRDT-documentmodel en reconnects | sync- en servermodules |
| `qa-debug` | Unit-, integratie- en end-to-end tests, logdiagnose | tests, `docs/`, debugmodules |
| `security-assets` | Credentials, sandboxing, assetopslag en licentiegrenzen | security-, asset- en licentiedocumentatie |

## Handoff-regels

Elke agent levert aan het einde van een taak een handoff op in de taakrespons en, wanneer de wijziging blijvend productkennis toevoegt, in `docs/OVERHAUL_LOG.md`.

Een handoff bevat altijd:

- doel en gebruikersprobleem;
- discipline-tags uit `AGENTS.md`;
- gewijzigde bestanden en de eigenaar daarvan;
- uitgevoerde verificatie, inclusief versie of commit waarop externe kennis is gebaseerd;
- bekende beperkingen en open productvragen;
- het kleinste logische vervolg voor de volgende agent.

Gebruik voor documentatie een vaste datum in ISO-formaat (`YYYY-MM-DD`) en noem de exacte agentrol. Schrijf geen claim als "werkt" wanneer alleen een statische inspectie is gedaan.

## Geheugenbeleid

`docs/OVERHAUL_LOG.md` is append-only teamgeheugen. Voeg nieuwe gebeurtenissen onderaan toe; herschrijf of verwijder oude entries niet. Een entry moet antwoord geven op: wat is veranderd, waarom, hoe is het gecontroleerd en wat moet hierna gebeuren.

`docs/MCREATOR_STUDY.md` is de actuele productkennislaag. Voeg nieuwe bronstudies toe met bron-URL, branch/commit, datum en de grens tussen observatie, Axoli-besluit en nog open vraag. MCreator-patronen mogen alleen op UX- en architectuurniveau worden vertaald; kopieer geen broncode of assets zonder licentiecontrole.

Agents mogen lokale projectdocumenten lezen, maar mogen geen ongedocumenteerde "mentale" context als waarheid behandelen. Bij een conflict geldt, in volgorde:

1. de nieuwste expliciete gebruikersinstructie;
2. `AGENTS.md`;
3. de nieuwste relevante entry in `docs/OVERHAUL_LOG.md`;
4. actuele ontwerpdocumentatie;
5. oudere handoffs en aannames.

Na een grote beslissing verwijst de volgende agent naar de log-entry in plaats van dezelfde studie opnieuw te reconstrueren. Bij twijfel: markeer de kennis als `OPEN`, benoem wat ontbreekt en doe geen stille aanname over NeoForge-versie, assetopslag, Blockly-dekking of licentie.

## Werkafspraken

- Lees eerst `AGENTS.md`, daarna de relevante rol- en productdocumentatie.
- Werk in kleine, toetsbare stappen en respecteer de toegestane-bestandenlijst.
- Gebruik bron-SHA's voor externe code-inspecties; "master" zonder datum is onvoldoende.
- Houd runtime-claims gescheiden van UI-mocks. Een geslaagde build bewijst niet dat de Minecraft-dev-client start.
- Laat bestaande documenten staan en voeg kennis toe in het juiste document of via een nieuwe log-entry.
- Vermeld conflicten tussen disciplines expliciet, bijvoorbeeld visuele feedback tegenover render- of sync-kosten.

## Bestandsnaamconventies

- Agentrol: `.agents/<rol>.md`, lowercase met koppeltekens.
- MDS/kennisdocument: `docs/<ONDERWERP>.md`, uppercase voor stabiele projectdocumenten.
- Handoff/playbook: `docs/<ONDERWERP>_WORKFLOW.md` of `.agents/<rol>-playbook.md`.
- Append-only historie: `docs/OVERHAUL_LOG.md`.
