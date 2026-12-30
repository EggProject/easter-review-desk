## ADDED Requirements

### Requirement: Minden adatbázis-frissítés kapjon verziószámot

**SHALL** – Az `apps/server` a `review_desk`, az `apps/drafts` a `review_desk_drafts` adatbázist használja ugyanazon a PostgreSQL-példányon, külön szerepkörrel és jelszóval. Mindkét alkalmazás kizárólag a saját adatbázisát frissítheti. Mindkét adatbázisban önálló, verziózott migrációs előzményt kell vezetni. Minden sémaváltozás, adatformátum-változás és önálló adatátalakítás számozott lépést kap. Induláskor mindkét alkalmazás automatikusan végrehajtja saját függő migrációit. A lépéseket verziósorrendben, pontosan egyszer kell véglegesíteni. Az alkalmazott lépések tartalma változatlan marad. Javítást csak új verzió vezethet be. A Desk kiadott migrációi, köztük a v0.61.0 tizenegy lépése és a `whole-element-marks`, valamint a Better Auth és a `desk_attempt` tábla lépései kizárólag a Deskhez tartoznak.

Mindkét alkalmazás induláskor összeveti a már alkalmazott lépések sorrendjét, azonosítóit és nevét a kiadott migrációs lista megfelelő első lépéseivel. Az első sikeres ellenőrzés után mindkét alkalmazás a saját adatbázisában az előzmények verziózott sémaváltásával egy tranzakcióban rögzíti az átvett lépések számát. Ez az érték üres tárban nulla, és később egyik tárban sem változhat. Csak az átvett lépéseknél hiányozhat az ellenőrzőösszeg. Minden újonnan végrehajtott lépés ellenőrzőösszegét az előzményében, a lépéssel azonos tranzakcióban kell rögzíteni. Későbbi induláskor a rögzített értéket össze kell vetni a kiadott lépés tartalmából számított ellenőrzőösszeggel. Az új sémából hiányzó vagy hibás átvételi határ, hiányos, ismételt, átnevezett vagy ismeretlen előzmény, illetve hiányzó kötelező vagy eltérő ellenőrzőösszeg esetén az érintett szolgáltatás a következő lépés előtt megáll.

#### Scenario: Indítás üres adattárral

- **WHEN** Az SQL-t ellenőrző teszt üres PGlite-adatbázison futtatja a Desk PostgreSQL-migrációit.
- **THEN** A Desk a kiadási jegyzék összes lépését az elsőtől kezdve az eredeti sorrendben, pontosan egyszer hajtja végre. Minden bejegyzés tartalmazza a lépés ellenőrzőösszegét.
- **AND** Az alkalmazás, a hitelesítés és a bejelentkezési kísérletek adatbázissémái már az első kérés előtt használatra készek.

#### Scenario: A piszkozatkezelő önálló indulása

- **WHEN** Az SQL-próba egy másik, üres PGlite-adatbázison futtatja a piszkozatkezelő migrációit.
- **THEN** Csak a piszkozatkezelő saját sémája és saját előzményei jönnek létre. Minden lépés sorrendben, egyszer szerepel. A Desk migrációi nem futnak le.

#### Scenario: Az újonnan végrehajtott migráció ellenőrzőösszege

- **WHEN** A próba mindkét adatbázisnál külön végrehajt egy függő migrációt, majd változatlan kiadott migrációkkal újraindítja az alkalmazást.
- **THEN** A lépés hatása és az ellenőrzőösszeget tartalmazó előzménybejegyzés együtt véglegesül. Újraindításkor az ellenőrzőösszeg egyezik, és az alkalmazás kihagyja a véglegesített lépést.

#### Scenario: Eltérő migrációs előzmény vagy megváltozott lépés

- **WHEN** A próba mindkét adatbázisnál külön hibás azonosítót, nevet vagy sorrendet, kihagyott, ismételt vagy ismeretlen előzménybejegyzést, hiányzó kötelező ellenőrzőösszeget, illetve egy már rögzített ellenőrzőösszegű lépés megváltozott kiadott tartalmát készíti elő.
- **THEN** Az érintett szolgáltatás a következő lépés futtatása előtt megáll. Az előzmény változatlan marad. A szolgáltatás nem jelez üzemkészséget és nem szolgál ki kérést.

#### Scenario: Meglévő adatok átalakítása sémamódosítás nélkül

- **WHEN** Mindkét adatbázis SQL-próbája meglévő rekordokat frissít. Az egyik esetben az adatformátum változik, a másikban csak a korábban tárolt értékek átalakítása szükséges.
- **THEN** Mindkét átalakítás saját verziót kap. A próba az elvárt eredményt és az egyszeri végrehajtást ellenőrzi a rekordokon és az előzményekben, újraindítás után is.

