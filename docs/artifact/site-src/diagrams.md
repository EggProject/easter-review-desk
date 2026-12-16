# Diagrams of the plan pages

Each `## name` section holds one mermaid block. `build.py` puts it where a page says `<!--DIAGRAM:name-->`.

## start

```mermaid
flowchart TD
    A["A session elindul, a Claude Code elindítja a Review Desk MCP-t"] --> B{"Kapott szervercímet indítási paraméterben?"}
    B -->|nem| F(["Az eszközök hibát adnak: hiányzik a szerver címe"])
    B -->|igen| D["Kapcsolódik a megadott szerverhez"]
    D --> E{"A szerver elérhető?"}
    E -->|nem| X(["Az eszközök hibát adnak az okkal"])
    E -->|igen| G["Bejelenti a session azonosítóját"]
    G --> H(["Az eszközök hívhatók"])
```

## send

```mermaid
sequenceDiagram
    participant AG as Agent
    participant MCP as Review Desk MCP
    participant RD as Review Desk szerver
    participant AP as App ablak
    participant TE as Te
    AG->>AG: több fájlnál vagy 2 MB fölött zipet készít
    AG->>MCP: review_send (kérdés, a fájl vagy a zip útvonala, javaslatok, jelölések)
    MCP->>RD: feltölti a tételt
    RD->>RD: ellenőrzi és kicsomagolja a zipet, megméri a képeket
    RD->>RD: menti a médiát és a tételt
    RD->>RD: korábbi döntéseket keres ugyanarra az oldalra
    alt az ablak nincs nyitva
        RD-->>MCP: mentett azonosító, figyelmeztetések, korábbi döntések
        MCP->>AP: megnyitja az ablakot a tételen
    else az ablak nyitva van
        opt a böngésző kapcsolódik
            RD->>AP: élő frissítés, a számláló nő
        end
        RD-->>MCP: mentett azonosító, figyelmeztetések, korábbi döntések
        MCP->>RD: lekéri az értesítés eredményét a mentett azonosítóval
        opt a böngésző kapcsolódik
            opt a böngésző engedi az értesítést
                AP->>TE: rendszerértesítés
            end
            AP->>RD: jelenti az értesítés eredményét
        end
        RD-->>MCP: típusos eredmény a jelentésből, vagy ok a határidőnél
    end
    MCP-->>AG: mentett azonosító, figyelmeztetések, korábbi döntések, ablak vagy értesítés eredménye
```

## answer

