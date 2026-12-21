# Review Desk Synology NAS-on

Ez az útmutató leírja, hogyan települ és frissül a Review Desk egy Synology NAS Container Managerében. A telepítő parancs a DSM Web API-t használja, SSH nem kell hozzá. Bármely Synology NAS-hoz és bármely DSM-felhasználóhoz használható: a telepítésenként eltérő értékek egy beállítófájlban vannak, amely a repón kívül marad. A helyi Docker-futás leírása a [Docker-útmutatóban](docker.md) van.

## Az első belépés

A Container Managerben válaszd ki a futó `app` konténert, majd nyiss interaktív terminált benne. Ehhez nem kell SSH. Lépj a `/app/apps/server` könyvtárba, majd futtasd a `bun run seed:admin <email>` parancsot a fiók e-mail-címével. A jelszót a rejtett beviteli mezőben add meg. A parancs a futó alkalmazás adatbázisát használja. A már létező címhez tartozó jelszót nem módosítja.

Nyisd meg a Desket és lépj be. Nyilvános regisztráció nincs. A **Fiók** ablakban hozz létre kulcsot a bővítménynek. Másold át az egyszer megjelenő értéket a bővítmény beállításaiba a Desk címe mellé, majd mentsd el. A kulcsot ugyanabban az ablakban vonhatod vissza, ahol létrehoztad.

## Felépítés

