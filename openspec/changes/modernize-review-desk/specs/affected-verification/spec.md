## ADDED Requirements

### Requirement: Az érintett ellenőrzések kiválasztása az összes függőség alapján

**SHALL** – A tervezőnek meg kell határoznia a PR legutolsó commitjának és a lekért main ágnak a legközelebbi közös ősét. A PR legutolsó commitját ezzel az őssel kell összehasonlítania. Hozzáadás, módosítás, áthelyezés és törlés esetén ki kell választania az ellenőrzéseket minden olyan érintett kódrészhez, amely közvetlenül vagy közvetve használja a forráskódot, a CSS-t, a fordítási katalógusokat vagy a konfigurációt. A CI és a Turbo a módosított csomagok és a tőlük közvetlenül vagy közvetetten függő csomagok érintett feladatait választja ki, a többit kihagyja. A kiválasztás kiterjed az egység-, integrációs, smoke és golden tesztekre, valamint a valódi Chrome-ban futó végponttól végpontig tartó tesztekre. Ha egy csomag változik, a projekt gyökérszintű minőségellenőrzéseinek is le kell futniuk.

#### Scenario: Közös összetevő közvetett használata

- **WHEN** Egy közös gomb vagy a hozzá tartozó stíluslap megváltozik, és mindkét kliens egy párbeszédablakon keresztül használja a gombot.
- **THEN** A kiválasztott ellenőrzések között mindkét kliens érintett csomagtesztjei és böngészős tesztjei szerepelnek.
- **AND** A kiválasztásról készült feljegyzés minden érintett teszthez megadja a módosult bemenetet és a tesztet futtató feladatot.

#### Scenario: Csak a webalkalmazást érintő bemenet

- **WHEN** A webalkalmazás egyik képernyője úgy változik, hogy a módosítás a bővítmény egyetlen bemenetét sem érinti.
- **THEN** A tervező kiválasztja az érintett webes teszteket és a gyökérszintű minőségellenőrzést.
- **AND** A bővítmény nem érintett tesztjeit kihagyja.

#### Scenario: Bemenet hozzáadása, áthelyezése vagy törlése

- **WHEN** Új fordítási katalógus kerül egy csomagba, egy konfigurációs fájl másik csomagba kerül, vagy egy bemenetet törölnek.
- **THEN** A tervező hozzáadáskor az új, törléskor a régi útvonalat használó kódrészek tesztjeit választja ki. Áthelyezéskor mind a régi, mind az új útvonal használóinak tesztjeit kiválasztja.

#### Scenario: Ismeretlen bemenet

- **WHEN** A módosítás olyan fájlt is érint, amelyet a tervező nem tud besorolni.
- **THEN** A tervezés sikertelen, és a tervező megnevezi a fájlt.

#### Scenario: Adatbázis-migráció és az azt használó működés változása

- **WHEN** Egy módosítás migrációt és olyan működést érint, amelyet egység-, integrációs, smoke és golden tesztek, valamint valódi Chrome-ban futó végponttól végpontig tartó tesztek fednek le.
- **THEN** A Turbo és a CI terve minden érintett feladatot felsorol a módosult bemenetekkel. A GitHub Actions eredményei igazolják a kiválasztott teszteket, köztük a migrációra, a mentésre és az alkalmazás működésére vonatkozó érintett próbákat.
- **AND** A lefedettség ellenőrzése sikertelen, ha bármelyik érintett próba hiányzik a tervből vagy a CI igazolt eredményeiből.

### Requirement: A Turbo feladatainak bemenetei és eredményei

