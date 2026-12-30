## ADDED Requirements

### Requirement: Azonos HTTP-kiszolgálás minden környezetben

**SHALL** – A Deskben rögzíteni kell a Hyper egy olyan verzióját, amely támogatja az Effect v4-et. Helyben, a CI-ben és a telepített rendszerben ugyanazt a kompatibilis Bun-verziót kell használni. Éles környezetben kizárólag a Hyper kezelheti a HTTP-forgalmat. Az Effect v4 szolgáltatásainak meg kell őrizniük az alkalmazás működését és az erőforrások felszabadításának módját.

#### Scenario: A rögzített futtatókörnyezet telepítése

- **WHEN** A szervert a zárolási fájlban rögzített függőségekkel, a fájl módosítása nélkül fordítják le Linuxra, amd64 és arm64 architektúrára.
- **THEN** Mindkét fordítás ugyanazt a rögzített Hyper-kódváltozatot, Bun-verziót és a hozzájuk tartozó típusokat használja, mint a fejlesztői környezet és a CI.

#### Scenario: Össze nem illő verziók felismerése

- **WHEN** Bármely környezetben a Hyper 1.3.1 mellett a Bun 1.5-nél régebbi verziója fut.
- **THEN** A kompatibilitás ellenőrzése az adott környezetben sikertelen.

#### Scenario: Az éles átállás ellenőrzése

- **WHEN** A felülvizsgálók megvizsgálják a telepített szervert, és sikeres, valamint sikertelen kérésekkel is kipróbálják.
- **THEN** Mindkét esetben a Hyper kezeli a kéréseket, és a szerverben nincs lehetőség visszatérni a korábbi HTTP-megvalósításhoz.

### Requirement: Az állapotmódosító kérések sorrendje a teljes szerveroldalon

**SHALL** – Az `apps/server` és az `apps/drafts` minden kívülről érkező, állapotot módosító kérését az Effectnek kell kezelnie, az MCP-műveleteket és az átjárón érkező kéréseket is beleértve. A közös állapotot érintő, egymástól függő módosításokat sorrendben kell végrehajtani. Független műveletek párhuzamosan futhatnak. Globális várakozási sor nem használható. A Desk az állapotkép és a feliratkozás határával csak a változás véglegesítését és a hozzá tartozó esemény átadását rendezi közös sorrendbe. A hálózati kézbesítés a közös szakaszon kívül történik.

#### Scenario: Összefüggő és független írások

- **WHEN** Mindkét alkalmazásnál vezérelt Effect-tesztréteg az első írást a saját kritikus szakaszában, a véglegesítés előtt tartja vissza. A Deskben a megállítás megelőzi az állapotképpel és eseményközléssel közös határt. Ugyanazt az állapotot érintő második, valamint attól független harmadik írás érkezik. A próba a Deskben ugyanazon tétel, az `apps/drafts` esetében ugyanazon fiók egymástól függő műveleteit vizsgálja.
- **THEN** A harmadik művelet az első feloldása előtt befejeződik. A második csak az első véglegesítése vagy visszagörgetése után, az akkor érvényes állapot alapján módosíthat adatot.
- **AND** A két alkalmazás állapotmódosító műveleteinek jegyzékét a belépési pontokkal összevetve mindegyikhez azonosítható a végrehajtó Effect-szolgáltatás és az érintett közös állapot.

#### Scenario: Állapotkép készítése közben véglegesített változás

- **WHEN** A próba az állapotkép készítése közben indít írást, és az előfizető hálózati átvitelét visszatartja.
- **THEN** Az írás véglegesíthető a hálózati átvitel befejezése előtt. A változás pontosan egyszer jelenik meg az állapotképben vagy az azt követő események között.

#### Scenario: A már továbbított mentés és az egyszeri törlés versenye

