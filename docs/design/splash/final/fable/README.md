# Az arany vonal három élete

**Tervező modell:** fable

Egyetlen splash, amely három korábbi tervet fűz össze a kért sorrendben: a 2. terv felépülése (`sonnet/2`), a 13. terv arany összevető vonala (`opus/4`), majd a 9. terv (`fable/3`) választóvonala, végtelenül ismétlődő eseménnyel. A háttér az első képkockától végig a 13. terv grafitja, `#111114`.

## A történet

A három szakaszt egyetlen szereplő köti össze: az arany vonal. Háromszor vált szerepet, és közben soha nem tűnik el.

1. **Csúszka.** A logó a 2. terv koreográfiájával épül fel a részeiből, de még szürkén és halványan: ez az „előtte” állapot, amelyet a 13. terv majd átszínez. A felépülés végén a fogantyú két nyila széthúzódik (ez a 2. terv saját következő mozdulata), mintha valaki megfogná a csúszkát.
2. **Összevető vonal.** A jel csúszkájáról leválik egy arany vonal: a fogantyú közepéből nő ki, pontosan a csúszka alakjára, aztán elvékonyodik, megnyúlik, és hátrahúzódik a logó bal széle elé, mint egy megfeszített rugó. Innen elengedve végigfut a logón, és amerre jár, a szürke logó színesre vált. A jobb szélen túlfut a célján, visszaleng, és megáll.
3. **Választóvonal.** A söprés egyetlen darabot hagy szürkén: a két szó közti vonal helyét. Az arany vonal ide tér vissza, a választóvonal alakjára húzódik össze, és ő maga lesz a logó arany választóvonala. Innentől a felirat és a jel áll, és csak a választóvonal él: időnként beszürkül, összehúzódik, kinyílik, majd visszaarannyul, egyenletes sebességgel. Ez ismétlődik végtelenül.

Az arany vonal végig ugyanaz az elem: a logó választóvonalának téglalapja az eredeti koordinátáival, amelyet a mozgás csak eltol és nyújt.

## A szakaszok

Az idők a betöltéstől számított ezredmásodpercek.

### 1. szakasz: felépülés szürkében (2. terv), 0–1750

| Mikor | Mi mozog |
| --- | --- |
| 0–700 | a jel két fele: a bal fél balról, a jobb fél jobbról érkezik (18 egység eltolás, előtűnés) |
| 250–950 | a jel csúszkája a közepéből kinő |
| 550–1250 | a fogantyú 60%-ról a teljes méretére nő és előtűnik |
| 750–1450 | a két nyíl 6 egységgel lejjebbről a helyére emelkedik |
| 700–1400 | a „Review” szó |
| 900–1600 | a szavak közti vonal a közepéből kinő |
| 1050–1750 | a „Desk” szó |
| 1500–1750 | a két nyíl 18%-kal széthúzódik; 1750–2000 között, a vonal leválása közben záródik vissza |

Minden lépés 700 ms, `--ep-ease-out`, a 2. terv késleltetéseivel. Az egész logó szürke (`grayscale(1)`) és 40%-os átlátszóságú, ahogy a 13. terv „előtte” rétege.

### 2. szakasz: az arany vonal átszínezi a logót (13. terv), 1750–4180

| Mikor | Mi mozog |
| --- | --- |
| 1750–1990 | leválás: az arany vonal a fogantyú közepéből a csúszka méretére nő (10 × 120 egység) |
| 1990–2350 | felhúzás: a vonal a logó szélességének −2%-ára húzódik vissza, a választóvonal szélességének 60%-ára vékonyodik, a logó magasságának 140%-ára nyúlik, és megjelenik a halvány arany fénye |
| 2350–3680 | söprés rugóval: a vonal −2%-ról 101%-ra megy; tőle balra a színes logó látszik, jobbra a szürke. 2698-nál éri el a célt, 2842-nél a csúcson 110,8%-on áll, 3306-ra 100,07%-ig leng vissza, aztán megnyugszik |
| 3680–4180 | hazatérés: a vonal a szavak közti szürke helyre megy (69,3%), közben a választóvonal alakjára húzódik össze, a fénye kialszik; megérkezéskor a szürke hely eltűnik alóla |

