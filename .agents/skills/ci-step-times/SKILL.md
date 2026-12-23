---
name: ci-step-times
description: >-
  GitHub Actions CI-futások job- és lépésidőinek mérése a jobs API-ból, újrafuttatási kísérletekkel együtt, és a
  mediánok összevetése egy alapként választott futáscsoporttal. Akkor használd, ha egy CI-változás nyereségét kell
  megmérni („mérd meg a CI-t”, „mennyit nyertünk”, „5 futáson mérve”, „checkout idő”, „lépésidők”), vagy egy job
  vagy lépés lassulását kell számokkal igazolni.
---
# CI-lépésidők mérése

## Mikor használd

A Review Desk CI a GitHub Actionsben fut. A mérést a kész PR pontos fejéhez tartozó futásokból készítsd. Helyben csak szükséges, célzott hibavizsgálatot végezz.

- Egy CI-változás (checkout, cache, új lépés) nyereségét kell megmérni, futások run id-jával.
- Egy job vagy lépés lassulását kell számokkal igazolni.
- Egy issue elfogadási pontja „N futáson mért” időt kér.

## Eljárás

```mermaid
flowchart TD
    A["Mit mérsz: jobok és lépések neve"] --> B["Alap: zöld futások ugyanabból az időszakból, a változás nélkül"]
    B --> C["Mért futások: a változás fején"]
    C --> D{"Van elég zöld futás?"}
    D -->|nem| E["Teljes újrafuttatás: gh run rerun, egyenként megvárva"]
    E --> D
    D -->|igen| F["ci-step-times: --run, --baseline, --job, --step"]
    F --> G{"Az alap ugyanabból az időszakból jön?"}
    G -->|nem| B
    G -->|igen| H(["Mediánok, futásonkénti nyereség, korlátok a jelentésbe"])
```

1. **A mérendő nevek:** a jobok és a lépések neve a jobs API-ból jön, nem a workflow fájlból. Egy `uses:` lépés neve `Run <action>@<ref>` alakú, ha a lépésnek nincs `name:` mezője.
2. **Az alap:** zöld futások ugyanabból az időszakból, a változás nélkül, például a legutóbbi merge után a fő ágon vagy más PR-eken. Egy régebbi időszakból vett alapérték elavulhat, mert a runner, a hálózat vagy a repó mérete közben változik.
3. **A mért futások:** a változás fején. Ha kevés a zöld futás, a teljes futást újrafuttatod (`gh run rerun <id>`), és a következőt csak az előző vége után indítod. A jelentésben rögzítsd a checkout tényleges commitját és a futás kísérletszámát.
4. **A futás azonosítása:** egy PR-fejre több workflow fut. A CI futását a workflow útvonala adja: `gh api repos/<owner/név>/actions/runs/<id> -q .path`. A `gh run list` első sora egy másik workflow futása is lehet.
5. **A mérés:** [scripts/ci-step-times](scripts/ci-step-times). Egy futás `<id>` vagy `<id>:<kísérlet>`, a kísérlet alapból 1. Például:

   ```bash
   scripts/ci-step-times --repo <owner/név> \
     --run 111 --run 222:1 --run 222:2 --baseline 333 --baseline 444 \
     --job '^(plan|gates)$' \
     --step 'checkout=^Run actions/checkout' --step 'plan=^Plan the affected work$'
   ```

   A kimenet JSON: a `runs` és a `baseline` soronként egy jobot ad másodpercekkel, a `summary` jobonként és címkénként a mediánt, a minimumot, a maximumot és a darabszámot, csak a sikeres jobokból. A `--help` minden kapcsolót leír.
6. **A jelentés:**
   - jobonként a medián és a tartomány az alaphoz mérve, a run id-kkal;
   - a runneridő nyeresége: a jobok nyereségének összege;
   - a PR várakozási idejének nyeresége: párhuzamos joboknál a hosszabbik job nyeresége, plusz az utánuk következő jobok nyeresége;
   - a korlátok: hány futás újrafuttatás, mekkora a futások közötti szórás, és mit nem mértél.

## Buktatók

- **A `gh run watch` vagy `gh run list` első futása más workflow is lehet:** egy PR-fejre több workflow indul, és egy rövid E2E futás hamarabb végez, mint a CI. Ezért a futást a workflow útvonalával azonosítod, mielőtt megvárod vagy méred.
- **Az újrafuttatás új kísérlet, nem új futás:** a `runs/<id>/jobs` végpont csak a legutolsó kísérletet adja. A korábbi kísérletek a `runs/<id>/attempts/<n>/jobs` végponton érhetők el, ezért a szkript mindig a kísérletet is megnevezi.
- **Elavult alapérték:** egy korábbi időszak mediánja ellen mérve a nyereség eltűnhet vagy felnagyítódhat, ha közben egy közös lépés (például a checkout) lassult. Ezért az alap mindig ugyanabból az időszakból jön, mint a mért futások.
- **Az újrafuttatásban a job egésze rövidebb lehet:** egy cache a második kísérletben a job nagy részét kiválthatja. A cache előtt futó lépések (checkout, előkészítés) ideje ettől nem változik, a job egészének ideje viszont nem hasonlítható az alaphoz.
- **Több mint 100 job egy futásban:** a jobs API egy oldalon legfeljebb 100 jobot ad. A szkript ilyenkor 1-es kóddal megáll, nem ad részleges eredményt.

## Ellenőrzés

- `node --test scripts/test/` a skill mappájából: minden teszt zöld ([scripts/test/ci-step-times.test.mjs](scripts/test/ci-step-times.test.mjs)). A tesztek egy hamis `gh`-t tesznek a `PATH`-ra ([scripts/test/fixtures/gh](scripts/test/fixtures/gh)), valódi API-hívás nélkül.
- A jelentés minden számához tartozik run id, és az alap futásai ugyanabból az időszakból jönnek.
