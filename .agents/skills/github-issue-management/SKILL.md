---
name: github-issue-management
description: >-
  GitHub issue-k kezelése egy repóban, ahol ágensek dolgoznak, a Draft státusszal mint kapuval. A munkát a
  user kérése indítja: az ágens magától csak Backlog vagy Todo státuszú, senkihez nem rendelt issue-n kezd
  dolgozni, Draft issue-n soha. Az issue útja Drafttól merge-ig, elakadásnál needs-human labellel. Szkript adja
  a napi parancsokat (ready, draft, needs-human, answered, queue, free, list, waiting), a beállítás
  telepítését és ellenőrzését, és a meglévő nyitott issue-k Projectbe tételét (add-existing). Paraméterrel
  is indul: /github-issue-management <parancs> [kapcsolók].
  Akkor töltődik be, ha issue-t kell írni, felvenni, listázni, lezárni, vagy a repó issue-beállítását
  telepíteni vagy ellenőrizni („állítsd Backlogra”, „mit vehet fel az ágens?”, „mi vár rám?”,
  „írd meg Draftként”, „állítsd be a labeleket és a Projectet”, „tedd a meglévő issue-kat a Projectbe”,
  „agent queue”, „set up issues for agents”).
---
# GitHub issue-kezelés

## Mikor használd

- Új issue-t kell írni (emberként vagy ágensként), és Draftként kell indulnia.
- Egy Draft issue kész, ágensnek kell átadni, vagy egy issue-t vissza kell tenni Draftba.
- A user munkát kér az ágenstől: az ágens a felvehető issue-kon dolgozik (bármelyik milestone-ból), párhuzamosan vagy egyesével.
- Az ágensnek át kell látnia a repó összes nyitott issue-ját, és azt, hogy egy `needs-human` issue-ra jött-e már válasz.
- Egy ágens elakadt, emberi döntés kell, vagy az ember válaszolt.
- Egy issue PR-rel, reviewval és merge-dzsel lezárul, Not planned vagy Duplicate okkal zárul, vagy egy milestone véget ér.
- Egy repóban most kell felállítani vagy ellenőrizni a labeleket, az első milestone-t, a Projectet és a nézeteit, vagy a meglévő nyitott issue-kat a Projectbe kell tenni.

## Indítás paraméterekkel

Indítás: `/github-issue-management <parancs> [kapcsolók]`, például `/github-issue-management install --repo OWNER/REPO --project-owner OWNER --area api,web --milestone-description 'Egy mondat.'`. A bemenet: $ARGUMENTS

Az ágens ezt a szöveget változatlanul a `node scripts/github-issue-management.mjs` után írja, és a skill mappájából futtatja. A kapcsolókat a szkript olvassa. Ha a bemenet üres, a helyőrző szó szerint maradt, vagy a bemenet nem a szkript egy parancsával kezdődik (például „tedd be a meglévő issue-kat”), az ágens a user üzenetéből és a bemenetből állítja össze a parancsot és a kapcsolókat, vagy rákérdez. Az író parancsok `--apply` szabálya itt is áll (lásd Eljárás). Az install előtti kérdés is áll (lásd Beállítás és ellenőrzés): ha a bemenet `install`, és nincs benne `--add-existing`, az ágens a futtatás előtt megkérdezi a usert, és ha kéri, a kapcsolót a bemenethez teszi.

## Mi hol van

Minden adatnak egy helye van. Az issue hordoz mindent, a Project csak megmutatja ezeket együtt.

| Hely | Mire válaszol | Értékek |
|---|---|---|
| Típus | milyen munka | Bug (valami hibás), Feature (új képesség), Task (minden más munka) |
| Natív státusz | hol tart, és felveheti-e már ágens | Draft, Backlog, Todo, In progress, In review, Done; lezárva még Not planned és Duplicate |
| Label | elakadt-e, és a repó melyik részét érinti | `needs-human`, 2-4 `area/<név>` |
| Milestone | melyik kiadásba kerül | `v<szám>.<szám>`, például `v0.1`, `v0.2` |
| Mezők | prioritás és méret | Priority, Effort (beépített issue-mezők) |
| Project | semmi új adat, csak megjelenítés | egy Project, három nézet: Board, Agent-ready, Rád vár |

