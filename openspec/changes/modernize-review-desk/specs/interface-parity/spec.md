## ADDED Requirements

### Requirement: A jóváhagyott megjelenés megőrzése mindkét kliensben

**SHALL** – A webalkalmazásnak, a telepített Desknek és a Chrome-bővítménynek meg kell őriznie a v0.61.0 jóváhagyott EggProject-megjelenését a világos és a sötét színmód, valamint a magyar és az angol nyelv mind a négy kombinációjában. A témaválasztót minden felületről el kell távolítani. A bővítményben a kulcsok kezelésére szolgáló korábbi vezérlők helyébe a jóváhagyott bejelentkezési folyamat lép.

#### Scenario: Az első megjelenítés és a betöltött képernyők összehasonlítása

- **WHEN** Valódi Chrome-ban mind a négy kombinációval megnyílik a webes és a telepített Desk, a bővítmény beállítási oldala és az oldalpanel. A próba ellenőrzi az indulást mentett beállításokkal, üres témagyorsítótárral és a korábban tárolt `klasszikus` kliensértékkel is. A bővítmény mindkét oldalát üres gyorsítótárral is megnyitja.
- **THEN** Minden felületen az első képkockától az EggProject látható. A webes és a telepített Desk megőrzi a mentett színmódot és nyelvet. Az induláskor elérhető beállítások azonnal érvényesülnek.
- **AND** A bővítmény az aktuális kapcsolathoz mentett színmóddal és nyelvvel indul. Üres gyorsítótárral az első képkockán sötét módban, magyarul jelenik meg. A fiók színmódját és nyelvét egymástól függetlenül, az adott beállítás első sikeres lekérésekor veszi át. Ha a fiókhoz nincs mentett színmód, a rendszer színmódját követi.
- **AND** A témaválasztó egyik felületen sem jelenik meg, nem szerepel az akadálymentességi fában és a Tab billentyűvel sem érhető el.
- **AND** A logó, az indítóképernyő, az elrendezés, a vezérlők és a lefordított szövegek minden előfordulásuknál megfelelnek a jóváhagyott mintáknak.

#### Scenario: A böngészős ellenőrzés bizonyítékainak vizsgálata

- **WHEN** Bármelyik kliens megjelenése vagy működése megváltozik.
- **THEN** A pontos forráskódverzióhoz kötött képernyőképek személyes adatok nélkül mutatják be mind a négy kombinációt és a hibaállapotokat.
- **AND** A Playwright jelentése megadja, mely felhasználói műveleteket próbálták ki valódi Chrome böngészőben.

#### Scenario: A Piszkozatok szakasz helye és feliratai

- **WHEN** A bejelentkezett felhasználó valódi Chrome-ban magyarul és angolul is megnyitja a bővítmény Beállítások oldalát.
- **THEN** A bejelentkezett fiók alatt külön szakasz jelenik meg, magyarul „Piszkozatok”, angolul „Drafts” címmel. Itt látható a szerveres mentés és az egyszeri törlés kapcsolója, valamint a képes jelölések piszkozatonkénti számát szabályozó mező az adott nyelven.
- **AND** A szakasz megjelenítése nem ad mentési engedélyt és nem indít törlést.

#### Scenario: Az első megnyitáskor látható hivatkozás a mentési kapcsolóhoz

- **WHEN** A felhasználó valódi Chrome-ban kikapcsolt mentés mellett először nyitja meg az oldalpanelt. A Tab billentyűvel a figyelmeztetés hivatkozására lép, majd megnyomja az Entert.
- **THEN** A hivatkozás szövegéből magyarul és angolul is kiderül, hogy a szerveres piszkozatmentés beállításához vezet. A beállítási oldalon közvetlenül a kikapcsolt mentési kapcsoló kap látható fókuszt akkor is, ha az oldal már nyitva volt.
- **AND** Sem a panel megnyitása, sem a hivatkozás követése nem indít engedélykérést, piszkozatlekérést, mentést vagy beküldést. A bővítmény sem piszkozatot, sem a megjelölt oldal címét nem továbbítja.

