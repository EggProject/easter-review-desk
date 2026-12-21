# Review Desk Synology NAS-on

Ez az útmutató leírja, hogyan települ és frissül a Review Desk egy Synology NAS Container Managerében. A telepítő parancs a DSM Web API-t használja, SSH nem kell hozzá. Bármely Synology NAS-hoz és bármely DSM-fiókhoz használható. A helyi Docker-futás leírása a [Docker-útmutatóban](docker.md) van.

A telepítő minden futáskor kiírja, mit kell kézzel elvégezni: melyik felületen, melyik menüpontban, mit kell kattintani vagy beírni, a te értékeiddel. Ahol tudja, ellenőrzi is, és a hiányzó lépést újra kiírja. Ez az útmutató ugyanezeket a lépéseket írja le előre, általános példaértékekkel: a projektmappa itt `/volume1/docker/review-desk`, az app felhasználója `review-desk`, a tailnet `example.ts.net`.

## Felépítés

```mermaid
flowchart LR
    CONF["Beállítások: választható fájl, kérdések, a NAS-on tárolt nas.env"] --> PKG["Csomagolás a temp mappában: buildx, docker save, sablonok"]
    PKG --> UP["Telepítő: DSM Web API"]
    UP --> CM["Container Manager projekt"]
    CM --> TS["tailscale-desk: Serve vagy Funnel, HTTPS"]
    CM --> TSH["tailscale-html: Serve vagy Funnel, HTTPS"]
    CM --> APP["app: Review Desk szerver, PUID:PGID"]
    CM --> BK["backup: resticker + sqlite3"]
    TS --> APP
    TSH --> APP
    APP --> DATA[("adatmappa: store.sqlite, media/")]
    DATA --> BK
    BK -->|"sqlite3 .backup, restic backup"| REPO[("mentési mappa: restic repository")]
```

