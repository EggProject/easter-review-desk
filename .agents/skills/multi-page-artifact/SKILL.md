---
name: multi-page-artifact
description: >-
  Többlapos, menüvel tagolt HTML artifact építése és módosítása a claude-artifacts eszközökkel úgy, hogy egy menüpont
  pontosan egy lap legyen: hash alapú lapváltás, a megjegyzések horgonyának megtartása átépítéskor, szerkezet-ellenőrzés
  szkripttel, a megjelenítés ellenőrzése fej nélküli böngészőben, és közzététel az élő verzióra. Akkor használd, ha a
  user menüpontokra osztott artifactot kér („menüpontokra osztott legyen”, „egy menüpont egy lap”, „ne egy hosszú
  görgetős oldal legyen”), ha egy meglévő artifactot kell lapokra bontani vagy új lapokkal bővíteni, vagy ha a user
  megjegyzéseket írt az artifactba („artifactba írtam kommenteket”).
---
# Többlapos artifact

## Mikor használd

- A user olyan artifactot kér, amely menüpontokra van osztva, és egy menüpont egy lapot mutat.
- Egy meglévő, egyetlen hosszú oldalból álló artifactot lapokra kell bontani.
- Egy többlapos artifact új lapot kap, vagy a lapjai átíródnak, miközben megjegyzések ülnek rajta.

Nem erre való: egyetlen rövid oldal, diasor, irányítópult vagy olyan artifact, amelyhez kész típus tartozik.

## Eljárás

```mermaid
flowchart TD
    A["Az élő verzió és minden megjegyzés beolvasása"] --> B["A lapok kijelölése: egy menüpont egy lap"]
    B --> C["A lapok megírása a vázból"]
    C --> D["check-pages.mjs futtatása"]
    D --> E{"Hibát jelez?"}
    E -->|igen| F["A jelzett pont javítása"]
    F --> D
    E -->|nem| G["Megjelenítés fej nélküli böngészőben"]
    G --> H{"Lapváltás, menü és horgonyok rendben?"}
    H -->|nem| F
    H -->|igen| I["Közzététel az élő verzióra"]
    I --> J["Jelentés: mi változott, melyik megjegyzésre hol a válasz"]
```

1. **Olvasd be, ami él.** A `get_artifact` adja az élő verziót: ez lesz a közzététel `base_version` értéke. A megjegyzéseket a `read_all_comments` adja vissza. A `read_comments` csak azokat a szálakat adja, amelyeket a user kézzel elküldött, ezért akkor is lehet üres, ha vannak megjegyzések.
2. **Jelöld ki a lapokat.** Egy menüpont pontosan egy lap, és egy lap egy kérdésre válaszol. Ha egy lap több témát visz, új menüpontot kap a második téma, nem lapon belüli szakaszt. Sok lapnál a menü csoportokat kap, a lapok sorrendje pedig az olvasás sorrendje.
3. **Írd meg a vázból:** [references/page-template.html](references/page-template.html). A váz adja azt a szerkezetet, amelyet az ellenőrző vizsgál: a `nav` linkjei `#név` alakúak, minden linkhez egy `section` tartozik ugyanazzal az azonosítóval, és egy szkript a `hashchange` eseményre vált lapot. A lapok listáját a szkript a menüből olvassa, így egy új laphoz egy menülink és egy `section` kell. Csak sima `#név` hash használható, mert az artifact címe és a lap között más forma nem megy át.
4. **Ábrák és képek:** az ábra inline SVG. A raszteres kép, például egy képernyőkép, külön fájlként megy a lap mellé, a lap relatív útvonalon hivatkozik rá, és a közzététel a lappal együtt viszi. Távoli címről kép nem töltődik be.
5. **Tartsd a helyükön a megjegyzések horgonyait.** Minden szál horgonya egy CSS-útvonal `nth-of-type` lépésekkel, és gyakran egy idézet. Új elemet a megjegyzett elem után szúrj be, mert egy elé kerülő, azonos típusú testvér eltolja a számolást, és a megjegyzés máshová kerül. A megjegyzett szöveget hagyd meg, a választ mellé írd, megjelölve, hogy megjegyzésre válaszol.
6. **Futtasd az ellenőrzőt:** `node scripts/check-pages.mjs <index.html>`. A kimenetéből ítélsz: a 0 kilépési kód tiszta, az 1 hibákat sorol fel szabálynévvel, a 2 azt jelenti, hogy nem tudott lefutni.
7. **Nézd meg fej nélküli böngészőben,** a fájl `file://` címén, legalább három lapon, köztük az utolsó menüponton. A böngészőben futtatott kifejezésekkel mérj:
   - egyszerre egy `section` látszik, és a menüben az a pont aktív;
   - a menü kifér: `nav.scrollHeight` nem nagyobb, mint `nav.clientHeight` egy szokásos ablakmagasságon;
   - minden nyitott megjegyzés horgonya áll: `document.querySelector(útvonal)` talál elemet, és a szövege tartalmazza az idézetet.

   Képernyőképet a látható nézetről készíts, és olvasd el.
