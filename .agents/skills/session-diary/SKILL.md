---
name: session-diary
description: >-
  Egy Claude Code session naplójának megírása a session transcriptjéből és a subagentjei jelentéseiből: egy tesztelt
  szkript kivonatolja az idővonalat, a kérdés-válasz egységeket és a subagent-jelentéseket, két különböző modell
  párhuzamosan megírja a naplót, a fő session összefésüli és ellenőrzi, majd a memóriába tölti fel. Akkor használd, ha
  a felhasználó session-naplót kér, vagy egy session végén a naplót felajánlod („készíts session naplót”, „session
  napló”, „írd meg a naplót”, „töltsd fel a memóriába a naplót”).
---
# Session-napló

## Mikor használd

- A felhasználó naplót kér a sessionről, vagy egy hosszú session egy későbbi részéről.
- Egy session végén felajánlod a naplót, és a felhasználó igent mond.

A kész napló egyetlen tartós helye a memória. A munkafájlok egy ideiglenes mappában készülnek, és a feltöltés után
törlődnek. A napló nem tartalmaz nyitott pontot: nincs „Nyitott pontok” szakasz, és nem zárod le úgy, hogy benne
nyitott pont maradjon.

## Eljárás

```mermaid
flowchart TD
    A["Transcript megkeresése"] --> B["Kivonatolás: extract.mjs"]
    B -->|1-es vagy 2-es kód| BF(["Megállsz, a hibát megmondod"])
    B --> C["commits.txt a session merge-eiből"]
    C --> D["Két író párhuzamosan, két modell"]
    D -->|egy író jelentés nélkül állt meg| DF["Friss futás ugyanazzal a briefdel"]
    DF --> D
    D --> E["Összefésülés, tények a fájlokhoz mérve"]
    E --> F["check"]
    F -->|találat| G["Javítás"]
    G --> F
    F -->|0 találat| H["Feltöltés a memóriába"]
    H --> I["Az ideiglenes mappa törlése"]
    I --> J(["A napló összefoglalója a felhasználónak"])
```

A skill szkriptje a [scripts/extract.mjs](scripts/extract.mjs). A `SKILL_DIR` ennek a skillnek a mappája (a
betöltéskor kiírt „Base directory”). A parancsok nem osztoznak a shell
állapotán, ezért a `SKILL_DIR` minden hívásban, idézőjelben kap értéket.

1. **A transcript:** a session transcriptje a `~/.claude/projects/` alatt van, a session munkakönyvtárának nevével
   (minden nem alfanumerikus jel `-`), a fájlneve a session azonosítója: `find ~/.claude/projects -maxdepth 2 -name
   '<session-azonosító>.jsonl'`. A subagentjei mellette, a `<session-azonosító>/subagents/` mappában vannak, a szkript
   onnan olvassa őket.
2. **Kivonatolás:** egy új, üres ideiglenes mappába (`mktemp -d`, a munkaterület temp mappájában, ha van ilyen):

   ```bash
   SKILL_DIR="<ennek a skillnek a mappája>"
   node "$SKILL_DIR/scripts/extract.mjs" --transcript "<a transcript>" --out "<az üres mappa>"
   ```

   Egy hosszú session későbbi részéhez, amelynek az elejéről már van napló, a `--since "<ISO időpont>"` csak az
   azóta történteket tartja meg. A szkript három fájlt ír, minden időt Europe/Budapest szerint:
   - `timeline.txt`: a felhasználó üzenetei (a futás közben begépeltek is), az asszisztens üzenetei 1500 karakterig,
     a kérdések az opcióikkal és a válaszukkal (elutasított kérdésnél REJECTED jelöléssel, a felhasználó szavaival,
     szintén 1500 karakterig vágva), és minden subagent indítása, időrendben,
   - `qa.txt`: csak a kérdés-válasz egységek,
   - `subagent-reports.txt`: minden subagent briefjének első sora (fork subagentnél a fork-boilerplate utáni első
     nem üres sor, a direktíva) és a végső jelentése 4000 karakterig. A jelentés a subagent utolsó
     SubagentHandback-üzenete, ennek hiányában vagy üresen az utolsó asszisztens-szövege.

   A stdout a darabszámokat és az első és utolsó időpontot írja ki. A skill-betöltések és a hookok szövege, a perjeles
   parancsok és a megszakítás-jelek nem kerülnek be. A 2-es kód a hívásod hibája, az 1-es egy forrás hibája (hiányzó
   fájl, nem üres mappa, vagy egy user-üzenet sincs a transcriptben, ami formátumváltozásra utal): megállsz, és
   megmondod a felhasználónak.
3. **Commitok:** a session minden mergelt pull requestjére a merge-commitból a mappába írod a commitjait:
   `git -C <repó> log --reverse --format='%h %ad %s' --date=format-local:'%Y-%m-%d %H:%M' <merge>^1..<merge>^2`,
   utána egy sor a merge-commit hash-ével és a PR számával. A `commits.txt` a mappába kerül. Ha a session nem
   mergelt semmit, a fájl egy erről szóló sor.
