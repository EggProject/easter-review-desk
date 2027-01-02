# @easter-review-desk/extension

The Chrome companion of Review Desk. It lives in `apps/extension`, and its manifest name
is `@easter-review-desk/extension`.

## Purpose

The extension answers the picture requests of the Desk tab and sends live-page submissions to the
server. It is required for marking an HTML item, and only Chrome is supported.

## Owns

- The background service worker of the extension.
- The content scripts of the Desk pages and of live pages.
- The options page and the side panel.
- The extension configuration and the existing API key in `src/config/key.ts`.
- The extension build configuration.

## Does not own

- Chrome APIs and events. Use the public entries of `@easter-review-desk/chrome-integration`.
- Desk addresses, account selection and preferences. Use `@easter-review-desk/extension-sign-in`.
- Picture requests, replies and validation. Use `@easter-review-desk/page-capture`.
- Drafts, targets and submissions for each tab. Use `@easter-review-desk/tab-drafts`.
- The Desk views. They belong to `@easter-review-desk/web`.
- The HTTP API, the store and the served application. They belong to
  `@easter-review-desk/server`.
- The schemas, the HTTP group types and the browser message contracts. They belong to
  `@easter-review-desk/domain-schemas`, `@easter-review-desk/http-contract` and `@easter-review-desk/extension-messages`.
- The HTML anchoring and drawing code. It belongs to `@easter-review-desk/mark-target`, `@easter-review-desk/mark-anchor`
  and `@easter-review-desk/mark-drawing`.
- The shared test data in `@easter-review-desk/test-fixtures` and the launchers in
  `@easter-review-desk/browser-harness`. The test kit owns browser suites and golden inputs.

## Layout

- WXT discovers the service worker, both content scripts and the two HTML pages in
  `src/entrypoints/`. Each page keeps its HTML and React mount here.
  The side panel sets the window height in `src/entrypoints/sidepanel/height.css`.
- `src/config/` loads the public settings and connects the options page and panel
  to the existing Desk credentials. Keep key handling here.
- Use separate Chrome entries for the worker, the Desk bridge and the live page.
  WXT uses Acorn to distinguish injected browser arguments from its automatic imports.
