# A vonal hazatér

**Tervező modell:** sonnet

## Az ötlet

Egyetlen arany vonal a főszereplő, és végig ugyanaz marad. A jel csúszkájaként születik (a 2. terv felépülése), onnan elválik és összehasonlító vonallá válik (a 13. terv, rugós lendülettel), a végén pedig hazatér a „Review” és a „Desk” közötti választóvonal helyére, és onnan indul a 9. terv végtelen ciklusa, amint minden egyszeri animáció véget ért. Az összefűzésben nincs vágás, nincs üres pillanat és nincs elhalványulás a semmibe: a grafit háttér (`#111114`, a 13. terv háttere) az első képkockától kezdve végig ugyanaz.

## Az összefűzés története

1. **Felépülés szürkén.** A jel két fele, a csúszka, a fogantyú, a két szó és a választóvonal a 2. terv időzítésével épül, de a halvány szürke „előtte” állapotban (szürkeárnyalat, 40% átlátszóság, mint a 13. tervben). Csak a csúszka arany: ez az egyetlen szín a képen, ezért a figyelem rajta marad.
2. **A csúszka elválik, és a vonal színre vált.** A csúszka megnyúlik, és átadja helyét a hosszú arany összehasonlító vonalnak (rövid átúszás), a vonal egy kis lendületvétellel visszahúzódik balra, majd rugós mozgással végigsöpör a logón. Amerre elhalad, a szürke „előtte” logó helyén megjelenik a színes „utána”, a csúszka is a vonal mögött kerül vissza a helyére. A vonal túllendül a jobb szélen, visszalendül, és megpihen. Aztán hazatér a választóvonalra.
3. **A vonal beleolvad a választóvonalba, onnan indul a 9. terv.** A vonal az érkezés közben kialszik a választóvonalban, és a kialvás végén (4060 ms), amikor már semmi egyszeri nem mozog, a választóvonal kigyullad és a két szó visszalép a vonalba. Innen végtelenül fut a 9. terv teljes mozgása: a jel a halvány állapotból (20%) előtűnik, a vonal a közepéből kinő, a két szó kilép belőle két oldalra, a vonal lélegzik. A fázisok 1 és 2 elemei már nem mozognak.

## A fázisok (ms a betöltés kezdetétől)

| Fázis | Kezdet | Vég | Mi mozog |
| --- | --- | --- | --- |
| 1. felépülés (2. terv) | 0 | 1750 | jel két fele balról és jobbról (0 ms), csúszka nő (250 ms), fogantyú (550 ms), nyilak (750 ms), „Review” (700 ms), választóvonal (900 ms), „Desk” (1050 ms); mindegyik 700 ms, `--ep-ease-out`. Mind szürkén, kivéve az arany csúszkát |
| tartás | 1750 | 1900 | semmi: az „előtte” logó áll |
| 2a. elválás | 1900 | 2300 | csúszka és vonal átúszása 200 ms alatt (csúszka elhalványul és összehúzódik, vonal megnyúlik 179 egységre); a vonal x=64-ről x=0-ra húzódik (400 ms, M3 emphasized `cubic-bezier(.2,0,0,1)`) |
| 2b. rugós söprés (13. terv) | 2300 | 3800 | a vonal x=0-ról x=538-ra, rugós görbével; a színes réteg a vonal mögött, a szürke a vonal előtt látszik (szürkéből színes) |
| 2c. hazatérés | 3500 | 4060 | a vonal x=538-ról a választóvonalra (x=372,7), M3 emphasized decelerate `cubic-bezier(.05,.7,.1,1)`, 560 ms |
| 2d. beolvadás | 3760 | 4060 | a vonal elhalványul a választóvonalban, még a hazatérés végéig; 4060 ms-ra minden egyszeri animáció véget ér |
| 3. végtelen ciklus (9. terv) | 4060 | tovább | lásd lent, 3400 ms egy kör; csak azután indul, hogy minden egyszeri animáció (az utolsó a vonal elhalványulása, 4060 ms) véget ért |

### Rugó paraméterei

