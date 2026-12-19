---
name: github-issue-workflow
description: >-
  A tulajdonos elvárásai a GitHub issue-k kezelésére, amikor ágensek issue-ról issue-ra dolgoznak: a Draft issue-k
  érintetlenül hagyása, függőségi gráf és párhuzamos indítás, natív státusz (In progress, In review, Done) a munkával
  egy lépésben, szülő és sub-issue, PR, független review, merge, lezárás bizonyítékkal, és az, hogy mikor nem nyílik
  új issue. Az API-mechanikát a github-issues-api skill adja. Akkor töltsd be, ha issue-t indítasz, vezetsz vagy
  lezársz, vagy azt kell eldönteni, mi indulhat párhuzamosan („csináltasd meg a #N-t”, „mi indítható?”, „kezeled az
  issue-kat?”, „rajzold ki a dependency graphot”, „állítsd In progressre”, „zárd le, ami kész”, „nézd át a nyitott
  issue-kat”).
---
# GitHub issue munkafolyamat

Ez a skill azt írja le, mit vár a tulajdonos egy issue kezelésétől. Hogy a státuszt, a függőséget, a sub-issue-t vagy egy mezőt melyik hívással olvasod és állítod, azt a [github-issues-api](../github-issues-api/SKILL.md) skill mondja meg: töltsd be azt is, mielőtt az issue-hoz nyúlsz.

## Mikor használd

- Egy vagy több issue végrehajtását vezeted, koordinátorként vagy magad.
- El kell dönteni, melyik issue indulhat most, és mi futhat párhuzamosan.
- A nyitott issue-kat kell átnézni, rendbe tenni vagy lezárni.
- Munka közben hiba, regresszió vagy új igény derül ki, és el kell dönteni, hová kerül.

## Eljárás

```mermaid
flowchart TD
    A["scripts/issue-board.sh OWNER/REPO"] --> B{"Van szabálysértés a problems alatt?"}
    B -->|igen| C["Javítás az advisorral: gráf, státusz vagy lezárás"]
    C --> A
    B -->|nem| D{"Üres a ready lista?"}
    D -->|igen| Z(["Várakozás a futó munkákra"])
    D -->|nem| E["Minden indítható issue indul párhuzamosan: In progress, a szülő is"]
    E --> F["Kódoló futás az issue szövege szerint"]
    F --> G["PR nyitása: In review"]
    G --> H["Friss, csak olvasó független review"]
    H --> I{"Talált hibát?"}
    I -->|igen| J["Új javító futás ugyanabban az issue-ban és PR-ben"]
    J --> H
    I -->|nem| K["Merge a tároló előírt merge-útján"]
    K --> L["Done: kritériumok bizonyítékkal bepipálva, eredménykomment"]
    L --> A
```

### 1. Áttekintés

1. Futtasd a csak olvasó áttekintést a skill mappájából: `scripts/issue-board.sh OWNER/REPO` ([scripts/issue-board.sh](scripts/issue-board.sh)). A kimenet:
   - `ready`: a nyitott, nem Draft, még nem indult issue-k, amelyeknek nincs nyitott blokkolója és nyitott sub-issue-ja. Ezek most indíthatók.
   - `problems.started_while_blocked`: elindult issue nyitott blokkolóval.
   - `problems.parent_not_started`: szülő, amelynek egy gyereke már elindult, ő maga nem.
   - `problems.parent_all_sub_issues_closed`: nyitott szülő, amelynek minden sub-issue-ja lezárult.
   - `problems.truncated`: 50-nél több blokkoló vagy sub-issue; ezeket kézzel nézed meg.
2. Minden szabálysértést ugyanabban a lépésben javítasz. Elindult, de blokkolt issue-nál az advisorral döntöd el, hogy az él hibás (a gráfot javítod) vagy az indítás (a munka leáll, a státusz visszakerül).
3. **Draft issue-t nem olvasol és nem módosítasz**, sem a címét, sem a leírását, hacsak a tulajdonos kifejezetten meg nem nevezi. A szkript a Draft issue-król csak a darabszámot adja; ha mást listázol, előbb státusz szerint szűrsz, és csak utána kérsz címet.
4. Ha a tulajdonos a gráfot kéri, a szkript kimenetéből rajzolod ki (mermaid), és melléírod, mi indítható most, és mi van még hátra.

### 2. Az issue előkészítése

1. Minden feladathoz előbb issue készül, valódi, feladatspecifikus és objektíven ellenőrizhető elfogadási kritériumokkal; a végrehajtás csak utána indul. Implementáció addig nem indul, amíg az issue szerkezete, kritériumai, a tervvel való egyezése és a helye a gráfban nincs ellenőrizve.
2. Egy levél-issue egy munkaegység: egy ágens, egy ág, egy PR, önmagában ellenőrizhető. A nagyobb munka ilyen issue-kra bomlik, és a szülő és gyerek kapcsolat a GitHubon is be van állítva.
3. A függőség él a GitHub-issue-k között (blocked by), nem csak a szövegben. A gráf körmentes, és két párhuzamosan futó issue soha nem írja ugyanazt a fájlt.
4. **Kevés issue.** Ami összetartozik, egy issue-ba kerül. Új issue csak akkor nyílik, ha a változás nem mehet ugyanabba a PR-be; előtte átnézed a nyitott issue-kat, és leírod, miért nem.
5. Ha a munkaterületnek van issue-sablonja (`.agents/templates/issue/`), az issue szakaszai azt követik.
6. Címkét csak kérésre teszel fel.