```mermaid
sequenceDiagram
    participant AG as Agent
    participant CC as Claude Code
    participant RD as Review Desk
    participant AP as App ablak
    participant TE as Te
    AG->>RD: review_send (kérdés, fájl, javaslatok, jelölések)
    RD-->>AG: azonosító, figyelmeztetések, korábbi döntések
    AG->>RD: review_follow (tétel azonosító)
    RD-->>AG: feladat azonosító, azonnal
    AG->>AG: dolgozik tovább máson
    loop legfeljebb 30 másodpercenként
        CC->>RD: tasks/get
        RD-->>CC: dolgozik, rád vár
    end
    TE->>AP: jelölést rajzol, megjegyzést ír
    TE->>AP: Elfogadom változtatással
    AP->>RD: döntés mentése
    RD->>RD: a jelölt részletek kivágása képként
    CC->>RD: tasks/get
    RD-->>CC: kész, benne a döntés, a megjegyzések és a jelölések a kivágott képek útvonalával
    CC-->>AG: a feladat eredménye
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
    C -->|igen, A billentyű| Q{"Van a képen saját jelölésed vagy megjegyzésed?"}
    Q -->|nincs| D["A kép zöld jelet kap"]
    Q -->|van| R["Kérdés: törlöd a kép megjegyzését és a jelöléseidet?"]
    R -->|Törlöm| D
    R -->|Mégse| K["Minden marad, a kép jelzése nem változik"]
    C -->|nem, X billentyű| E["Keretet húzol a hibára, és megjegyzést írsz hozzá, vagy az egész képhez írsz megjegyzést"]
    D --> F{"Van még jelöletlen kép?"}
    E --> F
    K --> F
    F -->|igen, és nézni akarod| B
    F -->|igen, de a többi jó| G["A többi rendben gomb"]
    F -->|nem| H["Lezárás gomb"]
    G --> H
    H --> I(["Egy döntés születik: hány rendben, hány változtatás, a megjegyzéseiddel"])
    G -->|válasz előtt friss állapotkép érkezik újracsatlakozáskor| J["Piros értesítés, a sorozat műveletei újra elérhetők"]
    H -->|válasz előtt friss állapotkép érkezik újracsatlakozáskor| J
    J -->|a döntés szerepel az állapotképben| I
    J -->|a sorozat nyitott| F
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
    C -->|igen| E{"A tétel létezik?"}
    E -->|nem| Y(["Hiba az okkal"])
    E -->|igen| F["Új kör ugyanazon a tételen, az állapot újra: rád vár"]
    D --> G["Mérés: a képek valós szélessége és magassága"]
    F --> G
    G --> H["Korábbi döntések keresése"]
    H --> J{"Az ablak nyitva van?"}
    J -->|nem| K["Ablak megnyitása a tételen"]
    J -->|igen| L["A mentett azonosítóval lekéri az értesítés eredményét, legfeljebb két másodperc várakozással"]
    K --> I(["Eredmény: azonosító, kör, figyelmeztetések, korábbi döntések, az ablak vagy az értesítés eredménye"])
    L --> I
```

## tool-follow

```mermaid
flowchart TD
    A["review_follow hívás"] --> B{"A tétel létezik?"}
    B -->|nem| X(["Hiba az okkal"])
    B -->|igen| D{"Van döntés az aktuális körről?"}
    D -->|igen| R(["Azonnal visszaadja a válaszodat, feladat nélkül"])
    D -->|nem| W{"Vissza lett vonva a tétel?"}
    W -->|igen| V(["Azonnal visszaadja a visszavonást, feladat nélkül"])
    W -->|nem| C{"Az agent utolsó műveleténél újabb tulajdonosi megjegyzés vár?"}
    C -->|igen| R
    C -->|nem| Q{"A hívás lehet feladat?"}
    Q -->|nem| S(["Azonnal visszaadja: még rád vár"])
    Q -->|igen| T["A meglévő élő feladatot vagy egy új feladatot ad vissza"]
    T --> E{"Mi történik közben?"}
    E -->|"döntesz, vagy megjegyzést írsz"| F(["A feladat lezárul, az agent megkapja a válaszodat"])
    E -->|az agent visszavonja a tételt| G(["A feladat lezárul: a tétel vissza lett vonva"])
    E -->|valaki leállítja a feladatot| H(["A követés megszűnik, a tétel rád vár tovább"])
    E -->|az agent új kört küld| N(["A régi feladat lezárul, eredménye megmarad"])
```

## follow-resume

```mermaid
flowchart TD
    A["Kilépsz a Claude Code-ból, a tétel rád vár"] --> B["Az MCP folyamata leáll, a tétel és a feladat a szerveren marad"]
    B --> C["Döntesz a Review Deskben"]
    C --> D{"Hogyan folytatod?"}
    D -->|"ugyanaz a session, interaktívan"| E["Az MCP újraindul, a Claude Code újra rákérdez a feladatra"]
    E --> F(["Az agent megkapja a döntésedet"])
    D -->|"új session, elágaztatott session vagy egyszeri futás"| G["A Claude Code nem folytatja automatikusan a követést"]
    G --> H(["Az agent a review_get eszközzel olvassa ki a döntést"])
    G --> I(["Az agent a feladatazonosítóval lekérdezheti a feladatot: tasks/get"])
```

## tool-get

