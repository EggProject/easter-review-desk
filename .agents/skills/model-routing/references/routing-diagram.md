# Routing-kép

A model routing fáját képen csak a skill [scripts/routing-diagram](../scripts/routing-diagram) scriptje rajzolja. Kézzel írt mermaid ábra vagy más rajzoló nem használható, mert a kézi ábra eltérhet attól, amit a `pick-model` valóban választ: a script a `pick-model`-lel ellenőrzi a táblát, és ugyanazokat a szabályokat rajzolja ki. A képen szerepenként egy ág van a sorrenddel, a modell effortjaival, a Max. párh. számmal és a figyelmeztetésekkel, a kikapcsolt modell szürkén. Mellette az erős szint, a prompt review tagjai, a drágább időszak helyettesítése és a sonnet tartalék.

## Mikor

A user a routing fát, a modellsorrendet vagy a models.json-t képen kéri (például „rajzold ki a routingot”, „kérek egy képet a modellsorrendről”).

## Eljárás

```mermaid
flowchart TD
    A["A user routing-képet kér"] --> B{"Megvan a scripts/routing-diagram a skillben?"}
    B -->|nem| X(["Szólsz a usernek, hogy a script hiányzik, és nem rajzolsz kézzel"])
    B -->|igen| C["routing-diagram --out egy saját ideiglenes mappa"]
    C --> D{"Kilépési kód?"}
    D -->|nem 0| Y(["A hibaüzenetet átadod a usernek, és nem rajzolsz kézzel"])
    D -->|0| E["A PNG-t megnézed, és a három fájl teljes útvonalát átadod a usernek"]
```

1. Megnézed, hogy a `scripts/routing-diagram` ott van-e a skill mappájában. Ha nincs, szólsz a usernek, hogy a script hiányzik, és nem készítesz képet.
2. Futtatod: `node <a skill mappája>/scripts/routing-diagram --out <ideiglenes mappa>`. A tábla alapból a munkaterület models.json-ja, egy másik táblát a `--models <fájl>` ad meg. Az ideiglenes mappa útvonalát a `.agents/config/folders.json` `paths` része adja.
3. A script három fájlt ír: `model-routing.mmd`, `.svg` és `.png`, és a három útvonalat kiírja. Az első futás a rögzített verziójú `@mermaid-js/mermaid-cli` csomagot az npm/npx cache-be, a böngészőt a Puppeteer cache-be (`~/.cache/puppeteer`, a `PUPPETEER_CACHE_DIR` változtatja) tölti le, ezért percekig is tarthat.
4. A 0-tól eltérő kilépési kód hibát jelent. A script a saját hibáinál 2-vel lép ki: hibás kapcsoló, a `pick-model` által elutasított tábla vagy el nem indult `pick-model`, olvasási vagy írási hiba, a rajzoló hibája. A hibaüzenetet átadod a usernek, és nem rajzolsz helyette kézzel.
5. Sikernél a PNG-t megnézed, és a három fájl teljes útvonalát átadod a usernek.

## Ahol a program emberre vár

Egy valós példa: a user átírta a models.json-t, és látni akarja, hogyan áll össze a fa. Kéri: „rajzold ki a routingot”. Az agent lefuttatja a scriptet, az 0-val kilép, az agent megnézi a PNG-t, és átadja a három fájl (`model-routing.mmd`, `.svg` és `.png`) teljes útvonalát. A user megnyitja a képet, és szerepenként balról jobbra követi a sorrendet. A szürke, szaggatott keretű csomópont kikapcsolt vagy kihagyott modell. A sárga csomópont a sonnet tartalék az ág végén, vagy a drágább időszak helyettesítése, amely pontozott nyíllal lóg a szerep csomópontjáról.

Ha a user elírt egy modellnevet egy sorrendben, a script 2-vel kilép, és a `pick-model` hibaüzenete megmondja a hibás mező helyét, például `orders.review[3]`. Az agent ezt átadja, a user kijavítja a models.json-t, és újra kéri a képet.
