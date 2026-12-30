## ADDED Requirements

### Requirement: A Desk telepítése a meglévő ikonnal

**SHALL** – Valódi Chrome böngészőben lehetővé kell tenni a Desk telepítését progresszív webalkalmazásként a Desk saját biztonságos eredetéről. A jegyzékfájlban meg kell adni az alkalmazás nevét, kezdő URL-jét, hatókörét, az önálló megjelenítési módot és a Desk meglévő ikonjából készített 192 × 192 és 512 × 512 képpontos ikonokat.

#### Scenario: Telepítés új Chrome-profilból

- **WHEN** A felhasználó HTTPS-kapcsolaton keresztül telepíti a Desket.
- **THEN** A Chrome Review Desk néven azonosítja az alkalmazást, és a jegyzékfájlban megadott mindkét ikoncímen az eredeti grafika érhető el a feltüntetett méretben.
- **AND** Ha a felhasználó az ikonjáról indítja el a telepített alkalmazást, a Desk beállított kezdő URL-je önálló ablakban nyílik meg.

### Requirement: A közvetlen hivatkozások és a hozzáférés-ellenőrzés megőrzése

**SHALL** – A telepített Desknek a hitelesítésre és a tételek elérésére ugyanazokat a szabályokat kell alkalmaznia, mint a webalkalmazásnak. Ez a közvetlen hivatkozások megnyitására is vonatkozik.

#### Scenario: Adott tétel megnyitása

- **WHEN** A bejelentkezett felhasználó a telepített Deskben megnyit egy számára elérhető tételre mutató közvetlen hivatkozást.
- **THEN** Az ablakban a hivatkozással azonosított tétel jelenik meg.

#### Scenario: Védett hivatkozás megnyitása kijelentkezve

- **WHEN** A kijelentkezett felhasználó a telepített Deskben megnyit egy védett tételre mutató hivatkozást.
- **THEN** A Desk a tétel tartalmának megjelenítése előtt bejelentkezést kér.
- **AND** Bejelentkezés után a megfelelő jogosultsággal rendelkező felhasználó megnyithatja a hivatkozott tételt.

### Requirement: A telepített alkalmazás megőrzése frissítéskor

**SHALL** – A Desknek a szerver frissítése után is elindíthatónak kell maradnia a telepítéskor létrehozott ikonról. Az alkalmazásnak az EggProject témával kell indulnia és meg kell őriznie a felhasználó mentett színmódját és nyelvét.

#### Scenario: A Desk újraindítása frissítés után

- **WHEN** A felhasználó mentett színmóddal és nyelvvel bezárja a telepített alkalmazást, majd a frissítés után az ikonról újraindítja. A próbát korábban mentett `klasszikus` kliensértékkel is elvégzik.
- **THEN** A már telepített Desk frissített változata újratelepítés nélkül, önálló módban nyílik meg.
- **AND** Már az első képkockán az EggProject látható a mentett színmóddal és nyelvvel. A felhasználó ugyanazzal a fiókkal megnyithat egy meglévő tételt.
