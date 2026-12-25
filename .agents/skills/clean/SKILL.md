---
name: clean
description: >-
  Az ágens a munkája végén eltakarítja a saját maradékait: leállítja a saját háttérfeladatait és monitorait, eltávolítja
  a worktree-ket, a helyi brancheket, az ideiglenes és scratchpad bejegyzéseket, a Docker konténereket és image-eket,
  amelyeket ő vagy az általa indított ágensek hoztak létre. Egy csak olvasó szkript leltárt ad előtte és utána, a nem
  commitolt munka megmarad, és ami nem igazolhatóan saját, azt az ágens nem törli, hanem jelenti.
  Akkor töltődik be, ha egy munka, egy egység vagy egy munkamenet véget ér, és a jelentés előtt takarítani kell, vagy ha
  takarítást kérnek („takaríts fel”, „töröld a maradékot”, „töröld a régi worktree-ket”, „takarítsd ki, amit a korábbi
  munkamenetben csináltál”, „szabadítsd fel a Docker helyet”, „clean up after yourself”).
---
# Takarítás munka után

## Mikor használd

- Egy munka (issue, egység, review, mérés) végén, a jelentés előtt.
- Koordinátorként, amikor az általad indított ágensek futása véget ért: az ő maradékuk is a tiéd.
- Ha takarítást kérnek egy korábbi munkameneted maradékára, akár több napos maradékra is.

Siker, hiba és megszakítás után is kötelező. Minden létrehozáskor rögzítsd a saját erőforrás pontos nevét vagy útvonalát, az időpontot és a létrehozás bizonyítékát. A delegált munka végén a koordinátor összesíti az igazolt tételeket.

## Alapszabályok

**A projekt munkáját a Git őrzi.** Külön helyi mentést csak a tulajdonos kifejezett kérésére készíthetsz. Ez vonatkozik a ZIP-re, tarra, patchre, Git bundle-re, helyreállítási csomagra és bármely másolatra a `.git` alatt, az ideiglenes mappákban és máshol is. A törlendő maradékot tilos archiválni. A kötelező bizonyíték csak a kijelölt helyén maradjon meg. Az utolsó használat után azonnal töröld az igazoltan saját ideiglenes fájlokat, másolatokat és mappákat, majd ellenőrizd az eltávolítást. A megőrzendő, nem commitolt munkát hagyd a helyén és jelezd. Pusztán a munkafa eltávolításáért ne készíts mentést vagy commitot.

1. **Csak a saját maradékodhoz nyúlsz.** Saját az, amit ez a munkamenet, egy általad indított ágens hozott létre, és ezt rekord igazolja: a létrehozó parancs kimenete (a `mktemp -d` kiírt útvonala, a `git worktree add` útvonala és branche, a `docker build` vagy `docker run` azonosítója, a háttérfeladat azonosítója), a munkamenet transcriptje vagy az ágens jelentése. A létrehozáskor megőrzött rekordot a saját munkanaplóddal ellenőrizd. A név, a kor és a hasonlóság nem igazolás.
2. **Ami nem igazolhatóan saját, az marad, hacsak a tulajdonos egy közös kérdésben jóvá nem hagyja.** A nem igazolt, de nem használt jelöltekről egyetlen kérdés szól, számozott listával (útvonal vagy azonosító, kor); amit a tulajdonos kiválaszt, az törölhető, a többit a jelentés megnevezi.
3. **Más terminál, munkamenet vagy folyamat vizsgálata tilos.** A saját feladatod állapotát a saját indítási azonosítóival ellenőrizd. Egy worktree, könyvtár vagy konténer, amelyben más folyamata dolgozik, marad, akkor is, ha te hoztad létre.
4. **A nem commitolt munka nem vész el.** Nincs `--force`, `git branch -D`, `git stash`, `git reset`, `git checkout -- .` és `git clean`. A változást tartalmazó worktree és a be nem olvadt branch marad, blokkolóként jelented, és megkérdezed a tulajdonost, hogyan őrződjön meg a munka.
5. **Törlés csak pontos, teljes útvonallal vagy azonosítóval**, soha változóval vagy wildcarddal. Jó: `rm -rf <temp mappa>/mermaid-check.vUmHjK`. Rossz: `rm -rf $T/used-story-*`. A gép- vagy repository-szintű prune parancs (`docker image prune`, `docker container prune`, `docker system prune`, `docker builder prune`, `docker buildx prune`, `git worktree prune`) nem használható, mert minden munkamenet egyező objektumát törli, nem csak a tiédet.
6. **Törlés előtt megnézed a célt:** a leltár sorát, és szükség szerint `ls -la <útvonal>` vagy `git --no-optional-locks -C <worktree> status`.

## Jóváhagyás

