# 2. Összeálló jel

## Az ötlet

Sötét tinta háttéren középen áll a teljes jel, alatta a krémszínű szóvédjegy (a logo-inverse.svg szövege és arany választóvonala), legalul egy vékony betöltésjelző sáv. Ez a legklasszikusabb, legnyugodtabb változat: a jel kicsiben, egyben látszik, és a sáv mondja meg, hogy az app még töltődik.

## Mi mozog és miért

Belépéskor a jel összeáll: az arany vonal függőlegesen kinő a közepéből, a kék és a papír fele a vonaltól kifelé nyílik, majd a fogantyú finoman megjelenik (`--ep-dur-slow` 360 ms, `--ep-ease-out`). Ezután a szóvédjegy és a sáv halványan, 6 képpontot emelkedve jelenik meg. Ez egyszer fut le, kb. 1,1 másodperc alatt. Utána csak az arany szakasz csúszik lassan oda-vissza a sávban, mert a betöltés ideje nem ismert; ez `--ep-ease-in-out` görbét használ, hogy a visszafordulás ne legyen hirtelen.

## Felhasznált tokenek

- `--ep-ink-900` `#0A1230` — a háttér, a fogantyú gyűrűje és nyilai
- `--ep-ink-700` `#1E2A5C` — a betöltésjelző sáv alapja
- `--ep-blue-600` `#2E5BE0` — a jel bal fele és a jobb fél kerete
- `--ep-paper-200` `#ECE7DA` — a jel jobb fele és a szóvédjegy
- `--ep-yolk-500` `#E3B563` — a csúszka, a fogantyú, a szavak közti vonal és a sáv kitöltése
- `--ep-ease-out` `cubic-bezier(0.22, 1, 0.36, 1)` és `--ep-dur-slow` `360ms` — a belépés
- `--ep-ease-in-out` `cubic-bezier(0.65, 0, 0.35, 1)` — a sáv ismétlődő csúszása

## Fájlok és méretek

- `static.html` — 6992 bájt (mozgás nélküli változat)
- `animated.html` — 7904 bájt (mozgó változat; `prefers-reduced-motion: reduce` mellett a statikus állapotot mutatja)

Mindkét fájl önálló: nincs betűtípus-, kép- vagy szkriptletöltés, nincs JavaScript. A szöveg a logó útvonallá alakított Roboto 500 betűiből áll, ezért a rendszer betűkészletétől sem függ. A splash egy `#splash` elem (`position: fixed; inset: 0`), saját háttérrel, így az app témájától független.

## Ellenőrzés

Fejetlen (headless) Chrome-ban, Playwrighttal, 360×740 és 1440×900 méreten: nincs konzolhiba, a fájlon kívül nincs hálózati kérés, a képkockák a `document.getAnimations()` megállításával és a `currentTime` beállításával készültek. Csökkentett mozgásnál a kép képpontra egyezik a `static.html` képével.

**Tervező modell:** opus
