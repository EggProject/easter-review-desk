# 5. Futószalag

**Tervező modell:** sonnet

## Az ötlet

A Review Desk dolgozata nem áll meg: a felülvizsgálandó anyagok (itt a jel apró másolatai) végtelen futószalagon haladnak el az íróasztal, vagyis a középen álló logó mellett. A logó mozdulatlan és mindig teljesen olvasható, a mozgás mellette zajlik, ezért az app betöltésének hosszától függetlenül nyugodt és érthető. A sorok a szélek felé elhalványulnak, így a kép nem zsúfolt.

## Mi mozog

Négy sor jelcsempe halad vízszintesen, egyenletes sebességgel: a közeli két sor ellentétes irányba, a távolabbi két sor halványabban, szintén ellentétesen. Egy ciklus alatt minden sor pontosan egy mintaperiódust (192 képpontot) tesz meg, így a ciklus vége megegyezik az elejével. A mozgás csak `transform`, nincs lassulás vagy megállás. A ciklus 4000 ms. Csökkentett mozgásnál a sorok állnak.

## Erre épít az 1. körből

A 3. (sonnet) és a 8. (fable) terv csúszkás töltésjelzőjére, a „mozgás egy kis területen” elvvel, de itt a jelzés nem oda-vissza jár, hanem folyamatos és végtelen.

## Felhasznált tokenek

- `--ep-paper-50` `#FBF9F4` (háttér)
- `--ep-ink-900` `#0A1230` (szöveg, a jel gyűrűje)
- `--ep-paper-200` `#ECE7DA` (a jel papír fele)
- `--ep-yolk-500` `#E3B563` (vonal és fogantyú)
- `--ep-blue-600` `#2E5BE0` (a jel zafír fele)

## Méretek

- animated.html: 7364 bájt
- static.html: 7091 bájt

## Technikai megjegyzés

A csempesor egyetlen SVG `<pattern>`, ezért kevés a jelölés. Csak CSS-animáció (`transform`), időzítő nélkül, külső kérés nélkül. Minden animáció `infinite`.