| Lépés | Jóváhagyás |
|---|---|
| Saját háttérfeladat vagy monitor leállítása az azonosítójával | nem kell |
| Futó szolgáltatás leállítása vagy újraindítása (dev szerver, futó konténer) | kell, lépésenként |
| Saját, tiszta worktree eltávolítása, saját, beolvadt branch törlése | nem kell |
| A munkamenet munkakönyvtárát tartalmazó könyvtár törlése (például a worktree, amelyben a munkamenet indult) | kell |
| Saját temp vagy scratchpad bejegyzés törlése pontos útvonallal | nem kell |
| Saját, nem futó konténer és saját image törlése azonosítóval | nem kell |
| Nem igazolható, de nem használt jelölt törlése | egyetlen közös kérdés, listával; csak a kiválasztott tétel törölhető |
| Más folyamata által használt, vagy biztosan nem saját maradék | nem törlöd: jelented, a tulajdonos dönt |
| Változást tartalmazó worktree, be nem olvadt branch | marad: kérdés, hogyan őrződjön meg |

## Eljárás

```mermaid
flowchart TD
    A["Saját létrehozási rekordok"] --> B{"Igazolt saját tétel?"}
    B -->|nem| C["Érintetlen marad, jelentés"]
    B -->|igen| D{"Lezárt, kizárólag saját használat?"}
    D -->|nem| C
    D -->|igen| E{"Van megőrzendő munka?"}
    E -->|igen| C
    E -->|nem| F{"Kell engedély?"}
    F -->|igen| G{"Jóváhagyva?"}
    G -->|nem| C
    G -->|igen| H["Pontos útvonal vagy azonosító törlése"]
    F -->|nem| H
    H --> I["Utóellenőrzés és jelentés"]
```

1. **Saját leltár.** A [segéd](scripts/clean-inventory.mjs) kizárólag olvas. Az alapmód a munkamenet saját, igazolt létrehozási rekordjait fogadja el. Egy külön saját ideiglenes mappában készíts JSON-fájlt az alábbi mezőkkel.

   - A `session` az aktuális `CODEX_THREAD_ID` vagy `CLAUDE_CODE_SESSION_ID`. Ne változtasd meg. Az azonosító hiányában a saját indítási rekordjaiddal kézzel ellenőrizd a pontos célokat.
   - A `paths` listában a `path` a pontos, fizikai, abszolút útvonal, a `created` a létrehozáskor felvett `lstatSync(path).birthtime.toISOString()`, a `record` a létrehozó művelet azonosítója. A megváltozott születési idő és a szimbolikus link kizárja a törlést. A saját worktree is útvonal.
   - Az `images` listában a `tag` a futás saját `review-desk-test:<uuid>` címkéje, az `id` a Docker Engine által adott teljes `sha256:…` azonosító. A segéd ellenőrzi a címkét és az azonosítót. Egyik lista elhagyható.
   - A segédet a skill könyvtárából indítsd. A példákban minden helyőrző helyére a pontos saját fájlnév kerül.

   ```bash
   mise exec -- node scripts/clean-inventory.mjs --records <saját-rekordok.json> --json > <előtte.json>
   ```

