---
name: skill-authoring
description: >-
  A projekt skilljeinek írási szabályai: mikor kell skillt írni vagy patch-elni, a SKILL.md váza, a méret- és linkszabályok,
  a Buktatók tartalma és a kötelező linter.
  Akkor töltsd be, ha új skillt írsz a `.agents/skills/` alá, vagy egy meglévő skillt patch-elsz
  („írj skillt”, „patch-eld a skillt”, „frissítsd a SKILL.md-t”, „vedd fel a Buktatók közé”).
---
# Skill írása

## Mikor használd

- Új skill készül a `./.agents/skills/<skill-név>/SKILL.md` alá.
- Egy meglévő skill patch-et kap (user-korrekció, hiba utáni tanulság, jobb megoldás).
- Skill frontmatterét vagy segédfájljait módosítod.

Mikor írsz új skillt, és mikor patch-elsz:

| Helyzet | Teendő |
|---|---|
| Nem triviális, várhatóan ismétlődő munkafolyamat sikerült (jellemzően 5+ tool-hívás) | Új skill |
| Hiba, recovery, majd siker | Új skill vagy patch, a „Buktatók” szakaszba írt tanulsággal |
| User-korrekció, vagy jobb megoldás egy meglévő skill használata közben | A meglévő skill patch-elése |
| Egyszerű, egylépéses vagy egyszeri feladat | Semmi |

## Eljárás

```mermaid
flowchart TD
    A{"Új skill vagy patch?"} -->|új skill| B["SKILL.md a vázból"]
    A -->|patch| C["Csak a változott rész cseréje, tanulság a Buktatókba"]
    B --> D["Anthropic-szabályok és a hét kontextus-elv"]
    C --> D
    D --> E{"A folyamat elágazik, visszalép vagy emberre vár?"}
    E -->|igen| F["Mermaid ábra készül vagy frissül"]
    E -->|nem| G["skill-lint, text-lint és mermaid-lint"]
    F --> G
    G --> H{"Hibát jelez?"}
    H -->|igen| I["A jelzett pont javítása"]
    I --> G
    H -->|nem| J(["Kész"])
```

1. A SKILL.md ebből a vázból indul:

   ```markdown
   ---
   name: skill-nev
   description: Mikor használd és mit csinál. A triggerek legyenek konkrétak.
   ---
   # Skill neve

   ## Mikor használd
   ## Eljárás
   ## Buktatók
   ## Ellenőrzés
   ```

2. Az Anthropic [Skill authoring best practices](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices) útmutatója szerint:
   - A SKILL.md törzse (a frontmatter utáni rész) legfeljebb 500 sor. A részletek a `references/` alá kerülnek, a SKILL.md-ből linkelve.
   - A 100 sornál hosszabb referenciafájl tetején tartalomjegyzék áll, mert előnézetnél gyakran csak a fájl eleje kerül beolvasásra.
   - Minden segédfájlra közvetlenül a SKILL.md mutat markdown-linkkel, nem egy másik segédfájl.
   - A fontos, törékeny lépés szkript (alacsony szabadságfok), nem szöveges utasítás.
3. Írásnál és patch-nél a hét kontextus-elv szerint döntesz: [references/context-principles.md](references/context-principles.md).
4. **A skill különálló.** A SKILL.md és a segédfájljai önmagukban működnek, és más munkaterületre is átvihetők. Nem hivatkoznak a munkaterület utasításfájljára (a munkamenet elején automatikusan betöltött szabályfájlra), sem annak szakaszaira, és nem is nevezik meg: amire a skillnek szüksége van, az a skillben áll. A hivatkozás iránya mindig utasításfájl → skill, fordítva soha. A `skill-lint` `instruction-file-reference` szabálya jelzi, ha egy skill fájlja mégis megnevezi. Minden szkript, amelyet a skill futtat, a skill saját `scripts/` mappájában van, és a skill a saját mappájához képest hívja, így a skill egyetlen mappaként másolható. A `skill-lint` `outside-script-reference` szabálya jelzi, ha egy skill fájlja a mappáján kívüli szkriptet nevez meg (abszolút vagy home-útvonalon, kifelé mutató relatív útvonalon, vagy a munkaterület `.agents/` vagy `.claude/` mappájában létező fájlként). Csak POSIX útvonalakat olvas: egy backslasht tartalmazó útvonaljelöltet (például `/\.js$/`) egyáltalán nem ellenőriz. A szabály a prózát, a nyelv nélküli és a shell kódblokkot olvassa; a más nyelvű és a behúzott kódblokk egy másik rendszer példája.
5. Ha a skill olyan folyamatot vagy folyamatrészt dolgoz ki, amely elágazik, visszalép vagy emberre vár, mermaid ábrát is készítesz róla: ugyanabba a fájlba, a folyamat lépései elé. Patch-nél a lépésekkel együtt frissíted, mert az ábra és a lépések ugyanazt a folyamatot mutatják. Az egyenes lépéssor számozott lista marad, ábra nélkül.
6. Patch: csak a megváltozott részt cseréled (régi szöveg → új szöveg), nem írod újra az egészet, és a változás okát tanulságként a skill „Buktatók” szakaszába írod.
   - A „Buktatók” szakaszba csak időtlen tanulság kerül: feltétel, teendő és ok, dátum, időpont, issue-kulcs és „ki mondta” nélkül.