#### Scenario: A szerveres mentés kapcsolója billentyűzettel

- **WHEN** A felhasználó valódi Chrome-ban mind a négy kombinációban Tab billentyűvel a kapcsolóra lép, majd a szóközzel kezdeményezi a bekapcsolást.
- **THEN** A fókusz látható, és a kapcsoló neve és állapota a kisegítő technológiák számára is elérhető. A kapcsoló neve magyarul „Piszkozatok mentése a szerveren”, angolul „Save drafts on the server”.
- **AND** A hozzájárulás elfogadása vagy elutasítása után a fókusz a kapcsolóra tér vissza. A jelzett állapot megfelel a döntésnek.

#### Scenario: Az azonnali törlés elutasítása kikapcsoláskor

- **WHEN** A felhasználó szóközzel kikapcsolja a mentést, majd az Escape billentyűvel bezárja a törlésről szóló kérdést.
- **THEN** A fókusz a kikapcsolt mentési kapcsolóra tér vissza. A felület jelzi, ha még vár a szerver visszaigazolására. A visszaigazolás után megjelenik a 48 órás megőrzés határideje. Azonnali törlés nem indul.

#### Scenario: A külön törlési kapcsoló billentyűzettel

- **WHEN** A felhasználó valódi Chrome-ban mind a négy kombinációban, bekapcsolt és kikapcsolt mentés mellett is Tab billentyűvel a törlési kapcsolóra lép, majd megnyomja a szóközt.
- **THEN** A kapcsoló neve mindkét állásban magyarul „Szerveres piszkozatok törlése”, angolul „Delete server drafts”. Állapota és az egyszeri törlés magyarázata képernyőolvasóval is elérhető. A megerősítő ablakban először a megszakítás kap fókuszt.
- **AND** Megerősítés vagy megszakítás után a fókusz a kikapcsolt törlési kapcsolóra tér vissza. A mentési kapcsoló állása változatlan. A függő, sikeres vagy sikertelen törlés külön jelzése képernyőolvasóval is elérhető.

### Requirement: A feltöltések követése és kezelése

**SHALL** – Az oldalpanelnek a [háttérfolyamat](../tab-drafts/spec.md) aktuális feltöltéseit tételenként kell megjelenítenie és újranyitáskor frissítenie. Az ikon jelvényének zárt panel mellett is követnie kell az átvitelt. A listát, a műveleteket és a jelvényt valódi Chrome-ban kell ellenőrizni.

#### Scenario: Aktív és várakozó feltöltések

- **WHEN** Valódi Chrome-ban egy kép átvitele folyamatban van, két másik kép helyfoglalásra vár.
- **THEN** A jelvény az aktív és várakozó feltöltések összegét, azaz 3-at mutat. A listában minden tételhez tartozik előnézet, azonosító, állapot, százalékos készültség, valamint az átvett és az összes bájt száma.
- **AND** A várakozó képeknél az átvett bájtok száma nulla. Az aktív kép előrehaladása a szerver által igazolt bájtszámot követi.

#### Scenario: Automatikus és kézi újrapróbálkozás

- **WHEN** Valódi Chrome-ban egy feltöltés átmeneti hibába ütközik. A próba a beállított számú automatikus próbálkozás kimerüléséig követi a listát és a jelvényt.
- **THEN** A listában látható a hiba és minden ütemezett újrapróbálkozás előtt a következő próbálkozás sorszáma és időpontja. A várakozás növekszik. Az újrapróbálkozást `↻`, a felhasználó beavatkozását igénylő állapotot `!` jelzi az ikonon.
- **AND** A felhasználó az érvényes feltöltést a listából kézzel újrapróbálhatja. Ugyanaz a tétel a szerver által igazolt pozícióból folytatódik.

#### Scenario: Megszakítás, eltávolítás és lejárat

