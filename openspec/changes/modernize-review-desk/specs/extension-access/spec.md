## ADDED Requirements

### Requirement: A bővítmény hozzáférésének korlátozása

**SHALL** – A Desknek a bővítmény bejelentkezésekor a három változatlan alapengedélyt és ezektől elkülönítve a saját képszámkorlát módosítására szóló célzott jogot kell ismertetnie. Minden kérésnél ellenőriznie kell az erőforrást, a felhasználót és a szükséges engedély meglétét.

#### Scenario: A kért engedélyek áttekintése

- **WHEN** A Desk a bejelentkezéskor a felhasználó hozzájárulását kéri.
- **THEN** A Desk felsorolja, hogy a bővítmény beküldheti a megjelölt anyagokat, fogadhatja a szükséges eseményeket, és csak olvasásra férhet hozzá a felhasználó saját témájához és színmódjához.
- **AND** Külön jelzi, hogy a bővítmény a saját piszkozatok képszámkorlátját is beállíthatja. Ez nem engedélyezi más beállítás módosítását.

#### Scenario: A jóváhagyott hozzáférés határainak túllépése

- **WHEN** A kérés másik felhasználóra vonatkozik, más erőforráshoz adott felhatalmazást tartalmaz, vagy hiányzik a szükséges engedély.
- **THEN** A Desk elutasítja a kérést, nem ad ki adatot, és nem módosítja az állapotot.

#### Scenario: Tiltott műveletek

- **WHEN** Valaki kizárólag a bővítmény három alapengedélyével próbál döntést hozni, kulcsokat vagy fiókokat kezelni, beállításokat módosítani vagy az MCP-t használni.
- **THEN** A Desk elutasítja a műveletet.

### Requirement: A saját képszámkorlát beállítása

**SHALL** – A Desk a célzott jogosultsággal kizárólag a csatlakoztatott fiók piszkozatonkénti képszámkorlátját engedheti módosítani. A szerver a mentési kapcsoló mindkét állásában újabb webes megerősítés nélkül ellenőrzi és menti az 1 és 100 közötti egész értéket, mindkét határt beleértve. Az alapérték 20. A felület és a szerver is elutasítja a 0, a 101, a negatív szám, a tört, az üres és a szöveges értéket. A szerver ilyenkor nem ír, az utolsó érvényes érték marad érvényben. A módosítás a fiók összes eszközére érvényes. A jog nem helyettesíti a mentési hozzájárulást vagy az egyszeri törlési megerősítést.

#### Scenario: Módosítás két eszközről

- **WHEN** Valódi Chrome-ban a felhasználó a kezdeti 20-as korlátot kikapcsolt mentésnél az egyik gépen 25-re állítja, majd bekapcsolt mentésnél a másikon 19-re módosítja.
- **THEN** Mindkét módosítás után mindkét gépen a szerver által elfogadott érték jelenik meg. A módosításkor nem nyílik meg jóváhagyási oldal, és a mentési beállítás, a hozzájárulás és a piszkozatok változatlanok.
- **AND** A próba mindkét kapcsolóállásban az 1-es és a 100-as határérték elfogadását és visszaolvasását is igazolja. A 0, a 101, a negatív szám, a tört, az üres és a szöveges érték mindkét kapcsolóállásban a felületen és a szerveren is elutasítást kap, az utolsó érvényes érték változatlan marad.

#### Scenario: A célzott jog és az érték ellenőrzése a szerveren

- **WHEN** A bővítmény csak a három alapengedéllyel állítaná be a korlátot, vagy a célzott joggal másik fiókot, másik beállítást vagy érvénytelen értéket ad meg.
- **THEN** A Desk minden esetben elutasítja a kérést, az előző érték minden gépen megmarad.
- **AND** Kizárólag a célzott joggal piszkozat mentése, olvasása és törlése is sikertelen.

### Requirement: Külön hozzájárulás a saját piszkozatok szerveres mentéséhez