8. **Tedd közzé:** `publish_files` a `slug`, a `base_version`, a lap és a mellé tett képfájlok útvonalával. A válasz új verziót ad, a következő közzététel arra épül.
9. **Jelentsd,** mi változott, és melyik megjegyzésre melyik lapon van a válasz. Olyan szálban, amelyet a user nem küldött el kézzel, nem válaszolsz a szálon belül: a választ a lapra írod, és ezt megmondod.

## Buktatók

- **A lap dokumentum, nem beszélgetés.** Ha a lapra olyan mondat kerül, amely a beszélgetésre, egy korábbi változatra vagy a szerzőjére utal („az előző változathoz képest”, „nem találtam”, „a megjegyzésedre”), az olvasó nem tudja mihez kötni, és a lap többi állítását is újra kell ellenőriznie miatta. A lap azt írja le, ami igaz. Hogy mi változott, az a jelentésbe való.
- **A megrendelő szó szerinti szavai nem kerülnek a lapra.** Ha a lap a megrendelő üzeneteit idézi (bizonyítékként, idézetblokkban, vagy olyan mondatban, amely azt meséli el, mit mondott vagy kérdezett), a lap a beszélgetés történetét mondja el a tartalma helyett. A kérés tartalma tényállításként áll a lapon, a forrását legfeljebb egy rövid címke jelöli (például „kérted”, „döntötted”). Közzététel előtt a kész fájlban keress idézetblokkra és a megrendelő üzeneteinek többszavas darabjaira.
- **A megnevezett fájl hivatkozás nélkül keresgélést kér.** Ha a lap egy forrásfájlt vagy dokumentumot nevez meg, a név a forrására linkel, rögzített változatra (például commitra), mert az ág feje elmozdul, és a link máshová mutatna.
- **A lapba ágyazott sok kép felfújja a dokumentumot.** A raszteres képek külön fájlként mennek a lap mellé, és egy hívásban kerülnek közzétételre a lappal, mert aki a lapot legközelebb módosítja, a teljes HTML-t olvassa.
- **Egy hosszú oldal horgonylinkekkel nem többlapos.** Ha a user menüpontokra osztott artifactot kér, egy ragadós menü egy végiggörgethető oldal mellett nem az, amit kért. Minden menüpont csak a saját lapját mutatja, a többi rejtve van.
- **Az üres `read_comments` nem jelenti, hogy nincs megjegyzés.** Ha a user azt mondja, hogy megjegyzést írt, a `read_all_comments` a forrás.
- **A `reply_comment` elutasítja a kézzel el nem küldött szálat** („Claude is not activated on this thread”, magyarul: Claude nincs bekapcsolva ezen a szálon). Ezt nem kerülöd meg és nem próbálod újra, mert a szálon belüli válasz a user döntése.
- **A teljes oldalas képernyőkép félrevezet.** Egy hosszú lapról készült kép olvashatatlanra kicsinyül, a ragadós menünek pedig csak a teteje látszik rajta. Ezért mérsz kifejezéssel, és a látható nézetről készítesz képet.
- **A kép mást mutathat, mint amit a felirata állít.** Ha egy képet forgatókönyv vagy szkript készít újra, a felvétel lépései után más kerülhet a látható részre, mint korábban, például a bemutatni kívánt elem kigördül a nézetből. Ezért minden újra elkészített képet a feliratával és a helyettesítő szövegével együtt olvass vissza, és azt nézd, hogy amit a szöveg megnevez, az látszik-e a képen: a kép attól, hogy elkészült és megváltozott, még nem azt mutatja, amit a lap állít róla.
- **A menü magasabb lehet az ablaknál.** Húsz lap fölött az alsó menüpontok görgetés nélkül nem látszanak. Tömörítsd a menüt, és az aktív pontot görgesd látótérbe.
- **A képernyőkép útvonala a böngészőeszköz engedélyezett mappáin belül legyen,** különben a mentés „Access denied” (magyarul: hozzáférés megtagadva) hibával elbukik. Használj egy ideiglenes mappát a munkaterület ideiglenes mappája alatt, és töröld a végén.
- **A széles ábra vízszintesen görög keskeny oszlopban.** Rögzített legkisebb szélességet csak annak az ábrának adj, amely kicsinyítve olvashatatlan lenne.

## Ellenőrzés

- `node scripts/check-pages.mjs <index.html>` 0 kóddal lép ki ([scripts/check-pages.mjs](scripts/check-pages.mjs)).
- A böngészős mérések mindhárom pontja teljesül a 7. lépés szerint.
- A közzététel válasza új verziót ad, és a `get_artifact` ugyanazt mutatja.
- Az ellenőrző változtatása után a tesztje zöld: `node --test scripts/test/` a skill mappájából ([scripts/test/check-pages.test.mjs](scripts/test/check-pages.test.mjs)).
