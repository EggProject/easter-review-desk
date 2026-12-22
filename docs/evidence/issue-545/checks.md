# Theme and mode evidence for #545

## Sidebar

Each crop contains the bottom 490 device pixels of the 512-pixel sidebar. The [full screenshots](../../../packages/test-kit/goldens/theme-screens/) are the inputs to the zero-tolerance Chrome comparisons.

| Theme | Mode | Sidebar | Open menu | Changed pixels in existing screens |
| --- | --- | --- | --- | --- |
| EggProject | Dark | [Controls](eggproject-dark-controls.png) | [Selector](eggproject-dark-selector.png) | [39 differences](eggproject-dark-differences.png) |
| EggProject | Light | [Controls](eggproject-light-controls.png) | [Selector](eggproject-light-selector.png) | [39 differences](eggproject-light-differences.png) |
| Klasszikus | Dark | [Controls](klasszikus-dark-controls.png) | [Selector](klasszikus-dark-selector.png) | [39 differences](klasszikus-dark-differences.png) |
| Klasszikus | Light | [Controls](klasszikus-light-controls.png) | [Selector](klasszikus-light-selector.png) | [39 differences](klasszikus-light-differences.png) |

The comparison reads the complete RGBA buffers of each existing screen at [v0.59.0](https://github.com/EggProject/easter-review-desk/tree/9a1736794d154811dd2ae9248bb8beff0c66fce8/packages/test-kit/goldens/theme-screens) and at [the new baseline](https://github.com/EggProject/easter-review-desk/tree/abab2503173fce7f18d171bdc3267c519c53c9c8/packages/test-kit/goldens/theme-screens). The dimensions match. All changes in the 156 modified files fall in the first 514 columns, between 448 and 249 pixels from the bottom inclusive. The other existing files are byte-identical.

Each difference sheet shows the changed region at native resolution. White means at least one channel changed. Every tile is 514 × 200 with a one-pixel gap. Read each row from left to right. The names omit the PNG extension.

| Left | Middle | Right |
| --- | --- | --- |
| `bekuldesek-hozzarendeles` | `bekuldesek` | `billentyusugo` |
| `decision-stacked` | `dontes-reszlet` | `dontesek` |
| `elhagyas` | `figyelmeztetes` | `hibaertesites` |
| `html-decision-stacked` | `html-ket-allapot` | `html-nem-elerheto` |
| `html-valtozatok` | `html` | `jeloles-html-kep` |
| `jeloles-html` | `jeloles-sorozat` | `jeloles-szin` |
| `jeloles-szoveg` | `jeloles-valtozat` | `keppar-huzo` |
| `keppar-kulonbseg` | `keppar` | `kereso` |
| `keret-media` | `keret-meta` | `keret-sajat` |
| `keret-ures` | `kulcskezeles` | `nem-talalhato` |
| `parancspaletta` | `sorozat-atnezett` | `sorozat-rendben-kerdes` |
| `sorozat` | `szoveg` | `valtozatok-nagyitas` |
| `valtozatok` | `varakozok` | `video` |

The four `temavalaszto.png` screenshots introduce a new state. They have no predecessor in v0.59.0. The [selector test](../../../packages/test-kit/browser/theme-screens/screens.spec.ts) checks the selected option and the full list, then compares the whole page. Comparing this new state separately with the closed queue also changes two to four edge pixels on the queue divider at x = 1506–1507 and y = 932 or 979. The difference is one level per affected colour channel. The screenshots retain these pixels. No tolerance or mask was added.

## Startup and synchronization

The [startup tests](../../../packages/test-kit/browser/auth-flows/preferences-startup.spec.ts) hold the main module or the preferences response and observe when the theme becomes visible. They verify the cached choice before the main script, the authoritative server choice before the splash leaves and both system settings.

[Cached Klasszikus](web-cached-klasszikus-dark.png) · [Server EggProject](web-server-eggproject-dark.png) · [System light](web-system-light.png) · [System dark](web-system-dark.png)

The [extension tests](../../../packages/test-kit/browser/extension-flows/preferences.spec.ts) follow the connected account from the open panel and the settings tab. They also cover key replacement and an interrupted event stream.

| Connection | Panel | Settings |
| --- | --- | --- |
| Disconnected | [Dark default](extension-panel-disconnected.png) | [Dark default](extension-options-disconnected.png) |
| Klasszikus dark | [Connected](extension-panel-klasszikus-dark.png) | [Connected](extension-options-klasszikus-dark.png) |
| EggProject light | [Live change](extension-panel-eggproject-light.png) | [Live change](extension-options-eggproject-light.png) |
| Reopened | [Cached before the main script](extension-panel-reopened.png) | — |
