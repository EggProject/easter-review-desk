## ADDED Requirements

### Requirement: Szerkesztés helyi tárolás nélkül

**SHALL** – A bővítmény csak a nyitott oldalpanel átmeneti memóriájában kezelheti a szerkesztett munkát. A jelölési réteg csak a megjelenítéshez szükséges adatokat kaphatja meg. A panel bezárásakor a bővítménynek el kell engednie a teljes szerkesztési állapotot, és el kell távolítania a jelölési réteget. A háttérfolyamat a neki már teljesen átadott feltöltéshez szükséges képet és átviteli állapotot a panel bezárása után is a saját memóriájában kezelheti.

#### Scenario: Kikapcsolt mentés

- **WHEN** A felhasználó valódi Chrome-ban kikapcsolt mentéssel megnyitja az oldalpanelt és megjelöli az oldalt.
- **THEN** A panel már a munka megkezdése előtt figyelmeztet, hogy bezáráskor a mentetlen módosítások elvesznek. A figyelmeztetés kikapcsolt mentésnél minden megnyitáskor látható. Az első megnyitáskor közvetlen [hivatkozást](../interface-parity/spec.md) tartalmaz a szerveres mentés kapcsolójához. A nyitott panelről kézzel beküldhető a munka.
- **AND** Ha beküldés nélkül zárja be a panelt, a jelölési réteg eltűnik, és újranyitáskor a panel üres. A bővítmény nem kér le és nem tölt fel piszkozatot.

#### Scenario: A beállítási oldal nem nyílik meg

- **WHEN** A felhasználó valódi Chrome-ban már hozzáadott egy jelölést és egy megjegyzést, amikor a figyelmeztetés hivatkozásával megpróbálja megnyitni a beállítási oldalt, de a megnyitás sikertelen.
- **THEN** A panel jelzi a hibát. A jelölés, a megjegyzés és a figyelmeztetés megmarad. A munka tovább szerkeszthető. A mentés kikapcsolva marad, a bővítmény nem kap engedélyt és nem küld piszkozatkérést.

#### Scenario: A tárolók vizsgálata mindkét kapcsolóállásban

- **WHEN** A valódi Chrome-ban futó próba egyedi mintákkal követi a tárolók írásait szerkesztés, sorba állítás, megszakított és folytatott képfeltöltés, sikeres és sikertelen mentés, kikapcsolás, törlés, visszakapcsolás, beküldés, panelbezárás és a háttérfolyamat újraindítása közben.
- **THEN** A bővítmény egyetlen helyi tárba sem ír piszkozatot, képet, jelölést, megjegyzést, a megjelölt oldal URL-jét, kijelölt célt, változatszámot, piszkozat-azonosítót, jegyzéket vagy küldési sort. A tilalom az IndexedDB, a `chrome.storage` összes területe, a `localStorage`, a `sessionStorage` és a Cache API használatára is kiterjed. A tus kliens fájllenyomata, feltöltési címe, azonosítója és folytatási pozíciója csak a futó bővítmény memóriájában élhet. A felsorolt tárak egyikébe sem kerülhetnek.
- **AND** A kapcsolati adatok és a beállítások mellett fülenként egyetlen, a böngésző munkamenetéhez kötött műszaki azonosító maradhat a `chrome.storage.session` memóriájában, kizárólag megbízható környezetek számára. Abból az sem derülhet ki, hogy készült-e piszkozat.

#### Scenario: Fülváltás és újbóli hitelesítés mentés nélkül

- **WHEN** Kikapcsolt mentésnél a felhasználó két azonos című fülön dolgozik, vált közöttük, azonos URL-en újratölti az oldalt, majd nyitott panel mellett megszakítja a bejelentkezést vagy ugyanazzal a fiókkal újra hitelesíti magát.
- **THEN** A panel fülenként elkülönítve megőrzi az átmeneti szerkesztési állapotot. Bezárásakor mindkét fül munkája és jelölési rétege eltűnik.

### Requirement: A háttérfolyamatnak átadott feltöltések követése

**SHALL** – A panel bezárása után a még működő Manifest V3 háttérfolyamat folytatja a már teljesen átadott, engedélyezett feltöltést. Újranyitáskor a panel frissíti a [feltöltési listát](../interface-parity/spec.md). A felhasználó egy tételt kézzel újrapróbálhat, megszakíthat vagy eltávolíthat a sorból. A [folytatás](../server-drafts/spec.md) az eredeti feltöltési címet használja.