- **WHEN** Valódi Chrome-ban a felhasználó megszakít egy aktív feltöltést, egy másik tételt eltávolít a sorból, egy harmadik feltöltés pedig lejár.
- **THEN** A szerver törli az érintett részadatokat és sorbejegyzéseket, felszabadítja a foglalásokat. Az előző mentés megmarad. Egyik átvitel sem indul újra magától.
- **AND** A felület jelzi a lejáratot, és a felhasználó új feltöltést indíthat. Amint nincs függő feltöltés, a jelvény üres.

#### Scenario: A panel bezárása és újranyitása

- **WHEN** Valódi Chrome-ban a felhasználó a teljes átadás után bezárja a panelt, majd az átvitel előrehaladása után újranyitja.
- **THEN** A szerkesztés és a jelölési réteg megszűnik. A működő háttérfolyamat folytatja a feltöltést. Újranyitáskor a lista az aktuális állapotot mutatja, és nem indít új feltöltést.
- **AND** Külön próbában a háttérfolyamat leállásakor elveszett átvitelt a panel nem mutatja aktívnak vagy sikeresnek. A szerkesztőbe csak szerverről igazolt, visszaállítható munka kerülhet.

### Requirement: A jóváhagyott nyelvválasztó megőrzése

**SHALL** – A Desk oldalsávjában meg kell őrizni a nyelvválasztó jóváhagyott zárt és nyitott állapotát. Az EggProject világos színmódjára a D-0131, sötét színmódjára a D-0132 döntés vonatkozik.

#### Scenario: A nyelvválasztó megnyitása és nyelvváltás

- **WHEN** A felhasználó a felület bármelyik nyelvén megnyitja a nyelvválasztót.
- **THEN** A listában először a Magyar, majd az English lehetőség jelenik meg, és a nyelvválasztó jelzi az aktív nyelvet.
- **AND** A kiválasztás után a bezárt nyelvválasztó a választott nyelv nevét az adott nyelv helyesírása szerint mutatja.

### Requirement: A beállítások azonnali érvényesítése

**SHALL** – A Deskben meg kell őrizni a Világos, Sötét és Rendszer színmódot, valamint a nyelvválasztást. A színmódot és a nyelvet szinkronizálni kell a nyitott Desk-fülek, a telepített Desk és a csatlakoztatott felhasználó bővítményének oldalai között. A beállítások módosításakor meg kell őrizni a folyamatban lévő munkát és a tétel eredeti tartalmát.

#### Scenario: A beállítások módosítása egy tétel elbírálása közben

- **WHEN** A felhasználó egy másik böngészőfülön megnyitott Deskben színmódot vagy nyelvet vált.
- **THEN** Minden nyitott nézet újratöltés nélkül frissül, beleértve a beállítási oldalt és az oldalpanelt is.
- **AND** Az aktív tétel, a jelölések, az űrlapmezők értékei és a kijelölések változatlanok maradnak.

#### Scenario: A rendszer színmódjának követése

- **WHEN** A négy képernyőképes esettől külön, valódi Chrome-ban a rendszer világosról sötét színmódra, majd visszavált.
- **THEN** A rendszer színmódját követő kliensek átveszik a változást, a kézzel kiválasztott világos vagy sötét színmód pedig érvényben marad.

#### Scenario: A nyitott vezérlők fordítása

- **WHEN** A nyelv megváltozik, miközben párbeszédablak, videólejátszó, parancspaletta vagy értesítés látható.
- **THEN** A feliratok a helyükön frissülnek, a felhasználó által írt szöveg pedig változatlan marad.

#### Scenario: A beállítás mentése sikertelen

- **WHEN** A Desk elutasít egy nyelvváltást.
- **THEN** A nyelvválasztó és az oldal visszaáll az előző nyelvre, és ezen a nyelven jelenít meg hibaüzenetet anélkül, hogy felfedné a szerver válaszát.

### Requirement: A billentyűzetes vezérlés és a fókuszkezelés megőrzése

**SHALL** – A témaválasztó eltávolítása után mindkét kliensben meg kell őrizni a többi vezérlő meglévő billentyűzetes vezérlését és fókuszsorrendjét, beleértve a közösen használt párbeszédablakok fókuszkezelését is.

