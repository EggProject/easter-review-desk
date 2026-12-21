# 1. Osztott képernyő

## Az ötlet

Maga a képernyő az összehasonlító nézet: a bal fele a sötét téma grafitja, a jobb fele a világos téma papírja, a kettő között egy arany vonal fut végig. A jel pontosan ezen a vonalon ül, vagyis a logó csúszkája a képernyő csúszkájának fogantyúja, alatta a szóvédjegy arany választóvonala ugyanerre a vonalra esik: a „Review” a sötét, a „Desk” a világos oldalon áll. Így a splash egyszerre mutatja mindkét témát, ezért egyik alkalmazástémától sem függ, és egyikhez képest sem idegen.

A jel és a szóvédjegy alakja változatlan (`mark.svg`, illetve a `logo.svg` szóvédjegye), itt egymás alatt állnak, hogy mindkettő választóvonala a képernyő közepére essen. A szóvédjegy betűi a sötét oldalon krémszínűek (`logo-inverse.svg`), a világos oldalon tintaszínűek (`logo.svg`).

## Mi mozog és miért

Az arany vonal a jellel együtt lassan balra, majd jobbra húzódik egy keveset (telefonon 20, nagy képernyőn legfeljebb 64 képpontot), aztán megáll középen, és 10 másodpercenként újrakezdi. Ahol a határ áthalad a szóvédjegyen, ott a betűk színe a háttérrel együtt vált: ez ugyanaz a mozdulat, amellyel a reviewer a két állapotot összeveti. A mozgás lassú és kis kitérésű, ezért nem vonja el a figyelmet, de jelzi, hogy az alkalmazás dolgozik.

Csak eltolás (`transform`) mozog, ezért a böngésző akkor is egyenletesen futtatja, amikor az alkalmazás kódja éppen betöltődik. Az oda-vissza mozgás a `--ep-ease-in-out` görbét használja, mert mindkét végén meg kell állnia; csökkentett mozgás mellett a vonal középen áll.

## Felhasznált EggProject tokenek

- sötét téma `--ep-bg` `#111114` (a `color-mix(in oklab, #0C0D11 97%, #E3B563)` kiszámított értéke) — a bal oldali háttér
- `--ep-paper-50` `#FBF9F4` — a jobb oldali háttér
- `--ep-yolk-500` `#E3B563` — a képernyő választóvonala, a jel csúszkája és a szavak közti vonal
- `--ep-blue-600` `#2E5BE0` — a jel bal fele és a jobb fél kerete
- `--ep-paper-200` `#ECE7DA` — a jel jobb fele és a szöveg a sötét oldalon
- `--ep-ink-900` `#0A1230` — a fogantyú gyűrűje és a szöveg a világos oldalon
- `--ep-ease-in-out` `cubic-bezier(0.65, 0, 0.35, 1)` — a csúszka oda-vissza mozgása

## Fájlok és méretek

| Fájl | Méret |
| --- | --- |
| `static.html` | 6827 bájt |
| `animated.html` | 7482 bájt |

Mindkét fájl egyetlen, önálló HTML dokumentum: nincs benne JavaScript, külső betűtípus, kép vagy bármilyen hálózati kérés. A stílus minden szabálya a `#splash` elem alá tartozik, ezért a `<style>` blokk és a `<div id="splash">` változtatás nélkül átemelhető az alkalmazás `index.html` fájljába.

## Ellenőrzés

Fej nélküli Chrome 159 (Playwright 1.66, `headless: true`), 360x740 és 1440x900 nézetben, kiegészítésként 320x480, 740x360 és 2560x1440 méretben is: nincs konzolhiba, az egyetlen kérés maga a fájl, a `#splash` `position: fixed`, és pontosan kitölti a nézetet. Csökkentett mozgás mellett (`prefers-reduced-motion: reduce`) az `animated.html` képe pixelre azonos a `static.html` képével, és egy animáció sem fut.

**Tervező modell:** fable