**SHALL** – A [szerveres mentés](../server-drafts/spec.md) bekapcsolásakor a Desknek külön, visszavonható hozzájárulást kell kérnie a saját piszkozatok automatikus mentéséhez és visszaolvasásához. Ezt a Desk az adott bővítményklienshez, erőforráshoz, Desk-fiókhoz és a tájékoztatás változatához köti. A fiók valamennyi érvényes bővítménykapcsolatán ugyanaz a mentési beállítás, engedély, darabszámkorlát és piszkozatkészlet érvényes. A kézi törléshez minden alkalommal külön megerősítés kell.

#### Scenario: A három alapengedély ellenőrzése

- **WHEN** A bővítmény csak a három alapengedéllyel próbál piszkozatot menteni, olvasni vagy törölni.
- **THEN** A Desk mindhárom műveletet adatközlés és állapotváltozás nélkül elutasítja.

#### Scenario: A hozzájárulás megtagadása vagy megszakítása

- **WHEN** A felhasználó valódi Chrome-ban elutasítja vagy bezárja a szerveres mentés engedélykérését.
- **THEN** A kapcsoló kikapcsolva marad. A fiók, a három alapengedély, a képszámkorlát beállítására szóló jog, a célok, valamint a megjelenítési beállítások és a nyelv követése változatlan marad.

#### Scenario: A mentés engedélyezése és visszavonása egy fiókban

- **WHEN** A felhasználó két gépen, valódi Chrome-ban ugyanahhoz a Desk-fiókhoz csatlakozik. Az elsőn engedélyezi a mentést, megváltoztatja a darabszámkorlátot és elment egy piszkozatot. A másodikon újra megnyitja a panelt.
- **THEN** A második gépen is bekapcsolt mentést és az új korlátot látja. A konkrét piszkozatot újabb mentési hozzájárulás nélkül kiválaszthatja és folytathatja.
- **AND** Ha a második gépen kikapcsolja a mentést, a Desk a kikapcsolási kérés tartós átvételétől mindkét kapcsolatról elutasítja a mentést és a visszaolvasást.

#### Scenario: Érvénytelen vagy megváltozott tájékoztatás

- **WHEN** A mentési kapcsoló állása engedélyezett, de az adott Desk-fiókhoz nincs érvényes jóváhagyás, vagy a jóváhagyás egy korábbi adatkezelési tájékoztatóra vonatkozik.
- **THEN** A bővítmény nem tölthet fel és nem olvashat vissza munkát. A felület kikapcsolt mentést jelez, és a felhasználó új hozzájárulást adhat. A három alapengedély változatlan.

#### Scenario: Idegen, lejárt vagy visszavont engedély

- **WHEN** Egy kérés másik fiók vagy Desk piszkozatára irányul. Külön próbákban a kapcsolat vagy az engedély lejárt, illetve visszavonták.
- **THEN** A Desk nem ad ki és nem módosít piszkozatot. A piszkozatok tartalma az eseményfolyamba sem kerülhet.

#### Scenario: Új engedély mellett érkező régi kérés

- **WHEN** Ugyanaz a Desk-fiók új engedélyt kap. A korábbi engedéllyel indított olvasás vagy mentés csak ezután érkezik az átjáróhoz.
- **THEN** Az átjáró megtagadja a műveletet. Nem cseréli ki a kérés engedélyét az aktuálisra. Az új engedélyhez tartozó adatok változatlanok maradnak.

#### Scenario: Új hozzájárulás a megőrzési idő alatt

- **WHEN** A felhasználó az `apps/drafts` kikapcsolási tranzakciójának véglegesítésétől számított 48 órán belül ismét engedélyezi a mentést.
- **THEN** A Desk új engedélyt ad a fióknak. A fiók érvényes bővítménykapcsolatai ezzel ismét elérhetik a még érvényes, törlésre ki nem jelölt munkát. A korábbi engedély továbbra sem használható.

### Requirement: Törlés a mentési engedélytől függetlenül

