---
name: model-routing
description: >-
  Modellválasztás agentekhez: a külső modellek hívásmódja, a modelltábla, a szerepenkénti választási sorrend,
  a Claude modellek használata, a brief és a beragadt futás szabálya. Töltsd be, mielőtt bármilyen subagentet,
  Agent tool futást, Workflow-agentet, agy-delegate futást indítasz, vagy modellt,
  effortot választasz.
---
# Modellválasztás agentekhez

## Mikor használd

- Subagentet, Agent tool futást vagy Workflow-agentet indítasz.
- `agy-delegate` futást indítasz.
- Modellt vagy effortot választasz egy egységhez.
- A user a routing fát képen kéri: csak a `scripts/routing-diagram` használható, az eljárás a [references/routing-diagram.md](references/routing-diagram.md) fájlban van.

Ezek a kemény szabályok e skill mellett mindig érvényesek:

- **Drágább időszak** (a modelltábla Figyelem oszlopában így jelölt modellnél): magyar idő szerint 01:00 és 15:00 között (nyári időszámítás idején 02:00 és 16:00 között) a modell csak tervezésre hívható.
- A kódot más modell reviewzza, mint amelyik írta, és ha rendelkezésre áll, lehetőleg másik gyártó modellje.
- **Minden futás új agent:** egy javítási kör, egy újraellenőrzés és egy folytatás is friss agentet kap, saját teljes brieffel. Egy agent folytatása (resume) csak a user kifejezett kérésére történik, mert rontja a kontextust.

## Eljárás

A session `clauder`-rel fut (claude-code-router, 127.0.0.1:8788). A külső modellek subagent típusként érhetők el. A modelltábla egyetlen forrása a [models.json](../../config/models.json), a mezők jelentése: [references/models.md](references/models.md). A models.json-t a user szerkeszti, az agent soha (a projekt `.claude/settings.json` tiltja is). Ha egy modell a session alatt nem hívható, a `pick-model`-nek `--unavailable`-lel adod át, és szólsz a usernek, hogy a models.json `available` mezőjével kapcsolja ki.

A routing fát képen a [scripts/routing-diagram](scripts/routing-diagram) rajzolja ki a models.json-ból, az eljárás és a kép tartalma: [references/routing-diagram.md](references/routing-diagram.md).

### Hívás módja

- **Agent tool:** `subagent_type: "<név>"`. A `model` paraméter csak `sonnet|opus|haiku|fable` lehet, külső modellnevet nem fogad el. Egy `model` hívású sornál (fable, opus, sonnet, haiku) nincs `subagent_type`: a `model` paraméter és az `effort` megy. Külső `subagent_type` mellé `model`-t ne adj meg, mert felülírja a modellt.
- **Workflow:** `agent(prompt, {agentType: "<név>"})`, a modelltábla nevével. A `model` opcióba külső modellnevet ne írj.
- **`*-delegate` hívású modell:** a fő session közvetlenül indítja a delegate skill relay parancsát háttér-Bash-ben. Workflow-ba és burkoló agent mögé soha nem kerül, mert a burkoló külön modellt fogyaszt, és semmit nem ad hozzá. Ha egy feladat egységei delegate modellre esnek, azok a workflow-n kívül futnak.
- **Effort:** az Agent tool / `agent()` `effort` paraméterével. Külső modelleknél is eljut a modellhez, a modelltábla szerint add meg.
- Fanoutolt agent indíthat subagentet. Ezekre a gyerekekre is ugyanezek a szabályok vonatkoznak.

### Választás

1. Csak elérhető modell olyan sora jöhet szóba, amelynek Szerepek cellájában a feladat szerepe szerepel, és a Figyelem cellája nem zárja ki.
2. Ha egy modell több effort-sorában is szerepel a szerep, az alacsonyabb efforttal indítasz. A magasabbat akkor választod, ha az alacsonyabb rossz eredményt adott. Foglaltság miatt nem lépsz magasabb effortra: ha az alacsonyabb sor betelt, a sorrend következő modellje jön.
3. Sorrend: a szerepenkénti sorrendek a [models.json](../../config/models.json) fájlban vannak, a `modell[effort]` megkötésekkel, a drágább időszak kódolási helyettesítésével és az erős szint sorrendjével együtt. A teljes Választást a [scripts/pick-model](scripts/pick-model) alkalmazza (`--role <szerep> ...`, a `--help` mutatja az opciókat): a session kizárásait `--exclude`, a nem hívható modelleket `--unavailable`, a futó agenteket `--running`, a kód szerzőjét `--author` kapcsolóval adod át. A prompt review tagjait is a script adja (`--role "prompt review"`): minden tag a models.json `promptReview` jelöltlistájának első szabad, elérhető modellje.
4. Vegyesen osztasz: ha egy feladat két vagy több egységből áll, legalább két különböző modell kap belőle, a sorrend szerint felváltva (pl. 4 kódolási egység: A, B, A, B, ahol A és B a sorrend első két szabad modellje). Ha egy modell elérte a Max. párh. számot, a sorrend következő modellje jön. Ha a sorrend minden modellje foglalt vagy kizárt, sonnet subagent indul azzal az efforttal, amellyel a sorrend utolsó foglalt modellje futott volna, és jelzed a usernek, hogy nincs szabad hely. Ha a sorrendben egyik modell sem foglalt, csak kizárt vagy kikapcsolt, a tartalék effortja nincs meghatározva: ezt jelzed a usernek, és ő dönt. A sonnet sora a tartalékot is köti: ha a sonnet nem érhető el, vagy a sora ezen az efforton betelt, az egység nem osztható ki. A tartalék soha nem fut xhigh efforton, az ilyen egység szintén nem osztható ki.
5. A reviewer modellje a fenti kemény szabály szerint más, mint amelyik a kódot írta.

