# 1. Osztott képernyő

## Az ötlet

A képernyő maga a jel: a bal fele kitöltött zafír, a jobb fele papírszínű, a kettőt a teljes magasságú arany csúszka választja el, középen a fogantyúval. A szóvédjegy két szava a csúszka két oldalán áll: a „Review” krémszínnel a kék oldalon, a „Desk” tintaszínnel a papír oldalon, a szavak közti arany vonal maga a csúszka. Így az első pillanattól az látszik, amit az app csinál: két állapot egymás mellett.

## Mi mozog és miért

A csúszka a szavakkal együtt lassan, 2,8 másodperc alatt jobbra-balra elmozdul (a képernyő szélességének ±6 százalékával), és a kék fél vele együtt nő vagy fogy, mintha valaki húzná az összevetés csúszkáját. A két végén rövid ideig megáll, és oda-vissza ismétlődik, mert a betöltés ideje nem ismert. A mozgás csak `transform`, így olcsó. Az ismétlődő oda-vissza mozgás `--ep-ease-in-out` görbét használ, mert az `--ep-ease-out` a visszafordulásnál hirtelen indulna; nincs rugózás, rázás vagy forgás.

## Felhasznált tokenek

- `--ep-blue-600` `#2E5BE0` — a bal fele
- `--ep-paper-200` `#ECE7DA` — a jobb fele és a „Review” szó
- `--ep-yolk-500` `#E3B563` — a csúszka vonala és a fogantyú
- `--ep-ink-900` `#0A1230` — a fogantyú gyűrűje és nyilai, a „Desk” szó
- `--ep-ease-in-out` `cubic-bezier(0.65, 0, 0.35, 1)` — az oda-vissza csúszás

## Fájlok és méretek

- `static.html` — 6804 bájt (mozgás nélküli változat)
- `animated.html` — 7151 bájt (mozgó változat; `prefers-reduced-motion: reduce` mellett a statikus állapotot mutatja)

Mindkét fájl önálló: nincs betűtípus-, kép- vagy szkriptletöltés, nincs JavaScript. A szöveg a logó útvonallá alakított Roboto 500 betűiből áll, ezért a rendszer betűkészletétől sem függ. A splash egy `#splash` elem (`position: fixed; inset: 0`), saját háttérrel, így az app témájától független.

## Ellenőrzés

Fejetlen (headless) Chrome-ban, Playwrighttal, 360×740 és 1440×900 méreten: nincs konzolhiba, a fájlon kívül nincs hálózati kérés, a képkockák a `document.getAnimations()` megállításával és a `currentTime` beállításával készültek. Csökkentett mozgásnál a kép képpontra egyezik a `static.html` képével.

**Tervező modell:** opus