**SHALL** – A Desk a megerősítés előtt az `apps/drafts` szolgáltatással rögzítteti a fiók törlendő piszkozatainak és képeinek körét és változatát. Az egyszeri jóváhagyást a kezdeményező hitelesített kapcsolathoz és a rögzített állapothoz kell kötnie. Az `apps/drafts` a mentésekkel közös fiókonkénti sorrendben ellenőrzi és tartósan előkészíti a törlési kört. A törlést az igazolt előkészítés alapján a Desk tartós döntése fogadja el. Az `apps/drafts` ezt a döntést hajtja végre. A művelet állapota ugyanazon fiók másik jogosult kapcsolatáról is lekérhető. A törlés és állapotának ellenőrzése nem ad jogot olvasásra vagy mentésre. A kérések és válaszok nem tartalmazhatnak piszkozatot, képet vagy a megjelölt oldal címét.

#### Scenario: Egyszeri törlés kikapcsolt mentés mellett

- **WHEN** A felhasználó a mentési engedély visszavonása után a külön kapcsolóval megerősíti a még megőrzött piszkozatok törlését.
- **THEN** A Desk csak akkor fogadja el a törlést, ha az `apps/drafts` a megerősítés előtt rögzített teljes kör egyezését és tartós előkészítését igazolta. A fogadó az azonosítókat és az erős `ETag` értékeket ellenőrzi. A más gépen mentett munkák is ebbe a körbe tartoznak. A régi mentési engedély továbbra is érvénytelen.
- **AND** Másik kapcsolat nem használhatja fel a jóváhagyást. Ugyanazon elfogadott kérés ismétlése az eredeti eredményt adja vissza, új törlést nem indít. Ugyanazon fiók új jogosult kapcsolatáról ellenőrizhető az állapot. Másik fiók vagy Desk nem törölhet és állapotadatot sem kap.

#### Scenario: A törlendő munkák változása a kérdés megjelenése után

- **WHEN** Valódi Chrome-ban a külön kapcsolóval vagy kikapcsoláskor megjelenik a törlési kérdés. A törlés tartós előkészítése előtt egy másik kapcsolat új munkát ment, egy meglévőt módosít vagy töröl.
- **THEN** A Desk a régi megerősítéssel semmit sem töröl. Törléshez az aktuális állapot új megerősítése kell.
- **AND** A kért kikapcsolás ettől függetlenül érvényesül. A külön törlési kapcsoló önmagában nem változtatja meg a mentés állását.

#### Scenario: Egyetlen megőrzött piszkozat lezárása

- **WHEN** Kikapcsolt mentés mellett sikerül egy nyitott munka kézi beküldése.
- **THEN** A Desk a mentési jog visszaadása nélkül lezárja a beküldött munkát. Ezenkívül csak a munka ugyanahhoz a Desk-fiókhoz tartozó igazolt közvetlen elődjét zárhatja le az előd munkaazonosítójának és erős `ETag` értékének egyezésekor. Az előd újabb változata és minden önálló munka megmarad.
- **AND** A panel vagy a fül bezárása, a címváltás és a bővítmény újratelepítése önmagában egyik szerveres piszkozatot sem törli.

### Requirement: Beküldés a csatlakoztatott felhasználó nevében

**SHALL** – A Desk a csatlakoztatott felhasználó megjelölt anyagait csak a felhasználó számára elérhető célokhoz rendelve vagy hozzárendelés nélküli beküldésként fogadhatja el. A Desk a mentéskor minden megadott munkamenet-azonosítót és feladatkulcsot a választólista forrásfeltételével ellenőriz. Mindegyik értéknek szerepelnie kell az aktuális Desk állapotképét adó lekérdezés valamely tételében vagy végleges beküldésében. Ha bármelyik megadott cél addigra hiányzik, a Desk a teljes beküldést elutasítja. A két cél külön-külön is elhagyható. Ha egyik sincs megadva, a Desk hozzárendelés nélkül ment.

#### Scenario: Beküldés engedélyezett célokhoz

- **WHEN** A felhasználó a jelöléseket egy számára elérhető munkamenethez, feladathoz vagy mindkettőhöz rendelve küldi be.
- **THEN** A Desk a felhasználóhoz és pontosan a kiválasztott célokhoz rendelve menti a beküldést.

#### Scenario: Beküldés cél megadása nélkül

- **WHEN** A felhasználó úgy küldi be a jelöléseket, hogy sem munkamenetet, sem feladatot nem választ ki.
- **THEN** A Desk hozzárendelés nélküli beküldésként rögzíti a felhasználó fiókjában az oldal URL-jét, a képeket és a megjegyzéseket.

