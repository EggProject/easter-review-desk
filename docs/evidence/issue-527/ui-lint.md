# Felületi szövegek a nyelvváltás bevezetése előtt

A [v0.60.0](https://github.com/EggProject/easter-review-desk/tree/83ce5396b89fafc83a632b37e96a9a5ddc5c972a) 235 éles TypeScript- és TSX-fájljára két, egymástól független ellenőrzés futott. A számok között van átfedés. Mindkét eszköz jelez technikai értékeket is, például a bővítményben a `mark` ikontípust.

| Forrás | Fájl | ESLint által jelzett fájl | ESLint-jelzés | CLI által jelzett fájl | CLI-jelzés |
| --- | ---: | ---: | ---: | ---: | ---: |
| Webapp | 199 | 152 | 1199 | 114 | 942 |
| Bővítmény | 36 | 20 | 113 | 4 | 74 |
| Összesen | 235 | 172 | 1312 | 118 | 1016 |

## Mérési feltételek

- A Gitben követett `apps/web/src` és `apps/extension/src` teljes `.ts` és `.tsx` állománya szerepel a mintában, a `.test.ts` és `.test.tsx` végű fájlok kivételével. A közös shadcn komponenseket is ellenőriztem. Mind a 235 fájlról érkezett ESLint-eredmény, 57-ben egyik eszköz sem jelzett.
- Az [ESLint 10.17.0](https://eslint.org/docs/latest/integrate/nodejs-api) önálló konfigurációt kapott. A [typescript-eslint 8.75.0](https://typescript-eslint.io/packages/parser/) a munkatér TypeScript 6.0.3 verziójával és a `projectService` bekapcsolásával futott. Az [eslint-plugin-i18next 6.1.5](https://github.com/edvardchen/eslint-plugin-i18next/blob/main/docs/rules/no-literal-string.md) szabályának beállításai `mode: "all"`, `should-validate-template: true`, üres `words.exclude` és `object-properties.exclude`. Az éles kódból tesztet importáló `**/*.test` és `**/*.test.*` mintákra a `no-restricted-imports` nulla esetet jelzett.
- Az [i18next-cli 1.99.2](https://www.i18next.com/cli/commands/lint) ugyanazt a 235 fájlt kapta. A `lint` és a programból hívható `runLinter` is 1016 beírt szöveget jelzett. A parancs kilépési kódja a fordítás előtt 1, a programozott eredmény `success: false`. Az `acceptedTags` értéke `all`, az `acceptedAttributes` üres lista. A `checkTranslationPlaceholders`, `checkTransIndices` és `checkConcatenation` szintje `error`. Nincs korábbi jelzéseket elfedő alapállomány.
- A [magyar szövegek leltárában](ui-literals.json) 98 forrásban 511 előfordulás és 391 különböző szöveg van, köztük 37 dinamikus sablon. A webapphoz 449, a bővítményhez 61, a közös témalistához egy tartozik. A sor és az oszlop egytől indul. A TypeScript szintaxisfáját az ékezet nélküli feliratokra is átnéztem. A többsoros JSX-szövegeknél a megjelenő szóköz szerepel a behúzás helyén. A sablonokban az eredeti kifejezések jelölik a változó részeket. A bővítmény két HTML-oldalcíme és a Klasszikus név külön forrásból származik.
- A [feliratok és hibakódok táblázata](https://github.com/EggProject/easter-review-desk/issues/527#issuecomment-7971407966) és a [böngészős próbák leltára](browser-tests.md) külön kezeli az angol neveket és a nyers szerverüzeneteket. A számok a kiinduló állapotot mérik. A végleges kódon minden ellenőrzésnek külön, korábbi találatok beszámítása nélkül kell átmennie.

## Jelzések forrásfájlonként

A fájlonkénti sorok az eredeti sorrendet követik. A többször szereplő sorszám külön jelzéseket jelent. Azonos soron az ESLint oszlopot is ad.

| Fájl | ESLint darab | Sor és oszlop | CLI darab | Sor |
| --- | ---: | --- | ---: | --- |
| `apps/extension/src/capture/background.ts` | 4 | 25:81, 30:79, 45:82, 46:56 | 0 | - |
| `apps/extension/src/capture/capture-failure.ts` | 0 | - | 0 | - |
| `apps/extension/src/capture/content.ts` | 1 | 29:40 | 0 | - |
| `apps/extension/src/capture/origin.ts` | 0 | - | 0 | - |
| `apps/extension/src/config/key.ts` | 0 | - | 0 | - |
| `apps/extension/src/config/preferences.ts` | 1 | 13:15 | 0 | - |
| `apps/extension/src/config/server-address.ts` | 4 | 5:35, 6:35, 44:68, 49:28 | 0 | - |
| `apps/extension/src/config/settings.ts` | 4 | 7:45, 34:50, 36:48, 41:5 | 0 | - |
| `apps/extension/src/config/source.ts` | 1 | 5:46 | 0 | - |
| `apps/extension/src/entrypoints/background.ts` | 1 | 6:23 | 0 | - |
| `apps/extension/src/entrypoints/content.ts` | 0 | - | 0 | - |
| `apps/extension/src/entrypoints/live-content.ts` | 0 | - | 0 | - |
| `apps/extension/src/entrypoints/options/main.tsx` | 0 | - | 0 | - |
| `apps/extension/src/entrypoints/sidepanel/main.tsx` | 0 | - | 0 | - |
| `apps/extension/src/live/capture/active-tab.ts` | 0 | - | 0 | - |
| `apps/extension/src/live/capture/background.ts` | 0 | - | 0 | - |
| `apps/extension/src/live/capture/messages.ts` | 1 | 46:68 | 0 | - |
| `apps/extension/src/live/capture/overlay.ts` | 1 | 43:66 | 0 | - |
| `apps/extension/src/live/capture/page-access.ts` | 0 | - | 0 | - |
| `apps/extension/src/live/capture/panel-message.ts` | 1 | 6:30 | 0 | - |
| `apps/extension/src/live/capture/picture-size.ts` | 0 | - | 0 | - |
| `apps/extension/src/live/capture/request-picture.ts` | 1 | 8:54 | 0 | - |
| `apps/extension/src/live/capture/send-to-tab.ts` | 0 | - | 0 | - |
| `apps/extension/src/live/submit/desk-url.ts` | 1 | 6:35 | 0 | - |
| `apps/extension/src/live/submit/observe.ts` | 0 | - | 0 | - |
| `apps/extension/src/live/submit/request.ts` | 0 | - | 0 | - |
| `apps/extension/src/live/submit/send.ts` | 9 | 11:34, 23:48, 31:15, 34:55, 38:34, 45:34, 53:33, 56:36, 64:28 | 0 | - |
| `apps/extension/src/live/submit/snapshot.ts` | 6 | 12:27, 13:27, 64:36, 71:57, 72:21, 98:73 | 0 | - |
| `apps/extension/src/preferences/follow.ts` | 0 | - | 0 | - |
| `apps/extension/src/screens/options/options.tsx` | 17 | 37:17, 40:28, 47:65, 47:83, 51:22, 58:60, 59:29, 67:35, 67:46, 70:22, 74:34, 79:52, 95:98, 102:55, 103:71, 104:24, 104:36 | 16 | 37, 38, 41, 47, 67, 74, 80, 84, 85, 95, 96, 100, 102, 102, 103, 103 |
| `apps/extension/src/screens/sidepanel/mark-card.tsx` | 18 | 12:26, 12:43, 13:27, 13:42, 14:28, 14:44, 15:29, 15:46, 16:29, 16:45, 34:70, 42:81, 60:27, 73:22, 94:34, 94:58, 98:21, 99:28 | 10 | 28, 32, 34, 42, 58, 59, 64, 69, 80, 94 |
| `apps/extension/src/screens/sidepanel/observe-tabs.ts` | 0 | - | 0 | - |
| `apps/extension/src/screens/sidepanel/panel.tsx` | 19 | 55:73, 66:71, 71:72, 72:91, 72:109, 76:76, 82:40, 85:79, 85:96, 98:42, 98:67, 100:34, 100:62, 102:41, 102:50, 113:30, 114:35, 120:27, 128:27 | 26 | 52, 54, 56, 57, 63, 71, 71, 72, 72, 73, 76, 79, 80, 84, 84, 85, 85, 86, 101, 102, 102, 111, 113, 115, 120, 128 |
| `apps/extension/src/screens/sidepanel/submit-feedback.tsx` | 18 | 18:67, 18:84, 21:36, 27:30, 28:48, 29:36, 30:51, 45:57, 52:61, 58:53, 60:27, 62:91, 69:19, 75:36, 79:32, 80:67, 81:27, 81:41 | 22 | 14, 15, 18, 18, 19, 21, 45, 45, 46, 52, 52, 53, 58, 59, 60, 62, 69, 72, 79, 79, 80, 80 |
| `apps/extension/src/screens/sidepanel/tab-draft.ts` | 2 | 110:54, 159:32 | 0 | - |
| `apps/extension/src/screens/sidepanel/target-select.tsx` | 3 | 4:14, 5:22, 24:27 | 0 | - |
| `apps/web/src/App.tsx` | 3 | 56:101, 58:32, 58:73 | 3 | 56, 57, 58 |
| `apps/web/src/build-options.ts` | 7 | 10:19, 11:19, 12:19, 13:19, 14:19, 15:19, 17:19 | 0 | - |
| `apps/web/src/components/account.tsx` | 13 | 59:60, 62:24, 63:30, 88:35, 88:42, 89:46, 91:54, 96:37, 96:47, 98:35, 106:27, 125:14, 147:12 | 13 | 59, 59, 62, 64, 88, 92, 96, 99, 106, 112, 126, 132, 148 |
| `apps/web/src/components/app-header.tsx` | 6 | 18:10, 19:14, 20:16, 39:34, 44:30, 58:18 | 4 | 39, 41, 44, 59 |
| `apps/web/src/components/app-providers.tsx` | 0 | - | 0 | - |
| `apps/web/src/components/app-ready.tsx` | 1 | 9:74 | 0 | - |
| `apps/web/src/components/app-sidebar.tsx` | 5 | 24:36, 29:34, 38:20, 39:15, 49:48 | 9 | 22, 24, 25, 26, 29, 38, 39, 49, 50 |
| `apps/web/src/components/command-palette.tsx` | 14 | 64:13, 65:19, 71:23, 104:25, 107:44, 107:56, 122:31, 137:31, 139:19, 143:12, 147:19, 151:12, 155:19, 159:12 | 12 | 64, 65, 71, 104, 122, 137, 139, 144, 147, 152, 155, 160 |
| `apps/web/src/components/decisions/archived-thumbnail.tsx` | 2 | 18:59, 36:12 | 0 | - |
| `apps/web/src/components/decisions/decision-reads.ts` | 5 | 33:23, 34:38, 35:40, 36:31, 42:68 | 0 | - |
| `apps/web/src/components/decisions/decision-sheet.tsx` | 4 | 72:23, 78:22, 87:24, 91:84 | 7 | 32, 72, 78, 81, 82, 87, 92 |
| `apps/web/src/components/decisions/decision-thumbnail.ts` | 0 | - | 0 | - |
| `apps/web/src/components/decisions/decisions-table.tsx` | 10 | 42:23, 71:11, 72:11, 73:11, 74:11, 75:11, 76:11, 77:11, 79:40, 101:23 | 6 | 40, 41, 49, 79, 101, 123 |
| `apps/web/src/components/decisions/decisions-toolbar.tsx` | 15 | 28:12, 28:26, 29:12, 29:31, 30:12, 30:44, 31:12, 31:31, 43:27, 43:41, 52:33, 81:51, 81:69, 91:27, 104:20 | 7 | 52, 82, 86, 91, 104, 105, 106 |
| `apps/web/src/components/error-state.tsx` | 0 | - | 0 | - |
| `apps/web/src/components/inbox-filter-context.tsx` | 1 | 41:21 | 0 | - |
| `apps/web/src/components/inbox/inbox-badges.tsx` | 4 | 29:27, 45:27, 59:43, 64:49 | 9 | 22, 24, 40, 55, 59, 59, 62, 64, 64 |
| `apps/web/src/components/inbox/inbox-list.tsx` | 15 | 131:15, 132:15, 143:12, 163:18, 177:32, 177:56, 195:14, 196:14, 196:21, 197:14, 198:14, 198:21, 200:36, 201:37, 202:20 | 14 | 52, 64, 65, 66, 67, 83, 138, 144, 163, 196, 198, 200, 201, 203 |
| `apps/web/src/components/inbox/inbox-preview.tsx` | 9 | 27:18, 45:22, 52:46, 60:46, 68:17, 81:53, 83:22, 84:34, 85:35 | 10 | 27, 52, 54, 60, 60, 68, 82, 83, 84, 85 |
| `apps/web/src/components/inbox/inbox-toolbar.tsx` | 29 | 53:24, 59:26, 69:24, 75:26, 88:66, 119:20, 133:32, 133:47, 134:32, 134:48, 135:32, 135:38, 138:20, 153:32, 153:40, 154:32, 154:42, 155:32, 155:39, 156:32, 156:39, 172:31, 172:65, 183:27, 196:22, 203:34, 203:43, 204:34, 204:43 | 41 | 48, 51, 52, 53, 59, 64, 67, 68, 69, 75, 88, 89, 119, 120, 121, 133, 133, 134, 134, 135, 135, 138, 139, 140, 153, 153, 154, 154, 155, 155, 156, 156, 173, 177, 183, 196, 197, 203, 203, 204, 204 |
| `apps/web/src/components/keyboard-help.tsx` | 18 | 12:4, 12:13, 13:4, 13:13, 14:4, 14:13, 15:4, 15:9, 16:4, 16:9, 17:4, 17:11, 18:4, 18:37, 31:24, 32:30, 43:46, 44:47 | 4 | 31, 33, 43, 44 |
| `apps/web/src/components/nav-main.tsx` | 8 | 23:26, 28:45, 37:21, 43:45, 50:21, 55:45, 62:21, 79:26 | 5 | 23, 37, 50, 62, 79 |
| `apps/web/src/components/notifications/arrival-notifier.tsx` | 2 | 37:16, 40:21 | 0 | - |
| `apps/web/src/components/notifications/enable-notifications.tsx` | 1 | 18:6 | 2 | 12, 19 |
| `apps/web/src/components/review-desk-logo.tsx` | 0 | - | 12 | 13, 13, 13, 14, 14, 19, 19, 19, 20, 20, 21, 21 |
| `apps/web/src/components/review/batch/batch-detail.tsx` | 16 | 39:32, 91:16, 108:18, 108:49, 110:18, 110:49, 184:87, 262:25, 262:46, 287:53, 287:70, 288:40, 296:54, 296:71, 297:44, 303:45 | 10 | 262, 287, 287, 288, 288, 291, 296, 296, 297, 297 |
| `apps/web/src/components/review/batch/batch-parts.tsx` | 15 | 30:23, 30:33, 30:51, 50:20, 58:32, 58:58, 61:19, 74:33, 74:45, 96:23, 127:50, 130:26, 137:22, 146:29, 150:16 | 12 | 30, 30, 50, 58, 58, 61, 73, 96, 116, 127, 130, 151 |
| `apps/web/src/components/review/batch/batch-result.tsx` | 13 | 52:14, 53:20, 136:20, 137:20, 151:16, 173:45, 181:16, 182:22, 191:21, 194:16, 215:8, 218:24, 224:8 | 4 | 208, 216, 218, 225 |
| `apps/web/src/components/review/batch/decided-frames.tsx` | 10 | 26:17, 30:51, 47:66, 80:26, 80:66, 96:31, 96:60, 106:31, 113:18, 122:29 | 9 | 47, 48, 80, 88, 96, 103, 104, 114, 122 |
| `apps/web/src/components/review/batch/frame-comment.tsx` | 6 | 31:26, 45:41, 48:31, 60:52, 67:95, 71:88 | 7 | 31, 45, 61, 67, 68, 71, 72 |
| `apps/web/src/components/review/batch/frame-picture.tsx` | 2 | 38:17, 67:19 | 1 | 67 |
| `apps/web/src/components/review/batch/ok-question.tsx` | 7 | 19:23, 20:18, 22:25, 22:52, 53:35, 58:49, 59:69 | 3 | 54, 58, 60 |
| `apps/web/src/components/review/batch/use-batch-frames.ts` | 0 | - | 0 | - |
| `apps/web/src/components/review/html/cancel-html-drawing.ts` | 0 | - | 0 | - |
| `apps/web/src/components/review/html/html-badge.tsx` | 2 | 7:37, 7:53 | 0 | - |
| `apps/web/src/components/review/html/html-frame.tsx` | 2 | 76:15, 77:21 | 4 | 76, 77, 89, 103 |
| `apps/web/src/components/review/html/html-mark-form.tsx` | 6 | 32:17, 32:27, 36:51, 46:40, 55:69, 56:70 | 6 | 32, 36, 46, 55, 56, 56 |
| `apps/web/src/components/review/html/html-mark-list.tsx` | 11 | 27:21, 27:51, 34:31, 35:66, 71:46, 71:56, 71:72, 77:67, 79:84, 109:26, 135:72 | 12 | 26, 28, 34, 35, 35, 66, 77, 79, 79, 109, 114, 135 |
| `apps/web/src/components/review/html/html-mark-picture.tsx` | 1 | 13:45 | 2 | 13, 15 |
| `apps/web/src/components/review/html/html-mark-toolbar.tsx` | 7 | 46:42, 49:45, 56:23, 57:29, 66:23, 67:29, 75:54 | 9 | 43, 46, 48, 50, 56, 58, 66, 68, 76 |
| `apps/web/src/components/review/html/html-scheme.tsx` | 11 | 16:60, 27:32, 35:18, 43:30, 43:49, 44:24, 44:41, 46:30, 46:48, 47:25, 47:42 | 10 | 35, 36, 43, 43, 44, 44, 46, 46, 47, 47 |
| `apps/web/src/components/review/html/html-width-toggle.tsx` | 4 | 16:18, 27:30, 27:36, 30:17 | 5 | 16, 24, 27, 27, 30 |
| `apps/web/src/components/review/html/open-in-tab.tsx` | 5 | 14:19, 18:28, 18:38, 22:31, 22:48 | 3 | 13, 22, 23 |
| `apps/web/src/components/review/html/use-html-frame.ts` | 4 | 42:26, 123:49, 134:19, 153:20 | 0 | - |
| `apps/web/src/components/review/html/use-html-mark-draft.ts` | 1 | 68:18 | 0 | - |
| `apps/web/src/components/review/html/use-html-marks.ts` | 0 | - | 0 | - |
| `apps/web/src/components/review/html/variant-html.tsx` | 0 | - | 0 | - |
| `apps/web/src/components/review/image/image-mark-request.ts` | 3 | 14:36, 16:15, 17:34 | 0 | - |
| `apps/web/src/components/review/image/image-toolbar.tsx` | 31 | 22:30, 23:28, 24:28, 25:10, 79:45, 84:40, 103:10, 106:43, 112:29, 129:18, 142:17, 144:17, 177:22, 187:25, 187:37, 187:69, 191:19, 192:18, 193:12, 197:19, 198:18, 199:12, 203:19, 204:18, 205:12, 209:19, 210:18, 211:12, 217:20, 228:31, 228:45 | 29 | 67, 80, 84, 97, 104, 107, 113, 129, 135, 144, 177, 184, 187, 187, 188, 191, 192, 194, 197, 198, 200, 203, 204, 206, 209, 210, 212, 217, 223 |
| `apps/web/src/components/review/image/image-views.tsx` | 13 | 24:21, 31:39, 43:20, 50:19, 64:11, 65:12, 66:13, 167:19, 168:19, 228:24, 239:14, 241:16, 339:29 | 12 | 24, 175, 186, 194, 195, 228, 239, 242, 255, 269, 284, 341 |
| `apps/web/src/components/review/image/image-warnings.tsx` | 4 | 22:52, 24:29, 26:31, 26:63 | 5 | 22, 23, 24, 26, 26 |
| `apps/web/src/components/review/image/mobile-image-toolbar.tsx` | 27 | 16:18, 17:19, 18:20, 19:18, 20:24, 24:27, 24:56, 74:52, 75:45, 79:25, 80:31, 85:23, 85:74, 87:30, 88:68, 94:23, 96:30, 104:28, 108:36, 108:53, 117:49, 117:91, 117:109, 122:39, 122:73, 122:83, 126:54 | 22 | 40, 71, 74, 75, 77, 79, 80, 85, 85, 87, 94, 96, 100, 104, 108, 108, 115, 117, 117, 118, 122, 126 |
| `apps/web/src/components/review/image/review-mark-api.ts` | 9 | 28:14, 29:14, 37:36, 39:15, 40:34, 55:15, 56:34, 70:15, 71:34 | 0 | - |
| `apps/web/src/components/review/image/use-image-marks.ts` | 1 | 125:16 | 0 | - |
| `apps/web/src/components/review/image/use-refreshed-markers.ts` | 0 | - | 0 | - |
| `apps/web/src/components/review/leave-guard.tsx` | 5 | 179:29, 180:35, 185:30, 186:48, 199:33 | 4 | 179, 181, 185, 186 |
| `apps/web/src/components/review/marks/mark-actions.tsx` | 1 | 33:33 | 0 | - |
| `apps/web/src/components/review/marks/mark-color-picker.tsx` | 1 | 15:18 | 4 | 15, 21, 22, 32 |
| `apps/web/src/components/review/marks/mark-editor.tsx` | 7 | 49:25, 55:27, 57:41, 80:25, 88:27, 90:41, 119:14 | 8 | 47, 48, 55, 57, 78, 79, 88, 90 |
| `apps/web/src/components/review/marks/mark-shape-picker.tsx` | 5 | 6:12, 6:26, 7:12, 7:29, 19:18 | 3 | 19, 25, 26 |
| `apps/web/src/components/review/marks/note-escape.ts` | 0 | - | 0 | - |
| `apps/web/src/components/review/marks/picture-mark-form.tsx` | 3 | 69:38, 99:81, 102:70 | 3 | 100, 102, 103 |
| `apps/web/src/components/review/marks/picture-mark-list.tsx` | 4 | 46:42, 46:52, 47:23, 93:26 | 3 | 38, 93, 102 |
| `apps/web/src/components/review/marks/picture-mark-overlay.tsx` | 3 | 28:33, 32:10, 63:25 | 3 | 131, 203, 226 |
| `apps/web/src/components/review/refusal-error.ts` | 6 | 7:13, 8:12, 9:9, 10:18, 24:9, 25:9 | 0 | - |
| `apps/web/src/components/review/review-decision.tsx` | 14 | 25:13, 26:28, 27:13, 31:23, 67:34, 88:26, 89:27, 94:61, 112:36, 114:19, 139:8, 148:8, 157:8, 200:38 | 10 | 67, 84, 94, 94, 140, 143, 149, 152, 158, 201 |
| `apps/web/src/components/review/review-details.tsx` | 22 | 46:35, 48:15, 49:34, 68:62, 71:55, 71:65, 105:23, 107:18, 140:45, 150:34, 154:35, 156:51, 173:66, 188:33, 192:54, 204:56, 237:19, 239:26, 241:19, 242:19, 244:21, 254:19 | 24 | 63, 122, 122, 141, 148, 149, 150, 154, 157, 174, 186, 186, 188, 190, 193, 202, 204, 205, 237, 241, 242, 244, 247, 254 |
| `apps/web/src/components/review/review-draft.tsx` | 1 | 22:21 | 0 | - |
| `apps/web/src/components/review/review-frame.tsx` | 31 | 75:20, 78:22, 85:10, 93:18, 99:20, 105:32, 108:20, 113:20, 119:33, 154:30, 154:47, 174:42, 188:26, 193:32, 195:43, 313:30, 313:47, 315:24, 315:65, 341:7, 342:7, 360:24, 361:20, 387:22, 390:24, 391:20, 408:30, 409:26, 417:28, 420:30, 421:26 | 35 | 75, 78, 80, 86, 93, 97, 98, 99, 105, 111, 112, 113, 119, 153, 154, 154, 162, 163, 164, 165, 186, 187, 188, 193, 196, 312, 313, 314, 315, 316, 353, 380, 387, 401, 417 |
| `apps/web/src/components/review/review-lower-panel.ts` | 0 | - | 0 | - |
| `apps/web/src/components/review/review-maximized.ts` | 0 | - | 0 | - |
| `apps/web/src/components/review/review-side-panel.tsx` | 14 | 18:28, 18:39, 19:28, 19:39, 20:49, 22:28, 22:37, 22:66, 23:28, 23:36, 25:26, 33:26, 36:26, 39:26 | 12 | 18, 18, 19, 20, 22, 22, 23, 23, 25, 33, 36, 39 |
| `apps/web/src/components/review/text/text-card.tsx` | 3 | 121:17, 122:64, 129:46 | 2 | 70, 130 |
| `apps/web/src/components/review/text/text-controls.tsx` | 9 | 26:21, 27:20, 37:17, 40:10, 44:17, 47:10, 52:24, 52:51, 55:46 | 9 | 27, 34, 37, 41, 44, 48, 52, 52, 56 |
| `apps/web/src/components/review/text/text-mark-area.tsx` | 0 | - | 0 | - |
| `apps/web/src/components/review/text/text-mark-form.tsx` | 3 | 50:40, 67:67, 70:88 | 4 | 50, 68, 70, 71 |
| `apps/web/src/components/review/text/text-mark-list.tsx` | 7 | 31:26, 47:29, 71:48, 71:58, 71:63, 74:51, 74:72 | 2 | 31, 63 |
| `apps/web/src/components/review/text/text-panels.tsx` | 2 | 35:25, 37:48 | 4 | 35, 38, 52, 61 |
| `apps/web/src/components/review/text/text-review.ts` | 0 | - | 0 | - |
| `apps/web/src/components/review/text/text-viewer.tsx` | 0 | - | 0 | - |
| `apps/web/src/components/review/text/text-workspace.tsx` | 7 | 40:56, 105:23, 118:27, 125:27, 185:14, 187:30, 187:71 | 3 | 173, 186, 187 |
| `apps/web/src/components/review/text/use-passage-selection.ts` | 3 | 26:60, 41:34, 46:49 | 0 | - |
| `apps/web/src/components/review/use-record-decision.ts` | 7 | 20:34, 22:15, 23:34, 74:18, 75:24, 81:23, 83:18 | 0 | - |
| `apps/web/src/components/review/variants/use-variant-mark-store.ts` | 0 | - | 0 | - |
| `apps/web/src/components/review/variants/variant-dialog.tsx` | 4 | 40:18, 114:34, 160:51, 163:56 | 6 | 40, 46, 115, 160, 161, 164 |
| `apps/web/src/components/review/variants/variant-marks.ts` | 0 | - | 0 | - |
| `apps/web/src/components/review/variants/variant-picture.tsx` | 4 | 52:18, 61:41, 187:19, 226:8 | 7 | 52, 61, 61, 62, 187, 222, 227 |
| `apps/web/src/components/review/variants/variants-review.ts` | 0 | - | 0 | - |
| `apps/web/src/components/review/variants/variants-viewer.tsx` | 12 | 61:20, 115:23, 115:54, 115:70, 119:23, 119:39, 123:23, 127:10, 169:28, 170:54, 177:23, 181:47 | 8 | 61, 93, 122, 128, 169, 171, 177, 181 |
| `apps/web/src/components/review/video/recording-player.tsx` | 1 | 251:82 | 2 | 245, 251 |
| `apps/web/src/components/review/video/video-marker-editor.tsx` | 3 | 57:16, 66:13, 67:13 | 1 | 66 |
| `apps/web/src/components/review/video/video-markers.tsx` | 8 | 39:34, 54:29, 81:26, 85:25, 109:31, 136:58, 136:68, 138:50 | 7 | 39, 51, 81, 85, 112, 132, 138 |
| `apps/web/src/components/review/video/video-viewer.tsx` | 7 | 223:31, 230:10, 239:10, 244:35, 252:8, 349:25, 358:25 | 11 | 223, 225, 226, 231, 234, 235, 240, 244, 249, 253, 406 |
| `apps/web/src/components/submissions/assign-dialog.tsx` | 11 | 12:14, 13:22, 30:40, 84:16, 85:86, 112:24, 114:14, 118:35, 119:35, 122:91, 123:120 | 6 | 112, 118, 119, 122, 122, 123 |
| `apps/web/src/components/submissions/submission-card.tsx` | 4 | 25:26, 36:22, 60:54, 60:140 | 6 | 25, 39, 56, 57, 60, 61 |
| `apps/web/src/components/theme-provider.tsx` | 2 | 28:43, 39:33 | 0 | - |
| `apps/web/src/components/theme-switcher.tsx` | 8 | 16:39, 34:36, 43:34, 43:42, 44:34, 44:41, 45:34, 45:43 | 8 | 16, 34, 43, 43, 44, 44, 45, 45 |
| `apps/web/src/components/ui/alert-dialog.tsx` | 10 | 1:1, 10:47, 15:45, 21:44, 31:17, 52:19, 118:17, 134:17, 150:17, 166:17 | 12 | 10, 15, 21, 31, 52, 70, 86, 102, 118, 134, 150, 166 |
| `apps/web/src/components/ui/alert.tsx` | 5 | 6:3, 10:18, 11:17, 13:11, 15:11 | 4 | 31, 42, 58, 71 |
| `apps/web/src/components/ui/avatar.tsx` | 3 | 14:17, 28:17, 44:17 | 6 | 14, 28, 44, 57, 73, 89 |
| `apps/web/src/components/ui/badge.tsx` | 8 | 7:3, 11:18, 13:11, 15:11, 17:11, 19:11, 20:15, 45:13 | 0 | - |
| `apps/web/src/components/ui/breadcrumb.tsx` | 4 | 10:18, 50:23, 56:13, 111:33 | 12 | 10, 11, 21, 34, 64, 66, 67, 81, 83, 100, 102, 111 |
| `apps/web/src/components/ui/button-group.tsx` | 6 | 9:3, 14:11, 16:11, 51:11, 59:13, 71:17 | 2 | 33, 71 |
| `apps/web/src/components/ui/button.tsx` | 16 | 6:3, 10:18, 12:11, 14:11, 16:11, 18:11, 19:15, 23:11, 24:13, 25:13, 26:13, 27:15, 29:11, 31:11, 32:20, 50:17 | 1 | 50 |
| `apps/web/src/components/ui/card.tsx` | 0 | - | 7 | 11, 25, 38, 51, 61, 74, 84 |
| `apps/web/src/components/ui/checkbox.tsx` | 3 | 1:1, 10:17, 18:19 | 2 | 10, 18 |
| `apps/web/src/components/ui/collapsible.tsx` | 3 | 4:47, 9:45, 15:43 | 3 | 4, 9, 15 |
| `apps/web/src/components/ui/command.tsx` | 8 | 1:1, 26:17, 77:21, 98:17, 114:17, 127:17, 143:17, 157:17 | 9 | 26, 74, 77, 98, 114, 127, 143, 157, 176 |
| `apps/web/src/components/ui/compare-slider.tsx` | 29 | 1:1, 68:21, 84:21, 257:13, 258:44, 258:55, 274:13, 308:7, 309:7, 318:23, 338:13, 364:7, 365:7, 374:23, 394:13, 422:11, 424:15, 425:15, 426:37, 430:25, 430:33, 430:42, 471:13, 497:11, 500:17, 501:17, 503:17, 504:17, 513:13 | 2 | 327, 383 |
| `apps/web/src/components/ui/context-menu.tsx` | 14 | 7:47, 12:44, 22:17, 51:21, 62:43, 75:17, 97:17, 111:49, 125:17, 144:17, 163:17, 188:17, 204:17, 229:17 | 16 | 7, 12, 22, 51, 62, 75, 97, 111, 125, 144, 146, 163, 188, 204, 229, 242 |
| `apps/web/src/components/ui/dialog.tsx` | 12 | 1:1, 11:42, 15:45, 19:44, 23:43, 32:17, 54:19, 64:23, 75:39, 112:70, 123:17, 139:17 | 16 | 11, 15, 19, 23, 32, 54, 64, 67, 69, 75, 86, 103, 112, 113, 123, 139 |
| `apps/web/src/components/ui/direction.tsx` | 1 | 1:1 | 0 | - |
| `apps/web/src/components/ui/dropdown-menu.tsx` | 15 | 1:1, 9:40, 13:42, 17:43, 46:21, 56:41, 68:17, 90:17, 103:47, 116:17, 140:17, 162:17, 188:17, 204:17, 232:17 | 17 | 9, 13, 17, 46, 56, 68, 90, 103, 116, 140, 162, 173, 188, 204, 214, 232, 245 |
| `apps/web/src/components/ui/empty.tsx` | 3 | 28:3, 32:18, 33:15 | 6 | 7, 20, 49, 60, 73, 86 |
| `apps/web/src/components/ui/field.tsx` | 5 | 53:3, 57:19, 59:11, 61:11, 105:17 | 11 | 11, 28, 42, 78, 89, 105, 119, 132, 153, 165, 216 |
| `apps/web/src/components/ui/hover-card.tsx` | 5 | 1:1, 7:47, 12:45, 29:44, 38:21 | 4 | 7, 12, 29, 38 |
| `apps/web/src/components/ui/input-group.tsx` | 12 | 1:1, 26:3, 31:11, 33:11, 35:11, 37:11, 69:3, 73:13, 76:11, 77:20, 125:17, 141:17 | 4 | 14, 54, 125, 141 |
| `apps/web/src/components/ui/input.tsx` | 1 | 9:17 | 1 | 9 |
| `apps/web/src/components/ui/item.tsx` | 13 | 29:17, 38:3, 42:18, 43:18, 44:16, 47:18, 48:13, 49:13, 76:13, 84:3, 88:18, 89:15, 91:11 | 10 | 13, 29, 30, 107, 118, 131, 144, 157, 167, 180 |
| `apps/web/src/components/ui/kbd.tsx` | 0 | - | 2 | 6, 19 |
| `apps/web/src/components/ui/label.tsx` | 1 | 1:1 | 1 | 9 |
| `apps/web/src/components/ui/media-player.tsx` | 107 | 1:1, 286:21, 345:21, 348:21, 501:50, 560:40, 561:40, 562:40, 563:40, 564:40, 565:40, 568:14, 574:14, 580:14, 586:14, 590:40, 591:40, 592:40, 595:14, 601:14, 605:40, 606:40, 715:11, 716:13, 722:11, 723:13, 734:33, 734:41, 746:11, 747:13, 753:11, 754:13, 857:46, 864:21, 919:51, 924:19, 925:19, 941:17, 963:17, 990:19, 1025:17, 1046:17, 1084:29, 1084:47, 1100:29, 1100:49, 1120:17, 1146:46, 1151:19, 1186:46, 1191:19, 1214:46, 1219:19, 1252:46, 1256:17, 1327:46, 1337:21, 1348:19, 1377:19, 1387:17, 1439:49, 1460:41, 1473:67, 1473:72, 1480:27, 1481:25, 1488:34, 1498:19, 1533:41, 1543:14, 1561:25, 1582:19, 1594:29, 1606:27, 1645:41, 1647:64, 1656:11, 1657:13, 1663:54, 1669:27, 1670:19, 1696:46, 1701:19, 1724:46, 1729:19, 1752:46, 1757:19, 1778:46, 1790:19, 1811:46, 1816:19, 1840:41, 1844:14, 1855:11, 1856:13, 1862:58, 1867:27, 1868:19, 2012:41, 2026:11, 2027:13, 2035:19, 2079:55, 2079:61, 2099:45, 2145:41, 2153:19 | 95 | 345, 348, 560, 561, 562, 563, 564, 565, 568, 574, 580, 586, 590, 591, 592, 595, 601, 605, 606, 875, 881, 888, 894, 901, 924, 925, 941, 963, 990, 1009, 1009, 1024, 1025, 1045, 1046, 1117, 1120, 1151, 1153, 1153, 1191, 1194, 1194, 1219, 1222, 1222, 1256, 1305, 1331, 1337, 1339, 1339, 1348, 1377, 1387, 1481, 1484, 1485, 1497, 1498, 1561, 1564, 1565, 1581, 1582, 1606, 1663, 1669, 1670, 1672, 1673, 1701, 1703, 1703, 1729, 1731, 1731, 1757, 1759, 1759, 1790, 1792, 1792, 1816, 1818, 1818, 1862, 1867, 1868, 1870, 1871, 2035, 2060, 2060, 2153 |
| `apps/web/src/components/ui/popover.tsx` | 6 | 1:1, 8:43, 12:46, 37:21, 62:17, 75:17 | 6 | 8, 12, 37, 52, 62, 75 |
| `apps/web/src/components/ui/progress.tsx` | 6 | 1:1, 15:17, 34:17, 46:17, 57:17, 70:17 | 5 | 15, 34, 46, 57, 70 |
| `apps/web/src/components/ui/radio-group.tsx` | 3 | 8:17, 18:17, 26:19 | 3 | 8, 18, 26 |
| `apps/web/src/components/ui/resizable.tsx` | 3 | 10:17, 21:46, 33:17 | 3 | 10, 21, 33 |
| `apps/web/src/components/ui/scroll-area.tsx` | 5 | 1:1, 13:17, 18:19, 36:17, 46:19 | 4 | 13, 18, 36, 46 |
| `apps/web/src/components/ui/select.tsx` | 9 | 11:17, 21:17, 38:17, 79:21, 99:17, 113:17, 140:17, 153:17, 172:17 | 9 | 11, 21, 38, 79, 99, 113, 140, 153, 172 |
| `apps/web/src/components/ui/separator.tsx` | 2 | 1:1, 13:17 | 1 | 13 |
| `apps/web/src/components/ui/sheet.tsx` | 10 | 9:41, 13:44, 17:42, 21:43, 27:17, 51:19, 62:23, 73:39, 104:17, 120:17 | 14 | 9, 13, 17, 21, 27, 51, 62, 65, 67, 73, 84, 94, 104, 120 |
| `apps/web/src/components/ui/sidebar.tsx` | 42 | 48:21, 84:31, 112:24, 112:37, 185:24, 186:21, 187:23, 197:25, 198:31, 261:20, 262:17, 273:33, 285:18, 288:13, 322:17, 323:20, 358:17, 359:20, 401:11, 409:13, 410:16, 425:11, 433:13, 434:16, 476:3, 480:18, 482:11, 485:18, 486:13, 487:13, 521:13, 522:16, 565:11, 567:13, 575:13, 576:16, 607:12, 620:24, 625:22, 680:11, 688:13, 689:16 | 52 | 130, 168, 185, 186, 187, 197, 198, 213, 217, 228, 241, 242, 261, 262, 263, 264, 273, 283, 284, 285, 288, 306, 322, 323, 333, 334, 344, 345, 358, 359, 369, 370, 383, 384, 445, 446, 456, 457, 467, 468, 542, 543, 587, 588, 612, 613, 620, 625, 639, 640, 656, 657 |
| `apps/web/src/components/ui/skeleton.tsx` | 0 | - | 1 | 6 |
| `apps/web/src/components/ui/slider.tsx` | 4 | 21:17, 31:21, 35:23, 41:23 | 5 | 21, 26, 31, 35, 41 |
| `apps/web/src/components/ui/spinner.tsx` | 2 | 6:28, 6:63 | 2 | 6, 6 |
| `apps/web/src/components/ui/switch.tsx` | 2 | 13:17, 22:19 | 2 | 13, 22 |
| `apps/web/src/components/ui/table.tsx` | 0 | - | 9 | 7, 11, 22, 32, 42, 55, 68, 81, 97 |
| `apps/web/src/components/ui/tabs.tsx` | 8 | 1:1, 14:17, 26:3, 30:18, 31:15, 47:17, 58:17, 74:17 | 4 | 14, 47, 58, 74 |
| `apps/web/src/components/ui/textarea.tsx` | 0 | - | 1 | 7 |
| `apps/web/src/components/ui/toast.tsx` | 15 | 10:12, 12:12, 15:12, 17:12, 20:12, 22:12, 25:12, 27:12, 62:33, 66:23, 67:24, 90:41, 91:60, 106:28, 107:36 | 17 | 11, 16, 21, 26, 43, 50, 53, 57, 59, 62, 62, 66, 67, 69, 70, 73, 106 |
| `apps/web/src/components/ui/toggle-group.tsx` | 3 | 1:1, 38:17, 70:17 | 2 | 38, 70 |
| `apps/web/src/components/ui/toggle.tsx` | 8 | 6:3, 10:18, 11:18, 12:18, 16:11, 17:13, 18:13, 36:17 | 1 | 36 |
| `apps/web/src/components/ui/tooltip.tsx` | 4 | 10:17, 18:43, 22:46, 48:21 | 4 | 10, 18, 22, 48 |
| `apps/web/src/config.ts` | 10 | 12:5, 28:75, 53:69, 69:63, 79:5, 85:77, 88:81, 93:69, 97:5, 104:3 | 0 | - |
| `apps/web/src/hooks/use-min-width.ts` | 1 | 3:15 | 0 | - |
| `apps/web/src/hooks/use-mobile.ts` | 1 | 9:35 | 0 | - |
| `apps/web/src/hooks/use-screen-keys.ts` | 1 | 25:11 | 0 | - |
| `apps/web/src/lib/auth.ts` | 0 | - | 0 | - |
| `apps/web/src/lib/batch-view.ts` | 0 | - | 0 | - |
| `apps/web/src/lib/capture-bridge.ts` | 0 | - | 0 | - |
| `apps/web/src/lib/capture-errors/reason.ts` | 6 | 4:12, 5:12, 6:10, 7:10, 8:13, 9:12 | 0 | - |
| `apps/web/src/lib/capture-requests.ts` | 0 | - | 0 | - |
| `apps/web/src/lib/desk-context.tsx` | 1 | 56:33 | 0 | - |
| `apps/web/src/lib/desk-reducer.ts` | 0 | - | 0 | - |
| `apps/web/src/lib/desk-snapshot.ts` | 0 | - | 0 | - |
| `apps/web/src/lib/html-marks-messages.ts` | 0 | - | 0 | - |
| `apps/web/src/lib/html-marks.ts` | 0 | - | 0 | - |
| `apps/web/src/lib/image-view.ts` | 0 | - | 0 | - |
| `apps/web/src/lib/leave-guard.ts` | 0 | - | 0 | - |
| `apps/web/src/lib/mark-capture.ts` | 1 | 75:32 | 0 | - |
| `apps/web/src/lib/mark-colors.ts` | 30 | 5:25, 6:26, 7:27, 8:28, 9:28, 29:14, 30:13, 31:11, 32:12, 33:13, 36:14, 37:13, 38:11, 39:12, 40:13, 43:14, 44:13, 45:11, 46:12, 47:13, 50:14, 51:13, 52:11, 53:12, 54:13, 57:14, 58:13, 59:11, 60:12, 61:13 | 0 | - |
| `apps/web/src/lib/mark-view-drag.ts` | 0 | - | 0 | - |
| `apps/web/src/lib/mark-view.ts` | 0 | - | 0 | - |
| `apps/web/src/lib/navigation/archived-review.ts` | 1 | 77:13 | 0 | - |
| `apps/web/src/lib/navigation/html-entries.ts` | 1 | 18:35 | 0 | - |
| `apps/web/src/lib/navigation/use-archived-review.ts` | 0 | - | 0 | - |
| `apps/web/src/lib/notifications/new-arrivals.ts` | 0 | - | 0 | - |
| `apps/web/src/lib/notifications/report-arrival.ts` | 0 | - | 0 | - |
| `apps/web/src/lib/notifications/system-notification.ts` | 3 | 13:15, 21:11, 22:11 | 0 | - |
| `apps/web/src/lib/preferences.ts` | 3 | 17:39, 22:13, 23:32 | 0 | - |
| `apps/web/src/lib/preferences/handlers.ts` | 4 | 127:38, 127:48, 136:55, 136:64 | 0 | - |
| `apps/web/src/lib/preferences/revision.ts` | 0 | - | 0 | - |
| `apps/web/src/lib/remote/desk-events.ts` | 1 | 45:23 | 0 | - |
| `apps/web/src/lib/remote/desk-writes.ts` | 3 | 15:70, 15:86, 23:40 | 0 | - |
| `apps/web/src/lib/review-logic.ts` | 19 | 11:19, 12:21, 13:24, 14:11, 15:13, 16:9, 17:10, 18:10, 19:9, 22:19, 23:20, 24:12, 25:15, 38:41, 39:40, 43:33, 44:12, 46:10, 126:21 | 0 | - |
| `apps/web/src/lib/review-view.ts` | 1 | 36:25 | 0 | - |
| `apps/web/src/lib/screen-keys.ts` | 3 | 8:7, 12:15, 13:15 | 0 | - |
| `apps/web/src/lib/search/search-all.ts` | 0 | - | 0 | - |
| `apps/web/src/lib/session.ts` | 11 | 2:63, 3:28, 5:32, 5:62, 6:39, 7:28, 8:28, 10:15, 12:36, 12:46, 14:12 | 0 | - |
| `apps/web/src/lib/snapshot-stream.ts` | 2 | 22:21, 27:19 | 0 | - |
| `apps/web/src/lib/submission-view.ts` | 5 | 25:26, 33:67, 34:15, 35:34, 39:44 | 0 | - |
| `apps/web/src/lib/text-view-passage.ts` | 0 | - | 0 | - |
| `apps/web/src/lib/text-view.ts` | 0 | - | 0 | - |
| `apps/web/src/lib/types.ts` | 0 | - | 0 | - |
| `apps/web/src/lib/video-view.ts` | 3 | 32:63, 33:67, 34:10 | 0 | - |
| `apps/web/src/main.tsx` | 3 | 16:28, 21:45, 21:60 | 0 | - |
| `apps/web/src/screens/authorize.tsx` | 1 | 12:19 | 0 | - |
| `apps/web/src/screens/batch.tsx` | 0 | - | 0 | - |
| `apps/web/src/screens/consent.tsx` | 11 | 17:29, 18:34, 24:22, 25:28, 31:17, 33:17, 36:14, 37:26, 38:38, 41:90, 42:98 | 10 | 24, 26, 31, 33, 36, 37, 38, 41, 41, 42 |
| `apps/web/src/screens/decisions.tsx` | 3 | 27:77, 78:70, 81:25 | 1 | 81 |
| `apps/web/src/screens/inbox.tsx` | 5 | 105:38, 105:84, 110:22, 112:38, 112:90 | 2 | 104, 110 |
| `apps/web/src/screens/review-html.tsx` | 11 | 127:25, 138:25, 143:25, 165:24, 166:31, 166:41, 172:36, 172:43, 173:36, 173:44, 201:52 | 7 | 165, 170, 172, 172, 173, 173, 202 |
| `apps/web/src/screens/review-image.tsx` | 9 | 38:18, 69:53, 80:54, 109:42, 116:19, 121:21, 170:20, 188:19, 202:42 | 2 | 117, 188 |
| `apps/web/src/screens/review-text.tsx` | 0 | - | 0 | - |
| `apps/web/src/screens/review-variants.tsx` | 0 | - | 0 | - |
| `apps/web/src/screens/review-video.tsx` | 0 | - | 0 | - |
| `apps/web/src/screens/review.tsx` | 4 | 32:25, 37:25, 64:23, 67:69 | 2 | 64, 68 |
| `apps/web/src/screens/session-error.tsx` | 4 | 9:15, 10:21, 13:36, 13:53 | 4 | 9, 10, 13, 13 |
| `apps/web/src/screens/sign-in.tsx` | 9 | 51:24, 52:30, 59:37, 59:45, 64:24, 68:37, 68:48, 73:24, 80:73 | 5 | 51, 53, 59, 68, 81 |
| `apps/web/src/screens/submissions.tsx` | 7 | 15:14, 16:14, 20:25, 21:11, 29:20, 29:36, 34:29 | 3 | 20, 21, 34 |
