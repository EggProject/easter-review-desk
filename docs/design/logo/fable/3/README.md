# 3. Döntéspont

## Az ötlet

A folyamatábrákon a döntést csúcsára állított négyzet jelöli, és a bírálat vége mindig döntés: elfogadod, vagy változtatást kérsz. A jel három egymásba tett forma: a zafír lap az asztal, az arany csúcsára állított négyzet a döntés, a közepén a kis négyzet az, amiről döntesz. Az EggProject jele is egymásba forduló négyzetekből áll; ez annak az első és az utolsó négyzete, vastagon, hogy 16 képponton is megmaradjon.

## Színek (EggProject tokenek)

| Token | Hex | Hol |
| --- | --- | --- |
| `--ep-blue-600` | `#2E5BE0` | a zafír lap és a középső négyzet, és a felirat utáni kis pont a világos logóban |
| `--ep-yolk-500` | `#E3B563` | az arany döntéspont |
| `--ep-ink-900` | `#0A1230` | a felirat a világos logóban |
| `--ep-paper-200` | `#ECE7DA` | a felirat a sötét logóban |
| `--ep-blue-400` | `#7E9EF5` | a felirat utáni kis pont a sötét logóban |

A felirat egy vastagságú (500), mint az EggProject felirata, és ahogy ott egy zafír pont zárja, itt egy kis zafír, csúcsára állított négyzet.

Mennyire válik el a jel a háttértől (kontraszt, a nagyobb szám jobb, 3 fölött egy ábra jól látszik): a zafír lap papíron 5,4, grafiton 3,4. Az arany a zafír lapon 3,0.

## Világos és sötét háttér

- A jel (`mark.svg`) egyetlen színkészlettel készült, és világos papír (`#FBF9F4`) és sötét grafit (`#0C0D11`) háttéren is olvasható. Ezért nincs külön `mark-inverse.svg`, és a PNG ikonok is ebből az egy fájlból készültek.
- A teljes logó felirata sötét tinta színű, ez sötét háttéren nem látszik. Sötét háttérre a `logo-inverse.svg` való: ugyanaz a jel, a felirat krémszínű, a kis pont világosabb zafír.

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
