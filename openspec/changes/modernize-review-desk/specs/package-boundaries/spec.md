## ADDED Requirements

### Requirement: A feladatkörök szétválasztása mind a kilenc munkaterületen

**SHALL** – A Desk web, extension, server, deploy, contract, mark-engine, test-kit, theme és i18n munkaterületeit feladatkörök szerint kell felosztani. Az alkalmazások feladata kizárólag a csomagok összekapcsolása lehet. Minden csomagnak egyetlen feladatkört kell ellátnia. Saját csomagleíróval, nyilvános importálási útvonallal és célzott tesztekkel kell rendelkeznie, és meg kell nevezni, mely kódrészek használják.

#### Scenario: Az eredeti munkaterületek teljes körű áttekintése

- **WHEN** A felosztás befejeződik.
- **THEN** A felülvizsgálók az eredeti kilenc munkaterület minden feladatkörénél azonosítani tudják az érte felelős csomagot, annak nyilvános importálási útvonalait, a csomagot használó kódrészeket és a teszteket.

#### Scenario: Egy üzleti szabály nyomon követése

- **WHEN** A felülvizsgáló utánajár, hol érvényesül az a szabály, amely meghatározza, ki küldhet be tartalmat egy adott célhoz.
- **THEN** Egyetlen csomag felel a szabályért, és a saját nyilvános felületén keresztül teszteli azt.
- **AND** A szerver összekapcsolja ezt a csomagot a függőségeivel.

#### Scenario: A tus kliens hálózati megvalósítása

- **WHEN** A Manifest V3 háttérfolyamata valódi Chrome-ban piszkozatképet tölt fel, majd megszakítás után folytatja az átvitelt.
- **THEN** A `tus-js-client` a külön csomag nyilvános `httpStack` megvalósításán át használja az Effectet és a Fetch API-t. A hálózati próba igazolja, hogy a kérések sütik nélkül jutnak el a Deskhez, és átirányításkor nem indul kérés a célcímre.

#### Scenario: Hiányos leválasztás

- **WHEN** Egy csomagnál nem derül ki, melyik kódrész használja, nincs hozzá célzott teszt, vagy egy üzleti szabály az alkalmazásban maradt.
- **THEN** A felülvizsgálók elutasítják a leválasztást.

### Requirement: A függőségi irányok betartatása

**SHALL** – Más kódrészek kizárólag a csomagok nyilvános felületeit használhatják. A függőségi gráfban nem lehet kör. Csomag nem függhet alkalmazástól, az alkalmazások nem importálhatják egymás forráskódját, és az éles kód nem függhet tesztkódtól.

#### Scenario: A lefordított kliens kiszolgálása

- **WHEN** A szerver kiszolgálja a webalkalmazást és annak PWA-erőforrásait.
- **THEN** A szerver a buildből kapja meg a kész fájlokat.
- **AND** A szerver sem futáskor, sem fejlesztéskor nem függ a webalkalmazástól.

#### Scenario: Tiltott függőségek felismerése

- **WHEN** Egy csomag alkalmazást importál, egy kódrész egy csomag nem nyilvános modulját importálja, a bővítmény a webalkalmazás forráskódját importálja, az éles kód teszteléshez előkészített adatot vagy kódot importál, vagy egy függőség kört zár be.
- **THEN** Az ellenőrzés elutasítja a szabályt sértő függőséget.

### Requirement: A felhasználói felület minden komponense kapjon saját csomagot

**SHALL** – A felhasználói felület minden komponensét külön csomagba kell helyezni. A webalkalmazásnak és a bővítménynek minden közös vezérlőelemhez ugyanazt a megvalósítást kell használnia. A Chrome-integrációt a közös vezérlőelemeken kívül kell tartani.

#### Scenario: Közös gomb használata párbeszédablakban

- **WHEN** Mindkét kliens egy gombot tartalmazó párbeszédablakot jelenít meg.
- **THEN** Mindkét kliens ugyanazt a két csomagot használja, az egyiket a párbeszédablakhoz, a másikat a gombhoz.
- **AND** A bővítmény nem függ a webalkalmazástól.
- **AND** A további komponensek áthelyezése előtt valódi Chrome-ban futó tesztek ellenőrzik a közös vezérlőelemet mindkét kliensben.

#### Scenario: Közös vezérlőelem fordítása

- **WHEN** Mindkét kliens magyarul és angolul is megjeleníti a vezérlőelemet.
- **THEN** A fordításokat kezelő futtatókörnyezet a mellékelt fordítási katalógusokat használja a React és a hozzá tartozó illesztőrétegek nélkül.

#### Scenario: Megkettőzött vagy egy csomagba vont komponensek

- **WHEN** Az egyik kliens saját másolatot tart fenn egy közös vezérlőelemből, vagy egyetlen csomag felel a párbeszédablakért és a gombért is.
- **THEN** A felülvizsgálók elutasítják a komponensek felosztását.

### Requirement: A csomagok felismerése és telepíthetősége az áthelyezés után

**SHALL** – A Deskben minden új munkaterületet a saját, pontosan megadott, egyszintű elérési útjával kell felsorolni. Minden csomagnak deklarálnia kell a függőségeit és a [Turbo-feladatok](../affected-verification/spec.md) bemeneteit, kimeneteit és függőségeit. Az áthelyezett bemeneteket a függőségek telepítésekor, a tesztek felderítésekor, linteléskor, a témák és a fordítások ellenőrzésekor, valamint a kód fordításakor és az alkalmazás telepítésekor is fel kell ismerni.

#### Scenario: Leválasztott csomag telepítése

- **WHEN** Az első közös vezérlőelem készen áll az ellenőrzésre.
- **THEN** A GitHub Actions ellenőrzései megtalálják a forráskódját, a tesztjeit, valamint a hozzá tartozó stílus- és fordítási fájlokat.
- **AND** A többi vezérlőelem áthelyezése előtt Linuxon amd64 és arm64 architektúrán is sikerül a zárolási fájlban rögzített függőségek telepítése a fájl módosítása nélkül, és elkészül a csomag a futáshoz szükséges összes fájllal és mindkét nyelv fordítási katalógusával.

#### Scenario: A telepítésből hiányzó csomag

- **WHEN** Egy csomag helyben feloldható, de a telepítéshez készült konténerképből hiányzik a futáshoz szükséges egyik fájl.
- **THEN** Az ellenőrzés az adott architektúrán sikertelen.
