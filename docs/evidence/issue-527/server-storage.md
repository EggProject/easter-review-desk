# Mely szövegeket írja az adatbázisba a szerver?

A [#527](https://github.com/EggProject/easter-review-desk/issues/527) 31. feltételéhez készült S1-leltár a [83ce5396b89fafc83a632b37e96a9a5ddc5c972a](https://github.com/EggProject/easter-review-desk/commit/83ce5396b89fafc83a632b37e96a9a5ddc5c972a) forrását rögzíti. A szerver két helyen állít elő és ment magyar feliratot. Az egyik az opció nélküli elutasítás, a másik a sorozat lezárása. Ha a követés folyamatban van, a szerver mindkét esetben a feladat eredményébe is bemásolja a döntést.

A sorszámok a #527 „Szerver által tárolt szövegek” táblázatára utalnak. Az útvonalak az [`apps/server/src`](https://github.com/EggProject/easter-review-desk/tree/83ce5396b89fafc83a632b37e96a9a5ddc5c972a/apps/server/src) mappából indulnak, kivéve a külön jelölt [`packages/contract/src`](https://github.com/EggProject/easter-review-desk/tree/83ce5396b89fafc83a632b37e96a9a5ddc5c972a/packages/contract/src) hivatkozásokat.

| Forrás | TypeScript-fájl | Ékezetes szöveget tartalmazó fájl | Ékezetes literál vagy teljes sablon | Ékezetes részlet |
| --- | ---: | ---: | ---: | ---: |
| `apps/server/src` | 169 | 18 | 42 | 44 |
| `packages/contract/src` | 54 | 0 | 0 | 0 |

## A döntésben tárolt szöveg

Az `Egyik sem` címke és a `rendben` sablonrész nem tartalmaz ékezetet. A táblázat a teljes sablonok mellett a képmegjegyzés helyét és a sorelválasztót is megmutatja.

| Forráshely | Szöveg vagy sablon | Besorolás és eredet |
| --- | --- | --- |
| `reviews/lifecycle/decide.ts:11` | `Egyik sem` | 1. A `rejected` eredménynél a szerver pótolja az üres címkét, ha nincs `optionId`. A választott opció címkéje az ügynök adata. |
| `reviews/batch/finish.ts:20` | `${String(frames.length - changed.length)} rendben, ${String(changed.length)} változtatás kell` | 2. A szerver a végleges képeredmények két darabszámából képez mondatot. |
| `reviews/batch/finish.ts:22` | `${frame.page}, ${String(frame.shot.width)}` | 3. Az oldalnév az ügynök adata. A szélesség a beküldött `image.width` számértéke. |
| `reviews/batch/finish.ts:24` | `${place}: ${frame.note}` | 3. A szerver a helyhez fűzi a felhasználó képmegjegyzését, ha van. |
| `reviews/batch/finish.ts:26` | `${place}, ${String(marker.n)}. jelölés: ${marker.note}` | 3. A szerver hozzáadja a `jelölés` szót. A sorszám a mentett `n`, a megjegyzés a felhasználóé. |
| `reviews/batch/finish.ts:28` | `"\n"` | 3. A szerver sortöréssel kapcsolja össze az előző sorokat. |

A `reviews/batch/read.ts:18–39` a kör képsorrendjét és a beküldött szélességet adja. A `reviews/marks/rows.ts:22–35` a kör saját jelöléseit sorszám szerint olvassa.

A `reviews/batch/finish.ts:18–33` csak a `change` képekhez készít sorokat, képenként előbb a kép megjegyzésével, utána a hozzá tartozó felhasználói jelölésekkel. Az ügynöki jelölés kimarad. A `review_intake.decision_id` köti a döntést ehhez a körhöz.

## Válaszok, figyelmeztetések és parancssori szövegek

A szerver az alábbi üzeneteket nem írja az adatbázisba. Az 5. sorhoz mind a négy beküldési hiba szerepel. A 7. sor sablonja két ékezetes részletből áll.

| Forráshely | Szöveg vagy sablon | Besorolás és cél |
| --- | --- | --- |
| `auth/identity.ts:46` | `A belépés átmenetileg zárolva van.` | 4. A Better Auth `FORBIDDEN` hibája. A kísérletszámláló csak a címet, a számlálót és a lejáratot menti. |
| `submissions/media.ts:13` | `A screenshot is required.` | 5. Üres jelöléslista, `missing-or-invalid-screenshot`. |
| `submissions/media.ts:21` | `Hiányzó jelöléskép` | 5. Érvénytelen kép, `missing-or-invalid-screenshot`. |
| `submissions/save.ts:15` | `Assignment targets must be non-empty.` | 5. Üres cél, `empty-assignment-target`. |
| `submissions/assign.ts:13` | `A session or issue is required.` | 5. Hiányzó vagy hibás hozzárendelés, `empty-assignment-target`. |
| `reviews/intake/media.ts:39` | `${String(width)}-nak jelölve, ${String(picture.measuredWidth)} képpontnak mérve` | 7. Szélességeltérés a feltöltés `warnings` listájában. A mérés számai bekerülnek a médiaadatokba. |
| `auth/seed.ts:9` | `A parancshoz e-mail-cím és interaktív terminál kell.` | 9. A parancssori bemenet ellenőrzése. |
| `auth/seed.ts:17` | `Jelszó` | 9. A terminál rejtett beviteli mezőjének felirata. |
| `auth/seed.ts:20` | `Az adminisztrátor nem hozható létre. Ellenőrizd a címet és a jelszót. A cím már foglalt lehet.` | 9. Fióklétrehozási hiba a terminálon. |
| `auth/seed.ts:22` | `Az adminisztrátor létrejött.` | 9. A parancs sikerjelzése. |

A 6. sorban a `packages/contract/src/http/reviews/responses.ts:13–18,49–54` a `ReviewNotFound` és `Refused` hibakódokat írja le. A `http/marks/annotation.ts:13–16` és a `http/intake/upload.ts:26–34` csak a hibaválasz `detail` mezőjét állítja elő. Az 5. sor két kódját a `packages/contract/src/http/submissions/responses.ts:4–9` határozza meg.

A 8. sorban az `events/arrival.ts:8–19` a böngésző `reason` értékét veszi át, vagy elérhetetlen böngészőnél maga ad indokot. Az eredmény átmenetileg a memóriában marad. A `mcp/tools/review-send/delivery.ts:17` a figyelmeztetésekhez fűzi az indokot. A 7. és a 8. sor a `mcp/tools/review-send/register.ts:45` válaszában találkozik.

## Az MCP saját üzenetei

Az alábbi 33 ékezetes forráshely és az ékezet nélküli opcióhiba a 9. sorhoz tartozik. A `mcp/tools/review-annotate/mark-request.ts:73` két ékezetes sablonrészt tartalmaz, így itt összesen 34 részlet van. A `mcp/tools/review-send/delivery.ts` két hibaszövegét maga az MCP állítja elő, a böngészőből átvett indok a 8. sorhoz tartozik.

| Forráshely | Szöveg vagy sablon | Besorolás és cél |
| --- | --- | --- |
| `mcp/media/download/mark-pictures.ts:10` | `${src}: a kivágott kép nem olvasható. HTTP ${String(response.status)}.` | 9. Kivágott kép letöltési hibája. |
| `mcp/media/download/mark-pictures.ts:12` | `${src}: a kivágott kép nem olvasható. A kép üres.` | 9. Üres kép. |
| `mcp/media/upload/send.ts:18` | `${meta.reviewId}: ismeretlen tétel.` | 9. Feltöltéskor hiányzó tétel. |
| `mcp/tasks/decision.ts:18` | `${id}: ismeretlen döntés.` | 9. Hiányzó döntés. |
| `mcp/tools/decisions-search/register.ts:24` | `DecisionQueryFailed: A döntések lekérdezése sikertelen (HTTP ${String(response.status)}).` | 9. Sikertelen keresés. |
| `mcp/tools/review-annotate/annotate.ts:15` | `a jelölés nem illik a tételhez` | 9. A `kind` elutasítás indoka. |
| `mcp/tools/review-annotate/annotate.ts:16` | `a jelölés jegyzete nem lehet üres` | 9. A `note` elutasítás indoka. |
| `mcp/tools/review-annotate/annotate.ts:17` | `a tétel már nem várakozik` | 9. A `status` elutasítás indoka. |
| `mcp/tools/review-annotate/annotate.ts:18` | `ez a jelölés nem írható át` | 9. Az `author` elutasítás indoka. |
| `mcp/tools/review-annotate/annotate.ts:19` | `ismeretlen javaslat` | 9. Az `option` elutasítás ékezet nélküli indoka. |
| `mcp/tools/review-annotate/annotate.ts:20` | `üres indok` | 9. A `reason` elutasítás indoka. |
| `mcp/tools/review-annotate/annotate.ts:21` | `a tétel még nincs átnézve` | 9. Az `unreviewed` elutasítás indoka. |
| `mcp/tools/review-annotate/annotate.ts:22` | `a tétel közben új kört kapott` | 9. A `round` elutasítás indoka. |
| `mcp/tools/review-annotate/annotate.ts:23` | `a jelölés száma már foglalt` | 9. A `number` elutasítás indoka. |
| `mcp/tools/review-annotate/annotate.ts:27` | `${reviewId}: ismeretlen tétel.` | 9. Hiányzó tétel. |
| `mcp/tools/review-annotate/annotate.ts:47` | `jelölés vagy megjegyzés` | 9. A hibás művelet neve. |
| `mcp/tools/review-annotate/annotate.ts:49` | `Jelölés mentve.` | 9. Jelölés visszaigazolása. |
| `mcp/tools/review-annotate/annotate.ts:50` | `Megjegyzés mentve.` | 9. Hozzászólás visszaigazolása. |
| `mcp/tools/review-annotate/mark-request.ts:34` | `${String(mark.n)}: a(z) ${kind} tételhez ez a jelölés nem illik.` | 9. Eltérő tételtípus. |
| `mcp/tools/review-annotate/mark-request.ts:73` | `${String(mark.n)}: a(z) „${quote}” idézet nem található a(z) ${side} szövegben.` | 9. Hiányzó idézet. |
| `mcp/tools/review-follow/register.ts:37` | `${review_id}: ismeretlen tétel.` | 9. Követéskor hiányzó tétel. |
| `mcp/tools/review-follow/register.ts:40` | `${review_id}: a követés leállt.` | 9. Megszakadt követés. |
| `mcp/tools/review-get/markers.ts:15` | `${String(n)}: a kivágott kép nem olvasható.` | 9. Hiányzó kivágás. |
| `mcp/tools/review-get/read.ts:34` | `${review_id}: ismeretlen tétel.` | 9. Lekéréskor hiányzó tétel. |
| `mcp/tools/review-send/delivery.ts:15` | `Az értesítés másik tételhez tartozik.` | 9. Eltérő értesítési azonosító. |
| `mcp/tools/review-send/delivery.ts:19` | `Az értesítés eredménye nem érhető el. ${cause instanceof Error ? cause.message : String(cause)}` | 9. Értesítési hiba a `warnings` listában. |
| `mcp/tools/review-withdraw/withdraw.ts:13` | `üres indok` | 9. A `reason` elutasítás indoka. |
| `mcp/tools/review-withdraw/withdraw.ts:14` | `a tétel már nem vonható vissza` | 9. A `status` elutasítás indoka. |
| `mcp/tools/review-withdraw/withdraw.ts:23` | `${input.review_id}: ismeretlen tétel.` | 9. Visszavonáskor hiányzó tétel. |
| `mcp/tools/review-withdraw/withdraw.ts:26` | `Tétel visszavonva.` | 9. A visszavonás visszaigazolása. |
| `mcp/tools/submission-assign/register.ts:12` | `Hozzárendelve.` | 9. Hozzárendelés visszaigazolása. |
| `mcp/tools/submission-assign/register.ts:28` | `${submission_id}: munkamenet vagy issue megadása kötelező.` | 9. Hiányzó hozzárendelési cél. |
| `mcp/tools/submission-assign/register.ts:38` | `${submission_id}: a beküldés nem található.` | 9. Hiányzó beküldés. |
| `mcp/tools/submissions-list/snapshot.ts:24` | `${path}: Hiányzik az állapotkép.` | 9. Hiányzó állapotkép. |

A 9. sor további diagnosztikai üzeneteit a `reviews/intake/stage.ts:28–41,94` és az `uploads/archive/entry-rules.ts:21–33` példázza. A feltöltési és archívumhibák szövege sem kerül az adatbázisba.

## Adatbázis-írások

Az `apps/server/src` 18 fájljában 13 `INSERT` és 11 önálló `UPDATE` utasítás található. Három beszúrásnak van `DO UPDATE` ága. A táblázatok az ütközéskor módosuló oszlopokat is felsorolják. Azok az azonosítók és állapotok is gépi adatok, amelyeket a kérésből vesz át a szerver.

### Beszúrások

A szerver az alábbi 13 helyen ír új sort. A vegyes tartalmú oszlopoknál külön szerepel a szöveg és a gépi adatok eredete.

| Forráshely | Tábla és írt oszlopok | Besorolás és eredet |
| --- | --- | --- |
| `auth/attempts.ts:12` | `desk_attempt(email, attempts, until_ms)` | A felhasználó kisbetűsített e-mail-címe a számláló kulcsa (`auth/identity.ts:46`). Gépi adat az induló 1 és az aktuális időből számított lejárat. |
| `reviews/batch/finish.ts:38` | `review_decision(id, review_id, review_title, issue_key, session_id, outcome, option_label, note, at)` | 2. Az `option_label` megadja, hány kép van rendben, és hánynál kell változtatás. 3. A `note` az összeállított megjegyzés. A cím az ügynöké. Gépi adat a négy azonosító, az eredménykód és az időbélyeg. |
| `reviews/batch/results.ts:29` | `review_frame_result(review_id, round, frame_id, verdict, note)` | A `note` a felhasználó képmegjegyzése vagy `NULL`. Gépi adat a tétel, kör és kép kulcsa, valamint az `ok` vagy `change` kód. A lezárás a saját jelölésből következő `change` értéket is rögzíti (`reviews/batch/read.ts:30–31`). |
| `reviews/intake/save.ts:37` | `review_identity(id)` | Gépi adat az új tétel `randomUUID()` hívással képzett azonosítója a 33. sorból. |
| `reviews/intake/save.ts:40` | `review_round(review_id, n, at, summary)` | Az ügynök összefoglalója vagy üres szöveg. Gépi adat a tételazonosító, az előző legnagyobb sorszámot követő körszám és az időbélyeg. |
| `reviews/intake/save.ts:47` | `review_intake(review_id, n, page, content, media)` | A `page` és a `content` szövegei az ügynök feltöltéséből jönnek. Gépi adat a tétel és kör kulcsa, a `content` azonosítói, típuskódjai, méretei és a `media` fájladatai. A `warnings` nincs a két kódolt értékben. |
| `reviews/lifecycle/comment.ts:15` | `review_comment(review_id, n, author, text, at)` | A `text` a felhasználó vagy az ügynök hozzászólása. Gépi adat a tétel kulcsa, a következő sorszám, az `author` szerepkód és az időbélyeg. |
| `reviews/lifecycle/decide.ts:36` | `review_decision(id, review_id, review_title, issue_key, session_id, outcome, option_id, option_label, note, at)` | 1. Az `option_label` az elutasítás pótolt címkéje, az ügynök opciócímkéje vagy üres. A cím az ügynöké, a `note` a felhasználóé. Gépi adat az öt azonosító, az eredménykód és az időbélyeg. |
| `reviews/lifecycle/open-round.ts:9` | `review_lifecycle(review_id, status, kind, title, issue_key, session_id, options)` | A cím és az `options[].label` az ügynöké. Gépi adat a tétel, az ügy, a munkamenet és az opciók azonosítója, a típuskód és a `waiting-user` állapot (`reviews/lifecycle/item.ts:7–15`). |
| `reviews/marks/write.ts:39` | `review_mark(id, review_id, round, n, marker, capture)` | A `marker` jegyzete, idézete és kijelölt szövege a felhasználó vagy az ügynök adata. Gépi adat a két azonosító, a kör és jelölés sorszáma, a cél, a koordináták, a megjelenés kódjai, az ügynöki szerep és idő, valamint a `capture` fájlhivatkozása. |
| `sessions/store.ts:10` | `session(id)` | Gépi adat a munkamenet azonosítója. A `DO NOTHING` meglévő azonosítónál semmit sem ír. |
| `submissions/save.ts:25` | `submission(id, page_url, page_title, sent_at, marks, issue_key, session_id)` | Az oldal címe, URL-je és a `marks[].note` a felhasználó beküldése. Gépi adat a három azonosító, az időbélyeg, a színkód, a képméretek, a koordináták és a fájl útvonala (`submissions/media.ts:18–24`). |
| `tasks/follow.ts:22` | `follow_task(task_id, review_id, n, title, created_at, last_updated_at)` | A `title` az ügynök tételcímének másolata. Gépi adat a tételazonosító, a sorszám, a kettőből képzett feladatkulcs és a két időbélyeg. Az alapállapot `working`, a `result` kezdetben `NULL` (`tasks/migrations/tasks.ts:16–19`). |

A `review_intake.content` tartalmát a `packages/contract/src/http/reviews/requests.ts:156–198` határozza meg. A cím, a kérdés, az összefoglaló, a címkék, az opcióleírások, az oldalnevek, az összehasonlított szövegek és a feltöltött jelölések szövegei a beküldőtől jönnek. Egyetlen kép esetén az MCP a fájlnevet használja címkeként (`mcp/tools/review-send/metadata.ts:25–29`). A `reviews/intake/media.ts:10–13,35–50` a fájlútvonalat, a tárolási nevet, az ellenőrzőösszeget és a mért méreteket kódolja a `media` mezőbe.

### Frissítések ütközéskor

Az alábbi három `ON CONFLICT` ág a beszúrásban megadott kulcsot megtartja. Minden `DO UPDATE` ág a hozzá tartozó beszúrás része.

| Forráshely | Tábla és módosított oszlopok | Besorolás és eredet |
| --- | --- | --- |
| `auth/attempts.ts:14` | `desk_attempt(attempts, until_ms)` | Gépi adat a lejárat alapján újraindított vagy növelt számláló és az új lejárat. A 15–17. sor szabja meg a feltételt. |
| `reviews/batch/results.ts:31` | `review_frame_result(verdict, note)` | Az `excluded` sorból érkezik a gépi eredménykód és a felhasználó megjegyzése vagy `NULL`. |
| `reviews/lifecycle/open-round.ts:11` | `review_lifecycle(status, kind, title, issue_key, session_id, options)` | Az `excluded` sorból érkezik az ügynök által megadott tételcím és az opciócímkék, valamint a gépi állapot, típus, ügy-, munkamenet- és opcióazonosítók. |

### Önálló frissítések

A 11 `UPDATE` közül kettő trigger törzsében van. A `follow_task` frissítésének négy különböző bemenetét a következő táblázat bontja ki.

| Forráshely | Tábla és módosított oszlopok | Besorolás és eredet |
| --- | --- | --- |
| `reviews/batch/finish.ts:35` | `review_round(outcome, note)` | 3. A `note` a képek és jelölések összeállított szövege. Az `outcome` gépi eredménykód, amelyet a változtatást kérő képek száma határoz meg. |
| `reviews/batch/finish.ts:42` | `review_lifecycle(status)` | Gépi állapotkód. A 41. sor az eredményből `decided` vagy `waiting-agent` értéket képez. |
| `reviews/intake/migrations/intake.ts:24` | `review_intake(decision_id)` | Gépi kapcsolat. A trigger az új döntés `NEW.id` értékét menti a tétel aktuális köréhez. |
| `reviews/lifecycle/decide.ts:30` | `review_round(outcome, note)` | A `note` a felhasználó megjegyzése. Az `outcome` a döntési kérés gépi eredménykódja. |
| `reviews/lifecycle/decide.ts:40` | `review_lifecycle(status)` | Gépi állapotkód. A 39. sor elfogadáskor `decided`, máskor `waiting-agent` értéket ad. |
| `reviews/lifecycle/withdraw.ts:21` | `review_lifecycle(status, withdrawal_reason, withdrawn_at)` | A `withdrawal_reason` a kérésben kapott indok (`http/lifecycle/withdraw.ts:7–8`). Az MCP-ben az ügynök adja meg (`mcp/tools/review-withdraw/withdraw.ts:18–22`). Gépi adat a `superseded` állapot és az időbélyeg. A 17–19. sor csak létező oszlopnál ír időt. |
| `reviews/marks/edit.ts:16` | `review_mark(marker)` | A felhasználó módosítja a jegyzetét és a megjelenés gépi kódjait. A többi értéket a szerver az előző jelölésből veszi át. Az ügynöki jelölést a `reviews/marks/writable.ts:18–20` kizárja. |
| `submissions/assign.ts:16` | `submission(issue_key, session_id)` | Gépi adat az ügy és a munkamenet hivatkozása. A hiányzó érték `NULL` lesz. |
| `tasks/cancel.ts:15` | `follow_task(status, result, last_updated_at)` | Gépi adat a `cancelled` feladatállapot, a `result.status` mező `stopped` kódja és a megszakítás időbélyege. |
| `tasks/migrations/task-updated-at.ts:9` | `follow_task(last_updated_at)` | Gépi adat a meglévő `created_at` időbélyeg másolata a 8. migrációban. |
| `tasks/migrations/tasks.ts:59` | `follow_task(status, last_updated_at, result)` | 1–3. Döntéskor a `result.decision` a tárolt döntést másolja. A többi ág hozzászólásokat vagy állapotkódot ment. Gépi adat a `completed` állapot és a 8. migrációtól az esemény ideje. |

### Triggerek és a követési feladat eredménye

A hét `AFTER` előfordulás a kiváltó eseményt nevezi meg. A `tasks/migrations/tasks.ts:51–60` közös frissítése a még `working` állapotú feladatot zárja le. Az időt a `tasks/migrations/task-updated-at.ts:10–15` által újralétrehozott triggerek töltik ki.

| Forráshely | Esemény | Hatás és besorolás |
| --- | --- | --- |
| `reviews/batch/migrations/batch.ts:23` | `AFTER INSERT ON review_mark` | Az 5. migrációban a trigger a kép korábbi `ok` állapotát törli a `review_frame_result` táblából. A feltétel gépi képazonosító és eredménykód. |
| `reviews/batch/migrations/owner-marks.ts:12` | `AFTER INSERT ON review_mark` | A 6. migrációtól ugyanez a törlés csak a `user` szerepkódú jelölésre fut. A hiányzó szerep alapértéke `user`. |
| `reviews/intake/migrations/intake.ts:22` | `AFTER INSERT ON review_decision` | A 24. sor gépi döntésazonosítót rögzít az aktuális körben. |
| `tasks/migrations/tasks.ts:64` | `AFTER INSERT ON review_decision` | 1–3. A `result.decision.optionLabel` és `result.decision.note` a mentett értékeket másolja. A `comments` az összes hozzászólás. Gépi adat a `decided` kód és a döntés ideje. |
| `tasks/migrations/tasks.ts:73` | `AFTER INSERT ON review_comment` | Felhasználói hozzászóláskor a `result.comments` mindkét szerző hozzászólásait tartalmazza. Gépi adat a tétel aktuális állapotkódja és a hozzászólás ideje. |
| `tasks/migrations/tasks.ts:82` | `AFTER UPDATE OF status ON review_lifecycle` | Gépi adat a `superseded` állapotból képzett `withdrawn` kód és a visszavonás ideje. Az indok kimarad. |
| `tasks/migrations/tasks.ts:89` | `AFTER INSERT ON review_intake` | Újabb körnél a `result.comments` mindkét szerző hozzászólásait tartalmazza. Gépi adat a `waiting-user` kód és a kör ideje. |

A `tasks/migrations/tasks.ts:25–44` két nézetet hoz létre. A `follow_comments` a hozzászólások szövegét, azonosítóját, szerzőkódját és idejét adja vissza. A `follow_decision` a döntés fenti mezőit adja, a hiányzó `optionId` kimarad. Az azonnali követés ugyanezeket a nézeteket olvassa (`tasks/immediate.ts:19–22`), és új feladatsor nélkül tér vissza (`tasks/follow.ts:14–15`).

## A tárolt döntés olvasói

A `packages/contract/src/domain/decision.ts:4` szövegként adja meg az `optionLabel` és a `note` mezőt. Az 1–3. sorhoz tartozó feliratot az eredeti forrásban az alábbi útvonalak adják tovább.

| Forráshely | A címke és a megjegyzés útja |
| --- | --- |
| `reviews/lifecycle/read.ts:30–40`, `queries/decision-records.ts:29`, `queries/decision-detail.ts:66` | A `decisionOptionLabel` olvasáskor is pótolja a régi, üres címkét opció nélküli elutasításnál. A tárolt érték érintetlen marad. A kör története a `review_round.note` értékét olvassa. |
| `queries/search-decisions.ts:13–19`, `mcp/tools/decisions-search/register.ts:27` | A keresés a feloldott címkét és a megjegyzést is vizsgálja. Mindkét mező bekerül a találatba és a `decisions_search` válaszába. |
| `reviews/intake/earlier-decisions.ts:12–20`, `mcp/tools/review-send/register.ts:45` | A `review_send` a tárolt címkét és megjegyzést adja vissza a `previousDecisions` listában. A régi üres címke itt üres marad. |
| `reviews/batch/read-decision.ts:15–30` | Az archivált sorozat a döntés címkéjét és megjegyzését a hozzá kapcsolt kör képeredményeivel együtt adja vissza. |
| `mcp/tools/review-get/read.ts:57–62`, `mcp/tasks/decision.ts:33–39` | A `review_get` és a `review_follow` döntésválaszában szerepel az összeállított `note` és a képek saját megjegyzése. Az `optionLabel` mező kimarad. |

A beállításokat a Better Auth kezeli. Az `auth/preferences/handler.ts:17–23` a kérésből ellenőrzött értékeket adja át az `updateUser` hívásnak. A `packages/contract/src/http/preferences/fields.ts:3–6` szerint a `theme` témaazonosító, a `mode` megjelenítési mód kódja. Mindkettő gépi adat.

A `runtime/migrations.ts:12–22` utolsó migrációja a `sessions`, azonosítója 9 (`sessions/migrations/sessions.ts:14`).

## A leltár ellenőrzése

A [Git fájlobjektumaiból](https://git-scm.com/docs/git-cat-file) olvasott 223 fájlt a [TypeScript 6.0.3 fordítói API-jával](https://github.com/microsoft/TypeScript/wiki/Using-the-Compiler-API) lehet bejárni. A `createSourceFile` elkészíti a szintaxisfát. A `forEachChild` rekurzív bejárásával összegyűjtött karakterláncok és sablonrészek dekódolt értékében [NFD-felbontás](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/String/normalize) után a `\p{M}` Unicode-kategória jelzi a kombináló jeleket. A leltár az eredeti szöveget mutatja.

A 42 forráshelyen 22 karakterlánc és 20 sablon szerepel. Két sablonban két-két ékezetes részlet van.

Az eredeti fájllistát és a találatok helyét a [git grep](https://git-scm.com/docs/git-grep) és a következő parancsok segítségével ellenőrizheted.

```sh
revision=83ce5396b89fafc83a632b37e96a9a5ddc5c972a
mise exec -- git ls-tree -r --name-only "$revision" -- \
  apps/server/src packages/contract/src
mise exec -- git grep -nE '[ÁÉÍÓÖŐÚÜŰáéíóöőúüű]' "$revision" -- \
  apps/server/src packages/contract/src
mise exec -- git grep -nE 'Egyik sem|rendben' "$revision" -- \
  apps/server/src packages/contract/src
mise exec -- git grep -nwE 'INSERT|UPDATE' "$revision" -- apps/server/src
```

A 35 találat között 13 beszúrás, 11 frissítés, 3 feltételes frissítési ág és 7 triggeresemény van. A fennmaradó találat egy példa a `storage/sql/trigger.ts:6` megjegyzésében. A besorolást az [SQLite INSERT](https://www.sqlite.org/lang_insert.html), az [SQLite UPDATE](https://www.sqlite.org/lang_update.html), a [PostgreSQL ON CONFLICT](https://www.postgresql.org/docs/current/sql-insert.html) és a [PostgreSQL triggerek](https://www.postgresql.org/docs/current/trigger-definition.html) leírása alapján ellenőrizheted.