- Anyag: Material 3 Expressive „fast spatial” rugó, csillapítási tényező (damping ratio) **0,6**. A hivatalos érték az AndroidX `ExpressiveMotionTokens` fájlban: `SpringFastSpatialDamping = 0.6`, `SpringFastSpatialStiffness = 800`.
- A merevséget **40**-re vettem (a token 800), mert a mozgás nagy távot tesz meg a logó fölött; a csillapítási tényező, vagyis a hintázás jellege változatlan, csak az idő nyúlik (kb. 4,5-szeres). Tömeg 1.
- Egyenlet: x(t) = 1 − e^(−ζ·ω₀·t) · (cos(ω_d·t) + ζ·ω₀/ω_d · sin(ω_d·t)), ω₀ = √40 = 6,32 rad/s, ω_d = ω₀·√(1−ζ²) = 5,06 rad/s.
- CSS: a görbe 56 mintából álló `linear()` lista (`--sp`), 1500 ms. A színes és a szürke réteg kivágását egy második, 1-nél levágott lista (`--sc`) vezérli, hogy a kivágás sosem húzódik vissza (a reveal iránya mindig szürkéből színes).
- Elméleti túllendülés: e^(−πζ/√(1−ζ²)) = **9,5%**. Mérve (headless Chrome, a vonal tényleges helyzete): a 538 egység útból a vonal a 2870. ms-nál 586,4-ig jut, vagyis **9,0%-ot** lendül túl (kb. 48 egység, 1440 px szélességen kb. 50 px), egyszer visszalendül (kb. 1% alullövéssel a 3500. ms körül), és megáll.
- A vonal első elérése a célnál: kb. 2740 ms, a túllendülés csúcsa 2870 ms, a megnyugvás 3500 ms körül.

### A végtelen ciklus (9. terv), 3400 ms

A ciklus az utolsó egyszeri animáció végén indul (4060 ms): ekkor a vonal már teljesen elhalványult, a kép a teljes logó, a választóvonal 30% átlátszó. A ciklus eleje és vége azonos állapot, ezért az átadás és a kör határa is ugrás és üres pillanat nélküli.

| ms a cikluson belül | Mi történik |
| --- | --- |
| 0–420 | a két szó 4%-nyit visszalép a vonalba és elhalványul (a „Desk” 60 ms-mal később); a vonal kigyullad (30%-ról 100%-ra): ez veszi át a vonal érkezésének lendületét |
| 420–780 | a vonal összehúzódik (a magasságának 30%-ára), a jel 20%-ra halványul (a 9. terv szerint a jel innen tűnik elő) |
| 780–1020 | tartás: kis arany vonal és halvány, de felismerhető jel, soha nem üres kép |
| 1020–1380 | a jel előtűnik (20%-ról 100%-ra) |
| 1140–1500 | a vonal kinő (a közepéből, 30%-ról a teljes magasságra) |
| 1260–1680 | a „Review” és a „Desk” kilép a vonalból a helyére (a „Desk” 60 ms-mal később) |
| 1680–3400 | a vonal lélegzik: 100%-ról 30%-ra halkul, a ciklus végére |

Görbék: kilépés `--ep-ease-out`, beszívás M3 emphasized accelerate `cubic-bezier(.3,0,.8,.15)`, a vonal alakváltozása és lélegzése `--ep-ease-in-out`.

## Felhasznált tokenek

- sötét téma `--ep-bg` `#111114`: a háttér az első képkockától kezdve (a 13. terv háttere)
- `--ep-blue-600` `#2E5BE0`, `--ep-paper-200` `#ECE7DA`, `--ep-yolk-500` `#E3B563`, `--ep-ink-900` `#0A1230`: a logo-inverse.svg színei, az alakok változatlanok
- `--ep-ease-out` `cubic-bezier(0.22, 1, 0.36, 1)`, `--ep-ease-in-out` `cubic-bezier(0.65, 0, 0.35, 1)`
- Material 3 mozgás: emphasized `cubic-bezier(0.2, 0, 0, 1)`, emphasized decelerate `cubic-bezier(0.05, 0.7, 0.1, 1)`, emphasized accelerate `cubic-bezier(0.3, 0, 0.8, 0.15)`

A tulajdonos kifejezett kérése a látható rugós túllendülés a söpréshez; ez csak erre a mozgásra írja felül az EggProject „ne pattogjon” szabályát. A többi mozgás visszafogott.

