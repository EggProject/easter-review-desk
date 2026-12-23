---
name: deploy-smoke-local-repro
description: >-
  Az agent-native deploy smoke (deploy/smoke/run.ts) egy CI-bukásának reprodukálása egy saját Linux gépen,
  Dockerben, a bukott futás pontos image-eivel és commitjával, ciklusban, CPU-terheléssel, memórianyomással vagy
  konténerenkénti CPU-korláttal, és egy megszakadt megfigyelési keret kikényszerítése. Akkor használd, ha egy
  deploy-images smoke-sor időnként bukik („reprodukáld a smoke hibát”, „futtasd a smoke-ot a laptopon”, „próbáld
  előállítani dockerben”, „client never hydrated”, „COULD NOT FINISH a deploy smoke-ban”), vagy ha a smoke
  diagnosztikáját egy valódi futáson kell kipróbálni.
---
# Deploy smoke reprodukálása egy Linux gépen

## Mikor használd

A Review Desk CI a GitHub Actionsben fut. Helyben csak szükséges, célzott hibavizsgálatot végezz. Az alábbi lépések az agent-native saját smoke-próbájára vonatkoznak.

- Egy main deploy-images futás „Smoke the selected app images” lépése időnként bukik, és újrafuttatásra átmegy.
- A bukás okát a CI-napló nem nevezi meg, és ugyanazokkal az image-ekkel, helyben kell előidézni.
- A smoke harness egy változását egy valódi smoke-futáson kell kipróbálni, mielőtt a main-re kerül.

## Eljárás

```mermaid
flowchart TD
    A["A bukott job naplója: commit, image-tagek, digestek"] --> B["Image-ek a Macen, docker save | ssh docker load"]
    B --> C["Checkout a commitról git bundle-lel, runner konténer"]
    C --> D["Egy próbafutás terhelés nélkül"]
    D --> E{"Átment?"}
    E -->|nem| F["Beállítási hiba: javítod, újra D"]
    F --> D
    E -->|igen| G["Ciklus a tulajdonos által kért futásszámmal és változatokkal"]
    G --> H{"Előjött a CI-beli tünet?"}
    H -->|igen| I["A diagnosztikából és a konténernaplóból megnevezed az okot"]
    H -->|nem| J(["Jelented a mért számokat, a következő lépésről a tulajdonos dönt"])
    I --> K(["Jelentés a tulajdonosnak"])
```

1. **A bukott futás adatai.** A smoke a „build” jobban fut, a „Smoke the selected app images” lépésben. Az
   azonosítót a job lépéseiből veszed, nem egy kommentből:
   `gh run view <run> -R mimukodik/agent-native --json jobs --jq '.jobs[] | "\(.databaseId) \(.name)"'`.
   Egy újrafuttatott futásnál az első kísérlet jobjai a
   `gh api repos/mimukodik/agent-native/actions/runs/<run>/attempts/1/jobs` válaszában vannak. A naplót így töltöd le:
   `gh api --allow-escape-sequences repos/mimukodik/agent-native/actions/jobs/<job>/logs | sed 's/\x1b\[[0-9;]*m//g' > <fájl>`.
   A naplóból kiírod a commitot, az app és az auth image tagjét, és a kijelentkezett betöltés sorait.
2. **Az image-ek.** A ghcr image-ek privátak, és a token nem kerül a Linux gépre. A Macen egy ideiglenes
   `DOCKER_CONFIG` mappával jelentkezel be (`gh auth token | docker login ghcr.io -u <user> --password-stdin`), lehúzod
   az image-eket, és a mappát utána törlöd. Az amd64-es manifest és a config digestjét összeveted a CI-naplóéval
   (`docker buildx imagetools inspect <image>`), mert egy újrafuttatás ugyanarra a tagre új indexet tolhat. Átvitel:
   `docker save <image> | ssh <gép> docker load`.
3. **A checkout.** A Linux gépen nincs GitHub-remote, ezért a commit git bundle-lel megy át:
   `git bundle create <fájl> <alap>..<ref>`, `scp`, majd ott `git fetch <fájl> <ref>:<helyi-branch>` és
   `git worktree add <mappa> <helyi-branch>`. Az alap egy olyan commit, amely a gépen már megvan.
4. **A runner konténer.** Egy rögzített verziójú image a repo Node- és pnpm-verziójával, a Docker CLI-vel és a
   Chrome for Testing rendszerkönyvtáraival ([references/runner.md](references/runner.md)). Indítás:
   `docker run -d --name <runner> --network host -v /var/run/docker.sock:/var/run/docker.sock -v <munkamappa>:/work <image> sleep infinity`.
   Benne `pnpm install --frozen-lockfile` fut a checkout mappájában.
5. **Egy futás:**
   `docker exec -w /work/<checkout> -e PLAYWRIGHT_CHROMIUM_EXECUTABLE=<chrome> <runner> node --experimental-strip-types deploy/smoke/run.ts --app <app> --image <app-image> --auth-image <auth-image>`.
   Exit 0 az átment, 1 egy FAIL sor, 3 a „could not run” (COULD NOT FINISH).