- **WHEN** Az átjáró már továbbított egy mentést, amikor ugyanazon fiókban megerősítik a törlést. A teszt mindkét sorrendben vezérli az `apps/drafts` fiókzáránál a mentés véglegesítését és a törlés előkészítését, majd külön lépésben kézbesíti a Desk döntését.
- **THEN** Ha a mentés előbb módosítja a törlendő kört vagy egy változatot, a törléshez új megerősítés kell. Ha a törlés előkészítése kerül előre, a mentés megvárja a rendezést. A Desk elfogadó döntése után a késői mentés a fogadó lezárási tranzakciója előtt sem teheti elérhetővé a kijelölt munkát.

### Requirement: A HTTP- és az OpenAPI-szerződés megőrzése

**SHALL** – A bővítmény bejelentkezését és hozzáférését érintő jóváhagyott változások, valamint a `klasszikus` témaérték kivezetése kivételével a Desknek meg kell őriznie a v0.61.0 kiadás HTTP-metódusait, útvonalait, kérésformátumait, állapotkódjait, válaszfejléceit, üzenettartalmait és hibáit. A kiszolgált OpenAPI-dokumentumnak ugyanezeket a műveleteket kell leírnia.

#### Scenario: Meglévő kérések megismétlése

- **WHEN** A kliensek egyenértékű, mesterségesen előállított tesztadatokon megismétlik a v0.61.0 kiadás kéréseit.
- **THEN** A válaszok és a tárolt eredmények a tételek, jelölések, döntések, beküldések, munkamenetek, feladatok, beállítások és események esetében is megegyeznek a jóváhagyott eltéréseket figyelembe vevő referenciaértékekkel.
- **AND** Az `/openapi.json` útvonalon elérhető dokumentum útvonalai, műveletei és sémái megfelelnek a ténylegesen kiszolgált API-nak.

#### Scenario: Érvénytelen bemenet elutasítása

- **WHEN** Egy jogosult kliens üres feladatkulccsal küld POST-kérést egy beküldés létrehozására.
- **THEN** A Desk az eddigi 400-as hibát adja vissza, és nem hoz létre beküldést.

#### Scenario: Saját téma olvasása és írása a frissítés után

- **WHEN** A jogosult kliens lekéri a saját beállításait a korábban `klasszikus` értéket mentő fiókkal, majd olyan fiókkal is, amelyhez nincs mentett téma.
- **THEN** A válasz `theme` mezője az első esetben `eggproject`, a másodikban `null`.
- **AND** Ha az írásra jogosult kliens `eggproject` értéket küld, a Desk menti. A `klasszikus` és bármely más nem regisztrált témaérték írására a Desk 400-as választ ad, és a beállítások nem változnak.

#### Scenario: A lefordított webalkalmazás betöltése

- **WHEN** A Chrome megnyit egy tételre mutató közvetlen hivatkozást, és lekéri az oldalon hivatkozott statikus erőforrásokat.
- **THEN** A Desk a lefordított kezdőoldalt a beállított HTML-eredettel szolgálja ki, és minden erőforrást az eredeti bájtsorozattal és médiatípussal ad vissza.

### Requirement: A Desk és az MCP hitelesítési módjainak megőrzése

**SHALL** – A Desknek meg kell őriznie a webes munkameneteket, a többi kliens API-kulcsait, az MCP-bejelentkezést és az MCP-felderítést, valamint az MCP-erőforrások és a jogosultsági körök ellenőrzését.

#### Scenario: Meglévő hitelesítő adatok használata

- **WHEN** Egy bejelentkezett véleményező és a bővítményen kívüli egyik API-kliens is lekéri a saját beállításait.
- **THEN** Mindkét válasz kizárólag a megfelelő munkamenet vagy kulcs alapján azonosított fiók értékeit tartalmazza. Egyik válasz sem tárolható gyorsítótárban.

#### Scenario: A beállítások módosításának védelme

- **WHEN** Egy kliens kizárólag API-kulccsal, Origin fejléc nélkül, vagy idegen eredetről, Desk-munkamenettel próbál beállításokat módosítani.
- **THEN** A Desk a csak kulccsal küldött írási kérést 401-es, az idegen eredetűt 403-as állapotkóddal utasítja el.
- **AND** A tárolt beállítások változatlanok maradnak.