## Megvalósítás

- Egy önálló HTML, külső kérés nélkül, JavaScript nélkül (se `setTimeout`, se `setInterval`, se `requestAnimationFrame`). A fázisokat CSS `animation-delay` és kitöltési módok (`backwards`, `both`) sorolják egymás után.
- Az alapállapot (animáció nélkül) a végső logó, ezért a csökkentett mozgás pixelre ugyanazt adja, mint a `static.html`: `@media (prefers-reduced-motion: reduce)` kikapcsolja az animációkat, a szürke réteg kivágva marad, a vonal és a csúszka átlátszó.
- A logó részei (`<defs>`-ben, egyszer) kétszer szerepelnek `<use>`-zal: szürke és színes rétegben. A kivágás mozgó `overflow:hidden` burkoló, amelynek belső rétege ellentétesen tolódik el (csak `transform`), ugyanazzal a rugós görbével, ezért pontosan a vonalat követi.
- A `#splash` `position: fixed; inset: 0`. A logó szélessége `clamp(260px, 78vw, 560px)`.
- Kihagyva: a 2. terv nyilainak végtelen lélegzése, mert a 3. fázisban semmi nem mozoghat a 9. terven kívül.

## Fájlok és méretek

| Fájl | Méret |
| --- | --- |
| `static.html` | 6701 bájt |
| `animated.html` | 11671 bájt |

## Források

- Material 3 Expressive rugó tokenek (a fast spatial érték forrása): https://github.com/androidx/androidx/blob/androidx-main/compose/material3/material3/src/commonMain/kotlin/androidx/compose/material3/tokens/ExpressiveMotionTokens.kt
- Material 3 Expressive mozgásrendszer: https://m3.material.io/blog/m3-expressive-motion-theming
- Material 3 mozgás, működése: https://m3.material.io/styles/motion/overview/how-it-works
- Material 3 görbék (emphasized, decelerate, accelerate): https://github.com/material-components/material-web/blob/main/tokens/versions/v0_192/_md-sys-motion.scss
- CSS `linear()` easing, rugó közelítése mintapontokkal: https://developer.chrome.com/docs/css-ui/css-linear-easing-function
- `<easing-function>`, `linear()` szintaxis: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Values/easing-function
- Rugó fizika CSS `linear()`-rel: https://www.carmenansio.com/articles/spring-physics-css/

Megjegyzés: az m3.material.io oldalak böngészős megjelenítésűek, a szövegük géppel nem olvasható, ezért a számértékeket (0,6 és 800) az AndroidX forrásfájlból olvastam ki.

## Ellenőrzés

Fejetlen Chrome (Playwright, `headless: true`), 360x740 és 1440x900 nézetben. Az animációkat a betöltés után `document.getAnimations()` listával állítottam meg, és a `currentTime` beállításával léptettem, időzítő nélkül.

- Nincs konzolhiba, az egyetlen kérés maga a fájl.
- A `#splash` `position: fixed`, pontosan kitölti a nézetet; a háttér `rgb(17, 17, 20)` minden vizsgált képkockán (60 ms-tól 8400 ms-ig, 20 ms-os lépésekkel), a sarokpixel mindig ez.
- Egyetlen vizsgált képkocka sem üres (a legkevesebb nem háttér pixel: 1440 px szélességen 10099, 360 px-en 2547, a ciklus legüresebb pontján, 4900 ms körül).
- A ciklus zökkenőmentes: a 2. és a 3. kör képkockái a kör 0, 300, 700, 1100, 1700, 2500 és 3399 ms-os pontján pixelre azonosak; a kör határán nincs ugrás. Az összefűzés is zökkenőmentes: az első ciklus kezdete (4060 ms, az utolsó egyszeri animáció vége) pixelre azonos az egy körrel későbbi képkockával (7460 ms), mindkét méreten.
- Az animációk 21 db; a ciklus animációinak `iterations` értéke `Infinity`.
- Csökkentett mozgás mellett nem fut animáció, és a kép pixelre azonos a `static.html` képével mindkét méreten. A `static.html` a 13. terv statikus képétől legfeljebb 7 szintnyi élsimítási eltérésben tér el.