```mermaid
flowchart TD
    A["review_get hívás"] --> B{"Van tétel azonosító?"}
    B -->|nincs| S{"Van session azonosító?"}
    S -->|van| L(["Azonnal visszaadja: a session összes tétele az állapotával"])
    S -->|nincs| X
    B -->|van| C{"A tétel létezik?"}
    C -->|nem| X(["Hiba az okkal"])
    C -->|igen| D{"Döntöttél már?"}
    D -->|igen| M{"Letölthetők a jelölések képei?"}
    M -->|nem| X
    M -->|igen| R(["Azonnal visszaadja: a döntés, a megjegyzések, a jelölések képútvonalai és a képoldalak beágyazott PNG-kivágásai"])
    D -->|nem| T(["Azonnal visszaadja: még rád vár, a döntés nélkül írt megjegyzéseiddel"])
```

## tool-open

```mermaid
flowchart TD
    A["desk_open hívás"] --> D{"Nyitva van már az önálló ablak?"}
    D -->|igen| E["Az ablak előre jön, és megerősítést kér a cél megnevezésével"]
    E -->|Maradok| I(["Az ablak az aktuális képernyőn marad"])
    E -->|Megnyitom| K{"A váltás félkész szöveget hagyna hátra?"}
    K -->|nem| J(["A kért tétel vagy képernyő nyílik meg"])
    K -->|igen| L["Eldobod a félkész megjegyzést?"]
    L -->|Maradok| I
    L -->|Eldobom| J
    D -->|nem| F{"Van Chrome a gépen?"}
    F -->|igen| G(["Keret nélküli Chrome-ablak nyílik a szerver címén, a kért tételen, a bővítménnyel"])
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
    F -->|nem| H["review_follow: azonnal visszatér, mással haladsz"]
    H --> I{"Mi érkezett meg a feladat eredményeként?"}
    I -->|elfogadva| J(["Kész, a döntés azonosítóját leírod, ahol hivatkozni kell rá"])
    I -->|változtatás vagy elutasítás| K["A megjegyzések és a kivágott jelölések szerint dolgozol"]
    K --> L["review_send ugyanarra a tételre, a változás egy mondatával"]
    L --> F
    I -->|megjegyzés döntés nélkül| M["review_annotate: válaszolsz"]
    M --> H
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
    A["Az agent átadja az MCP-nek a fájl vagy a zip útvonalát"] --> B{"A fájl olvasható?"}
    B -->|nem| X(["Hiba az útvonallal. Semmi nem jön létre"])
    B -->|igen| E["Az MCP feltölti a szervernek"]
    E --> F["A szerver ellenőrzi a zipet"]
    F --> G{"A zip átment az ellenőrzésen?"}
    G -->|nem| Y(["Hiba az okkal: melyik fájl, melyik szabály. Semmi nem jön létre"])
    G -->|igen| H(["A szerver kicsomagolja, a fájlok a közös tárolóban vannak, a tétel létrejöhet"])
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
    A["Megnyomsz egy vezérlőt, miközben valami félkész"] --> K{"Mi félkész?"}
    K -->|"jelölés, vagy a jelölés megjegyzése"| B{"Hová visz a vezérlő?"}
    K -->|"a döntés megjegyzése, vagy egy hozzászólás"| N{"Hová visz a vezérlő?"}
    B -->|ugyanazon a panelen cserélne| C(["Le van tiltva, nem nyomható"])
    B -->|döntést rögzítene| C
    B -->|"másik képernyőre vinne, vagy bezárná a nagyított ablakot"| F["Kérdés: Eldobod a félkész megjegyzést?"]
    N -->|"ugyanazon a képernyőn marad, vagy döntést rögzít"| M(["Működik, a beírt szöveg megmarad, a döntés magával viszi a megjegyzést"])
    N -->|másik képernyőre vinne| F
    F -->|"Maradok, vagy Escape"| G(["Minden marad, a fókusz visszakerül oda, ahol volt"])
    F -->|Eldobom| H(["A félkész szöveg és jelölés eldobódik, a vezérlő megteszi, amit kértél"])
```

