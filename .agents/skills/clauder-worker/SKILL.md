---
name: clauder-worker
description: >-
  Munkás indítása a `clauder` paranccsal (a `claude` burkolója) a `deepseek-flash-1214` és a `glm-5.3` modellel, egyenlő
  arányban: `claude -p` mód, saját Git worktree, csak arra a mappára szóló jogok, állandó internetelérés és
  munkamenetnév, amelyen az indító munkamenet üzenni tud neki. Akkor töltődik be, ha kódolást, javítást, review-t vagy
  más egységet kell munkásnak adni („indíts egy munkást”, „add ki munkásnak”, „clauderrel indítsd”, „deepseek”, „glm”),
  vagy ha egy ilyen futás hibázott, vagy takarítani kell utána.
---
# Munkás indítása clauderrel

## Mikor használd

- Egy lehatárolt feladatot a `deepseek-flash-1214` vagy a `glm-5.3` végez el.
- Egy ilyen munkásnak üzenni kell, vagy a futása után takarítani kell.

Más modell indítására nem való.

## Eljárás

1. **Válassz modellt felváltva.** Páros számú issue első munkása `deepseek-flash-1214`, páratlané `glm-5.3`, és az issue-n belül minden további indítás a másik modell. A kódot mindig a másik modell nézi át, mint amelyik írta.
2. **Írd meg a feladatot egy fájlba.** A munkás a beszélgetésből semmit nem lát. Legyen benne a cél, az írható fájlok, a teendő, az ellenőrző parancsok a várt eredménnyel, az, hogy commitoljon-e, és a saját munkameneted neve (a `ListAgents` fejléce mondja meg: „This session is …”, a lista maga már a többi munkamenet), ahová üzenhet.
3. **Hozd létre a worktree-t** a projekt fő mappájából. A `<worktree-mappa>` a `.agents/config/folders.json` `worktree-folder` értéke. A függőségeket is te telepíted, mert a munkás a mappáján kívüli gyorsítótárba nem írhat.

   ```bash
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

5. **Beszélj vele a nevén:** `SendMessage`, a címzett a `--name` értéke. A munkás kérdése magától megérkezik hozzád.
6. **Ellenőrizd magad** a diffet és a parancsok eredményét. A pusht, a PR-t és a merge-et te végzed.
7. **Takaríts:** `git worktree remove <worktree-mappa>/<ág>`, és töröld a feladatfájlt.

A munkásnak adott közös szabályok: [references/worker-rules.md](references/worker-rules.md).

## Jogok

A [worker-settings.json](worker-settings.json) a Claude Code saját beállításaiból áll:

| Beállítás | Mit ad |
|---|---|
| `blockReadsOutsideWorkingDirectories`, `blockWritesOutsideWorkingDirectories` | a worktree-n kívül nem olvas és nem ír |
| `sandbox.enabled`, `failIfUnavailable`, `allowUnsandboxedCommands: false` | a határ a parancsokra is érvényes, és sandbox nélkül semmi nem fut |
| `sandbox.network.allowedDomains: ["*"]`, `WebSearch`, `WebFetch`, `exa` | állandó internetelérés |
| `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB`, `sandbox.credentials` | a kulcsok és tokenek nem jutnak el a munkás parancsaihoz |
| `sandbox.filesystem.allowRead` | a `mise` telepített eszközei olvashatók, különben a `node` és a `bun` nem indul |

A repó közös `.git` mappája írható marad, mert a commithoz kell.

## Buktatók

- **A worktree gyökeréből indíts.** Almappából indítva a commit `index.lock` hibával elbukik.
- **A `clauder` lehet héjfüggvény,** ezért hívja az interaktív héj (`$SHELL -ic`).
- **`MISE_TRUSTED_CONFIG_PATHS` nélkül a `mise exec` elbukik** a `trusted-configs` írásánál, mert az állapotmappája a worktree-n kívül van. A változóval csak figyelmeztet, és lefut.
- **A skillek és a Claude-beállítások mappáját a sandbox írás ellen védi.** Az a teszt, amely oda ír ideiglenes fájlt, a munkásnál `EPERM` hibát ad. Az ilyen tesztet az indító munkamenet futtatja.
- **A `git push` tiltása parancsminta, nem védőfal.** A push joga a feladatban sem adható oda.
- **A mappahatár a fájlokat védi, a hálózat nyitott.** Titkot a feladatba és a worktree-be ne tegyél.

## Ellenőrzés

- A `git worktree list` mutatja a munkás mappáját, és a neve a `ListAgents` listájában látszik, amíg fut.
- A beállításfájl változtatása után mindkét modell egy próbafutásban elutasítást kap a `../` alá írásra és a worktree-n kívüli olvasásra, a `mise exec -- node --version`, a `curl -sSI https://example.com` és egy webes keresés pedig sikerül. A `curl` azért kell, mert a sandbox leírása az `allowedDomains` magában álló `*` értékét nem említi, csak a próba igazolja.

Források: [worktree](https://code.claude.com/docs/en/worktrees), [beállítások](https://code.claude.com/docs/en/settings-reference), [sandbox](https://code.claude.com/docs/en/sandbox-reference), [környezeti változók](https://code.claude.com/docs/en/env-vars), [mise](https://mise.jdx.dev/configuration/settings.html).