### Claude modellek

- A fable, az opus, a sonnet és a haiku is a models.json sorai és szerepenkénti sorrendjei szerint választható, mint a többi modell: az erős szintnél (`--strong`) a `strongOrder`, a `prompt review` szerepnél a `promptReview`, a többi szerepnél az `orders` adja a sorrendet.
- **Sonnet tartalék:** ha a választási sorrend kifogyott, a sonnet tartalékként indul a Választás 4. pontja szerint.
- **Kivétel:** a `task-risk-tier` besorolás alapból sonnet subagenten fut, high efforttal.

### Brief és futás

- **Minden subagent briefje:** mindig a `.agents/templates/agents/brief-chassis.md` vázból írod, a Claude-modellé (subagent, Workflow-agent) is, nem csak a külső modellé. Kódot író egységnél a `.agents/templates/agents/code-rules.md` feladathoz tartozó része is a briefbe kerül. `agy-delegate` briefjében a Commit szakasz helyén `Do not commit.` áll; a commitot te végzed.
- **Worktree:** a munka-, az ellenőrző és az egységenkénti worktree útvonalát a `.agents/config/folders.json` `paths` része adja.
- **Beragadt futás:** ha egy háttér-agent a várható idejének kétszerese után sem jelez, TaskStop-pal leállítod, és a brief-váz Futtatás szabálya szerint indítasz friss futást.

## Buktatók

- A modelltábla csak a models.json-ban él, és modellnevet nem írsz példának a skill szövegébe: a tábla kézzel írt másolata és a tesztbe égetett modellnevek elcsúsznak a forrástól, és az agent a rosszat követi.
- A kemény szabályokat a skill maga mondja ki, nem egy külső szabályfájl szakaszára mutat: így a skill átvihető, és egy átnevezett szakasz nem hagy hibás hivatkozást.
- Egy Claude-subagent briefje is a teljes vázból készül, nem csak a részeiből: a kimaradt munkaszabályok (egy parancs egy hívásban, ellenőrzés csak az Acceptance eszközeivel, állítás idézettel és fájl:sor hivatkozással) és a Report-szakasz újraellenőrzése nélkül az agent pontatlan jelentést ad, és eltér az előírt munkamódtól.
- Útvonalat és mappanevet nem írsz be a skillbe, hanem a `.agents/config/folders.json` `paths` részére hivatkozol, mert a több helyen leírt útvonalminta eltér egymástól, és az agent a rosszat követi.
- **Ugyanattól a gyártótól jövő reviewer:** egy gyártó modelljei gyakran ugyanazt a hibát nem veszik észre, ezért ha a szerzőétől eltérő gyártó modellje elérhető, a reviewer onnan jön.
- **Burkoló agent egy delegate futás előtt:** a Workflow szkript csak agentet tud indítani, shell parancsot nem, ezért kézenfekvőnek tűnik minden relay parancs elé egy olcsó agentet tenni. Ez futásonként egy teljes agentnyi tokent éget el úgy, hogy a munkát a delegate modell végzi. Ha a kért orkesztráció és a delegate hívásmód nem fér össze, megállsz, és megkérdezed a usert.
- **`*-delegate` hívásmódú egység:** ha a `pick-model` egy egységet egy `*-delegate` hívásmóddal ad ki, előbb a hozzá tartozó `*-delegate` skillt töltöd be, és abból készíted a futást. Ha a futással bármi probléma van vagy várható, a memóriában és a skillek között keresel, és csak az ott talált okkal térsz el a kiosztástól. A skill betöltése nélkül az eltérés oka kitalált, és a kiosztott modell alap nélkül marad ki.

## Ellenőrzés

- A kiválasztott sor Szerepek cellájában szerepel a feladat szerepe, a Figyelem cellája nem zárja ki, és a modell az efforton nem lépte túl a Max. párh. számot.
- Két vagy több egységnél legalább két különböző modell kapott munkát, és a reviewer modellje más, mint a kódolóé.
- A `scripts/pick-model --table` 0-val lép ki: a script ellenőrzi a fájlt, és hibás mezőnél a hiba helyével megáll.
- A `pick-model` vagy a `routing-diagram` változtatása után lefuttatod a tesztjeit: `node --test scripts/test/` ([scripts/test/pick-model.test.mjs](scripts/test/pick-model.test.mjs), [scripts/test/routing-diagram.test.mjs](scripts/test/routing-diagram.test.mjs)). A `routing-diagram` tesztje egy hamis `npx`-szel fut, valódi renderelő nélkül. A `pick-model` tesztje a saját rögzített táblája ([scripts/test/fixture-models.json](scripts/test/fixture-models.json)) ellen fut, ezért a models.json szerkesztése nem változtatja meg.
