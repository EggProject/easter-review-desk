# @easter-review-desk/theme

The theme package of Review Desk. It lives in `packages/theme`, and its manifest name is
`@easter-review-desk/theme`.

## Purpose

The package is the single source of the themes of the web app and the extension: which themes
exist, which modes each one has, which theme applies when none is chosen, and under which storage
keys the chosen theme and mode are kept.

## Owns

- The theme registry in `config.json` and its decoder in `src/config.ts`.
- The localStorage keys shared by the synchronous boot script and the runtime.
- The shared Tailwind layer, each theme's tokens and the Vite plugin that loads them.
- The colour literal check and its permitted exception.

## Does not own

- The screens that use a theme. They belong to `@easter-review-desk/web` and
  `@easter-review-desk/extension`.
- The mark colours. Their names are data, and they do not depend on the theme.
- Fixtures, golden inputs and test harnesses. They belong to `@easter-review-desk/test-kit`.

## Layout

- `config.json` holds the registry. `src/config.ts` exports the decoder and its guards.
- `src/base.css` maps Tailwind utilities to theme tokens and defines the dark variant and base styles.
- `src/themes/` holds the values for each theme.
- `src/marks-plugin.ts` emits the mark-drawing palette as `--mark-*` properties on `:root`.
- `src/vite/themes-file.ts` writes the ordered CSS imports in Vite's cache directory.
- `src/vite/boot.ts` generates the synchronous script that selects the initial theme and mode.
- `src/vite/plugin.ts` registers the CSS alias and inserts the script before the page module.
- `src/runtime/selection.ts` resolves the theme and mode for both boot and runtime through
  the contract preference resolver.
- `src/runtime/theme-preference.ts` applies choices, manages the cache and exposes the
  current selection to the sidebar.
- `src/mode.ts` follows changes to the operating system's light or dark preference.
- `src/check/literals.ts` finds CSS colour literals and Tailwind palette classes in application sources.
- `test/` checks the decoder, script, browser events, CSS generation, parallel Vite builds and application colours.

## Entry points

Import `themePlugin` from `@easter-review-desk/theme/vite/plugin` in the Vite configuration.
Register it together with the Tailwind Vite plugin. In the application stylesheet, import
`@easter-review-desk/theme/base.css` and then `@easter-review-desk/theme/themes.css` after
the framework imports. The second path is an alias for the generated file. Its name includes
a hash of its imports so concurrent builds with different registries can share a cache.

- The web build uses `boot: "inline"` and passes the web configuration's `theme` as `initialMode`.
- The extension build uses `boot: "external"` and `initialMode: "dark"`. The script is emitted
  once at `/theme-boot.js` for extension pages. Its first connection defaults to system
  mode after a successful read. A registered theme in a legacy extension cache with no
  mode also follows the system.
- The script sets `data-theme` and `data-mode` on the document element. Each key uses
  the validated cache entry or its configured default. A server choice takes precedence
  when available. A null value or failed read preserves a valid cache entry.
- Create one `createThemePreference(initialMode, target)` instance per page from
  `@easter-review-desk/theme/runtime/theme-preference` with target `web` or `extension`.
  Call `apply` with decoded preferences or `undefined`. Only system mode follows
  device changes. Call `clear` on identity changes and `dispose` at teardown.
- A test build can pass `extraThemes` with a unique `id` and absolute CSS `file` per entry.
  The plugin supplies those ids to the boot script, runtime and sidebar for that build only.

## Commands

