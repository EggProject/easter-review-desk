# Diagrams of the plan pages

Each `## name` section holds one mermaid block. `build.py` puts it where a page says `<!--DIAGRAM:name-->`.

## start

```mermaid
flowchart TD
    A["A session elindul, a Claude Code elindítja a Review Desk MCP-t"] --> B{"Kapott szervercímet indítási paraméterben?"}
    B -->|nem| C["Standalone: megnyitja a saját helyi tárolóját, és a gép helyi címén szolgálja ki a felületet"]
    C --> H(["Az eszközök hívhatók"])
    B -->|igen| D["Szerver mód: kapcsolódik a megadott szerverhez"]
    D --> E{"A szerver elérhető, és beengedi?"}
    E -->|nem| F(["Az eszközök hibát adnak az okkal. Nem vált át magától standalone módra"])
    E -->|igen| G["Bejelenti a sessiont: név, mappa, szerep"]
    G --> H
```

## send

```mermaid
sequenceDiagram
    participant AG as Agent
    participant RD as Review Desk
    participant AP as App ablak
    participant TE as Te
    AG->>AG: több fájlnál vagy 2 MB fölött zipet készít
    AG->>RD: review_send (kérdés, a fájl vagy a zip útvonala, javaslatok, jelölések)
    RD->>RD: ellenőrzi és kicsomagolja a zipet, megméri a képeket
    RD->>RD: menti a médiát és a tételt
    RD->>RD: korábbi döntéseket keres ugyanarra az oldalra
    RD-->>AG: azonosító, figyelmeztetések, korábbi döntések
    alt az ablak nincs nyitva
        RD->>AP: megnyitja az ablakot a tételen
    else az ablak nyitva van
        RD->>AP: élő frissítés, a számláló nő
        RD->>TE: rendszerértesítés
    end
```

## wait

```mermaid
sequenceDiagram
    participant AG as Agent
    participant RD as Review Desk
    participant AP as App ablak
    participant TE as Te
    AG->>RD: review_wait (tétel azonosító)
    loop amíg nincs válasz
        RD-->>AG: haladásjelzés (vár, mióta)
    end
    TE->>AP: jelölést rajzol, megjegyzést ír
    TE->>AP: Elfogadom változtatással
    AP->>RD: döntés mentése
    RD->>RD: a jelölt részletek kivágása képként
    RD-->>AG: döntés, megjegyzések, jelölések a kivágott képek útvonalával
    AG->>AG: dolgozik a változtatáson
    AG->>RD: review_send ugyanarra a tételre (új kör)
```

## status

```mermaid
flowchart TD
    A(["review_send"]) --> B["Rád vár"]
    B -->|Elfogadom| C(["Eldöntve"])
    B -->|Elfogadom változtatással| D["Az agentre vár"]
    B -->|Egyik sem jó| D
    D -->|az agent új kört küld| B
    B -->|az agent visszavonja| E(["Felülírva"])
    D -->|az agent visszavonja| E
    B -->|megjegyzést írsz döntés nélkül| B
```

## batch

```mermaid
flowchart TD
    A["Megnyitod a sorozatot: 26 kép egy oszlopban"] --> B["Lépsz a képek között a nyíl billentyűkkel"]
    B --> C{"Rendben van a kép?"}
    C -->|igen, A billentyű| D["A kép zöld jelet kap"]
    C -->|nem, X billentyű| E["Keretet húzol a hibára, és megjegyzést írsz hozzá, vagy az egész képhez írsz megjegyzést"]
    D --> F{"Van még jelöletlen kép?"}
    E --> F
    F -->|igen, és nézni akarod| B
    F -->|igen, de a többi jó| G["A többi rendben gomb"]
    F -->|nem| H["Lezárás gomb"]
    G --> H
    H --> I(["Egy döntés születik: hány rendben, hány változtatás, a megjegyzéseiddel"])
```

## tool-send