- A Desk e-mail-címet és jelszót kér. Az alapértelmezett `ACCESS=tailscale` a két címet csak a tailneten teszi elérhetővé ([Tailscale Serve](https://tailscale.com/kb/1312/serve)). Az `ACCESS=public` mindkét gépnéven engedélyezi a [Funnelt](https://tailscale.com/kb/1223/funnel) a 443-as HTTPS-porton.
- Két Tailscale-konténer fut két külön gépnévvel: egy a Desknek, egy az elkülönített HTML-címnek. A két cím így két külön host, a böngésző sütijei nem keverednek ([RFC 6265, 8.5](https://www.rfc-editor.org/rfc/rfc6265#section-8.5)).
- Az app a Desk-konténer hálózatán figyel (`network_mode: service:tailscale-desk`), ezért a NAS-on nincs nyitott portja. A Desk-konténer Serve-je a Desk-portra továbbít, a HTML-konténeré a Desk-konténer szolgáltatásnevére és a HTML-portra (`http://tailscale-desk:<HTML_PORT>`). Mindkettő a 443-as porton, automatikus HTTPS-tanúsítvánnyal szolgál ki ([Tailscale: Docker](https://tailscale.com/kb/1282/docker)).
- A HTTPS azért kell, mert a böngésző nem localhost címen csak biztonságos kapcsolaton engedi a HTML-jelölés azonosítóját (`crypto.randomUUID`) és az értesítéseket ([MDN: Secure contexts](https://developer.mozilla.org/en-US/docs/Web/Security/Secure_Contexts)).
- A mentés ugyanúgy működik, mint helyben: `sqlite3 .backup`, illetve `DB=postgres` esetén `pg_dump`, majd restic snapshot és `restic forget`.

## Előfeltételek

- Synology NAS DSM 7.2 vagy újabb rendszerrel, telepített Container Managerrel.
- Egy rendszergazda DSM-fiók, amellyel a telepítő belép. A telepítő a jelszót és a kétlépcsős kódot minden futáskor bekéri, és semmit nem ment el belőlük.
- Egy Tailscale-fiók és tailnet. Auth key nem kell: a két Tailscale-gépet egyszer, a konténer naplójában megjelenő linkkel hagyod jóvá.
- A telepítést futtató gépen: a [README](../../README.md) szerinti checkout, Docker buildx-szel, és mise.

## 1. A NAS előkészítése

A telepítő ezeket a lépéseket a saját értékeiddel írja ki, amikor sorra kerülnek. Előre is elvégezheted őket.

### A projektmappa

A projektmappában (`NAS_DIR`) van a compose fájl, a tárolt beállítás és a titkok, ezért csak a telepítő rendszergazda férhet hozzá. Az app felhasználója csak az adatmappát írja.

1. Ha még nincs megosztott mappa a projektnek: DSM › Vezérlőpult (Control Panel) › Megosztott mappa (Shared Folder) › Létrehozás (Create), Név: `docker`, Hely: 1. kötet. A mappa a NAS saját kötetén legyen, ne hálózati megosztáson ([SQLite: WAL](https://sqlite.org/wal.html)).
2. File Station › `docker` › Létrehozás (Create) › Mappa létrehozása (Create folder), Név: `review-desk`.
3. Kattints jobb gombbal a mappára › Tulajdonságok (Properties) › Engedély (Permission). A Speciális beállítások (Advanced options) menüben zárd ki az örökölt engedélyeket (Exclude inherited permissions), törölj minden sort a rendszergazdáé kivételével, adj neki Olvasás/Írás jogot, és alkalmazd a mappára, az almappákra és a fájlokra.
4. A [Jogosultságvizsgálóval](https://kb.synology.com/en-global/DSM/help/FileStation/privilege?version=7) (Permission Inspector) ellenőrizd, hogy más felhasználó és csoport, a `users` csoport sem fér hozzá.

A telepítő feltöltés előtt lekéri a mappa tényleges útját és jogait. POSIX módban a bejelentkezett fiók tulajdonában levő 0700 módú mappát fogadja el. ACL módban az API csak a hívó jogait mutatja, ezért a telepítő megkérdezi, hogy a Jogosultságvizsgáló szerint csak te férsz-e hozzá, és csak `igen` válaszra megy tovább. Hiányzó mappánál vagy szélesebb jognál kiírja a lépéseket, és Enter után újra ellenőriz.

### Az app DSM-felhasználója (PUID, PGID)

Az app nem rootként fut, hanem egy külön DSM-felhasználó azonosítójával (`APP_USER`, `PUID`, `PGID`). Ennek a felhasználónak nem kell belépnie sehova.

1. DSM › Vezérlőpult › Felhasználó és csoport (User & Group) › Felhasználó (User) › Létrehozás (Create), Név: `review-desk`, hosszú, véletlen jelszóval. A csoport csak a `users` legyen; a megosztott mappáknál ne adj jogot, az alkalmazásoknál mindent tilts le.
2. Az azonosítók SSH nélkül: Vezérlőpult › Feladatütemező (Task Scheduler) › Létrehozás › Ütemezett feladat › Felhasználó által megadott parancsfájl (User-defined script). Felhasználó: `root`, Parancs: `id review-desk`.
3. Futtatás (Run), majd Művelet (Action) › Eredmények megtekintése (View Result). A kimenet például `uid=1030(review-desk) gid=100(users)`: az `uid` a `PUID`, a `gid` a `PGID`. Ha az eredmény üres, a Feladatütemező Beállításainál kapcsold be a kimenet mentését ([Synology: Task Scheduler](https://kb.synology.com/en-global/DSM/help/DSM/AdminCenter/system_taskscheduler?version=7)). Utána töröld a feladatot.

### Az adatmappa joga

A telepítő létrehozza az adat- és a mentési mappát, majd első telepítéskor kiírja: File Station › az adatmappa (például `/docker/review-desk/data`) › Tulajdonságok › Engedély › Létrehozás, Felhasználó: `review-desk`, Olvasás/Írás, erre a mappára, az almappákra és a fájlokra. Ezt a telepítő nem tudja ellenőrizni; ha kimarad, az app nem tud írni, nem lesz egészséges, és a telepítő a futására várva hibával áll le.

## 2. A beállítások

A beállítófájl nem kötelező. A telepítő minden hiányzó értéket egyenként megkérdez, a kulcs magyarázatával és az [apps/deploy/config.json](../../apps/deploy/config.json) `defaults` szakaszának alapértékével, ahol van; az Enter az alapértéket fogadja el. A hibás választ a kulcs nevével és az okkal elutasítja, és újra kérdez. A két Tailscale-gépnév vagy a két port egyezését a végén nézi meg, és csak az érintett kulcsot kérdezi újra.

Ha fájlt használsz, a [nas.env.example](../../apps/deploy/docker/nas.env.example) írja le az összes kulcsot. Másold a repón kívülre, hagyd benne, amit előre megadsz, és add meg: `--config <fájl>` vagy `REVIEW_DESK_NAS_CONFIG=<fájl>`. A telepítő a fájlból csak a hiányzó kulcsokat kérdezi. Ismeretlen kulcsot vagy hibás értéket a kulcs nevével, nem nulla kóddal elutasít.

Titkot sehol nem lehet megadni. A `TS_AUTHKEY`, `RESTIC_PASSWORD`, `BETTER_AUTH_SECRET` vagy `POSTGRES_PASSWORD` kulcsot a beállítófájlban és a parancssorban (például `--ts-authkey`) is a kulcs nevével, 65-ös kilépési kóddal utasítja el.

A `PLATFORM` a NAS processzora: `linux/amd64` Intel és AMD, `linux/arm64` ARM modelleknél ([Docker: Multi-platform builds](https://docs.docker.com/build/building/multi-platform/)). A `DSM_CERT_NAME` a DSM tanúsítványán szereplő név: a jelszó csak akkor megy ki, ha a tanúsítvány erre a névre érvényes.

### A beállítás a NAS-on

Az első sikeres telepítés a kitöltött beállítást a projektmappába tölti fel (`<NAS_DIR>/nas.env`). Titok nincs benne, és a NAS elérésének négy értéke sem (`NAS_HOST`, `DSM_PORT`, `DSM_CERT_NAME`, `NAS_DIR`). Frissítéskor a telepítő csak ezt a négy értéket kéri, a többit a [File Station API](https://global.download.synology.com/download/Document/Software/DeveloperGuide/Package/FileStation/All/enu/Synology_File_Station_API_Guide.pdf) letöltésével visszaolvassa. Ha a beállítófájlban egy kulcs más értékkel szerepel, mint a NAS-on, a telepítő a kulcs nevével és a két értékkel megáll, és nem változtat semmit. Egy tárolt érték megváltoztatásához írd át a NAS-on a `nas.env` fájlt (File Station), majd futtasd a frissítést.

## 3. Telepítés és frissítés

```sh
cd apps/deploy
mise exec -- bun run nas
```

Beállítófájllal: `mise exec -- bun run nas -- --config <a fájl útvonala>`. Ugyanaz a parancs telepít és frissít. A telepítő bekéri a NAS elérését, belép a DSM-be (felhasználónév, jelszó, és ha a DSM kéri, a kétlépcsős kód), ellenőrzi a projektmappát, majd:

| Első telepítés (nincs `nas.env` a projektmappában) | Frissítés (van `nas.env`) |
| --- | --- |
| a hiányzó beállítások megkérdezése, az app felhasználójának lépései | a beállítások visszaolvasása, ütközésnél megállás |
| az image-ek építése és a sablonok kitöltése | ugyanez |
| a NAS fájllistájának és beállításainak újraolvasása | ugyanez, eltérésnél leállás |
| mappák létrehozása, az adatmappa jogának lépései | mappák ellenőrzése |
| a hiányzó titkok létrehozása és feltöltése, a restic-jelszó egyszeri kiírása sikeres feltöltés után | a meglévő titkok maradnak |
| a két Serve-beállítás, az image feltöltése és importja | a két Serve-beállítás, az image feltöltése és importja, ha ez a címke még nincs a NAS-on |
| projekt létrehozása, indítás, az állapot ellenőrzése | projekt leállítása, a compose fájl frissítése, indítás |
| a `nas.env` feltöltése, a Tailscale jóváhagyása, az első admin lépései | a `nas.env` feltöltése, a két cím ellenőrzése |

### A munkamappa és a titkok

Mindent, amit a NAS-ra kell vinni, a telepítő a rendszer temp mappájának egy saját almappájában állít elő (`review-desk-nas` a [Node.js `os.tmpdir()`](https://nodejs.org/api/os.html#ostmpdir) mappájában, például macOS-en a `$TMPDIR` alatt), 0700-as móddal. A futás elején a korábbi almappát törli, a végén, hiba után is, a titkos fájlokat. A repóba és a projekt mappájába semmi nem kerül.

A titkokat a telepítő csak akkor hozza létre, ha a projektmappában még nincsenek meg, és felülírás nélkül tölti fel őket. A meglévőt soha nem cseréli le.

| Fájl a projektmappában | Tartalma |
| --- | --- |
| `nas.env` | a tárolt beállítás, titok nélkül |
| `auth.env` | a véletlen `BETTER_AUTH_SECRET`; a bejelentkezések ezzel maradnak érvényesek |
| `restic.env` | a mentés véletlen jelszava |
| `postgres-password` | csak `DB=postgres` esetén, a PostgreSQL véletlen jelszava |
| `tailscale-desk/`, `tailscale-html/` | a két Tailscale-gép állapota a jóváhagyás után |
| `tailscale-config/` | a két Serve-beállítás |

A restic-jelszót a telepítő a létrehozáskor egyszer kiírja. Mentsd el egy jelszókezelőbe: ha a NAS elvész, a mentés csak ezzel állítható vissza.

### Kapcsolók

- `--check`: belép, kiírja a projektmappa állapotát (hiány esetén a lépésekkel) és a projekt állapotát. Semmit nem ír.
- `--insecure-tls`: a DSM tanúsítványát nem ellenőrzi, üres `DSM_CERT_NAME` mellett. Csak akkor használd, ha a tanúsítvány nem ellenőrizhető, és tudod, hogy a cím a te NAS-od.

A DSM hibakódjaira a telepítő így reagál:

| Kód | Jelentése | A telepítő |
| --- | --- | --- |
| 403, 406 | kétlépcsős kód kell | bekéri a kódot |
| 400 | hibás felhasználónév vagy jelszó | magyar hibaüzenettel kilép |
| 404 | hibás vagy lejárt kód | magyar hibaüzenettel kilép |
| 407 | a cím le van tiltva | magyar hibaüzenettel kilép |
| 106, 107, 119 | az építés utáni visszaolvasáskor érvénytelen munkamenet | ugyanazzal a fiókkal újra belép, majd ismét ellenőrzi a projektmappát és visszaolvassa a beállításokat |
| 408 | a mappa nem létezik | kiírja a létrehozás lépéseit |
| 117 | az import a háttérben fut | az image megjelenésére vár |
| 1202 | a projekt már le van állítva | a leállítást kihagyja |

A DSM az importra, a leállásra és az indulásra nem küld eseményt, ezért a telepítő lekérdez. Az intervallum és a lekérdezések száma az [apps/deploy/config.json](../../apps/deploy/config.json) `waits` mezőjében van. A határ túllépésekor a telepítő a beállítás nevét megnevező hibával áll le. A `SYNO.Docker.*` hívásokat a Synology nem dokumentálja; a hívások a [File Station API Guide](https://global.download.synology.com/download/Document/Software/DeveloperGuide/Package/FileStation/All/enu/Synology_File_Station_API_Guide.pdf) és a [DSM Login Web API Guide](https://global.download.synology.com/download/Document/Software/DeveloperGuide/Os/DSM/All/enu/DSM_Login_Web_API_Guide_enu.pdf) mellett a már működő telepítők gyakorlatát követik.

## 4. A Tailscale jóváhagyása

A két Tailscale-konténer auth key nélkül indul. Ilyenkor a konténer `tailscale up` parancsa a naplóba írja a belépési linket ([tailscale/tailscale containerboot](https://github.com/tailscale/tailscale/blob/main/cmd/containerboot/main.go)); belépés nélkül a konténer egy perc után újraindul, és új linket ír. A gép állapota a projektmappában marad (`TS_STATE_DIR`, `TS_AUTH_ONCE`), ezért a jóváhagyás egyszer kell.

Az indulás után a telepítő erről a gépről ellenőrzi a két címet. Amíg nem válaszolnak, kiírja a lépéseket:

1. Tailscale admin konzol › [DNS](https://login.tailscale.com/admin/dns): a MagicDNS legyen bekapcsolva, a HTTPS Certificates résznél Enable HTTPS ([Tailscale: Enabling HTTPS](https://tailscale.com/kb/1153/enabling-https)). Itt látod a tailnet nevét is (`TAILNET`).
2. Csak `ACCESS=public` esetén: [Access controls](https://login.tailscale.com/admin/acls) › Funnel › Add Funnel to policy ([Tailscale Funnel](https://tailscale.com/kb/1223/funnel)).
3. Container Manager › Konténer › `review-desk-tailscale-desk-1` › Részletek › Napló: a legutolsó `To authenticate, visit:` sor alatti linket nyisd meg, lépj be a tailnet fiókodba, és kattints a Connect gombra.
4. Ugyanezt a `review-desk-tailscale-html-1` konténerrel.
5. [Machines](https://login.tailscale.com/admin/machines): mindkét gép Connected. Mindkettőnél ⋯ › Disable key expiry, különben a tailnetben beállított érvényességi idő végén újra be kell lépni ([Tailscale: Key expiry](https://tailscale.com/kb/1028/key-expiry)).

Enter után a telepítő újraindítja a projektet, mert az app a Desk-konténer hálózatát használja, és a konténer újraindulásai után ezt az appnak újra meg kell kapnia. Utána újra ellenőrzi a két címet. Ha a telepítő gépe nincs a tailneten, a `kihagyom` válasz kihagyja az ellenőrzést.

## 5. Az első admin

Nyilvános regisztráció nincs. Első telepítés után a telepítő ezt írja ki:

1. Container Manager › Konténer › `review-desk-app-1` › Részletek › Terminál megnyitása (Open terminal) › Létrehozás (Create) › Indítás paranccsal (Launch with command): `sh`.
2. `cd /app/apps/server && bun run seed:admin <e-mail-cím>`, majd a „Jelszó” kérdésre az admin jelszava. A parancs a futó alkalmazás adatbázisát használja, és a már létező címhez tartozó jelszót nem módosítja.
3. Nyisd meg a Desket (`https://review-desk.example.ts.net`), és lépj be. A **Fiók** ablakban hozz létre kulcsot a bővítménynek. Másold át az egyszer megjelenő értéket a bővítmény beállításaiba a Desk címe mellé, majd mentsd el. A kulcsot ugyanabban az ablakban vonhatod vissza.

## Elérés

A Desk a `https://<TS_DESK_HOSTNAME>.<TAILNET>` címen nyílik meg, a mentett HTML-oldalak a `https://<TS_HTML_HOSTNAME>.<TAILNET>` címről töltődnek be. Az MCP a kliens gépén fut tovább, és a Desk címét kapja: `--server https://<TS_DESK_HOSTNAME>.<TAILNET>`. A Chrome-bővítmény beállításaiban ugyanez a Desk-cím szerepeljen.

## PostgreSQL a NAS-on

A `DB=postgres` beállítás a [PostgreSQL-es NAS-sablont](../../apps/deploy/docker/compose.nas.postgres.yaml) választja, a `DB=sqlite` a változatlan SQLite-sablont. A PostgreSQL-sablon a `POSTGRES_IMAGE` rögzített hivatalos image-éből egy `postgres` szolgáltatást ad a projekthez:

- Az adatbázis a Docker által kezelt `postgres` nevesített köteten van, nem a megosztott mappában, mert ott a DSM jogosultságai és `@eaDir` mappái zavarják a PostgreSQL-t. A kötetet a Container Manager kezeli, a telepítő nem hoz létre hozzá mappát.
- Nincs nyitott portja. Az app a projekt hálózatán, a `postgres` néven éri el, és csak a `pg_isready` healthcheck sikere után indul.
- A jelszó a projektmappába feltöltött `postgres-password` fájlból Compose-titokként jut a `postgres`, az `app` és a `backup` konténerbe ([Compose: secrets](https://docs.docker.com/reference/compose-file/secrets/)).
- A mentő `pg_dump` dumpot készít, és a restic ezt menti a `media/` mappával. A visszaállítás lépései a [Docker-útmutató PostgreSQL-es visszaállításával](docker.md#visszaállítás-postgresql-lel) egyeznek.

A telepítő a hivatalos `postgres` image-et fogadja el számmal kezdődő verziócímkével. Az `IS JSON` feltételhez legalább [PostgreSQL 16](https://www.postgresql.org/docs/16/functions-json.html) kell. A `POSTGRES_IMAGE` főverziója nem lehet újabb a mentő `pg_dump` parancsánál (17), mert a `pg_dump` újabb szervert nem ment ([pg_dump](https://www.postgresql.org/docs/current/app-pgdump.html)).

## Mentés és visszaállítás a NAS-on

A mentő a `BACKUP_CRON` szerint és minden induláskor ment a `BACKUP_DIR` mappába, és a `RESTIC_FORGET_ARGS` szerint tartja meg a snapshotokat. A Container Managerben a `backup` konténer naplója mutatja a futásokat, a terminálja pedig a `restic snapshots` parancsot. A visszaállítás lépései megegyeznek a [Docker-útmutatóéval](docker.md#visszaállítás): a projekt leállítása után a `backup` image egy egyszeri konténerben a legutóbbi snapshotot egy üres adatmappába állítja vissza, majd a projekt erről az adatmappáról indul. Másik gépen a visszaállításhoz az elmentett restic-jelszó kell.

## A még igazolandó pontok

Egy valódi NAS-on és tailneten még igazolni kell, hogy egy első telepítés és egy frissítés lefut, a két Tailscale-gép a naplóbeli linkkel jóváhagyható, a projekt újraindítása után a Desk és a HTML-cím HTTPS-en, két külön gépnéven elérhető, a HTML-jelölés elkészül és az értesítés engedélyezhető, és az ütemezett mentés snapshotja megjelenik. `DB=postgres` esetén ugyanezt a PostgreSQL-sablonnal is igazolni kell, és azt is, hogy a Container Manager a projektmappa `postgres-password` fájlját az app felhasználója (`PUID`) számára olvashatóan csatolja.
