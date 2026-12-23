---
name: ci-task-times
description: >-
  A CI-only Turbo-taskok taskonkénti futásidejének mérése a ci-task-summaries-ci-only artifactokból, minden elérhető
  CI-futásból, és a korlát kiszámítása a mért maximum háromszorosából, 5 perces lépcsőre kerekítve. Akkor használd, ha
  a CI-only taskokat újra kell mérni („mérd újra a CI-only taskokat”, „taskonkénti mérés”, „mennyi a taskok
  futásideje”, „mi legyen a task korlátja”), vagy egy CI-only task lassulását kell taskonként számokkal igazolni.
---
# CI-only taskok mérése

## Mikor használd

A Review Desk CI a GitHub Actionsben fut. A méréshez az ottani eredményeket használd. Ha nincs megfelelő artifact, jelezd a hiányt. Helyben csak szükséges, célzott hibavizsgálatot végezz.

- A CI-only taskok korlátjához friss mérés kell, vagy a mérési fájlt (agent-native: `scripts/ci-only-task-measurements.json`) kell frissíteni.
- Egy CI-only task lassulását kell taskonként, futások számával igazolni.
- Nem ezt használod, ha jobok vagy lépések idejét méred a jobs API-ból: arra a `ci-step-times` skill való.

## Eljárás

```mermaid
flowchart TD
    A["ci-task-times a repóra, TMPDIR a saját ideiglenes mappádban"] --> B{"0-val lépett ki?"}
    B -->|nem| C["a hibaüzenet oka: gh-hitelesítés, letöltés vagy kicsomagolás, nincs artifact, a mérési fájl nem olvasható vagy nem írható, egyetlen task sem lett mérve"]
    C --> A
    B -->|igen| D{"Minden CI-only task szerepel a kimenetben?"}
    D -->|nem| E["a hiányzó tasknak nincs cache nélküli futása: mérés nélkül marad, a jelentés megnevezi"]
    D -->|igen| M{"--measurements-szel futott?"}
    E --> M
    M -->|nem| F(["jelentés: táblázat, időszak, futások és artifactok száma, a mérés korlátai"])
    M -->|igen| G["a repóban: a generátor újraírja a korlátokat, majd az ellenőrzése"]
    G --> F
```

1. **A mérés:** [scripts/ci-task-times](scripts/ci-task-times), a `TMPDIR` a saját ideiglenes mappádra mutat, mert a letöltések oda kerülnek, és a szkript a végén törli őket:

   ```bash
   TMPDIR=<ideiglenes mappa> scripts/ci-task-times --repo <owner/név>             # JSON
   TMPDIR=<ideiglenes mappa> scripts/ci-task-times --repo <owner/név> --markdown  # táblázat
   ```

   A szkript a `gh`-t (bejelentkezve) és az `unzip`-et futtatja, mindkettő kell a `PATH`-on. A `--help` minden kapcsolót leír.

   **A mérési fájl frissítése:** a `--measurements <fájl>` a mérés után a megadott, már létező mérési fájlt is újraírja:

   ```bash
   TMPDIR=<ideiglenes mappa> scripts/ci-task-times --repo <owner/név> --measurements <repó-checkout>/scripts/ci-only-task-measurements.json
   ```

   - `measuredAt`: a mai nap (budapesti idő); `source`: a futások és az artifactok száma és a mért időszak.
   - `tasks`: minden mért task `{"maxSeconds", "runs"}` alakban, a pontos (milliszekundumos) maximummal és a futások számával. Egy korábbi `manualTimeoutSeconds` bejegyzés helyére a mérés lép.
   - Ha egy task bejegyzése (kézi korlát vagy korábbi mérés) az új mérésben nem szerepel, a bejegyzés változatlan marad, és a szkript a task nevét kiírja a hibakimenetre (`kept without a new measurement`).
   - A szkript a fájlt a letöltés előtt beolvassa: ha nem olvasható, vagy nincs benne `tasks` objektum, 1-gyel kilép, és semmit nem tölt le. Hiba esetén a fájl változatlan marad. Ha a futás egyetlen taskot sem mért (minden kért task cache-találat volt), a szkript 1-gyel kilép, és a fájl változatlan marad.

   Utána a repóban a generátor írja újra a korlátokat, a generált fájlok a repó formázóján mennek át, és az ellenőrzése zöld (agent-native: `node scripts/ci-only-tasks.ts --write`, majd `pnpm exec oxfmt --write turbo.json scripts/ci-only-task-manifest.json scripts/ci-only-task-limits.json scripts/ci-only-task-measurements.json`, majd `--check`). A diffben ezután csak a mérési és a korlátfájl változik.