4. **Két író:** a [references/writer-brief.md](references/writer-brief.md) briefjét kitöltöd (a mappa útvonala, a
   session ideje helyi időben, egy bekezdés a session céljáról, a felhasználó döntései a naplóról), és a mappába
   mented `brief.txt` néven. Két subagent írja meg a naplót párhuzamosan, két különböző modellel, ha elérhető, két
   különböző gyártóéval. Mindkettő csak olvas, és a naplót a végső üzenetében adja vissza. Ha egy író jelentés nélkül
   áll meg, friss futást indítasz ugyanazzal a briefdel, nem az előzőt folytatod.
5. **Összefésülés:** a két változatból egy napló lesz. A teljesebbet veszed alapnak, és a másikból átveszed, ami
   hiányzik belőle. Minden állítást, amely a kettőben eltér, és minden commit-hash-t és számot a mappa fájljaihoz
   mérsz, és ami a fájlokkal ütközik, kijavítod. Az írók `blocked` listája a források korlátait írja le: ami ebből a
   saját, ellenőrzött tudásodból eldönthető, azt a naplóba írod, a többi nem kerül bele, mert a napló nem tartalmaz
   nyitott pontot. A mappába `diary.md` néven mented.
6. **Ellenőrzés:**

   ```bash
   SKILL_DIR="<ennek a skillnek a mappája>"
   node "$SKILL_DIR/scripts/extract.mjs" check "<a mappa>/diary.md"
   ```

   Minden gondolatjel, nagykötőjel, dupla kötőjel és pontosvessző egy-egy sor a sorszámával, a kilépési kód 1. A
   soron belüli kód és a kódblokkok nem számítanak bele, a dupla kötőjel szóhoz tapadva is találat. Javítod, és
   újrafuttatod, amíg 0 találat nem lesz. Ha a munkaterületnek van saját szöveg- vagy ábraellenőrzője, azzal is
   ellenőrzöd.
7. **Feltöltés:** a napló teljes szövegét a memória dokumentum-feltöltő eszközével töltöd fel, `Session-napló
   <első nap> és <utolsó nap> között: <a téma>` címmel. Egy hosszú session későbbi része a címben a rész sorszámát is
   viseli.
8. **Takarítás és jelentés:** az ideiglenes mappát a pontos útvonalával törlöd. Ha a munkakönyvtárad benne van, előbb
   kilépsz belőle. A felhasználónak megmondod a napló címét, a szakaszait, hogy mit javítottál az összefésüléskor, és
   minden saját hibát, amely a naplóba került.

## Buktatók

- **Skill-betöltés mint user-üzenet:** a betöltött skill szövege és a hookok kontextusa user-sorként áll a
  transcriptben, a felhasználó saját üzenete viszont emberi eredetet (`origin`) visel. Egy szűrő, amely csak a sor
  típusát nézi, a skill-szövegeket a felhasználó üzeneteiként adja az íróknak. Ezért a szkript csak az emberi eredetű
  sort veszi user-üzenetnek, és egy user-üzenet nélküli transcriptnél hibával áll le.
- **Összeg emlékezetből:** egy darabszám vagy összeg, amelyet a briefbe vagy a naplóba emlékezetből írsz, eltérhet a
  forrástól. Ezért minden számot a mappa fájljaiból veszel, és az összegeket onnan számolod.
- **Egy író, egy szemszög:** egy író egy hosszú idővonalból kihagy köröket vagy egy döntést rossz időponthoz köt.
  Ezért két író dolgozik két modellen, és az eltéréseket a fájlokhoz méred.
- **Hosszú idővonal:** egy több napos session idővonala száz kilobájt fölött van, egy olvasással nem fér be. Ezért a
  brief kimondja, hogy az író részenként olvassa végig.
- **Belépési pont a linken át:** a harness a skillt egy mappalinken át tölti be, ezért a szkript a hívott és a saját
  útvonalát csak a link feloldása után veti össze. Ha az összevetés a nyers útvonalakat nézi, a szkript a linken át
  hívva hiba nélkül, 0-s kóddal kilép, és egy fájlt sem ír, a tesztek és a review pedig ezt nem látják, ha a valódi
  útvonalat hívják. Ezért egy teszt a szkriptet egy linkelt mappán át futtatja.

## Ellenőrzés

- A `check` 0 találatot ad a végső naplóra, és a napló nem tartalmaz nyitott pontot.
- A feltöltés sikeres volt, és az ideiglenes mappa már nincs meg.
- A [scripts/](scripts/) változtatása után a tesztek átmennek: `node --test scripts/test/` a skill mappájából
  ([scripts/test/extract.test.mjs](scripts/test/extract.test.mjs)).
