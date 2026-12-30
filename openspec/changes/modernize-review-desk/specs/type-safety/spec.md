## ADDED Requirements

### Requirement: Az ellenőrzések csak a Desk kódjára terjedjenek ki

**SHALL** – A Deskben a TypeScript szigorú módját kell használni az `exactOptionalPropertyTypes` beállítás bekapcsolásával. A szigorú lint- és minőségellenőrzéseknek ki kell terjedniük a Desk teljes kódjára az alkalmazásokban, a csomagokban, a szkriptekben és a CI-ben, beleértve a felhasználói felület komponenseit és a Hyper-integrációt is. Magát a Hypert és minden más külső programkönyvtárat akkor is ki kell hagyni ezekből az ellenőrzésekből, ha forráskódként kerülnek a projektbe.

#### Scenario: Az integráció és a programkönyvtár együttes terjesztése

- **WHEN** A Desk egyik adapterében és egy, a kódtárban tárolt külső programkönyvtárban is tiltott típusállítás szerepel.
- **THEN** Az ellenőrzések az adapterben hibát jeleznek.
- **AND** A programkönyvtár kimarad a lint- és minőségellenőrzésekből, és a forráskódja változatlan marad.

#### Scenario: Korábbi kivétel egy felületi komponensnél

- **WHEN** A Desk egyik komponense olyan típusállítást használ, amelyre korábban fájlszintű kivétel vonatkozott.
- **THEN** A lintelés elutasítja a típusállítást.

### Requirement: A típusállítások tiltása

**SHALL** – A Desk kódjában tilos a típusállítás, beleértve a kettős típusállítást is. Literáloknál engedélyezni kell az `as const` használatát. A típusmegjelöléssel ellátott deklarációkat és a `satisfies` használatát is engedélyezni kell.

#### Scenario: Ismert értékek

- **WHEN** Egy literálnál az `as const` szerepel, vagy egy érték megfelel a deklarált típusának vagy a `satisfies` feltételének.
- **THEN** A típusállításokat vizsgáló ellenőrzés elfogadja az adott kifejezést.

#### Scenario: Tiltott szintaxis

- **WHEN** A szándékosan hibás tesztpéldák egyike a `value as T`, egy másik a `<T>value`, egy harmadik pedig a `value as unknown as T` alakot használja.
- **THEN** Az ellenőrzés mindegyik példát kifejezetten a tiltott típusállítás miatt utasítja el.

### Requirement: A külső bemenetek ellenőrzése felhasználás előtt

**SHALL** – A Desknek minden külső bemenetet `unknown` típusúként kell kezelnie, amíg egy séma vagy típusőr nem igazolja az érvényességét. Minden csomagnak exportálnia kell a típusőreit, és azokat a csomagon belül közösen kell használni. Minden típusőrnek olyan TypeScript-típuspredikátumot kell használnia, amely az ellenőrzött típusra szűkíti a bemenet típusát.

#### Scenario: Érvényes külső érték

- **WHEN** Egy séma vagy közös típusőr elfogad egy már beolvasott és értelmezett kérést, üzenetet vagy fájlt.
- **THEN** A bemenetet felhasználó kód a deklarált típusuknak megfelelően olvashatja az ellenőrzött mezőket.

#### Scenario: Ismeretlen típus szűkítése

- **WHEN** A hívó egy `unknown` típusú értéket ellenőriz egy olyan típusőrrel, amelynek predikátuma `value is LanguageMessage`.
- **THEN** A TypeScript a sikeres ellenőrzéshez tartozó ágban típusállítás nélkül engedélyezi a hívónak a `value.language` mező olvasását.
- **AND** Ha a predikátum helyére egyszerű `boolean` visszatérési típus kerül, a típusellenőrzés hibát jelez a mező olvasásakor.

#### Scenario: Hibás szerkezetű üzenet

- **WHEN** Egy beérkező üzenetből hiányzik egy kötelező mező, vagy valamelyik érték típusa hibás.
- **THEN** Az ellenőrzés elutasítja az üzenetet, mielőtt az alkalmazás logikája felhasználná a mezőit.

### Requirement: Minden típusőr eredményének kifejezett ellenőrzése