#### Scenario: Nem engedélyezett cél

- **WHEN** A felhasználó a beküldésben olyan munkamenetet vagy feladatot ad meg, amelyhez nincs hozzáférése.
- **THEN** A Desk akkor is elutasítja a beküldést, és semmit sem ment, ha a felhasználó egy engedélyezett célt is megadott.

#### Scenario: A beküldés nyugtájának ellenőrzése új kapcsolatról

- **WHEN** A felhasználó valódi Chrome-ban új kapcsolatról, az eredeti műveletazonosító nélkül egyezteti a munka és a beküldött változat eredményét.
- **THEN** A Desk ugyanannak a Desk-fióknak a beküldési jog és a célok ismételt ellenőrzése után adja ki a közös nyugtát. Az azonos munka változatlan tartalommal, képekkel és célokkal megismételt beküldése nem hoz létre második beküldést.
- **AND** Másik fiók, önálló munka, más tartalom vagy eltérő cél esetén a Desk ezt a nyugtát nem adja ki. A nyugta nem jogosít fel piszkozat olvasására.

#### Scenario: Kézi beküldés a piszkozatmentés korlátaitól függetlenül

- **WHEN** Valódi Chrome-ban a felhasználó a kézi beküldés feltételeinek megfelelő munkát küld be. Külön próbákban a piszkozat képszámkorlátját túllépi, a fiók piszkozatkerete betelt, vagy az `apps/drafts` nem elérhető.
- **THEN** A Desk a kézi beküldés saját feltételeit és jogosultságait ellenőrzi. A beküldést mindegyik esetben egyszer rögzíti, és nyugtát ad. A piszkozatokra vonatkozó képszám-, képméret-, tárhely- és megőrzési korlátokat nem alkalmazza.

### Requirement: A bővítménynek szánt események szűrése továbbítás előtt

**SHALL** – A Desk a kezdeti állapotképben, a frissítésekben és újracsatlakozáskor csak a csatlakoztatott felhasználó számára elérhető munkamenetek azonosítóit, az elérhető feladatok kulcsait és a változásokról szóló szükséges értesítéseket küldheti el. A kezdeti, frissített és újracsatlakozáskor kapott választólista az aktuális Desk állapotképét adó lekérdezés tételeinek és végleges beküldéseinek nem üres munkamenet-azonosítóit és feladatkulcsait tartalmazza. A másik jogosult felhasználó beküldése és az ismeretlen beküldőjű örökölt rekord ugyanígy szolgáltathat célt. A célválasztó frissítéséhez kizárólag személyes, másik Deskhez tartozó vagy igazolatlan eredetű forrásból sem cél, sem változásértesítés nem küldhető.

#### Scenario: Az oldalpanel megnyitása vagy újracsatlakozása

- **WHEN** Az oldalpanel olyan Deskhez csatlakozik először vagy újra, amely több fiók adatait tárolja.
- **THEN** A szerver csak a csatlakoztatott felhasználó számára engedélyezett választási lehetőségeket és értesítéseket küldi el.
- **AND** A válasz egyetlen tétel, döntés vagy beküldés adatrekordját sem tartalmazza.

#### Scenario: Változások valós idejű követése

- **WHEN** Egy engedélyezett cél megváltozik, miközben az oldalpanel nyitva van.
- **THEN** A megfelelő választómező újratöltés nélkül frissül.
- **AND** A kizárólag másik fiók számára látható változásokról nem érkezik értesítés.

#### Scenario: A hálózaton továbbított frissítések ellenőrzése

- **WHEN** Egy tétel vagy beküldés miatt megváltozik az elérhető célok köre.
- **THEN** A szerver az eseményfolyamban csak az engedélyezett választási lehetőségek frissítéséhez szükséges azonosítókat és változásértesítéseket küldi el.
- **AND** A bővítmény eseményfolyamába egyetlen tétel, döntés vagy beküldés adatrekordja sem kerül be.

#### Scenario: Közös célok két fiókban