```mermaid
flowchart TD
    A["review_send hívás"] --> B{"Egy fájl legfeljebb 2 MB, vagy egy zip?"}
    B -->|"nem: több fájl vagy 2 MB fölötti fájl zip nélkül"| X(["Hiba: zipben kell átadni. Semmi nem jön létre"])
    B -->|igen| Z{"A fájl olvasható, a zip átmegy az ellenőrzésen?"}
    Z -->|nem| V(["Hiba az okkal. Semmi nem jön létre"])
    Z -->|igen| N{"A hívás minden megnevezett fájlja megvan?"}
    N -->|nem| W(["Hiba: melyik név hiányzik a zipből. Semmi nem jön létre"])
    N -->|igen| C{"Van review_id?"}
    C -->|nem| D["Új tétel jön létre, 1. kör"]
    C -->|igen| E{"A tétel létezik, és ennek a sessionnek a tétele?"}
    E -->|nem| Y(["Hiba az okkal"])
    E -->|igen| F["Új kör ugyanazon a tételen, az állapot újra: rád vár"]
    D --> G["Mérés: a képek valós szélessége, magassága, a fájl kora"]
    F --> G
    G --> H["Korábbi döntések keresése"]
    H --> I(["Eredmény: azonosító, kör, figyelmeztetések, korábbi döntések, megnyílt-e az ablak"])
```

## tool-wait

```mermaid
flowchart TD
    A["review_wait hívás"] --> B{"Van már új válasz a tételen?"}
    B -->|igen| R(["Azonnal visszaadja"])
    B -->|nem| C["Vár, és rendszeresen haladásjelzést küld"]
    C --> D{"Mi történik?"}
    D -->|döntesz| R
    D -->|megjegyzést írsz döntés nélkül| R
    D -->|az agent megszakítja, vagy lejár az idő| T(["Visszaadja: még vár. Az agent később review_get hívással kérdez rá"])
```

## tool-open

```mermaid
flowchart TD
    A["desk_open hívás"] --> M{"Melyik üzemmód?"}
    M -->|standalone| L["A cím az MCP saját helyi címe"]
    M -->|szerver mód| R["A cím a szerver címe"]
    L --> D{"Nyitva van már az önálló ablak?"}
    R --> D
    D -->|igen| E(["Az ablak a kért tételre vált, és előre jön"])
    D -->|nem| F{"Van Chrome a gépen?"}
    F -->|igen| G(["Keret nélküli Chrome-ablak nyílik a kért tételen, a bővítménnyel"])
    F -->|nem| H(["Hiba: a Review Desk felülete Chrome-ot kíván"])
```

## skill

```mermaid
flowchart TD
    A{"Mit akarsz a usertől?"} -->|megmutatni és döntést kérni| B["decisions_search: volt már erről döntés?"]
    A -->|tudni, mit döntött korábban| S["decisions_search"]
    A -->|megnyitni neki az appot| O["desk_open"]
    B --> C{"Van érvényes döntés?"}
    C -->|igen| D(["Aszerint dolgozol, nem kérdezel újra"])
    C -->|nem| E["review_send: egy kérdés, a fájl vagy a zip útvonala, javaslatok, jelölések"]
    E --> F{"Figyelmeztetést adott vissza?"}
    F -->|igen| G["Kijavítod a képet, és újra küldöd ugyanarra a tételre"]
    G --> F
    F -->|nem| H["review_wait"]
    H --> I{"Mit kaptál?"}
    I -->|elfogadva| J(["Kész, a döntés azonosítóját leírod, ahol hivatkozni kell rá"])
    I -->|változtatás vagy elutasítás| K["A megjegyzések és a kivágott jelölések szerint dolgozol"]
    K --> L["review_send ugyanarra a tételre, a változás egy mondatával"]
    L --> F
    I -->|még vár| M(["Mással haladsz, később review_get"])
```

## arch-standalone

```mermaid
flowchart LR
    A1["Claude Code session A"] --> M1["Review Desk MCP A"]
    M1 --> S1[("A tárolója: SQLite és médiamappa")]
    M1 --> W1["A app ablaka: csak A tételei"]
    A2["Claude Code session B"] --> M2["Review Desk MCP B"]
    M2 --> S2[("B tárolója: SQLite és médiamappa")]
    M2 --> W2["B app ablaka: csak B tételei"]
    W1 --> U(["Te"])
    W2 --> U
```

