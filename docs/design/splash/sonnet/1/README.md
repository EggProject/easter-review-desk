# 1. Kettéosztott képernyő

**Tervező modell:** sonnet

## Az ötlet

A teljes képernyő egy összehasonlító nézet: bal oldalt sötét tinta, jobb oldalt világos papír, és a kettő határa pontosan a szóvédjegy arany vonala (a „Review | Desk” közti választó). A logó középre van igazítva, a „Review” krémszínnel a sötét felen áll, a „Desk” tintaszínnel a papíron. Így a logó saját csúszkája lesz a képernyő csúszkája, és a splash minden témán és kijelzőn ugyanaz. Telefonon a logó majdnem teljes szélességű, a határ jobbra tolódik.

## Mi mozog és miért

Betöltéskor a papír fél jobbról beúszik a helyére (800 ms, `--ep-ease-out`), majd a határ lassan, kis úton ide-oda jár (3,2 s, `--ep-ease-in-out`, alternate, végtelen), mintha a reviewer az összehasonlító csúszkát tologatná. A mozgás jelzi, hogy az app dolgozik, és mivel a betöltési idő ismeretlen, ciklikus. Nincs pattanás, rázkódás, forgás vagy részecske.

## Felhasznált EggProject tokenek

- `--ep-ink-900` `#0A1230` (háttér, szöveg a világos félen)
- `--ep-paper-50` `#FBF9F4` (papír háttér)
- `--ep-paper-200` `#ECE7DA` (szöveg a sötét felen, a jel papír fele)
- `--ep-blue-600` `#2E5BE0` (a jel zafír fele)
- `--ep-yolk-500` `#E3B563` (arany választóvonal és fogantyú)
- `--ep-ease-out` `cubic-bezier(0.22, 1, 0.36, 1)`, `--ep-ease-in-out` `cubic-bezier(0.65, 0, 0.35, 1)`

A splash nem függ a témától: a színek rögzített értékek, nincs `data-theme`, nincs külső kérés (se betűtípus, se kép). A szóvédjegy a kiválasztott logó beágyazott SVG-útvonala, alakja változatlan. Csak CSS-animáció van, JS egyáltalán nincs. `prefers-reduced-motion: reduce` esetén az animált fájl pixelre ugyanazt mutatja, mint a statikus.

## Fájlméretek

- `static.html`: 6895 bájt
- `animated.html`: 7270 bájt