```mermaid
flowchart LR
    CONF["Beállítófájl a repón kívül, KEY=value"] --> PKG["Csomagolás: buildx, docker save, compose-sablon kitöltése"]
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

- A Desk e-mail-címet és jelszót kér. Az alapértelmezett `ACCESS=tailscale` a két címet csak a tailneten teszi elérhetővé. Az `ACCESS=public` mindkét gépnéven engedélyezi a [Funnelt](https://tailscale.com/kb/1223/funnel) a 443-as HTTPS-porton. Ehhez a tailnet szabályzatában mindkét gépnek Funnel-jogosultság kell. Két Tailscale-konténer fut két külön gépnévvel: egy a Desknek, egy az elkülönített HTML-címnek. A két cím így két külön host, a böngésző sütijei nem keverednek ([RFC 6265, 8.5](https://www.rfc-editor.org/rfc/rfc6265#section-8.5)).
- Az app a Desk-konténer hálózatán figyel (`network_mode: service:tailscale-desk`), ezért a NAS-on nincs nyitott portja. A Desk-konténer Serve-je a Desk-portra továbbít, a HTML-konténeré a Desk-konténer szolgáltatásnevére és a HTML-portra (`http://tailscale-desk:<HTML_PORT>`). Mindkettő a 443-as porton, automatikus HTTPS-tanúsítvánnyal szolgál ki ([Tailscale: Docker](https://tailscale.com/kb/1282/docker), [Tailscale Serve](https://tailscale.com/kb/1312/serve)). Tailscale Funnel nincs.
- A HTTPS azért kell, mert a böngésző nem localhost címen csak biztonságos kapcsolaton engedi a HTML-jelölés azonosítóját (`crypto.randomUUID`) és az értesítéseket ([MDN: Secure contexts](https://developer.mozilla.org/en-US/docs/Web/Security/Secure_Contexts)).
- A mentés ugyanúgy működik, mint helyben: `sqlite3 .backup`, illetve `DB=postgres` esetén `pg_dump`, majd restic snapshot és `restic forget`.

## Előfeltételek

- Synology NAS DSM 7.2 vagy újabb rendszerrel, telepített Container Managerrel.
- Egy DSM-felhasználó, amely a Container Managert és a File Stationt kezelheti, és írhat a projekt megosztott mappájába. A telepítő a jelszót és a kétlépcsős kódot minden futáskor bekéri, és semmit nem ment el belőlük.
- A NAS saját kötetén egy megosztott mappa a projektnek (például `/volume1/docker`). Az adatmappa nem lehet hálózati megosztáson ([SQLite: WAL](https://sqlite.org/wal.html)).
- Egy Tailscale auth key a tailnethez ([Tailscale: Auth keys](https://tailscale.com/kb/1085/auth-keys)). A két node ugyanazzal az újrahasználható kulccsal is regisztrálhat.
- A telepítést futtató gépen: a [README](../../README.md) szerinti checkout, Docker buildx-szel, és mise.

### A titkok védelme

A `NAS_DIR` mappához és tartalmához kizárólag a telepítő rendszergazda férhet hozzá. A helyi 0600 módot a feltöltés nem viszi át. A File Stationben ellenőrizd a szülőmappából örökölt jogokat is, különösen a csoportokét. Ha a projektmappa még nem létezik, használj külön, privát megosztást. A `DATA_DIR` írási jogát csak az adatmappán add meg az app felhasználójának.

A telepítő feltöltés előtt lekéri a mappa tényleges útját és jogosultságait. POSIX módban a bejelentkezett fiók tulajdonában levő 0700 módú mappát fogadja el. ACL módban az API a hívó jogait mutatja. Ellenőrizd a [File Station jogosultságvizsgálójával](https://kb.synology.com/en-global/DSM/help/FileStation/privilege?version=7) a mappát és a benne lévő fájlokat, majd csak sikeres ellenőrzés után válaszolj `igen`-nel. A telepítő egyébként leáll. A meglévő titkokat megszakadt telepítés után is megtartja.

## 1. A beállítófájl

Másold a [nas.env.example](../../apps/deploy/docker/nas.env.example) fájlt a repón kívülre, és töltsd ki. Az `ACCESS` kivételével minden kulcs kötelező, mellettük ott a magyarázat. A csomagoló minden ismeretlen kulcsot, hiányzó kötelező kulcsot és hibás értéket a kulcs nevével, nem nulla kóddal elutasít (például nem szám portot, a `PLATFORM=linux/386` értéket vagy relatív NAS-utat), és akkor is, ha a két Tailscale-gépnév vagy a két port azonos.

A `PLATFORM` a NAS processzora: `linux/amd64` Intel és AMD, `linux/arm64` ARM modelleknél ([Docker: Multi-platform builds](https://docs.docker.com/build/building/multi-platform/)). A `DSM_CERT_NAME` a DSM tanúsítványán szereplő név: a jelszó csak akkor megy ki, ha a tanúsítvány erre a névre érvényes.

## 2. Csomagolás és titkok

```sh
cd apps/deploy
mise exec -- bun run nas -- --config <a beállítófájl útvonala>
```

A beállítófájl útvonalát a `REVIEW_DESK_NAS_CONFIG` környezeti változó is megadhatja. Az első futás a `PACKAGE_DIR` mappában létrehozza a titkos fájlokat, 600-as móddal:

- Az `auth.env` tartalmazza a véletlen `BETTER_AUTH_SECRET` értéket. A csomagoló egyszer hozza létre, a telepítő frissítéskor meghagyja a NAS-on. Őrizd meg a mentés mellett.
- `restic.env`: a mentés véletlen jelszava. Egyszer jön létre, a telepítő meglévőt nem ír felül, és a NAS-on sosem cseréli le. Őrizd meg: nélküle a mentés nem állítható vissza.
- `tailscale.env`: `TS_AUTHKEY=` üres értékkel. Írd bele az auth key-t, majd futtasd újra a parancsot.
- `postgres-password`: csak `DB=postgres` esetén, a PostgreSQL véletlen jelszava, egyedül a fájlban. Egyszer jön létre, a csomagoló meglévőt nem ír felül, és a telepítő csak akkor tölti fel, ha a NAS-on még nincs. A PostgreSQL a jelszót csak az első, üres köteten induláskor állítja be, ezért a fájlt őrizd meg.

A csomagoló felépíti a két image-et a beállított platformra (`docker buildx build --platform`), elmenti őket egy archívumba (`docker save`), ellenőrzi az archívumban az image-ek architektúráját, és kitölti a [NAS compose-sablont](../../apps/deploy/docker/compose.nas.yaml) és a két [Serve-beállítást](../../apps/deploy/docker/tailscale/). A kitöltött compose fájlban nincs titok és nincs a csomagoló gépének abszolút útvonala: a titkos env fájlok egyszerű fájlnévvel szerepelnek, és a compose mellé kerülnek a projektmappába ([Docker: Set environment variables](https://docs.docker.com/compose/how-tos/environment-variables/set-environment-variables/)).

## 3. Telepítés és frissítés

Ugyanaz a parancs telepít és frissít. A telepítő belép a DSM-be (felhasználónév, jelszó, és ha a DSM kéri, a kétlépcsős kód), majd:

| Első telepítés (nincs projekt) | Frissítés (van projekt) |
| --- | --- |
| mappák létrehozása | mappák ellenőrzése |
| `tailscale.env` és `restic.env` feltöltése | a meglévő titkos fájlok maradnak |
| a két Serve-beállítás feltöltése | a két Serve-beállítás feltöltése |
| image feltöltése és importja | image feltöltése és importja, ha ez a címke még nincs a NAS-on |
| projekt létrehozása | projekt leállítása, a compose fájl frissítése |
| újraépítés és indítás, az állapot ellenőrzése | újraépítés és indítás, az állapot ellenőrzése |

Kapcsolók:

- `--check`: kiírja a projekt állapotát, meglévő projektnél ellenőrzi a mappa jogosultságait is. Semmit nem ír.
- `--no-build`: a `PACKAGE_DIR` meglévő csomagját telepíti, új build nélkül.
- `--insecure-tls`: a DSM tanúsítványát nem ellenőrzi. Csak akkor használd, ha a DSM tanúsítványa nem ellenőrizhető, és tudod, hogy a cím a te NAS-od.

A DSM hibakódjaira a telepítő így reagál:

| Kód | Jelentése | A telepítő |
| --- | --- | --- |
| 403, 406 | kétlépcsős kód kell | bekéri a kódot |
| 400 | hibás felhasználónév vagy jelszó | magyar hibaüzenettel kilép |
| 404 | hibás vagy lejárt kód | magyar hibaüzenettel kilép |
| 407 | a cím le van tiltva | magyar hibaüzenettel kilép |
| 117 | az import a háttérben fut | az image megjelenésére vár |
| 1202 | a projekt már le van állítva | a leállítást kihagyja |

A DSM ezekre az állapotokra nem küld eseményt, ezért a telepítő lekérdez. Az intervallum és a lekérdezések száma az [apps/deploy/config.json](../../apps/deploy/config.json) `waits` mezőjében van. A határ túllépésekor a telepítő a beállítás nevét megnevező hibával áll le. A `SYNO.Docker.*` hívásokat a Synology nem dokumentálja; a hívások a [File Station API Guide](https://global.download.synology.com/download/Document/Software/DeveloperGuide/Package/FileStation/All/enu/Synology_File_Station_API_Guide.pdf) és a [DSM Login Web API Guide](https://global.download.synology.com/download/Document/Software/DeveloperGuide/Os/DSM/All/enu/DSM_Login_Web_API_Guide_enu.pdf) mellett a már működő telepítők gyakorlatát követik.

## 4. Elérés

A telepítés után a Desk a `https://<TS_DESK_HOSTNAME>.<TAILNET>` címen nyílik meg a tailnet bármely gépén, a mentett HTML-oldalak a `https://<TS_HTML_HOSTNAME>.<TAILNET>` címről töltődnek be. Az MCP a kliens gépén fut tovább, és a Desk címét kapja: `--server https://<TS_DESK_HOSTNAME>.<TAILNET>`. A Chrome-bővítmény beállításaiban ugyanez a Desk-cím szerepeljen.

## PostgreSQL a NAS-on

A beállítófájl `DB=postgres` értéke a [PostgreSQL-es NAS-sablont](../../apps/deploy/docker/compose.nas.postgres.yaml) választja, a `DB=sqlite` a változatlan SQLite-sablont. A PostgreSQL-sablon a `POSTGRES_IMAGE` rögzített hivatalos image-éből egy `postgres` szolgáltatást ad a projekthez:

- Az adatbázis a Docker által kezelt `postgres` nevesített köteten van, nem a megosztott mappában, mert ott a DSM jogosultságai és `@eaDir` mappái zavarják a PostgreSQL-t. A kötetet a Container Manager kezeli, a telepítő nem hoz létre hozzá mappát.
- Nincs nyitott portja. Az app a projekt hálózatán, a `postgres` néven éri el, és csak a `pg_isready` healthcheck sikere után indul.
- A jelszó a projektmappába feltöltött `postgres-password` fájlból Compose-titokként jut a `postgres`, az `app` és a `backup` konténerbe ([Compose: secrets](https://docs.docker.com/reference/compose-file/secrets/)).
- A mentő `pg_dump` dumpot készít, és a restic ezt menti a `media/` mappával. A visszaállítás lépései a [Docker-útmutató PostgreSQL-es visszaállításával](docker.md#visszaállítás-postgresql-lel) egyeznek.

A telepítő a hivatalos `postgres` image-et fogadja el számmal kezdődő verziócímkével. Az `IS JSON` feltételhez legalább [PostgreSQL 16](https://www.postgresql.org/docs/16/functions-json.html) kell. A `POSTGRES_IMAGE` főverziója nem lehet újabb a mentő `pg_dump` parancsánál (17), mert a `pg_dump` újabb szervert nem ment ([pg_dump](https://www.postgresql.org/docs/current/app-pgdump.html)).

## Mentés és visszaállítás a NAS-on

A mentő a `BACKUP_CRON` szerint és minden induláskor ment a `BACKUP_DIR` mappába, és a `RESTIC_FORGET_ARGS` szerint tartja meg a snapshotokat. A Container Managerben a `backup` konténer naplója mutatja a futásokat, a terminálja pedig a `restic snapshots` parancsot. A visszaállítás lépései megegyeznek a [Docker-útmutatóéval](docker.md#visszaállítás): a projekt leállítása után a `backup` image egy egyszeri konténerben a legutóbbi snapshotot egy üres adatmappába állítja vissza, majd a projekt erről az adatmappáról indul.

## A még igazolandó pontok

A tulajdonos NAS-án és tailnetjén még igazolni kell, hogy a Desk és a HTML-cím a tailneten HTTPS-en, két külön gépnéven elérhető, a HTML-jelölés elkészül és az értesítés engedélyezhető, egy valódi telepítés és egy frissítés lefut, és az ütemezett mentés snapshotja megjelenik. `DB=postgres` esetén ugyanezt a PostgreSQL-sablonnal is igazolni kell, és azt is, hogy a Container Manager a projektmappa `postgres-password` fájlját az app felhasználója (`PUID`) számára olvashatóan csatolja.
