# Review Desk Synology NAS-on

A telepítő a saját gépeden építi meg a Review Desket, majd a DSM webes felületén keresztül létrehoz vagy frissít egy Container Manager projektet. SSH nem kell hozzá. A NAS és a [helyi Docker-telepítés](docker.md) is PostgreSQL-t használ.

Ha a Desk már fut, ugorj a [frissítéshez](#frissítés). Új telepítéshez készíts elő egy DSM 7.2 vagy újabb rendszert Container Managerrel, egy DSM-rendszergazdai fiókot, egy Tailscale-hálózatot és a saját gépeden a [fejlesztői környezetet](../../README.md) Docker Buildx-szel.

## 1. A NAS előkészítése

A példában a projekt neve `review-desk`. A File Stationben látható `docker/review-desk` mappa teljes útja az első köteten `/volume1/docker/review-desk`. Meglévő mappát és alkalmazásfiókot is használhatsz.

1. **Projektmappa.** Ha még nincs `docker` megosztás, a DSM › Vezérlőpult › Megosztott mappa › Létrehozás menüben készítsd el. A File Stationben nyisd meg, és hozz létre benne egy `review-desk` mappát. Jobb kattintás a projektmappán › Tulajdonságok › Engedély › Speciális beállítások › Öröklött engedélyek kizárása. A projektmappához és a benne tárolt titkokhoz csak a telepítő rendszergazda kapjon olvasási és írási jogot. A [Jogosultságvizsgálóban](https://kb.synology.com/en-global/DSM/help/FileStation/privilege?version=7) ellenőrizd a csoportokat is.
2. **Alkalmazásfiók.** A DSM › Vezérlőpult › Felhasználó és csoport › Felhasználó › Létrehozás menüben készíts egy külön `review-desk` felhasználót (`APP_USER`) rendszergazdai jog nélkül. Csak a `users` csoport tagja legyen. A telepítőbe a rendszergazdai fiókkal lépsz be.
3. **Azonosítók.** A [Feladatütemezőben](https://kb.synology.com/en-global/DSM/help/DSM/AdminCenter/system_taskscheduler?version=7) válaszd a Létrehozás › Ütemezett feladat › Felhasználó által megadott parancsfájl lehetőséget. A parancs `id review-desk` legyen, a saját alkalmazásfiókod nevével. Futtasd a feladatot, majd nyisd meg a Művelet › Eredmények megtekintése menüt. Az `uid` utáni szám a `PUID`, a `gid` utáni a `PGID`. Jegyezd fel őket, majd töröld az ideiglenes feladatot.
4. **Adatmappa.** A File Stationben hozd létre a `review-desk/data` almappát (`DATA_DIR`). Tulajdonságok › Engedély › Létrehozás alatt adj az alkalmazásfióknak olvasási és írási jogot erre a mappára, az almappáira és a fájljaira. A kivétel csak az adatmappára vonatkozzon. Itt tárolja az app a médiafájlokat. A mentési mappa (`BACKUP_DIR`) legyen ettől elkülönítve.
5. **Tanúsítvány.** A DSM › Vezérlőpult › Biztonság › Tanúsítvány oldalon keresd meg a DSM-hez rendelt tanúsítvány DNS-nevét (`DSM_CERT_NAME`). Ez gyakran a Külső hozzáférés › DDNS alatt látható név, például `pelda.synology.me`. A NAS helyi IP-címe (`NAS_HOST`) és ez a név különbözhet. A HTTPS-portot a Bejelentkezési portál › DSM oldalon találod.

## 2. A két Tailscale-cím

A Desk és a beküldött HTML külön gépnevet kap, így az alkalmazás bejelentkezési sütije a Desk címén marad. A NAS-on nem kell portot nyitnod. A két cím HTTPS-en, a 443-as porton működik.

| Elérés | Ki érheti el a két címet? |
| --- | --- |
| `ACCESS=tailscale`, alapérték | A [Serve](https://tailscale.com/kb/1312/serve) a saját Tailscale-hálózatod szabályai szerint enged hozzáférést. |
| `ACCESS=public` vagy `--funnel` | A [Funnel](https://tailscale.com/docs/features/tailscale-funnel) **mindkét címet elérhetővé teszi az internet felől**. A Desk továbbra is bejelentkezést kér. |

1. A saját Tailscale-hálózatod [DNS oldalán](https://login.tailscale.com/admin/dns) kapcsold be a MagicDNS-t és a [HTTPS-tanúsítványokat](https://tailscale.com/kb/1153/enabling-https). Jegyezd fel a hálózat nevét (`TAILNET`), például `example.ts.net`.
2. Az [Access controls](https://login.tailscale.com/admin/acls) oldalon ellenőrizd, hogy a `tagOwners` szabály megengedi-e a kiválasztott [címke](https://tailscale.com/docs/features/tags) használatát. Például `TS_TAG=tag:review-desk`. Funnel esetén a `nodeAttrs` szabályban ennek a címkének legyen `funnel` jogosultsága. Ez ugyanazzal a címkével más gépekre is érvényes lehet.
3. A [Keys](https://login.tailscale.com/admin/settings/keys) oldalon hozz létre **két külön [auth key-t](https://tailscale.com/docs/features/access-control/auth-keys)**. Mindkettőnél kapcsold ki a Reusable és az Ephemeral kapcsolót. Válaszd ki ugyanazt a címkét mindkét kulcshoz. Ha a hálózat gépenkénti jóváhagyást kér, használd a Pre-approved beállítást. A kulcsokat a NAS-on fogod megadni.

## 3. Beállítások és indítás

A telepítő összes parancsát a repó gyökeréből futtasd. A telepítő alapnyelve angol. A magyar súgó és az írás nélküli ellenőrzés így indítható.

```sh
mise exec -- bun run deploy:synology --lang hu --help
mise exec -- bun run deploy:synology --lang hu --check
```

A telepítést és a frissítést ugyanaz a parancs végzi. A terminálban színes szakaszok és a Docker-műveletek alatt animált jelző mutatja a haladást. A `NO_COLOR=1` kikapcsolja mindkettő színezését és az animációt.

A gyökérben a `bun run help` angolul sorolja fel a parancsokat. A `bun run help --lang hu --parameters` magyarul, a paraméterekkel együtt mutatja őket.

Ha a Turbo terminálfelületét használod, a gyökérből a `mise exec -- bunx turbo run deploy:synology --ui=tui -- --lang hu` paranccsal indítsd a telepítőt. Az `i` billentyűvel kapcsolhatod be a bevitelt. A `bun run deploy:synology` közvetlenül a terminálban kérdez.

A `--check` belép a DSM-be, és megvizsgálja a projektmappát és a projekt állapotát. A telepítő a [DSM belépési API-ját](https://kb.synology.com/en-eu/DG/DSM_Login_Web_API_Guide/2) és a [File Station API-t](https://global.download.synology.com/download/Document/Software/DeveloperGuide/Package/FileStation/All/enu/Synology_File_Station_API_Guide.pdf) használja. A DSM-jelszót és szükség esetén a második faktort minden futáskor bekéri. Üres tanúsítványnévvel a `--insecure-tls` kihagyja a kiszolgáló azonosítását. Ezzel a belépési adatok veszélybe kerülhetnek.

A beállítófájl választható. A telepítő megkérdezi a hiányzó adatokat. Frissítéshez elegendő ez a négy sor egy általad választott, **repón kívüli** fájlban. Helyettesítsd a példaértékeket a sajátjaiddal.

```dotenv
NAS_HOST=192.0.2.10
DSM_PORT=5001
DSM_CERT_NAME=pelda.synology.me
NAS_DIR=/volume1/docker/review-desk
```

A [teljes minta](../../apps/deploy/docker/nas.env.example) további beállításokat is tartalmaz. Ne tegyél jelszót vagy kulcsot a beállítófájlba vagy a parancssorba. A telepítő a NAS processzorához illő Docker-képet épít. Intel és AMD esetén a `PLATFORM` értéke `linux/amd64`, ARM64 esetén `linux/arm64`. A telepítő csak a `DB=postgres` beállítást fogadja el.

A `CONFIG` változóba a saját beállítófájlod teljes útvonalát írd. A telepítéshez vagy frissítéshez futtasd a repó gyökeréből a következő parancsokat.

```sh
CONFIG="/a/saját/fájlod/útvonala"
mise exec -- bun run deploy:synology --lang hu --config "$CONFIG"
```

A `--config` helyett a `REVIEW_DESK_NAS_CONFIG` környezeti változót is használhatod. Ha egyik sincs megadva, a `mise exec -- bun run deploy:synology --lang hu` kérdések alapján indul.

```sh
REVIEW_DESK_NAS_CONFIG="$CONFIG" mise exec -- bun run deploy:synology --lang hu
```

A projektmappán a telepítő ellenőrzi a tényleges útvonalat és a hozzáférést. POSIX-jogoknál a bejelentkezett fiók legyen a tulajdonos, a mód `0700`. Hozzáférési listánál (ACL) a DSM válasza csak a hívó jogait mutatja. A telepítő ezt jelzi, és automatikusan folytatja a munkát. A többi fiók hozzáférését külön ellenőrizd a File Stationben.

## 4. Első telepítés

A telepítő a File Stationben ellenőrzi, hogy létezik-e a megadott adatmappa. Csomagolás után ismét ellenőrzi a NAS állapotát. A saját gépeden a rendszer ideiglenes könyvtárában dolgozik. Minden futás saját `review-desk-nas-…` mappát kap. Kilépéskor a telepítő a titkokkal és az átmeneti képarchívummal együtt eltávolítja ezt a mappát. A korábbi mappákat és a NAS-on telepített fájlokat a takarítás érintetlenül hagyja.

A csomagoláshoz [Buildx 0.14 vagy újabb](https://docs.docker.com/build/builders/drivers/) szükséges. A telepítő azonos helyi képcímke esetén felülírás előtt megáll. A csomagolás végén a saját builderét, gyorsítótárát és az általa betöltött ideiglenes képcímkéket hiba vagy kezelt megszakítás esetén is eltávolítja. Ha ez nem sikerül, a kiírt név alapján ellenőrizd a saját buildert a `docker buildx inspect <név>` paranccsal, majd távolítsd el a `docker buildx rm <név>` paranccsal. Képnél ellenőrizd a `docker image inspect <címke>` eredményében az `org.eggproject.review-desk.build` értéket. Csak a futás azonosítójával egyező címkét töröld a `docker image rm --no-prune <címke>` paranccsal.

Az azonos címkével indított csomagolások ütközését a Dockerben egy üres `rd-nas-<címke>` kötet előzi meg. A [Docker a név ismételt használatakor a meglévő kötetet adja vissza](https://docs.docker.com/reference/cli/docker/volume/create/), ezért a telepítő a létrehozás után és a törlés előtt is ellenőrzi a tulajdonost. Foglalt kötet esetén várd meg az első futás végét. Sikertelen takarítás után a `docker volume inspect <név>` kimenetében ellenőrizd az `org.eggproject.review-desk.build` címkét. Csak a saját lezárult futásod naplójában szereplő azonosító egyezésekor használd a `docker volume rm <név>` parancsot.

1. A telepítő létrehozza a hiányzó alkalmazás-, mentési és PostgreSQL-titkokat. **Az egyszer megjelenő restic-jelszót mentsd el jelszókezelőbe.** A mentést csak ezzel tudod visszaállítani.
2. A NAS-on nyisd meg a File Stationben a projektmappában lévő `tailscale.env` fájlt. A telepítő csak hiány esetén hozza létre az üres mintát. Az első sorba a Desk, a másodikba a HTML egyszer használatos kulcsát írd közvetlenül az egyenlőségjel után. Mentsd el, majd folytasd a telepítést.

   ```dotenv
   TS_AUTHKEY=
   TS_AUTHKEY2=
   ```

3. A telepítő feltölti a két cím beállításait, importálja a Docker-képeket, elindítja a projektet, majd ellenőrzi az állapotát. Az [adatbázis](../../apps/deploy/docker/compose.nas.postgres.yaml) a Docker `postgres` kötetén marad. Az app a `pg_isready` sikeres lefutása után indul.
4. Ellenőrizd a [Machines](https://login.tailscale.com/admin/machines) oldalon mindkét gép nevét és a Connected állapotot. Ha a NAS-on fut a projekt, de a telepítő gépe másik Tailscale-hálózathoz tartozik, a privát címeket a megfelelő hálózatról próbáld ki. A kihagyott ellenőrzés nem igazolja az elérhetőséget. Funnel esetén a nyilvános DNS frissülése után az Enter újra ellenőrzi a két címet a projekt újraindítása nélkül.

## 5. Az első admin és az ellenőrzés

1. A DSM › Container Manager › Konténer › `review-desk-app-1` › Részletek › Terminál megnyitása › Létrehozás › Indítás paranccsal mezőbe írd be, hogy `sh`.
2. Az interaktív terminálban futtasd az alábbi parancsot a saját e-mail-címeddel. A jelszót a rejtett kérdésre add meg. A parancs a futó app adatbázisát használja.

   ```sh
   cd /app/apps/server && bun run seed:admin admin@example.com
   ```

3. Chrome-ban nyisd meg a Desk címét, például `https://review-desk.example.ts.net`. Jelentkezz be, küldj be egy HTML-oldalt, jelölj meg rajta egy részletet, majd hozz döntést. Ellenőrizd a külön HTML-cím betöltését és az értesítés engedélyezését. Nyilvános elérésnél a saját hálózatodon kívülről is próbáld ki, hogy a Desk a bejelentkezési oldalt mutatja.
4. A Chrome-bővítményhez a Fiók ablakban készíts kulcsot. A bővítmény beállításaiba a Desk címét és az egyszer megjelenő értéket másold. A kulcsot a Fiók ablakban vonhatod vissza. A bővítmény ZIP-jét a [legújabb kiadásból](https://github.com/EggProject/easter-review-desk/releases/latest/download/review-desk-chrome-extension.zip) töltheted le, a betöltését és a frissítését [az útmutató](../product/quickstart.md#chrome) írja le.

### MCP-próba Codexszel

A [Codex](https://developers.openai.com/codex/mcp/) a Desk szerverének `/mcp` végpontját használja. A saját gépeden cseréld a példa címét a Desk címére, majd engedélyezd a hozzáférést a böngészőben.

```sh
mise exec -- codex mcp add review-desk --url https://review-desk.example.ts.net/mcp
mise exec -- codex mcp login review-desk
```

Ha a projekt már beállította a `review-desk` szervert, az `add` lépést hagyd ki. A `codex mcp list` az OAuth állapotát jelzi. A kapcsolatot a Codexben a `/mcp` nézetben ellenőrizd. A `-32022 Unsupported protocol version: 2025-06-18` hiba esetén frissítsd a NAS-on a Review Desket, majd indíts új Codex-munkamenetet. A frissített szerver a 2026-07-28 mellett a Codex 2025-06-18 verzióját is kezeli.

Új Codex-munkamenetben kérj egy próbabeküldést. A `session_open` munkamenetéhez tartozó `review_send` után töltsétek fel a próbafájlt, majd fejezzétek be a beküldést. A kapott címen hozz döntést. A `review_get` válaszában ugyanahhoz a tételhez kell visszaérkeznie a döntésednek. A feltöltéshez kapott aláírt címet és a belépési adatokat ne oszd meg.

## Frissítés

Ha [korábbi fájlos telepítésből](docker.md#korábbi-fájlos-telepítés) költözöl a NAS-ra, őrizd meg az eredeti példányt és a mentéseket. A telepítő nem viszi át automatikusan a fájlos adatbázist a NAS PostgreSQL-kötetébe.

A repó gyökeréből futtasd újra a telepítési parancsot az eredeti `NAS_DIR` értékkel. Előtte ellenőrizd a legutóbbi mentést. Az indításkor szükséges négy értéket a [külső fájlból](#3-beállítások-és-indítás) is megadhatod. A többit a telepítő a NAS-on tárolt `nas.env` fájlból olvassa. Ütközésnél ellenőrizd, hogy a megfelelő projektre mutat-e a helyi fájl. A már tárolt értékeket hagyd ki a helyi fájlból.

Frissítés előtt hasonlítsd össze a NAS-on tárolt `BUN_IMAGE` értéket a [kiadás mintafájljával](../../apps/deploy/docker/nas.env.example). Eltérő lenyomatnál a telepítő még a csomagolás előtt megáll. A File Stationben nyisd meg a projekt `nas.env` fájlját, és cseréld a `BUN_IMAGE` sorát a mintában szereplő sorra. Saját képtárból is használhatod ugyanazt a képet azonos SHA-256 lenyomattal. Futtasd újra az ellenőrzést a `--check` kapcsolóval.

A nyilvános elérés szándékos bekapcsolásához használd ezt a parancsot.

```sh
mise exec -- bun run deploy:synology --lang hu --funnel
```

A telepítő elmenti az `ACCESS=public` értéket. A kapcsoló elhagyása a következő futásnál nem teszi újra priváttá a címeket. Privát eléréshez a NAS-on a `nas.env` fájlban állítsd be az `ACCESS=tailscale` értéket, majd frissíts `--funnel` nélkül. Ellenőrizd mindkét címet a hálózaton kívülről is.

A telepítő a csomagolás és az import után állítja le és frissíti a projektet. Ha meglévő projektben hiányzik az alkalmazás, az adatbázis vagy a mentés titka, a frissítés megáll. Állítsd helyre az eredeti fájlt biztonsági másolatból. A megszakadt futást ugyanazzal a projektmappával folytasd. Előtte nézd meg, hogy a `tailscale.env` mindkét sorát kitöltötted-e. Őrizd meg az alábbiakat.

| Hely | Miért kell? |
| --- | --- |
| `auth.env`, `postgres-password`, `restic.env` | A bejelentkezéseket, az adatbázist és a mentést védik. A telepítő a meglévő fájlokat nem írja felül. |
| `tailscale.env`, `tailscale-desk/` és `tailscale-html/` | A [tartós állapot és a TS_AUTH_ONCE](https://tailscale.com/docs/features/containers/docker/docker-params) miatt frissítéshez nem kell új kulcs. Az állapot elvesztésekor az érintett géphez új egyszer használatos kulcs kell. |
| `postgres` kötet és `DATA_DIR` | A tételek, felhasználók, döntések és médiafájlok megőrzéséhez kellenek. |

## Mentés és visszaállítás

A mentő induláskor és a `BACKUP_CRON` szerinti időpontokban fut. A `BACKUP_DIR` mappában a `RESTIC_FORGET_ARGS` szerinti mentéseket tartja meg. A [pg_dump](https://www.postgresql.org/docs/current/app-pgdump.html) legfeljebb a saját főverziójáig tud mentést készíteni. A telepítő PostgreSQL 16 vagy 17 verziót fogad el.

A Container Managerben nézd meg a `review-desk-backup-1` naplóját. Nyiss benne `sh` terminált, majd listázd a [restic mentéseket](https://restic.readthedocs.io/en/stable/045_working_with_repos.html). A második parancsban a példát az ütemezett futás azonosítójával helyettesítsd.

```sh
restic snapshots
restic ls abc12345
```

Ellenőrizd az időpontot és a `/snapshot/review_desk.dump`, valamint a `/data/media` tartalmát. Az induláskor készült mentés önmagában nem igazolja az ütemezést. Visszaállításkor a [PostgreSQL-es eljárást](docker.md#visszaállítás-postgresql-lel) kövesd elkülönített, üres adatbázissal és adatmappával. A NAS saját mentési jelszavát és útvonalait használd. A meglévő adatokat csak a visszaállított példány ellenőrzése után cseréld le.

## Ha valami elakad

| Jelenség | Következő lépés |
| --- | --- |
| A DSM tanúsítványa nem érvényes a címre | Ellenőrizd a `DSM_CERT_NAME` mezőt a DSM-hez rendelt tanúsítvány alapján. |
| A DSM-munkamenet lejárt az építés alatt | Az újabb belépési kérdésre ugyanazzal a fiókkal válaszolj. |
| Az alkalmazás nem indul | A Container Managerben olvasd el az app és a PostgreSQL naplóját. Írási hiba esetén ellenőrizd az `APP_USER`, `PUID` és `PGID` értékét és a `DATA_DIR` engedélyeit. A jelszófájl olvashatóságát a futó app termináljában a `test -r /run/secrets/postgres_password && echo OK` paranccsal ellenőrizheted. |
| Csak az egyik cím válaszol | Ellenőrizd a hozzá tartozó gép nevét, a megfelelő Tailscale-konténer naplóját és a hozzá tartozó kulcs sorát. A kulcsot ne másold a naplóba. |