#### Scenario: A korábban mentett Klasszikus téma frissítése

- **WHEN** A PGlite-próba a Better Auth mezőinek létrehozása után `klasszikus`, `eggproject` és SQL `NULL` témaértékű fiókokkal futtatja a Desk következő függő migrációit, majd újraindítja a Desket.
- **THEN** A Desk külön számozott PostgreSQL-adatmigrációja a `"user".theme` mező minden `klasszikus` értékét `eggproject` értékre cseréli. Az eleve `eggproject` és a `NULL` értékek, valamint az összes fiók színmódja és nyelve változatlan marad.
- **AND** Újraindítás után ugyanezek az értékek olvashatók vissza, és az adatmigráció egyszer szerepel a Desk migrációs előzményeiben.

#### Scenario: Rendes adatbevitel

- **WHEN** A felhasználó kézi beküldést hoz létre a Deskben vagy szerveres piszkozatot ment.
- **THEN** Egyik adatbázis migrációs előzménye sem változik.

#### Scenario: Újraindítás függőben lévő módosítások nélkül

- **WHEN** A próba külön újraindítja mindkét alkalmazást az összes saját migráció sikeres befejezése után.
- **THEN** A migrációs előzmények, a séma és a tárolt adatok változatlanok maradnak.

#### Scenario: Az SQLite teljes kivezetése

- **WHEN** A felülvizsgálók ellenőrzik mindkét alkalmazás saját szerverkódját, konfigurációját, biztonsági mentési beállításait, telepítési állományait és tesztjeit.
- **THEN** Egyikben sem maradt SQLite-illesztő, külön SQL-változat, indítási lehetőség, tesztadatbázis vagy kompatibilitási ág. A telepített rendszer egyetlen támogatott adatbázisa a PostgreSQL.

### Requirement: Az adatbázis működésétől függő tesztek elkülönítése

