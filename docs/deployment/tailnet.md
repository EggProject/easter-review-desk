# Review Desk a tailneten

Az útmutató bemutatja, hogyan fut tartósan a Review Desk a tulajdonos Mac gépén a Tailscale Serve mögött. A korábbi telepítés mérései és képernyőképei az eredmények között maradtak.

A Dockerből futó változat leírása a [Docker-útmutatóban](docker.md) van, a Synology NAS-ra telepítésé, két Tailscale-konténerrel, a [Synology-útmutatóban](synology.md).

Ha [korábbi fájlos telepítést](docker.md#korábbi-fájlos-telepítés) használsz, frissítés előtt őrizd meg a korábbi példányt és az adatait. A szerver kizárólag a megadott PostgreSQL-adatbázist olvassa. Üres adatbázissal üres Desk indul.

Az ábra és a hozzárendelések a **tervezett** állapotot mutatják, nem mért értékeket. A mért értékek a [Telepítési eredmény](#telepítési-eredmény) szakaszban vannak.

## Tervezett felépítés

```mermaid
flowchart LR
    subgraph N2["Második tailnet csomópont"]
        MCP["MCP kliens, stdio"]
        P1["Chrome profil: mindennapi"]
        P2["Chrome profil: MCP appablak"]
    end
    subgraph MAC["A tulajdonos Mac gépe"]
        subgraph SERVE["Tailscale Serve"]
            S443["HTTPS 443"]
            S54297["HTTPS 54297"]
            S43344["HTTPS 43344"]
        end
        OTHER["Másik szolgáltatás, 127.0.0.1:7878"]
        subgraph BUN["Egy Bun folyamat"]
            L48051["Figyelő 127.0.0.1:48051, webapp és API"]
            L45873["Figyelő 127.0.0.1:45873, elkülönített HTML"]
        end
        DB[("PostgreSQL")]
        subgraph DATA["Adatmappa"]
            MEDIA[("media mappa")]
        end
    end
    MCP -->|"https, 54297"| S54297
    P1 -->|"https, 54297"| S54297
    P1 -->|"https, 43344"| S43344
    P2 -->|"https, 54297"| S54297
    P2 -->|"https, 43344"| S43344
    S443 -->|"változatlan"| OTHER
    S54297 --> L48051
    S43344 --> L45873
    L48051 --> DB
    L48051 --> MEDIA
    L45873 --> MEDIA
```

Mindhárom hozzárendelés tailnet-only. A név mindenhol `<a gép tailnet neve>`.

| Külső cím | Helyi cél | Szerepe |
| --- | --- | --- |
| `https://<a gép tailnet neve>` (443) | `http://127.0.0.1:7878` | Meglévő bejegyzés egy másik szolgáltatáshoz, a telepítés nem változtatja |
| `https://<a gép tailnet neve>:54297` | `http://127.0.0.1:48051` | Webapp és API |
| `https://<a gép tailnet neve>:43344` | `http://127.0.0.1:45873` | Elkülönített HTML |

A szolgáltatás egyetlen Bun folyamat két helyi figyelővel, egy közös PostgreSQL-adatbázissal és médiamappával. A Serve csak a helyi figyelőkre továbbít. A folyamat élete független a Claude Code-tól és az MCP-folyamattól.

## Előfeltételek

- A tulajdonos Mac gépén: Tailscale bejelentkezve a tailnetre, mise a gyökér `mise.toml` szerinti Bun 1.5.0-val, PostgreSQL 16 vagy újabb, `plutil`, `lsof`, és a `--html-port` kapcsolót tartalmazó, [a README szerint](../../README.md#indítás) felépített checkout. A checkout stabil helyen legyen, a szerver ebből fut.
- Szabad helyi portok: 48051 és 45873. Szabad Serve portok: 54297 és 43344.
- A szolgáltatást felügyelő eszközt a tulajdonos választja. Ez az útmutató nem ír elő felügyelőt, és nem tartalmaz indítófájlt. Közvetlen indításkor a parancs a saját munkamenetében marad nyitva, és ez a munkamenet nem garantál automatikus indulást bejelentkezéskor vagy összeomlás után.
- A valódi tailnet nevet ne oszd meg. Megosztott kimenetben és képernyőképen mindenhol `<a gép tailnet neve>` álljon, a portszámok maradjanak meg. A nyers `status --json` kimenetet, a személyes profiladatokat és a gép egyéb adatait hagyd ki.

A Serve parancs szintaxisát és viselkedését a [Tailscale Serve CLI leírása](https://tailscale.com/docs/reference/tailscale-cli/serve) adja. Az útmutató erre támaszkodik: a `--bg` kapcsolóval a bejegyzés a háttérben tartósan megmarad és újraindítás után is helyreáll, egy bejegyzést a bekapcsoló parancs végére írt `off` kapcsol ki, a `serve status` felsorolja a futó bejegyzéseket, a `reset` almodul pedig a teljes Serve-konfigurációt törli.

## Lépések a tulajdonosnak

### 1. Kiinduló állapot rögzítése

Hol: a tulajdonos Mac gépe, a stabil, felépített checkout gyökere.

```sh
git rev-parse HEAD
tailscale status --self --json
tailscale serve status
tailscale serve status --json
export RD_HOST="$(tailscale status --self --json | plutil -extract Self.DNSName raw - | sed 's/\.$//')"
test -n "$RD_HOST"
lsof -nP -iTCP:48051 -iTCP:45873 -sTCP:LISTEN
```

Bizonyíték: a jelölt SHA-ja és a megtisztított eredeti Serve-hozzárendelések, vagyis a séma, a gépnév helyőrzője, a gyökérútvonal, a tailnet-only hatókör és a 443 → `127.0.0.1:7878` cél. A két új helyi port és a két kért Serve port szabad. A telepítés előtt az `lsof` üres kimenete a várt.

Állj meg, ha váratlan hozzárendelést látsz, ha egy port foglalt, ha nincs DNS-név, vagy ha a jelölt nem a megfelelő.

A nyers azonosító-kimenetet tartsd magadnál.

### 2. A szolgáltatás indítása

A tulajdonos Mac gépén az 1. lépés munkamenetében indítsd a szolgáltatást, hogy az `RD_HOST` értéke elérhető maradjon. A további operátori parancsokhoz nyiss külön terminált. A példában a helyi PostgreSQL-kiszolgálón már létezik a `review_desk` adatbázis `C` rendezéssel, a tulajdonosa a `review_desk` szerepkör. A `PG_PASSWORD_FILE` változóban a jelszófájl elérési útját add meg.

```sh
export RD_DATA="$HOME/Library/Application Support/ReviewDesk"
bun apps/server/src/main.ts \
  --data-dir "$RD_DATA" \
  --postgres-host 127.0.0.1 --postgres-user review_desk --postgres-database review_desk \
  --postgres-password-file "$PG_PASSWORD_FILE" \
  --host 127.0.0.1 \
  --port 48051 \
  --html-port 45873 \
  --desk-origin "https://$RD_HOST:54297" \
  --html-origin "https://$RD_HOST:43344"
```

Bizonyíték: a szerver indítási kimenete, a jelölt revíziója és az adatmappa útvonala. A folyamat az MCP klienstől függetlenül fut tovább. Ugyanezt az argumentumlistát futtathatja a tulajdonos által már jóváhagyott felügyelő is.

### 3. A két Serve-bejegyzés felvétele

Hol: a tulajdonos Mac gépe, külön operátori shell.

```sh
lsof -nP -iTCP:48051 -iTCP:45873 -sTCP:LISTEN
tailscale serve --bg --https=54297 http://127.0.0.1:48051
tailscale serve --bg --https=43344 http://127.0.0.1:45873
tailscale serve status
tailscale serve status --json
```

Bizonyíték: egyetlen Bun PID birtokolja mindkét helyi figyelőt. A megtisztított tényleges hozzárendeléseket vesd össze az 1. lépésével. A 443-as bejegyzés változatlan, a 54297 és a 43344 célja helyes, a többi, ide nem tartozó útvonal megmaradt.

Állj meg, ha egy figyelő hiányzik, ha egy hozzárendelés ütközik, vagy ha bármelyik Serve-művelet hibával tér vissza.

Visszavonás, ha szükséges:

```sh
tailscale serve --bg --https=43344 http://127.0.0.1:45873 off
tailscale serve --bg --https=54297 http://127.0.0.1:48051 off
tailscale serve status
```

A visszavonás csak az ebben a műveletben sikeresen felvett bejegyzéseket szünteti meg. Ha feladod a telepítést, állítsd le a hozzá tartozó Review Desk folyamatot is, az adatmappát pedig hagyd meg. A `tailscale serve reset` parancsot ne használd soha, mert a meglévő 443-as bejegyzést is törölné.

## Telepítési eredmény

Az alábbi értékek a 2026-12-18-i telepítés mért eredményei. A próba a tulajdonos döntése szerint a Macről futott Dockerben, a valódi tailnet-címen és a Tailscale Serve-en keresztül, második gép nélkül.

| Mező | Érték |
| --- | --- |
| Jelölt SHA | `c27d050d75e520a3b8ffd758dc3e021cbc795fca` |
| Futásazonosító | `r88-20261218T114959Z` |
| Ellenőrzött revízió a README-hivatkozás kézi próbájához | `c27d050d75e520a3b8ffd758dc3e021cbc795fca` |
| Chrome for Testing verzió | `Google Chrome for Testing 160.0.8195.19` |

### Serve-konfiguráció

Telepítés előtt:

```text
https://<a gép tailnet neve> (tailnet only)
|-- / proxy http://127.0.0.1:7878
```

Telepítés után:

```text
https://<a gép tailnet neve>:43344 (tailnet only)
|-- / proxy http://127.0.0.1:45873

https://<a gép tailnet neve> (tailnet only)
|-- / proxy http://127.0.0.1:7878

https://<a gép tailnet neve>:54297 (tailnet only)
|-- / proxy http://127.0.0.1:48051
```

Összevetés: `a 443 → 127.0.0.1:7878 változatlan, új: 54297 → 48051 és 43344 → 45873`

### Folyamat és tároló

| Mező | Érték |
| --- | --- |
| Eredeti Bun PID | `71348` |
| Új Bun PID az újraindítás után | `73364` |
| Figyelők a telepítés után | `73364 127.0.0.1:48051, 73364 127.0.0.1:45873` |
| Adatmappa | `~/Library/Application Support/ReviewDesk` |

### Második csomópont

| Mező | Érték |
| --- | --- |
| Felülvizsgálati azonosító | `ec380458-ff42-4269-9681-ff7f47506a6d` |
| Forduló | `1` |
| Döntésazonosító | `D-0001` |
| Kimenet és megjegyzés | `accepted, „A kosár rendben van.”` |
| MCP stdio válaszok | `discovery és tool list rendben, review_send: id ec380458-ff42-4269-9681-ff7f47506a6d, round 1, delivery opened, review_get: D-0001 accepted` |
| HTTP-olvasások az MCP kilépése után | `Desk, snapshot és tagfájl HTTP 200` |
| Feltöltött tagfájl SHA-256 | `4a3e6ba2081d0266c590f63794065e2f1e7e9a823eadb469c45f06e48c4af6fe` |
| HTTP-válasz SHA-256 | `4a3e6ba2081d0266c590f63794065e2f1e7e9a823eadb469c45f06e48c4af6fe` |
| Tárolt SHA-256 (csak olvasó lekérdezés) | `4a3e6ba2081d0266c590f63794065e2f1e7e9a823eadb469c45f06e48c4af6fe` |

### Hat eredetpróba

| Profil | 54297-as Desk eredet | 43344-es HTML eredet | Független eredet |
| --- | --- | --- | --- |
| Mindennapi | `captured, 88689 bájt` | `refused, 0 bájt` | `refused, 0 bájt` |
| MCP appablak | `captured, 114705 bájt` | `refused, 0 bájt` | `refused, 0 bájt` |

### Újraindítás utáni visszaolvasás

`az új PID (73364) után Desk, snapshot és tagfájl HTTP 200, D-0001, egyező SHA-256, a Döntések nézet: Elfogadva, „A kosár rendben van.”`

### Képernyőképek

A képek a fenti futás Chrome-jából származnak, 1400 CSS-képpont szélesek, és a képeket tartalmazó commitra rögzített URL-ek.

- [docs/evidence/issue-88/tailnet-access.png](https://github.com/EggProject/easter-review-desk/blob/2e31527e7bdb5522e5a056b3af90184716e31ff7/docs/evidence/issue-88/tailnet-access.png): a másik csomópont várólistája.
- [docs/evidence/issue-88/tailnet-html.png](https://github.com/EggProject/easter-review-desk/blob/2e31527e7bdb5522e5a056b3af90184716e31ff7/docs/evidence/issue-88/tailnet-html.png): a külön címről betöltött HTML és a jelölés.
- [docs/evidence/issue-88/tailnet-persisted.png](https://github.com/EggProject/easter-review-desk/blob/2e31527e7bdb5522e5a056b3af90184716e31ff7/docs/evidence/issue-88/tailnet-persisted.png): az újraindítás után visszaolvasott döntés.

### README-hivatkozás kézi ellenőrzése

A második csomóponton a README hivatkozása erre az útmutatóra mutat, az ábra egyezik a mért útvonalakkal, tárolóval és folyamathatárokkal, és mindhárom képhivatkozás megnyílik: `a README „tailnet-telepítési útmutató” hivatkozása erre a fájlra mutat, a három kép megnyílik (c27d050)`