#### Scenario: MCP-kliens csatlakoztatása

- **WHEN** Egy jogosult kliens az `/mcp` végponton a 2025-06-18 verzióval kezdeményezi a kapcsolatot, vagy a 2026-07-28 verzió szerinti felderítést használja.
- **THEN** A kliens a v0.61.0 kiadás megfelelő protokollválaszait kapja, és használhatja a számára engedélyezett eszközöket.

#### Scenario: Más erőforráshoz adott jogosultság elutasítása

- **WHEN** Egy kliens a bővítménynek adott jogosultsággal próbálja használni az MCP-t.
- **THEN** A Desk még az eszköz futtatása előtt megtagadja a hozzáférést.

### Requirement: A Desk és a HTML-tartalmak forgalmának elkülönítése

**SHALL** – A Desknek közös és különálló hálózati figyelők esetén is meg kell őriznie a kiszolgálónév és az eredet ellenőrzését. A HTML-eredeten csak a tételekhez tartozó csomagok kiszolgálása és a keretek hozzárendelése engedélyezett. Kizárólag a beállított Desk-szülőoldal rendelheti hozzá a keretet az eredeti tételhez, körhöz, útvonalhoz és tokenhez.

#### Scenario: Egyező adatokkal rendelkező keret hozzárendelése

- **WHEN** A Desk szülőoldala elküldi a HTML-eredetre a HTML-tétel elkülönített keretétől kapott igazolást.
- **THEN** A hozzárendelés 204-es állapotkóddal tér vissza, és engedélyezi a Desk eredetét.

#### Scenario: Eltérő adatokkal rendelkező keret elutasítása

- **WHEN** A szülőoldal módosítja az igazolásban a tételt, a kört, az útvonalat vagy a tokent.
- **THEN** A hozzárendelés 400-as állapotkóddal tér vissza.
- **AND** Az idegen eredetről érkező kérésre a szerver az eredeti igazolással is 403-as állapotkódot ad vissza.

#### Scenario: A forgalom korlátozása a kijelölt kiszolgálónévre

- **WHEN** Egy kliens a HTML-tartalmakhoz tartozó kiszolgálónéven a Desk egyik API-ját, a Desk kiszolgálónevén egy tétel csomagját vagy egy ismeretlen kiszolgálónéven ezek bármelyikét kéri le.
- **THEN** A szerver akkor is elutasítja a kérést, ha a továbbítási fejlécekben a megfelelő kiszolgálónév szerepel.

### Requirement: A feltöltések és a médiafájlok kiszolgálásának megőrzése

**SHALL** – A Desknek meg kell őriznie a feltöltések ellenőrzését és korlátait, a teljes fájlok letöltését és a bájttartományokra adott válaszokat. Mind a kérés befejezésekor, mind a megszakításakor fel kell szabadítani a kérés erőforrásait a párhuzamos kérésektől függetlenül.

#### Scenario: A feltöltési korlát túllépése

- **WHEN** Egy jogosult kliens a beállított méretkorlátnál nagyobb tételt tölt fel.
- **THEN** A válasz megegyezik a v0.61.0 kiadás elutasító válaszával, és sem tétel, sem részleges médiafájl nem marad hátra.

#### Scenario: Párhuzamos feltöltések egyikének megszakítása

- **WHEN** Két tétel egyidejű feltöltése közül az egyik még a befejezés előtt megszakad.
- **THEN** Csak a befejezett feltöltésből jön létre tétel olvasható médiafájllal.
- **AND** A megszakított feltöltés után nem marad nyitott adatfolyam vagy ideiglenes fájl.

#### Scenario: Videó egy részének olvasása

- **WHEN** Egy jogosult kliens egy négybájtos videó 1-es és 2-es indexű bájtját kéri le.
- **THEN** A Desk 206-os állapotkóddal visszaadja a két bájtot, és a `Content-Range` fejléc értéke `bytes 1-2/4`.
- **AND** Az 5-ös és 6-os indexű bájt lekérésére a szerver 416-os állapotkódot ad vissza.

