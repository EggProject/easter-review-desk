# 1. Jelölt R

## Az ötlet

A Review Deskben a munka azzal kezdődik, hogy a bíráló bekeretez egy helyet a képen. Ez a jel egy R betű, amelynek az öble maga a jelölőkeret: az arany doboz a megjelölt hely, alatta a két világos láb teszi betűvé. Így a jel egyszerre a termék kezdőbetűje és a termék legfontosabb mozdulata. Az arany ott van, ahol cselekszel, a zafír lap a márka hangja.

## Színek (EggProject tokenek)

| Token | Hex | Hol |
| --- | --- | --- |
| `--ep-blue-600` | `#2E5BE0` | a zafír lap, és a Desk szó a világos logóban |
| `--ep-yolk-500` | `#E3B563` | az arany jelölőkeret (az R öble) |
| `--ep-paper-50` | `#FBF9F4` | az R szára és lába |
| `--ep-ink-900` | `#0A1230` | a Review szó a világos logóban |
| `--ep-paper-200` | `#ECE7DA` | a Review szó a sötét logóban |
| `--ep-blue-400` | `#7E9EF5` | a Desk szó a sötét logóban |

A feliratban a Review közepes vastagságú (500), a Desk félkövér (700) és zafír. Ez a márka címsor-szabálya: a második szó a kiemelt, zafír szó.

Mennyire válik el a jel a háttértől (kontraszt, a nagyobb szám jobb, 3 fölött egy ábra jól látszik): a zafír lap papíron 5,4, grafiton 3,4. Az arany a zafír lapon 3,0, a világos lábak a zafír lapon 5,4.

## Világos és sötét háttér

- A jel (`mark.svg`) egyetlen színkészlettel készült, és világos papír (`#FBF9F4`) és sötét grafit (`#0C0D11`) háttéren is olvasható. Ezért nincs külön `mark-inverse.svg`, és a PNG ikonok is ebből az egy fájlból készültek.
- A teljes logó felirata sötét tinta színű, ez sötét háttéren nem látszik. Sötét háttérre a `logo-inverse.svg` való: ugyanaz a jel, a felirat krémszínű és világosabb zafír.

## Fájlok

| Fájl | Mire való |
| --- | --- |
| `mark.svg` | A jel felirat nélkül, 128×128-as rajzterületen. |
| `logo.svg` | A jel és a Review Desk felirat, világos háttérre. |
| `logo-inverse.svg` | Ugyanez sötét háttérre. |
| `icon-16.png`, `icon-32.png`, `icon-48.png`, `icon-128.png` | A jel átlátszó háttérrel, a böngészőfül és a Chrome-bővítmény ikonjához. Valódi Chrome-ban, Playwrighttal készültek, pontosan ekkora méretben. |

## Felirat

A felirat a márka betűtípusa, a Roboto (a skill `assets/fonts` mappájából). A betűk körvonallá alakított rajzok, nem szöveg, ezért minden gépen ugyanúgy jelennek meg. A betűköz a márka szűk betűköze (`--ep-track-tight`, -0,02 em).

## Tervező modell

fable
