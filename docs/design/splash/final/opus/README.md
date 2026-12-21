# Az arany vonal útja

**Tervező modell:** opus

Egyetlen splash, amely a tulajdonos által választott három tervet ebben a sorrendben fűzi össze: 2. terv (a logó a részeiből épül fel), 13. terv (az arany összehasonlító vonal a szürke „előtte” logót színes „utána” logóvá változtatja), 9. terv (a logó a szavak közti arany vonalból nő ki, és ez a teljes mozgás ismétlődik végtelenül). A háttér az első képkockától kezdve végig a 13. terv grafitja.

## A történet

Az arany vonal végig ugyanaz a szereplő, és minden szakaszban más a dolga.

1. Sötét grafiton a logó a részeiből felépül, ahogy a 2. tervben, de szürkén és halványan, vagyis az „előtte” állapotban. Így a következő szakasznak van mit felfednie.
2. A jel szürke csúszkájából kiemelkedik az arany vonal: megnyúlik, fényt kap, és elválik a jeltől. A logó bal széléig hátrahúzódik, mint egy felhúzott íj, aztán rugóként átfut a logón. Amerre jár, ott a logó színes lesz. A jobb szélen túlfut, visszaleng, és megáll. Ezután egy gyors rugós mozdulattal visszatalál a „Review” és a „Desk” közti helyére, ráfekszik a választóvonalra, és összezsugorodik pontosan a választóvonal méretére. Ettől kezdve ő a választóvonal.
3. A rugó lendülete azonnal átadódik a 9. tervnek, és annak teljes mozgása ismétlődik végtelenül. A két szó a vonal felé húzódva eltűnik benne, a jel elhalványul, a vonal arany maggá húzódik össze. Aztán a 9. terv sorrendjében minden újra megjelenik: előbb a jel, utána kinő a vonal, a két szó kétfelé kilép belőle, és a vonal lélegzik. A jel nem tűnik el teljesen, csak 30%-ig halványul, így a képernyő a kör egyetlen pillanatában sem üres.

Nincs vágás, üres pillanat vagy elsötétítés: a vonal már az 1. szakasz utolsó lépése alatt kiemelkedik, a visszatérés a felfedés végén indul, és a hurok első köre abban a pillanatban kezdődik, amikor a vonal eltűnik a vele pontosan egyező választóvonalban.

## Szakaszok

Az idő az oldal betöltésétől számít, ezredmásodpercben.

| Szakasz | Kezdet | Vég | Mi mozog |
| --- | --- | --- | --- |
| 1. Felépülés (2. terv) | 0 | 1750 | A szürke logó részei 700 ms-os lépésekben, `--ep-ease-out` görbével: a kék fél balról (0–700), a papír fél jobbról (0–700), mindkettő 18 egységnyi eltolással és előtűnéssel; a csúszka függőlegesen kinő (250–950); a fogantyú 60%-ról nő és előtűnik (550–1250); a nyilak (750–1450), a „Review” (700–1400) és a „Desk” (1050–1750) 6 egységnyit emelkedve tűnik elő; a választóvonal kinő (900–1600). A szürke réteg `grayscale(1)`, 40% átlátszósággal, ahogy a 13. tervben. |
| 2a. Kiemelkedés | 1600 | 2000 | Az arany vonal a csúszka helyén előtűnik, és a csúszka magasságáról (a logó 94%-a) a logó 140%-ára nyúlik, halvány arany fénnyel (`--ep-ease-out`). |
| 2b. Felhúzás | 2000 | 2450 | A vonal a csúszkától (a logó szélességének 11,9%-a) a logó bal széléig csúszik (`--ep-ease-in-out`). |
| 2c. Összevetés (13. terv) | 2450 | 4250 | A vonal rugóval a bal széltől a jobb szélig fut. Ami a vonaltól balra van, színes, ami jobbra, szürke. Csúcs 3110 ms-nál a logó szélességének 109,5%-án, visszalengés 3710 ms-nál 99,1%-ra, utána megáll a 100%-on. |
| 2d. Hazatalálás | 4250 | 4700 | A vonal a jobb szélről a választóvonalra (69,3%) ugrik vissza a Material 3 Expressive gyors térbeli rugójával. A színes logó színes marad. Túllendülés 4385 ms-nál. |
| 2e. Dokkolás | 4550 | 4900 | A vonal a választóvonal alakjára zsugorodik (szélessége 2,331-szeresére, magassága 0,3432-szeresére), a fénye 4550–4750 között kialszik, az utolsó 70 ms-ban elhalványul, és alatta a vele azonos választóvonal marad. |
| 3. Végtelen hurok (9. terv) | 4900 | végtelen | A 9. terv teljes mozgása: a jel, a „Review”, a „Desk” és a választóvonal, 4400 ms-os ciklusban (lásd lent). A szürke réteg és a mozgó arany vonal ekkor már nem látszik. |

