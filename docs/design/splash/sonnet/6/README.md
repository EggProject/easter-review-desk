# 6. Előtte és utána, sötéten

**Tervező modell:** sonnet

## Az ötlet

A 6. terv (Előtte és utána) sötét változata, végtelenül ismétlődő mozgással. Sötét tintán áll a teljes logó: a „előtte” állapot az egyszínű, szürkített változat, az „utána” állapot a színes. Egy arany csúszkavonal fogantyúval végigjár a logón: amerre jár, ott a színes változat látszik. A két állapot külön-külön is teljesen olvasható, ezért egyetlen képkockán sem halvány vagy hiányos a logó.

## Mi mozog

A vonal és a színes réteg vágása (`clip-path`) együtt halad balról jobbra és vissza, szinuszos lassulással (`cubic-bezier(.37,0,.63,1)`), a logó szélein kicsit túlfutva. Nincs tartás a végén: a végponton a vonal már a logón kívül jár, és közben a vonal körüli arany derengés (`opacity`, 2400 ms) a leggyorsabban változik, így sosem áll meg minden. Ciklus: 4800 ms (oda-vissza). Csökkentett mozgásnál a vonal a logó közepén áll, bal fele színes, jobb fele szürkített.

## Erre épít az 1. körből

A 6. (opus 3., Előtte és utána) tervre: ott a „előtte” réteg 16%-os halvány volt, a vonal a végein megállt, és sötét változat nem volt.

## Felhasznált tokenek

- `--ep-ink-900` `#0A1230` (háttér, a fogantyú gyűrűje)
- `--ep-paper-200` `#ECE7DA` (szöveg, a jel papír fele)
- `--ep-yolk-500` `#E3B563` (csúszkavonal, fogantyú, derengés)
- `--ep-blue-600` `#2E5BE0` (a jel zafír fele a színes állapotban)

## Méretek

- animated.html: 7240 bájt
- static.html: 6748 bájt

## Technikai megjegyzés

Csak CSS-animáció (`transform`, `opacity`, `clip-path`), időzítő nélkül, külső kérés nélkül. Minden animáció `infinite`; a derengés ciklusa (2400 ms) a fő ciklus (4800 ms) fele.