## save-refused

```mermaid
flowchart TD
    A["Döntést, hozzászólást vagy jelölést mentesz, vagy jelölést törölsz"] --> B["A kérés elmegy a szervernek"]
    B --> C["Amíg a válasz úton van, a mező és a mentő gombok le vannak tiltva"]
    C --> D{"A szerver elfogadta?"}
    D -->|igen| E(["A változás megjelenik a felületen"])
    D -->|nem| F["Piros értesítés a szerver okával vagy a HTTP-állapotkóddal"]
    F --> G(["A beírt szöveg és a félkész jelölés megmarad, a törölni kért jelölés a listában marad"])
```

## mark-delete

```mermaid
flowchart TD
    A["Mentesz egy jelölést"] --> B["Megérkezik a mentés válasza"]
    B --> C{"Hozta már egy frissítés a jelölést a mentés indulása után?"}
    C -->|nem| D(["A jelölés a válaszból kerül a listába"])
    C -->|igen| E(["A válasz nem változtat a listán, ezért egy közben törölt jelölés nem tér vissza"])
    F["Törlöd a saját jelölésedet"] --> G{"A szerver elfogadta a törlést?"}
    G -->|igen| H(["A jelölés eltűnik a listából"])
    G -->|nem| I(["Piros értesítés, a jelölés a listában marad"])
```

## ext-live

```mermaid
flowchart TD
    A["Egy élő oldalon megnyitod a bővítmény oldalpaneljét"] --> B["Bekapcsolod a jelölést, és rákattintasz egy elemre, vagy keretet húzol"]
    B --> C["A bővítmény képernyőképet készít arról, amit látsz"]
    C --> D["Megjegyzést írsz a panelen. További jelölést is tehetsz"]
    D -->|"fület váltasz vagy megváltozik a webcím"| U["A panel üríti a jelöléseket, megjegyzéseket és választásokat"]
    D --> E{"Megadod, mihez tartozik?"}
    E -.->|"megszakad a Desk eseményfolyama"| R["A panel hibát jelez, majd újracsatlakozik"]
    R -->|"megérkezik az új állapot"| E
    E -->|"igen: munkamenet vagy issue"| F["A beküldés a megadott helyre kerül"]
    E -->|nem| G["A beküldés a Nem hozzárendelt csoportba kerül"]
    F --> H["A bővítmény elküldi a szervernek: az oldal címe, a képek, a megjegyzések"]
    G --> H
    H --> I{"A szerver elfogadta?"}
    I -->|nem| J(["A panel kiírja az okot, a beküldés a panelen marad"])
    I -->|igen| K(["A panel üríti a jelöléseket, megjegyzéseket és választásokat. A beküldés megjelenik a Beküldések képernyőn"])
```

## submission-assign

```mermaid
flowchart TD
    A["Egy beküldés a Nem hozzárendelt csoportban áll"] --> C["A Beküldések képernyőn megnyomod a Hozzárendelés gombot"]
    C --> D["Munkamenetet, issue-t vagy mindkettőt választasz"]
    E["submissions_list: szűrő nélkül minden beküldést visszaad (döntötted)"] --> H["Az agent bármelyik beküldésen dolgozhat, a hozzárendeléstől függetlenül (döntötted)"]
    H --> F["submission_assign: bármelyik beküldést hozzárendeli vagy átrendeli (döntötted)"]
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
    E -->|"előre megírt szkripttel"| G["Egy cua-driver szkript kattintja végig ugyanezt, elemre mutatva. Ma ideiglenes profilú Chrome for Testingben fut"]
    E -->|"a Chrome boltból"| H["Nem listázott tétel, amelyet a linkjéről telepítesz"]
    F --> I(["Élő oldalakon is jelölhetsz és beküldhetsz"])
    G --> I
    H --> I
```
