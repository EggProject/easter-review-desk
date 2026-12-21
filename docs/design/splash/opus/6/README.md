# 15. A fogantyú visszhangja

## Az ötlet

Mély tinta háttéren középen nagyban áll a jel, alatta a krémszínű szóvédjegy (a `logo-inverse.svg` szövege és arany választóvonala). A jel fogantyúja mögül vékony arany körök indulnak és tágulnak kifelé, mint egy jelzés, amely azt mondja: a csúszka dolgozik, az app készül. Ez a legcsendesebb, egyetlen központú változat, a jel áll a figyelem közepén.

## Mi mozog

Három arany kör egyszerre van úton, egymáshoz képest a ciklus harmadával eltolva. Mindegyik a jel mögül indul (ott még takarja a jel), egyenletes sebességgel kifelé tágul, közben előbb erősödik, majd elhalványul. Mire egy kör eltűnik, a következő már úton van, így a képen mindig két-három kör mozog, és nincs szünet. Csak `transform` és `opacity` változik, lineáris görbével.

- **Ciklus:** 3600 ms (a három kör késleltetése 0, −1200 és −2400 ms, ezért már a 0. képkockán is mindhárom úton van).
- `static.html` és csökkentett mozgás: a jel és a szóvédjegy körök nélkül.

## Előzmény

Új ötlet. Az egymás alatti elrendezés (nagy jel, alatta szóvédjegy) az első kör `opus/2` tervéből ered, de a mozgás új: nem egyszeri összeállás, hanem folyamatos visszhang.

## Felhasznált tokenek

- `--ep-ink-900` `#0A1230` — a háttér, a fogantyú gyűrűje és nyilai
- `--ep-blue-600` `#2E5BE0` — a jel bal fele és a jobb fél kerete
- `--ep-paper-200` `#ECE7DA` — a jel jobb fele és a szóvédjegy
- `--ep-yolk-500` `#E3B563` — a csúszka, a szavak közti vonal és a táguló körök (legfeljebb 80% átlátszatlansággal)

## Fájlok és méretek

- `static.html` — 6545 bájt
- `animated.html` — 6995 bájt

Mindkét fájl önálló: nincs JavaScript, betűtípus-, kép- vagy más letöltés. A szóvédjegy a logó eredeti koordinátáit használja, csak az SVG nézőablaka (`viewBox`) vágja ki.

## Ellenőrzés

Fejetlen (headless) Chrome-ban, Playwright 1.66-tal, 360×740 és 1440×900 méreten. Nincs konzolhiba, és a fájlon kívül nincs hálózati kérés. A `#splash` `position: fixed`, és pontosan kitölti a nézetet. Minden animációra `effect.getComputedTiming().iterations === Infinity`. A képkockák a `document.getAnimations()` megállításával és a `currentTime` beállításával készültek, időzítő nélkül: a 0. és az egy teljes ciklus utáni képkocka képpontra azonos, a ciklus nyolcadainál készült képkockák mind különböznek egymástól, és a ciklus 24 pontján a ciklus 1/96-ával későbbi képkocka is eltér, vagyis nincs olyan pillanat, amikor semmi nem mozog. `prefers-reduced-motion: reduce` mellett nem fut animáció, és a kép képpontra egyezik a `static.html` képével.

**Tervező modell:** opus