#### Scenario: Bezárás átadás előtt és után

- **WHEN** Valódi Chrome-ban a felhasználó külön próbákban a teljes átadás előtt és után zárja be a panelt, majd újranyitja. A háttérfolyamat végig fut, a mentési engedély érvényes. A próba a háttérfolyamat memóriájában a teljes képhez és az átviteli adatokhoz tartozó sorbejegyzés létrejöttéhez igazítja a bezárást. Külön menetben az átvétel után, de a panelnek küldött jelzés megérkezése előtt zárja be a panelt.
- **THEN** A panel mindkét esetben elengedi a szerkesztést és a jelölési réteget. Az át nem adott módosításból nem indul feltöltés. A már teljesen átadott kép feltöltése zárt panel mellett is folytatódik. Újranyitáskor a lista az aktuális állapotot mutatja, a nyugtázott mentés friss lekéréssel állítható vissza. Elveszett átvételi jelzéssel is egyetlen feltöltés folytatódik.

#### Scenario: Automatikus és kézi folytatás a listáról

- **WHEN** Valódi Chrome-ban egyszerre van aktív és várakozó feltöltés. Az egyik átvitel megszakad. A próba ellenőrzi a növekvő várakozásokat, a próbálkozások kimerülését, majd a kézi folytatást.
- **THEN** Az ikon az aktív és várakozó feltöltések összesített számát mutatja. Újrapróbálkozáskor `↻`, felhasználói beavatkozás szükségekor `!` jelenik meg. Függő feltöltés nélkül az ikon jelzése üres. Tételenként látható az előnézet, az azonosító, az állapot, a százalék és a bájtszám. Hiba esetén látható a hiba, ütemezett próbálkozásnál annak száma és ideje.
- **AND** Az automatikus próbálkozások a beállított szám elérésekor megállnak. Kézi folytatáskor az eredeti feltöltés a szerver által nyugtázott pozícióból folytatódik.

#### Scenario: Eltávolítás, engedélyvisszavonás és a háttérfolyamat leállása

- **WHEN** Valódi Chrome-ban a próba külön esetekben eltávolít egy várakozó tételt, végleg megszakít egy átvitelt, visszavonja a kapcsolatot vagy kikapcsolja a mentést egy átadott feltöltés közben. Másik menetben a teljes átadás és a panel bezárása után leállítja, majd újraindítja a háttérfolyamatot.
- **THEN** Az eltávolítás és a végleges megszakítás törli a sorbejegyzést és a részadatot, felszabadítja a foglalást. A visszavonás és a kikapcsolás leállítja az átvitelt és a próbálkozásokat. Az eredeti feltöltési címről egyik esetben sem folytatódhat a küldés.
- **AND** A háttérfolyamat leállásakor a csak memóriában őrzött kép és átviteli állapot elveszhet. Az újraindult folyamat nem hozza létre újra a feltöltést. Az elhagyott részadatot és foglalást a szerver lejáratkor eltakarítja, a korábbi nyugtázott mentés megmarad.

### Requirement: A szerverre mentett munka folytatása bármelyik gépen

**SHALL** – Bekapcsolt [szerveres mentés](../server-drafts/spec.md) és érvényes hozzájárulás esetén ugyanazon Desk-fiók bármely jogosult kapcsolatán visszaállítható a kiválasztott munka legutóbbi nyugtázott változata. Automatikus visszaállítás csak az eredeti böngésző-munkamenetben, ugyanazon a fülön, változatlan teljes URL és egyértelmű szerveres társítás mellett megengedett. Minden más esetben a felhasználó választja ki a konkrét munkát. A cím egyezése önmagában nem azonosít piszkozatot.

#### Scenario: Két böngészőfül azonos URL-lel

- **WHEN** A felhasználó valódi Chrome-ban két böngészőfülön ugyanazon az URL-en különböző piszkozatokat ment a szerveren, majd váltogat a böngészőfülek között.
- **THEN** A rajzolás szünetel, amikor a felhasználó elhagyja az adott böngészőfület.
- **AND** Mindkét böngészőfülön a hozzá tartozó kiválasztott célok, képek és megjegyzések láthatók. A jelölések sorszáma és színe megegyezik az oldalpanelen és az oldalra vetített jelölési rétegen.

