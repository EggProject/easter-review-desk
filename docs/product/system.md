# A rendszer ábrái: útvonalak, események és tárolt adatok

A hat ábra a megvalósított útvonalakat, eseményeket és mentési lépéseket mutatja be. Az átállást az [elfogadott OpenSpec](../../openspec/changes/modernize-review-desk/) és a jóváhagyott döntések határozzák meg. A [képernyőjegyzék](screens.md) megőrzi a kiadási mintákat és jelöli az elfogadott eltéréseket.

A rövid, sorszámmal megadott forráshivatkozások a `27456ab2d45d53ce9465bff3c0a8c78418d6acc7` revízióra vonatkoznak. A #87 próbája és képei a `fc247b07b36ea6af15bae23e7021b5f52a10a87d` revízió állapotát mutatják. A relatív hivatkozások az itt olvasott változat forrásfájljait nyitják meg. A `contract/` előtag a `packages/contract/src/` mappát jelöli. Az `apps/`, `packages/` és `docs/` kezdetű útvonalak a tároló gyökeréhez, a többi az `apps/server/src/` mappához képest értendő.

A „Végigfuttatás” bekezdések az [egyetlen Docker-próba](quickstart.md#automatikus-próba-dockerben) eredményeit közlik. Az egyes ábrák mellett a kapcsolódó tesztek parancsa és a tesztkódban ellenőrzött viselkedés szerepel.

Kapcsolódó oldalak:

- Fejlesztői útmutató: [quickstart.md](quickstart.md)
- Végigfuttatás és képek: [docs-inbox.png](https://github.com/EggProject/easter-review-desk/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-87/docs-inbox.png), [docs-html.png](https://github.com/EggProject/easter-review-desk/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-87/docs-html.png), [docs-submissions.png](https://github.com/EggProject/easter-review-desk/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-87/docs-submissions.png)
- A #83 összehasonlító képei: [varakozok](https://github.com/EggProject/easter-review-desk/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-83/shell-navigation/result/varakozok.png), [keppar](https://github.com/EggProject/easter-review-desk/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-83/ordinary-viewers/result/keppar.png), [html](https://github.com/EggProject/easter-review-desk/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-83/html-extension/result/html.png), [dontesek](https://github.com/EggProject/easter-review-desk/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-83/shell-navigation/result/dontesek.png), [bekuldesek](https://github.com/EggProject/easter-review-desk/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-83/html-extension/result/bekuldesek.png), [bovitmeny-elo-oldal](https://github.com/EggProject/easter-review-desk/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-83/html-extension/result/bovitmeny-elo-oldal.png)

## A bővítmény hozzáférése

A [v0.61.0 szervere](https://github.com/EggProject/easter-review-desk/blob/07b2b301eaaa2378a0a09186f944762f517b1268/apps/server/src/auth/access.ts) a bővítmény kulcsával fogad beküldést, és engedi az események és a kulcs tulajdonosához tartozó beállítások olvasását. A beállítások módosításához Desk-munkamenet kell. A jelenlegi szerveren az [azonosítási csomag ellenőrzi a kulcsot](../../packages/identity/src/auth/access.ts).

### A regisztrált bővítmény kódbeváltása

A szerver [beállítása](../../apps/server/config.json) két pontos Chrome-eredetet tartalmaz az `auth.extensionOrigins` mezőben. A [mérés](../evidence/issue-130/manifest.json) a telepített és a kicsomagolt változat azonosítóját és visszahívási címét rögzíti. A kicsomagolt változat azonosítója a könyvtár helyétől is függhet. Költözéskor ellenőrizd újra a Chrome által adott azonosítót és a `chrome.identity.getRedirectURL()` eredményét. A regisztrált eredet módosítása után a következő szerverindítás visszavonja a lecserélt azonosítóhoz tartozó kapcsolatokat. A változatlan azonosítóval létrehozott kapcsolatok megmaradnak.

A nyilvános kliens azonosítójában a `review-desk-extension@` előtag után a Desk eredete áll. A kliens egyetlen erőforrása ezen a címen az `/api/extension`. A Desk a `POST /api/auth/oauth2/token` kérésnél ellenőrzi a bővítmény eredetét, a visszahívási címet, a klienst, az erőforrást és az egyszer használható kód S256-os igazolását. A fiókról csak az azonosítót és az e-mail-címet adja vissza. A három alapjog mellett a képszámkorlát módosítását külön lehet kérni.

A szerver minden sikeres belépéshez külön kapcsolatot rögzít az ellenőrzött kibocsátó és tokenazonosító alapján. A nyers tokent nem menti a kapcsolatok közé. Ha a mentés elmarad, a kliens nem kap tokent. A bővítmény felületének átállásáig a kiadott változat a fenti kulccsal működik.

### Az OAuth-átállás után

A Desk bejelentkezés után, a hozzájárulás előtt ismerteti a [három alapjogot](../../openspec/changes/modernize-review-desk/specs/extension-access/spec.md). Minden kérésnél ellenőrzi a klienst, a célzott erőforrást, a fiókot és a művelethez szükséges jogot. Eltéréskor adatkiadás és módosítás nélkül elutasítja a kérést.

| Alapjog | Mit enged meg a bővítménynek? |
| --- | --- |
| Beküldés és célválasztás | Beküldheti a megjelölt anyagot a választott célhoz. |
| Események | Fogadhatja a működéséhez szükséges eseményeket. |
| Megjelenés | Olvashatja a csatlakoztatott fiók témáját és színmódját. |

A hozzájárulás előtt a Desk elmondja, hogy a beállításlap és az oldalpanel követi a felület nyelvét. Az első és minden későbbi [`GET /api/extension/language`](../../openspec/changes/modernize-review-desk/specs/extension-language/spec.md) kéréshez együtt kell mindhárom alapjog és az ugyanarra a kliensre, erőforrásra és fiókra adott, a nyelvkövetést ismertető érvényes hozzájárulás. A sikeres `application/json` válasz egyetlen szövegérték, `"hu"` vagy `"en"`. Az esemény nem tartalmaz nyelvértéket. A felülvizsgálat kizárja az önálló nyelvi jogot, a csendes jogbővítést és a `/api/preferences` általános olvasását.

A bővítmény **külön kéri** az `extension:draft-image-limit` jogot. A Desk ezzel a névvel ismerteti és ellenőrzi minden módosításkor. Kizárólag a saját fiók piszkozatonkénti képszámkorlátja állítható be vele. Az alapérték 20. A szerver a mentés mindkét állásában újabb megerősítés nélkül elfogadja az 1 és 100 közötti egész számokat, a két határt is. Hibás értéknél megmarad az előző korlát. A módosítás a fiók összes eszközére érvényes.

Ez a jog a nyelvlekéréshez nem szükséges, és annak egyik feltételét sem pótolja. A mentéshez külön hozzájárulás, az egyszeri törléshez külön megerősítés kell. A bővítmény nem módosíthat más beállítást, nem hozhat döntést, nem kezelhet kulcsot vagy fiókot, és nem használhatja az MCP-t. A régi bővítménykulcs nem ad hozzáférést.

## Közös tudnivalók

A kész PR-eket a [GitHub Actions](../../.github/workflows/ci.yml) ellenőrzi. A `plan` kiválasztja az érintett feladatokat, a `gates` ellenőrzi a tervet és elkészíti a szükséges közös buildet. A `main` szabályzata 36 ellenőrzést követel meg név szerint. A [PR címét](../../.github/workflows/pull-request-title.yml) külön ellenőrzés vizsgálja, mert a címből készül a verzió. A `codeql-actions`, a `codeql-javascript-typescript`, a `codeql-python` és a `bun-audit` szintén külön ellenőrzés. A 12 ellenőrző csoport (`verify (1)`–`verify (12)`) és a 16 böngészős csoport (`browser (1)`–`browser (16)`) közül csak a tervben kijelöltek futnak. A többit a feladat szintjén megadott `if` feltétel már a futtató indítása előtt kihagyja. A `CI complete` és a `merge-pr.ts` minden sorszámnál összeveti az eredményt a tervvel. A kijelölt csoportoknál `success`, a többinél `skipped` az elvárt eredmény.

Az ábrák melletti parancsok közül helyben csak azt futtasd, amelyik egy konkrét hiba kivizsgálásához szükséges.

Az önálló böngészős próbák eltávolítják a saját tesztkörnyezetet, a Docker-képet és a build gyorsítótárát. Az új és módosult képek helyét a `Browser evidence` sor jelzi. A szükséges képek mentése után kövesd a [takarítási útmutatót](../../.github/merge.md#cleanup-and-recovery).

- A [szerver](../../apps/server/AGENTS.md#postgresql-connection) egy folyamatban fut. Az alapértelmezett címe `127.0.0.1:3000`.
- A Desk a `/mcp` útvonalon szolgálja ki a [Streamable HTTP](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports) kéréseket. A [regisztrációt és a belépést](quickstart.md#mcp) követően a kliens egyszer hívja meg a `session_open` eszközt, és megőrzi a kapott azonosítót.
- A PostgreSQL-adatbázisban vannak a rekordok, a szerver adatmappáján belüli `media/` könyvtárban a fájlok. Újraindításkor a szerver ugyanezt az adatbázist és könyvtárat nyitja meg.
- Minden íráshoz tartozik fejlécszabály. A feltöltés `multipart/form-data` és `x-review-desk: 1`, a többi írás `application/json`. Különben a válasz 415, illetve 403 (`http/desk-routes.ts:12-19`).
- Az élő események típusai: `snapshot`, `review`, `decision`, `comment`, `mark`, `submission` (`contract/http/events/events.ts:9-16`). A mentéshez kötött eseményt a szerver csak a mentés véglegesítése után küldi (`events/live.ts:30-34`, `http/events/post-commit.ts:19-22`).
- Az ábrák Mermaid blokkok. A szintaxis forrása: [Mermaid sequence diagrams](https://mermaid.js.org/syntax/sequenceDiagram.html) és [Mermaid flowcharts](https://mermaid.js.org/syntax/flowchart.html).

## D1. arch-server: a futó folyamatok és a közös tároló

```mermaid
flowchart LR
    CC1["Claude Code session A"] -->|"HTTP /mcp"| SV["Review Desk szerver"]
    CC2["Claude Code session B"] -->|"HTTP /mcp"| SV


    SV --> DB[("PostgreSQL")]
    SV --> MEDIA[("media/")]
    SV -->|"SSE: GET /api/events"| W["Desk a Chrome-ban"]
    SV -->|"review_send: url"| CC1
    CC1 -->|"Az agent kiírja a címet"| U
    W <-->|"postMessage"| EX["Review Desk bővítmény"]
    SV -->|"SSE: GET /api/events, hozzárendelési lehetőségek"| EX
    EX -->|"POST /api/submissions/"| SV
    U(["Te"]) -->|"Megnyitod a hivatkozást"| W
    EX --> U
```

Kötés:

| Elem | Hely |
|---|---|
| MCP bejelenti a session azonosítóját | `apps/server/src/mcp/session/register.ts`, `POST /api/sessions` (`contract/http/sessions/group.ts:17`), tárolás: `sessions/store.ts:7-13`, tábla: `sessions/migrations/sessions.ts:8` |
| Az eseményfolyam | `GET /api/events` (`contract/http/events/group.ts:9,20`), kezelő: `apps/server/src/http/events/stream.ts:15-18`, a böngésző `EventSource("/api/events")` (`apps/web/src/lib/snapshot-stream.ts:8`) |
| Az első esemény mindig `snapshot` | `events/live.ts:22-29`, a pillanatkép és a feliratkozás egy zár alatt készül |
| A tétel címe | A `review_send` a Desk címéből és a tétel azonosítójából állítja össze az `url` mezőt (`apps/server/src/mcp/tools/review-send/register.ts`). |
| Bővítmény küldése | A [`submitToDesk`](../../packages/tab-drafts/src/live/submit/send.ts) küldi a `POST /api/submissions/` kérést. |
| Képkérés a bővítménytől | A [`requestTabCapture`](../../packages/page-capture/src/lib/capture-requests.ts) a böngészőn belül, [`postMessage`](../../packages/page-capture/src/lib/capture-bridge.ts) útján kér képet. |
| Tároló | `storage/store.ts:10-11` |
| Migrációk sorrendje | `runtime/migrations.ts:12-22` |

Parancs és megfigyelhető eredmény:

```sh
mise exec -- bun run browser server-restart
```

Eredmény: a teszt (`packages/test-kit/browser/server-restart/restart.spec.ts:37`, "keeps the only waiting review and its preview after restarting the production server") újraindítja a szervert, és az egyetlen várakozó tétel az előnézetével együtt marad meg. A PostgreSQL-rekordok és a `media/` fájljai megmaradnak.

Bizonyíték: [issue-35/server-restart.png](https://github.com/EggProject/easter-review-desk/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-35/server-restart.png), [issue-34/sse-reconnect.png](https://github.com/EggProject/easter-review-desk/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-34/sse-reconnect.png) (az eseményfolyam újrakapcsolása).

Végigfuttatás: a `http://127.0.0.1:3000` szerver `/api/events` adatfolyamában sorban `snapshot`, `review`, `mark`, `decision` és három `submission` érkezett. A napló az eseménytípusokat rögzítette (`packages/test-kit/test/docs/walkthrough.test.ts:101`).

Az MCP nem nyit böngészőt. Az agent minden sikeres `review_send` után kiírja neked a tétel címét (`/?review=<azonosító>`). A `delivery` értéke `notified`, ha egy nyitott Desk-lap visszaigazolta az értesítést, egyébként `neither`.

## D2. upload: a fájl útja a tárolóig

```mermaid
flowchart TD
    A["Az agent megadja a ZIP adatait"] --> B{"Sikerült a feltöltés az aláírt címre?"}
    B -->|nem| X(["A Desk elutasítja a feltöltést. Semmi nem jön létre"])
    B -->|igen| C["POST /api/reviews multipart: meta és file, x-review-desk: 1"]
    C --> D{"Multipart és x-review-desk rendben?"}
    D -->|nem| Z(["415 vagy 403. Semmi nem jön létre"])
    D -->|igen| E{"Érvényes a meta és a multipart törzs?"}
    E -->|nem| W(["400 hibás bemenet, hiányzó videóforrásnál 422"])
    E -->|igen| F{"A ZIP kibontása és a fájlok ellenőrzése sikerült?"}
    F -->|nem| Y(["422 UploadRefused, az okkal"])
    F -->|igen| J{"Új tétel vagy létező reviewId?"}
    J -->|nem| K(["404 Ismeretlen tétel"])
    J -->|igen| G{"A hivatkozott képek mérhetők?"}
    G -->|nem| Y
    G -->|igen| H["Új tételnél review_identity, minden körben review_round és review_intake, média átnevezése a commit előtt"]
    H --> I(["Válasz: reviewId, round, warnings, earlierDecisions. Esemény: review"])
```

Kötés:

| Lépés | Hely |
|---|---|
| Egyszer használható feltöltési cím és curl parancs | `apps/server/src/mcp/media/transfers.ts` |
| `POST /api/reviews`, `meta` és `file` mezők, `x-review-desk: 1` | `contract/http/reviews/group.ts:36,94`, `apps/server/src/mcp/media/upload/send.ts` |
| Kibontás, azonosító ellenőrzése, mérés | `reviews/intake/stage.ts:58-93`, `reviews/intake/save.ts:24-32`, `reviews/intake/media.ts:25-47` |
| Fejlécszabály, 415 és 403 | `http/desk-routes.ts:13-15` |
| A `meta` hibás: 400, hiányzó videó: 422 | `http/intake/upload.ts:13-28` |
| 422 és 404 leképezése | `http/intake/upload.ts:38-44` |
| Archívumszabályok: `unsafe-path`, `links-forbidden`, `missing-entry`, `damaged-archive`, `filesystem` | `uploads/archive/error.ts:3-13` |
| Az MCP a 422 üzenetét hibaként adja tovább | `apps/server/src/mcp/media/upload/send.ts` |
| Tranzakció és soronkénti írás | `reviews/intake/save.ts:35-54` |
| Tábla `review_intake` | `reviews/intake/migrations/intake.ts:7-16` |
| Média véglegesítése a tranzakcióban | `reviews/intake/save.ts:52`, `storage/media.ts:10-13` |
| Esemény a véglegesítés után | `http/events/post-commit.ts:41-46`, esemény: `review` |

Parancs és megfigyelhető eredmény:

```sh
mise exec -- bun run --cwd apps/server test:intake
```

Az elutasítás ágát ezek a tesztek mérik:

- `apps/server/test/reviews/intake/rules.test.ts:67-75`: a sérült archívum üzenete `other.png: damaged-archive: CRC-32 mismatch`, a hiányzó fájlé `Missing uploaded file: card.png`, ismeretlen tételre 404, hibás kérdéstípusra 400, és utána a tétel-, kör- és médiaszám `0`.
- `apps/server/test/reviews/intake/write-headers.test.ts:21-37`: fejléc nélkül 403 vagy 415, és nem jön létre sem sor, sem fájl.
- Az elfogadott ág: `apps/server/test/reviews/intake/kinds.test.ts:60` szerint a válasz `{ round: 1, warnings: [], earlierDecisions: [] }` plusz a `reviewId`.

Bizonyíték: [issue-28/intake-rounds.png](https://github.com/EggProject/easter-review-desk/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-28/intake-rounds.png), [issue-33/served-media.png](https://github.com/EggProject/easter-review-desk/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-33/served-media.png).

Végigfuttatás: a közvetlen `POST /api/reviews/` HTTP 200 választ adott. A `reviewId` értéke `813e9ac1-9845-493c-bbd7-07e8485a3015`, a `round` értéke `1`, a `warnings` és az `earlierDecisions` egyaránt `[]`. Az `old/main.html` SHA-256 értéke a forrásban, a `review_intake.media` mezőben és a mentett fájlnál is `4a3e6ba2081d0266c590f63794065e2f1e7e9a823eadb469c45f06e48c4af6fe` volt. A [várólistán](https://github.com/EggProject/easter-review-desk/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-87/docs-inbox.png) a **Kosár összesítése** cím látszik. Az új fül címe `/html/813e9ac1-9845-493c-bbd7-07e8485a3015/1/old/main.html` volt (`packages/test-kit/browser/product-docs/walkthrough.ts:61-76`).

A szerver ideiglenes mappába bontja ki a ZIP-et. Az adatbázis-tranzakció lezárása előtt átnevezi a médiamappát a fájlrendszerben. A fenti elutasítások esetén nem ment új kört.

## D3. answer: a kérdéstől a döntésig

```mermaid
sequenceDiagram
    participant AG as Agent
    participant CC as Feladatokat támogató MCP-kliens
    participant MCP as Review Desk MCP
    participant RD as Review Desk szerver
    participant AP as Desk a Chrome-ban
    participant TE as Te
    AG->>CC: review_send
    CC->>MCP: tools/call review_send
    MCP->>RD: POST /api/reviews
    RD-->>MCP: reviewId, round, warnings, earlierDecisions
    MCP-->>CC: id, url, round, delivery, warnings, previousDecisions
    CC-->>AG: a beküldés eredménye
    AG-->>TE: a tétel címe
    TE->>AP: megnyitod a hivatkozást
    AG->>CC: review_follow (review_id)
    CC->>MCP: tools/call review_follow
    MCP->>RD: POST /api/tasks
    RD-->>MCP: working feladat, pollInterval 30000
    MCP-->>CC: taskId, status working
    CC-->>AG: a feladat fut a háttérben
    AG->>AG: dolgozik tovább máson
    loop amíg a feladat working
        CC->>MCP: tasks/get
        MCP->>RD: GET /api/tasks/:taskId
        RD-->>MCP: working
        MCP-->>CC: working
    end
    Note over CC,MCP: pollIntervalMs 30000, a lekérdezést a kliens időzíti
    TE->>AP: jelölést rajzol, megjegyzést ír
    TE->>AP: Elfogadom változtatással
    AP->>RD: POST /api/reviews/:reviewId/decisions
    RD->>RD: review_decision sor, a follow_task_on_decision trigger lezárja a feladatot
    RD--)AP: esemény: decision
    CC->>MCP: tasks/get
    MCP->>RD: GET /api/tasks/:taskId
    RD-->>MCP: completed, a döntés azonosítója
    MCP->>RD: GET /api/decisions/:decisionId
    RD-->>MCP: döntés és a kör jelölései
    MCP->>RD: GET /api/media/:name
    RD-->>MCP: a kép bájtjai
    MCP-->>CC: completed, decisionId, outcome, note, markers aláírt letöltési címmel
    CC-->>AG: a feladat eredménye
    AG->>CC: review_send ugyanarra a tételre (új kör)
    CC->>MCP: tools/call review_send
    MCP-->>CC: az új kör eredménye és a cím
    CC-->>AG: a beküldés eredménye
    AG-->>TE: a tétel címe
```

Kötés:

| Lépés | Hely |
|---|---|
| `review_follow` a feladat-képességgel hívja a `POST /api/tasks` útvonalat | `apps/server/src/mcp/tools/review-follow/register.ts`, útvonal: `contract/http/tasks/group.ts:6,11` |
| Képesség nélkül a `review_follow` egyszeri olvasás | `apps/server/src/mcp/tools/review-follow/register.ts`, `apps/server/src/mcp/tasks/capability.ts` |
| A feladat tárolása, egy működő feladat tételenként | `tasks/follow.ts:17-27`, `tasks/migrations/tasks.ts:8-22` |
| `tasks/get`, a szerver olvasása | `apps/server/src/mcp/tasks/receiver.ts`, `GET /api/tasks/:taskId` (`contract/http/tasks/group.ts:7`) |
| `pollIntervalMs` értéke | `packages/contract/src/mcp/tasks.ts:12` és `contract/http/tasks/tasks.ts:6`: `30000` |
| Döntés mentése | `POST /api/reviews/:reviewId/decisions` (`contract/http/reviews/group.ts:41`), kezelő: `reviews/lifecycle/decide.ts:13-46`, esemény `decision`: `http/events/post-commit.ts:47` |
| Tábla `review_decision` | `reviews/lifecycle/migrations/lifecycle.ts:18-30` |
| A feladat lezárása döntéskor | `tasks/migrations/tasks.ts:50-58`, trigger `follow_task_on_decision` |
| A döntés és a képek összeállítása | `apps/server/src/mcp/tasks/decision.ts`, `apps/server/src/mcp/media/download/mark-pictures.ts`, `GET /api/decisions/:decisionId` (`contract/http/queries/group.ts:15`) |
| A kimenetek: `accepted`, `accepted-with-changes`, `rejected` | `packages/contract/src/domain/review.ts:7` |
| Új kör ugyanarra a tételre | `reviews/intake/save.ts:26-29,36`, a `follow_task_on_new_round` trigger (`tasks/migrations/tasks.ts:77-83`) |

Parancs és megfigyelhető eredmény:

```sh
mise exec -- bun run --cwd apps/server test:mcp-smoke
```

Az `apps/server/test/mcp/integration/tasks.test.ts:31-36` meglévő feladatra, a szükséges [kliensképesség](https://modelcontextprotocol.github.io/ext-tasks/specification/2026-07-28/tasks.html) nélkül ellenőrzi a `tasks/get` és a `tasks/cancel` `-32021` hibáját. A döntés után a feladat `completed` állapotú, a `decisionId` és a `review_intake.decision_id` egyaránt `D-0001` (85-93. sor).

Bizonyíték: [issue-29/lifecycle-state.png](https://github.com/EggProject/easter-review-desk/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-29/lifecycle-state.png), [issue-78/assembled-mcp/assembled-mcp-decision.png](https://github.com/EggProject/easter-review-desk/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-78/assembled-mcp/assembled-mcp-decision.png).

Végigfuttatás: a próbakliens a `813e9ac1-9845-493c-bbd7-07e8485a3015:1` feladatot kérdezte le. A `tasks/get` válaszában a lezárt feladat döntése `D-0001`, eredménye `accepted-with-changes`, megjegyzése „A gomb feliratát pontosítsuk.” volt. A döntés azonosítója egyezett az adatbázisban tárolttal (`packages/test-kit/test/docs/walkthrough.test.ts:81-99`).

Eltérések a tervtől:

- A [HTTP-próbakliens](../../packages/test-fixtures/src/server/mcp/integration/http.ts) a Desk címére küldi a `tasks/get` kérést.
- A HTML-kép már kijelöléskor elkészül (D4). A szerver mentéskor ellenőrzi és tárolja (`reviews/marks/write.ts:44-51`), az MCP a lezárt feladat lekérdezésekor tölti le (`apps/server/src/mcp/tasks/decision.ts`).
- A feladatot nemcsak döntés zárja le, hanem a felhasználó megjegyzése, a visszavonás és az új kör is (`tasks/migrations/tasks.ts:60-83`). Az ábra csak a döntés ágát mutatja.
- Feladat-képesség nélküli kliensnél nincs háttérkövetés. Ilyenkor a `review_follow` az aktuális állapotot adja vissza.
- Nincs kézbesítési határidő. A Review Desk csak a `pollIntervalMs: 30000` értéket adja meg.

## D4. mark-html: HTML jelölés képpel

```mermaid
sequenceDiagram
    participant Te
    participant Oldal as Beágyazott oldal
    participant Desk as Desk a Chrome-ban
    participant Bov as Bővítmény
    participant Chrome
    participant RD as Review Desk szerver
    participant MCP as Review Desk MCP
    participant Agent as MCP-kliens
    Te->>Desk: bekapcsolod a Jelölés rajzolása gombot
    Te->>Oldal: elemre kattintasz vagy keretet húzol
    Oldal->>Desk: vázlat üzenet postMessage-dzsel
    Desk->>Desk: a küldő keret, a token és az üzenet ellenőrzése
    Desk->>Bov: capture kérés postMessage-dzsel
    Bov->>Bov: allowedOrigin és frameId nulla
    Bov->>Chrome: tabs.captureVisibleTab
    Chrome-->>Bov: PNG data URL
    Bov-->>Desk: captured, dataUrl
    Desk->>Desk: cropMark kivágja a keret látható részét
    Desk-->>Te: megjegyzés űrlap a képpel
    Te->>Desk: megjegyzést írsz, Mentés
    Desk->>RD: POST /api/reviews/:reviewId/markers
    RD->>RD: PNG és méret ellenőrzés, média mentése, review_mark sor
    RD--)Desk: esemény: mark
    Agent->>MCP: tasks/get a döntés után
    MCP->>RD: a döntés és a kép lekérése
    RD-->>MCP: a döntés adatai és a kép bájtjai
    MCP-->>Agent: jelölés a kép aláírt letöltési címével
```

Kötés:

| Lépés | Hely |
|---|---|
| Az iframe sandbox | `apps/web/src/components/review/html/html-frame.tsx:87`, `sandbox="allow-scripts"` |
| A keret ellenőrzése | `apps/web/src/components/review/html/use-html-frame.ts:163-192`, `apps/web/src/lib/html-marks-messages.ts:38-49` |
| Képkérés és 3 másodperces időkorlát | A [`requestTabCapture`](../../packages/page-capture/src/lib/capture-requests.ts) az [alkalmazás beállításaiból](../../apps/web/config.json) kapja a várakozási időt. A `capture.requestMs` értéke `3000`. |
| A bővítmény ellenőrzése | A [`createBackgroundHandler`](../../packages/page-capture/src/capture/background.ts) ellenőrzi az [`allowedOrigin`](../../packages/page-capture/src/capture/origin.ts) eredményét és a `frameId === 0` feltételt. |
| A képernyőkép | A [`capture`](../../packages/page-capture/src/capture/background.ts) a `tabs.captureVisibleTab` hívás előtt és után is ellenőrzi, hogy a fül aktív-e ugyanabban az ablakban. |
| A kivágás a böngészőben | `apps/web/src/components/review/html/use-html-mark-draft.ts:45-74`, `cropMark` (sor 58) |
| Vázlat és mentés | `apps/web/src/components/review/html/use-html-marks.ts:85-95`, `apps/web/src/components/review/html/use-html-mark-draft.ts:76-88`, `apps/web/src/screens/review-html.tsx:105-117`, `apps/web/src/components/review/image/review-mark-api.ts:29-39`, `POST /api/reviews/:reviewId/markers` (`contract/http/reviews/group.ts:59`) |
| A szerver ellenőrzi a PNG-t és a méretet | `reviews/marks/capture.ts:13-23`, mentés: `reviews/marks/write.ts:44-47` |
| Tábla `review_mark` | `reviews/marks/migrations/marks.ts:7-16` |
| Esemény `mark` | `http/events/post-commit.ts:51-52` |
| Az agent a képet aláírt címen éri el | `apps/server/src/mcp/tasks/decision.ts` |

Parancs és megfigyelhető eredmény:

```sh
mise exec -- bun run browser html-mark-capture
```

A teszt (`packages/test-kit/browser/html-mark-capture/capture.spec.ts:223`, "captures the second live cart pane and reopens its stored crop after reload") ezt méri: a mentett kép bájtjai megegyeznek a mentés előtti előnézettel (sor 248), az újratöltés után a megnyitott kép szintén (sor 266), és a napló kiírja az SHA-256 értéket (sor 267).

Bizonyíték: [issue-59/html-two-pane-capture.png](https://github.com/EggProject/easter-review-desk/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-59/html-two-pane-capture.png), [issue-59/html-two-pane-reload.png](https://github.com/EggProject/easter-review-desk/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-59/html-two-pane-reload.png), [issue-58/capture-allowed-origin.png](https://github.com/EggProject/easter-review-desk/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-58/capture-allowed-origin.png) (a kérés a megengedett címről), [issue-58/capture-refused-origins.png](https://github.com/EggProject/easter-review-desk/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-58/capture-refused-origins.png) (elutasított címek), [issue-57/rejected-frame-state.png](https://github.com/EggProject/easter-review-desk/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-57/rejected-frame-state.png) (elutasított keret).

Végigfuttatás: a [Fizetés gomb jelölésének](https://github.com/EggProject/easter-review-desk/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-87/docs-html.png) sorszáma `1` volt. A keret belső szélessége kijelöléskor `743` képpont volt (`packages/mark-engine/src/page-marks.ts:249-268`). A `mark` esemény képét HTTP-n letöltve ugyanazt a SHA-256 értéket kapta a teszt, mint a `tasks/get` helyi képfájljára (`packages/test-kit/test/docs/walkthrough.test.ts:92-99`).

Eltérések a tervtől:

- A böngészőben a [`measureCapture`](../../packages/page-capture/src/lib/mark-capture.ts) megméri, a `cropMark` pedig kivágja a keret látható részét. A szerver a kész képet kapja, ellenőrzi és tárolja.
- A [`createBackgroundHandler`](../../packages/page-capture/src/capture/background.ts) csak a beállított Desk címéről, a legfelső keretből fogad képkérést (`frameId === 0`).
- Az ábra a szerver oldali ellenőrzést és a tárolást is mutatja, mert a terv ábrája ezt kihagyta.

## D5. submission-assign: beküldés hozzárendelése

```mermaid
flowchart TD
    A["Hozzárendelés nélküli POST /api/submissions/"] --> B["submission sor, esemény: submission"]
    B --> C["A beküldés a Nem hozzárendelt csoportban áll"]
    C --> D{"Ki rendeli hozzá?"}
    D -->|te| E["Beküldések képernyő: PATCH /api/submissions/:submissionId/assignment"]
    D -->|az agent| F["submissions_list: GET /api/events első snapshot eseménye"]
    F --> G["submission_assign: PATCH /api/submissions/:submissionId/assignment"]
    E --> H["UPDATE submission: issue_key, session_id. Esemény: submission"]
    G --> H
    H --> I(["A beküldés a Hozzárendelt csoportba kerül"])
```

Kötés:

| Lépés | Hely |
|---|---|
| Beküldés | `POST /api/submissions/` (`contract/http/submissions/group.ts:7`), a kliensben a [`submitToDesk`](../../packages/tab-drafts/src/live/submit/send.ts) függvény |
| Mentés és esemény | `http/submissions/handlers.ts:15-20`, esemény `submission` (sor 12) |
| Hozzárendelés | `PATCH /api/submissions/:submissionId/assignment` (`contract/http/submissions/group.ts:12,18`), kezelő: `http/submissions/handlers.ts:21-25` |
| A kérés szabálya: legalább session vagy issue | `contract/http/submissions/requests.ts:7-9` |
| Az írás | `submissions/assign.ts:9-22`, `UPDATE submission SET issue_key, session_id` |
| Tábla `submission` | `submissions/migrations/submissions.ts:7-15` |
| UI hívás | `apps/web/src/lib/submission-view.ts:32-36` |
| `submissions_list`: az első `snapshot` esemény beolvasása | `apps/server/src/mcp/tools/submissions-list/snapshot.ts`, szűrés: `apps/server/src/mcp/tools/submissions-list/register.ts` |
| `submission_assign` | `apps/server/src/mcp/tools/submission-assign/register.ts`, siker: `Hozzárendelve.` (sor 12) |

A bővítményben cél nélkül is beküldheted a jelöléseket. Ha munkamenetet vagy feladatot választasz, a szerver [mentéskor](../../packages/review-operations/src/submissions/save.ts#L25-L37) [minden választott célt ellenőriz](../../packages/submission-access/src/targets.ts#L25-L32). Ugyanazt a [közös céljegyzéket](../../packages/review-operations/src/queries/shared-targets.ts#L10-L20) olvassa, amelyet az [eseményfolyam](../../packages/event-delivery/src/http/events/stream.ts#L15-L19) állapotképe tartalmaz.

Ha közben akár egy cél is eltűnik, a szerver a teljes beküldést elutasítja. A [403-as válasz törzse üres](../../packages/hyper-transport/src/http/submissions/handlers.ts#L17-L26). A jelölések és megjegyzések az oldalpanelen maradnak. Válassz másik célt, vagy töröld a kiválasztást, majd küldd be újra.

Parancs és megfigyelhető eredmény:

```sh
mise exec -- bun run browser submission-tools
```

A teszt (`packages/test-kit/browser/submission-tools/submissions.spec.ts:54`, "moves sub-a through HTTP in Chrome and preserves its assigned card, note and signed picture after restart") a három nem hozzárendelt kártyából a `sub-a`-t a stdio hívással hozzárendeli (sor 83-84), a kártya a Hozzárendelt csoportba kerül, és az újraindítás után is ott marad.

A felületi ág: `packages/test-kit/browser/submissions/submissions.spec.ts:50-87`, a számláló `3`-ról `2`-re, majd `1`-re csökken, a mozgatott kártya a Nem hozzárendelt csoportban nincs többé (`toHaveCount(0)`, sor 87).

Az esemény ága: `packages/test-kit/browser/submission-storage/storage.spec.ts:26` ("streams reassignment of a committed cart submission and restores the new targets after reconnect").

Bizonyíték: [issue-63/submissions-groups.png](https://github.com/EggProject/easter-review-desk/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-63/submissions-groups.png), [issue-63/submissions-assigned.png](https://github.com/EggProject/easter-review-desk/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-63/submissions-assigned.png), [issue-76/agent-assignment.png](https://github.com/EggProject/easter-review-desk/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-76/agent-assignment.png), [issue-62/stored-submission.png](https://github.com/EggProject/easter-review-desk/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-62/stored-submission.png).

Végigfuttatás: a `40dcae06-f9ad-46e9-8c59-df6499d689da` beküldés a sikeres PATCH kérés (HTTP 200) után a **Nem hozzárendelt** csoportból a **Hozzárendelt** csoportba került. Az `a8b407ca-cb66-4f8f-90c4-781df7d9828e` hozzárendelés nélkül maradt (`packages/test-kit/browser/product-docs/walkthrough.ts:99-128`). [Mindkét csoport](https://github.com/EggProject/easter-review-desk/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-87/docs-submissions.png)

A `submissions_list` üres bemenettel minden beküldést visszaad. A `session_id` és az `issue` megadásával az MCP szűri az első pillanatkép adatait (`apps/server/src/mcp/tools/submissions-list/register.ts`). A felület és az MCP ugyanazon a PATCH útvonalon rendeli hozzá a beküldést.

## D6. ext-install: a bővítmény betöltése

```mermaid
flowchart TD
    A["Egyszeri telepítés a mindennap használt Google Chrome-ban"] --> E["chrome://extensions: Fejlesztői mód be, Kicsomagolt bővítmény betöltése"]
    E --> F["A mappa: a kiadás kicsomagolt ZIP-je, vagy saját buildnél az apps/extension/.output/chrome-mv3"]
    F --> S["Kitűzés, a Desk címének mentése"]
    S --> G["Kattintás az ikonra, az oldalpanel megnyílik és lekéri a célokat: GET /api/events"]
    G --> I(["Élő oldalon jelölsz, a beküldés POST /api/submissions/"])
```

Kötés:

| Lépés | Hely |
|---|---|
| A kiadás ZIP-je | `review-desk-chrome-extension.zip` minden GitHub-kiadásnál, `.github/scripts/release/extension-archive.mts` |
| Kicsomagolt bővítmény | `apps/extension/.output/chrome-mv3` |
| Az eszköztár művelete megnyitja az oldalpanelt | A [`startBackground`](../../packages/chrome-integration/src/chrome-integration.ts) a [bővítmény beállításaiból](../../apps/extension/config.json) kapja az `openPanelOnActionClick` értékét, amely `true`. |
| A művelet neve | A [WXT beállításaiban](../../apps/extension/wxt.config.ts) az `action.default_title` értéke `Review Desk`. |
| A bővítmény build parancsa | A [csomag](../../apps/extension/package.json) a `wxt build` parancsot futtatja. |
| Az oldalpanel szerverforgalma | Az [oldalpanel](../../apps/extension/src/screens/sidepanel/panel.tsx) az [`observeDeskChoices`](../../packages/tab-drafts/src/live/submit/observe.ts) hívásával indítja a figyelést. A [`watchDeskChoices`](../../packages/tab-drafts/src/live/submit/snapshot.ts) a `GET /api/events` pillanatképéből olvassa ki a munkameneteket és az ügyeket. A [`submitToDesk`](../../packages/tab-drafts/src/live/submit/send.ts) küldi a `POST /api/submissions/` kérést (`runtime/request-trust.ts:42-47`). |

A [kézi betöltés](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world) és a kitűzés helyi művelet. A beállított oldalpanel megnyitásakor indul az eseményfolyam olvasása.

Parancs és megfigyelhető eredmény:

```sh
mise exec -- bun run --cwd apps/extension extension:install-check
```

A [csomag parancsa](../../apps/extension/package.json#L8) a browser-harness [macOS-es ellenőrzését](../../packages/browser-harness/src/browser/extension-install/cli/check.ts#L57-L112) indítja. A próba [Chrome for Testinget és cua-drivert](../../packages/browser-harness/src/browser/extension-install/cli/config.ts#L18-L26) használ. Ideiglenes profilban betölti a kicsomagolt bővítményt, majd az eszköztár ikonjára kattint. Az oldalpanel megnyitását a `toolbar action clicked: the Review Desk side panel opened` üzenet jelzi. A próba visszaolvassa a mentett Desk-címet, három eredeten ellenőrzi a képkéréseket, majd törli a profilt.

Bizonyíték: [issue-61/extension-install.png](https://github.com/EggProject/easter-review-desk/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-61/extension-install.png), [issue-61/installed-action.png](https://github.com/EggProject/easter-review-desk/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-61/installed-action.png), [issue-68/app-extension.png](https://github.com/EggProject/easter-review-desk/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-68/app-extension.png).

Végigfuttatás: a Dockerben betöltött bővítmény azonosítója `afgaaifgboahlikkdmmnnlpolfhlkcca` volt. A rögzített ikonra kattintva megnyílt a dokkolt `chrome-extension://afgaaifgboahlikkdmmnnlpolfhlkcca/sidepanel.html` oldalpanel (`packages/test-kit/browser/product-docs/walkthrough.ts:89-98`).

A tervben szereplő bolti kiadás helyett a fejlesztői betöltést mutatjuk be. Linuxon a [Docker-próba](quickstart.md#automatikus-próba-dockerben) a [Chrome bővítménykezelőjében](../../packages/test-kit/browser/product-docs/walkthrough.ts#L30-L50) indítja a betöltést. A browser-harness Linux-vezérlője [kiválasztja a build mappáját](../../packages/browser-harness/src/browser/extension-install/linux/linux.ts#L271-L517), majd [rákattint az eszköztár ikonjára](../../packages/browser-harness/src/browser/extension-install/linux/linux.ts#L128-L269).