GitHub Actions runs [CI](../../AGENTS.md#installation-and-ci). Only run a local check when needed to diagnose a specific problem.
The package commands below use `packages/theme` as the working directory.

- The whole test suite: `bun run test`.
- Typecheck: `bun run typecheck`.
- Lint: `bun run lint`.
- Build: `bun run build`.

## Rules

Follow the root type assertion ban and unit test every exported type guard as specified there.

- [The root AGENTS.md](../../AGENTS.md) and [the root REVIEW.md](../../REVIEW.md) hold the common
  rules. Follow them first.
- A theme value is written here and nowhere else. A consumer reads the registry through
  `@easter-review-desk/theme/config` and never copies an id, a label or the storage key.
- `src/config.ts` validates the static import once per module load and freezes the result.
  Missing or extra fields, invalid values, duplicate ids or files and an unregistered default throw
  at load time.

## Configuration

Edit `packages/theme/config.json`, then verify the affected jobs in GitHub Actions.

| Key | Default | Meaning and allowed values |
| --- | --- | --- |
| default | eggproject | The id of the theme used when no valid theme is stored. It must be a registered id. |
| storageKey | review-desk-theme | The `localStorage` key that holds the chosen theme id. Lowercase letters and digits in hyphen-separated words. |
| modeStorageKey | review-desk-mode | A distinct key with the same naming rules as storageKey. It holds light, dark or system. |
| preferenceRevisionKey | review-desk-preference-revision | A distinct key with the same naming rules. It holds counters for account changes and confirmed theme, mode and language edits in the web app. Older entries start with a language counter of zero. |
| themes | Klasszikus and EggProject | The nonempty registry, in display order. Each entry has exactly the four fields below. |
| themes[].id | eggproject | The value of the `data-theme` attribute. Lowercase letters and digits in hyphen-separated words, starting with a letter, unique. |
| themes[].label | EggProject | The name shown to a person. Nonempty text without leading or trailing spaces. |
| themes[].modes | [light, dark] | Every theme must support light and dark, once each in either order. |
| themes[].file | src/themes/eggproject/mapping.css | The theme's style sheet, relative to this package, under `src/themes/`, ending in `.css`. Unique. |
| literalGate.exceptions | One white image strip | The only permitted literal, with a repository-relative `path`, the exact `literal` and a nonempty `reason`. |

## Application colours

The package tests check the application sources. `test/literals.test.ts`
scans `apps/web/index.html` and all `.ts`, `.tsx`, `.css` and `.html` files under
`apps/web/src/`, `apps/extension/src/`, `packages/desk-navigation/src/` and
`packages/review-state/src/`, including nested entry points.
A failure lists the path, line, column and matching text.

Use semantic theme roles or mark tokens. The check reads Tailwind's installed
palette and distinguishes stored mark identifiers from colour values in styles.
It accepts transparent and inherited colours, including `currentColor`.
The white strip in the image viewer represents maximum difference in either
mode. The test requires the exact configured match once on that strip.
A second use in the same file also fails.

## EggProject

The web app starts in the system mode. The extension starts dark until it has a
saved preference. Both read the default theme from the registry. The extension
has no separate theme selector.

`src/themes/eggproject/mapping.css` imports the design skill's layers in order
and maps semantic roles to shadcn variables. Light app surfaces use slate.
The gold action uses `--ep-accent`, the softer selection uses `--ep-accent-bg`
and secondary controls use `--ep-bg-hover`. The light focus ring uses ink for
contrast. Dark areas repeat the aliases so they resolve against their own roles.
The skill provides Roboto at weights 500 and 700 but lacks 600. Chrome selects
700 for a request for 600. Both fonts are served locally. The plugin copies
the two OFL notices to `licenses/eggproject/` in each distribution.

Use the control border token for interactive outlines. On light sidebars and
muted items, scope `--input` to `--ep-slate-500` for at least 3:1 contrast.
Dark dialog footers and input groups use `--ep-slate-400`. On the dark footer,
slate-500 gives 2.52:1 and slate-400 gives 4.32:1. Keep the focus ring opaque.
The video player's outer ring follows the surrounding page. The active drawing
button needs a distinct keyboard focus state even when its pressed ring is visible.
See the [approved comparisons](https://github.com/EggProject/easter-review-desk/issues/533#issuecomment-7954001373).

Keep the skill source intact. After a design update, compare the copied modules
with `test/eggproject-layer.test.ts`. It checks the permitted selector and import
rewrites, the cascade order, the font bytes and the license texts.

## Adding a theme

1. Add one entry to `themes` in `config.json` with a new id, its label, both modes and its file.
2. Create the registered file under `src/themes/` and define the full set of tokens from `src/themes/klasszikus.css`
   under `[data-theme="your-id"]`. Include the corner tokens used directly by the controls,
   checkbox, arrow, key and input action. Keep shared mark properties in the palette plugin.
3. Put the dark overrides under both `[data-theme="your-id"][data-mode="dark"]` and
   `[data-theme="your-id"] [data-mode="dark"]`. The latter also covers the video player.
4. When a theme bundles fonts, keep their local URLs relative to the importing
   stylesheet. Put any OFL notices under `assets/fonts/OFL-*.txt` beside the
   entry stylesheet. The plugin emits them under `licenses/<theme id>/`.
5. Add the id to the screenshot list in `packages/test-kit/config/theme-screens.json`.
   Extend the pair inventory test and declare the new CSS, font and license
   inputs in `turbo.json` and `.github/scripts/test-inputs.json`. Check the
   browser graph in the test-kit registration results.
6. Verify the theme checks and both application builds in GitHub Actions.
   Follow [the screenshot procedure](../test-kit/AGENTS.md#theme-screenshots)
   for both modes. Keep the prior themes' reference images unchanged and
   obtain approval for the new images before accepting them.
