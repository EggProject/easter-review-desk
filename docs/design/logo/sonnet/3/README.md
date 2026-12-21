# R-jelölő

Tervező modell: sonnet

## Ötlet

Az R betű, amelynek kerek hasa egy arany jelölődoboz: a felülvizsgálat (Review) kezdőbetűje és a megjelölt hely egy forma. A szaffír szár és láb adja a vázat, az arany doboz azt, ahová a döntés kerül. Nincs csempe, a betű önmagában áll.

## Használt EggProject tokenek

- `--ep-blue-600` #2E5BE0 — a szaffír márkahang
- `--ep-blue-400` #7E9EF5 — a szaffír világosabb foka sötét háttéren
- `--ep-yolk-500` #E3B563 — arany, a cselekvés színe
- `--ep-ink-900` #0A1230 — a felirat színe világos papíron
- `--ep-paper-200` #ECE7DA — a felirat színe sötét grafiton (a sötét téma szövegszíne)

## Fájlok és használat

- A világos háttérhez a `mark.svg` és `logo.svg` (szaffír `#2E5BE0`) való. A szaffír `#2E5BE0` sötét grafiton gyenge kontrasztú, ezért sötét háttérre a `mark-inverse.svg` és a `logo-inverse.svg` van (szaffír `#7E9EF5`, felirat `#ECE7DA`). Az `icon-*.png` fájlok a világos változatból készültek.
- `mark.svg`: csak a jel (128×128), `logo.svg`: jel és a `Review Desk` felirat (Roboto 500, kontúrozott útvonalak, nincs `<text>`).
- `icon-16.png`, `icon-32.png`, `icon-48.png`, `icon-128.png`: a jel valódi Chrome-ban (Playwright) renderelve, pontos méretben, átlátszó háttéren.
