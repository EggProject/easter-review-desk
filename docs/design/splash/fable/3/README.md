# 3. A választóvonalból

## Az ötlet

Sötét grafit háttéren a teljes logó (`logo-inverse.svg`, változatlan alakkal) a szóvédjegy arany választóvonalából épül fel: előbb a jel jelenik meg, aztán kinő a vonal, és a két szó a vonal két oldalára lép ki belőle. Ez a legcsendesebb változat: a kész állapot maga a logó, semmi más nincs a képernyőn. A betöltést egyetlen elem jelzi, az arany vonal, amely a márkában azt mutatja, hol történik valami.

A logó négy, egymásra helyezett rétegben áll (jel, „Review”, vonal, „Desk”), mindegyik az eredeti rajz azonos koordinátáival, hogy a részek külön mozoghassanak.

## Mi mozog és miért

A megjelenés egyszer fut le, kevesebb mint 0,8 másodperc alatt: a jel előtűnik, a vonal a közepéből kinő, majd a „Review” és a „Desk” a vonal felől a helyére csúszik (a logó szélességének 4%-át teszi meg) és előtűnik. Minden lépés 360 ezredmásodperc, a `--ep-ease-out` görbével, vagyis gyorsan indul és lágyan áll meg. Ezután csak a vonal lélegzik: az átlátszósága 1,6 másodperc alatt 100%-ról 30%-ra csökken, majd vissza, amíg az alkalmazás be nem töltődik.

Csak eltolás, nyújtás és átlátszóság mozog (`transform`, `opacity`), ezért a böngésző akkor is egyenletesen futtatja, amikor az alkalmazás kódja éppen betöltődik. Csökkentett mozgás mellett a kész logó áll, mozgás nélkül.

## Felhasznált EggProject tokenek

- sötét téma `--ep-bg` `#111114` (a `color-mix(in oklab, #0C0D11 97%, #E3B563)` kiszámított értéke) — a háttér
- `--ep-paper-200` `#ECE7DA` — a szöveg és a jel jobb fele
- `--ep-yolk-500` `#E3B563` — a lélegző választóvonal és a jel csúszkája
- `--ep-blue-600` `#2E5BE0` — a jel bal fele és a jobb fél kerete
- `--ep-ink-900` `#0A1230` — a fogantyú gyűrűje és nyilai
- `--ep-dur-slow` `360ms` és `--ep-ease-out` `cubic-bezier(0.22, 1, 0.36, 1)` — a megjelenés lépései
- `--ep-ease-in-out` `cubic-bezier(0.65, 0, 0.35, 1)` — a vonal lélegzése

## Fájlok és méretek

| Fájl | Méret |
| --- | --- |
| `static.html` | 6371 bájt |
| `animated.html` | 6841 bájt |

Mindkét fájl egyetlen, önálló HTML dokumentum: nincs benne JavaScript, külső betűtípus, kép vagy bármilyen hálózati kérés. A stílus minden szabálya a `#splash` elem alá tartozik, ezért a `<style>` blokk és a `<div id="splash">` változtatás nélkül átemelhető az alkalmazás `index.html` fájljába.

## Ellenőrzés

Fej nélküli Chrome 159 (Playwright 1.66, `headless: true`), 360x740 és 1440x900 nézetben, kiegészítésként 320x480, 740x360 és 2560x1440 méretben is: nincs konzolhiba, az egyetlen kérés maga a fájl, a `#splash` `position: fixed`, és pontosan kitölti a nézetet. Csökkentett mozgás mellett (`prefers-reduced-motion: reduce`) az `animated.html` képe pixelre azonos a `static.html` képével, és egy animáció sem fut.

**Tervező modell:** fable