#### Scenario: Két azonos című piszkozat közül az egyik folytatása másik gépen

- **WHEN** A felhasználó ugyanabba a Desk-fiókba másik gépen is bejelentkezik valódi Chrome-ban. Megnyitja a két korábban mentett munka közös címét, majd kiválasztja a második munkát.
- **THEN** A kiválasztás előtt egyik munka tartalma sem kerül a szerkesztőbe vagy a jelölési rétegre. Kiválasztás után csak a második munka nyugtázott jelölései, képei, megjegyzései és céljai állnak vissza.
- **AND** A második gépen mentett módosítás az első gépről is visszaolvasható. Az első munka változatlan. Az eltérő teljes URL-en megnyitott panel a kiválasztott munkát sem rajzolja ki és nem küldi be.

#### Scenario: Újbóli megnyitás újratöltés nélkül

- **WHEN** A felhasználó a mentés nyugtázása után bezárja, majd ugyanazon a böngészőfülön újra megnyitja az oldalpanelt, és közben az URL nem változik.
- **THEN** Az oldalpanel visszaállítja a jelöléseket, a rögzített képeket, a megjegyzéseket és a kiválasztott célokat.
- **AND** Az oldalon megjelenik a hozzájuk tartozó jelölési réteg, a felhasználó pedig valós időben kaphat frissítéseket, és beküldheti a piszkozatot.

#### Scenario: Újbóli megnyitás újratöltés után

- **WHEN** A felhasználó a mentések nyugtázása után bezárja az oldalpanelt, az egyik böngészőfülön változatlan URL mellett újratölti az oldalt, majd minden böngészőfülön újra megnyitja az oldalpanelt.
- **THEN** Minden böngészőfülön a szerveren mentett állapotban jelenik meg a piszkozat, a kiválasztott célok és a jelölési réteg.
- **AND** A felhasználó valós időben értesülhet a célok változásairól, és beküldheti a visszaállított munkát a csatlakoztatott Deskbe.

#### Scenario: Visszakapcsolás változatlan fülön

- **WHEN** A felhasználó valódi Chrome-ban ment egy jelölést, kikapcsolja a mentést, megtartja a szerveres példányt, újabb megjegyzést ír, majd bezárja és újra megnyitja a panelt. Ugyanazon a fülön és URL-en még a 48 órás határidő előtt újra engedélyezi a mentést.
- **THEN** Kikapcsolt mentésnél az újranyitott panel üres. Az új hozzájárulás után a panel következő megnyitásakor a szerverről visszaáll a megőrzött jelölés és a hozzá tartozó réteg. Az utólag írt, mentetlen megjegyzés nem jelenik meg.
- **AND** Ugyanazt az URL-t egy másik fülön megnyitva a jelölés csak a munka kiválasztása után látható.

#### Scenario: Visszakapcsolás nyitott panel mellett

- **WHEN** A felhasználó kikapcsolt mentés mellett ugyanazon a fülön új munkát kezd, majd visszakapcsolja a mentést, amíg a korábbi szerveres példány még érvényes.
- **THEN** A korábbi példány nem írja felül a panel tartalmát vagy rétegét. A bővítmény az új munkát további szerkesztéskor sem tölti fel automatikusan. Ennek a külön munkának a kézi beküldése nem törli a korábbi példányt.

#### Scenario: Visszaállított jelölés eltávolítása

- **WHEN** Az oldalpanel újbóli megnyitása után a felhasználó több jelölés közül eltávolítja az elsőt.
- **THEN** A többi jelölés sorszáma megegyezik az oldalpanelen és az oldal jelölési rétegén.
- **AND** Minden megmaradt jelöléshez továbbra is a saját képe és megjegyzése tartozik.

#### Scenario: Bejelentkezés megszakítása vagy újbóli hitelesítés

- **WHEN** A felhasználó megszakítja a bejelentkezést, vagy ugyanabban a Deskben ugyanazzal a fiókkal újra hitelesíti magát.
- **THEN** A nyitott panelen megmaradnak a mentetlen szerkesztések és a kiválasztott célok. A belépés nem indítja el a mentetlen tartalom továbbítását.
- **AND** Újranyitáskor a továbbra is jogosult fiók a saját nyugtázott piszkozatát és kijelölt céljait visszakapja. Az újrahitelesítés nem teszi elérhetővé egy korábbi kapcsolat késve érkező válaszát.