2. **Használat ellenőrzése.** A segéd nem vizsgál folyamatokat. Az `inUse=unknown` mellett a saját feladat befejezését és kizárólagos használatát a saját futás nyugtája, lezárt háttérfeladata vagy a létrehozó ágens jelentése igazolhatja. Amíg ez hiányzik, az erőforrás marad. A saját háttérfeladatokat a harness azonosítójukkal állítsd le. A szolgáltatásokra a jóváhagyási táblázat érvényes.
3. **Worktree és branch.** A saját lezárt munkafán ellenőrizd a `git --no-optional-locks -C <pontos útvonal> status --porcelain --untracked-files=all` üres eredményét. A tiszta saját munkafát a `git -C <checkout> worktree remove <pontos útvonal>`, a már nem használt, beolvadt saját ágat a `git -C <checkout> branch -d <pontos ág>` távolítja el. Elutasításkor maradjon meg a munka. Kövesd a [merge szabályait](../pull-requests/SKILL.md#merge).
4. **Temp és scratchpad.** A szükséges új képeket és naplókat mentsd a kijelölt helyre. Utána a már használaton kívüli saját ideiglenes másolatot a pontos teljes útvonalon távolítsd el. A `Browser evidence` sor csak az új és módosult képek mappáját jelzi. A hiba miatt őrzött bizonyítékot tartsd meg.
5. **Docker.** Az [automatikus takarítás és helyreállítás](../../../.github/merge.md#cleanup-and-recovery) az utolsó fogyasztó után felszabadítja a futás saját builderét, gyorsítótárát, átmeneti képcímkéjét, konténereit, hálózatát és tesztadatait. A hibánál megmaradt saját erőforrást a napló azonosítója és a tulajdonosi címke alapján ellenőrizd. Csak leállt saját konténer távolítható el kézzel, utána a saját címke `docker image rm --no-prune <pontos címke>` paranccsal. A közös builder és a kölcsönzött képek maradnak. Whether a builder of yours is gone is asked by its exact name: `docker buildx inspect <name>` answers `no builder "<name>" found`. Never list the builders with `docker buildx ls`: it contacts every builder and context of the computer, remote ones too ([source of buildx](https://github.com/docker/buildx/blob/v0.37.2/commands/ls.go), [Docker's reference](https://docs.docker.com/reference/cli/docker/buildx/ls/), confirmed by [a report in the Docker forum](https://forums.docker.com/t/docker-continuously-making-unnecessary-ssh-connections-to-remote-servers/136132)).
6. **Ellenőrzés és jelentés.** Futtasd az összevetést, majd távolítsd el a saját ideiglenes leltármappát is.

   ```bash
   mise exec -- node scripts/clean-inventory.mjs --records <saját-rekordok.json> --before <előtte.json>
   ```

   Vesd össze a `gone since --before` sorait a saját törléseiddel. Jelentsd az eltéréseket, a megmaradt saját tételek pontos nevét és okát, a bizonyítékok helyét és a szükséges jóváhagyásokat.

## Tágabb leltár

Csak akkor használd a `--broad` kapcsolót, ha a tulajdonos kifejezetten tágabb leltárt kér. A kért célra szorítkozz. A `--repo <checkout>` a munkafákat és ágakat, a `--dir <mappa>` a mappa közvetlen bejegyzéseit, a `--docker` a képeket és a nem futó konténereket listázza. Az eredmény önmagában nem törlési engedély. A `--session current` vagy a `--transcript <aktuális azonosító>.jsonl` csak az aktuális munkamenet és a hozzá tartozó alágensek saját létrehozási műveleteit azonosíthatja. Más terminál vagy munkamenet vizsgálata ilyenkor is tilos.

## Buktatók

- **Egy útvonal említése nem rekord:** ha a napló bármely parancsa, amely az útvonalat és egy létrehozó szót tartalmaz, rekordnak számít, idegen tétel is sajátnak látszik: a `cp` forrása, egy `echo mkdir …` szövege, egy `||` után ki sem futó parancs, egy kódcella JavaScript-írása (a szövegéből nem látszik, lefutott-e), egy már meglévő mappára futó `mkdir -p`, egy elbukott `docker run --name`, egy másik repository azonos nevű branche, vagy egy másik folyamat mappája, amely csak a `mktemp` mintájára illik. Ezért a szkript csak a sikeres hívás célútvonalát, a hívás alatti születési időt, a `mktemp` kiírt útvonalát és a repository egyezését fogadja el, minden mást a közös kérdés dönt el.
- **`own=no` on an item you made:** the script reads only some forms of a command. It misses, for example, a folder whose path the call printed only inside a longer line. So an inventory without `own=yes` proves the clean-up only together with your own records (basic rule 1): go through them too.
- **A gépszintű prune szűrővel sem a létrehozót választja:** a `docker image prune` a gép minden dangling image-ét törli, és a `--filter` csak kor (`until`) vagy címke (`label`) szerint szűkít, így más munkamenet egyező image-ét is viszi. Ezért csak azonosítóval törölsz.
- **A `git status` írhat:** alapból frissíti és kiírja az indexet, és az ehhez vett `index.lock` egy másik munkamenet git parancsát megbuktathatja abban a worktree-ben. Ezért a leltár a `git --no-optional-locks status` alakot használja, és egy kézi ellenőrzés is így fut.
- **A `docker image ls` alapból elrejti a dangling image-eket, a `--all` pedig a köztes rétegeket is mutatja:** ezért a leltár a címkézett és a dangling image-eket külön listázza, és így a saját, címkézett image törlése is látszik az összevetésben.
- **A `--force` a biztonságot kapcsolja ki:** a `git worktree remove` épp azért utasítja vissza a változást tartalmazó worktree-t, hogy a munka ne vesszen el. A visszautasítás blokkoló, nem akadály, amelyet meg kell kerülni.
- **A munkakönyvtár a törlendő worktree-ben:** ha a munkamenet a saját worktree-jében fut, annak eltávolítása elveszi a munkakönyvtárát. Ez a táblázat szerint jóváhagyást kér, és a sor végére kerül.

## Ellenőrzés

- A szkript változtatása után a tesztjei a skill mappájából: `node --test scripts/test/` ([scripts/test/clean-inventory.test.mjs](scripts/test/clean-inventory.test.mjs)).
- The script uses a variable, a `~` or the folder of a `cd` only behind shell text that is made of forms, builtins and options written down in it. Behind anything else they are unknown, and the entry stays in the list with `own=no`. The comments of the script state the rules. Something new goes in only when both shells read it the same way and it changes no variable and no folder that the script does not follow.
- The tests hold only the forms that somebody thought of, so two more runs, outside the repository, belong to such a change. First, a small program puts calls together at random, runs each in bash 3.2 and in zsh inside a container, with stand-ins for `mkdir` and `touch` that only print their arguments, and compares the paths with what the old and the new script believe: a path that the call did not make is a wrong `own=yes`, and none may be new. Second, both scripts read the same recorded calls, and each path that only the old one finds needs a reason: a common form that both shells read the same way is missing in the script.
