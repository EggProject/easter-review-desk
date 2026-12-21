# 2. Csúszka mint töltésjelző

## Az ötlet

Világos papír háttéren középen áll a teljes logó (`logo.svg`, változatlanul), alatta egy vékony sáv, amely a jel ötletét ismétli meg fektetve: a fogantyútól balra zafírkék, jobbra papírszínű, a kettő között az arany csúszka a tintaszínű gyűrűvel. A sáv töltésjelzőként működik, de nem százalékot mutat, mert a betöltés ideje nem ismert. Ez a legegyszerűbb, legkönnyebben olvasható változat: logó és egy jelzés, hogy a munka folyik.

## Mi mozog és miért

Csak a sáv mozog: a csúszka 2,8 másodperc alatt a sáv 20%-áról a 80%-áig siklik, majd vissza, a kék kitöltés pedig követi. A logó mozdulatlan marad, így a név azonnal olvasható, a mozgás pedig egyetlen kis területre korlátozódik. A csúszka a két végén lelassul és megfordul, ahogy egy kéz húzná.

Csak eltolás (`transform`) mozog, ezért a böngésző akkor is egyenletesen futtatja, amikor az alkalmazás kódja éppen betöltődik. Csökkentett mozgás mellett a csúszka a sáv közepén áll, ugyanúgy, ahogy a jelben.

## Felhasznált EggProject tokenek

- `--ep-paper-50` `#FBF9F4` — a háttér
- `--ep-paper-300` `#DCD5C3` — a sáv üres része
- `--ep-blue-600` `#2E5BE0` — a sáv kitöltött része, a jel bal fele és a jobb fél kerete
- `--ep-yolk-500` `#E3B563` — a csúszka, a jel választóvonala és a szavak közti vonal
- `--ep-ink-900` `#0A1230` — a fogantyúk gyűrűje és a szöveg
- `--ep-paper-200` `#ECE7DA` — a jel jobb fele
- `--ep-ease-in-out` `cubic-bezier(0.65, 0, 0.35, 1)` — a csúszka oda-vissza mozgása

## Fájlok és méretek

| Fájl | Méret |
| --- | --- |
| `static.html` | 6709 bájt |
| `animated.html` | 7068 bájt |

Mindkét fájl egyetlen, önálló HTML dokumentum: nincs benne JavaScript, külső betűtípus, kép vagy bármilyen hálózati kérés. A stílus minden szabálya a `#splash` elem alá tartozik, ezért a `<style>` blokk és a `<div id="splash">` változtatás nélkül átemelhető az alkalmazás `index.html` fájljába.

## Ellenőrzés

Fej nélküli Chrome 159 (Playwright 1.66, `headless: true`), 360x740 és 1440x900 nézetben, kiegészítésként 320x480, 740x360 és 2560x1440 méretben is: nincs konzolhiba, az egyetlen kérés maga a fájl, a `#splash` `position: fixed`, és pontosan kitölti a nézetet. Csökkentett mozgás mellett (`prefers-reduced-motion: reduce`) az `animated.html` képe pixelre azonos a `static.html` képével, és egy animáció sem fut.

**Tervező modell:** fable
