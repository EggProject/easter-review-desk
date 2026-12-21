# 5. A lapok sora

**Sorszám a második körben:** 17 · **Tervező modell:** fable

## Az ötlet

Sötét tinta háttéren áll a teljes logó (`logo-inverse.svg`, változatlanul), alatta egy sor kis lap halad jobbról balra egy álló arany vonal alatt. A vonaltól jobbra a lapok papírszínűek kék kerettel (még átnézésre várnak), a vonalon áthaladva kitöltött zafírkékre váltanak (át vannak nézve). A sor a jel ötletét meséli el mozgásban: bal oldalt a kitöltött zafír, jobb oldalt a papír, köztük az arany vonal. Azt mutatja, amit az app csinál: a tételek egymás után átmennek az átnézésen, és a sor sosem fogy el.

## Mi mozog

- Csak a lapok sora mozog: egyenletes sebességgel csúszik balra, ciklusonként pontosan egy lapnyi távolságot. Mivel minden lap egyforma, a ciklus végén a kép pontosan ugyanaz, mint az elején, ezért a mozgás ugrás nélkül, megállás nélkül folytatódik.
- A színváltás nem külön animáció: két egyforma, együtt mozgó sor van, a kék csak a vonaltól balra, a papírszínű csak a vonaltól jobbra látszik. Így az éppen áthaladó lap bal része már kék, a jobb része még papírszínű.
- A sor két vége elhalványul, a lapok a semmiből érkeznek, és oda távoznak.
- A logó mozdulatlan, ezért a név az első pillanattól és minden képkockán olvasható.

A sebesség állandó (lineáris), ahogy egy futószalagé. Nincs pattanás, rázkódás, forgás vagy részecske.

## Ciklushossz

2000 ezredmásodperc (egy lapnyi út: telefonon 44, asztali méretben 66 képpont). Mindkét animáció (a kék és a papírszínű sor) ugyanilyen hosszú, és pontosan együtt fut.

## Mire épít az első körből

A csúszkát töltésjelzőként használó tervekre (sonnet/3, fable/2 és az opus/2 sávja). Azokban egy fogantyú járt oda-vissza egy sávon; itt a vonal áll, és a tartalom halad át rajta, ezért nincs fordulópont, ahol a mozgás lelassulna.

## Felhasznált EggProject tokenek

- `--ep-ink-900` `#0A1230`: a háttér, a fogantyú gyűrűje és nyilai
- `--ep-paper-200` `#ECE7DA`: a szöveg, a jel jobb fele és az átnézésre váró lapok
- `--ep-blue-600` `#2E5BE0`: az átnézett lapok, a várakozó lapok kerete, a jel bal fele
- `--ep-yolk-500` `#E3B563`: az álló vonal, a jel csúszkája és a szavak közti vonal

## Fájlok és méretek

| Fájl | Méret |
| --- | --- |
| `static.html` | 7012 bájt |
| `animated.html` | 7169 bájt |

Mindkét fájl egyetlen, önálló HTML dokumentum: nincs benne JavaScript, külső betűtípus, kép vagy bármilyen hálózati kérés. A stílus minden szabálya a `#splash` elem alá tartozik, ezért a `<style>` blokk és a `<div id="splash">` változtatás nélkül átemelhető az alkalmazás `index.html` fájljába. A szöveg a logó útvonallá alakított Roboto 500 betűiből áll, ezért a rendszer betűkészletétől sem függ.

Az egyetlen animált tulajdonság a `transform` (eltolás), ezért a böngésző akkor is egyenletesen futtatja, amikor az alkalmazás kódja éppen betöltődik. Csökkentett mozgás mellett a sor áll: három kék lap, az arany vonal, három papírszínű lap.

## Ellenőrzés

Fej nélküli Chrome 160 (Playwright 1.66, `headless: true`), 360x740 és 1440x900 nézetben, kiegészítésként 320x480, 740x360 és 2560x1440 méretben is:

- nincs konzolhiba, és az egyetlen kérés maga a fájl;
- a `#splash` `position: fixed`, és pontosan kitölti a nézetet;
- minden animáció ismétlésszáma végtelen (`getComputedTiming().iterations === Infinity`), és mindegyik ugyanolyan hosszú;
- a 0. és a teljes ciklus végi képkocka képpontra azonos, és a ciklus nyolc egyenlő távolságú pontján készült képek mind különböznek egymástól, vagyis a mozgás sehol sem áll meg;
- csökkentett mozgás mellett (`prefers-reduced-motion: reduce`) egy animáció sem fut, és a kép képpontra azonos a `static.html` képével.

A képkockák a `document.getAnimations()` megállításával és a `currentTime` beállításával készültek, időzítő nélkül.