**A kapu a Draft státusz.** A Draft issue még nincs kész: ágens magától nem kezd bele. A user kérésére az ágens Draft issue-t is megír, elolvas és módosít. Ágens magától csak olyan issue-n kezd dolgozni, amely Backlog vagy Todo státuszú, nincs hozzá ember rendelve, és nincs rajta `needs-human` label: ez a `queue` köre minden milestone-ból. Az Agent-ready nézet a Projectbe került Backlog és Todo issue-kat mutatja, a `needs-human` labelűekkel együtt. A munkát a user kérése indítja. Az ágens ugyanazzal a GitHub-fiókkal dolgozik, mint a user, ezért az issue-hoz senkit nem rendel; In progressre a draft PR lépteti. Minden lépést, amelyet ember tesz, az ágens is megtehet a user kérésére.

A részletes szabályok (a Draft mikor és mire, ki mit állít, mi nem label, milestone): [references/rules.md](references/rules.md).

## Eljárás

Minden szkriptparancsot a skill mappájából futtatsz: [scripts/github-issue-management.mjs](scripts/github-issue-management.mjs). Az író parancsok `--apply` nélkül csak kiírják a `gh` parancsot (`terv:` sor). A napi parancsok részletei, kimenetei és nyers `gh` megfelelői: [references/manage.md](references/manage.md).

```mermaid
flowchart TD
    A["Issue megírása Draftként"] --> B{"Benne van a cél, a kész állapot és az ellenőrzés módja?"}
    B -->|nem| C["Draft marad, ágens magától nem kezd bele"]
    C --> B
    B -->|igen| D["ready: a státusz Backlog"]
    D --> E{"Embernek kell elvégeznie?"}
    E -->|igen| F(["Ember hozzárendelve: Todo, ágens nem veszi fel"])
    E -->|nem| G["A user kérésére az ágens a queue köréből veszi fel"]
    G --> Q{"free: Backlog vagy Todo, senkihez nem rendelt, nincs needs-human, nincs nyitott PR-je?"}
    Q -->|nem, kihagyja| G
    Q -->|igen| H["Rögtön branch és draft PR, a leírásban Closes #N: In progress"]
    H --> I{"Elakadt az ágens?"}
    I -->|igen| J["Számozott kérdések a PR-ben, PR nélkül az issue-ban, utána needs-human"]
    J --> K["list vagy waiting: ember ugyanott válaszol, answered"]
    K --> H
    I -->|nem| L["gh pr ready: In review"]
    L --> M{"Review: elfogadva?"}
    M -->|nem, változás kell| H
    M -->|igen| N["Merge: az issue lezárul, Done"]
    N --> O{"Van még nyitott issue a milestone-ban?"}
    O -->|igen| G
    O -->|nem| P(["Milestone lezárása"])
```

