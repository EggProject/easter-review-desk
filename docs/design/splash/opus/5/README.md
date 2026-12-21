# 14. Átvilágító sáv

## Az ötlet

Világos papír háttéren a teljes logó (`logo.svg`), alatta egy keskeny sáv kis képernyőkártyákkal. A sáv közepén áll az arany csúszka a fogantyúval, pont úgy, mint a jelben: tőle jobbra a kártyák papírszínűek és halványak („előtte”), tőle balra zafírkékek („utána”). A kártyák folyamatosan jobbról balra haladnak, és ahogy átérnek a csúszkán, átvizsgált, kék kártyává válnak: a splash azt mutatja, amit az app csinál, sorban átnézi a beküldött anyagokat.

## Mi mozog

A kártyasor egyenletes sebességgel, megállás nélkül halad balra: 2,4 másodperc alatt pontosan egy kártyányit (52 képpont), így a ciklus végén a kép ugyanaz, mint az elején, és a mozgás folyamatos szalagként fut tovább. Csak `transform` mozog, lineáris görbével, mert egy szalagnak nincs eleje és vége. A csúszka és a logó áll, a sáv két széle elhalványul. A két állapot határa rögzített `clip-path`.

- **Ciklus:** 2400 ms.
- `static.html` és csökkentett mozgás: ugyanez a kép, a kártyák állnak.

## Előzmény

Új ötlet. Az első kör sávos terveiből (`sonnet/3`, `fable/2`) a „csúszka a logó alatt” elrendezést viszi tovább, de itt nem a csúszka jár, hanem az anyag halad át rajta, ezért soha nem fordul vissza és nem lassul.

## Felhasznált tokenek

- `--ep-paper-50` `#FBF9F4` — a háttér
- `--ep-paper-200` `#ECE7DA` — a jel jobb fele, az „előtte” kártyák és az „utána” kártyák sorai
- `--ep-paper-300` `#DCD5C3` — az „előtte” kártyák kerete
- `--ep-paper-400` `#B8AE94` — az „előtte” kártyák sorai
- `--ep-blue-600` `#2E5BE0` — a jel bal fele, a keret és az „utána” kártyák
- `--ep-yolk-500` `#E3B563` — a csúszkák és a szavak közti vonal
- `--ep-ink-900` `#0A1230` — a szóvédjegy, a fogantyúk gyűrűje és nyilai

## Fájlok és méretek

- `static.html` — 7759 bájt
- `animated.html` — 7923 bájt

Mindkét fájl önálló: nincs JavaScript, betűtípus-, kép- vagy más letöltés. A kártyák egy beágyazott SVG-mintából (`<pattern>`) állnak, egy kártyarajz két színezéssel.

## Ellenőrzés

Fejetlen (headless) Chrome-ban, Playwright 1.66-tal, 360×740 és 1440×900 méreten. Nincs konzolhiba, és a fájlon kívül nincs hálózati kérés. A `#splash` `position: fixed`, és pontosan kitölti a nézetet. Minden animációra `effect.getComputedTiming().iterations === Infinity`. A képkockák a `document.getAnimations()` megállításával és a `currentTime` beállításával készültek, időzítő nélkül: a 0. és az egy teljes ciklus utáni képkocka képpontra azonos, a ciklus nyolcadainál készült képkockák mind különböznek egymástól, és a ciklus 24 pontján a ciklus 1/96-ával későbbi képkocka is eltér, vagyis nincs olyan pillanat, amikor semmi nem mozog. `prefers-reduced-motion: reduce` mellett nem fut animáció, és a kép képpontra egyezik a `static.html` képével.

**Tervező modell:** opus
