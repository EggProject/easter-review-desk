# @easter-review-desk-mcp/extension

The Chrome companion of Review Desk. It lives in `docs/extension/product`, and its manifest name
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
- The install helper under `scripts/install-in-chrome/`.
- The extension build configuration.

## Does not own

- The Desk views. They belong to `@easter-review-desk-mcp/web`.
- The HTTP API, the store and the served application. They belong to
  `@easter-review-desk-mcp/server`.
- The schemas, the HTTP group types and the browser message contracts. They belong to
  `@easter-review-desk-mcp/contract`.
- The HTML anchoring and drawing code. It belongs to `@easter-review-desk-mcp/mark-engine`.
- Fixtures, golden inputs and test harnesses. They belong to `@easter-review-desk-mcp/test-kit`.
- The opening of the Chrome window. It belongs to `@easter-review-desk-mcp/mcp`.

## Layout

- `entrypoints/`, with `background.ts`, `content.ts`, `live-content.ts`, `options/` and
  `sidepanel/`
- `lib/capture`, `lib/config` and `lib/live/capture`
- `scripts/install-in-chrome/`: the install check that `bun run extension:install-check` runs. It
  starts Chrome for Testing with a temporary profile, loads the unpacked build through the
  extensions page with cua-driver clicks aimed at elements, opens the side panel, saves the Desk
  address on the options page, checks the picture capture on three fixture origins, and removes the
  profile on every exit, a signal included.
- `test/capture` and `test/live/capture`
- `wxt.config.ts`, the build configuration. The build uses WXT.

## Entry points

- `entrypoints/background.ts`
- `entrypoints/content.ts`
- `entrypoints/live-content.ts`
- `entrypoints/options/`
- `entrypoints/sidepanel/`
- `wxt.config.ts` is the build entry.

## Commands

Run the package commands below from `docs/extension/product`.

- The whole test suite: `bun run test`.
- The manifest has no single test script. The install check is
  `bun run extension:install-check`.
- Typecheck: `bun run typecheck`.
- Lint: `bun run lint`.
- Build: `bun run build`.

A single test script, when the manifest has one, runs from the package folder,
`docs/extension/product`. `bun run browser <feature>` runs from the repository root and starts a
suite of `packages/test-kit/browser/<feature>/` in a real Chrome browser.

## Rules

- [The root AGENTS.md](../../../AGENTS.md) and [the root REVIEW.md](../../../REVIEW.md) hold the
  common rules. Follow them first.
- The messages between the extension and the Desk tab come from the contract package. This package
  adds no second copy of them.
- The marking of a live page and the framed viewer share one anchoring and drawing code. It comes
  from the mark-engine package, and no copy of it is written here.
- A Desk view is not written here, even when the extension opens it. It belongs to the web package.
