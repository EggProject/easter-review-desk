# Modelltábla

A választás szabályai a [SKILL.md](../SKILL.md) Választás részében vannak; ez a fájl a tábla forrását és az oszlopok jelentését írja le.

A modelltábla egyetlen forrása a [models.json](../../../config/models.json): modellt, effortot, szerepet, korlátot és elérhetőséget csak ott állít be a user. Az agent nem szerkeszti (a projekt `.claude/settings.json` tiltja is), a session alatti kizárást a `pick-model` `--exclude` és `--unavailable` kapcsolójával adja át. A táblának kézzel írt másolata sehol nincs. A táblát a `scripts/pick-model --table` írja ki, és minden futás előtt ellenőrzi a fájlt: hibás mezőnél vagy ismeretlen modellre mutató sorrendnél a hiba helyével megáll (2-es kilépési kód).

A models.json részei:

- **`models`:** modellenként egy elem: `model`, `call` (hívás), `level` (szint), `available`, `notes` (figyelem) és az `efforts` lista. Az `efforts` elemei: `effort`, `maxParallel` (max. párh., `null` ha nincs ismert korlát) és `roles` (szerepek).
- **`available`:** `false`, ha a modell most nem hívható (például nincs token vagy keret). Ilyenkor a `pick-model` minden sorrendben átugorja, és a következő modellt adja. A modell sorai és a sorrendekben elfoglalt helye megmarad, így visszakapcsoláskor elég `true`-ra állítani.
- **`orders`:** szerepenként a választási sorrend, `modell` vagy `modell[effort]` alakban.
- **`strongOrder`:** az erős szint sorrendje (`--strong`).
- **`promptReview`:** a prompt review tagjai. Minden tag egy jelöltlista: a tagot az első olyan jelölt adja, amely nincs kizárva, elérhető és nincs tele.
- **`expensiveReplacement`:** a drágább időszak kódolási helyettesítése.

Az oszlopok és mezők jelentése:

- **Max. párh.:** egyszerre legfeljebb ennyi futhat a modellből ezen az efforton; minden effort-sor külön számít. Üres cella: nincs ismert korlát.
- **Hívás:**
  - `subagent_type`: a [SKILL.md](../SKILL.md) Hívás módja szerint.
  - `model`: az Agent tool `model` paramétere (`model: "fable"`, mellé `effort`), `subagent_type` nélkül. A `model` hívású sor neve csak haiku, sonnet, opus vagy fable lehet. Ha egy ilyen modellnek vannak sorai a táblában, a `--running` csak a saját effortjain fogadja el.
  - `codex-delegate`: `--model <modell> --effort <effort> --timeout <dur>`.
  - `agy-delegate`: `--model <modell>-<effort> --timeout <dur>`, a `<modell>` helyére a models.json modellneve kerül; az effort a modellnévben van, `--effort` nem kell.
  - A `--timeout` a futás várható idejének kétszerese.
  - A delegálás mechanikája az `agy-delegate` és a `codex-delegate` skillben van.
- **Szint:** erős, közepes vagy gyenge. Ez adja a brief-váz méretezési oszlopát: a modellnek akkora egységet és olyan részletes `work` részt adsz.
- **Szerepek:**
  - kódolás: önálló, a megoldást a modell találja ki;
  - diktált kódolás: a brief fájl:sorral és pontos old/new szöveggel adja meg a változást;
  - javítókör: review-leletek javítása a kódban;
  - review: kódreview;
  - biztonsági review: biztonsági szempontú kódreview;
  - tervezés: terv, spec;
  - kutatás: webes kutatás;
  - keresés: fájl- és kódkeresés;
  - vezénylés: subagenteket indít és ellenőriz;
  - design: UI és vizuális design (felület, képernyő, komponens, elrendezés, frontend kód, makett);
  - architektúra: a rendszer szerkezete, rendszer- és interfészterv;
  - hibakeresés: egy hiba gyökérokának felderítése és reprodukálása, a javítás előtt;
  - tesztírás: olyan tesztek írása egy változáshoz vagy egy hibához, amelyek a javítás előtt elbuknak;
  - dokumentáció: technikai dokumentáció, PR- és issue-szöveg, skill, magyar szöveg;
  - böngészős tesztelés: e2e teszt, képernyőkép, demóvideó egy futó alkalmazáson;
  - prompt review: agentnek szóló prompt, brief ellenőrzése; hogy ki végezheti, a `pick-model --role "prompt review"` adja meg;
  - minden: a fenti szerepek mind.
- **Figyelem:**
  - drágább időszak: a definíció a [SKILL.md](../SKILL.md) kemény szabályai között van;
  - szolgáltatói szűrő: a szolgáltató szűrője elutasíthat olyan feladatot, amely az issue-forge dokumentációját olvassa; ilyen egységnél a `deepseek-v4.1-flash-1017` kimarad (`pick-model ... --exclude deepseek-v4.1-flash-1017`), és a sorrend következő modellje jön;
  - lassú: nem időkritikus feladatra;
  - instabil: üres válasz vagy timeout jöhet; ha így áll meg, a választási sorrend következő modelljével indítasz friss futást;
  - preview: a viselkedése változhat;
  - ne egyedül: reviewban, tervezésben és kutatásban csak egy másik modell mellett (a vita ilyen).
