# Review Desk Dockerből

Ez az útmutató a Review Desk helyi, Dockerből futó változatát írja le: az indítást, az adat helyét, a mentést és a visszaállítást. A Synology NAS-ra telepítés leírása a [Synology-útmutatóban](synology.md) van.

## Korábbi fájlos telepítés

Ha az adatmappában `store.sqlite` van, **frissítés előtt állj meg**. A telepítő nem tölti át a fájl tartalmát PostgreSQL-be. Új PostgreSQL-kötettel a Desk üresen indul, és az új mentésekből a korábbi fiókok, kulcsok, tételek és döntések nem állíthatók vissza.

Őrizd meg a korábbi telepítést, az adatmappát és a hozzá tartozó mentéseket. Ha szükséged van a régi adatokra, az átvitelük és ellenőrzésük előtt ne cseréld le a korábbi példányt. Üres Desk kipróbálásához adj meg másik `PROJECT_NAME`, `DATA_DIR` és `BACKUP_DIR` értéket.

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
        DB[("postgres · PostgreSQL 17")]
        BK["backup · resticker, pg_dump"]
        APP --> DB
        DB --> BK
    end
    APP --> DATA[("Adatmappa · auth.env, media/")]
    DATA -->|"media/"| BK
    BK -->|"restic backup"| REPO[("Mentési mappa")]
```

- Az `app` a [Dockerfile](../../apps/deploy/docker/Dockerfile) alapján készül. A két portot csak a `127.0.0.1` címre köti. A böngésző a localhostot HTTP-n is [biztonságos környezetnek](https://developer.mozilla.org/en-US/docs/Web/Security/Secure_Contexts) tekinti, így a HTML-jelölés és az értesítések helyben Tailscale nélkül is működnek.
- A `postgres` a [hivatalos PostgreSQL képből](https://hub.docker.com/_/postgres) indul. Csak a projekt hálózatán érhető el. Az első indításkor üres köteten a `review_desk` adatbázist [`C` rendezéssel](https://www.postgresql.org/docs/17/locale.html) hozza létre. A szerver más rendezés esetén hibával leáll.
- A `backup` a [resticker](https://github.com/djmaze/resticker) és a [PostgreSQL kliens](../../apps/deploy/docker/backup/Dockerfile) segítségével menti az adatbázist és a médiát.

## Beállítás

A helyi értékek a commitolt [local.env](../../apps/deploy/docker/local.env) fájlban vannak, a [compose fájl](../../apps/deploy/docker/compose.yaml) minden értéket `${VÁLTOZÓ:?üzenet}` alakban kér ([Docker: Variable interpolation](https://docs.docker.com/compose/how-tos/environment-variables/variable-interpolation/)). Egy hiányzó érték esetén a Compose a változó nevével kilép, rejtett alapérték nincs.

| Kulcs | Jelentése |
| --- | --- |
| `PROJECT_NAME` | A Compose projekt neve |
| `APP_IMAGE`, `BACKUP_IMAGE` | A helyben épített két image neve |
| `BUN_IMAGE`, `RESTIC_BASE_IMAGE` | A rögzített alap-image-ek, digesttel |
| `DATA_DIR` | Az adatmappa (`auth.env`, `media/`), a Compose-fájlhoz képest |
| `BACKUP_DIR` | A restic repository mappája |
| `PUID`, `PGID` | Ezzel a felhasználóval és csoporttal fut az app, ezeké az adatfájlok |
| `DESK_PORT`, `HTML_PORT` | A Desk és az elkülönített HTML-cím portja a `127.0.0.1` címen |
| `TZ` | Az időzóna |
| `BACKUP_CRON` | A mentés ütemezése, hatmezős cron-kifejezés, az első mező a másodperc |
| `RESTIC_FORGET_ARGS` | A megőrzés szabályai (`restic forget` kapcsolók) |
| `POSTGRES_IMAGE` | A PostgreSQL 17 rögzített képe és az ellenőrzőösszege |
| `POSTGRES_PASSWORD` | A helyi fejlesztői adatbázis jelszava |

A [Compose](https://docs.docker.com/reference/compose-file/secrets/) a `/run/secrets/postgres_password` fájlban adja át a jelszót a három szolgáltatásnak. A restic jelszava a [local.restic.env](../../apps/deploy/docker/local.restic.env) fájlban van. Mindkét jelszó nyilvános, csak eldobható helyi adatokhoz használd őket. A NAS-telepítő saját, véletlen jelszavakat hoz létre.

## Indítás

Új telepítésnél normál felhasználóként hozd létre az adatmappát a tároló gyökeréből. Ha a [Docker hozza létre a hiányzó mappát](https://docs.docker.com/engine/storage/bind-mounts/), Linuxon a `root` lehet a tulajdonosa, és az alkalmazás nem tudja beleírni az adatokat. Az alábbi parancs meglévő adatmappánál megáll.

```sh
test "$(id -u)" -ne 0 &&
  mkdir -p apps/deploy/docker/.local &&
  mkdir -m 700 apps/deploy/docker/.local/data &&
  PUID="$(id -u)" PGID="$(id -g)" \
  mise exec -- bun apps/deploy/src/local-compose.ts \
    --env-file apps/deploy/docker/local.env -f apps/deploy/docker/compose.yaml