## arch-server

```mermaid
flowchart LR
    A1["Claude Code session A"] --> M1["Review Desk MCP A"]
    A2["Claude Code session B"] --> M2["Review Desk MCP B"]
    A3["Claude Code session C"] --> M3["Review Desk MCP C"]
    M1 -->|"hívások és feltöltés"| SV["Review Desk szerver, bárhová telepítve"]
    M2 -->|"hívások és feltöltés"| SV
    M3 -->|"hívások és feltöltés"| SV
    SV --> S[("Egy közös tároló: SQLite és médiamappa")]
    SV --> W["Egy app ablak minden session tételeivel"]
    M1 -.->|"megnyitja"| W
    W -.->|"képet kér a jelöléshez"| EX["Review Desk bővítmény a Chrome-ban"]
    EX -->|"élő oldalról: kép és megjegyzés"| SV
    W --> U(["Te"])
    EX --> U
```

## upload

```mermaid
flowchart TD
    A["Az agent átadja az MCP-nek a fájl vagy a zip útvonalát"] --> B{"Az útvonal engedélyezett mappában van, és olvasható?"}
    B -->|nem| X(["Hiba az útvonallal. Semmi nem jön létre"])
    B -->|igen| C{"Melyik üzemmód?"}
    C -->|standalone| D["Az MCP ellenőrzi a zipet, kicsomagolja, és a saját tárolójába teszi"]
    C -->|szerver mód| E["Az MCP feltölti a szervernek"]
    E --> F["A szerver ellenőrzi a zipet, kicsomagolja, és a közös tárolóba teszi"]
    D --> G{"A zip átment az ellenőrzésen?"}
    F --> G
    G -->|nem| Y(["Hiba az okkal: melyik fájl, melyik szabály. Semmi nem jön létre"])
    G -->|igen| H(["A fájlok a tárolóban vannak, a tétel létrejöhet"])
```

## html-open

```mermaid
flowchart TD
    A["Megnyitsz egy HTML tételt"] --> C["A csomag homokozós keretben jelenik meg, szélességváltóval"]
    C --> D{"Megnyomod az Új fülön gombot?"}
    D -->|nem| F(["A keretben nézed és nyomkodod, mellette döntesz"])
    D -->|igen| E(["A csomag saját böngészőfülön nyílik meg, a tétel a helyén marad"])
```

## mark-html

```mermaid
sequenceDiagram
    participant Te
    participant Oldal as Szkript a beágyazott oldalban
    participant Desk as Review Desk felület
    participant Bov as Bővítmény
    participant Chrome
    participant Agent
    Te->>Desk: Bekapcsolod a Jelölés rajzolása gombot
    Desk->>Oldal: Jelölő mód be
    Te->>Oldal: Rákattintasz egy elemre, vagy keretet húzol
    Oldal->>Oldal: Elrejti a saját rajzát, és megvár két képkockát
    Oldal->>Desk: Vázlat: az elem útvonala, a terület, és a látható része a keretben
    Desk->>Desk: Ellenőrzi, melyik keretből jött, és szabályosan beolvassa
    Desk->>Bov: Képet kér
    Bov->>Bov: Ellenőrzi, hogy a kérés a felület címéről jött
    Bov->>Chrome: Képernyőkép a fülről
    Chrome-->>Bov: A fül látható része, görgetősávokkal
    Bov-->>Desk: A kép, és hol van benne a felület ablaka
    Desk->>Desk: Kivágja a keret látható részét
    Desk->>Oldal: A rajz újra látszik
    Desk-->>Te: A megjegyzés űrlapja a képpel
    Te->>Desk: Megjegyzést írsz, és megnyomod a Mentés gombot
    Desk->>Desk: Eltárolja a jelölést a képpel
    Desk->>Oldal: Számozott keret az elemre
    Desk->>Agent: A döntésnél megkapja a megjegyzést, az elemet és a képet
```

