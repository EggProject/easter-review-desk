## ADDED Requirements

### Requirement: Bejelentkezés indítása a Chrome-ból

**SHALL** – Érvényes Desk-cím megadásakor a bővítménynek egyetlen bejelentkezési gombot kell felkínálnia. A Desknek a hozzájárulás kérése előtt hitelesítenie kell a felhasználót.

#### Scenario: Új Chrome-profil

- **WHEN** A felhasználó megadja a Desk címét, és meglévő Desk-munkamenet nélkül elindítja a bejelentkezést.
- **THEN** A Chrome megnyitja a megadott Desk saját bejelentkezési oldalát.
- **AND** Sikeres bejelentkezés után megjelenik a hozzájárulási kérés, és a felhasználónak sem kulcsot, sem kódot nem kell kézzel átmásolnia.

#### Scenario: Meglévő Desk-munkamenet

- **WHEN** A felhasználónak már van érvényes munkamenete az adott Deskben, amikor elindítja a bejelentkezést.
- **THEN** A Desk azonnal a felhasználó hozzájárulását kéri, és nem kér újra jelszót.

### Requirement: Csak a bejelentkezést kezdeményező bővítmény csatlakozhat

**SHALL** – A Desknek külön nyilvános OAuth-klienst és külön erőforrást kell használnia a bővítményhez. A csatlakozáshoz szükséges a felhasználó hozzájárulása, az adott bővítményváltozathoz regisztrált visszahívási cím pontos egyezése és az engedélyezési kód PKCE-vel védett beváltása.

#### Scenario: A Chrome és a Desk együttműködésének ellenőrzése

- **WHEN** A bővítmény telepített és kicsomagolt változata valódi Chrome böngészőben indítja el a bejelentkezést a Better Auth rögzített 1.7.32 verzióját használó Deskbe.
- **THEN** A bővítmény beállításai elfogadják az `identity` engedélyt, és a Manifest V3 szerinti változat is deklarálja azt.
- **AND** Mindkét kiadott jegyzékben a `minimum_chrome_version` értéke `"148"`, a `message_serialization` értéke `"structured_clone"`.
- **AND** A hozzájárulás után mindkét változat pontosan a hozzá regisztrált visszahívási címmel fejezi be a bejelentkezést.

#### Scenario: Csatlakoztatott fiók

- **WHEN** A felhasználó bármelyik változatban jóváhagyja a hozzáférést, és a bejelentkezést kezdeményező bővítmény beváltja a kódot.
- **THEN** A bővítmény megjeleníti a csatlakoztatott Desk-fiókot, és lehetőséget ad a kijelentkezésre.

#### Scenario: Eltérő visszahívási cím vagy hibás igazolás

- **WHEN** A visszahívási cím eltér a regisztrált címtől, a PKCE-igazolás hiányzik, vagy a megadott igazolás hibás.
- **THEN** A Desk nem ad hozzáférést.

### Requirement: Újrapróbálkozás kulcs nélkül

**SHALL** – A bővítménynek magyarul és angolul is ismertetnie kell a sikertelen bejelentkezés okát, és fel kell kínálnia az újrapróbálkozást. A bővítmény nem használhat API-kulcsot hitelesítésre.

#### Scenario: A hozzájárulás megtagadása, megszakítás vagy lejárat

- **WHEN** A felhasználó megtagadja a hozzájárulást, bezárja a bejelentkezési felületet, vagy hagyja lejárni a felhatalmazást.
- **THEN** A bővítmény az aktuális nyelven ismerteti, mi történt, és felkínálja az újbóli bejelentkezést.
- **AND** A sikertelen kísérlet akkor sem biztosít hozzáférést, ha megmaradt egy korábbi kulcs.

### Requirement: Az előző kapcsolat lezárása

**SHALL** – Kijelentkezéskor, illetve a Desk vagy a fiók váltásakor a bővítménynek le kell zárnia a régi eseményfolyamot, abba kell hagynia a korábbi hitelesítő adatok használatát, el kell vetnie a késve érkező válaszokat, és meg kell szüntetnie a munkamenet és a feladat kijelölését. Ugyanazon Desk-fiók aktív bővítménykapcsolatai külön-külön visszavonhatók.

#### Scenario: Kijelentkezés nyitott oldalpanel mellett

- **WHEN** A felhasználó kijelentkezik a bővítményből.
- **THEN** Az oldalpanel törli a célok kijelölését, és az adott kapcsolaton keresztül nem kap több eseményt.
- **AND** A kijelentkezés kezdetétől a korábbi tokennel csak az adott kapcsolatot lezáró `POST /api/extension/sign-out` egyszeri küldése engedélyezett. A kísérlet után a bővítmény azonnal törli a tokent, akkor is, ha a kérés el sem indult. A tokent több kérés nem használhatja. `204` válasz nélkül a bővítmény csak a helyi kijelentkezést jelzi.

#### Scenario: A kijelentkezés hatásának ellenőrzése munkamenetenként