7. Írás vagy javítás után lefuttatod a lintert az érintett skillen (lásd Ellenőrzés).

## Buktatók

- A `description` értéke ne legyen idézőjel nélküli sima szöveg, ha `: ` (kettőspont és szóköz) van benne, például egy idézett `KULCS: "érték"`. A Claude Code engedékeny értelmezője ezt még beolvassa, de a szigorú YAML-parserek (a Codex és az agy is ezt a mappát olvassa) nem, és ott a skill elveszhet. Hosszú vagy különleges karakteres leírásnál `description: >-` blokk-szkalárt használj, a szöveget két szóközzel behúzva.
- Ezt a hibát a skill-lint `frontmatter-plain-scalar` szabálya jelzi: idézőjel nélküli, nem blokk-szkalár frontmatter-értéket, amelyben `: ` vagy ` #` van, vagy amely YAML-jelölő karakterrel kezdődik.
- **Hivatkozás a munkaterület utasításfájljára:** egy skill, amely a szabályfájl egy szakaszára mutat, más munkaterületen nem működik, és ha a szakaszt átnevezik vagy törlik, a hivatkozás csendben elavul, a skill pedig a szabály nélkül fut tovább. Ezért a szabály szövege a skillben áll, és a skill a szabályfájlt meg sem nevezi.
- **Szkript a skill mappáján kívül:** egy skill, amely a munkaterület egy szkriptjét hívja, átmásolva nem működik, mert a szkript nem megy vele. Ezért a szkript a skill `scripts/` mappájába kerül, és a skill onnan hívja.
- **`SKILL.md` nevű tesztfixture:** a Codex a skill mappáján belül is rekurzívan megkeres minden `SKILL.md`-t, és mindegyiket külön skillnek veszi, a szándékosan hibásakat is. Ezért a fixture `SKILL.fixture.md` néven áll, és a teszt egy ideiglenes másolatban nevezi át `SKILL.md`-re.
- A `mermaid-lint` 2-es kilépési kódja azt jelenti, hogy az ellenőrzés nem tudott lefutni (például az első futás kb. 180 MB-os letöltéséhez nincs hálózat). Ez nem tiszta eredmény, az ábra addig nincs ellenőrizve: elhárítod az okot, és újrafuttatod.
- **A „kísérleti” skill jelentése:** egy skill attól kísérleti, hogy csak a munkaterület saját skillmappájában él, és még nem emelték ki a cég közös skill-repójába (`mi-skill-*`). Ha másnak írsz egy ilyen skillről, ezt az okot adod meg, nem a tesztelés állapotát, és a skill fájljára a base branchen mutatsz, nem a pull requestre.

## Ellenőrzés

A három linter ennek a skillnek a mappájában van, ezért a parancsokat innen futtatod (a betöltéskor kiírt „Base directory”): [scripts/skill-lint.mjs](scripts/skill-lint.mjs), [scripts/text-lint.mjs](scripts/text-lint.mjs) és [scripts/mermaid-lint.mjs](scripts/mermaid-lint.mjs).

```bash
node scripts/skill-lint.mjs <a-skill-mappája>     # --json: gépi kimenet
```

Írás vagy patch után a szövegellenőrzőt is lefuttatod a skillen (gondolatjel-tilalom):

```bash
node scripts/text-lint.mjs <a-skill-mappája>
```

Az ábraellenőrzőt is lefuttatod a skillen (a mermaid ábrák szintaxisa; ha a skill egyik fájljában sem szerepel a mermaid szó, nem indít letöltést):

```bash
node scripts/mermaid-lint.mjs <a-skill-mappája>
```

Ha bármelyik hibát jelez (nem 0 a kilépési kód), javítsd a jelzett pontot, és futtasd újra, amíg tiszta nem lesz. A linter csak jelez, semmit nem ír át. Külső forrásból telepített skillt emiatt ne írj át.

A linterek változtatása után a tesztjeiket is lefuttatod: `node --test scripts/test/` ennek a skillnek a mappájából ([scripts/test/skill-lint.test.mjs](scripts/test/skill-lint.test.mjs), [scripts/test/text-lint.test.mjs](scripts/test/text-lint.test.mjs), [scripts/test/mermaid-lint.test.mjs](scripts/test/mermaid-lint.test.mjs)). A `scripts/test/fixtures/` tesztadat: a `skill-lint` és a `text-lint` egy mappa bejárásakor kihagyja, a `mermaid-lint` viszont ezt is ellenőrzi. A skill-lint Markdown-blokkolvasását a CommonMark referencia-implementációjából (commonmark.js 0.31.2) rögzített válaszok ellenőrzik. Az inline-olvasását (a kiemelés- és áthúzásjeleket, a kódspant nem nyitó backticket és az inline linkcélt) a micromark 4.0.3 és a GFM-áthúzás kiterjesztésének rögzített válaszai ellenőrzik; egy `~` nélküli dokumentum csak akkor kerül közéjük, ha a commonmark.js is ugyanígy olvassa. Ha az olvasás szándékosan változik, a választ a [scripts/test/support/record-markdown-blocks.mjs](scripts/test/support/record-markdown-blocks.mjs) és a [scripts/test/support/record-inline-markup.mjs](scripts/test/support/record-inline-markup.mjs) rögzíti újra egy ideiglenes mappába telepített csomagokból, és a változást át kell nézni.