### Requirement: A véglegesített változások eseményeinek kézbesítése és az adatfolyamok felszabadítása

**SHALL** – A Desknek minden eseményfolyamot a kliens jogosultságainak megfelelő állapotképpel kell megnyitnia. A további értesítéseknek a tranzakciók véglegesítésének sorrendjét kell követniük, és csak véglegesített változásokról szólhatnak. A kliens kapcsolatának megszakadásakor fel kell szabadítani az adatfolyamát, és meg kell szüntetni a feliratkozását.

#### Scenario: Véglegesített változások megfigyelése

- **WHEN** A Deskhez csatlakozó webes kliens észlel egy beküldést, majd a beküldés hozzárendelésének módosítását.
- **THEN** A kezdeti állapotkép mindkét eseményt megelőzi, és az egyes változások már a róluk szóló értesítéskor olvashatók.

#### Scenario: Írás visszavonása

- **WHEN** Egy beküldés írása a véglegesítés előtt meghiúsul.
- **THEN** Egyetlen feliratkozó sem kap értesítést erről a beküldésről.

#### Scenario: Eseményfolyam és médiaátvitel megszakítása

- **WHEN** A funkcionális próba külön esetekben megszakít egy eseményfolyamot és egy médiafájl átvitelét, miközben egy másik kliens kapcsolata nyitva marad.
- **THEN** A többi kliens továbbra is megkapja az adatait.
- **AND** A megszakított kérés adatfolyama lezárul, feliratkozása megszűnik, és minden hozzá tartozó erőforrás felszabadul.

### Requirement: Folyamatban lévő művelet visszavonása

**SHALL** – A jogosult kérő a saját, azonosított írását sorban állás és továbbítás után is visszavonhatja a helyi tranzakció véglegesítéséig, több szolgáltatást érintő írásnál a Desk tartós véglegesítési döntéséig. Ha a visszavonás ér előbb a döntési ponthoz, az érintett írásból nincs sikeres nyugta vagy esemény. Későbbi visszavonáskor az eredeti eredmény érvényes. Ha az olvasó megszakítja a kérést a válasz átadása előtt, a szerver leállítja a kiszolgálást. Ha a címzett megszakítja az adatfolyamot, a szerver leállítja a további részek kézbesítését, a már átadott részek a címzettnél maradnak. A visszavonás leállítja a művelethez tartozó kéréseket és újrapróbálkozásokat. Az érintett szolgáltatások visszagörgetik a nyitott tranzakciókat, törlik a részadatokat és felszabadítják a foglalásokat. A visszavonási szándék a végrehajtás befejezéséig kieséskor is megmarad. Egy már véglegesített művelet utólagos visszavonása külön, későbbi funkció.

#### Scenario: Várakozó művelet visszavonása

- **WHEN** A jogosult kérő a saját, sorban várakozó műveletének visszavonását kéri. A próba megvárja annak rögzítését, majd felszabadítja a szükséges kapacitást.
- **THEN** A művelet kikerül a sorból. A felszabadult kapacitás mellett sem indul el hozzá kérés vagy újrapróbálkozás. A független munka befejeződhet.
- **AND** Külön próbákban a helyi írás visszavonása a tranzakció véglegesítése előtt megakadályozza az írást, utána érintetlenül hagyja az eredményt. Az olvasó a válasz átadása előtt megszakítja a kérést, és nem kap választörzset. Adatfolyamnál a címzett az első rész átvétele után bontja a kapcsolatot. A már átvett rész megmarad, további bájt vagy esemény nem érkezik, a kiszolgáló felszabadítja a folyam erőforrásait.

#### Scenario: Továbbított művelet visszavonása szolgáltatáskiesés mellett