2. **Mit mér a szkript:**
   - A repó minden le nem járt `ci-task-summaries-ci-only` artifactját, bármely ágról és bármely futáskimenettel. Minden artifactot az azonosítója alapján tölt le (`gh api`, `unzip`), ezért egy újrafuttatás mindkét kísérlete számít.
   - Csak azokat a taskokat, amelyeket az összesítő `turbo run` parancsa név szerint kér. A függőségként lefutó buildek kimaradnak.
   - Csak a cache nélküli (`MISS`) futásokat, a nem 0-val kilépőket is.
   - Taskonként: a futások száma, a medián, a p95 (legközelebbi rang) és a maximum egész másodpercben, a milliszekundumos kezdési és befejezési időből.
   - A korlát percben: `ceil(3 × max / 60 / 5) × 5`, legalább 5, mert a lépcsők sora 5-tel kezdődik (5, 10, 15, …). A korlát a pontos, milliszekundumos maximumból jön, nem a kiírt egész másodpercből.
   - `runs`: azoknak a futásoknak a száma, amelyek artifactjai adtak legalább egy Turbo-összesítőt. `artifacts`: az ilyen artifactok száma. Az az artifact, amelyben nincs `.turbo/runs` fájl, egyikbe sem számít.
3. **A kimenet ellenőrzése:** a taskok listáját összeveted a repó CI-only tasklistájával. Ha egy task hiányzik, a mért időszakban nem volt cache nélküli futása, ezért nincs mérése. A korlátja nem a mérésből jön, és a jelentés név szerint megnevezi.
4. **A jelentés:**
   - a táblázat taskonként, a szkript kimenetéből;
   - a mért időszak (`from`, `to`, budapesti idő: a legrégebbi és a legújabb olyan artifact létrehozási ideje, amely adott legalább egy Turbo-összesítőt) és a futások és az artifactok száma (`runs`, `artifacts`);
   - a mérés korlátai: a lejárt artifactok kiesnek, és egy elakadt, megszakított futásról nincs összesítő;
   - `--measurements` után a `kept without a new measurement` sorban megnevezett taskok, a régi bejegyzésükkel.

## Buktatók

- **Azonos nevű artifactok egy futásban:** a `gh run download -n` futásonként csak az első listázott, azonos nevű artifactot tölti le, ezért a szkript artifact-azonosítóval tölt (`gh api repos/<owner/név>/actions/artifacts/<id>/zip`).
- **Függőségi taskok a mérésben:** egy Turbo-összesítő a kért taskok függőségeit is tartalmazza (például egy app buildjét), és ezek is lehetnek `MISS` állapotúak. Ha a mérés nem szűr a `turbo run` parancs taskjaira, ezek CI-only taskként jelennek meg, és saját korlátot kapnak. A szkript ezért csak a parancsban név szerint kért taskokat számolja.
- **Nem minden JSON összesítő:** az artifactban a Turbo-összesítő mellett más JSON is lehet (például egy tervfájl tömbként). A szkript csak a `.turbo/runs/` alatti fájlokat olvassa.
- **Másodperces kerekítés:** ha a kezdési és a befejezési időt külön kerekíted egész másodpercre, a futásidő 1 másodperccel eltérhet a milliszekundumból számolttól. Két mérést csak azonos módszerrel vess össze. A korlátot ez ritkán változtatja meg, mert 5 perces a lépcső.
- **Kerekített maximum a mérési fájlban:** a generátor a fájl `maxSeconds` értékéből számol, ezért ha oda a kerekített egész másodperc kerül, a korlát eltérhet a szkript `limitMinutes` értékétől (100,4 s pontosan 10 perc, kerekítve 100 s, ami 5 perc). A szkript ezért a pontos maximumot írja a fájlba.
- **A generátor kimenete nem a repó formátuma:** a `--write` a fájlokat a saját formájában írja, ezért a formázó nélkül a `turbo.json` és a manifest is több ezer soros, csak formázási diffet kap, holott a tartalmuk nem változott. A `--check` ezt nem jelzi, mert a tartalmat hasonlítja, nem a szöveget. Ezért a `--write` után a repó formázója fut a generált fájlokon.
- **Az elakadt futás nem látszik:** ha egy job a saját időkorlátjánál áll le, az összesítő nem készül el, így a futás egyetlen taskja sem kerül a mérésbe. A mért maximum ezért a lefutott futásokból jön, nem a leglassabb valós esetből.

## Ellenőrzés

- `node --test scripts/test/` a skill mappájából: minden teszt zöld ([scripts/test/ci-task-times.test.mjs](scripts/test/ci-task-times.test.mjs)). A tesztek egy hamis `gh`-t tesznek a `PATH`-ra ([scripts/test/fixtures/gh](scripts/test/fixtures/gh)), valódi API-hívás és letöltés nélkül.
- A jelentés minden száma a szkript kimenetéből jön, az időszakkal és a futások számával együtt.
