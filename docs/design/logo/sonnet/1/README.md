# Jelölt hely

Tervező modell: sonnet

## Ötlet

A szaffír csempe egy képernyőképet idéz, benne egy arany jelölődoboz, amilyet a felülvizsgáló a képre húz. A doboz sarkán arany sorszámjelvény ül: ez a megjelölt hely, ahol a felülvizsgálat dolgozik. A jel kevés, vastag formából áll, ezért 16 px-en is felismerhető.

## Használt EggProject tokenek

- `--ep-blue-600` #2E5BE0 — a szaffír márkahang
- `--ep-yolk-500` #E3B563 — arany, a cselekvés színe
- `--ep-ink-900` #0A1230 — a felirat színe világos papíron
- `--ep-paper-200` #ECE7DA — a felirat színe sötét grafiton (a sötét téma szövegszíne)

## Fájlok és használat

- A jel a csempe miatt világos és sötét háttéren is olvasható, ezért nincs `mark-inverse.svg`. A felirat színe miatt van `logo-inverse.svg` (sötét grafitra: világos felirat).
- `mark.svg`: csak a jel (128×128), `logo.svg`: jel és a `Review Desk` felirat (Roboto 500, kontúrozott útvonalak, nincs `<text>`).
- `icon-16.png`, `icon-32.png`, `icon-48.png`, `icon-128.png`: a jel valódi Chrome-ban (Playwright) renderelve, pontos méretben, átlátszó háttéren.
