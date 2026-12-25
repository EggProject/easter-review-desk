---
name: clauder-worker
description: >-
  Munkás indítása a `clauder` paranccsal (a `claude` burkolója) a `deepseek-flash-1214` és a `glm-5.3` modellel, egyenlő
  arányban: `claude -p` mód, saját Git worktree, csak arra a mappára szóló jogok, állandó internetelérés és
  munkamenetnév, amelyen az indító munkamenet üzenni tud neki. Paraméterrel: /clauder-worker <feladatnév> <ág>
  [feladatfájl]. Akkor töltődik be, ha kódolást, javítást, review-t vagy más egységet kell munkásnak adni („indíts egy
  munkást”, „add ki munkásnak”, „clauderrel indítsd”, „deepseek”, „glm”), vagy ha egy ilyen futás hibázott, vagy
  takarítani kell utána.
---
# Munkás indítása clauderrel

## Mikor használd

- Egy lehatárolt feladatot a `deepseek-flash-1214` vagy a `glm-5.3` végez el.
- Egy ilyen munkásnak üzenni kell, vagy a futása után takarítani kell.

Más modell indítására nem való.

## Indítás paraméterekkel

Indítás: `/clauder-worker <feladatnév> <ág> [feladatfájl]`. A bemenet: $ARGUMENTS

Ha a bemenet üres, vagy a helyőrző szó szerint maradt, a user üzenetéből veszed a feladatot, és te adsz nevet és ágat. Feladatfájl nélkül az 1. lépés készíti el.

## Eljárás

```mermaid
flowchart TD
    A["Feladat fájlba a vázból"] --> C["start-worker.mjs a háttérben"]
    C --> D{"Üzen a munkás?"}
    D -->|igen| E["Válasz a nevére"]
    E --> D
    D -->|nem, a futás véget ért| F["A jelentés, a diff és az ellenőrzések átnézése"]
    F --> G{"Elfogadható?"}
    G -->|nem| H["Új feladatleírás, új munkás, ugyanaz az ág"]
    H --> C
    G -->|igen| I(["Push, PR, takarítás"])
```

1. **Írd meg a feladatot egy fájlba** a `.agents/templates/agents/brief-chassis.md` vázból. A munkás a beszélgetésből semmit nem lát. A váz a saját munkameneted nevét is kéri: ezt a `ListAgents` fejléce adja („This session is …”), a lista maga már a többi munkamenet. A [references/worker-rules.md](references/worker-rules.md) minden feladat elé bekerül, ezért a szabályait nem ismétled meg.
2. **Indítsd el a háttérben** (Bash `run_in_background: true`), a projekt mappájából, a szkriptet a skill mappájában lévő útvonalán hívva:

   ```bash
   node <skill-mappa>/scripts/start-worker.mjs --name <feladatnév> --branch <ág> --brief <feladatfájl>
   ```

   A [scripts/start-worker.mjs](scripts/start-worker.mjs) felváltva választ a két modell közül, megnyitja vagy létrehozza az ág worktree-jét, telepíti a függőségeket, kiírja a teljes `clauder` parancsot, és elindítja a munkást `<feladatnév>-<modell>` néven. Review-nál az `--author <modell>` a kód szerzőjét zárja ki. Ha az ágon egy eszközbeállító fájl eltér az alaptól (például `mise.toml` vagy `package.json`), a szkript megáll, és felsorolja: ezeket átnézed, és ha rendben vannak, `--reviewed` kapcsolóval indítod újra. A `--print` csak a parancsot mutatja meg.
3. **Beszélj vele a nevén:** `SendMessage`, a címzett a munkamenet neve. A munkás kérdése magától megérkezik hozzád, a végét a háttérfeladat jelzi.
4. **Ellenőrizd magad** a diffet és a parancsok eredményét. Javítókörre új munkás indul, teljes feladatleírással. A pusht, a PR-t és a merge-et te végzed.
5. **Takaríts:** `git worktree remove <a kiírt mappa>`, és töröld a feladatfájlt.

## Beállítások

- [worker-config.json](worker-config.json): a munkásmodellek, az új ág alapja, az előkészítő parancsok és az átnézendő eszközbeállító fájlok mintája. Az effortot és azt, hogy egy modell elérhető-e, a szkript a projekt `.agents/config/models.json` táblájából olvassa.
- [worker-settings.json](worker-settings.json): a munkás jogai. A magyarázatuk, a korlátaik és a változtatásuk utáni próba: [references/permissions.md](references/permissions.md).

## Buktatók

- **Függőségek nélküli worktree-ben a munkás commitja elbukik** a commit hookon, és ő nem telepíthet, mert a csomagkezelő gyorsítótára a mappáján kívül van. Ezért a szkript minden indítás előtt telepít, a sandboxon kívül.
- **A `mise` figyelmeztetései a munkásnál nem hibák:** az állapotmappája a worktree-n kívül van, oda nem írhat, a parancs mégis lefut.
- **A skillek mappájába író teszt a munkásnál `EPERM` hibát ad,** mert a sandbox ezt a mappát írás ellen védi. Az ilyen tesztet az indító munkamenet futtatja.

## Ellenőrzés

- A `git worktree list` mutatja a munkás mappáját, és a neve a `ListAgents` listájában látszik, amíg fut.
- A futás után a `git status` a munkás worktree-jében tiszta, a commitjai az ágán vannak, a fő checkout nem változott.
- A szkript változtatása után a tesztje zöld: `node --test scripts/test/` ([scripts/test/start-worker.test.mjs](scripts/test/start-worker.test.mjs)). Hamis `clauder` és `mise` paranccsal, ideiglenes repóban fut.
