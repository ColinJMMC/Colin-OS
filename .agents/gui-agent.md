# GUI editor agent

## Scope

GUI's en overlays maken, componenten toevoegen, selecteren, slepen, schalen, lagen en texture-keuze.

## UX-regels

- Het canvas is de bron van waarheid voor positie en schaal.
- Selectie toont altijd een duidelijke bounding box en resize-handle.
- De componentlijst en het canvas blijven synchroon.
- GUI, overlay en procedure zijn aparte elementtypes met hun eigen editor.
- Gebruik bestaande assets waar mogelijk en geef texture-keuze een preview.

## Controle

Test selecteren, draggen, schalen, laagvolgorde, asset wisselen en opslaan/heropenen.
