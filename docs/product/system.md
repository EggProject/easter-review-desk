# A rendszer ábrái: útvonalak, események és tárolt adatok

A hat ábra a tervben szereplő folyamatokat követi. Az útvonalakat, eseményeket és mentési lépéseket a megvalósítás alapján mutatja be.

A termékkód hivatkozásai a `27456ab2d45d53ce9465bff3c0a8c78418d6acc7` revízióra, a #87 próbája és képei a `fc247b07b36ea6af15bae23e7021b5f52a10a87d` revízió fájljaira vonatkoznak. A `contract/` előtag a `packages/contract/src/` mappát jelöli. Az `apps/`, `packages/` és `docs/` kezdetű útvonalak a tároló gyökeréhez, a többi az `apps/server/src/` mappához képest értendő.

A „Végigfuttatás” bekezdések az [egyetlen Docker-próba](quickstart.md#automatikus-próba-dockerben) eredményeit közlik. Az egyes ábrák mellett a kapcsolódó tesztek parancsa és a tesztkódban ellenőrzött viselkedés szerepel.

Kapcsolódó oldalak:

- Fejlesztői útmutató: [quickstart.md](quickstart.md)
- Végigfuttatás és képek: [docs-inbox.png](https://github.com/EggProject/easter-review-desk-mcp/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-87/docs-inbox.png), [docs-html.png](https://github.com/EggProject/easter-review-desk-mcp/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-87/docs-html.png), [docs-submissions.png](https://github.com/EggProject/easter-review-desk-mcp/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-87/docs-submissions.png)
- A #83 összehasonlító képei: [varakozok](https://github.com/EggProject/easter-review-desk-mcp/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-83/shell-navigation/result/varakozok.png), [keppar](https://github.com/EggProject/easter-review-desk-mcp/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-83/ordinary-viewers/result/keppar.png), [html](https://github.com/EggProject/easter-review-desk-mcp/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-83/html-extension/result/html.png), [dontesek](https://github.com/EggProject/easter-review-desk-mcp/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-83/shell-navigation/result/dontesek.png), [bekuldesek](https://github.com/EggProject/easter-review-desk-mcp/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-83/html-extension/result/bekuldesek.png), [bovitmeny-elo-oldal](https://github.com/EggProject/easter-review-desk-mcp/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-83/html-extension/result/bovitmeny-elo-oldal.png)

## Közös tudnivalók

- A szerver egy folyamat. Indítása: `bun apps/server/src/main.ts --data-dir <mappa>`, alapértelmezett cím `127.0.0.1:3000` (`apps/server/AGENTS.md:46-50`).
- Az MCP egy stdio folyamat. Indítása: `bun apps/mcp/src/main.ts --server <cím>`, a `CLAUDE_CODE_SESSION_ID` környezeti változóval (`apps/mcp/AGENTS.md:51-52`). A stdio átvitel szabálya: a szerver a stdout-ra csak érvényes MCP-üzenetet írhat, a naplózás a stderr-re mehet ([MCP transports](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports)).
- A tároló egy SQLite fájl és egy médiamappa: `store.sqlite` és `media/` az adatmappában (`storage/store.ts:10-11`).
- Minden íráshoz tartozik fejlécszabály. A feltöltés `multipart/form-data` és `x-review-desk: 1`, a többi írás `application/json`. Különben a válasz 415, illetve 403 (`http/desk-routes.ts:12-19`).
- Az élő események típusai: `snapshot`, `review`, `decision`, `comment`, `mark`, `submission`, `redirect` (`contract/http/events/events.ts:20-26`). A mentéshez kötött eseményt a szerver csak a mentés véglegesítése után küldi (`events/live.ts:32-36`, `http/events/post-commit.ts:19-22`).
- Az ábrák Mermaid blokkok. A szintaxis forrása: [Mermaid sequence diagrams](https://mermaid.js.org/syntax/sequenceDiagram.html) és [Mermaid flowcharts](https://mermaid.js.org/syntax/flowchart.html).

## D1. arch-server: a futó folyamatok és a közös tároló

A terv ábrája: `docs/artifact/site-src/diagrams.md:240`.

```mermaid
flowchart LR
    CC1["Claude Code session A"] -->|"stdio"| M1["Review Desk MCP A"]
    CC2["Claude Code session B"] -->|"stdio"| M2["Review Desk MCP B"]
    M1 -->|"HTTP: /api/sessions, /api/reviews, /api/tasks, /api/events"| SV["Review Desk szerver"]
    M2 -->|"HTTP"| SV
    SV --> DB[("store.sqlite")]
    SV --> MEDIA[("media/")]
    SV -->|"SSE: GET /api/events"| W["App ablak"]
    M1 -.->|"új Chrome-ablak indítása"| W
    M1 -.->|"meglévő ablak: POST /api/events/redirect"| SV
    W <-->|"postMessage"| EX["Review Desk bővítmény"]
    SV -->|"SSE: GET /api/events, hozzárendelési lehetőségek"| EX
    EX -->|"POST /api/submissions/"| SV
    W --> U(["Te"])
    EX --> U
```

Kötés:

| Elem | Hely |
|---|---|
| MCP bejelenti a session azonosítóját | `apps/mcp/src/session/register.ts:9-12`, `POST /api/sessions` (`contract/http/sessions/group.ts:17`), tárolás: `sessions/store.ts:7-13`, tábla: `sessions/migrations/sessions.ts:8` |
| Az eseményfolyam | `GET /api/events` (`contract/http/events/group.ts:9,25`), kezelő: `apps/server/src/http/events/stream.ts:17-20`, a böngésző `EventSource("/api/events")` (`apps/web/src/lib/snapshot-stream.ts:8`) |
| Az első esemény mindig `snapshot` | `events/live.ts:23-30`, a pillanatkép és a feliratkozás egy zár alatt készül |
| Meglévő ablak | `desk_open` hívja a `POST /api/events/redirect` útvonalat (`contract/http/events/group.ts:20`, `apps/mcp/src/tools/desk-open/open.ts:18-30`), esemény: `redirect` |
| Bővítmény küldése | `POST /api/submissions/` (`docs/extension/product/lib/live/submit/send.ts:20-30`) |
| Képkérés a bővítménytől | böngészőn belüli `postMessage`, nem szerverforgalom (`apps/web/src/lib/capture-requests.ts:4-24`) |
| Tároló | `storage/store.ts:10-11` |
| Migrációk sorrendje | `runtime/migrations.ts:12-22` |

Parancs és megfigyelhető eredmény:

```sh
mise exec node@24.21.0 -- bun run browser server-restart
```

Eredmény: a teszt (`packages/test-kit/browser/server-restart/restart.spec.ts:37`, "keeps the only waiting review and its preview after restarting the production server") újraindítja a szervert, és az egyetlen várakozó tétel az előnézetével együtt marad meg. A `store.sqlite` és a `media/` túléli az újraindítást.

Bizonyíték: [issue-35/server-restart.png](https://github.com/EggProject/easter-review-desk-mcp/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-35/server-restart.png), [issue-34/sse-reconnect.png](https://github.com/EggProject/easter-review-desk-mcp/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-34/sse-reconnect.png) (az eseményfolyam újrakapcsolása).

Végigfuttatás: a `http://127.0.0.1:3000` szerver `/api/events` adatfolyamában sorban `snapshot`, `review`, `mark`, `decision` és három `submission` érkezett. A napló az eseménytípusokat rögzítette (`packages/test-kit/test/docs/walkthrough.test.ts:101`).

Az MCP új ablakban közvetlenül a kért címre navigál. Ha a meglévő ablakot hozza előtérbe, a szerver `redirect` eseménnyel közli a célt (`apps/mcp/src/tools/desk-open/open.ts:15-30`, `apps/mcp/src/window/launch/chrome.ts:107-123`, `events/live.ts:31`).

## D2. upload: a fájl útja a tárolóig

A terv ábrája: `docs/artifact/site-src/diagrams.md:259`.

```mermaid
flowchart TD
    A["Az agent megadja a ZIP útvonalát"] --> B{"Az MCP el tudja olvasni?"}
    B -->|nem| X(["Hiba az útvonallal. Semmi nem jön létre"])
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
| Az MCP beolvassa a fájlt, hiba esetén az útvonalat is jelzi | `apps/mcp/src/media/upload/file.ts:4-10` |
| `POST /api/reviews`, `meta` és `file` mezők, `x-review-desk: 1` | `contract/http/reviews/group.ts:36,94`, `apps/mcp/src/media/upload/send.ts:12-16` |
| Kibontás, azonosító ellenőrzése, mérés | `reviews/intake/stage.ts:58-93`, `reviews/intake/save.ts:24-32`, `reviews/intake/media.ts:25-47` |
| Fejlécszabály, 415 és 403 | `http/desk-routes.ts:13-15` |
| A `meta` hibás: 400, hiányzó videó: 422 | `http/intake/upload.ts:13-28` |
| 422 és 404 leképezése | `http/intake/upload.ts:38-44` |
| Archívumszabályok: `unsafe-path`, `links-forbidden`, `missing-entry`, `damaged-archive`, `filesystem` | `uploads/archive/error.ts:3-13` |
| Az MCP a 422 üzenetét hibaként adja tovább | `apps/mcp/src/media/upload/send.ts:17` |
| Tranzakció és soronkénti írás | `reviews/intake/save.ts:35-54` |
| Tábla `review_intake` | `reviews/intake/migrations/intake.ts:7-16` |
| Média véglegesítése a tranzakcióban | `reviews/intake/save.ts:52`, `storage/media.ts:10-13` |
| Esemény a véglegesítés után | `http/events/post-commit.ts:41-46`, esemény: `review` |

Parancs és megfigyelhető eredmény:

```sh
mise exec node@24.21.0 -- bun run --cwd apps/server test:intake
```

Az elutasítás ágát ezek a tesztek mérik:

- `apps/server/test/reviews/intake/rules.test.ts:67-75`: a sérült archívum üzenete `other.png: damaged-archive: CRC-32 mismatch`, a hiányzó fájlé `Missing uploaded file: card.png`, ismeretlen tételre 404, hibás kérdéstípusra 400, és utána a tétel-, kör- és médiaszám `0`.
- `apps/server/test/reviews/intake/write-headers.test.ts:21-37`: fejléc nélkül 403 vagy 415, és nem jön létre sem sor, sem fájl.
- Az elfogadott ág: `apps/server/test/reviews/intake/kinds.test.ts:60` szerint a válasz `{ round: 1, warnings: [], earlierDecisions: [] }` plusz a `reviewId`.

Bizonyíték: [issue-28/intake-rounds.png](https://github.com/EggProject/easter-review-desk-mcp/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-28/intake-rounds.png), [issue-33/served-media.png](https://github.com/EggProject/easter-review-desk-mcp/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-33/served-media.png).

Végigfuttatás: a közvetlen `POST /api/reviews/` HTTP 200 választ adott. A `reviewId` értéke `813e9ac1-9845-493c-bbd7-07e8485a3015`, a `round` értéke `1`, a `warnings` és az `earlierDecisions` egyaránt `[]`. Az `old/main.html` SHA-256 értéke a forrásban, a `review_intake.media` mezőben és a mentett fájlnál is `4a3e6ba2081d0266c590f63794065e2f1e7e9a823eadb469c45f06e48c4af6fe` volt. A [várólistán](https://github.com/EggProject/easter-review-desk-mcp/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-87/docs-inbox.png) a **Kosár összesítése** cím látszik. Az új fül címe `/html/813e9ac1-9845-493c-bbd7-07e8485a3015/1/old/main.html` volt (`packages/test-kit/browser/product-docs/walkthrough.ts:61-76`).

A szerver ideiglenes mappába bontja ki a ZIP-et. Az adatbázis-tranzakció lezárása előtt átnevezi a médiamappát a fájlrendszerben. A fenti elutasítások esetén nem ment új kört.

## D3. answer: a kérdéstől a döntésig

A terv ábrája: `docs/artifact/site-src/diagrams.md:53`.

```mermaid
sequenceDiagram
    participant AG as Agent
    participant CC as Feladatokat támogató MCP-kliens
    participant MCP as Review Desk MCP
    participant RD as Review Desk szerver
    participant AP as App ablak
    participant TE as Te
    AG->>CC: review_send
    CC->>MCP: tools/call review_send
    MCP->>RD: POST /api/reviews
    RD-->>MCP: reviewId, round, warnings, earlierDecisions
    MCP-->>CC: a beküldés eredménye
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
    MCP-->>CC: completed, decisionId, outcome, note, markers helyi képútvonallal
    CC-->>AG: a feladat eredménye
    AG->>CC: review_send ugyanarra a tételre (új kör)
    CC->>MCP: tools/call review_send
```

Kötés:

| Lépés | Hely |
|---|---|
| `review_follow` a feladat-képességgel hívja a `POST /api/tasks` útvonalat | `apps/mcp/src/tools/review-follow/register.ts:27-40`, útvonal: `contract/http/tasks/group.ts:6,11` |
| Képesség nélkül a `review_follow` egyszeri olvasás | `apps/mcp/src/tools/review-follow/register.ts:21-24`, `apps/mcp/src/tasks/capability.ts:11-13` |
| A feladat tárolása, egy működő feladat tételenként | `tasks/follow.ts:17-27`, `tasks/migrations/tasks.ts:8-22` |
| `tasks/get`, a szerver olvasása | `apps/mcp/src/tasks/receiver.ts:32-41`, `GET /api/tasks/:taskId` (`contract/http/tasks/group.ts:7`) |
| `pollIntervalMs` értéke | `packages/contract/src/mcp/tasks.ts:12` és `contract/http/tasks/tasks.ts:6`: `30000` |
| Döntés mentése | `POST /api/reviews/:reviewId/decisions` (`contract/http/reviews/group.ts:41`), kezelő: `reviews/lifecycle/decide.ts:13-46`, esemény `decision`: `http/events/post-commit.ts:47` |
| Tábla `review_decision` | `reviews/lifecycle/migrations/lifecycle.ts:18-30` |
| A feladat lezárása döntéskor | `tasks/migrations/tasks.ts:50-58`, trigger `follow_task_on_decision` |
| A döntés és a képek összeállítása | `apps/mcp/src/tasks/decision.ts:14-39`, `apps/mcp/src/media/download/mark-pictures.ts:20-31`, `GET /api/decisions/:decisionId` (`contract/http/queries/group.ts:15`) |
| A kimenetek: `accepted`, `accepted-with-changes`, `rejected` | `packages/contract/src/domain/review.ts:7` |
| Új kör ugyanarra a tételre | `reviews/intake/save.ts:26-29,36`, a `follow_task_on_new_round` trigger (`tasks/migrations/tasks.ts:77-83`) |

Parancs és megfigyelhető eredmény:

```sh
mise exec node@24.21.0 -- bun run --cwd apps/mcp test:mcp-smoke
```

Az `apps/mcp/test/integration/tasks.test.ts:31-36` meglévő feladatra, a szükséges [kliensképesség](https://modelcontextprotocol.github.io/ext-tasks/specification/2026-07-28/tasks.html) nélkül ellenőrzi a `tasks/get` és a `tasks/cancel` `-32021` hibáját. A döntés után a feladat `completed` állapotú, a `decisionId` és a `review_intake.decision_id` egyaránt `D-0001` (85-93. sor).

Bizonyíték: [issue-29/lifecycle-state.png](https://github.com/EggProject/easter-review-desk-mcp/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-29/lifecycle-state.png), [issue-78/assembled-mcp/assembled-mcp-decision.png](https://github.com/EggProject/easter-review-desk-mcp/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-78/assembled-mcp/assembled-mcp-decision.png).

Végigfuttatás: a próbakliens a `813e9ac1-9845-493c-bbd7-07e8485a3015:1` feladatot kérdezte le. A `tasks/get` válaszában a lezárt feladat döntése `D-0001`, eredménye `accepted-with-changes`, megjegyzése „A gomb feliratát pontosítsuk.” volt. A döntés azonosítója egyezett az adatbázisban tárolttal (`packages/test-kit/test/docs/walkthrough.test.ts:81-99`).

Eltérések a tervtől:

- A terv Claude Code-ot mutat kliensként. A próba a [saját stdio klienssel](../../apps/mcp/test/integration/wire.ts#L29-L47) küldte a `tasks/get` kérést az MCP-folyamatnak.
- A HTML-kép már kijelöléskor elkészül (D4). A szerver mentéskor ellenőrzi és tárolja (`reviews/marks/write.ts:44-51`), az MCP a lezárt feladat lekérdezésekor tölti le (`apps/mcp/src/tasks/decision.ts:24-31`).
- A feladatot nemcsak döntés zárja le, hanem a felhasználó megjegyzése, a visszavonás és az új kör is (`tasks/migrations/tasks.ts:60-83`). Az ábra csak a döntés ágát mutatja.
- Feladat-képesség nélküli kliensnél nincs háttérkövetés. Ilyenkor a `review_follow` az aktuális állapotot adja vissza.
- Nincs kézbesítési határidő. A Review Desk csak a `pollIntervalMs: 30000` értéket adja meg.

## D4. mark-html: HTML jelölés képpel

A terv ábrája: `docs/artifact/site-src/diagrams.md:282`.

```mermaid
sequenceDiagram
    participant Te
    participant Oldal as Beágyazott oldal
    participant Desk as App ablak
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
    MCP-->>Agent: jelölés a letöltött kép helyi útvonalával
```

Kötés:

| Lépés | Hely |
|---|---|
| Az iframe sandbox | `apps/web/src/components/review/html/html-frame.tsx:87`, `sandbox="allow-scripts"` |
| A keret ellenőrzése | `apps/web/src/components/review/html/use-html-frame.ts:163-192`, `apps/web/src/lib/html-marks-messages.ts:38-49` |
| Képkérés és 3 másodperces időkorlát | `apps/web/src/lib/capture-requests.ts:4-24` |
| A bővítmény ellenőrzése | `docs/extension/product/lib/capture/background.ts:36-48`, `allowedOrigin` és `frameId` 0 |
| A képernyőkép | `docs/extension/product/lib/capture/background.ts:27` |
| A kivágás a böngészőben | `apps/web/src/components/review/html/use-html-mark-draft.ts:45-74`, `cropMark` (sor 58) |
| Vázlat és mentés | `apps/web/src/components/review/html/use-html-marks.ts:85-95`, `apps/web/src/components/review/html/use-html-mark-draft.ts:76-88`, `apps/web/src/screens/review-html.tsx:105-117`, `apps/web/src/components/review/image/review-mark-api.ts:29-39`, `POST /api/reviews/:reviewId/markers` (`contract/http/reviews/group.ts:59`) |
| A szerver ellenőrzi a PNG-t és a méretet | `reviews/marks/capture.ts:13-23`, mentés: `reviews/marks/write.ts:44-47` |
| Tábla `review_mark` | `reviews/marks/migrations/marks.ts:7-16` |
| Esemény `mark` | `http/events/post-commit.ts:51-52` |
| Az agent a képet helyi útvonalon kapja | `apps/mcp/src/tasks/decision.ts:22-31` |

Parancs és megfigyelhető eredmény:

```sh
mise exec node@24.21.0 -- bun run browser html-mark-capture
```

A teszt (`packages/test-kit/browser/html-mark-capture/capture.spec.ts:223`, "captures the second live cart pane and reopens its stored crop after reload") ezt méri: a mentett kép bájtjai megegyeznek a mentés előtti előnézettel (sor 248), az újratöltés után a megnyitott kép szintén (sor 266), és a napló kiírja az SHA-256 értéket (sor 267).

Bizonyíték: [issue-59/html-two-pane-capture.png](https://github.com/EggProject/easter-review-desk-mcp/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-59/html-two-pane-capture.png), [issue-59/html-two-pane-reload.png](https://github.com/EggProject/easter-review-desk-mcp/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-59/html-two-pane-reload.png), [issue-58/capture-allowed-origin.png](https://github.com/EggProject/easter-review-desk-mcp/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-58/capture-allowed-origin.png) (a kérés a megengedett címről), [issue-58/capture-refused-origins.png](https://github.com/EggProject/easter-review-desk-mcp/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-58/capture-refused-origins.png) (elutasított címek), [issue-57/rejected-frame-state.png](https://github.com/EggProject/easter-review-desk-mcp/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-57/rejected-frame-state.png) (elutasított keret).

Végigfuttatás: a [Fizetés gomb jelölésének](https://github.com/EggProject/easter-review-desk-mcp/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-87/docs-html.png) sorszáma `1` volt. A keret belső szélessége kijelöléskor `743` képpont volt (`packages/mark-engine/src/page-marks.ts:249-268`). A `mark` esemény képét HTTP-n letöltve ugyanazt a SHA-256 értéket kapta a teszt, mint a `tasks/get` helyi képfájljára (`packages/test-kit/test/docs/walkthrough.test.ts:92-99`).

Eltérések a tervtől:

- A böngésző a keret látható részét vágja ki (`apps/web/src/lib/mark-capture.ts:17-76`). A szerver a kész képet kapja, ellenőrzi és tárolja.
- A terv a bővítmény ellenőrzését "a felület címéről jött" kérésként írja. A kódban ez a megengedett cím és a `frameId === 0` feltétel (`docs/extension/product/lib/capture/background.ts:37`).
- Az ábra a szerver oldali ellenőrzést és a tárolást is mutatja, mert a terv ábrája ezt kihagyta.

## D5. submission-assign: beküldés hozzárendelése

A terv ábrája: `docs/artifact/site-src/diagrams.md:387`.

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
| Beküldés | `POST /api/submissions/` (`contract/http/submissions/group.ts:7`), kliens: `docs/extension/product/lib/live/submit/send.ts:20-30` |
| Mentés és esemény | `http/submissions/handlers.ts:15-20`, esemény `submission` (sor 12) |
| Hozzárendelés | `PATCH /api/submissions/:submissionId/assignment` (`contract/http/submissions/group.ts:12,18`), kezelő: `http/submissions/handlers.ts:21-25` |
| A kérés szabálya: legalább session vagy issue | `contract/http/submissions/requests.ts:7-9` |
| Az írás | `submissions/assign.ts:9-22`, `UPDATE submission SET issue_key, session_id` |
| Tábla `submission` | `submissions/migrations/submissions.ts:7-15` |
| UI hívás | `apps/web/src/lib/submission-view.ts:32-36` |
| `submissions_list`: az első `snapshot` esemény beolvasása | `apps/mcp/src/tools/submissions-list/snapshot.ts:7-20`, szűrés: `apps/mcp/src/tools/submissions-list/register.ts:22-23` |
| `submission_assign` | `apps/mcp/src/tools/submission-assign/register.ts:26-39`, siker: `Hozzárendelve.` (sor 12) |

Parancs és megfigyelhető eredmény:

```sh
mise exec node@24.21.0 -- bun run browser submission-tools
```

A teszt (`packages/test-kit/browser/submission-tools/submissions.spec.ts:54`, "moves sub-a through stdio in Chrome and preserves its assigned card, note and local picture after restart") a három nem hozzárendelt kártyából a `sub-a`-t a stdio hívással hozzárendeli (sor 83-84), a kártya a Hozzárendelt csoportba kerül, és az újraindítás után is ott marad.

A felületi ág: `packages/test-kit/browser/submissions/submissions.spec.ts:50-87`, a számláló `3`-ról `2`-re, majd `1`-re csökken, a mozgatott kártya a Nem hozzárendelt csoportban nincs többé (`toHaveCount(0)`, sor 87).

Az esemény ága: `packages/test-kit/browser/submission-storage/storage.spec.ts:26` ("streams reassignment of a committed cart submission and restores the new targets after reconnect").

Bizonyíték: [issue-63/submissions-groups.png](https://github.com/EggProject/easter-review-desk-mcp/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-63/submissions-groups.png), [issue-63/submissions-assigned.png](https://github.com/EggProject/easter-review-desk-mcp/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-63/submissions-assigned.png), [issue-76/agent-assignment.png](https://github.com/EggProject/easter-review-desk-mcp/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-76/agent-assignment.png), [issue-62/stored-submission.png](https://github.com/EggProject/easter-review-desk-mcp/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-62/stored-submission.png).

Végigfuttatás: a `40dcae06-f9ad-46e9-8c59-df6499d689da` beküldés a sikeres PATCH kérés (HTTP 200) után a **Nem hozzárendelt** csoportból a **Hozzárendelt** csoportba került. Az `a8b407ca-cb66-4f8f-90c4-781df7d9828e` hozzárendelés nélkül maradt (`packages/test-kit/browser/product-docs/walkthrough.ts:99-128`). [Mindkét csoport](https://github.com/EggProject/easter-review-desk-mcp/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-87/docs-submissions.png)

A `submissions_list` üres bemenettel minden beküldést visszaad. A `session_id` és az `issue` megadásával az MCP szűri az első pillanatkép adatait (`apps/mcp/src/tools/submissions-list/register.ts:20-33`). A felület és az MCP ugyanazon a PATCH útvonalon rendeli hozzá a beküldést.

## D6. ext-install: a bővítmény betöltése

A terv ábrája: `docs/artifact/site-src/diagrams.md:399`.

```mermaid
flowchart TD
    A{"Melyik Chrome-ban kell a bővítmény?"} -->|"az MCP által nyitott ablakban"| B["Az MCP saját profillal indítja a Chrome-ot"]
    B --> C["Minden indításkor Extensions.loadUnpacked a hibakereső csatornán"]
    C --> D(["A felület ablakában a jelölés működik"])
    A -->|"a mindennapi Chrome-ban"| E["chrome://extensions: Fejlesztői mód be, Kicsomagolt bővítmény betöltése"]
    E --> F["A mappa: docs/extension/product/.output/chrome-mv3"]
    F --> S["Kitűzés, a szerver indítása a --extension-id kapcsolóval, a Desk címének mentése"]
    S --> G["Kattintás az ikonra, az oldalpanel megnyílik és lekéri a célokat: GET /api/events"]
    G --> I(["Élő oldalon jelölsz, a beküldés POST /api/submissions/"])
```

Kötés:

| Lépés | Hely |
|---|---|
| Az MCP profilja és a bővítmény mappája | `apps/mcp/src/registration/window.ts:8,15`, a mappa: `docs/extension/product/.output/chrome-mv3` |
| Betöltés indításkor | `apps/mcp/src/window/launch/chrome.ts:89`, `Extensions.loadUnpacked` |
| Az eszköztár művelete megnyitja az oldalpanelt | `docs/extension/product/entrypoints/background.ts:24`, `openPanelOnActionClick: true` |
| A művelet neve | `docs/extension/product/wxt.config.ts:14`, `Review Desk` |
| A bővítmény build parancsa | `docs/extension/product/package.json:6`, `wxt build` |
| Az oldalpanel szerverforgalma | A munkamenetek és issue-k listája a `GET /api/events` pillanatképéből jön (`docs/extension/product/entrypoints/sidepanel/panel.tsx:106-114`, `docs/extension/product/lib/live/submit/snapshot.ts:16-32,63-72`). A beküldés `POST /api/submissions/` (`docs/extension/product/lib/live/submit/send.ts:20-30`, `runtime/request-trust.ts:42-47`). |

A [kézi betöltés](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world) és a kitűzés helyi művelet. A beállított oldalpanel megnyitásakor indul az eseményfolyam olvasása.

Parancs és megfigyelhető eredmény:

```sh
mise exec node@24.21.0 -- bun run --cwd docs/extension/product extension:install-check
```

A parancs (`docs/extension/product/package.json:8`) ideiglenes profilt hoz létre (`docs/extension/product/scripts/install-in-chrome/check.ts:61`), betölti a kicsomagolt bővítményt (sor 86), rákattint az eszköztár műveletére, és kiírja: `toolbar action clicked: the ... side panel opened` (sor 92). A parancs macOS-re és a `cua-driver`-re épül (`docs/extension/product/scripts/install-in-chrome/config.ts:17-24`). Ez a #61 korábbi ellenőrzése.

Bizonyíték: [issue-61/extension-install.png](https://github.com/EggProject/easter-review-desk-mcp/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-61/extension-install.png), [issue-61/installed-action.png](https://github.com/EggProject/easter-review-desk-mcp/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-61/installed-action.png), [issue-68/app-extension.png](https://github.com/EggProject/easter-review-desk-mcp/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-68/app-extension.png).

Végigfuttatás: a Dockerben betöltött bővítmény azonosítója `afgaaifgboahlikkdmmnnlpolfhlkcca` volt. A rögzített ikonra kattintva megnyílt a dokkolt `chrome-extension://afgaaifgboahlikkdmmnnlpolfhlkcca/sidepanel.html` oldalpanel (`packages/test-kit/browser/product-docs/walkthrough.ts:89-98`).

A tervben szereplő bolti kiadás helyett a fejlesztői betöltést mutatjuk be. Linuxon a [Docker-próba](quickstart.md#automatikus-próba-dockerben) a Chrome bővítménykezelőjét, a mappaválasztót és az eszköztári ikont használja (`packages/test-kit/browser/product-docs/walkthrough.ts:26-47`, `docs/extension/product/scripts/install-in-chrome/linux.ts:3-26`).
