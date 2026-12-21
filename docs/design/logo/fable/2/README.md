# 2. Két állapot

## Az ötlet

A bíráló két állapotot tesz egymás mellé: ami volt, és ami lett. A jel egy lap két fele, a bal oldal árnyékban (előtte), a jobb oldal fényben (utána), köztük az arany csúszka, amelyet a kezeddel húzol. Az arany itt is azt jelöli, ahol cselekszel, a két zafír árnyalat pedig a két állapot. Ez az egyetlen terv a háromból, amely nem lapra ül, hanem maga a forma a jel.

## Színek (EggProject tokenek)

| Token | Hex | Hol |
| --- | --- | --- |
| `--ep-blue-800` | `#1F378E` | a bal fél (előtte) |
| `--ep-blue-600` | `#2E5BE0` | a jobb fél (utána) |
| `--ep-yolk-500` | `#E3B563` | az arany csúszka és a gombja |
| `--ep-ink-900` | `#0A1230` | a felirat a világos logóban |
| `--ep-paper-200` | `#ECE7DA` | a felirat a sötét logóban |

A feliratban a Review vékony (300), a Desk félkövér (700), mindkettő ugyanazzal a színnel. Ugyanaz a betű két állapotban, ahogy a jel is.

Mennyire válik el a jel a háttértől (kontraszt, a nagyobb szám jobb, 3 fölött egy ábra jól látszik): a jobb fél papíron 5,4, grafiton 3,4. A bal fél papíron 10,0, grafiton 1,9, vagyis sötét háttéren szándékosan halk, ott a jobb fél és az arany csúszka viszi a formát. Az arany a bal félen 5,5, a jobb félen 3,0. A csúszka két vége 1 képpontnyit kilóg a lapból; ez a rész világos háttéren halvány (1,8), a jel enélkül is olvasható.

## Világos és sötét háttér

- A jel (`mark.svg`) egyetlen színkészlettel készült, és világos papír (`#FBF9F4`) és sötét grafit (`#0C0D11`) háttéren is olvasható. Ezért nincs külön `mark-inverse.svg`, és a PNG ikonok is ebből az egy fájlból készültek.
- A teljes logó felirata sötét tinta színű, ez sötét háttéren nem látszik. Sötét háttérre a `logo-inverse.svg` való: ugyanaz a jel, a felirat krémszínű.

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