```

Meglévő PostgreSQL-telepítés újraindításakor hagyd ki a mappa létrehozását. A telepítőnek ugyanazt a `PUID` és `PGID` értéket add meg, mint az első indításkor. Az adatmappa tulajdonosát és jogosultságait őrizd meg.

A telepítő a [Buildx 0.14 vagy újabb verziójának automatikus betöltését](https://docs.docker.com/build/builders/drivers/) és a [Compose build `--builder` kapcsolóját](https://docs.docker.com/reference/cli/docker/compose/build/) használja. Az alkalmazás és a mentő képének elkészülte után eltávolítja a saját builderét és annak gyorsítótárát. Hiba vagy kezelt megszakítás után is megteszi. Takarítási hiba esetén ellenőrizd a kiírt nevet a `docker buildx inspect <név>` paranccsal. Csak az adott futáshoz tartozó buildert távolítsd el a `docker buildx rm <név>` paranccsal.

A Compose [megvárja](https://docs.docker.com/compose/how-tos/startup-order/), hogy a PostgreSQL fogadjon kapcsolatokat, majd elindítja a szervert. Az első sikeres HTTP-ellenőrzés után a mentő is elindul. A Desk a [http://127.0.0.1:48080/](http://127.0.0.1:48080/) címen nyílik meg, a mentett HTML-oldalak a `http://127.0.0.1:48081` címről töltődnek be. Az MCP-kliensnek a `--server http://127.0.0.1:48080` kapcsolót add meg.

## Az adat helye

A PostgreSQL a projekt `postgres` nevű Docker-kötetén tárolja az adatbázist. Frissítéskor tartsd meg a projekt nevét és a kötetet. Az alkalmazás a `DATA_DIR` mappában, alapértelmezés szerint az `apps/deploy/docker/.local/data` könyvtárban tartja az `auth.env` fájlt és a `media/` mappát. Ezek a `PUID:PGID` tulajdonában vannak. Az `auth.env` fájlt külön, biztonságos helyen őrizd meg.

## Mentés

A mentő induláskor és a `BACKUP_CRON` szerinti időpontokban fut.

