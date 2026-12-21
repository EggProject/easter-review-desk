# 4. Végtelen összevetés

**Tervező modell:** sonnet

## Az ötlet

A teljes képernyő egy végtelen összehasonlító nézet: világos papír és sötét tinta sávok váltják egymást, a sávok határán arany csúszkavonal fut. A sávok állandó sebességgel vonulnak át a képernyőn, a középen álló logó pedig mindig az éppen alatta lévő háttér színében látszik (tintaszínű szöveg a papíron, krémszínű a tintán), ezért minden pillanatban teljesen olvasható. Nincs eleje és vége: ahogy egy sáv kimegy jobbra, a következő már belép balról.

## Mi mozog

Két sötét ablak halad balról jobbra egyenletes (lineáris) sebességgel, egymástól egy periódusnyira (a képernyő szélességére), mindkettő belső tartalma ellentétes irányban mozog, így a logó helyben marad, csak az ablak vágja ki a sötét változatát. A mozgás csak `transform`. Nincs lassulás, megállás vagy visszafordulás, ezért nincs pihenő szakasz. A ciklus 6000 ms; ez alatt a mintázat kétszer ismétlődik (3000 ms-ként), így a ciklus eleje és vége azonos. Csökkentett mozgásnál a sötét sáv a képen áll (a logó közepén át).

## Erre épít az 1. körből

Az 1. (sonnet) és a 7. (fable) terv kettéosztott képernyőjére: ott a határ csak kis utat járt be és megállt a végpontokon, itt a határ végtelenül halad.

## Felhasznált tokenek

- `--ep-paper-50` `#FBF9F4` (világos felület)
- `--ep-ink-900` `#0A1230` (sötét felület, szöveg a világoson)
- `--ep-paper-200` `#ECE7DA` (szöveg a sötéten, a jel papír fele)
- `--ep-yolk-500` `#E3B563` (arany csúszkavonalak és a logó vonala)
- `--ep-blue-600` `#2E5BE0` (a jel zafír fele)

## Méretek

- animated.html: 7033 bájt
- static.html: 6723 bájt

## Technikai megjegyzés

Csak CSS-animáció (`transform`), időzítő nélkül, külső kérés nélkül. Minden animáció `infinite`.
