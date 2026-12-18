# Review Desk

A Review Deskben képeket, mentett HTML-oldalakat, szövegeket és videókat nézhetsz át. A böngészőben jelöléseket és döntéseket menthetsz, az MCP-kliensből pedig lekérheted az eredményt.

## Indítás

A tároló gyökerében, Bun 1.4.5-tel futtasd a következő parancsokat. A példához használd az [útmutatóban leírt Docker-környezetet](docs/product/quickstart.md#összeállítás).

```sh
mise exec node@24.21.0 -- bun install --frozen-lockfile
mise exec node@24.21.0 -- bun run build
bun apps/server/src/main.ts --data-dir ./data --host 127.0.0.1 --port 3000
```

Ugyanebben a környezetben nyisd meg Chrome-ban a [Review Desket](http://127.0.0.1:3000/). A **Várakozók** listán keresd majd a feltöltött tételt. Ha élő oldalról is küldenél be jelölést, már az indításkor add meg a [bővítmény azonosítóját](docs/product/quickstart.md#chrome).

- A [fejlesztői útmutató](docs/product/quickstart.md) egy HTML-csomag feltöltésén és visszaolvasásán keresztül mutatja be a HTTP- és az MCP-hívásokat, a projekt beállítását és a Chrome-bővítmény két betöltési módját.
- A [rendszerábrák](docs/product/system.md) a kérések, események és mentett adatok útját mutatják.
- A [tailnet-telepítési útmutató](docs/deployment/tailnet.md) a szerver tartós futtatását a Tailscale Serve mögött, a második csomópontról végzett próbát és az újraindítás utáni visszaolvasást írja le.

## Képernyőképek

[Várakozók](https://github.com/EggProject/easter-review-desk-mcp/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-87/docs-inbox.png) · [Mentett HTML-oldal](https://github.com/EggProject/easter-review-desk-mcp/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-87/docs-html.png) · [Beküldések](https://github.com/EggProject/easter-review-desk-mcp/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-87/docs-submissions.png)

### Forráskód

[Build](package.json#L4-L15) · [Indítás](apps/server/src/runtime/config.ts#L40-L47) · [Tételtípusok](packages/contract/src/http/reviews/requests.ts#L9-L19) · [Műveletek](packages/contract/src/mcp/tools.ts#L14-L24)
