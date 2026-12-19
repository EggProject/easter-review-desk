# @easter-review-desk-mcp/test-kit

The test support package of Review Desk. It lives in `packages/test-kit`, and its manifest name is
`@easter-review-desk-mcp/test-kit`.

## Purpose

The package holds the fixtures, the golden inputs and the harnesses of the real service, stdio and
Chrome tests. Its process launchers do not import a product package at runtime.

## Owns

- The Effect test helpers.
- The browser test helpers and the Chrome installation check.
- The stdio harness.
- The release verification helpers.
- The fixtures and the golden inputs.
- The Playwright suites under `browser/<feature>`, one folder per feature.
- The integration tests.
- The CI helper code and its tests.

## Does not own

- The behaviour the suites check. It belongs to the package that delivers it:
  `@easter-review-desk-mcp/server`, `@easter-review-desk-mcp/web`,
  `@easter-review-desk-mcp/mcp`, `@easter-review-desk-mcp/extension`,
  `@easter-review-desk-mcp/contract` or `@easter-review-desk-mcp/mark-engine`.
- The product code that a launcher starts. It runs as a real process from its own package.

## Layout

- `src/effect`, `src/browser` and `src/stdio`
- `fixtures/` and `goldens/`
- `browser/<feature>/`, one folder per suite, configured by `playwright.config.ts`
- `ci/` (`affected`, `browser`, `commits`, `release`)
- `test/`

`src/release-verification` and `integration/` do not exist yet.

## Chrome installation check

Run `bun run build` then `bun run extension:install-check` from `apps/extension`
on macOS. The product script starts `src/browser/extension-install/cli/index.ts`.
The check uses the unpacked build in `.output/chrome-mv3` and removes its temporary
profile on success, failure and termination signals.

Under `src/browser/extension-install/`:

- `cli/` starts and coordinates the check, resolves configuration and reports errors.
- `chrome/` validates the build and manages Chrome for Testing, profiles and waits.
- `macos/` drives Chrome windows, the extensions page and folder picker with cua-driver.
- `linux/` controls the desktop and folder picker for `browser/product-docs/walkthrough.ts`.
- `checks/` starts `browser/extension-install/serve.ts`, verifies the saved Desk address
  and side panel, and checks capture on the app, content and unrelated origins.

`test/extension-install/install-check.test.ts` runs the product command against invalid
builds and a missing Chrome executable. Run the Linux walkthrough with `test:docs`
in [an isolated Docker copy](../../docs/product/quickstart.md#automatikus-próba-dockerben).

## Entry points

- The package is entered through the export map of `package.json`:
  `@easter-review-desk-mcp/test-kit/<path under src>` resolves to `src/<path>.ts`.
- `playwright.config.ts` configures the browser suites, and each suite stands in `browser/<feature>/`.
- `bun run browser <feature>` starts a suite from the repository root.

## Commands

Run the package commands below from `packages/test-kit`.

- The whole test suite: `bun run test`.
- Single test scripts:
  - `bun run test:harness`
  - `bun run test:ci-affected`
  - `bun run test:commits`
  - `bun run test:ci-browser`
  - `bun run test:release`
  - `bun run test:stories`
  - `bun run test:claude-resume`
  - `bun run test:claude-long-follow`
  - `bun run test:docs`
- Typecheck: `bun run typecheck`.
- Lint: `bun run lint`.
- Build: `bun run build`.

The single test scripts run from the package folder, `packages/test-kit`.
`bun run browser <feature>` runs from the repository root and starts a suite of
`packages/test-kit/browser/<feature>/` in a real Chrome browser.

Run `bun run browser ci-browser-smoke` locally before merging every pull request whose browser
selection includes `ci-browser-smoke`. Include the passing output in the pull request for the
reviewer to check. Chromium reported `Failed to capture tab: image readback failed` in CI,
and 275 CI capture probes did not reproduce it, leaving the cause unmeasured. CI runs the cart
tests when the suite is selected, and the local run also checks the headed MV3 capture.

## Rules

- [The root AGENTS.md](../../AGENTS.md) and [the root REVIEW.md](../../REVIEW.md) hold the common
  rules. Follow them first.
- A launcher here starts the real service, the real stdio entry or the real Chrome. It does not
  import a product package at runtime.
- The browser container holds Bun, so a browser suite can start the real server of a product
  package: the suite launches the owner package's fixture entry
  (`<package>/test/<feature>/serve.ts`) with `startService` from
  `src/browser/service.ts`, and such an entry prints one JSON line and runs until the suite
  stops it.
- `playwright.config.ts` sets a device scale factor of 2. The `browser/html-viewer` suite runs at
  1 instead (`test.use({ deviceScaleFactor: 1 })`): at an emulated 2, Chromium 159 halves the
  viewport of an out-of-process frame (crbug.com/590505184, microsoft/playwright#44446), and the
  page fills only the top left quarter of the frame. The suite returns to the default once
  Chromium fixes it, and a check in it proves that the document width equals the frame width.
- Fixtures and golden inputs that several suites share stand in `fixtures/` and `goldens/` here.
- The code under test is never copied here.