### Requirement: A piszkozatok elkülönítése Deskenként és fiókonként

**SHALL** – A bővítménynek meg kell akadályoznia, hogy másik fiókból vagy másik Deskből bárki megtekinthessen vagy beküldhessen egy korábbi piszkozatot, akár az oldal jelölési rétegén keresztül is.

#### Scenario: Fiók vagy Desk váltása nyitott oldalpanel mellett

- **WHEN** Másik fiók vagy Desk válik aktívvá, miközben egy piszkozat látható.
- **THEN** A bővítmény elengedi a korábbi fiók szerkesztési állapotát és eltávolítja a jelölési réteget. Az új kapcsolattal a korábbi munka nem kérhető le és nem küldhető be.

#### Scenario: Fiók vagy Desk váltása bezárt oldalpanel mellett

- **WHEN** A felhasználó ugyanabban a Deskben fiókot vált, vagy másik Deskhez csatlakozik, majd az eredeti böngészőfülön újra megnyitja az oldalpanelt.
- **THEN** A korábbi piszkozat sem az oldalpanelen, sem a jelölési rétegen nem jelenik meg.
- **AND** A korábbi célok egyike sincs kijelölve, és a korábbi jelölések, képek és megjegyzések nem küldhetők be.

### Requirement: A beküldött munka lezárása és a fülhöz tartozó szerkesztés elengedése

**SHALL** – A panel a sikeres beküldés nyugtája alapján csak a beküldött szerkesztést és annak jelölési rétegét ürítheti ki. A [szerveres lezárás](../server-drafts/spec.md) az igazolt közvetlen elődöt is érintheti. Fülbezáráskor vagy címváltozáskor a bővítmény zárt panel mellett is megszünteti az automatikus visszaállításhoz használt társítást, és elengedi a fül korábbi szerkesztését és jelölési rétegét. A szerveren mentett piszkozat és a többi fül munkája megmarad.

#### Scenario: A megőrzött munka lezárása kikapcsolt mentésnél

- **WHEN** A felhasználó valódi Chrome-ban négy fülön ment, majd kikapcsolja a mentést azonnali törlés nélkül. Az első fül nyugtázott A1 változatát a végig nyitott panelen tovább szerkeszti, majd ugyanannak a munkának az A2 változatát kézzel sikeresen beküldi. Zárt panel mellett a második fület bezárja, a harmadikon másik címre lép és visszatér. A határidő előtt visszakapcsolja a mentést.
- **THEN** Az első munka nem állítható vissza. A második és a harmadik a saját címén, a konkrét munka kiválasztásával folytatható. A negyedik a változatlan fülön automatikusan visszaáll.
- **AND** A1 már a sikeres beküldéstől elérhetetlen. Ismételt takarításkor is egyszer szabadul fel a helye. Külön menetben az időközben mentett, eltérő erős `ETag` értékű újabb változat és az önálló munka megmarad. Elutasított vagy véglegesítés előtt visszavont beküldés után A1 csak a mentés újbóli engedélyezésekor állítható vissza, ha a megőrzési idő még érvényes.

#### Scenario: Átlépés másik oldalra és visszatérés

- **WHEN** A felhasználó két fülön ment a szerveren, majd zárt panel mellett hálózat nélkül az egyik fülön másik URL-re lép és visszatér az eredeti címre. A kapcsolat helyreáll.
- **THEN** Az oldalpanel újbóli megnyitásakor ezen a fülön egyetlen korábbi jelölés, kép, megjegyzés vagy kijelölés sem töltődik be automatikusan. Törlési kérés nem indul. A felhasználó a megőrzött munkát kiválasztva folytathatja a szerkesztést.
- **AND** Egy másik, az eredeti URL-en megnyitott böngészőfülön megmarad az addigi munka.

#### Scenario: Új böngészőfül nyitása egy bezárt böngészőfül helyett

- **WHEN** A felhasználó bezárt oldalpanel mellett bezár egy böngészőfület, majd ugyanazt az URL-t egy új böngészőfülön nyitja meg.
- **THEN** Az új fülön csak a munka kiválasztásával állítható vissza a nyugtázott változat. A többi nyitott fülön megmaradnak a piszkozatok.