A színváltás iránya végig szürkéből színesbe tart. A söprés után a színes réteg már nem változik, a visszaúton semmi nem szürkül vissza. A színes és a szürke réteget egy-egy `overflow: hidden` ablak vágja, amely a vonallal együtt mozog, a belső rétege pedig ellentétesen (csak `transform`, a `sonnet/4` megoldása).

### 3. szakasz: a választóvonal időnkénti eseménye, 4180-tól

A tulajdonos döntése szerint a 3. szakaszban a felirat és a jel nem mozdul, nem halványul és nem változik a mérete. Csak a két szó közti arany vonal mozog: időnként beszürkül, összehúzódik, kinyílik, és visszaarannyul, egymás utáni lépésekben, egyenletes (`linear`) sebességgel.

Egy ciklus 4800 ms. A ciklus első és utolsó képkockája a kész logó arany vonallal, ezért nincs ugrás. A ciklus eleje egybeesik a vonal megérkezésével. Az 1. és a 2. szakasz minden animációja legkésőbb 4180-ra befejeződik.

| A cikluson belül | Mi történik |
| --- | --- |
| 0–2400 | nyugalom: a kész logó, arany vonallal |
| 2400–2880 | a vonal beszürkül (`grayscale(1)`) |
| 2880–3360 | a szürke vonal a magassága 12%-ára húzódik össze |
| 3360–3840 | a szürke vonal kinyílik a teljes magasságára |
| 3840–4320 | a vonal visszaarannyul |
| 4320–4800 | nyugalom |

## A rugó

A söprés a Material 3 Expressive mozgásrendszerének rugója. A Material 3 dokumentációja szerint a térbeli (spatial) rugó túlfut a végértéken és visszaleng, a weben pedig a rugót utánzó görbét kell használni. A görbe a csillapított rugó egyenletének mintavételezése a CSS `linear()` függvényével:

`x(t) = 1 − e^(−ζ·ω₀·t) · (cos(ω_d·t) + ζ/√(1−ζ²) · sin(ω_d·t))`

| Paraméter | Érték |
| --- | --- |
| csillapítási arány (ζ) | 0,6 — a Material 3 Expressive „fast spatial” rugójáé |
| merevség | 64 (tömeg 1, ω₀ = 8 rad/s, ω_d = 6,4 rad/s) |
| mintavétel | 47 pont, 1328 ms; a CSS-ben 1,33 s |
| a vonal útja | a logó szélességének 103%-a (−2%-tól 101%-ig) |
| túllövés számolva | e^(−π·ζ/√(1−ζ²)) = 9,48% |
| túllövés mérve | az út 9,50%-a: 54,8 képpont 1440 széles nézetben, 26,8 képpont 360 széles nézetben |
| visszalengés | egy látható: a csúcsról a cél alá, az út 0,90%-áig megy vissza, aztán megáll |
| időpontok | cél elérése 348 ms, csúcs 492 ms, visszalengés mélypontja 956 ms a söprés kezdete után |

A „fast spatial” rugó merevsége a Material 3-ban 800. Azzal a csúcs 139 ms-nál lenne, ami gombméretű elemhez való. A vonal itt a teljes logón megy át, ezért a merevség 64: ugyanaz a rugó, 3,54-szeresére nyújtott idővel. A túllövés aránya csak a csillapítási aránytól függ, ezért ugyanannyi marad. A Material 3 is azt írja, hogy a nagyobb elemek lassabb rugót kapnak.

Az EggProject design skill tiltja a pattogó mozgást. A tulajdonos döntése szerint ez a söprés kivétel, ezért rugó csak a söprésben van. A felhúzás és a hazatérés az `--ep-ease-in-out` görbét használja, túllövés nélkül; a 3. szakasz egyenletes sebességű.

## Felhasznált tokenek