6. **A ciklus.** Egy szkript futásonként egy sort ír egy TSV-be (futás, app, változat, exit, idő, tünet, eredmény,
   kezdés), a naplót pedig külön fájlba. A tünetet a naplóból greppeli (például `client never hydrated`). Egy
   háttérfigyelő csak akkor szól, ha a ciklus véget ért, meghalt, vagy egy futás a keresett tünettel bukott.
7. **Terhelési változatok**, a tulajdonos által kért mértékkel:
   - CPU-terhelés: egy konténer N szálon üres ciklust futtat.
   - Memórianyomás: egy konténer lefoglalja a szabad memóriát a kért tartalékig, `--memory-swap` a saját méretével
     egyenlő, `--oom-score-adj 1000`.
   - Konténerenkénti CPU-korlát: a runnerre `docker update --cpus <n>`. A harness által indított app-, auth- és
     Postgres-konténerekre csak egy helyi, nem commitolt patch ad korlátot a `deploy/smoke/docker.ts` `runContainer`
     függvényében (`--cpus` a konténernév vége alapján, egy környezeti változóból).
8. **Megszakadt keret kikényszerítése:** `-e BER528_TEST_WINDOW_CAP_MS=1` a futás parancsában. A keret 1 ms-os
   határral zárul, a futás exit 3-mal áll le, és a harness kiírja a megszakadt keret diagnosztikáját, ha a
   kipróbált commitban már benne van.
9. **Takarítás** siker, hiba és megszakítás után is a [clean skill](../clean/SKILL.md) szerint. Rögzítsd minden saját ideiglenes erőforrás pontos azonosítóját a létrehozáskor. Kizárólag a saját próbakonténereket, teszthez létrehozott képcímkéket, privát buildert, a hozzá tartozó gyorsítótárat és munkamappákat szabad eltávolítani az utolsó használat után. A szükséges naplók és a megosztott képek megmaradnak. Kövesd a [helyreállítási útmutatót](../../../.github/merge.md#cleanup-and-recovery).

## Buktatók

- **CPU-korlát levétele:** a `docker update --cpus 0` csendben nem csinál semmit, a korlát megmarad (docker/for-linux#558).
  Egy korlát nélküli változathoz a konténert újra kell indítani korlát nélkül, vagy a korlátot a gép CPU-számára kell
  állítani. Ellenőrzés: `docker inspect -f '{{.HostConfig.NanoCpus}}' <konténer>` és a cgroup `cpu.max` fájlja.
- **A CI gépe:** a deploy-images smoke nem a Blacksmith 2 vagy 4 vCPU-s runnerein fut, hanem a saját berek gépen
  (16 CPU, 32 GB, egyetlen Kubernetes node, túlfoglalt pod-limitekkel). A terhelés mértékét ehhez méred, nem a
  Blacksmith gépekhez.
- **Rejtett első kísérlet:** egy bukott, majd újrafuttatott futás a listában sikeresnek látszik. A bukást a
  kísérletenkénti jobokból olvasod ki (`attempts/<n>/jobs`).
- **Kihagyott smoke:** egy main futás smoke lépése `skipped` is lehet, ha a változás nem érint app image-et. Egy
  futásszámlálásba csak azok a kísérletek számítanak, amelyekben a lépés `success` vagy `failure`.
- **Escape-kódok:** a job naplója terminál-escape-kódokat tartalmaz. A `gh api` az `--allow-escape-sequences` nélkül
  elutasítja a kiírást, utána a `sed` szedi ki a kódokat.
- **SSH és zsh:** egy jelszóval védett SSH-kulcs `BatchMode`-ban csak az ssh-agentben működik (a felhasználó adja hozzá
  `ssh-add`-dal). Egy változóba tett `ssh ...` parancsot a zsh nem bont szavakra, ezért egy kis wrapper szkript
  hívja az `ssh`-t.
- **Erős CPU-korlát más hibát is hoz:** 0,25 CPU-s auth konténer mellett az app OAuth callbackje 503-at adhat
  („identity is temporarily unavailable”), mert a token- és userinfo-hívás 2 s-os határidővel fut. Ez nem a keresett
  tünet, és külön számolod.
- **Nem-reprodukálás:** ha a tünet nem jön elő, az nem bizonyítja, hogy a terhelésnek nincs köze hozzá. A jelentés
  kimondja, mit nem utánzott a beállítás.

## Ellenőrzés

- A terhelés nélküli próbafutás exit 0-val ment át, mielőtt a ciklus elindult.
- A TSV sorainak száma egyezik a kért futásszámmal, és a végén ott a `DONE` sor.
- A betöltött image-ek config digestje egyezik a CI-naplóban szereplő image-ével.
- A takarítás után a Linux gépen a `docker ps -a` és a `docker images` nem mutat a munkához tartozó konténert vagy
  image-et.
