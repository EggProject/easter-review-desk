# Az első HTML-oldal ellenőrzése

A példában egy HTML-fájlt küldesz a szervernek, majd ugyanazt a tételt megnyitod Chrome-ban és lekérdezed MCP-n. A [rendszerábrák](system.md) mutatják, hol tárolja a szerver az adatokat.

## Összeállítás

Tiszta checkoutból, a tároló gyökerében dolgozz. Az elkülönített Docker-környezetben legyen Bun 1.4.5, mise, Chrome grafikus felülettel, curl, zip és sha256sum. A böngésző és a parancsok ugyanazt a helyi címet érjék el.

```sh
mise exec node@24.21.0 -- bun install --frozen-lockfile
mise exec node@24.21.0 -- bun run build
```

A [gyökérből indított build](../../package.json#L4-L15) a [webalkalmazást](../../apps/web/package.json#L6) és a [bővítményt](../extension/product/package.json#L6) is elkészíti. A szerver az [apps/web/dist](../../apps/server/src/runtime/static.ts#L6-L7) tartalmát szolgálja ki. A [szervert](../../apps/server/package.json#L6) és az [MCP-folyamatot](../../apps/mcp/package.json#L6) közvetlenül a TypeScript belépési pontjukról indítsd.

## Chrome

**Kézi betöltés a kiválasztott profilban.** Ha HTML-t jelölnél vagy élő oldalról küldenél be, a szerver indítása előtt végezd el az első két lépést.

1. Az elkülönített Chrome-profilban nyisd meg a `chrome://extensions` lapot. Kapcsold be a **Developer mode** kapcsolót, majd a **Load unpacked** gombbal válaszd ki a `docs/extension/product/.output/chrome-mv3` könyvtárat.
2. Másold ki a bővítmény azonosítóját a kártyájáról. A bővítmények menüjében rögzítsd az ikonját az eszköztárra.
3. A bővítmény beállításaiban **A Desk szerver címe** mezőbe írd be a `http://127.0.0.1:3000` címet, majd kattints a **Mentés** gombra.
4. Nyiss meg egy jelölhető HTTP- vagy HTTPS-oldalt. Kattints a rögzített ikonra. A megnyíló oldalpanelen keresd a **Jelölés rajzolása** gombot.

A [Chrome útmutatójában](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked) leírt betöltést a `docs/extension/product` könyvtár [`bun run extension:install-check`](../extension/product/package.json#L8) parancsa [ideiglenes profilban](../extension/product/scripts/install-in-chrome/check.ts#L61-L92) ellenőrzi. Az [alapbeállítás](../extension/product/scripts/install-in-chrome/config.ts#L17-L24) macOS-es Chrome for Testing útvonalat és cua-drivert használ. A kézi lépésekhez lásd a [beállításokat](../extension/product/entrypoints/options/main.tsx#L15-L31) és az [oldalpanel ellenőrzését](../extension/product/scripts/install-in-chrome/side-panel.ts#L9-L12).

**Automatikus betöltés a Desk ablakában.** Az [MCP beállítása](#mcp) után hívd meg a `desk_open` eszközt a `{"screen":"inbox"}` bemenettel. Új ablak esetén az indító külön profillal nyitja meg a Chrome-ot, az `Extensions.loadUnpacked` hívással betölti ugyanazt a könyvtárat, majd elmenti a szerver címét és megnyitja a Desket. A Chrome futtatható fájlját a `CHROME_PATH` környezeti változóval adhatod meg.

[Bemenet](../../packages/contract/src/mcp/desk-open.ts#L4-L7) · [Profil és könyvtár](../../apps/mcp/src/registration/window.ts#L8-L15) · [Chrome indítása](../../apps/mcp/src/window/launch/chrome.ts#L50-L120)

## A szerver indítása

Üres adatkönyvtárral indulj. Ha a [README](../../README.md) alapján már elindítottad a szervert, használd tovább ugyanazt a folyamatot.

```sh
bun apps/server/src/main.ts --data-dir ./data --host 127.0.0.1 --port 3000
```

Élő oldali beküldéshez egészítsd ki ezt a parancsot a `--extension-id <azonosító>` kapcsolóval. A helyőrző helyére a Chrome-ból kimásolt 32 karaktert (`a` és `p` közötti kisbetűk) írd. Ha a szerver már fut, állítsd le és ugyanazzal az adatkönyvtárral indítsd újra. A szerver a bővítmény eredetéről érkező írások közül csak a `POST /api/submissions/` kérést engedi át.

A `--data-dir` kötelező. A fenti cím és port az alapérték. A `--port 0` szabad portot választ. Induláskor a szerver kiírja a címét, a fenti példában `{"url":"http://127.0.0.1:3000"}`. Ha más portot kapsz, a bővítményben és az összes további példában is azt használd. A `--desk-origin` és a `--html-origin` külön közzétett HTTP(S)-címeket fogad, záró perjel nélkül. Ha mindkettőt megadod, a gépnév és a port együtt különbözzön.

[Kapcsolók](../../apps/server/src/runtime/config.ts#L12-L47) · [Cím kiírása](../../apps/server/src/runtime/serve.ts#L75) · [Engedélyezett kérések](../../apps/server/src/runtime/request-trust.ts#L12-L47)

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
curl --fail-with-body -H 'x-review-desk: 1' \
  --form-string 'meta={"sessionId":"webshop","title":"Kosár összesítése","question":"Egyértelmű a fizetendő összeg?","issueKey":"SHOP-101","page":"Kosár","tags":["mobil"],"kind":"html","html":{"flavor":"mockup","widths":[390,1280],"states":[{"label":"Kosár","folder":"old","entry":"main.html"}]}}' \
  -F 'file=@page.zip' http://127.0.0.1:3000/api/reviews/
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

A `sha256sum old/main.html` első mezője `4a3e6ba2081d0266c590f63794065e2f1e7e9a823eadb469c45f06e48c4af6fe`. Ugyanez volt a kicsomagolt fájl SHA-256 értéke a `review_intake.media` mezőben és a lemezről visszaolvasva is. A feltöltési válasz nem tartalmazza a hash-t. [Tárolási ellenőrzés](../../packages/test-kit/test/docs/walkthrough.test.ts#L55-L63)

[Multipart kérés](../../apps/server/test/reviews/intake/requests.ts#L8-L36) · [HTML-minta és válasz](../../apps/server/test/reviews/intake/kinds.test.ts#L23-L62) · [Azonosító](../../apps/server/src/reviews/intake/save.ts#L32) · [Hash](../../apps/server/src/reviews/intake/media.ts#L43-L47)

## MCP

A kliens projektjének gyökerében a [projektszintű `.mcp.json`](https://code.claude.com/docs/en/mcp#project-scope) fájlba tedd az alábbi beállítást. A `/checkout` helyére a tároló abszolút útvonalát írd a kliens környezetében. A kliens indítsa a folyamatot, és örökítse át a `CLAUDE_CODE_SESSION_ID` változót. A példában a munkamenet neve `webshop`.

```json
{
  "mcpServers": {
    "review-desk": {
      "type": "stdio",
      "command": "bun",
      "args": ["/checkout/apps/mcp/src/main.ts", "--server", "http://127.0.0.1:3000"]
    }
  }
}
```

A [2026-07-28-as MCP](https://blog.modelcontextprotocol.io/posts/2026-07-28/) szerint minden stdio kérés saját `_meta` mezőt kap. A [próbakliens](../../apps/mcp/test/integration/wire.ts#L19-L46) soronként egy JSON-üzenetet küld. Először kérdezd le a szerver képességeit, majd az eszközöket. Amíg van `result.nextCursor`, ismételd meg a `tools/list` kérést új azonosítóval és a kapott értékkel a `params.cursor` mezőben.

```jsonl
{"jsonrpc":"2.0","id":1,"method":"server/discover","params":{"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{"extensions":{"io.modelcontextprotocol/tasks":{}}},"io.modelcontextprotocol/clientInfo":{"name":"webshop","version":"1.0.0"}}}}
{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{"extensions":{"io.modelcontextprotocol/tasks":{}}},"io.modelcontextprotocol/clientInfo":{"name":"webshop","version":"1.0.0"}}}}
```

A [nyilvános szerződés](../../packages/contract/src/mcp/tools.ts#L14-L24) alapján ezt a kilenc eszköznevet kell megkapnod, tetszőleges sorrendben.

```text
review_send
review_get
review_follow
review_annotate
review_withdraw
decisions_search
desk_open
submissions_list
submission_assign
```

A `tools/call` kérésben a HTTP-válasz `reviewId` értékét másold a `review_id` mezőbe.

```json
{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"review_get","arguments":{"review_id":"813e9ac1-9845-493c-bbd7-07e8485a3015"},"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{"extensions":{"io.modelcontextprotocol/tasks":{}}},"io.modelcontextprotocol/clientInfo":{"name":"webshop","version":"1.0.0"}}}}
```

Közvetlenül a feltöltés után a várt `result.structuredContent` értéke `{"status":"waiting-user","comments":[]}`. Ugyanebben a munkamenetben az üres `arguments` objektummal meghívott `review_get` a tételeket listázza. A `structuredContent.reviews[].id` mezők között keresd a feltöltött azonosítót.

[Indítás](../../apps/mcp/src/main.ts#L1-L4) · [Szervercím](../../apps/mcp/src/config/server.ts#L21-L32) · [Munkamenet](../../apps/mcp/src/session/register.ts#L8-L23) · [Visszaolvasás](../../apps/mcp/src/tools/review-get/read.ts#L25-L39) · [Kezdőállapot](../../apps/server/src/reviews/lifecycle/open-round.ts#L10)

## Ellenőrzés Chrome-ban

1. Nyisd meg a [Desket](http://127.0.0.1:3000/). A [Várakozók](https://github.com/EggProject/easter-review-desk-mcp/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-87/docs-inbox.png) listán válaszd ki a **Kosár összesítése** tételt.
2. A [mentett HTML-oldalon](https://github.com/EggProject/easter-review-desk-mcp/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-87/docs-html.png) válaszd a **390 px** szélességet, majd kattints az **Illesztés** gombra. Az **Új fülön** gombbal megnyitott oldalon is keresd a **Fizetés** gombot.
3. A Deskben kapcsold be a **Jelölés rajzolása** módot, kattints a **Fizetés** gombra, majd a **Mentés** gombbal mentsd el ezt a megjegyzést: „A gombon is szerepeljen a végösszeg.”
4. A próbában a kliens még a jelölés előtt meghívta a `review_follow` eszközt ugyanazzal a `review_id` értékkel. A jelölés után a [teszt](../../packages/test-kit/test/docs/walkthrough.test.ts#L81-L99) HTTP-n mentette a döntést. A felületen írd be, hogy „A gomb feliratát pontosítsuk.”, majd kattints az **Elfogadom változtatással** gombra.
5. Az új fülön kattints a rögzített ikonra. Az oldalpanelen válaszd a **Jelölés rajzolása** műveletet. Kattints a végösszegre, írd be, hogy „Legyen hangsúlyosabb a végösszeg.”, majd kattints a **Beküldés** gombra. A **Fizetés** gombot külön küldd be „Jelenjen meg a fizetési mód.” megjegyzéssel. Mindkét beküldésnél hagyd üresen a hozzárendelést.
6. A Desk [Beküldések](https://github.com/EggProject/easter-review-desk-mcp/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-87/docs-submissions.png) képernyőjén rendeld a második beküldést a `webshop` munkamenethez és a `SHOP-101` issue-hoz. Az első a **Nem hozzárendelt**, a második a **Hozzárendelt** csoportban látszik. A [próba](../../packages/test-kit/browser/product-docs/walkthrough.ts#L89-L128) a hozzárendelést PATCH kéréssel végezte.

[Chrome-lépések](../../packages/test-kit/browser/product-docs/walkthrough.ts#L57-L128) · [Hozzárendelés](../../packages/test-kit/browser/submissions/submissions.spec.ts#L50-L87)

## Automatikus próba Dockerben

A build után ugyanabban az elkülönített Linux-konténerben, a tároló gyökeréből futtasd a parancsot. A 3000-es port legyen szabad. A próba saját szervert és ideiglenes profilt indít. A futáshoz angol nyelvű Chrome for Testing, Xvfb (1920 × 1600, 24 bit), Openbox, D-Bus, AT-SPI, python3-pyatspi és xdotool kell. Állítsd a `DISPLAY` változót a futó Xvfb kijelzőjére, a `REVIEW_DESK_CHROME_FOR_TESTING` változót pedig a Chrome futtatható fájljára.

```sh
ACCESSIBILITY_ENABLED=1 GTK_MODULES=gail:atk-bridge REVIEW_DESK_DOCS_RUN=1 dbus-run-session -- mise exec node@24.21.0 -- bun run --cwd packages/test-kit test:docs
```

A [próba](../../packages/test-kit/test/docs/walkthrough.test.ts#L37-L55) egy sikeres `walkthrough` tesztet adott Chrome for Testing 160.0.8195.19 verzióval. A [képernyőmentés](../../packages/test-kit/browser/product-docs/walkthrough.ts#L49-L55) felülírja a három 1400 × 1300 képpontos PNG-t a `docs/evidence/issue-87` mappában.
