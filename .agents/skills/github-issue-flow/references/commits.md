# Commit- és PR-cím: forma, típus, zárójel és ellenőrzés

## Tartalom

- [Az elvárás](#az-elvárás)
- [A típus kiválasztása](#a-típus-kiválasztása)
- [A típusok](#a-típusok)
- [A zárójelbe írható nevek](#a-zárójelbe-írható-nevek)
- [Jó és rossz címek](#jó-és-rossz-címek)
- [Hol ellenőrzi gép](#hol-ellenőrzi-gép)
- [Bekötés egy repóban](#bekötés-egy-repóban)
- [Források](#források)

## Az elvárás

```text
típus(zárójel)!: rövid leírás (#N)
```

1. **A PR címe a legfontosabb.** Squash merge után ez lesz a commit címe az alapértelmezett branchen, és ebből készül a verzió és a kiadási jegyzet. A PR címe az egész változást írja le.
2. **A branch minden commitja is ezt a formát követi**, az üres indító commit is: `chore: start work on #N`.
3. A `típus` a lenti tizenegy egyike, kisbetűvel.
4. A `(zárójel)` elhagyható. Ha van, csak a projekt listájában szereplő név állhat benne.
5. A `!` azt jelenti, hogy a felhasználónak vagy az üzemeltetőnek tennie kell valamit a frissítéshez, mert valami nem kompatibilis. A PR címében mindig `!` jelöli, nem csak a `BREAKING CHANGE:` lábléc.
6. A leírás kisbetűvel kezdődik, nincs a végén pont, és a teljes első sor legfeljebb 72 karakter. A commitlint csak 100 karakter fölött jelez, a 72-t neked kell betartanod.
7. A cím végén zárójelben az issue száma áll: `(#N)`. Csak akkor marad el, ha a munkának nincs issue-ja. A lenti példákból a rövidség kedvéért hiányzik.
8. A commit törzse egy üres sor után jön, `What:`, `Why:` és `How:` részből áll, és a sorai legfeljebb 72 karakteresek. A sablonja az `.agents/templates/git/commit.md`, a PR címéé és leírásáé az `.agents/templates/git/pr.md`. Az üres indító commitra (2. pont) a 7. és a 8. pont nem vonatkozik.
9. A Git saját merge commitja kivétel, azt nem kell átírni. A `Revert "..."` alakú cím viszont hibás: `revert: <az eredeti leírás>` kell helyette.

## A típus kiválasztása

A típust a hatás dönti el, nem az, hogy melyik fájl változott. A kérdés: **mást tapasztal-e az, aki a kiadott terméket használja vagy üzemelteti?** Az első igaz ág számít.

```mermaid
flowchart TD
    A{"Változik a kiadott termék viselkedése?"} -->|igen| B{"Mi változik?"}
    B -->|"eddig nem lehetett, most lehet"| C(["feat"])
    B -->|"rossz volt, most jó"| D(["fix"])
    B -->|"ugyanaz, csak gyorsabb vagy kisebb"| E(["perf"])
    B -->|"egy korábbi változás visszavonása"| F(["revert"])
    A -->|nem| G{"Mihez nyúl a PR?"}
    G -->|"a termék kódjához"| H(["refactor"])
    G -->|"csak teszthez"| I(["test"])
    G -->|"csak dokumentációhoz"| J(["docs"])
    G -->|"a CI-hez"| K(["ci"])
    G -->|"a fordításhoz vagy csomagoláshoz"| L(["build"])
    G -->|"csak formázáshoz"| M(["style"])
    G -->|"máshoz"| N(["chore"])
```

- **Több minden van egy PR-ben:** a legnagyobb hatású rész típusa számít. Egy `feat`, amelyhez teszt és dokumentáció is tartozik, `feat`.
- **A `refactor` nem változtat viselkedést.** Ha közben egy hiba is megjavul, az `fix`.
- **A CI, a teszt vagy egy fejlesztői eszköz javítása nem `fix`**, hanem `ci`, `test` vagy `chore`. A `fix` új verziót ad ki, pedig a terméken semmi nem változott.
- **Függőség frissítése:** ha a termékkel együtt kikerül, és a felhasználót érinti (például biztonsági javítás), `fix(deps)`. Minden más `build(deps)` vagy `chore(deps)`.

## A típusok

| Típus | Mikor való | Kiadás | Példa |
|---|---|---|---|
| `feat` | új képesség, vagy egy meglévő bővítése, amelyet a felhasználó észrevesz | minor | `feat(web): add a dark theme` |
| `fix` | a kiadott termék hibájának javítása | patch | `fix(server): keep the session after a restart` |
| `perf` | ugyanaz a viselkedés, gyorsabban vagy kevesebb erőforrással | patch | `perf(web): load the list in pages` |
| `revert` | egy korábbi változás visszavonása | patch | `revert: add a dark theme` |
| `refactor` | a termék kódja változik, a viselkedése nem | nincs | `refactor(server): share the request parser` |
| `build` | fordítás, csomagolás, a build függőségei | nincs | `build: pin the base image` |
| `docs` | csak dokumentáció | nincs | `docs: describe the setup` |
| `test` | csak teszt | nincs | `test(web): cover the empty list` |
| `ci` | CI-workflow és a CI szkriptjei | nincs | `ci: cache the browser image` |
| `style` | formázás, a kód jelentése nem változik | nincs | `style: sort the imports` |
| `chore` | minden más karbantartás | nincs | `chore: update the linter` |

- A táblázat a semantic-release alapértéke, egy kivétellel: a `revert:` típus csak akkor patch, ha a `releaseRules` felveszi, különben az üzenetben a Git `This reverts commit <hash>.` sora kell hozzá.
- A `!` bármelyik típusnál kiadást indít. Alapból major, de 1.0 előtt a repó minorra állíthatja. Mindig a repó `.releaserc.json` fájljának `releaseRules` része számít.
- Ha egy kiadásba több PR kerül, a legnagyobb lépés dönt, és egyetlen verzió készül.
- A „nincs” nem azt jelenti, hogy a változás elvész: a kódja a következő kiadással megy ki, csak a jegyzetben nem szerepel.
- A `refactor` patch-ként is beállítható (`{ "type": "refactor", "release": "patch" }`). Ez akkor kell, ha a termék csak kiadáskor frissül, és a belső átírásnak is azonnal ki kell mennie. Különben felesleges verziót ad.

A típus nem ugyanaz, mint az issue típusa vagy a label: [rules.md](rules.md#commit-típus-issue-típus-és-label).

## A zárójelbe írható nevek

A zárójelben a repó érintett része áll. A választékot a projekt `.agents/config/commit-scopes.json` fájlja adja, a commitlint is ezt olvassa:

```json
{
  "scopes": ["web", "server", "deps"]
}
```

- **Az első listát az install írja** a `--scope web,server,deps` értékéből ([install.md](install.md#a-zárójelbe-írható-nevek)). Az ágens előbb javaslatot tesz a repó csomagjaiból és a korábbi commitok zárójeleiből, és a user hagyja jóvá.
- **Később** a fájlt szerkeszted, vagy az installt futtatod újra a teljes új listával. Mindkettő PR-ben megy.
- Jó név az, amelyet a kiadási jegyzet olvasója is ért: egy csomag vagy a termék egy része. Nem jó név a fájlnév, az issue száma és a típus megismétlése.
- Ha a változás több részt érint, a zárójel elmarad, vagy vesszővel több név áll benne: `feat(web,server): ...`.

## Jó és rossz címek

| Rossz | Miért | Jó |
|---|---|---|
| `Dark theme` | nincs típus | `feat(web): add a dark theme` |
| `feature: add a dark theme` | ismeretlen típus | `feat: add a dark theme` |
| `fix(login-page.tsx): keep the focus` | a név nincs a listában | `fix(web): keep the focus` |
| `fix(ci): cache the image` | kiadást indít, pedig a termék nem változott | `ci: cache the image` |
| `chore: fix the login` | a felhasználót érintő javítás kimarad a kiadásból | `fix(web): accept a long password` |
| `refactor: rename the /users endpoint` | a hívóknak változtatniuk kell | `feat(server)!: rename the /users endpoint` |
| `fix: Update.` | nem mond semmit, nagybetű és pont van benne | `fix(server): answer an empty search` |

## Hol ellenőrzi gép

A helyi hook gyors visszajelzés, de kihagyható (`--no-verify`), ezért a CI a kapu. Az ágens a hookot nem kerüli meg: a jelzett hibát javítja.

| Mikor | Mi fut | Miért itt |
|---|---|---|
| `commit-msg` | commitlint az üzenetre | a hiba a commit pillanatában javítható, később az előzményt kell átírni |
| `pre-commit` | a linter, csak a staged fájlokra | egy fájlból eldönthető, pár másodperc |
| `pre-push` | típusellenőrzés az egész repóra | több fájl együtt dönti el, ezért commitonként lassú lenne |
| CI, minden PR-en | commitlint a PR címére és a commitjaira, és a teljes ellenőrzés | nem kerülhető meg |

A `pre-push` akkor hasznos, ha olcsóbb, mint egy elbukott CI-futás. Mérd meg hidegen és gyorsítótárral: nagyjából 30 másodperc fölött a típusellenőrzést is a CI-re hagyod. Teszt, build és böngésző nem kerül bele.

A lefthook 2.3.3 kihagyja a `pre-push` parancsait, ha a push csak fájlt töröl, vagy ha nem az éppen kiválasztott branch megy fel ([lefthook #1612](https://github.com/evilmartians/lefthook/issues/1612)). Ilyenkor a típushibát a CI jelzi.

## Bekötés egy repóban

A csomagok: `@commitlint/cli`, `@commitlint/config-conventional` és `lefthook`, fejlesztői függőségként, rögzített verzióval. A parancsokat a repó saját szkriptjeihez igazítod.

1. `commitlint.config.mjs`:

   ```js
   import commitScopes from "./.agents/config/commit-scopes.json" with { type: "json" }

   export default {
     extends: ["@commitlint/config-conventional"],
     defaultIgnores: false,
     rules: { "scope-enum": [2, "always", commitScopes.scopes] },
   }
   ```

   A `defaultIgnores: false` azért kell, mert alapból a commitlint átengedi a `Revert "..."` és a `fixup!` kezdetű címet, és squash után ezekből nem készül kiadás.

2. `lefthook.yml`:

   ```yaml
   commit-msg:
     skip:
       - merge
     jobs:
       - name: commit message
         run: npx --no -- commitlint --strict --edit {1}

   pre-commit:
     skip:
       - merge
     jobs:
       - name: lint
         glob: "*.{ts,tsx,mts,cts}"
         run: npx --no -- eslint --no-warn-ignored {staged_files}

   pre-push:
     jobs:
       - name: typecheck
         run: npm run typecheck
   ```

   A hookokat a lefthook telepítése írja be, vagy a `npx lefthook install`. A `CI` környezeti változó mellett a telepítés nem ír hookot.

3. A CI-ben egy kötelező ellenőrzés a PR címére, amely az `edited` eseményre is lefut, mert különben a cím javítása nem indítja újra.
4. A repó beállításában a squash üzenete a PR címe:

   ```bash
   gh api -X PATCH repos/OWNER/REPO -f squash_merge_commit_title=PR_TITLE -f squash_merge_commit_message=BLANK
   ```

5. Próba: `echo 'feature: x' | npx --no -- commitlint` hibával lép ki, az `echo 'feat: x' | npx --no -- commitlint` 0-val.

## Források

Megnyitva 2026-12-24-én. A cikkeknél a megjelenés napja áll.

| Állítás | Források |
|---|---|
| Squash merge után a PR címe számít, ezért azt kell ellenőrizni | [ReleasePad, 2026-10-10](https://www.releasepad.io/blog/commitlint/), [Khimananda Oli, 2026-08-10](https://khimananda.com/blog/conventional-commits-and-semantic-versioning), [GitHub Docs](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/configuring-commit-squashing-for-pull-requests) |
| A tizenegy típus | [commitlint config-conventional](https://github.com/conventional-changelog/commitlint/tree/master/%40commitlint/config-conventional), [InsiteChat, 2026-05-16](https://insitechat.ai/blog/conventional-commits-guide-2026), [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/) |
| A típust a felhasználó által látott viselkedés dönti el | [ReleasePad, 2026-05-07](https://www.releasepad.io/blog/conventional-commits-developers-guide-to-better-changelogs/) („If behaviour changed for anyone, it’s not a refactor.”), [InternQuest, 2026-04-27](https://internquest.app/guides/conventional-commits-cheat-sheet/) („Did the user-visible behavior change?”) |
| `feat` minor, `fix` és `perf` patch, a többi nem ad kiadást | [commit-analyzer alapszabályai](https://github.com/semantic-release/commit-analyzer/blob/master/lib/default-release-rules.js), [ReleasePad, 2026-05-07](https://www.releasepad.io/blog/conventional-commits-developers-guide-to-better-changelogs/), [Coding Protocols, 2026-06-01](https://codingprotocols.com/tutorials/semantic-versioning-conventional-commits) |
| A `refactor` patch-ként is beállítható | [commit-analyzer](https://github.com/semantic-release/commit-analyzer), [Jérémie Litzler, 2026-02-09](https://iamjeremie.me/post/2026-02/semantic-release-with-github/) |
| `!` bármelyik típusnál nem kompatibilis változás | [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/), [ReleasePad, 2026-05-07](https://www.releasepad.io/blog/conventional-commits-developers-guide-to-better-changelogs/) |
| Egy függőség szokásos frissítése `build(deps)` vagy `chore(deps)`, és nem ad kiadást. A termék függőségére a `fix` is szokás | [ReleasePad, 2026-05-07](https://www.releasepad.io/blog/conventional-commits-developers-guide-to-better-changelogs/) (`build(deps)`), [Coding Protocols, 2026-06-01](https://codingprotocols.com/tutorials/semantic-versioning-conventional-commits) (`chore(deps)`), [Renovate](https://docs.renovatebot.com/semantic-commits/) (a termék függőségeire `fix`, a többire `chore`), [Dependabot](https://docs.github.com/en/code-security/dependabot/working-with-dependabot/dependabot-options-reference) (külön `prefix` és `prefix-development`) |
| A zárójel a repó egy részét nevezi meg, és a `scope-enum` ellenőrzi | [commitlint `scope-enum`](https://commitlint.js.org/reference/rules.html), [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/), [Dan Onoshko, 2026-07-14](https://dangreen.blog/post/how-to-setup-conventional-commits-in-javascript-project-2026-edition/) |
| commitlint helyi `commit-msg` hookban, és a CI-ben is | [commitlint](https://commitlint.js.org/guides/local-setup.html), [ReleasePad, 2026-10-10](https://www.releasepad.io/blog/commitlint/), [DevOpsil, 2026-03-20](https://devopsil.com/articles/2026-03-21-semantic-versioning-automated-releases) |
| lefthook: `commit-msg`, `{staged_files}`, `skip: merge` | [lefthook commitlint példa](https://github.com/evilmartians/lefthook/blob/master/docs/examples/commitlint.md), [lefthook skip](https://github.com/evilmartians/lefthook/blob/master/docs/configuration/skip.md), [recca0120, 2026-03-08](https://recca0120.github.io/en/2026/03/08/lefthook-git-hooks/) |
| `pre-commit`: egy fájlból eldönthető, gyors ellenőrzés | [Francesco Montelli, 2026-09-10](https://montelli.dev/en/blog/automatizzare/dx/pre-commit-hooks-worth-it/), [SpecStory, 2026-09-28](https://specstory.com/learning/ci-cd/pre-commit-vs-pre-push-vs-ci) |
| `pre-push`: ami tovább tart, például a típusellenőrzés | [CODERCOPS, 2026-06-06](https://blog.codercops.com/blog/pre-commit-hooks-code-quality-2026), [SpecStory, 2026-09-28](https://specstory.com/learning/ci-cd/pre-commit-vs-pre-push-vs-ci). Francesco Montelli a típusellenőrzést a CI-re hagyja, ezért dönt a mért idő |
