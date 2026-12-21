# Review Desk Dockerből

Ez az útmutató a Review Desk helyi, Dockerből futó változatát írja le: az indítást, az adat helyét, a mentést és a visszaállítást. A Synology NAS-ra telepítés leírása a [Synology-útmutatóban](synology.md) van.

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
- A `backup` szolgáltatás a [resticker](https://github.com/djmaze/resticker) image-re épül, amelyhez a [mentő Dockerfile](../../apps/deploy/docker/backup/Dockerfile) csak a `sqlite3` parancsot adja hozzá. Akkor indul, amikor az app egészséges.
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

A restic jelszava a [local.restic.env](../../apps/deploy/docker/local.restic.env) fájlban van. Ez rögzített fejlesztői érték, nem titok: csak a helyi, eldobható mentési mappát védi. A NAS-telepítő ezt a fájlt soha nem tölti fel, és ezt az értéket NAS-on elutasítja.

## Indítás

A tároló gyökerében:

```sh
docker compose --env-file apps/deploy/docker/local.env -f apps/deploy/docker/compose.yaml up -d --build --wait
```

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

## Ellenőrzés

- `cd apps/deploy && bun run test:docker`: felépíti az image-eket amd64-re és arm64-re, elindítja a stacket, és ellenőrzi az adat helyét, a tulajdonost, a mentést írás közben, a megőrzést, a visszaállítást és a hibás jelszót.
- `bun run browser docker-deploy`: valódi Chrome-ban, a Dockerből futó appon végigmegy egy HTML-tétel beküldésén, jelölésén és döntésén, újraindítja a konténert, és visszaolvassa a döntést.
