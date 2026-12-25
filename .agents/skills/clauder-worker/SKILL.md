---
name: clauder-worker
description: >-
  Munkás ágens indítása a `clauder` paranccsal (a Claude Code egy modellrouteren át), `claude -p` módban, saját Git
  worktree-ben, mappára korlátozott írással, interneteléréssel és munkamenetnévvel. Az indító szkript egyenlő arányban osztja a
  munkát a beállított munkásmodellek között, és az indító munkamenet üzenetet válthat a futó munkással. Akkor töltődik
  be, ha a koordinátor kódolást, javítást, review-t vagy más egységet ad egy munkásnak („indíts egy munkást”, „add ki
  munkásnak”, „clauderrel indítsd”, „deepseek”, „glm”), vagy ha egy ilyen futás elakadt, hibázott vagy takarítani kell utána.
---
# Munkás indítása clauderrel

## Mikor használd

- Egy lehatárolt feladatot munkás végez el, és a modellje a projekt `.agents/config/clauder-worker.json` fájljában áll.
- Egy munkásnak üzenni kell, vagy egy munkás futását le kell állítani, ki kell vizsgálni vagy el kell takarítani.

Nem erre való: más modell indítása. Ahhoz annak a modellnek a saját skillje kell.

## Szabályok

- **A munkást mindig a szkript indítja,** soha nem kézzel írt `clauder` parancs. A szkript adja a worktree-t, a jogokat, a netelérést, a nevet és az arányos elosztást.
- **Egy feladat egy új munkás.** A javítókör is új indítás, teljes feladatleírással, ugyanarra az ágra.
- **A kódot más modell nézi át, mint amelyik írta.** A review indításakor a szerző modelljét `--exclude` zárja ki.
- **Egy ágon egyszerre egy munkás fut,** mert a worktree közös.

## Eljárás

```mermaid
flowchart TD
    A["Feladatleírás fájlba"] --> B["Az indító munkamenet neve: ListAgents első sora"]
    B --> C["clauder-worker.mjs a háttérben"]
    C --> D{"Üzenet jött a munkástól?"}
    D -->|igen| E["Válasz SendMessage-dzsel"]
    E --> D
    D -->|nem, a futás véget ért| F{"A status értéke finished?"}
    F -->|nem| G["Az error és a napló alapján az ok javítása"]
    G --> C
    F -->|igen| H["A diff és az ellenőrzések átnézése"]
    H --> I{"Rendben van?"}
    I -->|nem| A
    I -->|igen| J["Push, PR, majd takarítás"]
```

1. **Írd meg a feladatot egy fájlba.** A munkás a beszélgetésből semmit nem lát. A leírásban legyen benne: a cél és az oka, a már eldöntött kérdések, az írható fájlok, a pontos teendő, az ellenőrző parancsok a várt eredménnyel, és hogy commitoljon-e. A [references/worker-rules.md](references/worker-rules.md) szabályait a szkript magától a feladat elé írja, ezeket ne ismételd meg.
2. **Nézd meg a saját munkameneted nevét:** a `ListAgents` első sora adja. Ez a `--report-to` értéke, a munkás ide ír.
3. **Indítsd el a háttérben** (Bash `run_in_background: true`), a projekt mappájából:

   ```bash
   node <skill-mappa>/scripts/clauder-worker.mjs --name <feladatnév> --branch <ág> --brief <fájl> --report-to <saját név>
   ```

   A szkript ([scripts/clauder-worker.mjs](scripts/clauder-worker.mjs)) megkeresi az ág worktree-jét. Ha nincs, a `.agents/config/folders.json` szerinti helyen létrehozza, és lefuttatja benne a `prepare` parancsait. A munkamenet neve `<feladatnév>-<modell>` lesz. Több munkás indulhat egyszerre, mindegyik külön ágon.