## A rugó

A hivatalos Material 3 Expressive mozgástokenek (androidx `ExpressiveMotionTokens.kt`):

| Token | Csillapítási arány | Merevség |
| --- | --- | --- |
| Fast Spatial | 0,6 | 800 |
| Default Spatial | 0,8 | 380 |
| Slow Spatial | 0,8 | 200 |

A pattogó túllendülést kizárólag a csillapítási arány határozza meg: ζ = 0,6 mellett az elméleti túllendülés e^(−πζ/√(1−ζ²)) = 9,48%, a második kilengés 0,9%. Mindkét rugó ζ = 0,6-tal fut, a két szakasz a merevségben tér el:

- **Összevetés (2c):** ζ = 0,6, merevség 36 (ω = 6 rad/s), 1800 ms. A 800-as merevséggel a teljes logón átfutó vonal 140 ms alatt érne a csúcsra, és nem lehetne követni a felfedést, ezért itt kisebb a merevség, így a csúcs 650 ms-nál van. A túllendülés aránya ettől nem változik.
- **Hazatalálás (2d):** pontosan a Fast Spatial token, ζ = 0,6, merevség 800, 450 ms.

A rugó a CSS `linear()` időzítő függvénnyel készült: a csillapított rugó x(t) = 1 − e^(−ζωt)·(cos ω_d t + ζ/√(1−ζ²)·sin ω_d t) görbéjéből egyenletes közönként vett minták (az összevetésnél 61, a hazatalálásnál 31 pont, három tizedesre kerekítve, az utolsó pont pontosan 1). A felfedés csak eltolással dolgozik: a színes réteg egy mozgó, `overflow: hidden` keretben áll, a belső rétege ellenkező irányba mozog, a szürke rétegnél ugyanez fordítva, mindkettő ugyanazzal a `linear()` görbével, mint a vonal.

**Mért túllendülés** (fejetlen Chrome, a vonal középvonalának helyzete 5 ms-onként):

| | 1440×900 (logó 560 px) | 360×740 (logó 281 px) |
| --- | --- | --- |
| Összevetés: csúcs | 109,50% (3110 ms), 53 px | 109,50% (3110 ms), 27 px |
| Összevetés: visszalengés | 99,10% (3710 ms) | 99,10% (3710 ms) |
| Hazatalálás: túllendülés az út arányában | 9,40% (4385 ms) | 9,40% (4385 ms) |

## A hurok

Egy ciklus 4400 ms, `animation-iteration-count: infinite`, 4900 ms-nál indul.

| Idő a cikluson belül | Mi mozog |
| --- | --- |
| 0–420 | A „Review” 4%-ot jobbra, a „Desk” 4%-ot balra húzódik a vonal felé, és eltűnik; a jel 30%-ra halványul (az `--ep-ease-out` tükörképe, `cubic-bezier(.64,0,.78,0)`). |
| 240–480 | A választóvonal a magassága 11,4%-ára húzódik össze: egy arany mag marad. |
| 480–840 | A jel előtűnik (`--ep-ease-out`, ahogy a 9. tervben, ahol a jel az első lépés). |
| 600–960 | A választóvonal a közepéből újra kinő (`--ep-ease-out`, 120 ms-mal a jel után, ahogy a 9. tervben). |
| 780–1140 és 840–1200 | A „Review” és a „Desk” 4%-ról a helyére lép és előtűnik (`--ep-ease-out`, 300 és 360 ms-mal a jel után, ahogy a 9. tervben). |
| 960–2560 és 2560–4160 | A választóvonal lélegzik: átlátszósága 100%-ról 30%-ra, majd vissza (`--ep-ease-in-out`, 1600 ms-onként, ahogy a 9. tervben). |
| 4160–4400 | Nyugalom, majd a következő kör. |

A ciklus eleje és vége ugyanaz a nyugvó kép, és mindkét határon minden elem áll, ezért a körök között nincs ugrás. A hurok első köre ugyanabból a nyugvó képből indul, amelyben a dokkolás véget ér, ezért az átadás is ugrás nélküli. A színes réteg jelrészei egy `<g class="wm">` csoportban állnak, és ez a csoport halványul és tűnik elő.

