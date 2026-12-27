# Review Desk Dockerből

Ez az útmutató a Review Desk helyi, Dockerből futó változatát írja le: az indítást, az adat helyét, a mentést és a visszaállítást. A Synology NAS-ra telepítés leírása a [Synology-útmutatóban](synology.md) van.

## Az első belépés

Nyiss interaktív terminált a futó `app` konténerben. A szerver az adatkönyvtárban hozza létre az `auth.env` fájlt 600-as móddal. A benne lévő véletlen `BETTER_AUTH_SECRET` frissítéskor megmarad. Lépj a `/app/apps/server` könyvtárba, majd futtasd a `bun run seed:admin <email>` parancsot a fiók e-mail-címével. A jelszót a rejtett beviteli mezőben add meg. A parancs a futó alkalmazás adatbázisát használja. A már létező címhez tartozó jelszót nem módosítja.

Nyisd meg a Desket és lépj be. Nyilvános regisztráció nincs. A **Fiók** ablakban hozz létre kulcsot a bővítménynek. Másold át az egyszer megjelenő értéket a bővítmény beállításaiba a Desk címe mellé, majd mentsd el. A kulcsot ugyanabban az ablakban vonhatod vissza, ahol létrehoztad. A bővítmény ZIP-jét a [legújabb kiadásból](https://github.com/EggProject/easter-review-desk/releases/latest/download/review-desk-chrome-extension.zip) töltheted le, a betöltését és a frissítését [az útmutató](../product/quickstart.md#chrome) írja le.

## Felépítés

```mermaid
flowchart LR
    B["Böngésző a gépen"] -->|"http://127.0.0.1:DESK_PORT"| APP
    B -->|"http://127.0.0.1:HTML_PORT"| APP
    subgraph C["docker compose projekt"]
        APP["app: Review Desk szerver, PUID:PGID"]
        BK["backup: resticker + sqlite3"]
    end
    APP --> DATA[("adatmappa: store.sqlite, media/")]
    DATA --> BK
    BK -->|"sqlite3 .backup, restic backup"| REPO[("mentési mappa: restic repository")]
```

- Az `app` szolgáltatás a [Dockerfile](../../apps/deploy/docker/Dockerfile) image-éből fut, nem root felhasználóként. A két portot csak a `127.0.0.1` címre köti, ezért a gépen kívülről nem érhető el. A böngésző a localhostot HTTP-n is biztonságos kontextusnak tekinti ([MDN: Secure contexts](https://developer.mozilla.org/en-US/docs/Web/Security/Secure_Contexts)), így a HTML-jelölés és az értesítések helyben Tailscale nélkül is működnek.
- A `backup` szolgáltatás a [resticker](https://github.com/djmaze/resticker) image-re épül, amelyhez a [mentő Dockerfile](../../apps/deploy/docker/backup/Dockerfile) a `sqlite3` és a `pg_dump` parancsot adja hozzá. Akkor indul, amikor az app egészséges.
- Az adat a konténeren kívül, egy csatolt mappában van. A konténer törlése az adatot nem érinti.

## Beállítás

A helyi értékek a commitolt [local.env](../../apps/deploy/docker/local.env) fájlban vannak, a [compose fájl](../../apps/deploy/docker/compose.yaml) minden értéket `${VÁLTOZÓ:?üzenet}` alakban kér ([Docker: Variable interpolation](https://docs.docker.com/compose/how-tos/environment-variables/variable-interpolation/)). Egy hiányzó érték esetén a Compose a változó nevével kilép, rejtett alapérték nincs.

| Kulcs | Jelentése |
| --- | --- |
| `PROJECT_NAME` | A Compose projekt neve |
| `APP_IMAGE`, `BACKUP_IMAGE` | A helyben épített két image neve |
| `BUN_IMAGE`, `RESTIC_BASE_IMAGE` | A rögzített alap-image-ek, digesttel |
| `DATA_DIR` | Az adatmappa (`store.sqlite`, `media/`), a compose fájlhoz képest |
| `BACKUP_DIR` | A restic repository mappája |
| `PUID`, `PGID` | Ezzel a felhasználóval és csoporttal fut az app, ezeké az adatfájlok |
| `DESK_PORT`, `HTML_PORT` | A Desk és az elkülönített HTML-cím portja a `127.0.0.1` címen |
| `TZ` | Az időzóna |
| `BACKUP_CRON` | A mentés ütemezése, hatmezős cron-kifejezés, az első mező a másodperc |
| `RESTIC_FORGET_ARGS` | A megőrzés szabályai (`restic forget` kapcsolók) |
| `POSTGRES_IMAGE` | A PostgreSQL rögzített image-e, digesttel; csak a `compose.postgres.yaml` használja |
| `POSTGRES_PASSWORD` | A helyi PostgreSQL rögzített fejlesztői jelszava; csak a `compose.postgres.yaml` használja |

A restic jelszava a [local.restic.env](../../apps/deploy/docker/local.restic.env) fájlban van. Ez rögzített fejlesztői érték, nem titok: csak a helyi, eldobható mentési mappát védi. A NAS-telepítő ezt a fájlt soha nem tölti fel: a NAS-on saját, véletlen jelszót hoz létre.

## Indítás

A tároló gyökerében:

```sh
mise exec -- bun apps/deploy/src/process/local-compose.ts --env-file apps/deploy/docker/local.env -f apps/deploy/docker/compose.yaml
```

Az indító a [Buildx 0.14 vagy újabb verziójának automatikus betöltését](https://docs.docker.com/build/builders/drivers/) és a [Compose build `--builder` kapcsolóját](https://docs.docker.com/reference/cli/docker/compose/build/) használja mindkét adatbázishoz. A saját builderét és annak gyorsítótárát siker, hiba és kezelt megszakítás után eltávolítja. A szolgáltatáshoz szükséges két címkézett kép, a telepített konténerek, a mentések és az adatok megmaradnak. Ha a takarítás hibát jelez, ellenőrizd a kiírt nevet a `docker buildx inspect <név>` paranccsal. Csak az adott futáshoz tartozó buildert távolítsd el a `docker buildx rm <név>` paranccsal.

A parancs felépíti a két image-et, elindítja az appot, megvárja az egészséges állapotát ([Compose: Control startup order](https://docs.docker.com/compose/how-tos/startup-order/)), majd elindítja a mentőt. Utána a Desk a [http://127.0.0.1:48080/](http://127.0.0.1:48080/) címen nyílik meg, a mentett HTML-oldalak a `http://127.0.0.1:48081` címről töltődnek be.

Az MCP a kliens gépén fut tovább, és a szerver címét kapja: `--server http://127.0.0.1:48080`.

Leállítás, az adat megtartásával:

```sh
docker compose --env-file apps/deploy/docker/local.env -f apps/deploy/docker/compose.yaml down
```

## Az adat helye

Az adatmappa a `DATA_DIR` értéke, helyben `apps/deploy/docker/.local/data`. Benne van a `store.sqlite` adatbázis a WAL-naplózás két fájljával (`store.sqlite-wal`, `store.sqlite-shm`), és a `media/` mappa. A mappa bind mount ([Docker: Bind mounts](https://docs.docker.com/engine/storage/bind-mounts/)), a fájlok tulajdonosa a beállított `PUID:PGID`.

Az app és a mentő ugyanazt a mappát csatolja ugyanazon a gépen. A WAL a közös memóriafájl miatt csak egy gépen futó folyamatok között működik ([SQLite: WAL](https://sqlite.org/wal.html)), ezért az adatmappa nem lehet hálózati megosztáson (SMB, NFS).

## Mentés

A mentő induláskor és a `BACKUP_CRON` szerint ezt teszi:

1. A `sqlite3 /data/store.sqlite ".backup /snapshot/store.sqlite"` az élő adatbázisról konzisztens másolatot készít az [SQLite Online Backup API](https://sqlite.org/backup.html) szerint. Fájlmásolás (`cp`) nem tranzakcióbiztos, ezért nem használjuk.
2. A restic a másolatot és a `media/` mappát titkosított, deduplikált snapshotba menti.
3. A `restic forget` a `RESTIC_FORGET_ARGS` szerint törli a régi snapshotokat ([restic: Removing snapshots](https://restic.readthedocs.io/en/stable/060_forget.html)).

A snapshotok listája és egy kézi mentés:

```sh
docker compose --env-file apps/deploy/docker/local.env -f apps/deploy/docker/compose.yaml exec backup restic snapshots
docker compose --env-file apps/deploy/docker/local.env -f apps/deploy/docker/compose.yaml exec backup backup
```

## Visszaállítás

A visszaállítás a legutóbbi snapshotot egy üres adatmappába teszi, majd erről indul az app. Az `apps/deploy/test/docker/backup.test.ts` pontosan ezeket a lépéseket futtatja.

1. Állítsd le a projektet:

   ```sh
   docker compose --env-file apps/deploy/docker/local.env -f apps/deploy/docker/compose.yaml down
   ```

2. Adj meg egy üres adatmappát a `DATA_DIR` értékével (a mentési mappa marad), és állítsd vissza bele a snapshotot. A `PUID` és a `PGID` a beállítófájl értéke:

   ```sh
   export DATA_DIR=./.local/restored
   docker compose --env-file apps/deploy/docker/local.env -f apps/deploy/docker/compose.yaml \
     run --rm --no-deps --entrypoint sh -e PUID=1000 -e PGID=1000 backup -ec \
     'restic restore latest --target /tmp/restore && cp /tmp/restore/snapshot/store.sqlite /data/store.sqlite && cp -R /tmp/restore/data/media /data/media && chown -R "$PUID:$PGID" /data'
   ```

3. Indítsd el a projektet ugyanezzel a `DATA_DIR` értékkel:

   ```sh
   docker compose --env-file apps/deploy/docker/local.env -f apps/deploy/docker/compose.yaml up -d --wait
   ```

A shellben megadott `DATA_DIR` erősebb az env fájl értékénél ([Docker: Environment variables precedence](https://docs.docker.com/compose/how-tos/environment-variables/envvars-precedence/)). Ha az új mappa marad, írd át a `local.env` fájlban is.

## PostgreSQL-lel

A szerver SQLite helyett PostgreSQL-adatbázist is használhat. Ehhez a [compose.postgres.yaml](../../apps/deploy/docker/compose.postgres.yaml) kiegészítést kell a `compose.yaml` után megadni:

```sh
mise exec -- bun apps/deploy/src/process/local-compose.ts --env-file apps/deploy/docker/local.env -f apps/deploy/docker/compose.yaml \
  -f apps/deploy/docker/compose.postgres.yaml
```

A projekt minden további parancsa ugyanezt a két `-f` kapcsolót kapja. A kiegészítés ezt adja hozzá:

- Egy `postgres` szolgáltatást a `POSTGRES_IMAGE` rögzített hivatalos image-éből ([postgres image](https://hub.docker.com/_/postgres)). Az adatai a `postgres` nevű Docker-köteten vannak, nem az adatmappában. Nincs nyitott portja, az app a projekt hálózatán, a `postgres` néven éri el.
- Az adatbázis első induláskor, üres köteten jön létre `C` rendezéssel (`POSTGRES_INITDB_ARGS`), így a szöveg bájtonként rendeződik, mint SQLite-ban. A szerver induláskor ellenőrzi a rendezést, és más rendezésű adatbázissal nem indul el.
- Az app csak akkor indul, amikor a `pg_isready` healthcheck sikeres ([Compose: Control startup order](https://docs.docker.com/compose/how-tos/startup-order/)). A szerver nem vár és nem próbálkozik újra: ha az adatbázis nem érhető el, a hibát kiírja és kilép.
- A jelszó Compose-titokként jut a konténerekbe ([Compose: secrets](https://docs.docker.com/reference/compose-file/secrets/)), a `/run/secrets/postgres_password` fájlban. Helyben a `local.env` `POSTGRES_PASSWORD` értéke a forrása. Ez rögzített fejlesztői érték, mint a helyi restic-jelszó: csak az eldobható helyi kötetet védi; a NAS-telepítő a NAS-on saját, véletlen jelszót hoz létre.
- A mentő a `pg_dump` paranccsal ment ([pg_dump](https://www.postgresql.org/docs/current/app-pgdump.html)). A dump egy pillanatkép, ezért az app írása közben is konzisztens. A restic a `/snapshot/review_desk.dump` fájlt és a `media/` mappát menti.

A `pg_dump` nem menthet a sajátjánál újabb főverziójú szervert. A mentő image-e a resticker Alpine-kiadásának legújabb kliensét, a 17-est telepíti, ezért a `POSTGRES_IMAGE` is a 17-es főverzión marad. Az `apps/deploy/test/compose/postgres-version.test.ts` ezt a rögzített image-verziókból ellenőrzi.

### Visszaállítás PostgreSQL-lel

A visszaállítás a legutóbbi snapshot médiáját egy üres adatmappába, a dumpját egy üres adatbázisba teszi. Az alábbi `docker compose` a fenti két `-f` kapcsolóval és az `--env-file` kapcsolóval fut.

1. Állítsd le a projektet. Ha az adatbázis kötete sérült vagy elveszett, a `down -v` a kötetet is törli, és a következő indulás üres adatbázist hoz létre:

   ```sh
   docker compose ... down -v
   ```

2. Adj meg egy üres adatmappát a `DATA_DIR` értékével, és indítsd el csak az adatbázist:

   ```sh
   export DATA_DIR=./.local/restored
   docker compose ... up -d --wait postgres
   ```

3. Állítsd vissza a médiát az adatmappába, a dumpot az adatbázisba. A `PUID` és a `PGID` a beállítófájl értéke:

   ```sh
   docker compose ... run --rm --no-deps --entrypoint sh -e PUID=1000 -e PGID=1000 backup -ec \
     'restic restore latest --target /tmp/restore && cp -R /tmp/restore/data/media /data/media && chown -R "$PUID:$PGID" /data && PGPASSWORD="$(cat /run/secrets/postgres_password)" pg_restore --exit-on-error --no-owner --dbname=review_desk /tmp/restore/snapshot/review_desk.dump'
   ```

4. Indítsd el a projektet ugyanezzel a `DATA_DIR` értékkel:

   ```sh
   docker compose ... up -d --wait
   ```

Az app a visszatöltött migrációs előzményeket látja, ezért nem futtat újra migrációt, és a mentett tételeket, jelöléseket és döntéseket mutatja. A lépéseket és a kimenetüket a #517 PR-ja rögzíti.

## Ellenőrzés

A Docker-próbákat a `bun run test:docker` paranccsal indítsd. Az indító külön folyamatcsoportban futtatja a Vitestet. A Vitest kilépésekor leállítási jelet küld a csoport hátramaradt tagjainak. Ha a csoport megszűnését nem tudja igazolni, hibával leáll, kiírja a csoport azonosítóját, és megőrzi az ideiglenes mappát a nyilvántartással együtt. Ilyenkor csak a csoport megszűnésének ellenőrzése után takaríts kézzel. A csoport igazolt megszűnésekor az indító a futás saját nyilvántartása alapján eltávolítja a hátramaradt Compose-projekteket, próbaképeket és buildereket. Végül törli az ideiglenes tesztadatokat. Takarítási hiba esetén a naplóban kiírt mappában megmaradnak a sikertelen műveletek feljegyzései. Ezeket egyenként ellenőrizd, a megosztott Docker-tár maradjon érintetlen.

- `cd apps/deploy && bun run test:docker`: felépíti az image-eket amd64-re és arm64-re, elindítja a stacket, és ellenőrzi az adat helyét, a tulajdonost, a mentést írás közben, a megőrzést, a visszaállítást és a hibás jelszót, a NAS-sablon Tailscale-konténerét pedig auth key nélkül, egy zárt helyi belépési szerverrel indítja el.
- `bun run browser docker-deploy`: valódi Chrome-ban, a Dockerből futó appon végigmegy egy HTML-tétel beküldésén, jelölésén és döntésén, újraindítja a konténert, és visszaolvassa a döntést.