1. **Megírás Draftként.** Ember a felületen írja meg, és létrehozáskor a Draftot választja. Ágens (a user kérésére, vagy amikor munka közben új issue kell) REST-en hozza létre, `status=Draft` mezővel, és visszaolvassa:

   ```bash
   gh api repos/OWNER/REPO/issues -f title='Az issue címe' -F body=@leiras.md -f type=Task -f status=Draft --jq .number
   gh api repos/OWNER/REPO/issues/N --jq .status.id
   ```

   A Draftot a státusz `id`-je ismeri fel, ez mindig `0`, mert a kategóriája (`backlog`) ugyanaz, mint a Backlogé, a neve pedig átnevezhető. Ha a visszaolvasás nem `0`, az ágens nem veszi fel az issue-t, mert Backlogként rögtön felvehető lenne, és jelzi a usernek: jog híján a szerver a `status` mezőt figyelmen kívül hagyja, és az issue `Backlog` lesz (triage vagy push jog kell), issue-státusz nélküli repóban pedig a mező hatástalan. Ha a jog megvan, a user kérésére `draft` paranccsal visszaállítja. A típus neve `Bug`, `Feature` vagy `Task`; push jog nélkül a szerver csendben eldobja. Nagy munkát sub-issue-kra bontasz: [references/manage.md](references/manage.md#sub-issue-k).

2. **Rendezés.** Aki az új issue-kat rendezi, megadja a típust, a milestone-t és az `area/` labelt:

   ```bash
   gh issue edit N --repo OWNER/REPO --type Feature --milestone v0.2 --add-label area/evals
   ```

3. **A kapu: Draftból Backlogra.** Amikor a cél, a kész állapot és az ellenőrzés módja is benne van, ember Backlogra állítja, vagy az ágens a user kérésére. A szkript csak Draft issue-t állít át, és írás után visszaolvassa:

   ```bash
   node scripts/github-issue-management.mjs ready --repo OWNER/REPO N --apply
   ```

   Ha az issue mégsem kész, vissza Draftba: `node scripts/github-issue-management.mjs draft --repo OWNER/REPO N --apply`. Ha a munkát embernek kell elvégeznie, az ember magát rendeli hozzá az issue-hoz (`gh issue edit N --repo OWNER/REPO --add-assignee @me`); a GitHub ekkor Todo státuszra lépteti, és ágens nem veszi fel.

4. **Munka felvétele.** A munkát a user kérése indítja. Az ágens listázza a felvehető issue-kat minden milestone-ból (Backlog vagy Todo, senkihez nem rendelve, `needs-human` label nélkül, szám szerint; az Agent-ready nézet a Projectbe került Backlog és Todo issue-kat mutatja, a `needs-human` labelűekkel együtt), és ebből a körből dolgozik. A repó összes nyitott issue-ját (minden milestone, Draft is) a `list` mutatja, soronként egy issue-t:

   ```bash
   node scripts/github-issue-management.mjs queue --repo OWNER/REPO
   node scripts/github-issue-management.mjs list --repo OWNER/REPO
   ```

   A `queue`-hoz legalább 2.79.0-s `gh` kell, a szkript ezt nem ellenőrzi. A dokumentáció a `status:` minősítőt nem köti az advanced searchhöz, de a skill keresései advanced searchcsel futnak, és a `gh issue list --search` ettől a verziótól keres így; a régi keresésben nincs ellenőrizve. Az issue-t a draft PR lépteti In progress státuszra (5. lépés), és onnantól kikerül a `queue` listájából. Alapból a felvehető issue-kon egyszerre, párhuzamosan dolgozik; ha a user egyesével kéri, sorban halad (szám szerint), és a következőt csak az előző lezárása után kezdi el.

5. **Branch és draft PR, rögtön a felvétel után.** Előbb csak olvasva újra megnézi, szabad-e még az issue, mert a `queue` óta változhatott: nyitott, Backlog vagy Todo státuszú, senkihez nincs rendelve, nincs rajta `needs-human` label, és nincs kapcsolódó nyitott PR-je. A PR-t azért is nézi, mert a draft PR nem mindig lépteti In progressre az issue-t: csak az issue repójában vagy publikus repóban lévő PR vált, és csak ha a PR nyitója választhat státuszt az issue-nak. Ha a `free` 1-gyel lép ki, kiírja az okát (például egy másik session már felvette), és az ágens kihagyja az issue-t. A nyers hívások: [references/manage.md](references/manage.md#szabad-e-még-az-issue-free).

   ```bash
   node scripts/github-issue-management.mjs free --repo OWNER/REPO N
   ```

   Ha szabad, azonnal nyitja a draft PR-t, és ha még nincs mit commitolni, egy üres committal: az issue csak a draft PR-rel lép In progressre, és kerül ki a `queue` köréből, addig egy másik session is felveheti. A PR leírásában `Closes #N` áll, és a `--base` a repóból kiolvasott alapértelmezett branch: `--base` nélkül a `gh pr create` a branch `gh-merge-base` beállítását használja, ha van, és az más branch is lehet. Más branchre menő PR-nél a GitHub a `Closes #N`-t figyelmen kívül hagyja: nincs kapcsolat, státuszváltás és lezárás.

   ```bash
   gh repo view OWNER/REPO --json defaultBranchRef --jq .defaultBranchRef.name
   git switch -c BRANCH_NÉV
   git commit --allow-empty -m 'A munka indítása: #N'
   git push -u origin HEAD
   gh pr create --repo OWNER/REPO --draft --base ALAP_BRANCH --title 'A PR címe' --body-file pr.md
   ```

6. **Elakadás.** Ha az ágensnek emberi döntés kell, előbb a kérdéseit írja meg számozva a PR-be, vagy ha még nincs PR, az issue-ba, és csak utána teszi fel a `needs-human` labelt. Az issue megjelenik a Rád vár nézetben.

   ```bash
   gh pr comment PR --repo OWNER/REPO --body-file kerdesek.md
   gh issue comment N --repo OWNER/REPO --body-file kerdesek.md
   node scripts/github-issue-management.mjs needs-human --repo OWNER/REPO N --apply
   ```

   A label után írt minden nem-bot komment válasz ([references/manage.md](references/manage.md#minden-nyitott-issue-list)), ezért amíg a `needs-human` rajta van, az ágens nem ír sem az issue-ba, sem a kapcsolódó PR-be. Ha újabb kérdése van, előbb `answered`, aztán megírja a kérdést, végül újra `needs-human`: a már fent lévő label újbóli felrakása nem ad új `labeled` eseményt. A `list` kiírja, jött-e válasz a label óta. Az ember ugyanott válaszol, és leveszi a labelt, vagy a user kérésére az ágens; az ágens csak ezután folytatja:

   ```bash
   node scripts/github-issue-management.mjs waiting --repo OWNER/REPO
   node scripts/github-issue-management.mjs answered --repo OWNER/REPO N --apply
   ```

7. **Reviewra kész.** Az ágens reviewra késznek jelöli a PR-t; a GitHub In review státuszra lépteti az issue-t.

   ```bash
   gh pr ready PR --repo OWNER/REPO
   ```

8. **Review és merge.** Ember reviewzik és mergel, vagy az ágens a user kérésére. Ha változás kell, az ágens ugyanabban a PR-ben folytatja (5. lépés). A merge lezárja az issue-t, a státusza Done.

   ```bash
   gh pr review PR --repo OWNER/REPO --request-changes --body-file review.md
   gh pr review PR --repo OWNER/REPO --approve
   gh pr merge PR --repo OWNER/REPO --squash
   ```

9. **Milestone vége.** Ha a milestone-ban nincs több nyitott issue, lezárod. Több milestone is futhat egyszerre. A lezárás parancsai, és az új milestone egy mondatos leírással arról, mit tud majd a kiadás: [references/manage.md](references/manage.md#új-milestone).

**Lezárás más okkal, bármelyik lépésből.** Ember zárja le, vagy az ágens a user kérésére. Ha a munka mégsem kell, az issue Not planned státusszal zárul; ha egy másik issue ugyanazt kéri, Duplicate státusszal, és a `duplicate_issue_id` az eredeti issue azonosítója (`id`, nem a száma). A válasz `--jq .status.name` értéke mutatja, sikerült-e:

```bash
gh api -X PATCH repos/OWNER/REPO/issues/N -f 'status=Not planned' --jq .status.name
gh api repos/OWNER/REPO/issues/EREDETI_SZÁM --jq .id
gh api -X PATCH repos/OWNER/REPO/issues/N -f status=Duplicate -F duplicate_issue_id=ID --jq .status.name
```

A részletek: [references/manage.md](references/manage.md#lezárás-not-planned-vagy-duplicate-okkal).

### Beállítás és ellenőrzés

Egy repóban egyszer kell telepíteni a labeleket, az első milestone-t, a Projectet a hat Status opcióval és a három nézetet, utána a kézi webes lépéseket. Az Auto-add workflow a már meglévő issue-kat nem veszi fel, ezért a Board addig üres, amíg issue nem jön létre vagy nem változik. A beállítások, a pontos parancsok és a kézi lépések: [references/install.md](references/install.md).

```bash
node scripts/github-issue-management.mjs install --repo OWNER/REPO --project-owner OWNER --area evals,prompts --milestone-description 'Egy mondat arról, mit tud majd a kiadás.'
```

Az install előtt az ágens megkérdezi a usert, hogy a repó minden nyitott issue-ja (a Draftok is, a lezártak nem) bekerüljön-e a Projectbe. Ha igen, a parancs `--add-existing` kapcsolót is kap, és az install a nézetek után, a kézi lépések előtt beteszi őket. Nézd át a `terv:` sorokat (köztük az issue-k hozzáadását), aztán ugyanazt futtatod `--apply` kapcsolóval. Később, vagy egy már meglévő Projectnél ugyanezt az `add-existing` parancs végzi, és ami már a Projectben van, azt kihagyja ([references/manage.md](references/manage.md#meglévő-issue-k-a-projectbe-add-existing)):

```bash
node scripts/github-issue-management.mjs add-existing --repo OWNER/REPO --project-owner OWNER --project N
```

Minden ellenőrzés és a mögötte álló olvasó parancs: [references/verify.md](references/verify.md).

Az állítások forrása URL-lel és dátummal: [references/sources.md](references/sources.md).

## Buktatók

## Ellenőrzés

```bash
node scripts/github-issue-management.mjs verify --repo OWNER/REPO --project-owner OWNER --project N
```

Akkor kész, ha egyetlen `hiba:` sor sincs és a kilépési kód 0; egy `figyelmeztetés:` sor után a jelzett listát kézzel nézed át. A `kézi ellenőrzés kell:` sorokat ember nézi meg a webes felületen, vagy az ágens a user kérésére. A szkript tesztjei a skill mappájából, hamis `gh`-val: `node --test scripts/test/` ([scripts/test/github-issue-management.test.mjs](scripts/test/github-issue-management.test.mjs)).