- `src/screens/options/` and `src/screens/sidepanel/` own their views.
  Both use `src/screens/styles.css`.
  Import the same UI components as the web app. Keep only the screen layout and
  Chrome behavior here. Follow the [shared UI rule](../../AGENTS.md#shared-ui-components).
- `test/` mirrors capture, config, live, screens and theme. Shared fakes belong in
  `test/support/`. Production modules never import tests.

## Entry points

- `src/entrypoints/background.ts`
- `src/entrypoints/content.ts`
- `src/entrypoints/live-content.ts`
- `src/entrypoints/options/`
- `src/entrypoints/sidepanel/`
- `wxt.config.ts` is the build entry.

## Commands

GitHub Actions runs [CI](../../AGENTS.md#installation-and-ci). Only run a local check when needed to diagnose a specific problem.
The package commands below use `apps/extension` as the working directory.

- The whole test suite: `bun run test`.
- After building, run `bun run extension:install-check` on macOS. It launches
  [the browser harness CLI](../../packages/browser-harness/src/browser/extension-install/cli/index.ts)
  to load `.output/chrome-mv3` in Chrome for Testing with cua-driver. Keep test-only
  imports out of the extension runtime. Select the U.S. keyboard layout first and
  leave the test window in focus. For permission, focus and folder selection, see
  [the macOS picker procedure](../../packages/test-kit/AGENTS.md#macos-folder-picker).
- Typecheck: `bun run typecheck`.
- Lint: `bun run lint`.
- Build: `bun run build`, or `bun run build:extension` from the repository root.
- ZIP: `bun run zip`, or `bun run zip:extension` from the repository root. [WXT](https://wxt.dev/guide/essentials/publishing)
  builds the extension and packs `.output/chrome-mv3` into `.output/review-desk-chrome-extension.zip`.
  The [release](../../.github/merge.md#releases) sets `REVIEW_DESK_EXTENSION_VERSION`, which becomes the version of the
  manifest. Without it the version is 0.1.0. Keep the file name the same in every version, because the
  download link of the manual names it.

A single test script, when the manifest has one, runs from the package folder,
`apps/extension`. `bun run browser <feature>` runs from the repository root and starts a
suite of `packages/test-kit/browser/<feature>/` in a real Chrome browser.
Follow [cleanup and recovery](../../.github/merge.md#cleanup-and-recovery) for browser
images, build caches, evidence copies and temporary worktrees.

## Rules

Follow the root type assertion ban and unit test every exported type guard as specified there.

- [The root AGENTS.md](../../AGENTS.md) and [the root REVIEW.md](../../REVIEW.md) hold the
  common rules. Follow them first.
- The messages between the extension and the Desk tab come from `@easter-review-desk/extension-messages`. This package
  adds no second copy of them.
- The marking of a live page and the framed viewer share one anchoring and drawing code. It comes
  from the three marking packages listed above.
- A Desk view is not written here, even when the extension opens it. It belongs to the web package.

## Client migration

The React mounts, shared shadcn controls and key-based preferences
below apply until their respective replacements land. Use Effect UI and CSS
theme variables for migrated pages. Import each control from its own package
shared with the web client. Final builds contain only EggProject, without
React, shadcn, their translation adapters or build plugins.

Both pages start with the connection's saved mode and language. An empty
cache starts dark and Hungarian. Apply each first successful account read
independently. An unset mode follows the system. Keep both pages free of
theme, mode and language selectors.

For [sign-in](../../openspec/changes/modernize-review-desk/specs/extension-sign-in/spec.md),
keep the saved Desk address. Delete the extension's obsolete keys for every
origin before any request. Never send them. Preserve other clients' keys.
Offer one sign-in button and use Desk authentication and consent. Follow the
[server access rules](../server/AGENTS.md#extension-access-after-migration)
on both the initial language read and each refresh.

## Theme

The options page and side panel share `src/screens/styles.css`. It imports
`@easter-review-desk/theme-styles/index.css`. Only the side panel uses the full height of its window. Keep the font and text size on `#root` to override Chrome's
extension page defaults. The shared base supplies the alert border. The error text keeps
the destructive colour.

WXT uses the plugin from `theme-boot` to load an external `theme-boot.js` before the page modules, as
required by Manifest V3. With an empty cache both pages start in EggProject dark.
After the first successful connection, an unset mode follows the system. The theme registry
owns the two localStorage keys used before the first paint. Neither extension
page has its own theme or mode selector.

`@easter-review-desk/extension-sign-in/preferences` reads the full contract object
through the current Desk connection. Each page uses one event stream. A snapshot or a preferences notification triggers
a fresh read. Only the newest successful response for the current connection applies.
An unavailable server or invalid response leaves the current appearance intact.

Register each new setting in `@easter-review-desk/extension-sign-in/follow` with its apply, clear and
dispose operations. Apply receives undefined on startup to restore the local cache.
A local address or API key change clears all registered caches before reading again.
Dispose releases listeners and invalidates outstanding reads.

## Language

The options tab and the panel use `@easter-review-desk/i18n/react` and the same UI
components as the web app. Both start with the last language in local Chrome
storage, defaulting to Hungarian. The connected user controls the language
from the web app. Keep the listener in `@easter-review-desk/extension-sign-in/language` active
before the first storage read. A language change updates the page title and
document language without resetting drafts, settings or the active tab.

The submit and event stream modules report typed failures. Keep failure data
in the draft so the panel can translate a displayed error again when the
language changes. Never render a raw response body, server message or exception.
The shared catalogue bundle belongs to the two extension pages. Keep the
content scripts independent of i18next and preserve the host page language.

## Connection and drafts

The legacy standalone options tab saves a validated HTTP(S) address and the API key
together. The open panel follows changes to either setting through
`chrome.storage.onChanged`. Discard stale responses and selections when the
connection changes. Keep the submission link tied to the receiving Desk.

The panel keeps each draft in memory for its tab. Switching tabs pauses
drawing and preserves notes, pictures and targets. Closing a tab, navigating
to a different URL or successfully submitting clears the corresponding draft.
Keep mark numbering in sync with the live overlay when a card is removed.

## Desk bridge script

`content-scripts/content.js` runs in every frame of every matching page, so it stays
independent of the Effect runtime. It checks the messages of the page and of the worker
with the type guards of `@easter-review-desk/extension-messages/guard`, which accept
exactly what the schemas accept.

## Live content script

Keep the unlisted `live-content.js` independent of the Effect runtime. The worker registers
the script using the validated settings. WXT supplies the decoded `holdInputWhileDraft`
boolean through Vite's `define` during the build.

The internal panel-to-page commands use one Zod Mini schema in
`@easter-review-desk/page-capture/panel-message`. Senders use the inferred type. The receiver checks the
sender and decodes each command before acting on it. Use the contract's ID limit and the
mark-drawing palette for validation. Other live messages retain their Effect schemas.

## Public extension settings

Edit `config.json`, run `bun run build` and reload the unpacked extension and
affected tabs. Keep secrets out. At build time, `src/config/settings.ts` passes the public JSON to
`@easter-review-desk/extension-sign-in/settings` for Effect Schema validation. Every key is required. Unknown keys,
unsupported values and conflicting settings fail the build. Lists are nonempty
and contain no duplicates. A plugin in `wxt.config.ts` replaces that module with
the decoded values, so the built scripts hold plain values and no decoder. It
keeps one export, `config`: a runtime module cannot import anything else from it.

| Setting | Meaning and supported values |
| --- | --- |
| `browser` | Only `chrome`. WXT fixes Manifest V3 and writes `.output/chrome-mv3`. |
| `hostPermissions` | Exactly `["<all_urls>"]` for visible-tab capture without a toolbar gesture. |
| `permissions` | Exactly `storage`, `sidePanel`, `scripting` and `identity`, in any order. |
| `storageArea`, `addressKey` | Compatibility requires `local` and `deskServerUrl`. The user supplies the Desk address in Options. The adapter reads and writes the existing Chrome local value. A rebuild neither supplies an address nor clears one. |
| `reconnectMs` | Integer delay after a failed choice stream, 0 to 2147483647 milliseconds inclusive. Zero requests an immediate retry. |
| `protocols`, `matches` | Enable `http:`, `https:` or both. Use the corresponding `http://*/*` and `https://*/*` patterns, or a single `*://*/*` for both. The bridge and live registration share the same patterns. |
| `excludedHosts` | Exact canonical ASCII hostnames in lower case without ports (up to 253 characters and 63 per label). Include `chromewebstore.google.com`. |
| `restrictedHost`, `restrictedPath` | Keep `chrome.google.com` separate from whole-host exclusions. The case-sensitive pathname prefix must cover `/webstore`. Any nonempty prefix of that path including `/` is valid. |
| `runAt` | Both scripts use `document_start`, `document_end` or `document_idle`. |
| `liveScript` | WXT emits the unlisted entry as `live-content.js`. Only that file is supported. |
| `persistAcrossSessions` | Boolean controlling whether Chrome retains the live registration across sessions. The worker updates changed registration options on startup. |
| `openPanelOnActionClick` | Boolean enabling the toolbar action to open the side panel. |
| `allFrames`, `matchOriginAsFallback` | Booleans for bridge injection into matching subframes and matching the initiating origin for related frames. |
| `noScriptStartedPostMessage` | Boolean suppressing WXT's bridge startup message when true. |
| `holdInputWhileDraft` | Boolean passed to mark-target to hold page input during a live draft. |

The Manifest V3 build requires Chrome 148 or later and uses `structured_clone` for messages.
Record `chrome.runtime.id`, `chrome.identity.getRedirectURL()` and `chrome.permissions.getAll()`
in each isolated installation. The unpacked ID depends on the folder. Keep the installation
in place when updating it so Chrome retains its ID and settings.

Keep compiler settings in `tsconfig.json`. It extends `../../tsconfig.base.json`,
loads vite/client, chrome and node types, includes `../../scripts/quality/empty.ts`
through `files`, and excludes node_modules, .output and .wxt. The `@/*` path
maps to `./src/*`. The build entry `@easter-review-desk/extension-sign-in/source` derives WXT's source
directory and Vitest's absolute alias target from that mapping.
