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

Ha a bemenet üres, vagy a helyőrző szó szerint maradt, a user üzenetéből veszed a feladatot, és te adsz nevet és ágat. Feladatfájl nélkül a 2. lépés készíti el.

## Eljárás

```mermaid
flowchart TD
    A["Modell felváltva, feladat fájlba"] --> B["Worktree és függőségek"]
    B --> C["clauder -p a háttérben, a worktree gyökeréből"]
    C --> D{"Üzen a munkás?"}
    D -->|igen| E["Válasz a nevére"]
    E --> D
    D -->|nem, a futás véget ért| F["A jelentés, a diff és az ellenőrzések átnézése"]
    F --> G{"Elfogadható?"}
    G -->|nem| H["Új feladatleírás, új munkás, ugyanaz az ág"]
    H --> C
    G -->|igen| I(["Push, PR, takarítás"])
```

1. **Válassz modellt felváltva.** Páros számú issue első munkása `deepseek-flash-1214`, páratlané `glm-5.3`, és az issue-n belül minden további indítás a másik modell. A kódot mindig a másik modell nézi át, mint amelyik írta.
2. **Írd meg a feladatot egy fájlba** a `.agents/templates/agents/brief-chassis.md` vázból. A munkás a beszélgetésből semmit nem lát. A váz a saját munkameneted nevét is kéri: ezt a `ListAgents` fejléce adja („This session is …”), a lista maga már a többi munkamenet.
3. **Hozd létre a worktree-t** a projekt fő mappájából. A `<worktree-mappa>` a `.agents/config/folders.json` `worktree-folder` értéke. Meglévő ágnál a második sor helyett `git worktree add <worktree-mappa>/<ág> <ág>` áll, meglévő worktree-nél a lépés kimarad.

   ```bash
   git fetch origin
   git worktree add --no-track -b <ág> <worktree-mappa>/<ág> origin/main
   cd <worktree-mappa>/<ág>
   mise trust && mise install && mise exec -- bun install --frozen-lockfile
   ```

4. **Indítsd el a worktree gyökeréből, a háttérben** (Bash `run_in_background: true`). A `<skill>` ennek a skillnek a mappája az indító munkamenet checkoutjában, abszolút útvonallal.

   ```bash
   MISE_TRUSTED_CONFIG_PATHS="$PWD" $SHELL -ic 'clauder "$@"' clauder -p \
     --name "<feladatnév>-<modell>" \
     --model <modell> \
     --effort high \
     --permission-mode dontAsk \
     --settings <skill>/worker-settings.json \
     "$(cat <skill>/references/worker-rules.md <feladatfájl>)" </dev/null
   ```

   A jogokat a [worker-settings.json](worker-settings.json) adja, a magyarázatuk: [references/permissions.md](references/permissions.md). A [references/worker-rules.md](references/worker-rules.md) minden feladat elé bekerül, ezért a szabályait a feladatban nem ismétled meg.
5. **Beszélj vele a nevén:** `SendMessage`, a címzett a `--name` értéke. A munkás kérdése magától megérkezik hozzád, a végét a háttérfeladat jelzi.
6. **Ellenőrizd magad** a diffet és a parancsok eredményét. Javítókörre új munkás indul, teljes feladatleírással. A pusht, a PR-t és a merge-et te végzed.
7. **Takaríts:** `git worktree remove <worktree-mappa>/<ág>`, és töröld a feladatfájlt.

## Buktatók

- **Függőségek nélküli worktree-ben a munkás commitja elbukik** a commit hookon, és ő nem telepíthet, mert a csomagkezelő gyorsítótára a mappáján kívül van. Ezért a review-hoz létrehozott worktree-ben is te telepítesz, az indítás előtt.
- **Almappából indítva a commit `index.lock` hibával elbukik.** Mindig a worktree gyökeréből indíts.
- **A `clauder` lehet héjfüggvény,** amelyet csak az interaktív héj ismer, ezért hívja a `$SHELL -ic`.
- **`MISE_TRUSTED_CONFIG_PATHS` nélkül a `mise exec` elbukik** a `trusted-configs` írásánál, mert az állapotmappája a worktree-n kívül van. A változóval csak figyelmeztet, és lefut.
- **A skillek mappájába író teszt a munkásnál `EPERM` hibát ad,** mert a sandbox ezt a mappát írás ellen védi. Az ilyen tesztet az indító munkamenet futtatja.

## Ellenőrzés

- A `git worktree list` mutatja a munkás mappáját, és a neve a `ListAgents` listájában látszik, amíg fut.
- A futás után a `git status` a munkás worktree-jében tiszta, a commitjai az ágán vannak, a fő checkout nem változott.
