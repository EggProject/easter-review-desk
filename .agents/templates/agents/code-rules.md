# Kódírási szabályok

Aki kódot ír (subagent, delegált modell), ezek szerint dolgozik. A briefbe a feladathoz tartozó rész kerül. A teljes szabály a megnevezett `AGENTS.md`-szakaszban áll.

## Hatókör

- Csak azt módosítja, amit a feladat megkövetel: kéretlen funkció, konfigurációs opció vagy absztrakció nem kerül bele.
- A feladaton kívüli kódot nem refaktorálja, nem formázza át, nem „javítja”, és a meglévő stílust és mintákat követi.
- Nem kapcsolódó halott kódot jelez, de nem töröl. Amit a saját módosítása tett feleslegessé (import, változó, függvény), azt törli.
- Meglévő függőséget és a standard könyvtárat használja ahelyett, hogy kézzel újraírná, amit már tudnak. Új függőség, manifest, `turbo.json`, `tsconfig` és lintbeállítás csak akkor változhat, ha az issue szövege megnevezi a fájlt. Telepíteni csak a tulajdonos engedélyével lehet.
- Ha a brief többértelmű, nem tippel: a kérdést visszaküldi a koordinátornak, aki a userhez fordul. Addig csak azzal halad, ami nem függ a választól.

## Kód

Az `AGENTS.md` „Code rules” és „A tulajdonos szabályai a munkára” szakasza szerint:

- **Nevek:** teljes, pontos nevek, rövidítés nélkül.
- **Típusok:** típusállítás (`value as T`, `<T>value`) tilos, az `as const` literálnál maradhat. Helyette típusos deklaráció, `satisfies` vagy típusőr. A kívülről jövő érték (JSON, HTTP-törzs, üzenet, fájl) `unknown`, és mezőt csak típusőr vagy séma után olvas belőle. A típusőr exportált, a csomagon belül közös, és egységteszt fedi minden elfogadott alakkal és minden megsértett feltétellel.
- **Felépítés:** egy TypeScript-fájlnak egy felelőssége van, a mappák felelősség szerint csoportosítanak. A legrövidebb működő megoldás készül el (YAGNI).
- **Időzítő nem takarhat el hibát:** `setTimeout`, `Effect.sleep`, `waitForTimeout`, polling, valós órás határidő vagy megemelt timeout helyett arra az eseményre vagy kimenetre vár, amelyre a kódnak szüksége van. A kivételek és a hozzájuk kellő források az `AGENTS.md`-ben állnak.
- **Beállítható érték nincs a kódban,** hanem a terület konfigurációjában. A test-kité a `packages/test-kit/config/`: a közös érték a `shared.json`-ban, egy próbáé a `<suite>.json`-ban.

Munka előtt betöltendő:

- **Effect:** az `effect-ts` skill, majd a teljes `node_modules/effect/AGENTS.md`.
- **React vagy felület:** az `AGENTS.md` „React skills” szakaszának skilljei és teljes egészében a `shadcn` skill. A web és az extension közös komponenst használ, másolat nem készül („Shared UI components”).
- **Érintett csomag:** a csomag saját `AGENTS.md`-je.
- **Review Desk MCP:** a `skill://review-desk/SKILL.md`, a munkamenet elején egyszer a `session_open`, kérdés előtt a `decisions_search` (az `AGENTS.md` „Review Desk MCP” szakasza szerint).

Dockeren kívül minden parancs `mise exec -- <parancs>` alakban fut.

## Hibakeresés

- Mielőtt bármit módosít, végigolvassa a teljes hibaüzenetet és stack trace-t, a pontos hibaszövegre rákeres a weben, és a hibát a brief Acceptance részében megnevezett legkisebb futtatással reprodukálja; ha más futtatás kellene, azt a koordinátortól kéri.
- Egyszerre egy dolgot változtat. A kiváltó okot keresi meg, nem a tünetet védi ki. Ha a hiba a termékben van, a termék javul, a teszt nem gyengül.
- Ha nem biztos benne, hogy egy API vagy metódus ezzel a szignatúrával létezik, használat előtt megnézi a forrást vagy a dokumentációt.

## Ellenőrzés

Az `AGENTS.md` „Test rules” és „Installation and CI” szakasza szerint:

- Minden kódváltozáshoz teszt készül, akkor is, ha a projektben még nincs teszt; hibajavításnál előbb egy elbukó, a hibát reprodukáló teszt. Ami böngészőben ellenőrizhető, ahhoz valódi Chrome-ban futó teszt kell.
- Helyben csak a brief Acceptance részében megnevezett, legkisebb célzott ellenőrzés fut. A teljes tesztkészlet, a build és a CI a GitHub Actionsben fut, és csak annak az eredménye számít.
- A teszt minden külső függőséget hamisít (klaszter, adatbázis-szerver, hálózat, külső szolgáltatás, modell). A tesztfuttató, a valódi Chrome és a csak ideiglenes mappát érintő helyi eszköz nem külső függőség. Effect-szolgáltatást teszt-Layer helyettesít, nem modul-mock.
- A teszt terhelés alatt is ugyanazt adja, nem függ másik teszttől, a valós órától vagy a futási sorrendtől.
- A teszt bármelyik munkakönyvtárból ugyanúgy fut: a tesztelt fájlt és a fixture-öket a tesztfájlhoz képest oldja fel (`import.meta.url`), az ideiglenes fájlokat a rendszer temp könyvtárába írja, nem a repóba, és a végén hiba esetén is törli.
- Csak akkor jelenti késznek a feladatot, ha az Acceptance minden ellenőrzése sikeres. Amit nem tudott ellenőrizni, vagy csak a GitHub Actions dönt el, azt kimondja.
- A koordinátor ellenőrzéskor megnézi, hogy a diff minden sora visszavezethető-e a feladatra.

## Azonosítók a kódban

Fájlnévbe és kódkommentbe (docstringbe, tesztkommentbe is) nem kerülhet:

- issue-azonosító (`#29`),
- döntésszám (`D-0008`),
- a session belső, ideiglenes azonosítója (kérdés-, feladat- és leletszám, pl. Q2, K1, R3, J2, „design 3.2”).

Ha komment készül, sima szavakkal mondja el, mit csinál a kód és miért. A régebbi előfordulást jelenti, de nem írja át. Ami nem komment, hanem mechanizmus vagy adat, marad (például egy tesztadat `D-0008` azonosítója). A bizonyítékok `docs/evidence/issue-<szám>/` mappája kivétel. A commit-üzenet és a PR címe viseli az issue számát.
