# 2. A két állapot találkozik

**Tervező modell:** sonnet

## Az ötlet

Világos papíron a jel két fele külön érkezik: a kék fél balról, a papír fél jobbról, aztán az arany csúszka és a fogantyú összefogja őket, végül a szóvédjegy két szava és a választóvonal jelenik meg. A felépülés az összehasonlító nézet születését meséli el, a logó ugyanaz marad a végén, mint a statikus változatban. Ez a legcsendesebb koncepció: nincs külön betöltésjelző, csak maga a márka.

## Mi mozog és miért

A felépülés egyszer játszódik le, 0,7 s hosszú lépésekben (`--ep-ease-out`, eltolás 18 px, halványodás, skálázás): jel két fele, arany vonal, fogantyú, szavak, szóközi vonal. Utána a fogantyú két nyila lassan széthúzódik és visszatér (1,6 s, `--ep-ease-in-out`, alternate, végtelen), ez jelzi, hogy az app még tölt, és a betöltés hosszától függetlenül nyugodt marad.

## Felhasznált EggProject tokenek

- `--ep-ink-900` `#0A1230` (szöveg és a fogantyú gyűrűje)
- `--ep-paper-50` `#FBF9F4` (papír háttér)
- `--ep-paper-200` `#ECE7DA` (a jel papír fele)
- `--ep-blue-600` `#2E5BE0` (a jel zafír fele)
- `--ep-yolk-500` `#E3B563` (arany választóvonal és fogantyú)
- `--ep-ease-out` `cubic-bezier(0.22, 1, 0.36, 1)`, `--ep-ease-in-out` `cubic-bezier(0.65, 0, 0.35, 1)`

A splash nem függ a témától: a színek rögzített értékek, nincs `data-theme`, nincs külső kérés (se betűtípus, se kép). A szóvédjegy a kiválasztott logó beágyazott SVG-útvonala, alakja változatlan. Csak CSS-animáció van, JS egyáltalán nincs. `prefers-reduced-motion: reduce` esetén az animált fájl pixelre ugyanazt mutatja, mint a statikus.

## Fájlméretek

- `static.html`: 6353 bájt
- `animated.html`: 7313 bájt