- **WHEN** A felhasználó aktív webes Desk-munkamenet és aktív MCP-kapcsolat mellett kijelentkezik a bővítményből.
- **THEN** A teszt külön rögzíti a bővítmény, a Desk és az MCP bejelentkezési állapotát a kijelentkezés után.
- **AND** A bejelentkezés a Deskben és az MCP-ben továbbra is az eddigi módon működik.

#### Scenario: Két aktív bővítménykapcsolat ugyanabban a fiókban

- **WHEN** A felhasználó ugyanabba a Desk-fiókba két valódi Chrome-profilból jelentkezik be, majd az egyik kapcsolatot visszavonja.
- **THEN** A Desk a visszavont kapcsolatról a további kéréseket elutasítja. A másik kapcsolat továbbra is használható, a fiók mentési beállítása, engedélye, darabszámkorlátja és szerveres piszkozatai változatlanok.

#### Scenario: A kapcsolat lezárása háttérben futó feltöltés közben

- **WHEN** Valódi Chrome-ban a panel bezárása után még zajlik egy feltöltés vagy a háttérfolyamat újrapróbálkozásra vár. A felhasználó kijelentkezik, Desket vagy fiókot vált, vagy a bővítmény értesül a kapcsolat visszavonásáról.
- **THEN** A bővítmény leállítja a régi kapcsolat átviteleit és újrapróbálkozásait. Az új kapcsolat listáján és ikonján nem jelenik meg a régi kapcsolat feltöltése.

#### Scenario: Kapcsolatváltás folyamatban lévő kérés közben

- **WHEN** Egy korábbi kérésre azután érkezik válasz, hogy a felhasználó másik Deskre vagy fiókra váltott.
- **THEN** A válasz nem állíthatja vissza a korábbi választásokat, nem módosíthatja az aktuális fiókot, és nem jeleníthet meg az előző Deskben lévő beküldésre mutató hivatkozást.

#### Scenario: Kapcsolatváltás a szerveres mentés engedélyezése közben

- **WHEN** A bővítmény a külön hozzájárulás eredményét csak kijelentkezés, Desk- vagy fiókváltás után kapja meg.
- **THEN** A régi válasz nem kapcsolja be a mentést, és nem indít piszkozatkérést, még az eredeti fiók újbóli bejelentkezése után sem.

#### Scenario: Kapcsolatváltás a piszkozatok törlése közben

- **WHEN** A felhasználó a törlés megerősítése vagy a szerver válasza előtt kijelentkezik, fiókot vagy Desket vált.
- **THEN** A nyitott kérdés lezárul, és a törlési kapcsoló kikapcsolt állásba tér vissza. A bővítmény az új kapcsolatban nem küldi el a régi törlési kérést, és nem jeleníti meg a korábbi fiók műveletének eredményét.
- **AND** Az eredeti Desk-fiók új jogosult kapcsolatáról egyeztethető a függő művelet állapota. A régi megerősítés nem használható fel. A bejelentkezés önmagában nem kapcsolja vissza a mentést.

### Requirement: A hitelesítő adatok védelme

**SHALL** – A bővítmény és a Desk nem továbbíthat hitelesítő adatokat sem a megjelölt oldalaknak, sem a HTML-tartalmak külön kiszolgálójának. Hitelesítő adatok a naplókba és a képernyőképekre sem kerülhetnek.

#### Scenario: Megjelölt oldal rögzítése és beküldése

- **WHEN** A csatlakoztatott felhasználó megjelöl egy oldalt, és megpróbálja beküldeni.
- **THEN** Sem az oldal, sem a HTML-tartalmak kiszolgálója nem kap hitelesítő adatokat.
- **AND** A képernyőképek és a naplók sem sikeres, sem sikertelen beküldés esetén nem tartalmaznak hitelesítő adatokat.

### Requirement: A mentett Desk-cím és a helyi kulcsok kezelése frissítéskor

**SHALL** – Frissítéskor meg kell őrizni a mentett Desk-címet, és csak a bővítmény eredetenként tárolt, elavult kulcsait kell törölni.

#### Scenario: A mentett cím megőrzése és az elavult helyi kulcsok törlése

- **WHEN** Valódi Chrome-ban az aktuális bővítmény frissítés után olyan beállításokat olvas be, amelyek mentett Desk-címet és több Desk-eredethez tartozó elavult bővítménykulcsot tartalmaznak.
- **THEN** A felhasználó a mentett Desk-címen a cím újbóli megadása nélkül indíthatja el a bejelentkezést. A bővítmény minden saját elavult kulcsát törli, és egyiket sem küldi el.
- **AND** A többi kliens kulcsai érintetlenek maradnak. A Desk és az MCP bejelentkezése továbbra is működik.

#### Scenario: Bejelentkezés, célbetöltés és beküldés az aktuális Desken

- **WHEN** A felhasználó valódi Chrome-ban az aktuális bővítménnyel az aktuális Desken indítja el a bejelentkezést.
- **THEN** A felhasználó kulcs nélkül bejelentkezik, betölti az engedélyezett célokat és sikeresen beküldi a jelöléseket.
