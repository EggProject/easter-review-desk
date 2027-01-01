# Az első HTML-oldal ellenőrzése

A példában egy HTML-fájlt küldesz a szervernek, majd ugyanazt a tételt megnyitod Chrome-ban és lekérdezed MCP-n. A [rendszerábrák](system.md) mutatják, hol tárolja a szerver az adatokat.

## Összeállítás

Tiszta checkoutból, a tároló gyökerében dolgozz. Legyen a gépen mise, Bun 1.5.0, Node 26.13.1, futó Docker a Compose és Buildx eszközökkel, grafikus Chrome, Bash, curl 7.76 vagy újabb, zip és sha256sum. A böngésző és a parancsok ugyanazt a helyi címet érjék el.

```sh
bun install --frozen-lockfile
bun run build --filter='!./apps/deploy'
```

A szűrő a kiadott Docker image-ek próbaépítését hagyja ki. A szűrő nélküli `bun run build` ezt is lefuttatja, és ahhoz futó Docker kell. Csak a bővítményt a `bun run build:extension` fordítja le, a `bun run zip:extension` pedig ZIP-be is csomagolja. A [gyökérből indított build](../../package.json#L52-L54) a [webalkalmazást](../../apps/web/package.json#L10-L11) és a [bővítményt](../../apps/extension/package.json#L6) is elkészíti. A szerver az [apps/web/dist](../../apps/server/src/runtime/settings.ts#L4) tartalmát szolgálja ki. A szerver a Desk címén, a `/mcp` útvonalon fogadja az eszközhívásokat.


## Chrome

A bővítményhez [Chrome 148 vagy újabb verzió](../../apps/extension/wxt.config.ts) szükséges.

**Egyszeri telepítés a mindennap használt Chrome-ban.** Ha HTML-t jelölnél vagy élő oldalról küldenél be, a szerver indítása előtt végezd el az első két lépést.

1. Töltsd le a [legújabb kiadás bővítményét](https://github.com/EggProject/easter-review-desk/releases/latest/download/review-desk-chrome-extension.zip), és csomagold ki egy olyan mappába, amelyet megtartasz. A Chrome innen futtatja a bővítményt. Ha a forrásból dolgozol, letöltés helyett a saját build `apps/extension/.output/chrome-mv3` könyvtárát használd. A mindennap használt Chrome-ban nyisd meg a `chrome://extensions` lapot. Kapcsold be a **Developer mode** kapcsolót, majd a **Load unpacked** gombbal válaszd ki azt a mappát, amelyben közvetlenül a `manifest.json` áll.
2. A bővítmények menüjében rögzítsd az ikonját az eszköztárra.
3. A bővítmény beállításaiban **A Desk szerver címe** mezőbe írd be a `http://127.0.0.1:3000` címet, majd kattints a **Mentés** gombra.
4. Nyiss meg egy jelölhető HTTP- vagy HTTPS-oldalt. Kattints a rögzített ikonra. A megnyíló oldalpanelen keresd a **Jelölés rajzolása** gombot.

**Frissítés.** Az így betöltött bővítmény nem frissül magától. Töltsd le az új ZIP-et, cseréld le a fájlokat ugyanabban a mappában, majd a `chrome://extensions` lapon kattints a bővítmény kártyáján az újratöltés gombra. A mappa helye ne változzon: a Chrome [az útvonalából képzi a bővítmény azonosítóját](https://www.youtube.com/watch?v=cHzsNU84u6g), ezért más mappából betöltve a mentett Desk-cím és kulcs nem látszik. A telepített verzió ugyanezen a kártyán, a **Details** gomb mögött olvasható, és egyezik a kiadás számával.

A [Chrome útmutatójában](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked) leírt betöltést a build után macOS-en a `apps/extension` könyvtárból ellenőrizheted. A [`bun run extension:install-check`](../../apps/extension/package.json#L8) a browser-harness [telepítési próbáját](../../packages/browser-harness/src/browser/extension-install/cli/check.ts#L57-L112) indítja ideiglenes profilban. Az [alapbeállítás](../../packages/browser-harness/src/browser/extension-install/cli/config.ts#L18-L26) Chrome for Testinget és cua-drivert használ. A próba megnyitja az [oldalpanelt](../../packages/browser-harness/src/browser/extension-install/checks/side-panel.ts#L5-L19), menti a Desk címét a [beállításokban](../../apps/extension/src/screens/options/options.tsx#L14-L31), majd három eredeten ellenőrzi a képkéréseket.

**A Desk megnyitása.** Nyisd meg [a Desket](http://127.0.0.1:3000/) a böngésződben, vagy kattints az agenttől kapott hivatkozásra. Az MCP nem nyit böngészőt.

## A szerver indítása

Ha a [README](../../README.md) alapján már elindítottad a szervert, használd tovább ugyanazt a példányt. Új telepítéshez a tároló gyökerében, normál felhasználóként futtasd a parancsot. Meglévő adatmappánál a parancs megáll. Ilyenkor kövesd a [telepítési útmutatót](../deployment/docker.md#korábbi-fájlos-telepítés).

```sh
test "$(id -u)" -ne 0 &&
  mkdir -p apps/deploy/docker/.local &&
  mkdir -m 700 apps/deploy/docker/.local/data &&
  PUID="$(id -u)" PGID="$(id -g)" DESK_PORT=3000 HTML_PORT=3001 \
  mise exec -- bun apps/deploy/src/local-compose.ts \
    --env-file apps/deploy/docker/local.env -f apps/deploy/docker/compose.yaml
```

A [helyi telepítő](../deployment/docker.md#indítás) először a PostgreSQL-t indítja el. Az alkalmazás a `review_desk` adatbázist használja. Az első indítás után [hozz létre egy fiókot](../deployment/docker.md#az-első-belépés), majd lépj be a Deskbe. A példában a Desk a `http://127.0.0.1:3000` címen, a mentett HTML-oldalak a `http://127.0.0.1:3001` címen érhetők el. Ha más portot adsz meg, a bővítményben és az összes további példában is azt használd.

Élő oldali beküldéshez nem kell külön kapcsoló. A szerver egy Chrome-bővítmény eredetéről érkező írások közül csak a `POST /api/submissions/` kérést engedi át.

[Az adatbázis kapcsolói](../../packages/storage/src/runtime/database-config.ts) · [A szerver kapcsolói](../../packages/hyper-transport/src/runtime/config.ts) · [Engedélyezett kérések](../../packages/hyper-transport/src/runtime/request-trust.ts#L45-L59)

## HTML-csomag feltöltése

Hagyd futni a szervert. Egy másik terminálban, üres munkakönyvtárban készítsd el a ZIP-et. A fájlt UTF-8 kódolással, LF sorvégekkel, a végén egyetlen LF-fel mentsd. A `meta` mező JSON szöveg, a `file` mező a csomag. A `folder` és az `entry` együtt adja a fájl útvonalát a ZIP-en belül.

```sh
mkdir old
cat > old/main.html <<'HTML'
<!doctype html>
<html lang="hu">
<meta charset="utf-8">
<title>Kosár</title>
<style>
body { background:#f5f4ef; font:18px system-ui; color:#183e35; margin:5% }
main { margin:auto; max-width:32rem; background:white; padding:8%; border-radius:20px }
p { display:flex; justify-content:space-between; padding:16px 0; border-bottom:1px solid #ddd }
button { font:inherit; background:#185442; color:white; padding:16px; width:100%; border:0; border-radius:10px }
</style>
<main>
KERTMARKET
<h1>Kosár</h1>
<p>Rozmaring <b>1 490 Ft</b></p>
<p>Levendula <b>2 490 Ft</b></p>
<p>Szállítás <b>990 Ft</b></p>
<h2>Összesen 4 970 Ft</h2>
<button>Fizetés</button>
</main>
</html>
HTML
zip -q page.zip old/main.html
```

Ugyanebben a könyvtárban futtasd a következő parancsot Bashben. Amikor kéri, add meg a helyi fiókod e-mail-címét és jelszavát. A jelszó gépelés közben rejtve marad. A [curl](https://curl.se/docs/http-cookies.html) a böngészőtől függetlenül jelentkezik be, a sütit csak a memóriában tartja, majd a sikeres feltöltés után kijelentkezik.

```bash
(
  set +x
  IFS= read -r -p 'E-mail-cím: ' email || exit 1
  IFS= read -rs -p 'Jelszó: ' password || exit 1
  printf '\n'
  desk=http://127.0.0.1:3000
  request=(--noproxy '*' --fail-with-body --no-progress-meter --cookie '' -H "Origin: $desk")
  printf '%s' "$password" | curl -q --fail-early "${request[@]}" \
    --data-urlencode "email=$email" --data-urlencode 'password@-' \
    --output /dev/null "$desk/api/auth/sign-in/email" \
    --next "${request[@]}" -H 'x-review-desk: 1' \
    --form-string 'meta={"sessionId":"webshop","title":"Kosár összesítése","question":"Egyértelmű a fizetendő összeg?","issueKey":"SHOP-101","page":"Kosár","tags":["mobil"],"kind":"html","html":{"flavor":"mockup","widths":[390,1280],"states":[{"label":"Kosár","folder":"old","entry":"main.html"}]}}' \
    -F 'file=@page.zip' "$desk/api/reviews/" \
    --next "${request[@]}" --request POST --output /dev/null "$desk/api/auth/sign-out"
)
```

A példafutásban a szerver HTTP 200 választ adott. Új feltöltéskor a saját válaszodban kapott UUID-t használd a további lépésekben.

```json
{
  "reviewId": "813e9ac1-9845-493c-bbd7-07e8485a3015",
  "round": 1,
  "warnings": [],
  "earlierDecisions": []
}
```

A `sha256sum old/main.html` első mezője `4a3e6ba2081d0266c590f63794065e2f1e7e9a823eadb469c45f06e48c4af6fe`. Ugyanez volt a kicsomagolt fájl SHA-256 értéke a `review_intake.media` mezőben és a lemezről visszaolvasva is. A feltöltési válasz nem tartalmazza a hash-t. [Tárolási ellenőrzés](../../packages/test-kit/test/docs/walkthrough.test.ts#L60-L72)

[Multipart kérés](../../packages/test-fixtures/src/server/reviews/intake/requests.ts#L7-L36) · [HTML-minta és válasz](../../apps/server/test/reviews/intake/kinds.test.ts#L23-L62) · [Azonosító](../../packages/review-operations/src/reviews/intake/save.ts#L35) · [Hash](../../packages/review-operations/src/reviews/intake/media.ts#L44-L47)

## MCP

A [Claude Code HTTP-regisztrációjához](https://code.claude.com/docs/en/mcp) állítsd a `DESK_URL` értékét a Desk címére, záró perjel nélkül.

```sh
claude mcp add --transport http review-desk "$DESK_URL/mcp"
```

A Claude Code-ban a `/mcp` paranccsal válaszd ki a Review Desket. Jelentkezz be a böngészőben, ellenőrizd a kliens nevét, majd engedélyezd a hozzáférést. Elutasításkor a kliens nem kap engedélyt.

A munkamenet elején egyszer hívd meg a `session_open` eszközt. Őrizd meg a `session_id` mezőt az összefoglalóban. Ezzel csoportosítja a Desk a tételeket. Az azonosító megosztható másik bejelentkezett felhasználóval.

A `review_send` első hívásakor a `session_id` mellett add meg a `file` mezőben a nevet, a MIME-típust és a méretet bájtban (`name`, `type`, `size`). Futtasd a visszakapott `curl` parancsot a fájl könyvtárában. Az egyszer használható feltöltési cím lejár. A következő hívásba ugyanaz a `session_id` és a `review` objektum kerül. A feltöltés válaszának `upload` értékét másold a `review.upload` mezőbe. Szöveghez elég a második hívás. Nyisd meg az eredmény `url` címét. A `review_get` a képekhez rövid ideig érvényes, aláírt letöltési címet ad.

A [nyilvános szerződés](../../packages/mcp-contract/src/mcp/tools.ts#L13-L22) alapján a `session_open` mellett ezt a nyolc eszköznevet kell megkapnod, tetszőleges sorrendben.

```text
review_send
review_get
review_follow
review_annotate
review_withdraw
decisions_search
submissions_list
submission_assign
```

A `tools/call` kérésben a HTTP-válasz `reviewId` értékét másold a `review_id` mezőbe.

```json
{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"review_get","arguments":{"review_id":"813e9ac1-9845-493c-bbd7-07e8485a3015"},"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{"extensions":{"io.modelcontextprotocol/tasks":{}}},"io.modelcontextprotocol/clientInfo":{"name":"webshop","version":"1.0.0"}}}}
```

Közvetlenül a feltöltés után a várt `result.structuredContent` értéke `{"status":"waiting-user","comments":[]}`. Ugyanebben a munkamenetben az üres `arguments` objektummal meghívott `review_get` a tételeket listázza. A `structuredContent.reviews[].id` mezők között keresd a feltöltött azonosítót.


## Ellenőrzés Chrome-ban

1. Nyisd meg a [Desket](http://127.0.0.1:3000/). A [Várakozók](https://github.com/EggProject/easter-review-desk/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-87/docs-inbox.png) listán válaszd ki a **Kosár összesítése** tételt.
2. A [mentett HTML-oldalon](https://github.com/EggProject/easter-review-desk/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-87/docs-html.png) válaszd a **390 px** szélességet, majd kattints az **Illesztés** gombra. Az **Új fülön** gombbal megnyitott oldalon is keresd a **Fizetés** gombot.
3. A Deskben kapcsold be a **Jelölés rajzolása** módot, kattints a **Fizetés** gombra, majd a **Mentés** gombbal mentsd el ezt a megjegyzést: „A gombon is szerepeljen a végösszeg.”
4. A próbában a kliens még a jelölés előtt meghívta a `review_follow` eszközt ugyanazzal a `review_id` értékkel. A jelölés után a [teszt](../../packages/test-kit/test/docs/walkthrough.test.ts#L81-L99) HTTP-n mentette a döntést. A felületen írd be, hogy „A gomb feliratát pontosítsuk.”, majd kattints az **Elfogadom változtatással** gombra.
5. Az új fülön kattints a rögzített ikonra. Az oldalpanelen válaszd a **Jelölés rajzolása** műveletet. Kattints a végösszegre, írd be, hogy „Legyen hangsúlyosabb a végösszeg.”, majd kattints a **Beküldés** gombra. A **Fizetés** gombot külön küldd be „Jelenjen meg a fizetési mód.” megjegyzéssel. Mindkét beküldésnél hagyd üresen a hozzárendelést.
6. A Desk [Beküldések](https://github.com/EggProject/easter-review-desk/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-87/docs-submissions.png) képernyőjén rendeld a második beküldést a `webshop` munkamenethez és a `SHOP-101` issue-hoz. Az első a **Nem hozzárendelt**, a második a **Hozzárendelt** csoportban látszik. A [próba](../../packages/test-kit/browser/product-docs/walkthrough.ts#L89-L128) a hozzárendelést PATCH kéréssel végezte.

[Chrome-lépések](../../packages/test-kit/browser/product-docs/walkthrough.ts#L57-L128) · [Hozzárendelés](../../packages/test-kit/browser/submissions/submissions.spec.ts#L50-L87)

## Automatikus próba Dockerben

A build után ugyanabban az elkülönített Linux-konténerben, a tároló gyökeréből futtasd a parancsot. A 3000-es port legyen szabad. A próba saját szervert és ideiglenes profilt indít. A futáshoz angol nyelvű Chrome for Testing, Xvfb (1920 × 1600, 24 bit), Openbox, D-Bus, AT-SPI, python3-pyatspi és xdotool kell. Állítsd a `DISPLAY` változót a futó Xvfb kijelzőjére, a `REVIEW_DESK_CHROME_FOR_TESTING` változót pedig a Chrome futtatható fájljára.

```sh
ACCESSIBILITY_ENABLED=1 GTK_MODULES=gail:atk-bridge REVIEW_DESK_DOCS_RUN=1 dbus-run-session -- bun run --cwd packages/test-kit test:docs
```

A [próba](../../packages/test-kit/test/docs/walkthrough.test.ts#L37-L55) egy sikeres `walkthrough` tesztet adott Chrome for Testing 160.0.8195.19 verzióval. A [képernyőmentés](../../packages/test-kit/browser/product-docs/walkthrough.ts#L52-L58) felülírja a három 1400 × 1300 képpontos PNG-t a `docs/evidence/issue-87` mappában.
