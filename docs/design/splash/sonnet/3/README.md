# 3. A csúszka mint betöltésjelző

**Tervező modell:** sonnet

## Az ötlet

Sötét tintán áll a teljes logó (a sötét változat, krémszínű szöveggel), alatta egy vékony vízszintes sáv, amelyen az arany fogantyú vezet: bal oldalán a zafírkék kitöltés, jobb oldalán a halvány papírszín. Az összehasonlító csúszka így maga a határozatlan idejű betöltésjelző, és a jel fogantyúját ismétli. A logó nyugodt marad, a mozgás egyetlen, jól érthető elemre korlátozódik.

## Mi mozog és miért

A fogantyú a sávon balról jobbra és vissza jár (2,4 s, `--ep-ease-in-out`, alternate, végtelen), a zafírkék kitöltés a fogantyú közepéig követi. Mivel a betöltési idő ismeretlen, a sáv nem mutat százalékot, csak azt, hogy az app dolgozik. A statikus és a csökkentett mozgású állapotban a fogantyú a sáv felénél áll.

## Felhasznált EggProject tokenek

- `--ep-ink-900` `#0A1230` (háttér, szöveg a világos félen)
- `--ep-paper-200` `#ECE7DA` (szöveg, a jel papír fele, a sáv halvány vége 25% átlátszósággal)
- `--ep-blue-600` `#2E5BE0` (a jel zafír fele)
- `--ep-yolk-500` `#E3B563` (arany választóvonal és fogantyú)
- `--ep-ease-out` `cubic-bezier(0.22, 1, 0.36, 1)`, `--ep-ease-in-out` `cubic-bezier(0.65, 0, 0.35, 1)`

A splash nem függ a témától: a színek rögzített értékek, nincs `data-theme`, nincs külső kérés (se betűtípus, se kép). A szóvédjegy a kiválasztott logó beágyazott SVG-útvonala, alakja változatlan. Csak CSS-animáció van, JS egyáltalán nincs. `prefers-reduced-motion: reduce` esetén az animált fájl pixelre ugyanazt mutatja, mint a statikus.

## Fájlméretek

- `static.html`: 6873 bájt
- `animated.html`: 7170 bájt
