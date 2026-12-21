# 6. Hullám a vonalból

**Sorszám a második körben:** 18 · **Tervező modell:** fable

## Az ötlet

Világos papír háttéren a jel a szóvédjegy fölött áll, úgy igazítva, hogy a jel arany csúszkája és a két szó közti arany vonal egy függőleges tengelyre essen. Ebből az arany tengelyből megállás nélkül halk fényhullám indul kifelé mindkét irányba: a betűkön zafírkék árnyalatként fut végig, a jel két felén halvány világosodásként. A márkában az arany jelzi, hol történik valami, a kék a márka hangja: itt a kék a vonalból születik, és végigjárja a nevet. Ez a legcsendesebb változat: nincs külön töltésjelző, maga a logó él.

A logó egy rajzban, az eredeti koordinátákkal áll: a jel a szóvédjegy fölé van tolva, az alakok változatlanok.

## Mi mozog

- A „Review” szón a kék hullám balra halad, a „Desk” szón jobbra, a jel kék felén balra, a papír felén jobbra. Mind a négy a közös arany tengelytől távolodik, azonos sebességgel.
- A hullám csak a betűk és a jel két felének színét árnyalja, az alakok nem mozdulnak. A betűk a hullám alatt is sötétek maradnak (tinta vagy zafír a papíron), ezért a név minden képkockán olvasható.
- Ciklusonként egy hullám indul a vonalból. Mire az előző kifut a szó végén, a következő már megszületett, így a „Review” szón mindig van mozgó hullám.

A sebesség állandó (lineáris), a hullám széle lágy átmenet. Nincs pattanás, rázkódás, forgás vagy részecske.

## Ciklushossz

3200 ezredmásodperc. Mind a négy animáció ugyanilyen hosszú, és ciklusonként pontosan egy hullámhossznyit tol el, ezért a ciklus vége ugrás nélkül folytatódik az elejében.

## Mire épít az első körből

A fable/3 („A választóvonalból”) ötletére, ahol a két szó a vonalból lépett ki, utána pedig csak a vonal átlátszósága lélegzett. Itt a vonalból folyamatosan indul valami, és a mozgás a teljes logón látszik. A jel a szóvédjegy fölött elrendezés az opus/2 és a fable/1 tervből ismerős.

## Felhasznált EggProject tokenek

- `--ep-paper-50` `#FBF9F4`: a háttér, és 30%-os erősséggel a jelen átfutó világosodás
- `--ep-ink-900` `#0A1230`: a szöveg, a fogantyú gyűrűje és nyilai
- `--ep-blue-600` `#2E5BE0`: a betűkön átfutó hullám (világos témában ez a `--ep-second` és a `--ep-flourish`), a jel bal fele és a jobb fél kerete
- `--ep-paper-200` `#ECE7DA`: a jel jobb fele
- `--ep-yolk-500` `#E3B563`: a jel csúszkája és a szavak közti vonal, vagyis a közös tengely

## Fájlok és méretek

| Fájl | Méret |
| --- | --- |
| `static.html` | 6159 bájt |
| `animated.html` | 7440 bájt |

Mindkét fájl egyetlen, önálló HTML dokumentum: nincs benne JavaScript, külső betűtípus, kép vagy bármilyen hálózati kérés. A stílus minden szabálya a `#splash` elem alá tartozik, ezért a `<style>` blokk és a `<div id="splash">` változtatás nélkül átemelhető az alkalmazás `index.html` fájljába. A szöveg a logó útvonallá alakított Roboto 500 betűiből áll, ezért a rendszer betűkészletétől sem függ.

Az egyetlen animált tulajdonság a `transform` (eltolás): négy színátmenetes sáv csúszik a betűk és a jel két felének alakjára vágva. Csökkentett mozgás mellett a sávok nem látszanak, a logó az eredeti színeiben áll.

## Ellenőrzés

Fej nélküli Chrome 160 (Playwright 1.66, `headless: true`), 360x740 és 1440x900 nézetben, kiegészítésként 320x480, 740x360 és 2560x1440 méretben is:

- nincs konzolhiba, és az egyetlen kérés maga a fájl;
- a `#splash` `position: fixed`, és pontosan kitölti a nézetet;
- minden animáció ismétlésszáma végtelen (`getComputedTiming().iterations === Infinity`), és mindegyik ugyanolyan hosszú;
- a 0. és a teljes ciklus végi képkocka képpontra azonos, és a ciklus nyolc egyenlő távolságú pontján készült képek mind különböznek egymástól, vagyis a mozgás sehol sem áll meg;
- csökkentett mozgás mellett (`prefers-reduced-motion: reduce`) egy animáció sem fut, és a kép képpontra azonos a `static.html` képével.

A hullám színátmenetét a böngésző lebegőpontos számokkal számolja, ezért a ciklus utolsó ezredmásodpercében készült kép a 0. képkockától színcsatornánként legfeljebb 2 egységgel (a 255-ből) tér el. Ez szemmel nem látható.

A képkockák a `document.getAnimations()` megállításával és a `currentTime` beállításával készültek, időzítő nélkül.