**SHALL** – Az egységteszteknek minden típusőrt meg kell hívniuk, és kifejezetten ellenőrizniük kell, hogy a visszatérési érték minden elfogadott adatszerkezet esetén `true`, minden egyes megsértett feltétel esetén pedig `false`. A minőségellenőrzéseknek el kell utasítaniuk azokat a teszteket, amelyek meghívják a típusőrt, de nem ellenőrzik az eredményét.

#### Scenario: Objektumot fogadó típusőr önálló egységtesztje

- **WHEN** Az egységteszt egy példaként választott, `language` mezőt tartalmazó üzenetobjektum típusőrét hívja meg. A példa a típusőr tesztelését szemlélteti, a nyelvlekérő HTTP-végpont válaszát külön vizsgáljuk.
- **THEN** Külön tesztesetek ellenőrzik, hogy a visszatérési érték `true` a `{"language":"hu"}` és a `{"language":"en"}` bemenetre is.
- **AND** Külön tesztesetek ellenőrzik, hogy a visszatérési érték `false` hiányzó mező, hibás mezőtípus, nem támogatott nyelvkód, primitív bemenet, `null` és `undefined` esetén.

#### Scenario: A teszt figyelmen kívül hagyja az eredményt

- **WHEN** Egy szándékosan hibás tesztpélda meghív egy típusőrt, de nem ellenőrzi a visszatérési értékét.
- **THEN** A minőségellenőrzés jelzi, hogy a teszt nem vizsgálta a visszatérési értéket.

### Requirement: A szolgáltatások feladatkörének egyértelmű meghatározása

**SHALL** – A Desk tervezésekor szigorúan követni kell az objektumorientált tervezés elveit. Minden TypeScript-fájlnak pontosan egy feladatkört kell ellátnia. A felülvizsgálat során minden esetben meg kell indokolni a deklarációk csoportosítását. Az Effect szolgáltatásainak deklarálniuk kell a műveleteiket és a hibáik típusát, a megvalósításokat pedig rétegeken keresztül kell biztosítani. Ahol lehetséges, a tesztekben kötelező a külső függőségeket helyettesíteni. Az Effect szolgáltatásait tesztréteg adja. A böngésző, a Node és a külső könyvtárak API-jaihoz a saját teszteszközüket vagy Vitest-mockot kell használni.

#### Scenario: Szolgáltatás helyettesítése tesztben

- **WHEN** Egy teszt külön tesztrétegen keresztül adja meg az adattárolás megvalósítását.
- **THEN** A szolgáltatást használó kód változatlanul kezeli a deklarált eredményeket és hibákat anélkül, hogy valódi adatbázis-szerverhez kapcsolódna.

#### Scenario: Külső API helyettesítése

- **WHEN** A teszt egy külső API sikeres válaszát vagy hibáját szimulálja.
- **THEN** A teszt a helyettesítőt hívja. Sikertelen teszt után is helyreállítja az eredeti működést, így a következő teszt eredménye független a futtatási sorrendtől.

#### Scenario: Össze nem tartozó deklarációk

- **WHEN** Egy fájl egymástól független feladatköröket egyesít, vagy a felülvizsgálat nem indokolja meg a deklarációk csoportosítását.
- **THEN** A felülvizsgálók elutasítják a fájlt.

### Requirement: A típusok közötti lényeges kapcsolatok megőrzése

**SHALL** – A generikus interfészeknek olyan kapcsolatot kell kifejezniük a típusok között, amelyre az interfészt használó kódnak szüksége van. A generikus segédfüggvényeknek minden műveletük során meg kell őrizniük ezt a kapcsolatot.

#### Scenario: Típussal ellátott rekord tárolása és visszaolvasása

- **WHEN** A hívó generikus interfészen keresztül tárol és olvas vissza rekordokat.
- **THEN** A visszaolvasott rekord megőrzi a deklarált rekordtípust.
- **AND** A típusellenőrzés elutasítja az ezzel össze nem egyeztethető rekordot.

#### Scenario: Indokolatlan absztrakció

- **WHEN** Egy típusparaméter nem fejez ki szükséges kapcsolatot, vagy egy segédfüggvényben az `any` használata miatt elvész ez a kapcsolat.
- **THEN** A felülvizsgálók elutasítják az absztrakciót.