#### Scenario: Navigálás párbeszédablakban billentyűzettel

- **WHEN** A felhasználó bármelyik kliensben megnyit egy párbeszédablakot.
- **THEN** A fókusz a párbeszédablakba kerül, a Tab és a Shift+Tab billentyűkkel pedig körbe lehet lépkedni a vezérlőin.
- **AND** Nyelvváltáskor megmarad a beírt érték.
- **AND** Az Escape bezárja a párbeszédablakot, és a fókusz visszakerül az ablakot megnyitó vezérlőre.

### Requirement: Az elbírálás és a beküldés munkafolyamatainak megőrzése

**SHALL** – A Desknek meg kell őriznie a várólistát, a képek összehasonlítását, a változatok és a képsorozatok kezelését, a HTML-, szöveg- és videómegjelenítőket, a jelölést, a döntéshozatalt, az előzményeket és a beküldési munkafolyamatokat.

#### Scenario: Változatok összehasonlítása

- **WHEN** A felhasználó a várólistáról megnyitott változatokat összehasonlítja, kiválaszt egy lehetőséget, majd megerősíti a döntését.
- **THEN** A mentett döntés azonosítja a kiválasztott lehetőséget és a hozzá tartozó kört.

#### Scenario: Képsorozat lezárása

- **WHEN** A felhasználó minden képhez rögzíti az eredményt, majd lezárja a képsorozatot.
- **THEN** A döntési előzmények képenként mutatják a rögzített eredményt és a hozzá tartozó jelöléseket.

#### Scenario: Minden anyagtípus elbírálása

- **WHEN** A felhasználó megjelöl egy képterületet, egy HTML-oldal elemét vagy területét, egy szövegrészletet vagy egy időpontot a videóban, majd rögzíti a döntését.
- **THEN** A döntési előzményekből a megfelelő kör nyílik meg, és minden jelölés az eredetileg megjelölt részhez kapcsolódik.
- **AND** A videólejátszó az oldal mindkét színmódjában megőrzi a sötét megjelenését és a lejátszás vezérlőit.

#### Scenario: Beküldés ellenőrzése

- **WHEN** A felhasználó a Deskben megnyit egy olyan anyagot, amelyet a bővítményből sikeresen beküldött.
- **THEN** A beküldött képek, jelölések, megjegyzések és a kiválasztott célok megegyeznek az oldalpanelről elküldöttekkel.

### Requirement: A felhasználói felület technológiáinak teljes cseréje

**SHALL** – A kiadott kliensekben mindenütt az Effect UI-t és a témaváltást támogató CSS-t kell használni. A kliensek csomagjaiból, a fordításokat a felülethez kapcsoló kódból és a kész buildekből is el kell távolítani a felület elavult kódját, a Reactet, a shadcn-t és a hozzájuk tartozó bővítményeket.

#### Scenario: A két kliens végleges buildjének ellenőrzése

- **WHEN** Az utolsó képernyő átállítása után ellenőrzik a webalkalmazás és a bővítmény buildjét.
- **THEN** Mindkét kliens minden képernyőt az Effect UI-val jelenít meg. Egyik kliensnek sincs szüksége a korábbi megjelenítőre, komponenskönyvtárra vagy a buildhez korábban használt bővítményekre.
- **AND** A kiadás témajegyzékében és mindkét kliens kész csomagjában kizárólag az `eggproject` téma található.

#### Scenario: A belső témaváltás ellenőrzése választó nélkül

- **WHEN** Egy elkülönített böngészős teszt ideiglenesen regisztrál egy második teszttémát, a belső témaváltással alkalmazza, majd visszavált az EggProjectre.
- **THEN** A megjelenített vezérlők mindkét váltáskor átveszik az aktív téma stílusait. Ehhez nem kell módosítani a komponenseket vagy témaválasztót megjeleníteni. A teszttéma csak az elkülönített tesztben érhető el.