## Felhasznált tokenek

- sötét téma `--ep-bg` `#111114` (a 13. terv grafitja, a `color-mix(in oklab, #0C0D11 97%, #E3B563)` kiszámított értéke): a háttér az első képkockától végig
- `--ep-blue-600` `#2E5BE0`: a jel bal fele és a jobb fél kerete
- `--ep-paper-200` `#ECE7DA`: a jel jobb fele és a szóvédjegy
- `--ep-yolk-500` `#E3B563`: a csúszka, a választóvonal, a mozgó arany vonal és a fénye (45%)
- `--ep-ink-900` `#0A1230`: a fogantyú gyűrűje és nyilai
- `--ep-ease-out` `cubic-bezier(0.22, 1, 0.36, 1)` és `--ep-ease-in-out` `cubic-bezier(0.65, 0, 0.35, 1)`

A logó a `docs/design/logo/opus/2/logo-inverse.svg`, az alakok változatlanok. A részek az eredeti koordinátákkal `<defs>` elemekként szerepelnek, és a szürke meg a színes réteg `<use>`-zal hivatkozik rájuk.

A tulajdonos kifejezetten látható rugós túllendülést kért a vonalnak. Ez csak erre a mozgásra írja felül az EggProject „nincs pattogás” szabályát.

## Fájlok

| Fájl | Méret |
| --- | --- |
| `static.html` | 6754 bájt, a nyugvó színes logó grafiton |
| `animated.html` | 10974 bájt |

Mindkét fájl önálló: nincs JavaScript, időzítő, betűtípus, kép vagy más hálózati kérés. A szakaszokat CSS `animation-delay` és kitöltési mód (`fill-mode`) sorolja egymás után. A `#splash` `position: fixed; inset: 0`. `prefers-reduced-motion: reduce` mellett nem fut animáció, és a szürke réteg és a vonal nem látszik: a kép a `static.html` képe.

## Ellenőrzés

Fejetlen Chrome (Playwright, `headless: true`), 1440×900 és 360×740 nézetben. Az animációkat a betöltés után azonnal lekért `document.getAnimations()` listán állítottam meg, és a `currentTime` beállításával léptettem, időzítő nélkül. Minden szakasz képkockáit megnéztem mindkét méretben.

- Nincs konzolhiba, az egyetlen kérés maga a fájl.
- A `#splash` mindkét nézetet pontosan kitölti, háttere `rgb(17, 17, 20)`.
- 22 animáció fut. Az 1. és 2. szakasz összes animációja legkésőbb 4900 ms-nál véget ér. Csak a hurok négy animációja (jel, „Review”, „Desk”, választóvonal) végtelen.
- A hurokban a jel átlátszósága 30% és 100% között mozog, és nincs üres képkocka: 100 ms-onként mérve a legkevesebb nem háttérszínű képpont 10255 (1440×900) és 2602 (360×740).
- A hurok képkockái egy ciklussal később képpontra azonosak (5 mintapont mindkét méretben), és a hurok első kezdőképe (4900 ms) azonos a későbbi kezdőképekkel.
- `prefers-reduced-motion: reduce` mellett 0 animáció fut, és a kép képpontra egyezik a `static.html` képével mindkét méretben.
- A hurok nyugvó képe alakra és helyzetre egyezik a statikus képpel. Eltérés csak az élsimításban van, mert a futó animációk miatt a böngésző máshogy rajzolja a réteget. Ha a hurok animációit leállítom, a kép képpontra egyezik.

## Források

- Material Design 3, Motion: https://m3.material.io/styles/motion/overview/how-it-works
- Material 3 Expressive rugótokenek (androidx forrás): https://github.com/androidx/androidx/blob/androidx-main/compose/material3/material3/src/commonMain/kotlin/androidx/compose/material3/tokens/ExpressiveMotionTokens.kt
- Jetpack Compose `MotionScheme` (standard és expressive mozgásséma): https://developer.android.com/reference/kotlin/androidx/compose/material3/MotionScheme
- Chrome for Developers, a `linear()` időzítő függvény rugókhoz: https://developer.chrome.com/docs/css-ui/css-linear-easing-function
- MDN, `linear()`: https://developer.mozilla.org/en-US/docs/Web/CSS/easing-function/linear