4. **Beszélj vele a nevén.** A `SendMessage` a futó munkásnak a következő eszközhívása után átadja az üzenetet. A munkás kérdése magától megérkezik hozzád. Állapotot ne kérdezgess: a háttérfeladat jelez, amikor a futás véget ér.
5. **Olvasd el az eredményt.** A szkript JSON-t ír ki: `status`, `session`, `model`, `worktree`, `log`, `error` és `finalMessage`. A `finished` csak annyit jelent, hogy a futás rendben véget ért. A munkás saját ítélete a `finalMessage` YAML-jának `status` mezője.
6. **Ellenőrizd magad** a diffet és a parancsok eredményét, mielőtt elfogadod. A pusht, a PR-t és a merge-et te végzed.
7. **Takaríts.** Az elfogadott munka után töröld a futás naplóit (`log` és ugyanaz `.err` végződéssel). A mellettük álló `<szám>.json` marad, mert az elosztás ezekből számol. A worktree-t a munka lezárása után távolítsd el.

## Beállítások

A projekt `.agents/config/clauder-worker.json` fájljában:

| Kulcs | Jelentés |
|---|---|
| `models` | a munkásmodellek és az effortjuk; mindig a legkevesebbszer indított jön, egyenlőségnél a listában előbb álló |
| `base` | az új ág kiindulópontja |
| `prepare` | az új worktree-ben a sandboxon kívül lefutó parancsok, például a függőségek telepítése |
| `allowedTools`, `disallowedTools` | mit használhat kérdés nélkül, és mit soha; minden mást a `dontAsk` mód elutasít |
| `requiredTools` | a netelérés eszközei; ha egy hiányzik, a szkript leállítja a futást |
| `mcpServers` | a munkás MCP-szerverei; más nem töltődik be |
| `environment`, `removedEnvironment` | a munkás hozzáadott és eltávolított környezeti változói; a Git- és GitHub-hitelesítést ezek veszik el |
| `settings` | a worktree `.claude/settings.local.json` fájljába kerül; a sandbox csak bekapcsolva fogadható el |

A munkás a saját worktree-jén kívül sem írni, sem olvasni nem tud a felhasználó mappáiban. A `Read(./**)`, az `Edit(./**)` és a `Write(./**)` szabály a fájleszközöket korlátozza, a sandbox pedig a parancsokat. A szkript az olvasható helyekhez csak két útvonalat ad hozzá: a worktree-t és a repository közös Git-mappáját, mert a commithoz ez is kell. Az `allowRead` listára csak a futtatáshoz szükséges eszközök mappája kerül.

## Buktatók

- **Két `--settings` kapcsoló nem adódik össze,** csak az utolsó érvényes. A `clauder` már ad egyet, abban vannak a modellek kontextusméretei. Ezért a munkás beállítása a worktree helyi beállításfájljába kerül, nem kapcsolóba.
- **A `clauder` lehet héjfüggvény,** amelyet csak az interaktív héj ismer. A szkript ezért `$SHELL -ic` alakban hívja. Az interaktív héj figyelmeztetései (például a promptkezelőé) a `.err` naplóba kerülnek, és nem jelentenek hibát.
- **A megszakított héj után a `claude` tovább futhat,** ha saját folyamatcsoportot kapott. A szkript kikapcsolja a héj feladatkezelését, és a teljes csoportot állítja le. A futást ezért a háttérfeladat leállításával szakítod meg, nem egy-egy folyamat leállításával.
- **A `prepare` a sandboxon kívül fut,** ezért a `--base` csak olyan ág lehet, amelynek a tartalmát már átnézted.
- **A `Bash` nélküli engedélylista a legtöbb parancsot elutasítja,** például a `mise exec` alakot is, akkor is, ha a sandbox be van kapcsolva. A határt a sandbox adja, nem a parancsok listája.
- **A telepítés a sandboxban elbukik,** mert a csomagkezelő gyorsítótára a worktree-n kívül van. Új függőséget a koordinátor telepít.
- **Bypass módban futó koordinátor üzenete elakad:** a munkás az ilyen küldő üzenetét jóváhagyásig visszatartja, és `-p` módban ezt senki nem hagyja jóvá.

## Ellenőrzés

- A kiírt `worktree` nem a fő checkout, és a `session` neve látszik a `ListAgents` listájában, amíg a munkás fut.
- A naplómappa `<szám>.json` fájljaiban (a `log` mappája, a felhasználó állapotmappájában) a modellek darabszáma legfeljebb eggyel tér el, ha nem volt `--exclude`.
- A szkript változtatása után a tesztje zöld: `node --test scripts/test/` a skill mappájából ([scripts/test/clauder-worker.test.mjs](scripts/test/clauder-worker.test.mjs)). A teszt hamis `clauder` paranccsal fut.