1. A [`pg_dump`](https://www.postgresql.org/docs/17/app-pgdump.html) az alkalmazás írásai közben is egységes adatbázis-pillanatképet készít a `/snapshot/review_desk.dump` fájlba.
2. A restic a fájlt és a `/data/media` mappát menti. Az `auth.env` fájl nincs a mentésben.
3. A [`restic forget`](https://restic.readthedocs.io/en/stable/060_forget.html) a `RESTIC_FORGET_ARGS` szerint törli a régi mentéseket.

A mentőben a `pg_dump` 17-es főverziója fut. Újabb főverziójú szervert ez a kliens nem menthet. A [verziópróba](../../apps/deploy/test/compose/postgres-version.test.ts) a képekben rögzített verziókat ellenőrzi.

A következő két parancs listázza a mentéseket, majd új mentést indít.

```sh
docker compose --env-file apps/deploy/docker/local.env -f apps/deploy/docker/compose.yaml exec backup restic snapshots
docker compose --env-file apps/deploy/docker/local.env -f apps/deploy/docker/compose.yaml exec backup backup
```

## Visszaállítás

Az alábbi példa megőrzi a korábbi kötetet és adatmappát. Az új [Compose-projekthez](https://docs.docker.com/reference/cli/docker/compose/) válassz még nem használt nevet és üres adatmappát. A `BACKUP_DIR` maradjon a korábbi mentési mappa.

1. Állítsd le az eredeti projektet a kötet megtartásával.

   ```sh
   docker compose --env-file apps/deploy/docker/local.env -f apps/deploy/docker/compose.yaml down
   ```

2. Az első indításkor használt normál felhasználóként hozd létre az új adatmappát, majd indítsd el az adatbázist. Ha a mappa már létezik, állj meg és válassz másik nevet.

   ```sh
   export PROJECT_NAME=review-desk-restore
   export DATA_DIR=./.local/restored
   export PUID="$(id -u)" PGID="$(id -g)"
   test "$PUID" -ne 0 &&
     mkdir -m 700 "apps/deploy/docker/$DATA_DIR" &&
     docker compose --env-file apps/deploy/docker/local.env -f apps/deploy/docker/compose.yaml up -d --wait postgres
   ```

3. Ugyanabban a terminálban töltsd vissza az adatbázist [egyetlen tranzakcióban](https://www.postgresql.org/docs/17/app-pgrestore.html), majd másold a médiát az üres adatmappába. Az alkalmazás és a mentő így ugyanazt a `PUID` és `PGID` értéket kapja.

   ```sh
   docker compose --env-file apps/deploy/docker/local.env -f apps/deploy/docker/compose.yaml \
     run --rm --no-deps --entrypoint sh -e PUID="$PUID" -e PGID="$PGID" backup -ec \
     'restic restore latest --target /tmp/restore && PGPASSWORD="$(cat /run/secrets/postgres_password)" pg_restore --single-transaction --dbname=review_desk /tmp/restore/snapshot/review_desk.dump && cp -R /tmp/restore/data/media /data/media && chown -R "$PUID:$PGID" /data'
   ```

4. Ha megőrizted az `auth.env` fájlt, helyezd vissza a `DATA_DIR` mappába az eredeti tulajdonossal és 600-as jogosultsággal. Ugyanabban a terminálban indítsd el a szolgáltatásokat.

   ```sh
   docker compose --env-file apps/deploy/docker/local.env -f apps/deploy/docker/compose.yaml up -d --wait
   ```

Ellenőrizd a korábbi tételeket, jelöléseket és döntéseket. Ha megtartod az új példányt, a következő indításkor is az új `PROJECT_NAME` és `DATA_DIR` értékeket használd. A [visszaállítási próba](../../apps/deploy/test/docker/backup.docker.ts) összeveti a mentés előtti és a visszatöltés után kiolvasott adatokat.

## Ellenőrzés

A Docker-próbákat a `bun run test:docker` paranccsal indítsd. Az indító külön folyamatcsoportban futtatja a Vitestet. A Vitest kilépésekor leállítási jelet küld a csoport hátramaradt tagjainak. Ha a csoport megszűnését nem tudja igazolni, hibával leáll, kiírja a csoport azonosítóját, és megőrzi az ideiglenes mappát a nyilvántartással együtt. Ilyenkor csak a csoport megszűnésének ellenőrzése után takaríts kézzel. A csoport igazolt megszűnésekor az indító a futás saját nyilvántartása alapján eltávolítja a hátramaradt Compose-projekteket, próbaképeket és buildereket. Végül törli az ideiglenes tesztadatokat. Takarítási hiba esetén a naplóban kiírt mappában megmaradnak a sikertelen műveletek feljegyzései. Ezeket egyenként ellenőrizd, a megosztott Docker-tár maradjon érintetlen.

- `cd apps/deploy && bun run test:docker`: felépíti az image-eket amd64-re és arm64-re, elindítja a stacket, és ellenőrzi az adat helyét, a tulajdonost, a mentést írás közben, a megőrzést, a visszaállítást és a hibás jelszót, a NAS-sablon Tailscale-konténerét pedig auth key nélkül, egy zárt helyi belépési szerverrel indítja el.
- `bun run browser docker-deploy`: valódi Chrome-ban, a Dockerből futó appon végigmegy egy HTML-tétel beküldésén, jelölésén és döntésén, újraindítja a konténert, és visszaolvassa a döntést.
