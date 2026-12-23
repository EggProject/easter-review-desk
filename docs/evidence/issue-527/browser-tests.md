# #527 · S1 · Böngészős próbák és a beállítások válasza

A leltár alapja a [main `83ce5396`](https://github.com/EggProject/easter-review-desk/tree/83ce5396b89fafc83a632b37e96a9a5ddc5c972a/packages/test-kit/browser). A rövid fájlnevek a `packages/test-kit/browser/` alól értendők. Az S9 előtti sorok külön hivatkozást kaptak. A számok forráshelyeket jelölnek. A leltár statikus, az új fordítások jóváhagyása és a próbák futtatása külön lépés.

| Mit rögzít a próba? | Helyek | A #527 szempontja |
| --- | ---: | --- |
| Nyers hibakódot a képernyőn | 18 | A jóváhagyandó szöveghez kell kötni az ellenőrzést. |
| Nyers szerverüzenetet a képernyőn | 5 | A válasz és a felirat külön ellenőrzést igényel. |
| Angol shadcn-gombnevet | 2 | Az akadálymentes név alapján történő kattintás marad. |
| A beállítások teljes HTTP-válaszát | 17 | A két meglévő mező értékét megőrző, hárommezős összehasonlítás szükséges. |

## A 25 felületi hely

A második oszlopban a jelenlegi egyezés áll. A perjelekkel írt minták csak a kódot keresik az értesítésben. A behelyettesített szövegek mellett a változó forrása is szerepel. A harmadik oszlop az okot azonosítja. A kiváltó válasz, a HTTP-állapot, a hibajelzés és a felhasználói művelet továbbra is az adott próbához tartozik.

### Nyers kód az értesítésben

| Hely | Régi szöveg vagy minta | Kiváltó adat és ellenőrzés |
| --- | --- | --- |
| `decision-panel/decision-panel.SPEC.ts:388,542` | `A döntést a szerver elutasította: status (409)` | A 382. és 539. sor ellenőrzi a 409-et. |
| `decision-panel/decision-panel.SPEC.ts:431` | `A megjegyzést a szerver elutasította: author (409)` | 425. sor, 409. A válaszokat a `decision-panel/serve.ts:209,222,230` készíti. |
| `batch-results/draft-guards.spec.ts:229,706` | `/unreviewed/` | 219., 685. sor, 409. A 228. és 705. sorban `A döntés nem mentődött`. |
| `batch-results/draft-guards.spec.ts:262,1007` | `/status/` | 252., 986. sor, 409. A 261. és 1006. sorban `Nem sikerült menteni`. |
| `batch-results/snapshot-release.spec.ts:171` | `A döntést a szerver elutasította: status (409)` | Az értesítés tartalmazza a szöveget. |
| `batch-marking/write-error.spec.ts:30–31` | `A jelölést a szerver elutasította: note (409)` | A 18. sorban szóközből áll a megjegyzés. |
| `image-pair/image-pair.spec.ts:1423` | `A jelölést a szerver elutasította: status (422)` | 1410. sor, itt a státusz 422. |
| `image-pair/image-pair.spec.ts:1663` | `A jelölés törlését a szerver elutasította: author (409)` | A `${reason}` értéke az 1624. sorból jön. 1631. sor, válasz. 1658. sor, státusz. |
| `image-variants/image-variants.spec.ts:891,960` | `A jelölést a szerver elutasította: status (409)` | 880–881. sor, `${reason}`. 930., 945. sor, második eset. A 960. sor a `hasText` szűrőt használja. |
| `image-variants/image-variants.spec.ts:1393` | `A jelölés törlését a szerver elutasította: author (409)` | 1377–1378. sor, `${reason}` és válasz. |
| `video-marks/video-marks.spec.ts:1303` | `A jelölést a szerver elutasította: status (409)` | 1296. sor, válasz. Az 1301. sorban `A jelölés mentése nem sikerült`. |
| `text-diff/text-diff.spec.ts:759` | `A jelölést a szerver elutasította: kind (409)` | A 750–751. sorban 409 és `{"_tag":"Refused","reason":"kind"}`. A szűrő `hasText`. |
| `live-state/live-state.spec.ts:153` | `Refused: status` | A 151–152. sorban külön állítás a 409-re és a `{"_tag":"Refused","reason":"status"}` válaszra. Pontos szövegegyezés a 153. sorban. |
| `theme-screens/scenes/shell.ts:20` | `A döntést a szerver elutasította: status (409)` | 16. sor, 409 és `status`. A 21. sor a teljes láthatóságot kéri. A `theme-screens/screens.spec.ts:72–74` a `hibaertesites` képet ellenőrzi mindkét témában, világos és sötét módban. |

A két rövid mintához tartozó teljes szöveg `A döntést a szerver elutasította: unreviewed (409)` és `A döntést a szerver elutasította: status (409)`. A szöveg útja az `apps/web/src/components/review/` alatt a `batch/batch-result.tsx:138,172–176`, a `batch/batch-detail.tsx:43` és a `refusal-error.ts:6–10,19–25`.

Az olvashatatlan válasz külön eset. A `decision-panel/decision-panel.SPEC.ts:467,492` ma `A döntést a szerver elutasította (409)` és `A megjegyzést a szerver elutasította (409)` szöveget vár, az `image-pair/image-pair.spec.ts:1462` pedig `A jelölést a szerver elutasította (409)` szöveget. Ezekben nincs nyers hibakód a mondatba illesztve. A HTTP-szám és a magyar mondat megőrzendő.

### Nyers üzenet a választestből

| Felületi hely | Régi szöveg | A válasz külön ellenőrzése vagy előállítása |
| --- | --- | --- |
| `decision-history/decision-history.SPEC.ts:164–165` | `A döntések most nem érhetők el.` | A 159–161. sor 503-as JSON-válaszának `message` mezője. A 164. sor a szöveggel szűr, a 165. a láthatóságot várja. A 166–169. sorban a hibajelzés és a `Betűköz` keresés is fontos. A keresési kérés felismerése ma a `?text=` kezdettől függ. |
| `frame-messages/frame-messages.spec.ts:1061` | `A keret ellenőrzése hibás` | 1053. sor, 500-as `text/plain` választest. Az 1057–1060. sor az `A HTML keret ellenőrzése nem sikerült` címet és a hibajelzést is ellenőrzi. |
| `live-page-submit/refusal.spec.ts:70,72,73` | `Hiányzó jelöléskép` | A 32. sor a `refusalReason` forrása. Az 57–66. sorban a 400-as válasz `_tag` értéke `SubmissionInputRefused`, a `reason` értéke `missing-or-invalid-screenshot`, a `message` a régi szöveg. A panel `textContent` értékét a 70. és 72. sor a konstanssal, a 73. sor a `refusal.message` értékével veti össze. A 74–76. sor a megjelenést ellenőrzi. |

### Akadálymentes gombnév

| Hely | Régi név | Művelet |
| --- | --- | --- |
| `arrival-notification/arrival-notification.spec.ts:393` | `Close toast` | Az első értesítés bezárása. |
| `extension-flows/history.spec.ts:178` | `Close toast` | A megerősítés bezárása a korábbi kör megnyitása előtt. |

Mindkettő `getByRole("button", { name: "Close toast" }).click()` hívás. A név forrása `apps/web/src/components/ui/toast.tsx:67`. A többi angol shadcn-szövegre és a videó billentyűsúgójára nem találtam közvetlen név- vagy szövegegyezést a böngészős állításokban. A `product-docs/walkthrough.ts:118` által keresett `Close side panel` a Chrome saját vezérlője.

### Elkülönített gépi adatok és meglévő magyar hibaszövegek

- `arrival-notification/arrival-notification.spec.ts:134,251,280,359`, `arrival-report/arrival.spec.ts:68,93,100`, `review-send/notification.spec.ts:20–22` az értesítés eredményét ellenőrzik. Az előforduló indokok `Permission was not requested.`, `Permission was denied.`, `Notifications are unavailable.` és `No browser reported the notification outcome.`. Ezek az értesítésjelentéshez és az MCP-hez tartoznak.
- `submissions/submissions.spec.ts:298` a hibaválaszba teszi az `Internal server error` szöveget. A 308. sorban `A hozzárendelés nem mentődött.` látható, a 234. és 255. sor 404 esetén `A beküldés nem található.` szöveget vár.
- `live-page-submit/credentials.spec.ts:42,50,52`, `extension-flows/preferences.spec.ts:141,150–151` és `theme-screens/scenes/extension-panel.ts:100` az `API-kulcs (HTTP 401)`, `HTTP 401` és `nem érhető el` állapotokat vizsgálják. A HTTP-szám a helyi hibaüzenet része.

A `live-state/probe.jsx:71` saját `Save decision` gombjára a `live-state/live-state.spec.ts:65,151` kattint. A termék által írt értesítés az `apps/web/src/lib/remote/desk-writes.ts:21–24` útvonalon keletkezik.

### A termék angol vagy vegyes címkéi

A fenti 25 hely számába csak a nyers hibák és a shadcn-név tartoznak. Ha a terminológia változik, az érintett próbákat és a külső referenciafájlokat külön kell egyeztetni. A `goldens/` előtag alább a `packages/test-kit/goldens/` könyvtárat jelöli.

| Mai érték | Hivatkozó állítás, adat vagy vezérlő |
| --- | --- |
| `Issue`, `Session` | `decision-panel/decision-panel.SPEC.ts:674–675`, `session-announcement/announcement.spec.ts:39,63`, `inbox/inbox.spec.ts:323,329,334,341,358,606`. |
| `Issue` | `decision-history/decision-history.SPEC.ts:77`, `review-flows/shell-navigation/decisions.spec.ts:56,78`, `goldens/review-flows/shell-navigation/shell.ts:8`, `app-routes/reference.spec.ts:170,173`, `goldens/app-routes/prototype.json:27,30`. |
| `Issue` a hozzárendelésben | `extension-flows/cards.ts:116`, `extension-flows/submissions.spec.ts:141`, `submissions/submissions.spec.ts:69,77,118,129,133,142,168,187,239,241,279,302,309`. |
| `/^1Agent/u`, `Agent · Utána`, `Agent · Régi`, `Agent` | Sorrendben `app-routes/synchronization.spec.ts:422`, `image-marks/image-marks.spec.ts:333`, `review-changes/review-changes.spec.ts:74`, `video-marks/video-marks.spec.ts:660`. |
| `Agent` a HTML-jelölésnél | `html-variants/marks.spec.ts:15,97,126,140,149,162`, `extension-flows/marks.spec.ts:292–294,350,378,390,406,443`, `goldens/extension-flows/marks.ts:14–15`, `goldens/extension-flows/prototype.ts:925,931,946,952,970,976`. |
| `Agent · Javasolt szöveg` | `review-flows/ordinary-viewers/marks.ts:438`, `goldens/review-flows/ordinary-viewers/marks.ts:20`. |
| `Jelölések 1 Agent Nézd meg a heti oszlopdiagramot a mobil vezérlőpulton.` | `review-flows/batch/batch.spec.ts:209`, `goldens/review-flows/batch/batch.ts:65`. |
| `HTML mockup` | `html-variants/html-variants.spec.ts:164`, `html-viewer/html-viewer.spec.ts:159`, `extension-flows/html.spec.ts:26,187–190`, `extension-flows/variants.spec.ts:143,152,239,243–245,283`, `goldens/extension-flows/scenes.ts:17`, `goldens/extension-flows/prototype.ts:350,353,369,371,387,389`. |

## Döntések és sorozatok

### Tárolt érték, HTTP-válasz és esemény

| Hely | Régi állítás vagy bemenet | S4-ben ellenőrizendő |
| --- | --- | --- |
| `app-routes/archive.spec.ts:37,290–292,327–331` | A POST és az archivált részletek teljes válaszában `optionLabel: noOption`, ahol a `noOption` értéke `Egyik sem`. | Opció nélküli elutasításnál mindkét teljes rekordban `noOptionLabel` (`no-option`). A `note` marad `Új tervet kérek.` |
| `app-routes/archive.spec.ts:309–320` | `text=Egyik sem`, 200, az egyetlen találatban `optionLabel: "Egyik sem"`. | A keresés az aktív nyelv `labels` értékét is elküldi. A magyar találat felirata változatlan. |
| `batch-results/batch-results.spec.ts:341–349` | `optionLabel` pontosan `24 rendben, 2 változtatás kell`. A `note` pontosan az alábbi három sor, két `\n` elválasztóval. | Üres `optionLabel` és `note`, a `batch` tartalmazza a 24 és 2 darabszámot és mindhárom bejegyzést a helyes sorrendben, a jelölés sorszámával. |
| `batch-results/draft-guards.spec.ts:303–306` | `optionLabel` pontosan `25 rendben, 1 változtatás kell`. A `note` része a 274. sorbeli `Megőrzött képmegjegyzés.` | Üres `optionLabel` és `note`, a `batch` tartalmazza a 25 és 1 darabszámot és az eredeti képmegjegyzést. |
| `batch-results/draft-guards.spec.ts:632–645` | Kézzel küldött `decision` esemény `optionLabel: "26 rendben, 0 változtatás kell"` és `note: ""` értékkel. | Üres `optionLabel` és `note`, a `batch` tartalmazza a 26 és 0 darabszámot, a megjegyzések listája üres. |

A `batch-results/batch-results.spec.ts:119–121,346–349` jelenlegi teljes `note` értéke a behelyettesítések után

    Termék szerkesztése, 390: A gombok mobilon lelógva jelennek meg.
    Termék szerkesztése, 1440: A Leírás mező túl széles.
    Termék szerkesztése, 1440, 2. jelölés: A keret jobb széle kilóg.

### Megőrzendő magyar felületi állítások

| Hely | Régi és továbbra is várt szöveg |
| --- | --- |
| `app-routes/archive.spec.ts:289,297–299,307,314,321–322,333` | `Egyik sem jó` a gomb, `Egyik sem` a keresőkifejezés, a táblázat és a részletek címkéje. A paletta sora `${decision.id} ${noOption} ${pair.meta.title}`. |
| `review-flows/shell-navigation/decisions.spec.ts:69–90,104,115`, `review-flows/shell-navigation/search.spec.ts:80–111`, `theme-screens/screens.spec.ts:62–63` | `Egyik sem` a referenciában. Források a `packages/test-kit/goldens/review-flows/shell-navigation/` könyvtárban a `shell.ts:12,28,52` és a `prototype.ts:151,161,162,164,264,273,309,318,327`. A `command-palette/snapshot.ts:40` ugyanezt a feliratot tartalmazó tesztadat. |
| `batch-results/batch-results.spec.ts:332,361,363–364` | `24 rendben, 2 változtatás kell` az értesítésben és az eredményen. `A gombok mobilon lelógva jelennek meg.` és `A Leírás mező túl széles.` a két képmegjegyzés. |
| `batch-results/draft-guards.spec.ts:449,657` | `25 rendben, 1 változtatás kell` az értesítésben, `26 rendben, 0 változtatás kell` az esemény után. |
| `batch-results/snapshot-release.spec.ts:70` | `26 rendben, 0 változtatás kell` |
| `review-flows/batch/batch.spec.ts:365–366` | `25 rendben, 1 változtatás kell` és `A Leírás mező túl széles.` Az utóbbi forrása `packages/test-kit/fixtures/review-flows/batch/batch.ts:12`. |

## A #545 utáni beállítások

A `packages/contract/src/http/preferences/fields.ts:6` és `packages/contract/src/http/preferences/preferences.ts:7–22` szerint a válasz mindegyik kulcsa kötelező, értéke lehet `null`. A PATCH legalább egy ismert mezőt kér, és elutasítja a `null` értéket. Mindkét dekóder elutasítja az ismeretlen kulcsot.

### Pontos válasz a böngészős próbákban

A 17 darab `toEqual` jelenleg a teljes `{ theme, mode }` objektumot hasonlítja össze. A még nyelvet nem választó fiókoknál a #527-ben ehhez `language: null` jár. A paraméterezett próba egy állításhelynek számít minden felsorolt sorszámon.

| Hely | A teljes válasz forrása | `theme`, `mode` |
| --- | --- | --- |
| `auth-flows/preferences.spec.ts:16,121,141` | `saved` | `null`, `null` |
| `auth-flows/preferences.spec.ts:159` | `response.json()` | `null`, `null` |
| `auth-flows/preferences.spec.ts:50,60,84` | `saved` | `klasszikus`, `dark` |
| `auth-flows/preferences.spec.ts:110` | `saved` | `eggproject`, `dark` |
| `auth-flows/preferences.spec.ts:183` | `saved` | `null`, `light` |
| `auth-flows/preferences-startup.spec.ts:84,103` | `saved`, majd a megvárt válasz JSON-ja | `eggproject`, `dark` |
| `auth-flows/preferences-startup.spec.ts:147` | `previous.json()` | `klasszikus`, `dark` |
| `auth-flows/preferences-startup.spec.ts:156` | `saved`, a 117–130. sorban öt művelet | Két bejelentkezésnél `null`, `null`. Mindkét mező mentésekor `eggproject`, `light`. Csak téma mentésekor `eggproject`, `dark`. Csak mód mentésekor `klasszikus`, `light`. |
| `auth-flows/preferences-startup.spec.ts:186` | `previous.json()` | `null`, `dark` |
| `auth-flows/preferences-startup.spec.ts:197` | `saved` | `null`, `light` |
| `extension-flows/preferences.spec.ts:59,102` | `fresh.json()`, `response.json()` | `null`, `null` |

Az `auth-flows/preferences.ts:46–51` a `saved` hívásnál 200-at és `no-store` fejlécet vár, majd a teljes választestet adja vissza. A 33–43. sor `cached` és `setCache` segédje a téma és a mód két helyi kulcsát olvassa és írja. A `setCache` típusa ma `Preferences`. Hívók az `auth-flows/preferences.spec.ts:157` és az `auth-flows/preferences-startup.spec.ts:240,260`. A közös `expected`, `classic`, `server` és `empty` objektumoknál külön kell választani az API és a gyorsítótár elvárt alakját.

A `packages/test-kit/src/browser/fixture-preferences.ts:5,8–12` a teljes válasz típusával indul, és a PATCH mezőit beleolvasztja a korábbi állapotba. Ezt használja az `apps/server/test/app-routes/serve.ts:94,97` és a `packages/test-kit/fixtures/prototype/serve.ts:29`.

### A teljes alak további fogyasztói és az ellenpróbák

| Hely a repó gyökerétől | Mi függ a sémától? |
| --- | --- |
| `packages/contract/test/http/preferences/preferences.test.ts:7,9–10,15,19–30` | Teljes válasz, hiányzó, hibás és többletmezők, külön részleges módosítások. |
| `apps/server/test/auth/preferences/requests.test.ts:12–13,22–25,30,42,49,62,73–76,83` | Alaphelyzetben mindkét mező `null`. Mentett érték `klasszikus`, `dark`. A mentett objektum kérésként is szerepel, ezért a válasz új `null` mezőjét ott ki kell hagyni. |
| `apps/server/test/auth/preferences/migration.test.ts:43,46,48–49,54` | Migrált oszlopok, SQL-eredmény és az eredeti fiók teljes válasza. |
| `apps/server/test/auth/preferences/additional-field.test.ts:11,20–26` | A mai mesterséges harmadik mező `language`. Az éles mező bevezetése után külön próbamező kell a bővíthetőség igazolására. |
| `apps/web/src/lib/preferences.test.ts:36,43,47,81,94–98,107–113,126–131,155–162,225–231,253–263,273–278,291–312` | Teljes válasz, tárolt állapot és elavult válasz kezelése. A 274. sorban a `language: "hu"` ma ismeretlen mező, a 294. sorban mesterséges bővítés. Mindkét ellenpróba szerepét meg kell őrizni. A 99. sor revíziószámai és a 189–191. sor témaképe külön adatok. |
| `apps/extension/test/config/preferences.test.ts:8–12,33–44`, `apps/extension/test/theme/follow.test.ts:12–25,37–42,53–56` | A beolvasott teljes válasz és a következő beállításátadás. |
| `apps/extension/test/config/preference-field.test.ts:12,28–30,40,45` | A mesterségesen hozzáadott `language` változása ellenőrzi a korábban ismeretlen mező követését. |
| `packages/theme/test/theme-preference.test.ts:53–67,74,83,94,153,158,170,183,189,197,208` | A szerverről érkező bemenetet a témakezelő használja. A gyorsítótár, a témakép és a DOM `dataset` értékei saját alakjukat követik. |

## A #533 S9 előtti próbák és mai utódaik

A bal oldali fa az [S9 első módosítása](https://github.com/EggProject/easter-review-desk/commit/fbad79b5720c3b7cb974c27a915d7d78ec3e3948) előtti [5aeb822a](https://github.com/EggProject/easter-review-desk/tree/5aeb822aeef4a0054f1fd44f72ec39ef0d56ef45/packages/test-kit/browser/prototype-parity). Jobbra a `83ce5396` fájljai szerepelnek. A [migráció naplója](https://github.com/EggProject/easter-review-desk/issues/533#issuecomment-7928641023) és a két Git-fa alapján 20 régi fájl 90 `test` deklarációjából 87-nek van funkcionális utóda 19 fájlban. Azonos névnél egy cím szerepel, átnevezésnél a nyíl után a mai név. A sorszám a deklaráció kezdete. Az új #545-ös beállítási próbák külön szerepelnek.

A képernyőket mindkét változat a Klasszikus témához rögzíti. Lásd `packages/test-kit/config/shared.json:7`, `packages/test-kit/src/browser/pinned-theme.ts:8–29`, `review-flows/shared/service.ts:8`, `extension-flows/chrome.ts:46–48`, `auth-flows/auth.spec.ts:2,33,43` és `auth-flows/consent.spec.ts:3`. A `review-flows/shell-navigation/dark.spec.ts:18–19,46–55` a sötét mód mellett világos kontrollt is tartalmaz. A képernyőt meg nem nyitó összehasonlítók a saját csoportjuk témája alatt szerepelnek. A `theme-screens` képi összevetése külön fut a Klasszikus és az EggProject világos és sötét változatára.

A sablonokban a forrásbeli változónév maradt. A sorozat öt jelenetét a `review-flows/batch/scenes.ts:7` adja. A `review-flows/ordinary-viewers/viewers.spec.ts:92–93,102–111,136–137` három képet, két alakzatot és két piszkozatfajtát használ. A `review-flows/shell-navigation/focus.spec.ts:81–82` két fókuszcélt, a `leave-guard.spec.ts:35–36` hat kilépési útvonalat jár be. Az `extension-flows/html.spec.ts:93–94,163–164` két nézőt, a `submissions.spec.ts:92–93` két párbeszédablak-állapotot vizsgál. Az `extension-flows/variants.spec.ts:315–317` a 2–6. felvételt hasonlítja az elsőhöz. A [#533 korábbi összesítése](https://github.com/EggProject/easter-review-desk/issues/533#issuecomment-7955047285) a kibontott esetekre vonatkozik.

| #527 számára fontos eredeti hely | Utód és téma |
| --- | --- |
| `prototype-parity/batch/batch.spec.ts:583` a `3186d60d` fán, `:585` az S9 előtt, `:621` a törlés előtti `d05a014e` fán | `review-flows/batch/batch.spec.ts:365` · Klasszikus · `25 rendben, 1 változtatás kell` |
| `prototype-parity/html-extension/history.spec.ts:187` | `extension-flows/history.spec.ts:178` · Klasszikus · `Close toast` |

### Három kivezetett deklaráció

| Régi hely és próba | Mai lefedettség |
| --- | --- |
| `prototype-parity/scene-manifest.spec.ts:42` · `scene manifest covers all 31 pairs and both histories` | A régi prototípusképek jegyzékének nincs közvetlen utóda. A `theme-screens/completeness.spec.ts:10–21` az `inventory.ts` alapján a mai és az archivált képek listáját és méretét ellenőrzi. |
| `prototype-parity/scene-manifest.spec.ts:58` · `scene manifest rejects ${fault}` | A régi jegyzék hiányzó, ismételt, árva és hibás méretű képeire írt ellenpróba megszűnt. |
| `prototype-parity/html-extension/variants.spec.ts:496` · `filename + " label measurement repaints only two pill edge pixels"` | A prototípus címkemérésének két képpontos újrarajzolását vizsgálta. Az `extension-flows/variants.spec.ts:277–317` a termék felvételeit, jelvényeit és nézeteit hasonlítja össze. |

### Fájlonkénti próbatérkép

<details>
<summary>Sorozat · 9 deklaráció · Klasszikus</summary>

[`prototype-parity/batch/batch.spec.ts`](https://github.com/EggProject/easter-review-desk/blob/5aeb822aeef4a0054f1fd44f72ec39ef0d56ef45/packages/test-kit/browser/prototype-parity/batch/batch.spec.ts) → [`review-flows/batch/batch.spec.ts`](https://github.com/EggProject/easter-review-desk/blob/83ce5396b89fafc83a632b37e96a9a5ddc5c972a/packages/test-kit/browser/review-flows/batch/batch.spec.ts)

| Sor régen → ma | Próbanevek a forrásban |
| --- | --- |
| 182 → 57 | `sample attachments preserve the upload bytes and archive member order` |
| 193 → 68 | `the comparators reject constructed failures` |
| 316 → 146 | `${scene} rejects a missing heading, changed badge and missing or swapped picture` |
| 345 → 176 | `${scene} matches the prototype` → `${scene}: the product plays the scene and stores the own mark` |
| 487 → 267 | `full screen: the form saves the exact region on the original picture and reopens` |
| 492 → 272 | `full screen: the same save and reopening in a clean profile without the extension` |
| 515 → 295 | `OK on an own mark asks first: Mégse keeps the work, Törlöm approves and advances` |
| 542 → 322 | `the rest approves only the remaining pictures, closing persists one decision and the closed series is read-only` |
| 589 → 369 | `editing a reopened mark preserves the picture and deleting the last own mark restores it to unreviewed` |

</details>

<details>
<summary>Bővítménykapcsolat · 4 deklaráció · Klasszikus</summary>

[`prototype-parity/html-extension/bridge.spec.ts`](https://github.com/EggProject/easter-review-desk/blob/5aeb822aeef4a0054f1fd44f72ec39ef0d56ef45/packages/test-kit/browser/prototype-parity/html-extension/bridge.spec.ts) → [`extension-flows/bridge.spec.ts`](https://github.com/EggProject/easter-review-desk/blob/83ce5396b89fafc83a632b37e96a9a5ddc5c972a/packages/test-kit/browser/extension-flows/bridge.spec.ts)

| Sor régen → ma | Próbanevek a forrásban |
| --- | --- |
| 57 → 58 | `the fresh extension serves the prototype and the product capture at DPR 2` → `the fresh extension serves the product capture at DPR 2` |
| 73 → 71 | `a prototype file URL has no bridge` → `the extension cannot serve file URLs and a Desk without the extension has no bridge` |
| 79 → 83 | `the extension refuses the other origin in independent Desk and prototype profiles` → `the extension refuses the other origin in independent Desk profiles` |
| 90 → 94 | `an emulated DPR 2 without the native scale halves the frame document` |

</details>

<details>
<summary>Nyers képrögzítés · 2 deklaráció · Klasszikus</summary>

[`prototype-parity/html-extension/capture.spec.ts`](https://github.com/EggProject/easter-review-desk/blob/5aeb822aeef4a0054f1fd44f72ec39ef0d56ef45/packages/test-kit/browser/prototype-parity/html-extension/capture.spec.ts) → [`extension-flows/capture.spec.ts`](https://github.com/EggProject/easter-review-desk/blob/83ce5396b89fafc83a632b37e96a9a5ddc5c972a/packages/test-kit/browser/extension-flows/capture.spec.ts)

| Sor régen → ma | Próbanevek a forrásban |
| --- | --- |
| 110 → 109 | `constructed faults are rejected by the raw capture content checks` |
| 225 → 224 | `${rawCapture.filename}: the raw capture of row twenty matches the prototype picture in content` |

</details>

<details>
<summary>Korábbi körök · 2 deklaráció · Klasszikus</summary>

[`prototype-parity/html-extension/history.spec.ts`](https://github.com/EggProject/easter-review-desk/blob/5aeb822aeef4a0054f1fd44f72ec39ef0d56ef45/packages/test-kit/browser/prototype-parity/html-extension/history.spec.ts) → [`extension-flows/history.spec.ts`](https://github.com/EggProject/easter-review-desk/blob/83ce5396b89fafc83a632b37e96a9a5ddc5c972a/packages/test-kit/browser/extension-flows/history.spec.ts)

| Sor régen → ma | Próbanevek a forrásban |
| --- | --- |
| 132 → 129 | `history: constructed faults are rejected by the source checks` |
| 158 → 155 | `history: decision-stacked.png keeps the first round of the two-state HTML item` |

</details>

<details>
<summary>HTML-keretek · 4 deklaráció · Klasszikus</summary>

[`prototype-parity/html-extension/html.spec.ts`](https://github.com/EggProject/easter-review-desk/blob/5aeb822aeef4a0054f1fd44f72ec39ef0d56ef45/packages/test-kit/browser/prototype-parity/html-extension/html.spec.ts) → [`extension-flows/html.spec.ts`](https://github.com/EggProject/easter-review-desk/blob/83ce5396b89fafc83a632b37e96a9a5ddc5c972a/packages/test-kit/browser/extension-flows/html.spec.ts)

| Sor régen → ma | Próbanevek a forrásban |
| --- | --- |
| 129 → 65 | `constructed faults are rejected by the frame, tab and scroll checks` |
| 158 → 94 | `${filename}: ${key} matches the prototype at DPR 2` → `${filename}: ${key} opens its frames at DPR 2` |
| 261 → 164 | `${filename}: labels, shared width, fit, new tab and scrolling match the prototype` → `${filename}: labels, shared width, fit, new tab and scrolling` |
| 285 → 184 | `the HTML mockup label shows on every variants card` |

</details>

<details>
<summary>HTML-jelölések · 10 deklaráció · Klasszikus</summary>

[`prototype-parity/html-extension/marks.spec.ts`](https://github.com/EggProject/easter-review-desk/blob/5aeb822aeef4a0054f1fd44f72ec39ef0d56ef45/packages/test-kit/browser/prototype-parity/html-extension/marks.spec.ts) → [`extension-flows/marks.spec.ts`](https://github.com/EggProject/easter-review-desk/blob/83ce5396b89fafc83a632b37e96a9a5ddc5c972a/packages/test-kit/browser/extension-flows/marks.spec.ts)

| Sor régen → ma | Próbanevek a forrásban |
| --- | --- |
| 152 → 136 | `marks: constructed faults are rejected by the ownership and picture checks` |
| 209 → 189 | `the HTML mark preview and saved picture reveal moved outlines and changed images` |
| 221 → 199 | `jeloles-html.png and jeloles-html-kep.png match the prototype at DPR 2` → `jeloles-html.png and jeloles-html-kep.png: the HTML mark keeps its picture through saving, storage and reopening` |
| 389 → 284 | `own HTML marks: own rows are rewritten and deleted at once, agent rows stay` |
| 474 → 368 | `enlarged HTML variant marks preserve the anchor and picture through editing and delete immediately` |
| 502 → 396 | `decided HTML variant marks remain visible and read-only when enlarged` |
| 533 → 427 | `a closed HTML review shows its marks and takes no new one while the extension is ready` |
| 580 → 472 | `the iframe arrow scrolls the inner page and Escape leaves the drawing` |
| 615 → 505 | `the enlarged HTML variant windows keep the unsaved comment and decision text` |
| 625 → 514 | `clicking the visible close button dismisses the enlarged HTML variant without scrolling` |

</details>

<details>
<summary>Oldalpanel · 5 deklaráció · Klasszikus</summary>

[`prototype-parity/html-extension/panel.spec.ts`](https://github.com/EggProject/easter-review-desk/blob/5aeb822aeef4a0054f1fd44f72ec39ef0d56ef45/packages/test-kit/browser/prototype-parity/html-extension/panel.spec.ts) → [`extension-flows/panel.spec.ts`](https://github.com/EggProject/easter-review-desk/blob/83ce5396b89fafc83a632b37e96a9a5ddc5c972a/packages/test-kit/browser/extension-flows/panel.spec.ts)

| Sor régen → ma | Próbanevek a forrásban |
| --- | --- |
| 405 → 404 | `constructed faults are rejected by the panel comparison` |
| 583 → 596 | `the typography controls against the mockup ink` |
| 664 → 679 | `the real docked panel matches the mockup of the live page` |
| 902 → 919 | `a desk session named none is chosen, cleared, chosen again and stored as none` |
| 911 → 928 | `the none session flow rejects a panel whose choice values collide with the empty choice` |

</details>

<details>
<summary>Beküldések · 3 deklaráció · Klasszikus</summary>

[`prototype-parity/html-extension/submissions.spec.ts`](https://github.com/EggProject/easter-review-desk/blob/5aeb822aeef4a0054f1fd44f72ec39ef0d56ef45/packages/test-kit/browser/prototype-parity/html-extension/submissions.spec.ts) → [`extension-flows/submissions.spec.ts`](https://github.com/EggProject/easter-review-desk/blob/83ce5396b89fafc83a632b37e96a9a5ddc5c972a/packages/test-kit/browser/extension-flows/submissions.spec.ts)

| Sor régen → ma | Próbanevek a forrásban |
| --- | --- |
| 91 → 53 | `constructed faults are rejected by the submission checks` |
| 196 → 93 | `${filename}: Beküldések matches the prototype at 1440 × 1100` → `${filename}: Beküldések at 1440 × 1100` |
| 302 → 149 | `a filled assignment enables saving and moves the first card like the prototype` → `a filled assignment enables saving and moves the first card` |

</details>

<details>
<summary>HTML-változatok · 4 deklaráció · Klasszikus</summary>

[`prototype-parity/html-extension/variants.spec.ts`](https://github.com/EggProject/easter-review-desk/blob/5aeb822aeef4a0054f1fd44f72ec39ef0d56ef45/packages/test-kit/browser/prototype-parity/html-extension/variants.spec.ts) → [`extension-flows/variants.spec.ts`](https://github.com/EggProject/easter-review-desk/blob/83ce5396b89fafc83a632b37e96a9a5ddc5c972a/packages/test-kit/browser/extension-flows/variants.spec.ts)

| Sor régen → ma | Próbanevek a forrásban |
| --- | --- |
| 206 → 115 | `constructed faults are rejected by the document width check` |
| 216 → 125 | `${filename}: ${key} matches the prototype at DPR 2` → `${filename}: ${key} reveals the first mark at DPR 2` |
| 380 → 236 | `${filename}: labels, enlargement, shared width, fit and new tab match the prototype` → `${filename}: labels, enlargement, shared width, fit and new tab` |
| 490 → 316 | `same-side captures match the baseline, pair ${String(run + 1)}` → `product captures match the baseline, run ${String(run + 1)}` |

</details>

<details>
<summary>Kép, szöveg és videó · 25 deklaráció · Klasszikus</summary>

[`prototype-parity/ordinary-viewers/viewers.spec.ts`](https://github.com/EggProject/easter-review-desk/blob/5aeb822aeef4a0054f1fd44f72ec39ef0d56ef45/packages/test-kit/browser/prototype-parity/ordinary-viewers/viewers.spec.ts) → [`review-flows/ordinary-viewers/viewers.spec.ts`](https://github.com/EggProject/easter-review-desk/blob/83ce5396b89fafc83a632b37e96a9a5ddc5c972a/packages/test-kit/browser/review-flows/ordinary-viewers/viewers.spec.ts)

| Sor régen → ma | Próbanevek a forrásban |
| --- | --- |
| 35 → 28 | `r-price opens on 390 with the persisted agent marks and the prototype column width` |
| 54 → 44 | `negative control: without the seeded marks the viewer opens on 320 and the columns differ` |
| 65 → 52 | `keppar.png matches the prototype outside the footer button` → `keppar.png: the image pair opens at 390 with its pictures and scrollbar` |
| 69 → 56 | `szoveg.png matches the prototype outside the footer button` → `szoveg.png: the text cards strike the deletions and leave the additions unmarked` |
| 73 → 60 | `jeloles-szoveg.png matches the prototype outside the footer button` → `jeloles-szoveg.png: the selection shows its marking action above it` |
| 77 → 64 | `video.png matches the prototype outside the footer button` → `video.png: the recording shows its first frame and its timestamps seek` |
| 81 → 68 | `keppar-huzo.png matches the prototype` → `keppar-huzo.png: the divider shows each picture on its side` |
| 85 → 72 | `keppar-kulonbseg.png matches the prototype` → `keppar-kulonbseg.png: the difference view darkens the equal parts` |
| 89 → 76 | `figyelmeztetes.png matches the prototype` → `figyelmeztetes.png: a width mismatch raises the warning above the picture` |
| 93 → 80 | `keppar-mobil.png matches the prototype` → `keppar-mobil.png: the phone layout wraps the header and the toolbar` |
| 97 → 84 | `jeloles-szin.png matches the prototype` → `jeloles-szin.png: the drawn mark keeps its colour and note` |
| 101 → 88 | `the four image kinds offer their modes and sizes as the prototype does` |
| 106 → 93 | `${scene.filename} matches the prototype` → `${scene.filename}: the variant cards and their enlargement` |
| 111 → 98 | `history: the archived viewer keeps the first round while the current route shows the second` |
| 116 → 103 | `marks: image lifecycle drawn as ${shape}` |
| 120 → 107 | `marks: variant lifecycle drawn as ${shape}` |
| 124 → 111 | `marks: video lifecycle drawn as ${shape}` |
| 129 → 116 | `marks: text lifecycle` |
| 133 → 120 | `marks: image persistence` |
| 137 → 124 | `marks: text persistence` |
| 141 → 128 | `marks: video persistence` |
| 145 → 132 | `marks: video time only` |
| 150 → 137 | `marks: variant ${kind} survives closing the enlargement` |
| 155 → 142 | `marks: a closed variants review offers no drawing or row action` |
| 159 → 146 | `marks: negative controls` |

</details>

<details>
<summary>Bejelentkezés és API-kulcs · 1 deklaráció · Klasszikus</summary>

[`prototype-parity/shell-navigation/auth.spec.ts`](https://github.com/EggProject/easter-review-desk/blob/5aeb822aeef4a0054f1fd44f72ec39ef0d56ef45/packages/test-kit/browser/prototype-parity/shell-navigation/auth.spec.ts) → [`auth-flows/auth.spec.ts`](https://github.com/EggProject/easter-review-desk/blob/83ce5396b89fafc83a632b37e96a9a5ddc5c972a/packages/test-kit/browser/auth-flows/auth.spec.ts)

| Sor régen → ma | Próbanevek a forrásban |
| --- | --- |
| 29 → 12 | `authentication matches the prototype and the extension keeps the key across Chrome restarts` → `authentication and the extension keeps the key across Chrome restarts` |

</details>

<details>
<summary>MCP-hozzájárulás · 1 deklaráció · Klasszikus</summary>

[`prototype-parity/shell-navigation/consent.spec.ts`](https://github.com/EggProject/easter-review-desk/blob/5aeb822aeef4a0054f1fd44f72ec39ef0d56ef45/packages/test-kit/browser/prototype-parity/shell-navigation/consent.spec.ts) → [`auth-flows/consent.spec.ts`](https://github.com/EggProject/easter-review-desk/blob/83ce5396b89fafc83a632b37e96a9a5ddc5c972a/packages/test-kit/browser/auth-flows/consent.spec.ts)

| Sor régen → ma | Próbanevek a forrásban |
| --- | --- |
| 27 → 16 | `MCP consent matches the prototype and denial returns no code` → `MCP consent: denial returns no code, approval issues and refreshes a token` |

</details>

<details>
<summary>Sötét mód és világos kontroll · 1 deklaráció · Klasszikus</summary>

[`prototype-parity/shell-navigation/dark.spec.ts`](https://github.com/EggProject/easter-review-desk/blob/5aeb822aeef4a0054f1fd44f72ec39ef0d56ef45/packages/test-kit/browser/prototype-parity/shell-navigation/dark.spec.ts) → [`review-flows/shell-navigation/dark.spec.ts`](https://github.com/EggProject/easter-review-desk/blob/83ce5396b89fafc83a632b37e96a9a5ddc5c972a/packages/test-kit/browser/review-flows/shell-navigation/dark.spec.ts)

| Sor régen → ma | Próbanevek a forrásban |
| --- | --- |
| 41 → 46 | `the dark Várakozók matches the prototype and its theme colours` → `the dark Várakozók shows its theme colours` |

</details>

<details>
<summary>Döntések és archívum · 3 deklaráció · Klasszikus</summary>

[`prototype-parity/shell-navigation/decisions.spec.ts`](https://github.com/EggProject/easter-review-desk/blob/5aeb822aeef4a0054f1fd44f72ec39ef0d56ef45/packages/test-kit/browser/prototype-parity/shell-navigation/decisions.spec.ts) → [`review-flows/shell-navigation/decisions.spec.ts`](https://github.com/EggProject/easter-review-desk/blob/83ce5396b89fafc83a632b37e96a9a5ddc5c972a/packages/test-kit/browser/review-flows/shell-navigation/decisions.spec.ts)

| Sor régen → ma | Próbanevek a forrásban |
| --- | --- |
| 77 → 69 | `Döntések lists the eight sample decisions like the prototype` → `Döntések lists the eight sample decisions` |
| 108 → 92 | `Döntések matches the prototype` → `Döntések shows the decision table` |
| 113 → 96 | `the first decision's detail matches the prototype and opens its archived round` → `the first decision's detail opens its archived round` |

</details>

<details>
<summary>Billentyűzet és fókusz · 2 deklaráció · Klasszikus</summary>

[`prototype-parity/shell-navigation/focus.spec.ts`](https://github.com/EggProject/easter-review-desk/blob/5aeb822aeef4a0054f1fd44f72ec39ef0d56ef45/packages/test-kit/browser/prototype-parity/shell-navigation/focus.spec.ts) → [`review-flows/shell-navigation/focus.spec.ts`](https://github.com/EggProject/easter-review-desk/blob/83ce5396b89fafc83a632b37e96a9a5ddc5c972a/packages/test-kit/browser/review-flows/shell-navigation/focus.spec.ts)

| Sor régen → ma | Próbanevek a forrásban |
| --- | --- |
| 82 → 82 | `the focused ${target.name} answers arrows, Enter, Space and Escape like the prototype` → `the focused ${target.name} answers arrows, Enter, Space and Escape` |
| 133 → 129 | `queue search Escape, session filtering and assignment options use the sample data` |

</details>

<details>
<summary>Teljes képernyő és tördelés · 3 deklaráció · Klasszikus</summary>

[`prototype-parity/shell-navigation/frame.spec.ts`](https://github.com/EggProject/easter-review-desk/blob/5aeb822aeef4a0054f1fd44f72ec39ef0d56ef45/packages/test-kit/browser/prototype-parity/shell-navigation/frame.spec.ts) → [`review-flows/shell-navigation/frame.spec.ts`](https://github.com/EggProject/easter-review-desk/blob/83ce5396b89fafc83a632b37e96a9a5ddc5c972a/packages/test-kit/browser/review-flows/shell-navigation/frame.spec.ts)

| Sor régen → ma | Próbanevek a forrásban |
| --- | --- |
| 30 → 30 | `full screen hides the shell and Escape restores the same item on all nine kinds` |
| 89 → 89 | `the overlap measure reports a covered title` |
| 97 → 97 | `the review header breaks into rows at 390 and 320 CSS pixels` |

</details>

<details>
<summary>Piszkozatvédelem · 3 deklaráció · Klasszikus</summary>

[`prototype-parity/shell-navigation/leave-guard.spec.ts`](https://github.com/EggProject/easter-review-desk/blob/5aeb822aeef4a0054f1fd44f72ec39ef0d56ef45/packages/test-kit/browser/prototype-parity/shell-navigation/leave-guard.spec.ts) → [`review-flows/shell-navigation/leave-guard.spec.ts`](https://github.com/EggProject/easter-review-desk/blob/83ce5396b89fafc83a632b37e96a9a5ddc5c972a/packages/test-kit/browser/review-flows/shell-navigation/leave-guard.spec.ts)

| Sor régen → ma | Próbanevek a forrásban |
| --- | --- |
| 42 → 36 | `every way off a half-drawn mark asks, keeps the draft on Maradok and leaves unsaved on Eldobom` → `${route}: leaving a half-drawn mark asks, keeps the draft on Maradok and leaves unsaved on Eldobom` |
| 116 → 95 | `choosing the current item again asks nothing and keeps the draft` |
| 137 → 116 | `a mark draft locks the decision, a note or comment draft locks nothing but still asks` |

</details>

<details>
<summary>Várakozók · 2 deklaráció · Klasszikus</summary>

[`prototype-parity/shell-navigation/queue.spec.ts`](https://github.com/EggProject/easter-review-desk/blob/5aeb822aeef4a0054f1fd44f72ec39ef0d56ef45/packages/test-kit/browser/prototype-parity/shell-navigation/queue.spec.ts) → [`review-flows/shell-navigation/queue.spec.ts`](https://github.com/EggProject/easter-review-desk/blob/83ce5396b89fafc83a632b37e96a9a5ddc5c972a/packages/test-kit/browser/review-flows/shell-navigation/queue.spec.ts)

| Sor régen → ma | Próbanevek a forrásban |
| --- | --- |
| 21 → 22 | `OA2 rejects one unmasked pixel, wrong dimensions, incomplete IDs and shifted baselines` |
| 120 → 126 | `Várakozók matches the prototype after one J` → `Várakozók after one J` |

</details>

<details>
<summary>Keresés és parancspaletta · 3 deklaráció · Klasszikus</summary>

[`prototype-parity/shell-navigation/search.spec.ts`](https://github.com/EggProject/easter-review-desk/blob/5aeb822aeef4a0054f1fd44f72ec39ef0d56ef45/packages/test-kit/browser/prototype-parity/shell-navigation/search.spec.ts) → [`review-flows/shell-navigation/search.spec.ts`](https://github.com/EggProject/easter-review-desk/blob/83ce5396b89fafc83a632b37e96a9a5ddc5c972a/packages/test-kit/browser/review-flows/shell-navigation/search.spec.ts)

| Sor régen → ma | Próbanevek a forrásban |
| --- | --- |
| 83 → 80 | `the palette groups, moves and opens like the prototype` → `the palette groups, moves and opens` |
| 100 → 97 | `Escape keeps the palette's search text` |
| 114 → 111 | `Kereső matches the prototype` → `Kereső shows the search groups` |

</details>
