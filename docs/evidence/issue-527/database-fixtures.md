# Melyik sémán futnak a Review Desk szervertesztjei?

A [#527 S1](https://github.com/EggProject/easter-review-desk/issues/527) leltára a [83ce5396b89fafc83a632b37e96a9a5ddc5c972a](https://github.com/EggProject/easter-review-desk/tree/83ce5396b89fafc83a632b37e96a9a5ddc5c972a/apps/server) revíziót vizsgálja. Az [előzetes felmérés](https://github.com/EggProject/easter-review-desk/issues/527#issuecomment-7966054834) öt kézi alaplistája és nyolc kiegészítése a #545 után is megvan. Az S4-ben az aktuális kezelők a teljes közös listát igénylik. Az öt sorrendpróbának és a régi adatbázisok frissítését vizsgáló eseteknek meg kell őrizniük a köztes állapotokat.

## A közös migrációs sorrend

Az alábbi tesztútvonalak az `apps/server/test/` mappából indulnak. A `src/` az `apps/server/src/`, a `browser/` a `packages/test-kit/browser/` rövidítése. Az `1–5` jelölés mind az öt lépést tartalmazza azonosító szerint növekvő sorrendben.

| Azonosító és név | Forrás a közös listában | A próbáknak fontos változás |
| --- | --- | --- |
| 1 `review` | `src/runtime/migrations.ts:13` | `review_identity` és `review_round` |
| 2 `lifecycle` | `src/runtime/migrations.ts:14` | Életciklus, döntések és hozzászólások. A `review_decision` még csak szöveges címkét és megjegyzést tárol az összesítéshez. |
| 3 `intake` | `src/runtime/migrations.ts:15` | A `review_intake_record_decision` trigger a döntést a megfelelő körhöz köti. |
| 4 `marks` | `src/runtime/migrations.ts:16` | A `review_mark` körhöz rendeli a jelölést. |
| 5 `batch` | `src/runtime/migrations.ts:17` | Képeredmények és a jóváhagyást törlő eredeti trigger |
| 6 `tasks` | `src/runtime/migrations.ts:18`, `src/tasks/migrations/tasks.ts:95` | `follow_task`, `follow_decision`, lezáró triggerek és a jelölés szerzőjét vizsgáló új trigger |
| 7 `submissions` | `src/runtime/migrations.ts:19`, `src/submissions/migrations/submissions.ts:21` | Beküldések és szűrésük munkamenet, illetve ügy szerint |
| 8 `task-updated-at` | `src/runtime/migrations.ts:20`, `src/tasks/migrations/task-updated-at.ts:6–18` | `last_updated_at` kitöltése a létrehozás idejével, `withdrawn_at` és az időt is rögzítő triggerek |
| 9 `sessions` | `src/runtime/migrations.ts:21`, `src/sessions/migrations/sessions.ts:5–14` | A Desk munkamenet-azonosítóinak `session` táblája |

A szerver induláskor a teljes [közös listát](https://github.com/EggProject/easter-review-desk/blob/83ce5396b89fafc83a632b37e96a9a5ddc5c972a/apps/server/src/runtime/migrations.ts#L12-L22) futtatja (`src/runtime/serve.ts:39–40`). A `src/storage/migrator.ts:19–32` szigorúan növekvő azonosítókat kér. Az [Effect Migrator](https://effect.website/docs/v4/api/effect/sql/Migrator) a már elért legnagyobb azonosítóig kihagyja a lépéseket (`node_modules/effect/src/sql/Migrator.ts:274–295`). Ezért ugyanazon az adatbázison folytatható az ellenőrzött kezdeti szakasz a teljes listával. Egy korábban átugrott kisebb azonosítót ez már nem pótol.

A **10. és 11. azonosító szabad**. A tervezett 10. lépés (`no-option-label`) az opció nélküli elutasítás címkéjét és feladatmásolatát alakítja át. A 11. (`batch-summary`) hozzáadja a `review_decision.batch` oszlopot, átalakítja a kör, a döntés és a feladat adatait, majd lecseréli a `follow_decision` nézetet. Az új oszlopot kérő lekérdezés üres döntéstáblán is a friss sémát igényli. Ez érinti a `src/reviews/lifecycle/read.ts:29–42`, `src/reviews/intake/earlier-decisions.ts:10–20`, `src/reviews/batch/read-decision.ts:13–30`, `src/queries/decision-records.ts:17–31` és `src/queries/decision-detail.ts:25–35` lekérdezéseit.

## Öt kézi alaplista és a sorrend bizonyítása

Az öt próba az `effect_sql_migrations` összes sorát azonosító szerint rendezve ellenőrzi. A történeti szakasz után ugyanazon az adatbázison kell befejezni a frissítést az első mai kezelő előtt. A többi használat rögtön a teljes listával indulhat.

| Kézi lista és megnyitás | Mai sorrend és pontos ellenőrzés | Fogyasztók és következmény |
| --- | --- | --- |
| `reviews/lifecycle/fixtures.ts:13–25` | 1–2. A `reviews/lifecycle/migrations.test.ts:9–17` az azonosítókat és neveket is összeveti. | A `seedRound` és a HTTP-kérések után a `readLifecycle` olvassa a döntést (`reviews/lifecycle/migrations.test.ts:20–38`). Az `inFixtureStore` további hívói a `reviews/lifecycle/concurrency.test.ts:9`, `reviews/lifecycle/requests.test.ts:8`, `reviews/lifecycle/transitions.test.ts:27` és `reviews/lifecycle/write-headers.test.ts:9`. A `reviews/lifecycle/restart.test.ts:23`, `reviews/lifecycle/restart-entry.ts:12` és `reviews/lifecycle/serve.ts:29` közvetlenül hívja a `prepare` lépést. |
| `reviews/intake/store.ts:13–29` | 1–3. A `reviews/intake/kinds.test.ts:104–114` még a `webIntake` előtt ellenőrzi a neveket. | A `saveUpload` minden mentésnél olvassa a korábbi döntéseket (`src/reviews/intake/save.ts:51`). A `reviews/intake/video.test.ts:134–148` közvetlenül ment, így a HTTP-rétegben frissíteni önmagában kevés. |
| `reviews/marks/store.ts:14–31` | 1–4. A `reviews/marks/kinds.test.ts:144–162` a neveket és az üres táblákat ellenőrzi az első feltöltés előtt. | Az `openMarkStore` újranyitáskor is olvassa az életciklust (`reviews/marks/state.ts:7–11`). Az `inMarkStore` fogyasztói a `reviews/marks/annotation.test.ts:44`, `reviews/marks/kinds.test.ts:33`, `reviews/marks/refusals.test.ts:50`, `reviews/marks/targets.test.ts:24` és `reviews/marks/serve.ts:7`. |
| `reviews/batch/store.ts:15–33` | 1–5. A `reviews/batch/finish.test.ts:17–38` a neveket és az üres táblákat ellenőrzi. | Az `openBatchStore` és az `inBatchStore` fogyasztói a `reviews/batch/finish.test.ts:20`, `reviews/batch/restart.test.ts:20`, `reviews/batch/marks.test.ts:19`, `reviews/batch/refusals.test.ts:12`, `reviews/batch/serve.ts:7` és a `mcp/tools/review-get/server.ts:66–67`. A `reviews/batch/state.ts:10–12` a köröket és a lezárt sorozatot is olvassa. Két történeti kivétel alább szerepel. |
| `submissions/store.ts:16–32` | 1–7. A `submissions/storage.test.ts:15–22` a neveket az első HTTP-kérés előtt ellenőrzi. | Az `inSubmissionStore` és az `openSubmissionStore` fogyasztói a `submissions/storage.test.ts:16,55`, `submissions/events.test.ts:22`, `submissions/serve.ts:12–14`, a `mcp/tools/submissions/server.ts:13–15`, a `mcp/integration/operations.test.ts:25,80` és a munkamenetek. Az eseményfolyam első pillanatképe a döntéseket is lekéri (`src/queries/desk-snapshot.ts:19–25`). |

## Nyolc kézi kiegészítés

A sorrend oszlopa az üres adatbázisból induló útvonalat írja le. Az újranyitott adatbázis megőrzi az elért állapotot. Ha a megnyitó segéd már a teljes listát futtatja, a további kézi felsorolás elhagyható.

| Hívás | Mai sorrend | Fogyasztók és a friss séma szerepe |
| --- | --- | --- |
| `reviews/intake/http.ts:43` | 1–3 → 4 | A `webIntake` és az `intakeServer` közös útvonalai (46–58., 70–79. sor). Fogyasztók a `reviews/intake/kinds.test.ts:113`, `reviews/intake/large.test.ts:47`, `reviews/intake/rules.test.ts:44`, `reviews/intake/video.test.ts:51`, `reviews/intake/serve.ts:9`, `http/media/media.test.ts:35–36` és a `html/listeners.ts:12–20`. A `reviews/intake/rounds.test.ts:131–149` saját döntéssorokat ír, majd ellenőrzi a korábbi döntéseket. A beküldési és munkamenet-kiszolgálón a 4. lépés már lefutott. |
| `app-routes/serve.ts:51` | 1–5 → 6, 7 | A 115. sor friss vagy újranyitott tárat választ. A döntésnapló, a részletek és az események együtt működnek. A `browser/app-routes/server.ts:7` kiszolgálóját a `browser/review-flows/shared/service.ts:25,39,58` és a `browser/extension-flows/variants.spec.ts:307` is indítja. |
| `events/http.ts:28` | 1–5 → 6, 7 | A `makeEventHttp` és az `openEventHttp` pillanatképet és élő eseményt ad. Fogyasztók az `events/` próbái és kiszolgálói, a `reviews/intake/write-headers.test.ts:15`, a `reviews/marks/annotation-events.test.ts:14`, a `mcp/tools/review-send/intake.test.ts:32` és az `auth/preferences/server.ts:40`. |
| `mcp/tools/changes/http.ts:28` | 1–5 → 6, 7 | A `mcp/tools/changes/fixture.ts:27–28` és a `browser/review-changes/serve.ts:96–97` a módosítások után a közös lekérdezésekkel olvassa az állapotot. |
| `queries/http.ts:59` | 1–5 → 6, 7 | Az `openQueryHttp` fogyasztói a `queries/` próbái és kiszolgálója, a `reviews/intake/kinds.test.ts:30–31`, a `decision-history/`, a `mcp/tools/decisions-search/fixture.ts:15–16`, a `browser/html-mark-capture/serve.ts:19–20` és a `browser/html-variants/marks-serve.ts:21–22`. A keresés és a részletek is olvassák a döntést. A `storage/dialects.test.ts:52,101` útvonalán már a teljes séma áll rendelkezésre. |
| `mcp/tools/follow/server.ts:49` | 1–5 → 6, 7, 8 | A `runServer` (79. sor) kezeli a követést. A `mcp/tools/follow/decision.test.ts:27–40,63–69` az archivált sorozat adatait is ellenőrzi. A külső MCP-szöveg változatlan marad. |
| `tasks/server.ts:53` | 1–5 → 6, 7, 8 | A `withTaskServer` (97–99. sor) a `tasks/follow.test.ts`, a `tasks/terminal.test.ts` és a `tasks/restart-entry.ts:9` kiszolgálója. A lezárt feladatot újraindítás után is összeveti a döntéssel a `tasks/terminal.test.ts:11–38`. |
| `sessions/http.ts:24` | 1–7 → 8, 9 | A `sessions/sessions.test.ts:19,42` és a `sessions/serve.ts:13` így eléri a jelenlegi 9. lépést, de az utolsó két migrációt kézzel sorolja fel. A `sessions/http.ts:40–41` a beküldések és a tételek olvasóit is elindítja, ezért a 10–11. lépést is követnie kell. |

A két követési útvonalat ugyanaz a nézet köti össze. A `src/tasks/immediate.ts:17–22` a `follow_decision` nézetből olvas. A `src/tasks/migrations/tasks.ts:33–46,58–69` ugyanezt az adatot másolja a `follow_task.result` mezőbe az aktív feladat lezárásakor.

## Történeti sémák és régi adatok

A két kézi 6. lépést és a közös lista két korábbi változatát külön kell felépíteni. Az előre frissített adatbázis elfedné a vizsgált változást.

| Bizonyíték | Mai sorrend | Megőrzendő feltétel az S4-ben |
| --- | --- | --- |
| `reviews/batch/marks.test.ts:18–37`, különösen a 23. sor | 1–5 → jóváhagyás → 6 → ügynöki jelölés | Az 5. lépésnél bármely képre mutató új jelölés törli az adott kép jóváhagyását (`src/reviews/batch/migrations/batch.ts:19–30`). A 6. lépés után csak a felhasználói jelölés törli (`src/tasks/migrations/tasks.ts:46`, `src/reviews/batch/migrations/owner-marks.ts:6–20`). A jelenlegi próba az 5. lépésen HTTP-n készíti elő a jóváhagyást, és a 6. után ellenőrzi a megmaradását. A régi sémához illő adatokkal külön kell bizonyítani mindkét trigger működését. A mai kezelők, a képkivágás és a lezárás ellenőrzése előtt következik a 7–11. lépés. |
| `tasks/migration.test.ts:12–36`, különösen a 19. sor | 1–5 → 6 → régi sorok → új folyamatban 7–8 | A 6. lépésnél egy megszakított és egy folyamatban lévő feladatot ír be. A 27. sor a `last_updated_at` hiányát igazolja. Csak ezután indítható a teljes frissítés a feladatkiszolgálóval. A 8. lépés után a két időbélyeg az eredeti létrehozási idő, mindkét feladat visszaolvasható. |
| `runtime/migrations.test.ts:28–47,49–79` | `migrations.slice(0, prefix)` a 34. sorban. 1–7 → 8–9 vagy 1–8 → 9 | A 7-es állapotból a létrehozás ideje, a 8-asból a külön megadott frissítési idő marad meg. A hiányzó feladat negatív próbája, az eredeti történet, az azonosító, a friss séma és az újranyitás ellenőrzése megmarad. A várt teljes történethez a 10. és 11. sor is hozzátartozik majd (`54–60,71`). A próba a `sqlite_schema` táblát olvassa, és csak SQLite-on fut (`apps/server/config.json:85–87`). |

A `queries/decisions.test.ts:191–218` és a `queries/decision-detail.test.ts:246–270` már felépített adatbázisban üríti ki az elutasítás címkéjét. Ezek az olvasás utáni változatlan tárolt sort bizonyítják. A `queries/decision-detail.test.ts:192–233,272–294` a körök egymástól független visszaolvasását, illetve a hiányos archívum hibáját ellenőrzi.

Az S4 új migrációs próbáihoz külön kiindulás kell SQLite-on és PGlite-on. A **9 → 10** átmenet vizsgálja a címkét és a kapcsolt feladatot, még a 11. lépés előtt. A **10 → 11** átmenet a korábbi kör saját képsorrendjéből, eredményeiből és jelölésszámaiból építi vissza az összesítést.

Az archivált kör azonosítója és képsorrendje a `src/reviews/batch/read-decision.ts:15–30` szerint olvasható ki. A `src/reviews/batch/results.ts:17–23` kör szerint szűr, a `src/reviews/marks/rows.ts:22–35` megőrzi a tárolt `n` értékeket és kiszűri az ügynöki jelöléseket. A #559 kapcsán az új jelölések számozásától függetlenül kell ellenőrizni a régi sorszámokat.

Eltérő másolat vagy hiányos képeredmény esetén a teljes változtatásnak vissza kell gördülnie. Siker után az újranyitás és egy újonnan lezárt feladat ellenőrzi a történetet és a lecserélt nézetet.

## Teljes lista és elszigetelt tárolópróbák

A tesztkapcsolat típusát a `storage/test-store.ts:38–54` választja ki. A `testStore` újranyitható, a `transientTestStore` egyetlen futási hatókörre szól. A PostgreSQL-dialektust a folyamaton belüli [PGlite](https://pglite.dev/docs/about) adja.

| Hívás | Sorrend és indok |
| --- | --- |
| `storage/dialects.test.ts:99–114` | A közös 1–9 mindkét adatbázison. Az 51–96. sorban lekért döntések és sorozatok válaszait egymással és a `storage/goldens/dialects.json` mintával veti össze. Az új migrációk automatikusan bekerülnek, a tárolt mintában változik a sorozat alakja. |
| `storage/triggers.test.ts:11–18` | A teljes közös 1–9 a kiválasztott dialektuson. A 68–101. sor a végleges jelöléstriggert és az opciós döntés pontos feladatmásolatát vizsgálja. A normál döntéshez továbbra sem tartozik sorozatadat. |
| `storage/fixtures.ts:9–35` | Saját 1 `first` → 2 `second` → 3 `review`. A `storage/commit.test.ts:15`, `storage/concurrency.test.ts:14`, `storage/durability.test.ts:20`, `storage/finalization.test.ts:15` és `storage/reopen.test.ts:15` a saját teszttáblákat használja. Az azonosítók más migrációkat jelentenek, ezért ez a lista önálló marad. |
| `storage/migrations.test.ts:11,12,16` | Először 2 → 1, amit a sorrendellenőrzés elutasít. Ezután a saját 1 → 2 → 3 fut, újranyitáskor a visszaadott lista üres. A teszt ellenőrzi a beszúrási sorrendet és a két `review` táblát is. |

Az önálló teszttáblák és hibát előidéző triggerek nem új Desk-sémák. Ilyen az `observed_intake` (`reviews/intake/video.test.ts:52–57`), a megjegyzés és jelölés visszagörgetési próbája (`reviews/marks/annotation.test.ts:179–184,204`), valamint a `storage/commit.test.ts:16–17` és a `storage/concurrency.test.ts:19` saját táblái.

## A beállítások külön migrációja

A [#545 beolvadása előtti felmérés](https://github.com/EggProject/easter-review-desk/issues/527#issuecomment-7969882962) óta is a `packages/contract/src/http/preferences/fields.ts:6` két kulcsa, a `theme` és a `mode` adja a felhasználói mezőket. A `src/auth/preferences/fields.ts:4–6` ezekből képezi a mezőleírást. A [Better Auth](https://better-auth.com/docs/concepts/database) saját `getMigrations` hívása fut a `src/auth/identity.ts:23,57–64` szerint.

Az `auth/preferences/migration.test.ts:25–49` előbb kiegészítő mezők nélküli fiókot és kulcsot hoz létre. Az `openPreferencesServer` az eseménykiszolgálót, majd az aktuális hitelesítést indítja (`auth/preferences/server.ts:36–49`). Az S3-ban a korábban hiányzó `language` oszlop értéke a régi fióknál `null`. A teljes válaszokat a régi és az új API-kulccsal, valamint újranyitáskor is ellenőrizni kell (`auth/preferences/migration.test.ts:48–61`, `auth/preferences/requests.test.ts:12–31,68–83`).

Az `auth/preferences/additional-field.test.ts:8–26` ma a `language` mezővel bizonyítja a bővíthetőséget. Ennek bevezetése után a próba külön tesztkulcsot igényel. A hitelesítés önálló próbái (`auth/identity.test.ts:16–25`, `auth/mcp.test.ts:16–18`, `auth/refresh.test.ts:66–67`) közvetlenül a hitelesítési adatbázist nyitják meg.

## A döntésnapló újraindításának előfeltétele

A `decision-history/serve.ts:54–58` újranyitás előtt meghívja a `decision-history/seed.ts:55–65` előkészítőt. A 64. sor a lezárás HTTP-válaszában a kész szöveget várja a `finished.note` mezőben. Az S4 üres `note` értékével ez megállítaná az előkészítést. A szerveroldali `apps/server/test/decision-history/seed.ts` ellenőrzésének az egyetlen változtatást kérő kép adatait kell összevetnie a `batch` tartalmával. A megjelenített szöveget továbbra is a `browser/decision-history/cases.ts:11–15` és a `browser/decision-history/decision-history.SPEC.ts:143` rögzíti.

## A leltár ellenőrzése

Az `apps/server/test/` 215 követett TypeScript-fájlja közül 20-ban szerepel közvetlen `migrate` hívás, összesen 22 helyen. Az öt alaplista és a nyolc kiegészítés mellett két kézi 6. lépés, egy történeti szelet, két teljes lista és négy saját tárolóhívás adja a többit. A hívások helyét a következő parancs listázza a rögzített revízión.

```sh
mise exec -- git grep -n -F 'migrate(' \
  83ce5396b89fafc83a632b37e96a9a5ddc5c972a -- apps/server/test/
```

A fogyasztókat a megnyitó segédek és HTTP-kiszolgálók hívásaihoz visszakövetett forráshelyek azonosítják. Ez a leltár a módosítás előtti állapotot rögzíti. A két új migráció eredményét az S4 próbái igazolják majd.