- **WHEN** A vezérelt Effect-próba a fogadó előkészítése után engedi továbbfutni a fogadót. A Desk előbb a visszavonást rögzíti. A kapcsolat a döntés kézbesítése előtt megszakad. A fogadó megpróbálja befejezni az írást, majd újraindítás után egyezteti a döntést.
- **THEN** Az átjáró a visszavont művelet késői eredményét sem nyugtázza sikerként és nem szolgálja ki. A helyreállás után a fogadó szolgáltatás is megkapja a visszavonást. A kapcsolódó kérések és újrapróbálkozások leállnak, az esetleg még nyitott helyi tranzakció visszagördül, az előkészített eredmény a kiesés alatt is elérhetetlen marad. A visszavont művelet után sem részadat, sem foglalás, sem véglegesítési esemény nem marad.
- **AND** Az ismételt kézbesítés után is sértetlen a korábbi véglegesített állapot, ugyanazon munka eltérő változata és a párhuzamosan végzett független munka.
- **AND** A független munka és a kézi beküldés folytatódhat.

#### Scenario: Véglegesítés a visszavonás előtt

- **WHEN** A vezérelt Effect-próbában az előkészítés után a Desk a véglegesítést rögzíti először. A kapcsolat a döntés kézbesítése előtt megszakad.
- **THEN** A későbbi visszavonás már nem változtatja meg a döntést.
- **AND** A kézbesítés előtti kieséskor a fogadó önállóan nem jelez sikert.
- **AND** Helyreállás után az érvényes eredmény ismételt kézbesítés mellett is pontosan egyszer jelenik meg.
- **AND** A független munka és a kézi beküldés folytatódhat.

#### Scenario: Újraindítás érvényes előkészítéssel

- **WHEN** Külön menetekben a tartós előkészítés után, döntés előtt újraindítjuk a Desket. A kliens egyik menetben sem tér vissza.
- **THEN** Érvényes igazolás és érvényes döntési feltételek mellett a Desk véglegesítést rögzít a kézbesítési feladattal együtt.
- **AND** Az új változat egyszer válik olvashatóvá, a fiók terhelése a két változat elszámolt méretének különbségével változik.
- **AND** Minden esetben az első rögzített döntés jut el a fogadóhoz, a foglalás egyszer szabadul fel, és az ismételt kézbesítés után is ugyanaz az eredmény és az elszámolás.

#### Scenario: Újraindítás és a visszavonás oka

- **WHEN** Külön menetekben a tartós előkészítés után, döntés előtt újraindítjuk a Desket. A kliens egyik menetben sem tér vissza.
- **THEN** Igazoltan végleges érvénytelenségnél a próba egyetlen tartós visszavonást és hozzá tartozó kézbesítési feladatot talál.
- **AND** A rögzített ok az előkészítés végleges érvénytelensége, és a kérő az eredmény lekérésekor erről kap elutasítást.
- **AND** Külön, a jogosult kérő visszavonásával végzett menetben ugyanennek a tartós döntésnek az oka a kérő visszavonása.
- **AND** Mindkét visszavonás után az előző nyugtázott változat marad olvasható és elszámolva.
- **AND** Minden esetben az első rögzített döntés jut el a fogadóhoz, a foglalás egyszer szabadul fel, és az ismételt kézbesítés után is ugyanaz az eredmény és az elszámolás.

#### Scenario: Újraindítás elérhetetlen fogadóval

- **WHEN** Külön menetekben a tartós előkészítés után, döntés előtt újraindítjuk a Desket. A kliens egyik menetben sem tér vissza.
- **THEN** Elérhetetlen fogadó mellett a művelet függőben marad, az előző változat olvasható, a foglalás megmarad.
- **AND** A fogadó visszatérésekor ugyanaz a művelet rendeződik.
- **AND** Minden esetben az első rögzített döntés jut el a fogadóhoz, a foglalás egyszer szabadul fel, és az ismételt kézbesítés után is ugyanaz az eredmény és az elszámolás.

#### Scenario: Újraindítás rögzített döntés után

- **WHEN** Külön menetekben már rögzített véglegesítéssel, illetve visszavonással indítjuk újra a Desket. A kliens egyik menetben sem tér vissza.
- **THEN** Minden esetben az első rögzített döntés jut el a fogadóhoz, a foglalás egyszer szabadul fel, és az ismételt kézbesítés után is ugyanaz az eredmény és az elszámolás.
