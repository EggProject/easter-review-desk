# 3. Előtte és utána

## Az ötlet

Világos papír háttéren a teljes vízszintes logó (logo.svg) áll. Mozgás közben a logó két állapota látszik egymáson: alul egy halvány, színtelen „előtte” változat, fölötte a színes „utána” változat, amelyet egy vékony arany csúszkavonal tár fel balról jobbra. Ez a jel ötlete a logó egészére kiterjesztve: maga a logó az, amit összevetünk.

## Mi mozog és miért

Az arany vonal 3,2 másodperc alatt végigmegy a logón, és amerre jár, ott a színes logó látszik (`clip-path`), mögötte a halvány változat. A végén rövid ideig megáll, majd visszafelé indul, és ez ismétlődik, amíg az app töltődik. Az oda-vissza mozgás `--ep-ease-in-out` görbét használ, mert az `--ep-ease-out` a visszafordulásnál hirtelen indulna. Csökkentett mozgásnál és a `static.html`-ben csak a színes logó látszik, vonal és halvány változat nélkül. A két logópéldány egy `<symbol>`-ra hivatkozik, így az útvonalak csak egyszer szerepelnek a fájlban.

## Felhasznált tokenek

- `--ep-paper-50` `#FBF9F4` — a háttér
- `--ep-blue-600` `#2E5BE0` — a jel bal fele és a jobb fél kerete
- `--ep-paper-200` `#ECE7DA` — a jel jobb fele
- `--ep-yolk-500` `#E3B563` — a jel csúszkája, a szavak közti vonal és a feltáró vonal
- `--ep-ink-900` `#0A1230` — a szóvédjegy, a fogantyú gyűrűje és nyilai
- `--ep-ease-in-out` `cubic-bezier(0.65, 0, 0.35, 1)` — a feltáró vonal oda-vissza útja

## Fájlok és méretek

- `static.html` — 6738 bájt (mozgás nélküli változat)
- `animated.html` — 7335 bájt (mozgó változat; `prefers-reduced-motion: reduce` mellett a statikus állapotot mutatja)

Mindkét fájl önálló: nincs betűtípus-, kép- vagy szkriptletöltés, nincs JavaScript. A szöveg a logó útvonallá alakított Roboto 500 betűiből áll, ezért a rendszer betűkészletétől sem függ. A splash egy `#splash` elem (`position: fixed; inset: 0`), saját háttérrel, így az app témájától független.

## Ellenőrzés

Fejetlen (headless) Chrome-ban, Playwrighttal, 360×740 és 1440×900 méreten: nincs konzolhiba, a fájlon kívül nincs hálózati kérés, a képkockák a `document.getAnimations()` megállításával és a `currentTime` beállításával készültek. Csökkentett mozgásnál a kép képpontra egyezik a `static.html` képével.

**Tervező modell:** opus