- **WHEN** Valódi Chrome-ban ugyanahhoz a Deskhez két jogosult fiókkal csatlakozunk.
- **THEN** A közös tétel, az egyik fiók végleges beküldése és az ismeretlen beküldőjű örökölt közös rekord különböző, nem üres célértékeit mindkét fiók látja és használhatja.
- **AND** Az üres forrásmező egyik listába sem ad célt.

#### Scenario: Kizárt források a célválasztásban

- **WHEN** Valódi Chrome-ban ugyanahhoz a Deskhez két jogosult fiókkal csatlakozunk. Külön értékek csak személyes piszkozatban, beállításban, az egyik fiók privát adatában, egy másik Deskben, illetve igazolatlan eredetű rekordban szerepelnek.
- **THEN** Ezek az értékek egyik fiók kezdeti, frissített vagy újracsatlakozáskor kapott listájában sem jelennek meg, és változásukról egyik fiók sem kap célválasztási értesítést.

#### Scenario: Közvetlen beküldés két fiókból

- **WHEN** Valódi Chrome-ban ugyanahhoz a Deskhez két jogosult fiókkal csatlakozunk. Mindkét fiókból megpróbáljuk a közvetlen beküldést a listázott és a kizárt értékekkel is.
- **THEN** Egyetlen kizárt vagy a kiválasztás óta az utolsó közös forrásból is eltűnt cél mellett a teljes mentés meghiúsul, akkor is, ha a másik megadott cél érvényes.
- **AND** Csak munkamenettel, csak feladatkulccsal vagy mindkettővel a kiválasztott hozzárendelés mentődik.
- **AND** Mindkét cél elhagyásakor hozzárendelés nélküli beküldés jön létre.

### Requirement: A bővítmény minden oldalához egyetlen eseményfolyam tartozik

**SHALL** – Minden csatlakoztatott beállítási oldalnak és oldalpanelnek egyetlen eseményfolyamot kell használnia, és a kapcsolat megszakadása után folytatnia kell a frissítések fogadását.

#### Scenario: Az eseményfolyam megszakadása

- **WHEN** Az oldalpanel kapcsolata megszakad, miközben a beállítási oldal nyitva marad.
- **THEN** Az oldalpanel mindaddig kapcsolati hibát jelez, amíg friss állapotadatokat nem kap.
- **AND** A kapcsolat helyreállása után mindkét oldalon pontosan egy eseményfolyam aktív.

### Requirement: A felhasználó megjelenítési beállításainak követése

**SHALL** – A téma olvasására szóló engedély csak a csatlakoztatott felhasználó témájához és színmódjához adhat hozzáférést. A bővítmény mindkét oldalának induláskor és minden változáskor követnie kell ezeket a beállításokat.

#### Scenario: A megjelenítési beállítások lekérése

- **WHEN** A bővítmény a felhasználó saját témájának olvasására kapott engedéllyel lekéri a megjelenítési beállításokat.
- **THEN** A válasz csak az adott fiók témáját és színmódját tartalmazza.

#### Scenario: Megnyitás üres gyorsítótárral

- **WHEN** A felhasználó üres gyorsítótárral nyitja meg az oldalpanelt vagy a beállítási oldalt.
- **THEN** Az első képkockán az EggProject téma sötét színmódja látható, majd az első sikeres lekérés után az oldal alkalmazza a csatlakoztatott felhasználó színmódját.

#### Scenario: A megjelenés módosítása a Deskben

- **WHEN** A csatlakoztatott felhasználó a Deskben a Világos, Sötét vagy Rendszer színmódot választja.
- **THEN** A nyitott oldalpanel és beállítási oldal újratöltés nélkül követi a változást.
- **AND** Ha a felhasználó nem állított be színmódot, a bővítmény a rendszer színmódját követi.

#### Scenario: Érvénytelen vagy elavult megjelenítési beállítások

- **WHEN** Az aktuális megjelenítési beállítások nem olvashatók, vagy egy régebbi válasz egy újabb után érkezik meg.
- **THEN** Mindkét oldal megőrzi az aktuális kapcsolathoz tartozó legutóbbi érvényes megjelenítési beállításokat.
