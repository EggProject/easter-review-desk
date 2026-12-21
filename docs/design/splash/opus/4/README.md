# 13. Előtte és utána, éjszaka

## Az ötlet

Az első kör „Előtte és utána” terve (`opus/3`) sötét grafit háttéren. A teljes vízszintes logó (`logo-inverse.svg` színeivel) két állapotban áll egymáson: alul a szürke, halvány „előtte”, fölötte a színes „utána”. Egy arany választóvonal folyamatosan jár a logó fölött, és amerre halad, ott a színes logó látszik, mögötte a szürke. Maga a logó az, amit a reviewer összevet.

## Mi mozog

Az arany vonal 2,4 másodperc alatt a logó bal szélétől a jobb széléig megy, majd 2,4 másodperc alatt vissza, és ez végtelenül ismétlődik. A színes réteg kivágása (`clip-path`) és a szürke réteg kivágása a vonallal együtt mozog. Az első kör tervétől eltérően nincs megállás a két végén: a vonal a fordulópontokon csak egy pillanatra lassul le, a ciklus többi részében egyenletesen halad. Ezért a görbe `cubic-bezier(0.37, 0, 0.63, 1)` (szinuszos), nem az `--ep-ease-in-out`: az utóbbi a végeken olyan sokáig lassul, hogy megállásnak hat.

- **Ciklus:** 4800 ms (oda és vissza egy ciklusban, a 0% és a 100% képkocka azonos).
- Minden képkockán olvasható a teljes logó: ahol még szürke, ott is jól látszik a grafit háttéren.
- `static.html` és csökkentett mozgás: a színes logó, vonal és szürke réteg nélkül.

## Előzmény

Az első kör `opus/3` „Előtte és utána” terve, sötét háttérre átírva, a szünetek nélkül.

## Felhasznált tokenek

- sötét téma `--ep-bg` `#111114` (a `color-mix(in oklab, #0C0D11 97%, #E3B563)` kiszámított értéke) — a háttér
- `--ep-blue-600` `#2E5BE0` — a jel bal fele és a jobb fél kerete
- `--ep-paper-200` `#ECE7DA` — a jel jobb fele és a szóvédjegy
- `--ep-yolk-500` `#E3B563` — a jel csúszkája, a szavak közti vonal és a mozgó arany vonal (halvány arany fénnyel)
- `--ep-ink-900` `#0A1230` — a fogantyú gyűrűje és nyilai

## Fájlok és méretek

- `static.html` — 6488 bájt
- `animated.html` — 7377 bájt

Mindkét fájl önálló: nincs JavaScript, betűtípus-, kép- vagy más letöltés. A két logópéldány egy `<symbol>`-ra hivatkozik, így az útvonalak egyszer szerepelnek.

## Ellenőrzés

Fejetlen (headless) Chrome-ban, Playwright 1.66-tal, 360×740 és 1440×900 méreten. Nincs konzolhiba, és a fájlon kívül nincs hálózati kérés. A `#splash` `position: fixed`, és pontosan kitölti a nézetet. Minden animációra `effect.getComputedTiming().iterations === Infinity`. A képkockák a `document.getAnimations()` megállításával és a `currentTime` beállításával készültek, időzítő nélkül: a 0. és az egy teljes ciklus utáni képkocka képpontra azonos, a ciklus nyolcadainál készült képkockák mind különböznek egymástól, és a ciklus 24 pontján a ciklus 1/96-ával későbbi képkocka is eltér, vagyis nincs olyan pillanat, amikor semmi nem mozog. `prefers-reduced-motion: reduce` mellett nem fut animáció, és a kép képpontra egyezik a `static.html` képével.

**Tervező modell:** opus