## mark-find

```mermaid
flowchart TD
    A["Az oldal megváltozik: görgetés, átméretezés, kattintás"] --> B["A szkript újra megkeresi minden jelölés elemét"]
    B --> C{"Pontosan egy ilyen elem van, és látszik?"}
    C -->|igen| D["A keret az elem mostani helyére kerül"]
    C -->|nem| E["A jelölés a keretben nem látszik"]
    E --> F(["A listában megmarad, Most nem látszik felirattal"])
    D --> G{"A szélesség más, mint a jelöléskor?"}
    G -->|igen| H(["A lista kiírja, melyik szélességen készült"])
    G -->|nem| I(["A jelölés a helyén áll"])
```

## leave-guard

```mermaid
flowchart TD
    A["Megnyomsz egy vezérlőt, miközben egy jelölés vagy megjegyzés félkész"] --> B{"Hová visz a vezérlő?"}
    B -->|ugyanazon a panelen cserélne| C(["Le van tiltva, nem nyomható"])
    B -->|döntést rögzítene| C
    B -->|másik képernyőre vinne, vagy bezárná a nagyított ablakot| F["Kérdés: Eldobod a félkész megjegyzést?"]
    F -->|Maradok, vagy Escape| G(["Minden marad, a fókusz visszakerül oda, ahol volt"])
    F -->|Eldobom| H(["A félkész jelölés eldobódik, a vezérlő megteszi, amit kértél"])
```

## ext-live

```mermaid
flowchart TD
    A["Egy élő oldalon megnyitod a bővítmény oldalpaneljét"] --> B["Bekapcsolod a jelölést, és rákattintasz egy elemre, vagy keretet húzol"]
    B --> C["A bővítmény képernyőképet készít arról, amit látsz"]
    C --> D["Megjegyzést írsz a panelen. További jelölést is tehetsz"]
    D --> E{"Megadod, mihez tartozik?"}
    E -->|"igen: munkamenet vagy issue"| F["A beküldés a megadott helyre kerül"]
    E -->|nem| G["A beküldés a Nem hozzárendelt csoportba kerül"]
    F --> H["A bővítmény elküldi a szervernek: az oldal címe, a képek, a megjegyzések"]
    G --> H
    H --> I{"A szerver elfogadta?"}
    I -->|nem| J(["A panel kiírja az okot, a beküldés a panelen marad"])
    I -->|igen| K(["A beküldés megjelenik a felület Beküldések képernyőjén"])
```

## submission-assign

```mermaid
flowchart TD
    A["Egy beküldés a Nem hozzárendelt csoportban áll"] --> B{"Ki rendeli hozzá?"}
    B -->|te| C["A Beküldések képernyőn megnyomod a Hozzárendelés gombot"]
    C --> D["Munkamenetet, issue-t vagy mindkettőt választasz"]
    B -->|az agent| E["submissions_list: lekéri a nem hozzárendelteket"]
    E --> F["submission_assign: megadja a munkamenetet vagy az issue-t"]
    D --> G(["A beküldés a Hozzárendelt csoportba kerül"])
    F --> G
```

## ext-install

```mermaid
flowchart TD
    A{"Melyik Chrome-ban kell a bővítmény?"} -->|"az MCP által nyitott ablakban"| B["Az MCP saját profillal indítja a Chrome-ot"]
    B --> C["Minden indításkor betölti a bővítményt a hibakereső csatornán"]
    C --> D(["A felület ablakában a jelölés azonnal működik"])
    A -->|"a mindennapi Chrome-odban"| E{"Hogyan kerül bele?"}
    E -->|kézzel| F["Fejlesztői mód, majd Kicsomagolt bővítmény betöltése"]
    E -->|"előre megírt szkripttel"| G["Egy cua-driver szkript kattintja végig ugyanezt, elemre mutatva"]
    E -->|"a Chrome boltból"| H["Nem listázott tétel, amelyet a linkjéről telepítesz"]
    F --> I(["Élő oldalakon is jelölhetsz és beküldhetsz"])
    G --> I
    H --> I
```
