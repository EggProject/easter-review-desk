# 4. Előtte és utána, sötétben

**Sorszám a második körben:** 16 · **Tervező modell:** fable

## Az ötlet

Sötét grafit háttéren áll a teljes logó (`logo-inverse.svg`, változatlan alakkal), két állapotban egymáson: az „előtte” állapot szürke és halványabb, az „utána” állapot a teljes színű logó. Egy arany összehasonlító vonal megállás nélkül halad végig rajta balról jobbra, és ahol elhalad, ott a logó állapotot vált. Ez az első kör 6-os tervének (opus/3, „Előtte és utána”) sötét változata, úgy átdolgozva, hogy a mozgás végtelen legyen, és a logó minden pillanatban teljes egészében olvasható maradjon.

## Mi mozog

- Az arany vonal egyenletes sebességgel halad a logó bal szélétől a jobb széléig. Amikor az egyik vonal a jobb szélen kifut és elhalványul, a következő a bal szélen már be is lépett, így a logón mindig van mozgó vonal.
- Az első áthaladás a színes logót szürkére váltja, a második a szürkét újra színesre. A két áthaladás együtt egy ciklus, a végén a kép pontosan ugyanaz, mint az elején, ezért nincs ugrás.
- A szürke állapot is a teljes logó (50% átlátszóság, szürkeárnyalat), nem üres hely: bármelyik pillanatban tűnik el a splash, a név olvasható.

A vonal sebessége állandó (lineáris), mert egy végtelen körben nincs megállási pont, ahol a lassítás értelmet kapna. Nincs pattanás, rázkódás, forgás vagy részecske.

## Ciklushossz

5600 ezredmásodperc (két áthaladás, egyenként 2,8 másodperc). Mindkét animáció (a színes réteg kivágása és a vonalak eltolása) ugyanilyen hosszú.

## Mire épít az első körből

Az opus/3 (6. terv, „Előtte és utána”) ötletére. Ami változott: sötét háttér és sötét logóváltozat; a két végén nincs várakozás; a vonal nem fordul vissza, hanem körbe jár; az „előtte” állapot olvasható (az eredetiben 16%-os halvány szellemkép volt, és a ciklus elején a logó szinte nem látszott).

## Felhasznált EggProject tokenek

- sötét téma `--ep-bg` `#111114` (a `color-mix(in oklab, #0C0D11 97%, #E3B563)` kiszámított értéke): a háttér
- `--ep-paper-200` `#ECE7DA`: a szöveg és a jel jobb fele
- `--ep-yolk-500` `#E3B563`: az összehasonlító vonal, a jel csúszkája és a szavak közti vonal
- `--ep-blue-600` `#2E5BE0`: a jel bal fele és a jobb fél kerete
- `--ep-ink-900` `#0A1230`: a fogantyú gyűrűje és nyilai

## Fájlok és méretek

| Fájl | Méret |
| --- | --- |
| `static.html` | 6339 bájt |
| `animated.html` | 7295 bájt |

Mindkét fájl egyetlen, önálló HTML dokumentum: nincs benne JavaScript, külső betűtípus, kép vagy bármilyen hálózati kérés. A stílus minden szabálya a `#splash` elem alá tartozik, ezért a `<style>` blokk és a `<div id="splash">` változtatás nélkül átemelhető az alkalmazás `index.html` fájljába. A szöveg a logó útvonallá alakított Roboto 500 betűiből áll, ezért a rendszer betűkészletétől sem függ.

Az animált tulajdonságok: `clip-path` (a színes réteg kivágása) és `transform` (a vonalak eltolása). Csökkentett mozgás mellett a teljes színű logó áll, vonal nélkül.

## Ellenőrzés

Fej nélküli Chrome 160 (Playwright 1.66, `headless: true`), 360x740 és 1440x900 nézetben, kiegészítésként 320x480, 740x360 és 2560x1440 méretben is:

- nincs konzolhiba, és az egyetlen kérés maga a fájl;
- a `#splash` `position: fixed`, és pontosan kitölti a nézetet;
- minden animáció ismétlésszáma végtelen (`getComputedTiming().iterations === Infinity`), és mindegyik ugyanolyan hosszú;
- a 0. és a teljes ciklus végi képkocka képpontra azonos, és a ciklus nyolc egyenlő távolságú pontján készült képek mind különböznek egymástól, vagyis a mozgás sehol sem áll meg;
- csökkentett mozgás mellett (`prefers-reduced-motion: reduce`) egy animáció sem fut, és a kép képpontra azonos a `static.html` képével.

A képkockák a `document.getAnimations()` megállításával és a `currentTime` beállításával készültek, időzítő nélkül.
