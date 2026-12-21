# Két állapot

Tervező modell: sonnet

## Ötlet

A jel két félből áll: balra szaffír, jobbra arany, köztük keskeny rés és egy összehasonlító csúszka fogantyúja. Ez a két állapot egymás melletti összevetése (előtte és utána), a termék egyik fő mozdulata. Az arany és a szaffír páros a márka két hangja.

## Használt EggProject tokenek

- `--ep-blue-600` #2E5BE0 — a szaffír márkahang
- `--ep-yolk-500` #E3B563 — arany, a cselekvés színe
- `--ep-paper-50` #FBF9F4 — a váltó fogantyúja
- `--ep-ink-900` #0A1230 — a felirat színe világos papíron
- `--ep-paper-200` #ECE7DA — a felirat színe sötét grafiton (a sötét téma szövegszíne)

## Fájlok és használat

- A jel két telt színfelületből áll, ezért világos és sötét háttéren is olvasható, nincs `mark-inverse.svg`. A felirat színe miatt van `logo-inverse.svg` (sötét grafitra: világos felirat).
- `mark.svg`: csak a jel (128×128), `logo.svg`: jel és a `Review Desk` felirat (Roboto 500, kontúrozott útvonalak, nincs `<text>`).
- `icon-16.png`, `icon-32.png`, `icon-48.png`, `icon-128.png`: a jel valódi Chrome-ban (Playwright) renderelve, pontos méretben, átlátszó háttéren.