### 3. Indítás és párhuzamosság

1. Egy issue csak akkor indul, ha minden blokkolója lezárult, és az előfeltételei beolvadtak a mainbe. Nem mergelt ágra épülő előmunka nincs.
2. **A cél a párhuzamos végrehajtás.** Minden indítható issue egyszerre indul; nem vársz, ha valami biztonságosan elindulhat. Ha kétséges, hogy két issue párhuzamosan futhat-e, az advisor nézi át a gráfot.
3. Az indítással egy lépésben az issue In progress lesz, és a szülője is In progress lesz, amikor az első gyereke indul.
4. In progress csak az, amin valóban folyik munka.

### 4. Végrehajtás

1. A koordinátor nem kódol. A kódoló és a review-futás a `codex-delegate` skill szerint indul, pontosan a munkaterület előírt Codex-beállításaival. `danger-full-access` soha; az indítási módra nem kérdezel rá újra, és nem javasolsz helyette mást.
2. Az implementáció az issue szövegét követi. Ha munka közben bármi eltér (döntés, scope, bontás, blokkoló, halasztás), ugyanabban a lépésben javítod az issue-t: a Határok, az Elfogadási kritériumok és a Feladatbontás szakaszt átírod, és kommentben leírod, mi változott, miért, és ki döntötte el.
3. **Ami az issue munkája közben derül ki, abba az issue-ba tartozik.** Egy regressziót vagy hibát ugyanabban az issue-ban és PR-ben javítotok, a megoldást az advisorral egyeztetve. Új issue és kerülőút (hack) nincs.
4. Az elfogadási kritériumot soha nem gyengíted és nem írod át azért, hogy egy hibás vagy részleges megvalósítás átmenjen.
5. Egy ágensjelentés blocked és unverified pontja kommentként az issue-ba kerül.
6. Amit az advisor eldönthet (a nyitott review-kérdést is), azt nem kérdezed a tulajdonostól. A tulajdonosnak feltett kérdés előtt a korábbi transcriptekben megkeresed, nem válaszolta-e már meg.

### 5. PR, review és merge

1. A PR megnyitásával egy lépésben az issue In review lesz.
2. Minden PR független reviewt kap: friss, csak olvasó futás, nem a kódoló futás. A talált hibát új kódoló futás javítja, és az új fej új reviewt kap.
3. Merge csak a tároló saját szabályai és merge-leírása szerinti úton, a független review után. Felületi merge, kézi CLI-merge és közvetlen push a mainre nincs.
4. A merge a koordinátor felelőssége: nem vár a tulajdonosra, és egy PR nem áll órákig.

### 6. Lezárás

1. A merge után, ugyanabban a lépésben az issue Done lesz.
2. Előtte minden elfogadási kritériumot csak a bizonyítékával pipálsz be (parancs, teszt, képernyőkép), és kommentben rögzíted az elvégzett munkát, a teszteredményeket, a kritériumok teljesülését és a merge-út által előírt adatokat (tesztelt revíziók, futásazonosító, az eredő main SHA).
3. Egy issue csak akkor zárható le, ha minden kritériuma és feladata teljesült. Egy rész későbbre sorolása nem lezárás: a hátrasorolt rész nyitott munka marad a saját issue-jában.
4. A szülő akkor zárul, amikor minden sub-issue-ja lezárult és a saját kritériumai teljesülnek.
5. Lezáráskor az issue szövege és a dokumentáció azt mondja, amit a mergelt kód csinál.
6. A nyitott issue-k átnézésekor ami kész, azt bepipálod vagy lezárod; amit nem tudsz bizonyítékkal alátámasztani, az nyitva marad.

## Buktatók

- **A `gh issue list` és a `gh issue view` nem mutatja a státuszt**, így a Draft issue-t sem különíti el: cím szerinti listázással Draft-tartalmat olvasol ki. Előbb státusz szerint szűrsz (a szkript ezt teszi).
- **A Draft és a Backlog kategóriája ugyanaz** (`backlog`), ezért a Draft csak a nevével vagy a tárolónként listázott azonosítójával választható le, a kategóriával nem.
- **Párhuzamos indításnál egy függőségi él könnyen kimarad**, és egy blokkolt issue In progressbe kerül. Indítás előtt és után is futtasd a szkriptet.
- **A sikeres írási válasz nem bizonyítja a státuszt.** Írás után visszaolvasod a github-issues-api skill Ellenőrzés szakasza szerint.
- **A hátrasorolás nem lezárás.** Ha egy követelmény a végére kerül, az issue-nak csak azt a részét viszed át, és a fejlesztési feladat nyitva marad.
- **Done csak elvégzett, beolvadt munka.** Egy issue attól, hogy megterveztétek vagy megírtátok a szövegét, nem Done.
- **A szülő nyitva marad**, ha a gyerekek lezárása után senki nem nézi meg. A szkript `parent_all_sub_issues_closed` listája jelzi.

## Ellenőrzés

Minden indítás, státuszváltás, merge és lezárás után futtasd újra a szkriptet:

```bash
scripts/issue-board.sh OWNER/REPO
```

A lépés akkor kész, ha a `problems` minden listája üres, és az érintett issue státusza a github-issues-api skill visszaolvasása szerint az, aminek lennie kell.