- sötét téma `--ep-bg` `#111114` — a háttér, a 13. terv `animated.html` fájljából kiolvasva (`--ep-bg-dark`)
- `--ep-blue-600` `#2E5BE0` — a jel bal fele és a jobb fél kerete
- `--ep-paper-200` `#ECE7DA` — a jel jobb fele és a két szó
- `--ep-yolk-500` `#E3B563` — az arany vonal, a jel csúszkája és fogantyúja; a vonal fénye ugyanez a szín 45%-os átlátszósággal
- `--ep-ink-900` `#0A1230` — a fogantyú gyűrűje és nyilai
- `--ep-ease-out` `cubic-bezier(0.22, 1, 0.36, 1)` — a felépülés és a kilépés lépései
- `--ep-ease-in-out` `cubic-bezier(0.65, 0, 0.35, 1)` — a leválás, a felhúzás és a hazatérés
- a 3. szakasz lépései egyenletes (`linear`) időzítésűek, 480 ms-osak

A logó a `docs/design/logo/opus/2/logo-inverse.svg`, változatlan alakokkal, rétegekre bontva az eredeti koordinátákkal.

## Fájlok

| Fájl | Méret | Tartalom |
| --- | --- | --- |
| `animated.html` | 10299 bájt | a három szakasz |
| `static.html` | 6274 bájt | a kész logó a grafit háttéren |

Mindkét fájl önálló: nincs JavaScript, nincs időzítő, nincs külső kérés. A szakaszokat a CSS `animation-delay` és a kitöltési módok (`animation-fill-mode`) sorolják egymás után. A splash a `#splash` elem (`position: fixed; inset: 0`). Csökkentett mozgás mellett (`prefers-reduced-motion: reduce`) egy animáció sem fut, és a kész logó áll.

## Ellenőrzés

Fej nélküli Chrome-ban (Playwright, `headless: true`), 1440×900 és 360×740 nézetben, kiegészítésül 320×480, 740×360 és 2560×1440 méretben. A képkockák a `document.getAnimations()` betöltés utáni listájának megállításával és a `currentTime` beállításával készültek, időzítő nélkül.

- Nincs konzolhiba, és az egyetlen kérés maga a fájl.
- A `#splash` `position: fixed`, pontosan kitölti a nézetet, nincs görgetés.
- A túllövés a vonal mért helyéből 9,50% mindkét nézetben (2 ms-os lépésekkel mérve); a színes ablak széle és a vonal közti eltérés legfeljebb a logó szélességének 0,008%-a.
- A hurok varrat nélküli: a 4180, a 8980 és a 13 780 ms-os képkocka képpontra azonos 1440×900 és 360×740 nézetben.
- A 3. szakaszban csak egy végtelen animáció fut, a választóvonalé; a felirat és a jel nem mozog.
- Csökkentett mozgás mellett az `animated.html` képe képpontra azonos a `static.html` képével mindkét nézetben.
- A legszélső pillanatban (a rugó csúcsán) a vonal 360 széles nézetben 346 képpontnál, 320 széles nézetben 308 képpontnál áll, vagyis a nézeten belül marad.

## Források

- Material Design 3, Motion physics system (rugók, térbeli és effekt rugók, az expresszív séma túllövése, sebességek): https://m3.material.io/styles/motion/overview/how-it-works
- Material Design 3, Motion specs (weben a rugót utánzó görbe, átváltási táblázat): https://m3.material.io/styles/motion/overview/specs
- Material Design 3 blog, Adding Motion Physics with Jetpack Compose: https://m3.material.io/blog/m3-expressive-motion-theming
- Jetpack Compose Material 3, `ExpressiveMotionTokens.kt` (`SpringFastSpatialDamping = 0.6`, `SpringFastSpatialStiffness = 800`): https://raw.githubusercontent.com/androidx/androidx/androidx-main/compose/material3/material3/src/commonMain/kotlin/androidx/compose/material3/tokens/ExpressiveMotionTokens.kt
- Chrome for Developers, a `linear()` függvény rugó- és pattanásgörbékhez: https://developer.chrome.com/docs/css-ui/css-linear-easing-function
- MDN, `linear()` (az értékek 1 fölé is mehetnek): https://developer.mozilla.org/en-US/docs/Web/CSS/easing-function/linear
