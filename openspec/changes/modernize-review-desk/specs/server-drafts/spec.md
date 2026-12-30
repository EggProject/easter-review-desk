## ADDED Requirements

### Requirement: Két külön szerveralkalmazás egy Docker Compose-projektben

**SHALL** – Az `apps/server` és az `apps/drafts` egy Docker Compose-projekt meglévő `default` hálózatán, külön Docker-konténerben és Bun-folyamatban fut. A Synology NAS-on opcionálisan használt Tailscale Serve közvetlenül az `apps/server` alkalmazáshoz kapcsolódik. Mindkettő a Hypert és az Effect v4-et használja, és külön frissíthető. A backend minden külső állapotmódosító kérését az Effect kezeli. Az egymástól függő műveletek sorrendben futnak, a független kérések párhuzamosan is haladhatnak. A Desk kezeli a bejelentkezést és az engedélyeket. A belső szolgáltatás menti, visszaolvassa és törli a piszkozatokat, ellenőrzi a keretet és a lejáratot. A bővítmény csak a Desk saját eredetén, az átjáró `/api/extension/drafts` útvonalán és alútvonalain érheti el a piszkozatokat.

#### Scenario: A szolgáltatás önálló frissítése

- **WHEN** A telepítési próba [külön-külön frissíti](https://docs.docker.com/compose/how-tos/production/) a két alkalmazást egymással kompatibilis verziókra. Minden frissítés előtt és után rögzíti a konténerek azonosítóját, a futó verziókat és a két folyamat indulási idejét.
- **THEN** Mindig csak a frissített alkalmazás verziója változik. A másik konténer azonosítója és folyamatának indulási ideje változatlan. Az `apps/drafts` frissítése alatt a Desk végig fogadja a kézi beküldéseket. Mindkét frissítés után visszaolvasható a korábban mentett, érvényes piszkozat az átjárón keresztül.
- **AND** Az `apps/drafts` a [meglévő `default` hálózaton](https://docs.docker.com/compose/how-tos/networking/) érhető el, közzétett port és nyilvános cím nélkül. Kívülről kizárólag a Desk átjáróján keresztül fogad alkalmazáskérést. Az átjáró és a piszkozatkezelő kölcsönösen hitelesíti egymást (mTLS). Valódi Chrome-ban a bővítmény egyetlen Desk-címet használ. A böngésző sem a belső szolgáltatás közvetlen címén, sem a HTML-tartalmak eredetén nem érhet el piszkozatot.

#### Scenario: A belső kapcsolat kölcsönös hitelesítése

- **WHEN** A próba külön vizsgálja az átjáró érvénytelen klienstanúsítványát és a piszkozatkezelő érvénytelen szervertanúsítványát.
- **THEN** Mindkét esetben meghiúsul a kapcsolat a piszkozat átadása előtt. A mentett változat érintetlen marad. A Desk továbbra is fogadja a kézi beküldéseket.

#### Scenario: A két adatbázis jogosultságainak és migrációinak CI-próbája

- **WHEN** Az érintett CI-integrációs próba ellenőrzi a Docker Compose-projekt hálózatait és közzétett portjait. A futáshoz létrehozott, elkülönített PostgreSQL-konténerben, mesterséges adatokon mindkét alkalmazás külön jelszavas szerepkörével megkísérli a csatlakozást a saját és a másik adatbázishoz. A saját adatbázisban futtatja a migrációkat, majd ismét elindítja az alkalmazást.
- **THEN** A telepítés nem hoz létre új hálózatot és nem tesz közzé piszkozatkezelő portot. A Desk csak a `review_desk`, a piszkozatkezelő csak a `review_desk_drafts` adatbázist érheti el. A másik adatbázishoz mindkét [szerepkör](https://www.postgresql.org/docs/current/ddl-priv.html) csatlakozását elutasítja a PostgreSQL. Mindkét alkalmazás saját [verziózott migrációit](../database-upgrades/spec.md) futtatja sorrendben, pontosan egyszer. Minden séma- vagy adatformátum-változás és önálló adatátalakítás új migrációt kap. Az alkalmazott lépések előzménye megváltoztathatatlan. A rendes adatbevitelhez nem kell migráció. Sikertelen migráció után az érintett szolgáltatás nem jelez üzemkészséget.
- **AND** A szokásos Desk-mentés tartalmazza a próba Desk-adatát. A mentési szerepkör nem fér hozzá a piszkozat-adatbázishoz, a próba piszkozata és képe hiányzik a mentésből.
- **AND** A valódi PostgreSQL-jogosultságokat és migrációkat kizárólag az érintett CI-futás ideiglenes konténere igazolja. A próba éles adatbázis és NAS elérése nélkül fut. Az érintett frissítési smoke és golden próbákat a CI futtatja. Az éles szolgáltatás frissítésekor nem fut smoke teszt. Ahol a viselkedés helyettesítéssel igazolható, kötelező a mock vagy a vezérelt Effect-tesztréteg. A PostgreSQL-dialektusú SQL ellenőrzésére PGlite szolgál.

#### Scenario: Az adatok útjának ellenőrzése

- **WHEN** A próba valódi Chrome-ban nyomon követi egy képes piszkozat mentését és visszaolvasását.
- **THEN** A megjelölt oldal pontos URL-je csak a mentési kérés és a visszaolvasási válasz törzsében jelenhet meg. A HTTPS-kérés nem küld sütit és nem követ átirányítást. A válasz tiltja a gyorsítótárazást. A szolgáltatás kizárólag a hitelesített átjárótól fogad kérést, felhasználói token és süti nélkül.
- **AND** A piszkozat tartalma és képei csak a szolgáltatás elkülönített, titkosított tárába kerülnek. A Desk munkaterében, eseményeiben, naplóiban és biztonsági mentéseiben nincs nyomuk.

### Requirement: Választható szerveres mentés a bővítményben

**SHALL** – A [mentési kapcsoló](../interface-parity/spec.md), a [külön hozzájárulás](../extension-access/spec.md), az engedély, a darabszámkorlát és a piszkozatok ugyanazon Desk-fiókhoz tartoznak minden gépen és Chrome-profilban. A Desk kezeli a közös állapotot. Minden bejelentkezés külön visszavonható. Csak a hozzájárulás után megkezdett vagy az aktuális engedéllyel a szerverről visszaállított munka menthető.

#### Scenario: Új és frissített Chrome-profil

- **WHEN** A felhasználó valódi Chrome-ban új telepítésből vagy a kapcsolót még nem tartalmazó változat frissítése után olyan fiókba jelentkezik be, amelynél még nem engedélyezte a mentést.
- **THEN** A kapcsoló kikapcsolt állásban jelenik meg. A bővítmény a beállítások és az oldalpanel újranyitásakor sem küld piszkozatkérést.

#### Scenario: Ugyanaz a Desk-fiók két Chrome-profilban

- **WHEN** A próba két valódi Chrome-példányt indít [külön felhasználói adatkönyvtárakkal](https://playwright.dev/docs/api/class-browsertype#browser-type-launch-persistent-context). Mindkét profilban önálló bővítménytelepítés fut. A felhasználó ugyanazzal a fiókkal jelentkezik be ugyanabba a Deskbe. Az első profilban bekapcsolja a mentést és ment egy piszkozatot. A másodikban ugyanazt az URL-t nyitja meg.
- **THEN** A második profilban is be van kapcsolva a mentés. A felhasználó újabb hozzájárulás nélkül kiválaszthatja és visszaállíthatja az első profilból mentett munkát. A cím megnyitása önmagában nem tölti be a piszkozatot.
- **AND** A próba mindkét profilban ellenőrzi a [Chrome szinkronizált tárába](https://developer.chrome.com/docs/extensions/reference/api/storage#storage-areas) írt adatokat. Sem a kapcsoló állása, sem a mentési engedély nem kerülhet ide.
- **AND** A második bejelentkezés visszavonása után azzal a kapcsolattal sem olvasni, sem menteni nem lehet. Az első profilban a mentés és a visszaállítás működik. Ha új bejelentkezés után a felhasználó a második profilból kikapcsolja a mentést, ez mindkét profilra érvényes.

#### Scenario: A kézi beküldés előtt továbbítható adatok

- **WHEN** A próba valódi Chrome-ban [helyettesített hálózati válaszokkal](https://playwright.dev/docs/mock) tölti be a tesztoldalakat. Egy másik fülön a `/masik-42` oldal van nyitva, az előzményekben a `/elozmeny-73` útvonal szerepel. A felhasználó külön hozzájárulással bekapcsolja a mentést, majd a `https://pelda.test/terv?valtozat=8#reszlet` oldalon új jelölést készít képernyőképpel, megjegyzéssel és kiválasztott céllal. A mentés nyugtázása után bezárja és újra megnyitja a panelt.
- **THEN** A próba a mentéskor és a visszaolvasáskor átvitt adatokban ellenőrzi a teljes webcímet a paraméterrel és a `#reszlet` résszel együtt. Minden nyugtázott változatban a jelölések, a hozzájuk tartozó új vagy korábban mentett képernyőképek, a megjegyzések és a kiválasztott célok azonosítói az adott mentéskori állapottal egyeznek. Az újranyitott panel az utolsó nyugtázott változatot mutatja.
- **AND** A próba minden mentésnél ellenőrzi a mezők teljes listáját. A felsoroltakon kívül csak a szükséges technikai azonosítók és verzióadatok szerepelhetnek, köztük a fül véletlen azonosítója. A böngészőfül felirata (`document.title`) külön mezőként nem kerülhet a piszkozatba.
- **AND** A próba a bővítmény összes [hálózati kérésének](https://developer.chrome.com/docs/devtools/network/reference/) címében, fejléceiben és törzsében ellenőrzi mindkét idegen útvonal hiányát. Sem más fülek webcíme, sem böngészési előzmény nem szerepelhet bennük. Kézi beküldés nem indul.

#### Scenario: Engedélyezés folyamatban lévő munka mellett

- **WHEN** A felhasználó egy megkezdett munka közben bekapcsolja a szerveres mentést.
- **THEN** A tájékoztató megnevezi a fogadó Desket és fiókot. Jóváhagyás előtt felsorolja a helyreállításhoz már a kézi beküldés előtt továbbítható adatokat. Kiemeli, hogy a megjelölt oldal teljes webcíme a paraméterekkel és a `#` utáni résszel együtt a szerverre kerül. Megadja, hogy az aktuális beállítás szerint hány képes jelölés menthető egy piszkozatban. Feltünteti a képenkénti 64 MB-os méretkorlátot, az adott Deskben a fiók összes gépére és profiljára együtt érvényes 1 GB-os tárhelykeretet és a bekapcsolt mentésre vonatkozó 7 napos megőrzési időt. Külön ismerteti az azonnali törlés lehetőségét és a kikapcsolás utáni 48 órás megőrzést. A hozzájárulás ugyanazon Desk-fiók minden gépére és Chrome-profiljára érvényes. A tájékoztató ezt a jóváhagyás előtt közli.
- **AND** Jóváhagyás után a beállítás újranyitáskor megmarad. A már megkezdett munka további szerkesztéskor is csak a nyitott panel memóriájában marad. A panel figyelmeztet, hogy bezáráskor ez a munka elvész. Másik fiók vagy Desk nem örökli az engedélyt.

### Requirement: A szerveres piszkozatmentés korlátai

**SHALL** – A konfiguráció alapértéke piszkozatonként 20 képes jelölés. A felhasználó mindkét kapcsolóállásban 1 és 100 közötti egész számot adhat meg helyette, mindkét határt beleértve. A felület és a szerver is kerekítés nélkül ellenőrzi a megadott egész értéket és a tartományt. A három alapjog mellett a [célzott jogosultság](../extension-access/spec.md) kizárólag a saját fiók képszámkorlátjának módosítását engedi újabb webes jóváhagyás nélkül. A szerver minden mentésnél ellenőrzi a darabszámot és az eredeti PNG-fájlonkénti 64 MB-os határt (64 000 000 bájt). A darabszám csökkentésekor a mentett és a nyitott munka hiánytalanul megmarad. Piszkozatonként külön bájtkeret nincs. A darabszám, a képméret, a tárhely és a megőrzési idő csak a piszkozatokra vonatkozik. A kézi beküldés a saját feltételei mellett működik.

#### Scenario: Az alapérték módosítása és hibás érték megadása

- **WHEN** A felhasználó valódi Chrome-ban először nyitja meg a [Piszkozatok szakaszt](../interface-parity/spec.md). Mindkét kapcsolóállásban, külön Desk-jóváhagyás nélkül a darabszámot 25-re állítja, majd külön próbákban üresen hagyja a mezőt, nullát, 101-et, negatív számot, törtet vagy szöveget ad meg.
- **THEN** A mező kezdetben 20-at mutat. A módosítás után a beállítások újranyitásakor és a mentési tájékoztatóban is 25 jelenik meg. Minden hibás értéknél a mező jelzi, hogy 1 és 100 közötti egész szám szükséges. A legutóbbi érvényes beállítás marad hatályban. A fiók másik gépén is 25 jelenik meg és a szerver ezt a korlátot alkalmazza.
- **AND** A szerver is elutasítja az érvénytelen értékeket, más fiók korlátjának vagy más beállításnak a módosítását. A korlát módosítása nem kapcsolja be a mentést, nem enged piszkozatolvasást vagy törlést. A mentéshez továbbra is hozzájárulás, az egyszeri törléshez külön megerősítés kell.
- **AND** Külön próbákban az 1 és a 100 mindkét kapcsolóállásban beállítható és pontosan visszaolvasható. A 0, a 101, a negatív szám, a tört, az üres és a szöveges érték a felületen és a szerveren is elutasítást kap. A mező jelzi a megengedett tartományt. A szerver nem ír, az utolsó érvényes érték marad érvényben.

#### Scenario: A korlát csökkentése már mentett munka mellett

- **WHEN** A felhasználó valódi Chrome-ban 20 képes jelölést ment, majd a korlátot 19-re csökkenti, és módosít egy megjegyzést.
- **THEN** A panelen mind a 20 jelölés szerkeszthető marad. Az új mentés a darabszám miatt sikertelen, az előző változat mind a 20 képpel visszaolvasható. Ha a felhasználó eltávolít egy másik képes jelölést, a fennmaradó 19 a módosított megjegyzéssel együtt menthető.

#### Scenario: Az utolsó megengedett képes jelölés és a következő

- **WHEN** Valódi Chrome-ban a felhasználó az alapbeállítással 20 képes jelölést ment egy piszkozatban, majd a nyugta után hozzáadja a 21. jelölést. A próba a felhasználó által beállított 25-ös és 1-es korláttal is lefut, rendre a 26. és a 2. jelölés hozzáadásával. A képek mérete és a foglalt tárhely mindvégig a határérték alatt marad.
- **THEN** A szerver minden esetben nyugtázza a megengedett darabszám mentését, majd elutasítja a korlátot túllépő változatot. A panel jelzi a darabszám túllépését. Az új változat mentetlen marad, de a nyitott panelen tovább szerkeszthető. Bezárás és újranyitás után pontosan a korábban nyugtázott 20, 25, illetve 1 jelölés áll vissza a képeivel együtt.

#### Scenario: A Chrome saját képrögzítésétől a visszaállításig

- **WHEN** A próba valódi Chrome 148 vagy újabb verzióban a [Chrome képrögzítő API-jával](https://developer.chrome.com/docs/extensions/reference/api/tabs#method-captureVisibleTab) jelölést készít, ment, bezárja és újranyitja a panelt.
- **THEN** A manifestben `minimum_chrome_version: "148"` és [`message_serialization: "structured_clone"`](https://developer.chrome.com/blog/structured-clone-messaging) szerepel. A rögzítéskor kapott adat-URL-ből a háttérfolyamat azonnal PNG `Blob`-ot készít. A bővítmény a képet Structured Clone üzenetben, a tus bináris törzsben továbbítja. A próba egyik lépésben sem észlel továbbított Base64-képet, és a visszaállított jelölésnél a rögzített PNG eredeti bájtjait találja.

#### Scenario: A legnagyobb megengedett kép mentése és visszaolvasása

- **WHEN** Elegendő szabad tárhely mellett a felhasználó valódi Chrome-ban új jelölést készít. A határérték vizsgálatához a próba a képrögzítés eredményeként pontosan 64 000 000 bájtos, érvényes PNG-t ad át a háttérfolyamatnak. A mentés nyugtázása után a felhasználó bezárja, majd ugyanazon a fülön újra megnyitja a panelt.
- **THEN** A PNG `Blob` a háttérfolyamatból a panelre kerül, onnan a háttérfolyamat tus kliensén és a Desk átjáróján át a piszkozatkezelőhöz jut. Az újranyitott panel az átjárón keresztül bájtról bájtra az eredeti képet kapja vissza. A próba a mérethatárhoz előállított bemenet után az átvitel egyik lépését sem helyettesíti.
- **AND** Egyetlen bővítményüzenet sem lépi túl a [Chrome 64 MiB-os korlátját](https://developer.chrome.com/docs/extensions/develop/concepts/messaging#message-size-limits).

#### Scenario: Egy bájttal túl nagy kép új jelölésnél

- **WHEN** Egy sikeresen mentett jelölés mellé a felhasználó valódi Chrome-ban újabb jelölést készít. A rögzítés eredménye egy 64 000 001 bájtos, érvényes PNG. A tárhelyen mindkét kép elférne.
- **THEN** A panel a képenkénti méretkorlát túllépését jelzi. Az új jelölés mentetlen marad, a nyitott szerkesztés megmarad. A panel újranyitásakor az utolsó nyugtázott változat áll vissza, az eredeti képpel, az új jelölés nélkül.
- **AND** A szerver ugyanezt a módosítást önállóan is elutasítja. Az eredeti változat és a foglalt tárhely változatlan. A két határeset [Base64-kódolással](https://www.rfc-editor.org/rfc/rfc4648.html#section-4) egyaránt 85 333 336 karakter hosszú, ezért a próba az eredeti PNG bájtjainak számát ellenőrzi.

### Requirement: A fiók közös tárhelykerete egy Desken belül

**SHALL** – A szervernek minden mentésnél, párhuzamos írások esetén is érvényesítenie kell a Deskben fiókonként járó 1 GB-os tárhelykeretet (1 000 000 000 bájt). Az elszámolásba az eredeti PNG-fájlok és a visszaállításhoz szükséges felhasználói tartalom bájtjai tartoznak, köztük a megjegyzések, jelölések, a teljes webcím és a kiválasztott célok adatai. A teljes mentett változatban a szövegeket UTF-8 szerint kell mérni, és az újra fel nem töltött képek eredeti mérete is beleszámít. Az átviteli kódolás, a technikai metaadatok, a titkosítás és a szerveres tárolás többlete nem csökkentheti a keretet. Azonos visszaállítható tartalomhoz mindig azonos elszámolt méret tartozik. A fiók összes gépe és Chrome-profilja ugyanazt a keretet használja. A kikapcsolás után 48 órára megőrzött adatok is beleszámítanak.

#### Scenario: A tárhelykeret elérése és túllépése

- **WHEN** A próba valódi Chrome-ban olyan módosítást ment, amellyel a fiók teljes elszámolt mérete pontosan 1 000 000 000 bájt lesz. A próba az aktuális változatra hivatkozva megismétli ugyanannak a tartalomnak a mentését megváltozott technikai többlettel. A nyugta után egyetlen ASCII-betűt fűz egy megjegyzéshez. Ez egy bájttal meghaladná a keretet. Mindvégig a képek mérete és a képes jelölések száma is a megengedett határon belül marad.
- **THEN** A szerver a határon mindkét mentést nyugtázza. Az ismétlés után a fiók teljes elszámolt mérete továbbra is 1 000 000 000 bájt, a lejárat változatlan.
- **AND** Az egy bájttal bővebb tartalmat a szerver a fiók elszámolt méretének módosítása nélkül elutasítja. A panel jelzi, hogy a fiók elérte az 1 GB-os piszkozatkeretet, a nyitott szerkesztés megmarad. Az utolsó nyugtázott változat és képei sértetlenül visszaolvashatók, a többi piszkozat változatlan.
- **AND** A felhasználó a betelt piszkozatkeret mellett kézzel beküldi a nyitott munkát egy engedélyezett célra. A Desk a kézi beküldés saját feltételei szerint nyugtázza, a feltöltéshez nem kell piszkozatfoglalás.

#### Scenario: Két gép egyszerre használná fel a maradék helyet

- **WHEN** Valódi Chrome-ban ugyanaz a felhasználó két gépről egyszerre bővít két külön piszkozatot ugyanabban a Desk-fiókban. A fiók keretében fennmaradó hely külön-külön mindkét módosításra elegendő, együtt már nem. Egy másik fiók is ment a saját keretén belül.
- **THEN** Az első fiókban pontosan egy módosítás sikerül. A második kérés a foglalás sorsának eldőltéig vár, majd a szerver az előző változatot őrzi meg és a panel a fiók piszkozatkeretének túllépését jelzi. A két eredmény mindkét gépről lekérhető. Az összes foglalás a fiók keretén belül marad. A másik fiók mentése is sikerül, a két fiók nem fér hozzá egymás munkájához.
- **AND** Külön menetben a fiókkeretbe beleférő kéréshez a szerveren tartósan kevés a fizikai hely. A panel a szerver szabad tárhelyének hiányát jelzi. Ha csak egy másik folyamat átmeneti foglalása akadályozza a mentést, a panel várakozást jelez, és a kliens egyetlen képbájtot sem küld a foglalásig. A hely felszabadulásakor új ellenőrzés után a mentés folytatódhat. Egyik elutasítás sem módosítja a korábbi nyugtázott tartalmat vagy a fiók elszámolt méretét.

#### Scenario: Ismételt mentés, megőrzés és törlés elszámolása

- **WHEN** A próba megismétel egy nyugtázott mentést, majd azonnali törlés nélkül kikapcsolja a mentést. Azonos fiókkal másik gépen is ellenőrzi az engedélyt. Külön próbákban megerősíti a törlést, illetve szimulált idővel megvárja a 48 órás lejáratot.
- **THEN** Az ismétlés nem növeli a foglalást. A megőrzött példány végig foglalja a helyet. Kikapcsolás után egyik gépről sem engedélyezett a mentés. Mindkét próbában pontosan egyszer szabadul fel a hely, ismételt törlési kérés esetén is. Új hozzájárulás után a másik gépről menthető az a munka, amely csak a felszabadult hellyel fér el.

### Requirement: Párhuzamos képfeltöltések és módosítások

**SHALL** – A szervernek párhuzamos feltöltések közben is ki kell szolgálnia a visszaolvasásokat és a kézi beküldéseket. A bővítmény módosításkor csak az új vagy megváltozott képeket töltheti fel. A kliens a kép átvitele előtt közli az eredeti méretet bájtban. A szerver a fiók tárhelyterhelésében számolja el a teljes új és a korábban nyugtázott változat elszámolt méretének különbségét. A szerver a tényleges tárolón külön számolja a cseréhez átmenetileg szükséges helyet. A szerver oszthatatlanul ellenőrzi a fiók 1 GB-os keretét és a ténylegesen rendelkezésre álló tárhelyet, majd lefoglalja a szükséges helyet. Az átmenetileg nem teljesíthető kérés képadat nélkül vár. A várakozást a rendelkezésre álló kapacitás szabályozza. Nincs külön fix keret vagy előre félretett tárhely a kézi beküldéseknek. A kézi beküldés független a piszkozatkezelő szolgáltatástól és annak sorától.

#### Scenario: Átmeneti foglalás és tartós helyhiány

- **WHEN** A próba egy másik átvitellel ideiglenesen leköti egy új képhez szükséges helyet. Külön menetben felszabadítja a foglalást, véglegesíti a másik mentést, illetve megszakítja a várakozást. A próba a fiók kereténél és a tényleges tárhely határán is lefut.
- **THEN** A panel jelzi a várakozást, amely nem hosszabbítja meg a megőrzési időt. A várakozás alatt az átjáró és a szolgáltatás nulla bájt képadatot fogad az új képből. Felszabaduláskor a szerver ismét ellenőrzi az engedélyt, a változatot és a szabad helyet. Az átvitel csak sikeres foglalással indul. Tartós hiánynál a szerver várakoztatás nélkül hibát jelez. A megszakított kérés kikerül a sorból, és később sem indul el.
- **AND** A nyugtázott változat a véglegesítésig sértetlen. A szerver a lefoglalt helyet és a már fogadott részt együtt is csak egyszer számolja el. Párhuzamos kérések ugyanazt a helyet nem használhatják fel kétszer.

#### Scenario: A bejelentett és a tényleges méret eltér

- **WHEN** A próba a bejelentett méretnél egy bájttal rövidebb képet próbál véglegesíteni, majd külön próbában egy bájttal többet küld. A képenkénti határ átlépését is vizsgálja.
- **THEN** A szerver önállóan méri és korlátozza a beérkező bájtokat. Egyetlen hibás kép sem válik nyugtázott piszkozat részévé. Végleges elutasításkor a részadat és a foglalás megszűnik, a korábbi kép és a lejárata változatlan.

### Requirement: Megszakított képfeltöltés folytatása a tus protokollal

**SHALL** – A piszkozat képeinek átvitele a [tus protokollt](https://tus.io/protocols/resumable-upload) használja. Az `apps/drafts` alkalmazásba beágyazott `@tus/server` verziója pontosan `2.4.12`, a bővítményben a [`tus-js-client`](https://github.com/tus/tus-js-client/blob/v4.3.1/docs/api.md) verziója pontosan `4.3.1`. Az `apps/drafts` a saját folyamatában kezeli a feltöltést. Minden kérés az átjárón halad át. A kliens a Manifest V3 háttérfolyamatában fut. A külön csomagban megvalósított `httpStack` az Effect és a [Fetch API](https://fetch.spec.whatwg.org/) használatával küld, `credentials: "omit"` és `redirect: "error"` mellett. A fájllenyomat, az `uploadUrl`, a kép és a folytatási állapot csak memóriában élhet. Átmeneti hibánál a kliens a beállított számú próbálkozásig növekvő várakozással folytatja ugyanazt a feltöltést. Kézi folytatás is lehetséges. Egyik folytatás sem hoz létre új feltöltést. A szerver a már létrehozott feltöltés eredeti címét a foglalás és a hozzá tartozó képkérés alapján visszaadja, ha a kapcsolat, a fiók, az engedély, a munka, a változat és a foglalás továbbra is érvényes. A cím lekérése új feltöltés létrehozása és a lejárat meghosszabbítása nélkül történik.

#### Scenario: Az átviteli réteg működése a háttérfolyamatban

- **WHEN** Valódi Chrome-ban a próba beállított Desk-süti mellett követi a feltöltés létrehozását és folytatását. Külön menetben az átjáró átirányítást ad.
- **THEN** A `POST`, `HEAD` és `PATCH` a háttérfolyamatból, a külön csomag `httpStack` megvalósításán át érkezik a Deskhez. Egyik kérésben sincs süti. Az átirányítás hibát ad, a célcímre nem érkezik kérés.

#### Scenario: Megszakítás a kép egy részének átvétele után

- **WHEN** Valódi Chrome-ban a próba egy nem nulla hosszú rész átvétele után megszakítja a kapcsolatot, majd az automatikus próbálkozási kereten belül helyreállítja.
- **THEN** A szerver az elszámolt részt titkosítva őrzi meg, a foglalás fennmarad. Az eredeti `Upload-Length` megegyezik az előre engedélyezett mérettel. A beállított késleltetés után a kliens automatikusan folytatja az átvitelt az eredeti `uploadUrl` címen, új `POST` nélkül. A szerver minden lépésnél ellenőrzi a kapcsolatot, a fiókot, az engedélyt, a munkát, a változatot és a foglalást. A kliens `HEAD` kéréssel egyezteti a szerveren rögzített `Upload-Offset` értékét, és `PATCH` kéréssel csak a hiányzó részt küldi.
- **AND** Hibás pozícióra `409` érkezik, a már átvett rész és a foglalás változatlan. Idegen kapcsolattal és visszavont jogosultsággal a pozíció sem kérdezhető le. A sikeresen befejezett kép bájtról bájtra egyezik az eredetivel. A megszakítás, az egyeztetés és a részátvitel nem indít újabb 168 órát.

#### Scenario: A próbálkozások kimerülése és kézi folytatás

- **WHEN** A kapcsolat a beállított számú automatikus próbálkozás alatt végig hibát ad, majd a még érvényes foglalás mellett helyreáll. A felhasználó a feltöltési listán újrapróbálja az átvitelt.
- **THEN** Az automatikus kérések közötti várakozás a konfiguráció szerint növekszik. A keret kimerülésekor a kliens leáll és kézi beavatkozást jelez. Kézi folytatáskor ugyanazon az `uploadUrl` címen `HEAD` kéréssel egyeztet, majd a hiányzó bájtokat küldi. Külön menetben a szerver törölt, illetve lejárt feltöltési címre válaszol a `HEAD` kérésre. A kliens jelzi a hibát. A hálózati napló egyik esetben sem tartalmaz új létrehozó `POST` kérést.

#### Scenario: A sikeres létrehozási válasz elvesztése

- **WHEN** Valódi Chrome-ban a próba a feltöltés létrehozása után elveszíti a `201 Created` választ a `Location` fejléccel együtt, így a háttérfolyamat nem ismeri a feltöltés címét. A foglalás és a képkérés azonosítója még rendelkezésre áll.
- **THEN** A háttérfolyamat a foglalás alapján visszakapja az eredeti címet, `HEAD` kéréssel egyezteti a pozíciót és `PATCH` kéréssel folytatja ugyanazt a feltöltést. A háttérfolyamat a visszakapott címet csak memóriában őrzi. A hálózati napló egyetlen létrehozó `POST`-ot mutat, a teljes kép bájtról bájtra egyezik az eredetivel, a foglalás és a lejárat pedig a cím visszakérésétől nem változik.
- **AND** Idegen kapcsolattal, visszavont engedéllyel vagy lejárt foglalással a cím nem kérhető le, és a kliens nem küld képbájtokat.

#### Scenario: Végleges megszakítás vagy a kliens elvesztése

- **WHEN** Külön próbákban a felhasználó megszakítja a várakozást vagy az átvitelt, eltávolítja a tételt a sorból, kikapcsolja a mentést, törli a piszkozatot vagy visszavonja a kapcsolatot. A próba a kliens értesítés nélküli eltűnését és a feltöltés szerveres lejáratát újraindított szolgáltatással is vizsgálja.
- **THEN** A szerver végleges megszakításkor, az értesítés nélkül eltűnt kliensnél legkésőbb a feltöltés lejáratakor önállóan törli a sorbejegyzést és a részadatot, a foglalást egyszer felszabadítja. Ezután a régi címről nem folytatható a feltöltés. A feltöltés megszakítása önmagában nem módosítja a korábbi nyugtázott változatot vagy annak lejáratát. Kikapcsoláskor a 48 órás megőrzés szabálya érvényesül. Elfogadott törlési kérés esetén a szerver a kijelölt változatot is törli. A panel újbóli megnyitása nem indít feltöltést.

#### Scenario: A várakozás és az átvitel külön lejárata

- **WHEN** A próba szimulált idővel ellenőrzi a sorba vételtől számított 5 perces várakozást és a foglalástól számított 15 perces tétlenséget. Mindkét határidőt közvetlenül előtte és a lejárat pillanatában ellenőrzi, majd módosított konfigurációval is megismétli. Átvitel közben új bájtokat küld, pozíciót kérdez le, kérést ismétel, sikertelenül próbálkozik és újraindítja a szervert.
- **THEN** A sorban várakozás alapértéke 5 perc, a feltöltési tétlenségé 15 perc. Mindkét határidő külön beállítható. A szerver a tus [Expiration kiterjesztését](https://tus.io/protocols/resumable-upload#expiration) hirdeti. A létrehozó `POST` és a `PATCH` válaszában az `Upload-Expires` fejléc a tárolt lejáratot mutatja. Csak az új bájtok rögzítése indítja újra a tétlenségi időt. A `HEAD`, az ismételt kérés, a sikertelen próbálkozás és az újraindítás sem hosszabbítja meg a határidőt.
- **AND** A határidő előtt a várakozás, illetve az átvitel folytatható. Lejáratkor a szerver eltávolítja a sorbejegyzést és a részadatot, a foglalást egyszer felszabadítja, a korábbi mentést megőrzi. Az újraindítás alatt lejárt tételt is eltakarítja. A felület jelzi a lejáratot. Új feltöltést csak a felhasználó indíthat.

#### Scenario: Változatlan képek forgalma

- **WHEN** Valódi Chrome-ban a felhasználó egy nyugtázott képes piszkozatban megjegyzést, majd célt módosít, végül egy új képes jelölést ad hozzá. Minden módosítás után megvárja a mentés nyugtáját.
- **THEN** A próba az első két módosításnál a bővítmény és az átjáró, valamint az átjáró és a szolgáltatás között is nulla bájt feltöltött képadatot mér. A harmadiknál a képek közül csak az új jut el az átjárón keresztül a szolgáltatáshoz. Újranyitáskor mindhárom módosítás megmarad, és minden kép a saját jelölésénél jelenik meg.

### Requirement: A megfelelő változat mentése és helyreállítása

**SHALL** – A mentésre jogosult piszkozat változásait a nyitott panelről a szerverre kell menteni. A Desk-fiókon belül a munka azonosítója és a szerver által adott erős `ETag` azonosítja a mentett változatot. Önálló munka létrehozásakor a szerver az `If-None-Match: *` feltételt vizsgálja. Módosításkor a munka azonosítóját és az [`If-Match` feltételt](https://www.rfc-editor.org/rfc/rfc9110.html#section-13.1.1) együtt ellenőrzi. Az új azonosítóval folytatott munka első mentésekor ez a feltétel az igazolt közvetlen előd erős `ETag` értékére vonatkozik. Olvasáshoz és íráshoz az aktuális engedély szükséges. A panel csak a szerver által nyugtázott változatot jelezheti mentettnek. A mentés és a törlés már az előkészítéstől közös fiókonkénti sorrendet követ. A fogadó rövid tranzakcióban ellenőrzi a feltételt és a korlátokat, majd a Desk döntésének végrehajtásáig tartósan lefoglalja a változatot vagy az elődöt és a szükséges keretet. Csak az ütköző előkészítés vár, nyitott tranzakció nélkül. A fogadó a döntéskor érvényes feltételeket nem bírálja felül.

#### Scenario: Visszaolvasás két azonos című böngészőfülön

- **WHEN** A felhasználó valódi Chrome-ban két azonos URL-en nyitott fülön külön munkát kezd, majd a mentések nyugtázása után bezárja a panelt, és a háttérfolyamat újraindul.
- **THEN** A panel újranyitásakor a bővítmény az érintett fül utolsó igazolt változatából helyreállítja a jelöléseket, a képeket, a megjegyzéseket, a kiválasztott célokat és a jelölési réteget.
- **AND** A másik fül változatlan. Nem jön létre beküldés, és a Desk senkit sem értesít beküldésről.

#### Scenario: Lekérés helyi jegyzék nélkül

- **WHEN** A felhasználó bekapcsolt mentéssel megnyitja a panelt egy korábban mentett és egy érintetlen fülön.
- **THEN** A bővítmény az érvényes engedéllyel, a véletlen műszaki fülazonosító alapján kérdez rá a szerveres társításra. Egyik aktuális URL-t sem továbbítja. Az érintetlen fülön nem jön létre piszkozat. Egyértelmű társítás hiányában a felhasználó az adott Desk-fiókban elérhető munkák közül választhat.
- **AND** A bővítmény csak a társított vagy kifejezetten kiválasztott munkát használhatja, a teljes URL egyezésekor. Eltérő cím vagy hibás válasz esetén nem jeleníti meg, nem rajzolja ki és nem küldi be a kapott tartalmat.

#### Scenario: Hálózatkimaradás vagy sikertelen mentés

- **WHEN** Egy még át nem adott módosítás mentése közben megszakad a kapcsolat, a szolgáltatás nem elérhető, vagy a szerver véglegesen elutasít egy túl nagy képet.
- **THEN** A panel jelzi, hogy az át nem adott módosítás mentetlen, és bezáráskor elvész. A felhasználó a még nyitott panelen javíthatja és újra mentheti.
- **AND** A háttérfolyamatnak át nem adott módosításból bezárás után a kapcsolat helyreállása sem indít feltöltést. Újranyitáskor legfeljebb az utolsó nyugtázott változat érhető el.

#### Scenario: Kapcsolat helyreállása nyitott panel mellett

- **WHEN** Hálózati hiba után a panel továbbra is nyitva van. A háttérfolyamatnak korábban át nem adott munkán a felhasználó folytatja a szerkesztést, majd helyreáll a kapcsolat.
- **THEN** A bővítmény nem tölti fel automatikusan a mentetlen változatot. A felhasználó egyeztetheti a szerveres változatot és újra kérheti a mentést. Az egyeztetés nem írja felül a nyitott panel tartalmát.
- **AND** Kézi beküldés nélkül a Desk nem rögzít beküldést.

#### Scenario: Sikertelen visszaolvasás

- **WHEN** A felhasználó a mentés nyugtázása után bezárja a panelt, és hálózat nélkül nyitja meg újra.
- **THEN** A panel jelzi, hogy a piszkozat nem érhető el. Nem jelenik meg korábbi tartalom vagy jelölési réteg, és a szerveren tárolt változatot nem írja felül üres piszkozat.
- **AND** Újracsatlakozás után a felhasználó megismételheti a lekérést, ha továbbra is jogosult a [kiválasztott munkára](../tab-drafts/spec.md).

#### Scenario: Elavult írás, ismételt kérés vagy késői válasz

- **WHEN** Egy régebbi mentés egy újabb után érkezik meg, egy mentés nyugtája elvész, vagy visszaolvasás közben a felhasználó szerkeszt.
- **THEN** Az eltérő szerveres változatra hivatkozó feltételes írásra a szolgáltatás `412` választ ad, és megőrzi az újabbat. Azonos mentés ismétlése nem hoz létre második példányt. A késői válasz nem cseréli le a nyitott panel újabb tartalmát, és nem jelzi azt mentettnek.

#### Scenario: Ugyanazt a mentett változatot két gépen szerkesztik

- **WHEN** Valódi Chrome-ban két jogosult kapcsolat azonos munkaazonosítóval és erős `ETag` értékkel olvassa vissza a piszkozatot. A két panel eltérő módosítást ment párhuzamosan, az első szerkesztéssel létrejövő új munkaazonosítókkal.
- **THEN** A kiinduló munkát pontosan egy módosítás válthatja fel. A második írásra `412` érkezik. A második panel jelzi az ütközést, megőrzi a nyitott szerkesztést, és nem írja felül automatikusan a szerveres változatot. A nyertes változat mindkét gépről visszaolvasható. A vesztes íráshoz nem marad foglalás vagy második piszkozat.
- **AND** Külön menetekben mindkét panel mentése kerül elsőként sorra. A Desk véglegesítési döntésének kézbesítését késleltetjük. A másik mentés addig nem kap igazolást, utána a megváltozott előd miatt `412` választ kap. A nyertes mentést ismételt kézbesítéskor is egyszer számolja el a fogadó.

#### Scenario: Bezárás a mentés nyugtája előtt

- **WHEN** Valódi Chrome-ban a panel bezárul, miután a teljes feltöltést átadta a még működő háttérfolyamatnak, de a nyugta még nem érkezett meg.
- **THEN** A panel elengedi a szerkesztési állapotot és eltávolítja a jelölési réteget. A háttérfolyamat a már átadott feltöltést érvényes engedéllyel befejezi. A panelbezárás nem indít új feltöltést.
- **AND** Az újranyitott panel kizárólag friss szerveres lekérésből állapíthatja meg, hogy a szolgáltatás véglegesítette-e a mentést. A régi panelnek szóló nyugta nem módosítja az új panelt.

### Requirement: A szerveres piszkozat lezárása

**SHALL** – Sikeres kézi beküldéskor a Desk a beküldéssel együtt, oszthatatlanul rögzíti a nyugtát, a beküldött munka és változat lezárását, valamint az érintett példány törlési feladatát. Ugyanazon Desk-fiókban egy munka azonos változatából eltérő műveletazonosítóval is csak egy beküldés jöhet létre. A visszaállított munka új azonosítójú folytatásának sikeres beküldésekor a Desk a saját tranzakciójában feltételesen lezárja az igazolt közvetlen előd egyező azonosítójú és erős `ETag` értékű változatát is, függetlenül attól, hogy az `apps/drafts` tranzakciója már lecserélte-e az elődöt. Ez a kikapcsolás után megőrzött példányra is vonatkozik. A kézi beküldés sikeréhez nem szükséges a piszkozatkezelő elérhetősége. A Desk véglegesített lezárása dönti el a piszkozat láthatóságát. A lezárt, törölt vagy lejárt változatot késői mentés vagy visszaolvasás nem állíthatja helyre. A Desk lezárása után az egyező munka és változat már továbbított mentésének késői eredménye sem válhat nyugtázott mentéssé, és nem szolgálható ki. A tartós törlési feladat azonos Desk-fiók, munkaazonosító és változat esetén takarítja el a közben létrejött belső példányt. Az igazolt elődhöz a feladat az erős `ETag` egyezését is megköveteli. Eltérő változat és külön azonosítójú önálló munka megmarad. A nyitott panel a tovább szerkesztett munka kézi beküldésekor a memóriában megőrzött mentési nyugta szerinti alapot és erős `ETag` értékét is elküldi, kikapcsolt mentésnél is. A Desk saját nyilvántartásából ellenőrzi a fiókot, a munkát, a változatot és az erős `ETag` értékét. Egyezéskor a sikeres beküldéssel együtt lezárja az alapot és rögzíti a pontos törlési feladatot. Csak az egyező példány törölhető, a tárhely egyszer szabadul fel. Elutasításkor és véglegesítés előtti visszavonáskor az alap megmarad.

#### Scenario: Navigáció és fülbezárás

- **WHEN** A felhasználó valódi Chrome-ban zárt panel mellett másik URL-re lép és visszatér, vagy bezárja a fület, és ugyanazt a címet új fülön nyitja meg.
- **THEN** A fül korábbi társítása megszűnik. A szerver nem törli a piszkozatot. A felhasználó az eredeti címen kiválaszthatja a munkát. A másik fül azonos című piszkozata továbbra is elérhető.

#### Scenario: Elutasított, majd sikeres kézi beküldés

- **WHEN** A Desk a kiválasztott cél hozzáférésének ellenőrzésekor elutasítja a beküldést, majd a felhasználó engedélyezett céllal újra próbálkozik.
- **THEN** Az elutasítás után a nyitott panel tartalma és a szerveren mentett változat megmarad. A Desk a sikeres beküldés rögzítésekor lezárja a beküldött piszkozatot és kezdeményezi a törlését akkor is, ha a nyugta nem jut el a panelhez. Az időközben megkezdett új munka megmarad.

#### Scenario: Ugyanazon fül új munkájának védelme

- **WHEN** A felhasználó a beküldés alatt bezárja, majd ismét megnyitja a panelt. Azonos fülön és URL-en szerkeszti a visszaolvasott munkát. A szerver már nyugtázta az új mentést, amikor a korábbi beküldéshez tartozó törlés megérkezik.
- **THEN** Az engedély és a fül azonosítója változatlan. Az új szerkesztés külön munkaazonosítót és szerveres változatot kapott. A törlés csak a korábban beküldött munkát érinti.
- **AND** A következő megnyitáskor az új munka hiánytalanul visszaolvasható. A későn megérkező régi mentés sem írhatja felül.

#### Scenario: Beküldés a visszaállított munka első módosításának mentése előtt

- **WHEN** A felhasználó valódi Chrome-ban visszaállítja az A munkát, majd módosítja. A B azonosítójú szerkesztést kézzel beküldi. Külön próbákban B első mentése késik, hibát kap vagy a kikapcsolás miatt el sem indul. A próba a piszkozatkezelő kiesése alatt is megismétlődik.
- **THEN** A sikeres beküldéssel B lezárul. A Desk az igazolt közvetlen előd azonosítójával és erős `ETag` értékével feltételesen lezárja A egyező változatát is. Az átjáró a tartósan rögzített feltételt az új kérésekre és a már továbbított mentés még vissza nem adott eredményére is érvényesíti. B késői első mentése nem nyugtázható és nem olvasható vissza. A törlés helyreállás után is csak az egyező példányokat érinti, akkor is, ha az `apps/drafts` tranzakciója B-t már A helyére írta. Elutasított kézi beküldésnél sem A, sem B nem zárul le.
- **AND** A próba külön esetben időközben megváltozott `ETag` értékkel, eltérő munkaazonosítóval, illetve igazolt előd nélkül is lefut. Az újabb változat és az azonos címen kezdett önálló munka megmarad. A kézi beküldés nem ad piszkozatolvasási vagy mentési jogot.

#### Scenario: A már továbbított mentés és a kézi beküldés véglegesítési sorrendje

- **WHEN** A próba valódi Chrome-ban már továbbított piszkozatmentéssel fogad érvényes kézi beküldést ugyanarra a munkára és változatra. Vezérelt jelzésekkel az egyik menetben a mentés nyugtázása, a másikban a Desk lezárása történik előbb. A törlési feladat kézbesítését mindkét menetben a mentési tranzakció vége utánra tartja vissza. A próba új azonosítójú folytatással is lefut, amely az `apps/drafts` tranzakciójában lecserélheti a közvetlen elődöt. A Desk mindkét sorrendben az előd igazolt azonosítóját és erős `ETag` értékét használja.
- **THEN** A lezárás előtt nyugtázott egyező változat a lezárás után eltűnik a kiszolgálásból. Ha a Desk zár előbb, a már továbbított mentés sem nyugtázható, és a mentés eredménye a törlési feladat megérkezése előtt sem olvasható vissza. A kézi beküldés nyugtája mindkét sorrendben elérhető.
- **AND** A később kézbesített feladat eltávolítja az egyező belső példányt. Az előd időközben megváltozott `ETag` értékű változata, a beküldöttől eltérő újabb változat és a külön azonosítójú önálló munka megmarad.

#### Scenario: Beküldés a piszkozatokat kezelő szolgáltatás kiesése alatt

- **WHEN** A Desk érvényes kézi beküldést fogad, miközben a piszkozatot tároló szolgáltatás elérhetetlen.
- **THEN** A Desk a beküldéssel együtt rögzíti a nyugtát, a lezárást és a törlési feladatot. Az átjáró a lezárt változatot azonnal kizárja a visszaolvasásból és a mentésből.
- **AND** A szolgáltatás újraindítása után a törlés befejeződik. Az ismételt törlés és a nyugta újbóli lekérése sem hoz létre új beküldést, képet vagy értesítést.

#### Scenario: Két egyidejű kézi beküldés eltérő műveletazonosítóval

- **WHEN** Ugyanazon Desk-fiók két jogosult kapcsolatán valódi Chrome-ban azonos munkát és változatot küldenek be kézzel. A két kérés eltérő műveletazonosítóval, az első beküldés véglegesítése előtt érkezik. A próba ugyanazon a gépen is lefut. Az első kérés után, még a véglegesítés előtt a felhasználó bezárja, újranyitja a panelt, visszaállítja és kézzel újra beküldi ugyanazt a változatot. Külön menetben az első válasz elvész, illetve a piszkozatkezelő kiesik.
- **THEN** A Deskben pontosan egy végleges beküldés, egy képkészlet, egy nyugta és egy beküldési esemény jön létre. Az értesítés nem ismétlődik. Mindkét jogosult kérés ugyanahhoz az eredményhez jut. A nyugta újra lekérhető automatikus újrabeküldés nélkül. Másik fiók vagy Desk nem kapja meg ezt a nyugtát.
- **AND** Azonos cím és tartalom mellett is külön beküldhető két önálló munka. A korábbi nyugta nem zárja le a későbbi szerkesztést.

### Requirement: Megőrzési idő bekapcsolt mentésnél

**SHALL** – A szerver konfigurációjában az aktív megőrzési idő pontosan 7 nap (168 óra). A szerver az első sikeres mentéstől, majd az utolsó sikeresen mentett tartalmi változástól számítja az időt. Lejáratkor a piszkozatot a képeivel együtt automatikusan törölnie kell.

#### Scenario: Változatlan tartalom és tényleges módosítás

- **WHEN** A próba szimulált idővel ugyanazt a mentést megismétli, visszaolvassa a piszkozatot, majd sikertelenül próbál új képet menteni.
- **THEN** A lejárat egyik művelettől sem változik. Ha a határidő előtt sikerül megváltozott képet, jelölést, megjegyzést vagy célválasztást menteni, a 168 óra az új mentés szerveres rögzítésétől indul.

#### Scenario: A 168 órás határidő

- **WHEN** A mentés végig be van kapcsolva. A próba az utolsó sikeresen mentett tartalmi módosítástól számítva 167 óra 59 perc 59 másodperccel, majd pontosan 168 órával később ellenőrzi a piszkozatot szimulált idővel.
- **THEN** Az első időpontban a piszkozat és képei még visszaolvashatók. A második időpontban a szolgáltatás klienskérés nélkül is törli őket. Ettől kezdve a munkát sem olvasni, sem módosítani nem lehet.

### Requirement: Kikapcsolás a nyitott panel kiürítése nélkül

**SHALL** – Kikapcsoláskor a bővítmény azonnal leállítja a feltöltést és a visszaolvasást, kezdeményezi a fiók közös mentési engedélyének visszavonását, és megkérdezi, hogy a felhasználó kéri-e a szerveres piszkozatok azonnali törlését. A kikapcsolás a törlési választól és a törlés sikerétől független. A kérdés megnevezi a Desket és a fiókot, egyértelművé teszi, hogy az összes gépen mentett munkát érinti, és ismerteti a 48 órás határidőt.

#### Scenario: Kikapcsolás mentés közben

- **WHEN** A felhasználó valódi Chrome-ban két nyitott piszkozat mellett kikapcsolja a mentést, miközben az egyik mentésre még nem érkezett válasz.
- **THEN** A bővítmény megszakítja a folyamatban lévő átvitelt és figyelmen kívül hagyja a késői választ. A nyitott panel tartalma a bezárásig továbbra is szerkeszthető és kézzel beküldhető. Az újranyitott panel üres.
- **AND** A panel jelzi, hogy a szerveren nem rögzített módosítások bezáráskor elvesznek. A Desk a kikapcsolási kérés tartós átvételétől elutasítja a korábbi engedéllyel indított kéréseket. A próba egy másik gépről érkező, korábban indult írásnál és visszaolvasásnál is ellenőrzi az elutasítást. A másik gép az egyeztetéskor kikapcsolt állapotot mutat. A próba külön késlelteti az `apps/drafts` tranzakcióját és az utána érkező nyugtát. Az átvételtől a régi engedély tiltott, a tranzakcióig az aktív megőrzési idő érvényes, a tranzakciótól 48 óra indul. A felület a kapcsoló kikapcsolt állása mellett a nyugtázás igazolásáig függő állapotot jelez.

#### Scenario: A felhasználó azonnali törlést kér

- **WHEN** A felhasználó a kikapcsoláskor feltett kérdésre megerősíti a törlést.
- **THEN** Amikor a Desk tartósan elfogadja a törlést, a rögzített, változatlan piszkozatok a fiók minden gépén azonnal elérhetetlenné válnak. A tartós takarítási feladat az érintett változatokat és képeiket törli, kiesés után folytatódik. Másik fiók vagy Desk adatai és a végleges beküldések érintetlenek maradnak.

#### Scenario: A felhasználó elutasítja a törlést vagy nem válaszol

- **WHEN** A felhasználó megtartja a piszkozatokat, bezárja a kérdést vagy válasz nélkül hagyja.
- **THEN** Az `apps/drafts` a kikapcsolást rögzítő saját tranzakciója véglegesítésétől számítva 48 óráig őrzi a még érvényes példányokat és képeiket. Ezalatt az aktív megőrzési idő nem fogy. A kikapcsolás ismételt kézbesítése nem tolja ki a határidőt.
- **AND** Korábbi lezárás vagy visszakapcsolás hiányában a 48. óra leteltekor a szolgáltatás kliens nélkül is automatikusan töröl. A határidő pillanatában vagy utána adott új hozzájárulással sincs visszaállítás.

#### Scenario: Kikapcsolás hálózat nélkül

- **WHEN** A kikapcsoláskor a Desk nem érhető el, majd a bővítmény háttérfolyamata újraindul.
- **THEN** A kapcsoló kikapcsolva marad. A felület jelzi, hogy a szerver még nem igazolta a kikapcsolást. Nem állítja, hogy elindult a 48 óra vagy megtörtént a törlés. A bővítmény nem tárol kéréssort vagy piszkozat-azonosítót.
- **AND** Az eredeti kapcsolat helyreállásakor a bővítmény egyezteti a kapcsoló állapotát a Deskkel. Az `apps/drafts` kikapcsolási tranzakciójának véglegesítéséig az aktív megőrzés szabálya érvényes. Ha addig lejárt a munka, az egyeztetés nem állíthatja vissza.

#### Scenario: A visszavonás és a törlés külön igazolása

- **WHEN** A Desk rögzíti az engedély visszavonását. A Desk a megerősített törlést is elfogadta. Az `apps/drafts` végrehajtása vagy a takarítás még függőben van.
- **THEN** A Desk a visszavont engedéllyel már nem enged olvasást vagy mentést. A kapcsoló kikapcsolt állapotban marad. A felület az elfogadást jelzi. Befejezett törlést csak a takarítás szerveres igazolása után mutat.
- **AND** Az eredeti kapcsolat visszavonása után ugyanazon Desk-fiók új jogosult kapcsolata is ellenőrizheti az elfogadott törlés állapotát, piszkozatadatok nélkül. Másik fiók vagy Desk nem kap állapotot. Az új kapcsolat nem használhatja fel a régi kapcsolat megerősítését.

### Requirement: Visszakapcsolás a határidő előtt

**SHALL** – A Desk csak a korábbi kikapcsolás `apps/drafts` tranzakciójának véglegesítése után, új hozzájárulással engedhet hozzáférést a még megőrzött munkához. Az új engedély életbelépésekor megszűnik a kikapcsoláshoz tartozó határidő, és a kikapcsoláskor hátralévő aktív megőrzési idő folytatódik. A régi engedély érvénytelen marad.

#### Scenario: Visszakapcsolás közvetlenül a határidő előtt

- **WHEN** A próba szimulált idővel az utolsó sikeresen mentett tartalmi módosítás után 84 órával kikapcsolja a mentést. Az új engedély a kikapcsolást rögzítő `apps/drafts` tranzakció véglegesítése után 47 óra 59 perc 59 másodperccel lép életbe.
- **THEN** Az eredeti [fülön](../tab-drafts/spec.md) egyértelmű társítással, másik gépen kiválasztással állítható vissza a megőrzött változat. Tartalmi módosítás nélkül a hátralévő 84 óra elteltével lejár. Sem a visszakapcsolás, sem a visszaolvasás nem indít újabb 168 órát.
- **AND** A korábbi kikapcsolási kérés ismételt kézbesítése nem vonja vissza az új engedélyt. A korábbi határidőhöz tartozó késői törlési feladat nem törölheti a már újra aktív munkát.

#### Scenario: Visszakapcsolás a határidő pillanatában vagy utána

- **WHEN** Két független próbában az új engedély a kikapcsolást rögzítő `apps/drafts` tranzakció véglegesítése után pontosan 48 órával, illetve 48 óra és egy másodperc elteltével lép életbe. A felhasználó mindkét esetben a határidő előtt indította el a visszakapcsolást.
- **THEN** A régi munka és képei mindkét esetben lejártak. Az eredeti fülön és változatlan URL mellett sem állíthatók vissza. Az új engedéllyel új munka menthető.

#### Scenario: Új engedély a korábbi törlés lezárása előtt

- **WHEN** Az `apps/drafts` már lezárta a kijelölt változatokat és rögzítette a takarítási feladatot. A szolgáltatás az újbóli engedélyezés és egy új mentés után végzi el a takarítást.
- **THEN** A törlésre kijelölt munka az új engedéllyel sem érhető el. A késői törlés csak a kijelölt példányokat érinti, az ugyanazon a fülön megkezdett új munkát megőrzi.

### Requirement: Egyszeri törlés külön kapcsolóval

**SHALL** – A [törlési kapcsoló](../interface-parity/spec.md) bekapcsolt és kikapcsolt mentés mellett is elérhető. A külön kapcsolónál és kikapcsoláskor egyaránt a megerősítő kérdés megjelenítése előtt kell a szerveren rögzíteni az adott Desk-fiók valamennyi érintett munkájának azonosítóját és erős `ETag` értékét. A megerősítés egyszeri és a kezdeményező hitelesített kapcsolathoz kötött. A Desk ellenőrzi a kezdeményező kapcsolatot. Az `apps/drafts` a mentés előkészítésével és végrehajtásával azonos, fiókonkénti [tranzakciós sorrendben](https://www.postgresql.org/docs/current/explicit-locking.html) zár alatt ellenőrzi a teljes halmaz azonosságát az azonosítók és az erős `ETag` értékek alapján, és ellenőrzi az egyszeri felhatalmazást. Egyezéskor tartósan előkészíti a pontos törlési kört és rögzíti a felhatalmazás egyszeri felhasználását. Az előkészítés rendezéséig a halmazt vagy annak változatait érintő írás nem előzheti meg a törlést. A helyi tranzakció hálózati válaszra várás nélkül lezárul. A Desk az igazolt előkészítés alapján tartósan elfogadhatja a törlést. Eddig visszavonás rögzíthető, amely feloldja az előkészítést. Az elfogadástól a Desk kizárja a kijelölt munkák olvasását, mentését és visszaállítását. Az `apps/drafts` a Desk döntését ismételt kézbesítéskor is egyszer hajtja végre. A kijelölt változatokat tartósan lezárja és felveszi a takarítási feladatot. A törlés önmagában nem módosítja a mentési beállítást, az aktuális engedélyt, a nyitott panel tartalmát vagy a végleges beküldéseket.

#### Scenario: Megerősítés vagy megszakítás

- **WHEN** A felhasználó valódi Chrome-ban mindkét mentési állásban bekapcsolja a törlési kapcsolót.
- **THEN** A párbeszédablak közli a rögzített törlés hatókörét. Elutasítás, bezárás vagy elmaradt válasz esetén nincs törlési kérés. A szerver érvényes megerősítés és változatlan hatókör esetén azonnal megkezdi az egyszeri törlést.
- **AND** A kérdés lezárásakor a törlési kapcsoló siker, megszakítás és hiba esetén is kikapcsolt állásba tér vissza. A felület az eredményt ettől külön jelzi, sikeres törlést csak szerveres igazolás után mutat.

#### Scenario: A törlési kérés eredménye bizonytalan

- **WHEN** A kikapcsoláskor vagy a külön kapcsolóval megerősített törlés után megszakad a kapcsolat, mielőtt a válasz megérkezne.
- **THEN** A beállítási oldal függő állapotot jelez. Újracsatlakozáskor egyezteti a művelet állapotát. Ha az egyeztetés szerint a Desk végleg elutasította vagy visszavonta a műveletet, a bővítmény csak új megerősítéssel kérhet törlést. A Desk elfogadó döntése után a felület az elfogadást jelzi, és a takarítás befejezését külön igazolja.

#### Scenario: Módosul a törlendő munkák köre a törlés tartós előkészítése előtt

- **WHEN** Valódi Chrome-ban a kérdés megjelenése után, de a törlés tartós előkészítése előtt egy másik gépről új munka érkezik, megváltozik egy mentett változat vagy megszűnik egy piszkozat. A próba az első kérés késleltetésével és azonos darabszám mellett lecserélt munkával is lefut.
- **THEN** Ha a mentés vagy más módosítás előbb véglegesül, az `apps/drafts` elutasítja a teljes korábbi halmaz előkészítését, így a Desk nem fogad el törlést. A változatlan munkákból sem töröl egyet sem. A felhasználó csak újonnan rögzített körre adhat új megerősítést. Az eredeti kérés ismétlése nem törölhet.
- **AND** Másik kapcsolat azonos fiókkal sem erősítheti meg a régi kérést. Ha a szerver nem tudja rögzíteni vagy ellenőrizni a törlendő kört, nem indul törlés. A kikapcsolás ettől függetlenül rögzíthető, és a még érvényes piszkozatokra a 48 órás szabály vonatkozik.

#### Scenario: Törlés után későn érkező mentés és ismételt törlés

- **WHEN** Bekapcsolt mentésnél a felhasználó megerősíti a törlést. A Desk már továbbította a kijelölt munka egyik mentését, amikor az `apps/drafts` a törlést tartósan előkészíti. A Desk ezután elfogadja a törlést, miközben a fogadó még nem hajtotta végre a döntést. Ugyanazon a fülön a felhasználó új munkát kezd és ment, majd a szerver ismét megkapja a korábbi törlési kérést.
- **THEN** A törlés előkészítése alatt a késői mentés nem véglegesül. Az elfogadás pillanatától a Desk kizárja a kijelölt munka mentését, olvasását és visszaállítását, a fogadó tranzakciója és a fizikai takarítás előtt is. A fogadó az elfogadott döntés végrehajtásakor elutasítja a korábban továbbított mentést. A már elfogadott kérés ismétlése az eredeti művelet állapotát adja vissza. Nem indul második törlés, az új munka megmarad.
- **AND** A törlési döntés kézbesítését késleltetjük. Az ütköző mentés addig nem kap előkészítési igazolást, a késői mentés pedig nem állíthatja vissza a törölt munkát. A független munka és a kézi beküldés közben is folytatható. Ismételt kézbesítéskor is egyszer történik a törlés, a tárhely felszabadítása és annak elszámolása.
- **AND** A nyitott panel a törléskor jelzi, hogy az ott maradt munka bezáráskor elvész. A felhasználó kézzel beküldheti, de a bővítmény további szerkesztéskor sem tölti fel automatikusan.

#### Scenario: A mentési döntés megelőzi a törlés előkészítését

- **WHEN** A felhasználó megerősíti a korábban rögzített halmaz törlését. Az egyik kijelölt munka mentése kap először tartós előkészítési igazolást, és a Desk rögzíti a véglegesítési döntést. A próba késlelteti a döntés kézbesítését a fogadónak.
- **THEN** A régi halmaz törlésének előkészítése a mentési döntés végrehajtásáig vár, és addig nem kap igazolást. A mentés ismételt kézbesítéskor is egyszer módosítja a változatot és az elszámolást. A megváltozott halmaz törléséhez újonnan rögzített kör és új megerősítés kell.
- **AND** A független munka és a kézi beküldés a várakozás alatt is folytatható.

#### Scenario: Kézi beküldés késve kézbesített mentési döntés mellett

- **WHEN** A Desk tartós véglegesítési döntést rögzít egy piszkozat mentésére, de annak kézbesítése késik. A felhasználó közben kézzel beküldi a munkát, és a sikeres beküldés lezárja az érintett változatot.
- **THEN** A változat a lezárás pillanatától elérhetetlen. A fogadó a mentési döntést végrehajtja, de a lezárt változat később sem válik elérhetővé.
- **AND** Ismételt kézbesítéskor is egyszer történik a mentés elszámolása, a lezárt példány törlése és a tárhely felszabadítása. A független munka és a kézi beküldés a teljes próba alatt folytatható.

#### Scenario: Kiesés a törlés elfogadása előtt és után

- **WHEN** A próba az előkészítés után, a Desk döntése előtt megszakítja az `apps/drafts` kapcsolatát, lekéri az állapotot, majd a Desk rögzíti a visszavonást. Külön menetben a próba az elfogadó Desk-döntés után, de annak kézbesítése és a takarítás előtt állítja le a fogadót. Ebben a menetben a próba már a fogadó újraindítása előtt lekéri a törlés állapotát és megkísérli a visszavonást. Mindkét menetet a Desk újraindításával is végigvezeti. Az elsőben a rögzített visszavonás, a másodikban az elfogadás kézbesítése előtt indul újra a Desk. Helyreállás után megismétli az azonos művelethez tartozó kérést.
- **THEN** Az első menetben az előkészítés és a döntés között a Desk függő állapotot ad. A korábbi nyugtázott állapot érvényes, a kijelölt kört módosító írás vár. A rögzített visszavonás után a Desk visszavont állapotot ad. Helyreálláskor a fogadó feloldja az előkészítést, és megmaradnak a korábbi nyugtázott munkák és képeik. A második menetben a Desk már a fogadó kiesése alatt elfogadott, takarításra váró állapotot ad. A késői visszavonás nem módosítja a döntést, a kijelölt változatok olvasását, mentését és visszaállítását a Desk már ekkor kizárja. Helyreállás után az ismétlés ugyanazt a döntést adja. A takarítás csak az egyező azonosítójú és erős `ETag` értékű változatokat és képeiket törli, a helyet egyszer szabadítja fel. Az azóta mentett új munka megmarad.
