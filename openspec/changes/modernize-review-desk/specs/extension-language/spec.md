## ADDED Requirements

### Requirement: A nyelvi beállítás szinkronizálásának ismertetése és korlátozása

**SHALL** – A Desknek a hozzájárulás előtt ismertetnie kell a felületi nyelv automatikus követését. Az első és minden későbbi `GET /api/extension/language` kérésnél együtt kell ellenőriznie a három alapengedélyt és az azonos klienshez, erőforráshoz és fiókhoz kötött, a nyelvkövetést is ismertető hozzájárulást. A sikeres válasz médiatípusa `application/json`, törzse egyetlen JSON-sztring: magyarul `"hu"`, angolul `"en"`. A képszámkorlát módosítására szóló célzott jog a nyelv lekéréséhez nem szükséges, és egyik feltételt sem pótolja. A nyelvkövetéshez nem jár külön OAuth-jogosultság vagy általános hozzáférés a `/api/preferences` végponthoz.

#### Scenario: Tájékoztatás a hozzájárulás előtt

- **WHEN** A Desk megjeleníti a bejelentkezéshez kért három alapengedélyt.
- **THEN** A Desk tájékoztatja a felhasználót, hogy a beállítási oldal és az oldalpanel a Deskben beállított nyelvet követi.

#### Scenario: A hozzáférési szabály és a tájékoztató ellenőrzése

- **WHEN** A megvalósítás előtt felülvizsgálják a hozzáférési szabályt és a hozzájárulási tájékoztatót.
- **THEN** A szabály az első lekéréshez és minden frissítéshez ugyanazt a három alapengedélyt és a nyelvkövetésre is kiterjedő hozzájárulást követeli meg.
- **AND** A felülvizsgálat során el kell utasítani minden olyan tervet, amely külön jelzés nélkül bővíti valamelyik jóváhagyott engedély hatókörét.

#### Scenario: Hiányos vagy idegen felhatalmazás

- **WHEN** Az első vagy egy későbbi lekéréskor a három alapengedély közül bármelyik hiányzik, a hozzájárulás hiányzik, korábbi, nyelvkövetést nem említő tájékoztatóra vonatkozik, vagy másik klienshez, erőforráshoz vagy fiókhoz tartozik.
- **THEN** A Desk mindegyik esetben megtagadja a nyelvkód kiadását, akkor is, ha a képszámkorlát módosítására van jogosultság. Az eseményfolyam sem közli a nyelvkódot.

#### Scenario: Csak a téma olvasása engedélyezett

- **WHEN** A bővítmény csak a felhasználó témájának olvasására kapott engedélyt.
- **THEN** A Desk nem adja ki a nyelvkódot.

#### Scenario: Engedélyezett nyelvlekérés

- **WHEN** A bővítmény valódi Chrome-ban mindhárom alapengedéllyel és a megfelelő hozzájárulással, a képszámkorlát módosítására szóló jog nélkül induláskor, majd nyelvváltás után is lekéri a felületi nyelvet.
- **THEN** A próba a sikeres válasz `Content-Type` fejlécében `application/json` médiatípust ellenőriz. A nyers választörzs magyar nyelvnél `"hu"`, angolnál `"en"` az idézőjelekkel együtt. A dekódolt érték mindkét esetben sztring. A bővítmény a többi beállítást ezen az útvonalon nem érheti el.

### Requirement: A Desk nyelvének követése mindkét oldalon

**SHALL** – A beállítási oldalnak és az oldalpanelnek az aktuális kapcsolathoz legutóbb mentett nyelven kell elindulnia. Mentett nyelv hiányában az alapértelmezett nyelv a magyar. Mindkét oldalnak automatikusan követnie kell a csatlakoztatott felhasználó aktuális nyelvi beállítását a Deskben.

#### Scenario: Első megjelenítés

- **WHEN** A bővítmény valamelyik oldala még azelőtt megnyílik, hogy az aktuális nyelvi beállítás elérhetővé válna.
- **THEN** A feliratok az adott kapcsolathoz mentett nyelven jelennek meg, ennek hiányában magyarul.

#### Scenario: Egy oldal megnyitása vagy újbóli megnyitása

- **WHEN** A bővítmény valamelyik oldala megnyílik, és az első megjelenítés nyelve eltér a Desk nyelvétől.
- **THEN** Az oldal azonnal átvált a csatlakoztatott felhasználó aktuális nyelvére, amint a beállítás elérhetővé válik.

#### Scenario: Váltás az angol és a magyar nyelv között

- **WHEN** A felhasználó nyelvet vált a Deskben, miközben a bővítmény mindkét oldala nyitva van.
- **THEN** A feliratok, a címek, a dokumentum nyelve és a látható hibaüzenetek mindkét oldalon újratöltés nélkül frissülnek.
- **AND** Az aktív böngészőfül, a megadott beállítások, a piszkozatok, a kiválasztott célok és a megjelölt oldal nyelve változatlanok maradnak.

#### Scenario: Nyelvváltás a törlés megerősítése előtt

- **WHEN** A felhasználó a mentés kikapcsolásakor vagy a külön törlési kapcsoló használatakor nyitott kérdés mellett nyelvet vált.
- **THEN** Mindkét kapcsoló felirata, a kérdés és a válaszlehetőségek azonnal az új nyelven jelennek meg. A fókusz a helyén marad. A kérdés nyitva marad, és nem indul törlés.

#### Scenario: Nyelvváltás megőrzés vagy függőben lévő törlés alatt

- **WHEN** A felhasználó nyelvet vált a 48 órás megőrzés közben vagy a kért törlés visszaigazolása előtt.
- **THEN** A megőrzési határidő vagy a függő művelet jelzése az új nyelven jelenik meg. A határidő, a kapcsolók állása és a művelet állapota változatlan.

#### Scenario: Késve érkező nyelvi frissítés

- **WHEN** Fiókváltás után érkezik meg az előző fiók nyelvi beállításának frissítése.
- **THEN** A bővítmény egyik oldala sem alkalmazza a frissítést.
