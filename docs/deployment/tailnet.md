# Review Desk a tailneten

Ez az útmutató megmutatja, hogyan fut tartósan a Review Desk a tulajdonos Mac gépén a Tailscale Serve mögött, és hogyan igazolja egy második tailnet csomópont, hogy a webapp, az API és az elkülönített HTML elérhető, a döntések pedig újraindítás után is megmaradnak. A Mac lépéseit mindig a tulajdonos futtatja. A Docker-próbát a második csomóponton a tulajdonos vagy egy általa megbízott üzemeltető futtatja.

Az ábra és a hozzárendelések a **tervezett** állapotot mutatják, nem mért értékeket. A mért értékek a [Telepítési eredmény](#telepítési-eredmény) szakasz `{{deploy:...}}` helyőrzőinek helyére kerülnek, amint a tulajdonos futása elkészült.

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
        subgraph DATA["Egy adatmappa"]
            DB[("store.sqlite")]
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

A szolgáltatás egyetlen Bun folyamat két helyi figyelővel, egy közös adatmappával. A Serve csak a helyi figyelőkre továbbít. A folyamat élete független a Claude Code-tól és az MCP-folyamattól.

## Előfeltételek

- A tulajdonos Mac gépén: Tailscale bejelentkezve a tailnetre, Bun 1.4.5, `sqlite3`, `plutil`, `lsof`, és a `--html-port` kapcsolót tartalmazó, [a README szerint](../../README.md#indítás) felépített checkout. A checkout stabil helyen legyen, a szerver ebből fut.
- A második tailnet csomóponton: Docker, mise és ugyanannak a jelöltnek a felépített checkoutja. A konténernek a tailnet DNS-t és mindkét közzétett portot normál TLS-ellenőrzéssel el kell érnie.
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

A nyers azonosító-kimenetet tartsd magadnál. A tényleges DNS-nevet privátban add át a második csomópont üzemeltetőjének.

### 2. A szolgáltatás indítása

A tulajdonos Mac gépén az 1. lépés munkamenetében indítsd a szolgáltatást, hogy az `RD_HOST` értéke elérhető maradjon. A további operátori parancsokhoz nyiss külön terminált.

```sh
export RD_DATA="$HOME/Library/Application Support/ReviewDesk"
bun apps/server/src/main.ts \
  --data-dir "$RD_DATA" \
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

### 4. Próba a második csomóponton

A második tailnet csomóponton az eldobható, felépített checkout gyökeréből futtasd a próbát Dockerrel. A nem üres `CI` helyi próbát választ, az előre megadott `REVIEW_DESK_BROWSER_IMAGE_ID` pedig kizárja a távoli futást.

```sh
git rev-parse HEAD
unset CI REVIEW_DESK_BROWSER_IMAGE_ID
read -r RD_HOST
export RD_HOST
export RD_RUN="r88-$(date -u +%Y%m%dT%H%M%SZ)"
printf '%s\n' "$RD_RUN"
mise exec node@24.21.0 -- bun run browser tailnet-access
```

A `read` sorba a tulajdonostól privátban kapott tényleges tailnet nevet írd. A próba alapból az 54297-es és a 43344-es Serve portot hívja. Más portoknál add meg őket az `RD_DESK_PORT` és az `RD_HTML_PORT` változóban, és a 2. és 3. lépésben is ugyanezeket használd. A szerver helyi portjait a `--port` és a `--html-port` kapcsoló állítja. A próba a futás elején kiírt azonosítóval készít egy `.r88-run/<RD_RUN>` mappát, és a szerver újraindításánál megáll.

Bizonyíték: egyező jelölt-SHA, a futásazonosító és az ellenőrzött Chrome for Testing verzió. A két HTTPS végpont, a valódi MCP stdio válaszok, a `review_send` `id` értéke, a forduló, a forrás és a visszaadott tagfájl SHA-256 értéke. Az élő várólista- és előzményváltások, a keret és a tab azonossága, a homokozó-szabály, az újranyitott jelölés képe, a döntésazonosító, az `accepted` kimenet és a pontos megjegyzés („A kosár rendben van.”). Mind a hat eredetpróba eredménye, valamint az MCP kilépése utáni sikeres HTTP-olvasások. Az első két képernyőképet tartsd meg.

A hat eredetpróba profilonként három eredetet ellenőriz. A 54297-as Desk eredetről pontosan egy valódi PNG érkezik a várt kérésazonosítóval. A 43344-es felső szintű HTML eredet és egy független eredet `refused` választ ad, nulla képbájttal.

Az újraindítási pontnál a próba áll, és a `.r88-run/<RD_RUN>/restarted` fájlra vár, legfeljebb 15 percig. Hagyd futni a hívást. A felülvizsgálati azonosítót, a mentett fordulót, a döntésazonosítót, a tagfájl útvonalát és a futásazonosítót privátban add át a Mac üzemeltetőjének.

### 5. A tárolt hash kiolvasása

Hol: a tulajdonos Mac gépe, operátori bizonyítékshell.

```sh
export RD_DATA="$HOME/Library/Application Support/ReviewDesk"
lsof -nP -iTCP:48051 -iTCP:45873 -sTCP:LISTEN
read -r REVIEW_ID
printf '%s\n' "$REVIEW_ID" | grep -Eq '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' &&
sqlite3 -readonly "$RD_DATA/store.sqlite" \
  "SELECT i.review_id,i.n,i.decision_id,json_extract(f.value,'$.path'),json_extract(f.value,'$.hash')
   FROM review_intake AS i,json_each(i.media,'$.files') AS f
   WHERE i.review_id='$REVIEW_ID' AND i.n=1
     AND json_extract(f.value,'$.path')='old/main.html'"
```

A `read` sorba a 4. lépésből privátban kapott felülvizsgálati azonosítót írd. Az ellenőrzés csak egy, a fenti mintának megfelelő azonosítót enged a lekérdezésbe.

Az eredeti Bun PID az MCP leállítása után is megvan. Pontosan egy egyező sort kapsz, amely a felülvizsgálati azonosítót, a fordulót, a döntésazonosítót, a tagfájl útvonalát és az SHA-256 értéket tartalmazza. A tárolt hash egyezzen a második csomópont naplójában a feltöltött tagfájl (`digest`) és a HTTP-válasz (`returned`) SHA-256 értékével is.

Az ajánlott minta egy friss felülvizsgálat az 1. fordulóval és az `old/main.html` taggal. Futtatás előtt vesd össze ezeket a mentés tényleges eredményével. Ez tulajdonosi művelet, az adatbázist ágens nem nyitja meg.

### 6. Újraindítás

Az újraindítás azt jelenti, hogy a Bun folyamatot leállítod, majd ugyanazzal a builddel, adatmappával és portokkal újra elindítod. Mindkét folyamatazonosítót rögzítsd. Az újraindítás nem azonos a böngészőfrissítéssel, a Serve újraindításával vagy az MCP újraindításával.

**6a. Leállítás és indítás.** Hol: a tulajdonos Mac gépe, a 2. lépés szolgáltatás-munkamenete.

Állítsd le a futó Review Desk folyamatot Ctrl-C-vel, majd indítsd újra:

```sh
bun apps/server/src/main.ts \
  --data-dir "$RD_DATA" \
  --host 127.0.0.1 \
  --port 48051 \
  --html-port 45873 \
  --desk-origin "https://$RD_HOST:54297" \
  --html-origin "https://$RD_HOST:43344"
```

Ha felügyelőt használsz, a normál szolgáltatás-újraindítási művelet kell.

Bizonyíték: a sikeres leállítás és az új indítás ugyanarra az adatmappára, ugyanazzal a jelölttel.

**6b. A csere megerősítése.** Hol: a tulajdonos Mac gépe, külön operátori shell.

```sh
lsof -nP -iTCP:48051 -iTCP:45873 -sTCP:LISTEN
```

Bizonyíték: egy új Bun PID birtokolja az eredeti két helyi figyelőt. Add át a régi és az új folyamatazonosítót, és privátban erősítsd meg a készenlétet a második csomópont üzemeltetőjének.

**6c. A nyugta a második csomóponton.** Hol: a második csomópont, külön shell ugyanabban az eldobható checkoutban.

```sh
read -r RD_RUN
test -d ".r88-run/$RD_RUN" &&
test ! -e ".r88-run/$RD_RUN/restarted" &&
touch ".r88-run/$RD_RUN/restarted"
```

A `read` sorba a 4. lépésben kiírt pontos futásazonosítót írd, és csak akkor nyugtázz, ha a szerver tényleges cseréjét már megerősítették. Az eredeti hívás folytatódik, HTTPS-en és egy friss Döntések dokumentumon keresztül lekéri a megmaradt döntést.

Bizonyíték: ugyanaz a döntésazonosító, `accepted` kimenet és pontos megjegyzés, a sikeres végső kimenet és a `tailnet-persisted.png` kép.

Ha a nyugta 15 percen belül nem érkezik, a próba hibával áll le. Nem vált szimulált módra, és nem küldi be újra a felülvizsgálatot.

## Telepítési eredmény

Az alábbi értékeket a tulajdonos futása adja. Amíg a helyőrzők nincsenek kitöltve, az útmutató elején látható ábra tervezett, nem mért állapotot mutat.

| Mező | Érték |
| --- | --- |
| Jelölt SHA | `{{deploy:candidate_sha}}` |
| Futásazonosító | `{{deploy:run_id}}` |
| Ellenőrzött revízió a README-hivatkozás kézi próbájához | `{{deploy:checked_revision}}` |
| Chrome for Testing verzió | `{{deploy:chrome_version}}` |

### Serve-konfiguráció

Telepítés előtt:

```text
{{deploy:serve_status_before}}
```

Telepítés után:

```text
{{deploy:serve_status_after}}
```

Összevetés: `{{deploy:serve_comparison}}`

### Folyamat és tároló

| Mező | Érték |
| --- | --- |
| Eredeti Bun PID | `{{deploy:bun_pid_old}}` |
| Új Bun PID az újraindítás után | `{{deploy:bun_pid_new}}` |
| Figyelők a telepítés után | `{{deploy:listeners_after}}` |
| Adatmappa | `{{deploy:data_dir}}` |

### Második csomópont

| Mező | Érték |
| --- | --- |
| Felülvizsgálati azonosító | `{{deploy:review_id}}` |
| Forduló | `{{deploy:round}}` |
| Döntésazonosító | `{{deploy:decision_id}}` |
| Kimenet és megjegyzés | `{{deploy:decision_outcome_note}}` |
| MCP stdio válaszok | `{{deploy:mcp_stdio_replies}}` |
| HTTP-olvasások az MCP kilépése után | `{{deploy:http_reads_after_mcp_exit}}` |
| Feltöltött tagfájl SHA-256 | `{{deploy:hash_uploaded}}` |
| HTTP-válasz SHA-256 | `{{deploy:hash_http}}` |
| Tárolt SHA-256 (csak olvasó lekérdezés) | `{{deploy:hash_stored}}` |

### Hat eredetpróba

| Profil | 54297-as Desk eredet | 43344-es HTML eredet | Független eredet |
| --- | --- | --- | --- |
| Mindennapi | `{{deploy:origin_daily_desk}}` | `{{deploy:origin_daily_html}}` | `{{deploy:origin_daily_independent}}` |
| MCP appablak | `{{deploy:origin_app_desk}}` | `{{deploy:origin_app_html}}` | `{{deploy:origin_app_independent}}` |

### Újraindítás utáni visszaolvasás

`{{deploy:restart_readback}}`

### Képernyőképek

A képek a második csomópont Chrome-futásából származnak, 1400 CSS-képpont szélesek. A hivatkozások helyőrzők, a végleges értékük a képeket tartalmazó commitra rögzített URL.

- [docs/evidence/issue-88/tailnet-access.png]({{deploy:screenshot_tailnet_access_url}}): a másik csomópont várólistája.
- [docs/evidence/issue-88/tailnet-html.png]({{deploy:screenshot_tailnet_html_url}}): a külön címről betöltött HTML és a jelölés.
- [docs/evidence/issue-88/tailnet-persisted.png]({{deploy:screenshot_tailnet_persisted_url}}): az újraindítás után visszaolvasott döntés.

### README-hivatkozás kézi ellenőrzése

A második csomóponton a README hivatkozása erre az útmutatóra mutat, az ábra egyezik a mért útvonalakkal, tárolóval és folyamathatárokkal, és mindhárom képhivatkozás megnyílik: `{{deploy:readme_link_confirmation}}`
