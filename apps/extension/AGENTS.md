# @easter-review-desk-mcp/extension

The Chrome companion of Review Desk. It lives in `apps/extension`, and its manifest name
is `@easter-review-desk-mcp/extension`.

## Purpose

The extension answers the picture requests of the Desk tab and sends live-page submissions to the
server. It is required for marking an HTML item, and only Chrome is supported.

## Owns

- The background service worker of the extension.
- The content scripts of the Desk pages and of live pages.
- The options page and the side panel.
- The capture of a picture of the visible tab.
- The configuration of the extension, including the server address.
- The extension build configuration.

## Does not own

- The Desk views. They belong to `@easter-review-desk-mcp/web`.
- The HTTP API, the store and the served application. They belong to
  `@easter-review-desk-mcp/server`.
- The schemas, the HTTP group types and the browser message contracts. They belong to
  `@easter-review-desk-mcp/contract`.
- The HTML anchoring and drawing code. It belongs to `@easter-review-desk-mcp/mark-engine`.
- Chrome installation checks, fixtures, golden inputs and test harnesses. They belong to `@easter-review-desk-mcp/test-kit`.

## Layout

- WXT discovers the service worker, both content scripts and the two HTML pages in
  `src/entrypoints/`. Each page keeps only its HTML and React mount here.
- `src/capture/` checks Desk requests and captures the visible tab. `src/config/`
  validates and stores the server address.
- `src/live/capture/` handles page access, marks, tab messages and pictures.
  `src/live/submit/` tracks Desk choices and builds and sends submissions.
  Keep both independent of screens and entrypoints.
- `src/screens/options/` and `src/screens/sidepanel/` own their views and styles.
  Share primitives through `@/components/ui/`. The alias `@/` resolves to `src/`.
- `test/` mirrors capture, config, live and screens. Shared fakes belong in
  `test/support/`. Production modules never import tests.

## Entry points

- `src/entrypoints/background.ts`
- `src/entrypoints/content.ts`
- `src/entrypoints/live-content.ts`
- `src/entrypoints/options/`
- `src/entrypoints/sidepanel/`
- `wxt.config.ts` is the build entry.

## Commands

Run the package commands below from `apps/extension`.

- The whole test suite: `bun run test`.
- After building, run `bun run extension:install-check` on macOS. It launches
  [the test-kit CLI](../../packages/test-kit/src/browser/extension-install/cli/index.ts)
  to load `.output/chrome-mv3` in Chrome for Testing with cua-driver. Keep test-kit
  imports out of the extension runtime.
- Typecheck: `bun run typecheck`.
- Lint: `bun run lint`.
- Build: `bun run build`.

A single test script, when the manifest has one, runs from the package folder,
`apps/extension`. `bun run browser <feature>` runs from the repository root and starts a
suite of `packages/test-kit/browser/<feature>/` in a real Chrome browser.

## Rules

- [The root AGENTS.md](../../AGENTS.md) and [the root REVIEW.md](../../REVIEW.md) hold the
  common rules. Follow them first.
- The messages between the extension and the Desk tab come from the contract package. This package
  adds no second copy of them.
- The marking of a live page and the framed viewer share one anchoring and drawing code. It comes
  from the mark-engine package, and no copy of it is written here.
- A Desk view is not written here, even when the extension opens it. It belongs to the web package.
