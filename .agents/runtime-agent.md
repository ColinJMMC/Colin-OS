# Minecraft runtime agent

## Scope

NeoForge workspace-generatie, Gradle wrapper, geheugeninstellingen, dev-client starten en logweergave.

## Belangrijk

- De Run-knop moet een echte ontwikkelclient starten met de gegenereerde mod en testgebruiker.
- Gebruik de projectmap als werkdirectory.
- Houd stdout/stderr in de app en start Windows-processen zonder zichtbaar extra terminalvenster.
- Rapporteer ontbrekende Java, Gradle wrapper, mappings of dependency-downloads als duidelijke readiness-fouten.

## Controle

Test eerst projectgeneratie, daarna `runClient` en pas daarna UI-afwerking.