**SHALL** – Ahol a vizsgált viselkedés helyettesítővel igazolható, a tesztnek helyettesítőt kell használnia. Ilyenkor az Effect-szolgáltatások helyére Effect-tesztréteg kerül. A [PGlite](https://pglite.dev/docs/) kizárólag a PostgreSQL-hez írt SQL ellenőrzésére használható. Csak az olyan integrációs vagy smoke teszt használhat ideiglenes, elkülönített CI PostgreSQL-konténert, amelynek a szerepkörökkel, a jogosultságokkal, a migrációk végrehajtásával vagy más viselkedéssel kapcsolatos elvárt eredményét tesztréteg és PGlite nem igazolja. A konténer és a tesztek mesterséges adatokat használnak. Éles adatbázishoz és NAS-hoz egyik teszt sem kapcsolódhat.

#### Scenario: A tesztek adatbázis-használatának ellenőrzése

- **WHEN** Az alkalmazás sikeres írásra, elutasításra vagy tárolási hibára adott válasza SQL futtatása nélkül ellenőrizhető.
- **THEN** A tesztréteg adja a megfelelő eredményt vagy hibát. A próba sem SQL-t, sem PGlite-ot nem futtat.
- **AND** Mindkét adatbázis migrációs SQL-jét külön próba futtatja PGlite-on. Külön eredmény rögzíti az előzményeket, a létrejött sémát és az átalakított adatokat.

#### Scenario: Az alkalmazások alapvető működése a CI-ben

- **WHEN** A CI smoke teszt Docker Compose-zal elindítja a Desket és a piszkozatkezelőt, majd mesterséges adatokkal elvégez egy kézi beküldést, valamint egy piszkozat mentését és visszaolvasását.
- **THEN** Mindkét alkalmazás a saját migrációi befejezése után jelez üzemkészséget. A Desk elérhető, a kézi beküldés elkészül, és a piszkozat az elvárt tartalommal olvasható vissza.
- **AND** A próba sikertelen, ha bármelyik alkalmazás indulása, elérhetősége vagy a vizsgált művelet eredménye eltér az elvárttól.

### Requirement: Az adatok megőrzése már használatban lévő rendszerek frissítésekor

**SHALL** – Az adattárolás módosítása előtt a frissítési teszteknek rögzíteniük kell a v0.61.0 kiadás mesterségesen előállított tesztadatait, médiafájljait és API-eredményeit. A Desk első átvételkor minden már alkalmazott migráció sorrendjét, azonosítóját és nevét az ellenőrzött kiadási jegyzék elejével egyezteti. Az utolsó igazolt lépéshez tartozó séma és adatátalakítások mellett ellenőrzi a kötelező mezők kitöltését, az elsődleges kulcsok egyediségét és az idegen kulcsok érvényességét. Az átvett bejegyzések azonosítója, neve és időpontja változatlan marad. Ellenőrzőösszeget utólag nem szabad hozzájuk írni. Minden `review_round.review_id` értékhez léteznie kell `review_identity.id` értéknek, a `review_round` táblában a `(review_id, n)` párnak egyedinek kell lennie.

A frissítés során meg kell őrizni a meglévő fiókokat, a `klasszikus` témaérték átalakításán kívül a beállításokat, valamint a bejelentkezési korlátokat, jogosultságokat, tételeket, jelöléseket, döntéseket, beküldéseket és a médiafájlokra mutató hivatkozásokat. A kötelező golden tesztek a frissítés előtti és utáni állapothoz rögzített referenciaértékekkel vetik össze a sémát, a migrációs előzményeket, az adatokat, a médiafájlok tartalmát, az API-válaszokat és a hibaüzeneteket. A bővítmény hozzáférését és a `klasszikus` témaérték kivezetését érintő jóváhagyott változások kivételével az API eredményeinek meg kell egyezniük a v0.61.0 kiadás referenciaértékeivel.

#### Scenario: A v0.61.0 kiadás mesterséges tesztadatainak és médiafájljainak frissítése

- **WHEN** Az SQL-próba PGlite-on végrehajtja a Desk migrációit a v0.61.0 mesterséges adataival, és összeveti a frissítés előtti és utáni sémát, migrációs előzményeket és adatokat a megfelelő referenciával. Külön próba a frissített adatokkal működő tesztrétegen összeveti az API-válaszokat, a hibaüzeneteket és a médiafájlok tartalmát a rögzített értékekkel.
- **THEN** A korábban `klasszikus` témájú fiókoknál `eggproject` olvasható vissza. A felhasználók megőrzik minden más beállításukat és jogosultságukat, és ugyanannyi bejelentkezési kísérletük marad, mint korábban.
- **AND** A tételek, jelölések, döntések és beküldések rekordjai megfelelnek az API eredeti válaszainak, és a rekordokban szereplő médiahivatkozások az eredeti fájlokat adják vissza.
- **AND** A séma, az előzmények, az adatok, a médiafájlok, az API-válaszok és a hibaüzenetek bármely eltérése a megfelelő referenciától sikertelenné teszi a próbát.

#### Scenario: A Desk örökölt migrációs előzményeinek első átvétele

- **WHEN** A PGlite-próba a v0.61.0 tizenegy bejegyzésével, majd külön a már végrehajtott `whole-element-marks` lépést is tartalmazó tizenkét bejegyzéssel indítja és újraindítja a Desket. Mindkét esetben a golden mintától eltérő, de érvényes felhasználói adatokkal is lefut.
- **THEN** Az ellenőrzött bejegyzések mindkét esetben változatlanok maradnak. Tizenegy átvett lépés után a Desk egyszer hajtja végre a 12. lépést, és vele együtt rögzíti az ellenőrzőösszegét. Csak az `anchor` mezővel rendelkező, `x = y = w = h = 0` jelölések szélessége és magassága változik 1-re. Tizenkét átvett lépésnél a Desk ellenőrzi az átalakítás eredményét, és kihagyja a 12. lépést. Újraindításkor egyik esetben sem változik az átvett lépések száma, és a 12. lépés sem fut le újra.

#### Scenario: Eltérés az örökölt állapot ellenőrzésekor

- **WHEN** A PGlite-próba külön menetekben eltérést készít elő az örökölt előzmények és az ellenőrzött kiadási jegyzék, a meglévő és a támogatott séma, illetve a meglévő és az elvárt adatállapot között. Az adathibát külön esetben olyan `review_round` sor képviseli, amelynek `review_id` értékéhez nem tartozik `review_identity` sor. A próba az előkészített hibás adathalmazt az átvételi ellenőrzés bemenetén adja át. Külön esetben a 12. lépés bejegyzése mellett hiányzik az elvárt jelölésátalakítás. Egy másik próba a tizenegy lépés átvétele után végrehajtott 12. lépés kötelező ellenőrzőösszegét törli az újraindítás előtt.
- **THEN** A Desk megáll a következő migráció előtt és nem jelez üzemkészséget. Az eredeti előzmény változatlan marad. A sikertelen első ellenőrzés nem rögzít átvételi határt, újraindításkor pedig a hiányzó ellenőrzőösszeg miatt a határ nem tolódhat el.

### Requirement: Kérések fogadása csak az összes migráció sikeres befejezése után

**SHALL** – Mindkét alkalmazás csak a saját migrációi sikeres befejezése, valamint saját sémája és előzményei ellenőrzése után jelezhet üzemkészséget és fogadhat kéréseket. A függő lépések és előzménybejegyzéseik együtt véglegesülnek vagy együtt gördülnek vissza. Hiba esetén a naplóban azonosítania kell a sikertelen lépést. A naplóba nem kerülhetnek személyes adatok vagy hitelesítő adatok.

#### Scenario: Hiba egy hátralévő migrációban

- **WHEN** A próba hibát idéz elő egy függő migráció véglegesítése előtt, külön a Desk, a Better Auth, a bejelentkezési kísérletek és a piszkozatkezelő frissítésekor.
- **THEN** Az érintett alkalmazás nem jelez üzemkészséget és egyetlen kérést sem szolgál ki. A sikertelen tranzakcióból sem adat- vagy sémamódosítás, sem előzménybejegyzés vagy ellenőrzőösszeg nem marad meg.
- **AND** A piszkozatkezelő hibája mellett a saját migrációit sikeresen befejező Desk továbbra is fogadhat kézi beküldéseket.
- **AND** A naplóból azonosítható a sikertelen verzió, de a napló nem tartalmaz felhasználói rekordokat vagy titkos adatokat.

#### Scenario: Újraindítás a migrációs hiba javítása után

- **WHEN** A hiba oka megszűnik, és az érintett alkalmazás újraindul.
- **THEN** A hátralévő migrációk befejeződnek, és a már végrehajtott lépések nem ismétlődnek meg.
- **AND** Az újraindított alkalmazás ugyanazokat az adatokat és médiafájlokat szolgáltatja, mint megszakítás nélküli migráció után.

### Requirement: Két egyidejű indítás ellenőrzése

**SHALL** – Mindkét alkalmazás zárolási lépéseit külön-külön, két független kapcsolatot modellező, vezérelt tesztréteggel kell ellenőrizni. Az első indító a véglegesítésig vagy a teljes visszagörgetésig tartja a zárat. A második indító csak a zár megszerzése, majd a migrációs előzmények és a séma újbóli ellenőrzése után folytathatja a munkát. A próba az alkalmazás lépéseit igazolja. A PostgreSQL-szerver tényleges zárolási viselkedéséről ebből és a PGlite-próbából nem lehet következtetést levonni.

#### Scenario: Az első indító sikeresen véglegesít

- **WHEN** Az első szimulált kapcsolat megszerzi a zárat. A második megkísérli ugyanazt a migrációt, majd az első véglegesít és feloldja a zárat.
- **THEN** A második a várakozás alatt nem ír. A zár megszerzése után újraolvassa az előzményeket és ellenőrzi a sémát. A befejezett lépést kihagyja. A verzió pontosan egyszer szerepel az előzményekben.

#### Scenario: Az első indító visszagörget

- **WHEN** A második szimulált kapcsolat várakozik, miközben az elsőn a migráció meghiúsul, és megkezdődik a teljes visszagörgetés.
- **THEN** A második csak a visszagörgetés befejezése után kapja meg a zárat. Ismét ellenőrzi az előzményeket és a sémát, majd elvégzi a hiányzó lépést. A próba egyetlen sikeres véglegesítést és egyetlen bejegyzést igazol az adott verzióhoz.

### Requirement: A Desk biztonsági mentésének tartalma

**SHALL** – A Desk szokásos biztonsági mentése kizárólag a `review_desk` adatbázist és a Desk végleges médiatárát tartalmazhatja. Ezt a CI-ben a mentés tényleges tartalmának ellenőrzésével és a mentésből elkülönített tesztcélra visszaállított mesterséges adatok és fájlok visszaolvasásával kell igazolni. A visszaolvasott adatokat és fájlokat golden teszt veti össze a jóváhagyott referenciával.

#### Scenario: A piszkozatok kizárása a biztonsági mentésből

- **WHEN** Az elkülönített CI-próba ugyanahhoz a tesztfiókhoz végleges képes beküldést, mentett képes piszkozatot és félkész feltöltést készít elő. Lefuttatja a Desk szokásos biztonsági mentését, ellenőrzi a tartalmát, majd elkülönített CI-tesztcélra visszaállítja és onnan visszaolvassa az adatokat és a fájlokat.
- **THEN** A visszaolvasott végleges beküldés rekordja és a hozzá tartozó kép tartalma egyezik a referenciával. A `review_desk_drafts` adatbázis, a piszkozatok adatai és képei, a részleges feltöltések és a piszkozatkezelő kulcsai hiányoznak mind a mentésből, mind a visszaállított tesztcélról.
- **AND** A próba sikertelen, ha a mentés vagy a visszaolvasás eredménye eltér, vagy bármely kizárt adat vagy fájl megjelenik.