#### Scenario: A böngésző újraindítása visszaállított fülekkel

- **WHEN** A felhasználó egy sikeres szerveres mentés után újraindítja a Chrome-ot. A böngésző újra megnyitja a korábbi fület ugyanazon az URL-en.
- **THEN** Az új munkamenetben a fül új műszaki azonosítót kap a panel megnyitásakor. Azonos fiókkal és érvényes mentési engedéllyel a korábbi piszkozat és jelölési rétege csak kiválasztás után áll vissza.

#### Scenario: Az oldalpanel bezárása sikeres beküldés közben

- **WHEN** A Desk az oldalpanel bezárása után elfogad egy engedélyezett célhoz tartozó beküldést.
- **THEN** A Desk lezárja a beküldött szerveres változatot. Az újranyitott panel nem tölti vissza ezt a változatot, és a bővítmény nem ismétli meg a beküldést.
- **AND** A beküldés a kívánt fiókhoz és célhoz tartozik.

#### Scenario: Az oldalpanel bezárása sikertelen beküldés közben

- **WHEN** A Desk az oldalpanel bezárása után elutasítja a már elküldött kérést.
- **THEN** Bekapcsolt mentésnél kizárólag a szerveren korábban nyugtázott változat állítható vissza. Kikapcsolt mentés vagy nyugtázott változat hiányában az újranyitott panel üres.

#### Scenario: Bezárás a küldés megkezdése előtt

- **WHEN** Hálózat nélkül a felhasználó megpróbálja beküldeni a munkáját, majd bezárja a panelt.
- **THEN** A sikertelen beküldésről azonnal értesül. A kapcsolat helyreállásakor a bővítmény nem ismétli meg a kézi beküldést.

#### Scenario: Új szerkesztés ugyanazon a fülön a beküldés közben

- **WHEN** A felhasználó valódi Chrome-ban kézzel beküld egy változatot. A válasz előtt ugyanazon a fülön, változatlan URL mellett módosítja a jelölést, a képet, a megjegyzést vagy a kiválasztott célt.
- **THEN** A késői sikeres válasz egyik kapcsolóállásban sem üríti ki az új szerkesztést, és nem törli a hozzá tartozó réteget. A Desk csak a kézzel beküldött változatot kapja meg végleges beküldésként.
- **AND** Bekapcsolt mentésnél az új munka nyugtázása után az újranyitott panel ezt a munkát állítja vissza. Kikapcsolt mentésnél az újranyitott panel üres.

#### Scenario: Késve érkező eredmény egy már lecserélt piszkozathoz

- **WHEN** Az eredeti oldalhoz tartozó eredmény csak azután érkezik meg, hogy a felhasználó másik oldalra lépett, és új piszkozatot készített.
- **THEN** Az új piszkozat és a hozzá tartozó jelölési réteg változatlan marad.

### Requirement: A munka befejezése frissítés előtt

**SHALL** – A frissítési eljárásnak lehetővé kell tennie, hogy a felhasználók a frissítés előtt beküldjék vagy tudatosan elvessék a nyitott szerkesztéseket. A bővítmény előre jelzi, hogy a mentetlen módosítások elvesznek. A még érvényes szerveres változat frissítés, újratelepítés vagy böngésző-újraindítás után is kiválasztható.

#### Scenario: Frissítés még be nem küldött munkával

- **WHEN** A felhasználó frissítésre készül, és több böngészőfülön is van piszkozata.
- **THEN** A felhasználó minden nyitott piszkozatot befejezhet vagy elvethet, mielőtt a frissítés életbe lép. A frissítéshez a bővítmény nem készít helyi mentést.

#### Scenario: Újratelepítés mentetlen módosítás után

- **WHEN** A felhasználó valódi Chrome-ban nyugtázott mentés után egy újabb, mentetlen megjegyzést ír, majd újratelepíti a bővítményt. Ugyanabba a Desk-fiókba lép be, és az eredeti címen kiválasztja a munkát.
- **THEN** A mentési beállítás, az engedély és a képes jelölések korlátja a fiók aktuális állapotával egyezik. A kiválasztott munkában a nyugtázott tartalom jelenik meg, a mentetlen megjegyzés hiányzik.