**SHALL** – Minden csomaghoz deklarálni kell a függőségeket, a feladatok közötti kapcsolatokat, az összes beolvasott bemenetet és az előállított kimeneteket. A [Turbo](https://turborepo.dev/docs/crafting-your-repository/caching) azonos bemenetek esetén a kiválasztott feladatok érvényes, újrahasználható eredményeit a gyorsítótárból adja. A gyorsítótárból kiszolgált és a kihagyott feladatokat külön kell igazolni.

#### Scenario: Változatlan és módosult bemenet

- **WHEN** A próba engedélyezett gyorsítótárral, azonos bemenetekkel megismétli a kiválasztott feladatokat, majd módosít egy futáskor beolvasott fordítási katalógust.
- **THEN** Az ismétléskor a Turbo összesítője igazolja a találatokat, a kimenetek visszaállnak. A `cache: false` beállítású kiválasztott feladatok újra lefutnak.
- **AND** A katalógus módosítása után az érintett közvetlen és közvetett fogyasztók nem kaphatják a korábbi eredményt. A terv és a jelentés egyaránt igazolja a független feladatok kihagyását.

#### Scenario: Hiányos feladatleírás

- **WHEN** A feladat olyan fájlt olvas, olyan kimenetet állít elő vagy olyan másik feladatra támaszkodik, amely hiányzik a deklarációjából.
- **THEN** Az ellenőrzés megnevezi a feladatot és a hiányzó bemenetet, kimenetet vagy függőséget, és sikertelenül zárul.

### Requirement: Az ellenőrzések összehasonlítása minden leválasztás előtt és után

**SHALL** – A felülvizsgálóknak minden leválasztás előtt és után meg kell vizsgálniuk, hogy egyenértékű módosítások esetén mely ellenőrzéseknek kell lefutniuk és melyeknek kell kimaradniuk. Ezt össze kell vetniük a kiválasztásról készült feljegyzéssel és a GitHub Actions eredményeivel. Ha hiányzik egy várt feladat eredménye, vagy olyan feladat fut le, amelyet az érintettség, a szükséges függőségek és a mindenkori kötelező ellenőrzések alapján ki kellett volna hagyni, az összehasonlítás sikertelen. A felülvizsgálók rögzítik az eltérő feladat nevét és az eltérés okát, majd a kiválasztás javítása után megismétlik az ellenőrzést.

#### Scenario: Többletmunka

- **WHEN** Olyan feladat is lefut, amelyet az érintettség, a szükséges függőségek és a mindenkori kötelező ellenőrzések alapján ki kellett volna hagyni.
- **THEN** Az összehasonlítás sikertelen. A felülvizsgálók rögzítik a kihagyandó feladat nevét és futtatásának okát. A javítás utáni ellenőrzés akkor sikeres, ha minden várt feladat eredménye igazolt, a kihagyandó feladat pedig kimaradt.

#### Scenario: A megtakarítás felmérése

- **WHEN** A leválasztás előtt és után egyenértékű módosítások hatását mérik a vezérlőelemek, a fordítások és a konfiguráció esetében.
- **THEN** A mérési eredmények mindkét kódváltozathoz felsorolják a kiválasztott fájlokat, a lefutott teszteket és a futtatógépeken felhasznált percek számát.
- **AND** A futtatott feladatok kisebb száma önmagában nem bizonyít megtakarítást.

#### Scenario: Egy érintett kódrész kimarad

- **WHEN** Egy várt kódrész a tervező eredményéből és a GitHub Actions jelentéseiből is hiányzik.
- **THEN** A várt lefedettség ellenőrzése akkor is sikertelen, ha minden ütemezett feladat sikeresen lefutott.

### Requirement: A GitHub Actions mindenkori kötelező ellenőrzései

**SHALL** – A felülvizsgálatra kész PR pontos fején a `main` ág [mindenkori kötelező ellenőrzéseit](../../../../../.github/merge.md) hiánytalanul igazolni kell. Jelenleg négy munkafolyamat 36 eredménye szükséges. A GitHub Actions a ki nem osztott számozott feladatokat feladatszintű `if` feltétellel, a futtatógép kiosztása előtt kihagyja. Ha buildre van szükség, az ellenőrzési és a böngészős feladatoknak ugyanazt az egyszer elkészített buildet kell használniuk. A független felülvizsgálathoz és a beolvasztáshoz a végleges kódváltozat már meglévő CI-futását és az aktuális cím ellenőrzését kell alapul venni.

Mind az öt teszttípusnak futtathatónak kell lennie a CI-ben, és a GitHub Actionsnek minden érintett teszt eredményét igazolnia kell. Ahol a viselkedés helyettesítővel igazolható, a tesztnek helyettesítőt kell használnia. Ilyenkor az Effect-szolgáltatások helyére Effect-tesztréteg kerül. A PostgreSQL-hez írt SQL-t PGlite ellenőrzi. Csak az ezt igénylő integrációs és smoke tesztek használhatnak valódi PostgreSQL-t, a CI-ben ideiglenes, elkülönített konténerben, mesterséges adatokkal. A CI-tesztek nem kapcsolódhatnak éles adatbázishoz vagy NAS-hoz. A golden referenciák csak indokolt és felülvizsgált módosítással változhatnak. A teszt hibája nem indíthatja el a referencia automatikus frissítését.

#### Scenario: A tervezett feladatok teljesülnek

- **WHEN** A PR megfelel a beolvasztás feltételeinek.
- **THEN** Mindig nyolc ellenőrzésnek kell sikerülnie. A CI-ben ezek a `plan`, a `gates` és a `CI complete`, a címellenőrzésben a `pull request title`, a CodeQL-ben a `codeql-actions`, a `codeql-javascript-typescript` és a `codeql-python`, az auditban a `bun-audit`.
- **AND** A Turbo összesítései, a Vitest-fájlok, a gyökérszintű ellenőrzések és a Playwright-fájlok a `gates` által igazolt megosztott eredményekkel együtt megfelelnek a tervnek.
- **AND** A 12 `verify` és a 16 `browser` feladat mindegyikének eredménye `success`, ha a terv feladatot osztott rá, egyébként `skipped`. A kihagyott feladatok egyike sem kapott futtatógépet.

#### Scenario: A terv egyetlen tesztet sem választ ki

- **WHEN** A terv egyetlen számozott feladatot sem jelöl ki futtatásra.
- **THEN** A GitHub Actions még a futtatógépek kiosztása előtt kihagyja mind a 28 számozott feladatot, a fennmaradó nyolc ellenőrzésnek sikerülnie kell.
- **AND** A `gates` telepítés nélkül is ellenőrzi a PR célágához képest új commitok üzeneteit, a merge commitok kivételével.

#### Scenario: Csak a PR címe változik

- **WHEN** A felülvizsgálatra kész PR címe megváltozik, de a kódváltozat azonos marad.
- **THEN** A `pull request title` az új címet ellenőrzi, a CI nem indul újra.
- **AND** A sikertelen címellenőrzés megakadályozza a beolvasztást.

#### Scenario: Ellentmondó eredmények

- **WHEN** Egy számozott feladat eredménye hiányzik vagy eltér a tervtől.
- **THEN** A `CI complete` és a `merge-pr.ts` egyaránt elutasítja a futást.

#### Scenario: Kötelező eredmény hiánya

- **WHEN** A PR pontos fején a nyolc ellenőrzés közül bármelyik eredménye hiányzik vagy eltér a `success` értéktől, miközben az összes számozott eredmény megfelel a tervnek.
- **THEN** A PR nem olvasztható be.

#### Scenario: A golden teszt eltérést talál

- **WHEN** Egy kiválasztott golden teszt kimenete eltér a jóváhagyott referenciától.
- **THEN** A teszt sikertelen, a CI jelentése megmutatja az eltérést, a referencia változatlan marad, és a PR nem olvasztható be.

#### Scenario: A PR javított változata

- **WHEN** A felülvizsgáló kijavítja a sikertelen ellenőrzést okozó vagy a felülvizsgálat során feltárt hibát.
- **THEN** A felülvizsgáló a GitHub Actionsben ellenőrzi a PR javított, legutolsó commitját.
- **AND** Korábbi futás vagy helyi diagnosztika alapján a javított változat nem olvasztható be.

### Requirement: A tesztelt kódváltozatok bizonyítékainak megőrzése

**SHALL** – Minden GitHub-issue-ban az elfogadási feltételekhez kell kapcsolni a közös ősre, a PR pontosan azonosított legutolsó commitjára, a GitHub Actions-futásra és az alátámasztó eredményekre mutató hivatkozásokat. A böngészőben megfigyelhető működést valódi Chrome-ban kell igazolni. Az issue-ban rögzíteni kell a squash commitot, a kiadás ellenőrzését és a takarítást.

#### Scenario: A bővítmény alapvető működését ellenőrző tesztek kiválasztása

- **WHEN** A tervező kiválasztja a `ci-browser-smoke` tesztcsomagot.
- **THEN** A PR megőrzi a sikeres futás teljes kimenetét, a látható böngészőablakban futtatott Manifest V3-teszt eredményét és mindkét bemeneti kódváltozat azonosítóját.

#### Scenario: Látható változás a működésben

- **WHEN** A módosításnak látható eredménye van.
- **THEN** A PR a `docs/evidence/issue-<number>/` könyvtárban személyes adatoktól mentes képernyőképeket tartalmaz.
- **AND** Az issue-ban minden képernyőképre olyan hivatkozás mutat, amely pontosan a képet tartalmazó commitot azonosítja.

#### Scenario: A squash utáni kiadás ellenőrzése

- **WHEN** A PR beolvasztása után frissül a `main` ág.
- **THEN** Az issue rögzíti a Release futásának eredményét. Kiadás esetén igazolja a Git-címkét a kiadott commiton és a hozzá tartozó GitHub-kiadást.
- **AND** A kiadás külön verzióemelő PR, a `package.json` verziójának módosítása és új `CHANGELOG.md`-bejegyzés nélkül történik.
