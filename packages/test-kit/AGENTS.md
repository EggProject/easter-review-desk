# @easter-review-desk/test-kit

The test support package of Review Desk. It lives in `packages/test-kit`, and its manifest name is
`@easter-review-desk/test-kit`.

## Purpose

The test kit owns the Chrome and integration suites and their recorded inputs.
Use [browser-harness](../browser-harness/AGENTS.md) to start a real process or Chrome,
[test-fixtures](../test-fixtures/AGENTS.md) for shared samples and listeners,
[browser-inputs](../browser-inputs/AGENTS.md) to trace runtime files and
[planner-tests](../planner-tests/AGENTS.md) to verify CI selection.

## Owns

- The probes for the Chrome installation check.
- The release verification helpers.
- The fixtures and the golden inputs.
- The Playwright suites under `browser/<feature>`, one folder per feature.
- The integration tests.
- The CI helper code and its tests.

## Does not own

- The behaviour the suites check. It belongs to the package that delivers it:
  `@easter-review-desk/server`, `@easter-review-desk/web`,
  `@easter-review-desk/extension`,
  `@easter-review-desk/domain-schemas`, `@easter-review-desk/http-contract`,
  `@easter-review-desk/frame-messages`, `@easter-review-desk/extension-messages`,
  `@easter-review-desk/mcp-contract` or `@easter-review-desk/mark-target`, `@easter-review-desk/mark-anchor`
  and `@easter-review-desk/mark-drawing`.
- The product code that a launcher starts. It runs as a real process from its own package.

## Layout

- `fixtures/` and `goldens/`
- `browser/<feature>/`, one folder per suite, configured by `playwright.config.ts`
- `ci/` holds browser, audit, commit and release checks and the CI comparison document.
- `test/`

## Chrome installation check

Run `bun run build` then `bun run extension:install-check` from `apps/extension`
on macOS. The product script starts `packages/browser-harness/src/browser/extension-install/cli/index.ts`.
The check uses the unpacked build in `.output/chrome-mv3` and removes its temporary
profile on success, failure and termination signals.

Under `packages/browser-harness/src/browser/extension-install/`:

- `cli/` starts and coordinates the check, resolves configuration and reports errors.
- `chrome/` validates the build and manages Chrome for Testing, profiles and waits.
- `macos/` drives Chrome windows, the extensions page and folder picker with cua-driver.
- `linux/` controls the desktop and folder picker for `browser/product-docs/walkthrough.ts`.
- `checks/` starts `browser/extension-install/serve.ts`, verifies the saved Desk address
  and side panel, and checks capture on the app, content and unrelated origins.

`test/extension-install/install-check.test.ts` runs the product command against invalid
builds and a missing Chrome executable. Run the Linux walkthrough with `test:docs`
in [an isolated Docker copy](../../docs/product/quickstart.md#automatikus-próba-dockerben).

### macOS folder picker

Use the U.S. keyboard layout during the check. The driver sends the physical slash
key, which typed a dash on a Hungarian layout. The check reads the layout and
leaves it unchanged. Allow visible control before running the check. Leave the
keyboard and pointer to that single controller until it exits.

1. Target only the Chrome for Testing PID from the log and its new `Open` window.
   Wait for Chrome to finish launching before subscribing to accessibility events.
   Use [bring_to_front](https://cua.ai/docs/cua-driver/reference/mcp-tools/apps-windows-and-screen)
   to keep the picker active across calls. Require the exact window to be
   verified, focused and unobstructed. A single foreground key can restore the
   previous app immediately.
2. On a fresh picker send `/` in the foreground. If the Search field has focus
   during manual diagnosis, capture the same window with `get_window_state` in one
   named session. In one [run_steps](https://cua.ai/docs/cua-driver/reference/mcp-tools/click-and-type)
   call, click a harmless folder row using the current screenshot's pixel coordinates,
   then send `press_key` with `key: "/"`. Use `delivery_mode: "foreground"` for both.
   A sidebar selection alone can leave keyboard focus in Search. Refresh the
   screenshot after any change of view. Never reuse coordinates from another run.
3. Inspect the new window. Require an `AXSheet` named `GoToWindow` and an
   `AXTextField` containing exactly `/` before setting the absolute build path.
   Stop if either is missing. Command-Shift-G can reach Chrome Find or just select
   a row beginning with G. A successful key dispatch does not verify its effect.
4. Read the path back, send foreground Return to that field and wait for the sheet
   to disappear. For manual steps, use a fresh element token from the same session.
   Verify `Where:` shows the build folder name before clicking `Select`. Check the
   loaded extension card and toolbar icon. Pin the action only if it is unpinned.

## Entry points

- Import shared helpers through the owning package’s explicit exports.
- `playwright.config.ts` configures the browser suites, and each suite stands in `browser/<feature>/`.
- `bun run browser <feature>` starts a suite from the repository root.

## Commands

GitHub Actions runs CI, and [the root guide](../../AGENTS.md#installation-and-ci) says which checks run locally.
The package commands below use `packages/test-kit` as the working directory.

- The whole test suite: `bun run test`.
- Single test scripts:
  - `bun run test:harness`
  - Run `bun run test:ci-affected` from `packages/planner-tests`. The root check and this package each use a generated Vitest config and a distinct `.turbo/vitest-report.json`. The digest in `REVIEW_DESK_TEST_SELECTION` binds each cached report to the selected files.
  - `bun .github/scripts/check/task-inputs.ts` from the root compares the files that `tsc` reads with the inputs in `turbo.json`, for every lint and typecheck task that the summaries in `.turbo/runs` show as executed. For a test task the hosted runner itself fails when a changed file that selected a test is not one of the inputs.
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

### Recording goldens

A golden changes only through an explicit update run from the repository root, for example
`mise exec -- bun run browser <suite> --update-snapshots=changed`. Playwright also accepts `all`,
`missing` and `default`, and `-u` without a value means `changed`.

- `scripts/browser/update-snapshots.ts` refuses every mode other than `none` when `CI=true` or
  `REVIEW_DESK_VERIFIED_INSTALL` is set. It stops before the prebuild and Docker start.
- An update run adds `--grep-invert` with `goldenReaderTag` from `packages/browser-harness/config/shared.json`, so the specs
  with that tag, which read goldens as their inputs, do not run while goldens are written. The run
  refuses a `--grep-invert` of its own.
- The run writes into its private checkout. Whatever its exit code, `scripts/browser/keep-goldens.ts` then copies
  `goldens/<suite>` back into the checkout and prints each file as added, updated or unchanged,
  followed by the exit code. Review the change with `git diff` before committing it.
- Without the flag `playwright.updateSnapshots` is `none`: a missing golden fails and nothing is
  written. A negative check uses `not.toHaveScreenshot`, which never writes.
- Goldens depend on the platform of the browser image, so record them on the platform of the hosted
  browser job, linux/arm64.

### Shared browser results

A build machine runs the affected suites on linux/amd64 and shares them through the remote Turbo cache.
`REVIEW_DESK_VERIFIED_INSTALL` names the platform and is part of the key. Each task keeps its Playwright report in
`.turbo/browser-report-<suite>.json`. The comparisons allow no differing pixel, so a suite whose
picture depends on the processor fails there and runs in its hosted job on linux/arm64.
With `REVIEW_DESK_BROWSER_REUSE` set, the script of a suite ends at once without a report. The `gates` job
sets it to ask the cache without running a browser. Three suites are never shared and have `cache: false`:
`docker-deploy` builds an image and starts containers, `theme-screens` requires linux-arm64, and three tests of
`review-flows` compare digests of pictures recorded on linux/arm64.

GitHub Actions distributes suites from up to four logical browser groups by
test count. Large suites split at file boundaries. Headed smoke stays together.
`planner.hostedBrowserTestsPerGroup` sets the target test count. The required
job names range from `verify (1)` through `verify (12)` and `browser (1)` through
`browser (16)`, matching `planner.maxHostedVerificationGroups` and
`planner.maxHostedBrowserGroups`. A job-level `if` skips each unassigned number
before a runner starts. Both `CI complete` and `merge-pr.ts` compare the results
with the plan. Selected jobs must report `success` and all others `skipped`.
Check that each selected file appears exactly once across
the Playwright reports of the jobs and the shared suites, which the `gates` log names and replays. When selected,
`ci-browser-smoke` runs including the headed capture, on the build machine or in the browser matrix.
Retain its complete passing output with the headed MV3 result and input revisions in the PR.
The launcher removes its isolated Buildx builder and cache after each build.
The standalone owner removes the image after Playwright exits. Each hosted browser job
releases its image when its group ends. Supplied images
belong to the caller. Standalone runs print a `Browser evidence` path only for new
or changed evidence. The separate `Browser artifacts` path holds Playwright traces
and screenshot differences. By default standalone runs retain traces on failure.
An explicit `--trace` mode, including `--trace=off`, takes precedence. The launcher
replaces `--output <dir>` and `--output=<dir>` with one fresh directory in the
private checkout. Use the printed `Browser artifacts` path on the host.
Keep the required files and remove those private copies following
[cleanup and recovery](../../.github/merge.md#cleanup-and-recovery).

### Theme of the browser suites

A suite whose goldens, prototype references, colour checks or evidence screenshots show a product page
selects the theme they were recorded in, `pinnedTheme` from `packages/browser-harness/config/shared.json`, before its first navigation.
`packages/browser-harness/src/browser/pinned-theme.ts` provides the means:

- `test` overrides the Playwright `context` fixture, so every page of the test starts with the theme. Import it
  instead of the `test` of `@playwright/test` and extend it in the suite fixtures.
- `pinTheme` selects the theme in a context or page that the suite creates itself with `browser.newContext`
  or `browser.newPage`.
- `pinChrome` selects it in a Chrome launched with the product extension: its web pages, and the extension
  origin through `options.html` before the side panel opens.

A suite that renders no product page, or records nothing of its look, stays theme-independent.
`ci/browser/registration.test.ts` lists the selecting suites, and issue #533 gives the reason for each other suite.

### Configuration ownership

Keep each setting in the package that reads it. The launcher reads
`shared.json` and `extension-install.json` from `packages/browser-harness/config/`.
The `extension-flows`, `prototype`, `review-flows` and `server-restart` fixtures read
their JSON files from `packages/test-fixtures/config/`. Other suites read
`packages/test-kit/config/<suite>.json` through their own `browser/<suite>/config.ts`.
Decode unknown input with Effect Schema. Require every field, reject excess keys at every
level and check types and bounds. Empty objects reserve paths until migration.
Pass typed values into reusable helpers so importing another suite's helpers
does not load its settings. Register any unavoidable cross-suite decoder and
JSON reads in Turbo and the browser registration tests before sharing them.

T2 owns `packages/browser-harness/config/extension-install.json` and the checker under
`packages/browser-harness/src/browser/extension-install/`. It also coordinates installation fixture
settings with T6. Installation runs separately from Playwright. T3 through T12
own their allocated suites. Keep product settings in the owning application.

### Shared command settings

Edit `packages/browser-harness/config/shared.json`. The package decodes all sections through
`packages/browser-harness/src/config.ts` at startup. All fields except `playwright.workers` are required. Unknown fields fail validation.
Positive integers below are limited to 2,147,483,647.

- `vitestWorkers` sets the worker limit for each of MCP, server and test-kit.
  It defaults to 2 and accepts integers from 2 through 2147483647.
- `profileRetries` bounds attempts after a failed extension profile removal.
  The default is 3 and the minimum is zero.
- `display` supplies the Xvfb executable and screen geometry for the test display.
- `playwright` uses `testDir` (`./browser`, a ./ relative directory),
  `outputDirectoryName` (`review-desk-browser`, one child of the system temporary directory)
  and `snapshotPathTemplate` (`goldens/{testFileDir}/{arg}{ext}`, a relative folder
  followed by those tokens). Use letters, digits, underscores, hyphens and internal dots
  for directory names. Keep the suite directory aligned with the root browser command.
  Optional `workers` is a positive integer. When omitted, standalone runs use
  Playwright’s default. GitHub Actions sets `--workers` from the runner’s available
  parallelism and verifies the reported worker count. CI permits one attempt.
  `reporter` defaults to `list` and also accepts `line` or `dot`. CLI overrides still apply.
  `updateSnapshots` must be `none`, so only an explicit update run writes a golden.
- `pinnedTheme` (`eggproject`) is the theme that the look-pinning suites select. It is a lowercase
  theme id. `packages/browser-harness/src/browser/theme.ts` refuses an id the theme registry does not list.
- `goldenReaderTag` (`@golden-reader`) tags the specs that read goldens. An update run leaves
  them out. It is `@` and a lowercase letter, followed by lowercase letters, digits and hyphens.
- `browser.viewport.width` and `height` are positive integer CSS pixels (1440 by 900).
  `deviceScaleFactor` is a finite positive ratio (2). Playwright test overrides and
  the extension launcher's explicit scale take precedence. Batch results and review changes
  use the shared viewport for their default desktop cases. Review send checks the viewport
  and scale before capture. Keep both aligned with independent screenshot goldens.
  See the Chromium exception below.
- `fixtures.scheme` must be `http`. Set `host` to a numeric IPv4 loopback address
  (`127.0.0.1` in 127/8). Both form the probe address.
  The browser asset server reserves a free port with `assetPort` set to zero.
  The static server uses `port` (0 assigns a free port, otherwise 1 through 65535).
  Batch editor, marking, results, review changes and review frame use this host and port.
  Leave the port at zero for concurrent servers.
- `harness` requires the Vitest arguments `isolation` (`--isolate`), `serial`
  (`--no-file-parallelism`), `reporter` (`--reporter=json`) and `outputFile`
  (`--outputFile`). Each isolated run supplies its own temporary report path.

### Browser evidence settings

Edit the file listed under [configuration ownership](#configuration-ownership).
All fields are required. Paths start
under the repository's `docs/evidence/`. Use one or more directory segments
with a trailing slash. Segment names and PNG stems accept letters, digits,
underscores and hyphens. Screenshot destinations include the directory and
a filename ending in `.png`.

- `arrival-notification.probeBase` defaults to `/probe/` for the arrival and
  live-state bundles. Use a slash at each end and the directory segment rules
  above. The first segment cannot be api. The clock service path stays fixed.
- `arrival-notification` uses `remoteHost` (review-desk.remote, a lowercase dotted DNS
  name outside localhost). Chrome maps it to the shared fixture host. Both
  origins use the actual listening port. `evidenceDirectory` defaults to
  `issue-43/`. The distinct PNG names `unchangedView`, `counterOnly` and
  `notificationOpen` default to unchanged-view.png, counter-only.png and
  notification-open.png.
- `assembled-mcp` writes to `evidenceDirectory` (`issue-78/assembled-mcp/`).
  It shares the fixture host and port with the arrival proxy and the first
  server-restart launch. Zero requests a free port. Restart reuses the bound port.
- `live-state` writes to `evidenceDirectory` (`issue-42/`). Its `viewport.width`
  and `viewport.height` are positive signed 32-bit CSS pixel counts (1400 by 440)
  for each desk in the synchronized capture.
- `server-restart.prototypeMaxBufferBytes` limits the rasterizer process output
  in bytes (8388608, positive signed 32-bit integer). The review flow
  upload fixture uses the same limit.
- `server-restart` uses `correctionScreenshot` (`issue-437/stories-correction.png`),
  `restartDirectory` (`issue-35/`) and `videoDirectory` (`issue-418/`).
- `session-announcement` writes to `evidenceDirectory` (`issue-67/`).
  `assignmentBase` (`/assignment/`) is a slash-delimited absolute URL path
  with the same segment rules. The first segment cannot be api, assets or probe.
- `sse-reconnect` uses `screenshot` (`issue-34/sse-reconnect.png`).

### Docker deployment suite

`bun run browser docker-deploy` runs `browser/docker-deploy/` against the app
image of `apps/deploy`. Turbo supplies the web, server frame and extension
builds. The test-kit prebuild requires no Docker endpoint. Only the browser
step uses [Buildx named contexts](https://docs.docker.com/reference/cli/docker/buildx/build/#build-context)
to substitute the prebuilt web and frame for the Dockerfile's `build` stage.
The launcher reads the app command and health check from `composeFile` and
the local values from `envFile`. It verifies the image ID and platform, creates
a private network under `projectPrefix` and passes the app template to the
Playwright container through `targetVariable`. Each test binds both loopback
proxies on OS-assigned ports and holds the sockets until cleanup. The Engine
API creates an app named with the `service` prefix on that network with its
own data directory and no published ports. The app listeners and origins
use the reserved ports. The spec starts and restarts the app through `socket`.
Each time it waits
for `started` followed by `healthy`. Loopback proxies keep Chrome in a secure
context at the configured origins. The launcher removes the app containers, private network,
image tag and data when Playwright exits. It records a private label before network
creation and releases only the matching network by full ID, even after a lost response.
`scaleFlag` gives Chrome the native scale that matches the
emulated one. Screenshots go to `evidenceDirectory` (`issue-516`).

## Rules

Follow the root type assertion ban and unit test every exported type guard as specified there.

- [The root AGENTS.md](../../AGENTS.md) and [the root REVIEW.md](../../REVIEW.md) hold the common
  rules. Follow them first.
- A launcher here starts the real service or Chrome. It does not
  import a product package at runtime.
- The browser container holds Bun, so a browser suite can start the real server of a product
  package: the suite launches the owner package's fixture entry
  (`apps/server/test/<feature>/browser.ts`) with `startService` from
  `@easter-review-desk/browser-harness/browser-harness`, and such an entry prints one JSON line and runs until the suite
  stops it.
- `playwright.config.ts` sets a device scale factor of 2. Suite owners T6, T7 and T10
  retain explicit scale overrides of 1. The `browser/html-viewer` suite runs at
  1 through `options.deviceScaleFactor`. At an emulated 2, Chromium 159 halves the
  viewport of an out-of-process frame (crbug.com/590505184, microsoft/playwright#44446), and the
  page fills only the top left quarter of the frame. The suite returns to the default once
  Chromium fixes it, and a check in it proves that the document width equals the frame width.
- Fixtures and golden inputs that several suites share stand in `fixtures/` and `goldens/` here.
- The code under test is never copied here.

### Capture and frame suites

Run the browser command above with the file stem as the feature. Run the
installation check separately on macOS. Run `bun run test:harness` here for
configuration checks. Fields ending in `Ms` are positive integer milliseconds.
Integer settings range from 1 through 2147483647. Tolerances are exclusive
CSS pixel bounds greater than zero and at most one.

- `config/chrome-driver.json` sets `evidenceDirectory` for issue 18.
- `packages/browser-harness/config/shared.json` sets `caret` (hide or initial, initially hide)
  for Playwright screenshot expectations and direct cart screenshots.
  In `config/ci-browser-smoke.json`, `evidenceFile` names the issue 81 PNG with a basename of letters, digits,
  underscores or hyphens.
- Shared `extensionBuild` resolves under `apps/extension/`. Use letters, digits, underscores, dots or hyphens in nonempty
  segments without traversal. `config/extension-capture.json` sets `evidenceDirectory` for issue 58.
- `config/frame-messages.json` sets `rectangleTolerancePx` (1) for outline geometry and
  `historyExcludedArgument` for the Chrome default flag to omit on history
  restore (two hyphens followed by lowercase hyphenated words, digits allowed
  after the first letter). `evidenceDirectory` targets issue 57.
  `width` and `height` (1400 by 1300 integer CSS pixels) also size extension
  capture and HTML error pages. HTML error and frame tests share
  `pointerSteps` (8 integer mouse movements), `deviceScaleFactor` (positive
  finite ratio, initially 1) and `colorScheme` (light, dark or no-preference,
  initially light) where they override the browser defaults.
- `config/html-capture-errors.json` sets `pointerTolerancePx` (1)
  for the last move. Keep `errorsDirectory`, `pendingDirectory` and
  `reasonsDirectory` distinct (issues 285, 286 and 287).

Evidence directories use `../../../../docs/evidence/issue-N/` relative to the
consuming spec with a positive decimal issue number and no leading zeros.
The fixture manifests retain version, permissions, script names, match patterns
and injection timing.


### HTML browser settings

Run `bun run browser <suite>` from the root. The five HTML suites use
`packages/test-kit/config/<suite>.json`. Edit this file before launch. They
require `evidenceDirectory`, one child of `docs/evidence/` starting with a
letter, digit, underscore or hyphen and allowing dots thereafter. Use a fresh
directory for alternate runs. Screenshot names stay fixed. Each suite pins
`deviceScaleFactor` to 1 for Chromium frame measurements. The shared scale
remains 2. Serving inherits the headed Playwright setting.

Viewport objects have positive integer `width` and `height` in CSS pixels.
The default `viewport` is 1400 by 1300 except for the viewer. Counts and step
counts are positive signed 32-bit integers.
Distances and tolerances in pixels accept finite nonnegative numbers.
`colorScheme` selects light (default) or dark for capture, variants and viewer.
`screenshotScale` selects css (default) or device for capture and variants.
Capture and variant mark servers use `disableLogger` (boolean, true) for
HTML requests and Vite `logLevel` (warn, info, error or silent, initially warn).
The shared loopback host serves the fixtures. The HTML origin needs its own
free port, distinct from the Desk.

- `html-anchor` writes to `issue-53`. The inclusive selector length in UTF-16
  code units runs from `minSelectorLength` (1) through `maxSelectorLength`
  (4000). The inclusive frame width range runs from `minFrameWidthPx` (389)
  through `maxFrameWidthPx` (390). Both ranges use positive ordered integers.
  `edgeTolerancePx` (0.03) bounds overlay error and `widthTolerancePx` (1)
  bounds zoomed window error. `zoomLevels` is a nonempty list of distinct
  Chrome factors from 0.25 through 5 (0.67, 0.9, 1.1, 1.25, 1.5, 2, 3).
  `pinchViewport` is 1600 by 1100. `pinchScale` is finite and greater than
  one (2), and `resetScale` restores the unscaled page (1).
- `html-mark-capture` writes to `issue-59`.
  `zoomViewport` (2100 by 1500) must be 150% of the normal width.
  `shortViewport` (1400 by 600) must be shorter and `mobileViewport`
  (360 by 900) narrower than both the normal viewport and the fixed
  390 px frame. The preview must be narrower than
  the mobile viewport. `cropTolerancePx` (1) includes the limit.
  `precision` selects decimal places for geometry comparisons (0, integer
  from 0 through 100). `selectionSteps` (6) and `cancelSteps` (8) control
  pointer moves. `animations` must stay disabled.
- `html-serving` writes to `issue-54`.
- `html-variants` writes to `issue-56`.
  `summaryTolerancePx` (2) bounds the bottom edge gap.
  `unrouteBehavior` controls pending handlers at teardown (ignoreErrors
  by default, also wait or default).
- `html-viewer` writes to `issue-55`. The desktop `viewport` is 1400 by 900
  with width at least 900.
  Inclusive tolerances are `fitTolerancePx` (2) for the pane fit,
  `documentTolerancePx` (1) for document versus frame and `panelTolerancePx`
  (1) for the 55/45 split. Both panels must overflow by more than
  `minOverflowPx` (20), greater than the end-of-scroll allowance
  `scrollTolerancePx` (2). The upward drag covers `dragPx` (110 positive
  integer pixels) in `dragSteps` (10). The upper share must drop by more
  than `minRatioChange` (0.05, at least zero and below 0.55).

### Image-pair command settings

Run `bun run browser image-pair` from the root. Edit `config/image-pair.json`
for this suite. Its checked-in values use the light EggProject theme. All fields are
required and extra keys fail. Counts are positive signed 32-bit integers.
Distances are finite CSS pixels. Strict absolute errors must be positive.
Inclusive tolerances and minimum movements may be zero.

- `evidenceDirectory` resolves from the suite module. Use a relative directory
  ending in a slash, with optional leading parent segments and names containing
  letters, digits, underscores, hyphens and internal dots. The default writes the
  four named PNGs under issue 46. Use a disposable checkout for evidence runs.
- `colorScheme` selects light, dark or no-preference. Shared settings supply
  the normal viewport, scale and fixture host and port.
- `build.directory` names a child of the temporary project. Use letters, digits,
  underscores and hyphens, excluding node_modules in any case. Vite requires
  `outputFlag` to be `--outDir` and `cleanFlag` to be `--emptyOutDir` here.
- `viewport.height` applies to the width sweep, golden fit and suite widths.
  Widths and height are counts. Use descending `wide` (mismatch and modes),
  `desktop` (sticky and warning evidence), `wrapped` (resize) and `mobile`
  (narrow sticky). `warning` must be narrower than the shared viewport.
  The golden fit width and narrow evidence dimensions stay in the prototype data.
- `drag.segmentSteps` and `centeredSteps` count pointer events per drag segment
  and centered gesture. `insetPx` is a nonnegative visible-edge inset.
  `dividerMinPercent` and `dividerMaxPercent` must strictly surround the
  three-quarter target within 0 to 100. `handlePx` bounds handle alignment.
  `draftRatio`, `savedRatio` and `frameRatio` bound normalized position and
  size errors for draft, persisted mark and rendered frame, strictly between 0 and 1.
- `fade.greenOverRed` and `greenOverBlue` are exclusive channel difference
  minima (integers 0 to 254). `fade.backgroundRgb` gives the exact red, green
  and blue channels of the background below the shorter picture at full fade.
  Supply three integers from 0 to 255. The light theme uses `[245, 247, 251]`.
- `layout` bounds alignment (`sideTop`, `stackLeft`) and size errors
  (`imageWidth`, `fitWidth`, `fitGap`, `differenceWidth`). Nonnegative
  `sideOrder` and `stackOrder` allow rounding in ordering checks.
  `warningOverlap`, `headerOverlap`, `toolbarOverflow` and `panelOverlap`
  are inclusive allowances for the named elements.
- `scroll.overflow` allows rounding when detecting vertical overflow.
  `pictureX`, `pictureY` and `parentY` are requested scroll distances (counts).
  `parentY` must exceed both `parentMin` and the picture movement minimum `shiftMin`.
- `centered.heightError` and `scrollError` bound added space and scroll change
  inclusively. `imageDrift` and `cardOffset` strictly bound image and form movement.
- `sticky` uses the same strict `imageDrift` and `cardOffset` conventions.
  `bottomGap`, `cardOverflow` and `frameGapError` bound residual scroll space,
  card overhang and deviation from the expected frame spacing inclusively.
  `coveredShiftMin` and `sideShiftMin` require movement under covered drafts.
  `scrollY`, `resizeScrollY` and `navigationScrollY` set scroll distances (counts).
  `stepCount` repeats a small scroll of `stepY` pixels (both counts), which must
  exceed `stepShiftMin`. Nonnegative `drawStart` from the view top and `edgeInset`
  from the edge must leave more than `drawableMin` within the configured height.


### Image, text and video fixture settings

Each file below lives under `config/`. Its checked-in JSON supplies the defaults.
All fields are required. The decoder rejects unknown fields. `evidence` and
`saveEvidence` resolve below `docs/evidence/` from the suite module. Use directory
segments of letters, digits, underscores or hyphens. The crop destination also
includes its PNG filename. Other screenshot names stay with their scenes.
Counts and pointer steps are positive signed 32-bit
integers. Precision fields ending in `Digits` are integer decimal places from
0 through 100. Measurements must be finite.

- `image-crops.json` uses `evidence` for the grid and corner pixel comparison.
- `image-marks.json` uses `evidence` for the mark scenes. Frame errors must be
  below `frameTolerancePx` in pixels (positive) and `relativeTolerance` as a
  fraction of the image (between zero and one, exclusive). `savedDigits`
  compares the saved and reloaded rectangle.
- `image-variants.json` uses `evidence` for grid, comparison and draft scenes.
  `boundsTolerance` is an exclusive normalized error limit in (0, 1).
  Horizontal redraw displacement must exceed `minRedrawShift` in [0, 1).
  The slider must stay below `sliderLimitPercent` and pane errors below
  `shareTolerancePoints` in percentage points, each in (0, 100]. `markDigits`
  compares saved coordinates. `drawSteps` and `sliderSteps` control pointer moves.
- `text-diff.json` uses `evidence` for the comparison and selection scenes and
  `saveEvidence` for persistence and refusal.
  `selectionSteps` sets drag granularity and `maxPresses` bounds keyboard
  selection. `buttonTolerancePx` includes the permitted nonnegative overlap and
  horizontal centering error.
- `video-marks.json` uses `evidence` for timeline and frame scenes.
  Compare the player and timeline against the PNGs in `goldens/video-marks`.
  Linux x64 uses the `-linux-x64.png` files because Chrome rounds the
  controls gradient and timeline marker colors differently there.
  `prefixBytes` is the positive first delivery size, larger than the MP4 free box `paddingBytes`
  (at least eight bytes). Both are signed 32-bit integers. Keep the first
  frame available and the seek target beyond that delivery. The unpadded
  prefix must be at least 4158 bytes and below 6091 for this recording.
  `frameToleranceSeconds` is a positive exclusive presentation error limit
  below the recording’s frame interval.
  `executableMode` stores the fixture script's Unix permission bits in decimal
  with owner read and execute required. Shared `scenarios.coordinateDigits` controls normalized rectangle comparisons. Shared `scenarios.seekDigits`, suite `endDigits`, `timeDigits`
  and `savedTimeDigits` compare seek, end, frame and saved timestamps.
  `tickTolerancePx` includes the nonnegative timeline placement error.
  Playback must pass `resumedSeconds` after release. The cached frame test
  pauses after `pauseSeconds` and requires a frame beyond `playedSeconds`.
  These thresholds lie between the three-second target and the eight-second
  end, both exclusive. The pause threshold
  must exceed the frame threshold.

Run `bun x vitest run --isolate test/harness/config.test.ts` from this package.
From the repository root run `bun run browser <suite>` with each filename stem.


### Live page and submission commands

For each browser command edit the matching file in `config/`. All keys are
required. Unknown keys fail. Each `evidenceIssue` selects the numbered directory
under `docs/evidence/`. The `width` and `height` values are CSS pixels. Issue
numbers, dimensions and millisecond values are positive signed 32-bit integers.

- `live-page-marks.json` uses `evidenceIssue` 64. The composite image has
  `width` 1400 and `height` 900. Its `panelWidth` (360) must leave room for the page.
  The extension requires `scale` 1.
  The integer decimal places for mark percentages (`markDigits`, 0)
  and header position (`headerDigits`, 1) can increase through 100.
  Both live suites load the WXT build from shared `extensionBuild` (initially
  `.output/chrome-mv3` under apps/extension). A single gesture must produce the
  expected mark count. A DOM observer signals when the panel renders the mark.
  Both suites interpolate drags over `dragSteps` (8) mouse moves, a
  positive signed 32-bit integer. The theme checks share the live helpers.
- `live-page-submit.json` uses `evidenceIssue` 65 for the docked submission tests.
  The headless extension checks use `headlessChannel` chromium and write the
  updated screenshots to `docs/evidence/issue-534/after/` using `uxEvidenceIssue`.
  The comparison uses the registry default in dark mode. Keep the host viewport
  taller than the panel so Chrome can fit its toolbar above the captured area.
  The connected desk uses `width` 1400 and `height` 1300 with the shared browser
  scale. The docked window follows its reference viewport. The refusal page and
  image use `refusalWidth` 1400 and `refusalHeight` 900. `profileRetries` (3) is the removal retry count.
  `servicePort` and `decoyPort` (both 0) select the production server and redirect
  decoy ports. Zero requests a free port. Fixed ports from 1 through 65535 must
  differ from the shared fixture port because each runs alongside the page fixture.
  The theme checks also use the docked window. Its `profile` directory defaults
  to chrome and accepts an optional hyphen followed by letters, digits, underscores
  or hyphens. The executable `xvfb` (Xvfb) and libraries `x11` (libX11.so.6) and
  `cairo` (libcairo.so.2) accept the given names or absolute paths ending in those
  names with directory segments of letters, digits, underscores or hyphens.
  The following launch values are required exactly for stdout discovery, local
  display isolation, native capture and extension debugging. Xvfb uses
  `displayArg` -displayfd with `displayFd` 1, `noListenArg` -nolisten with
  `disableTransport` tcp and `screenArg` -screen with `screen` 0 and `depth` 24 bits.
  Chrome uses `displayVariable` DISPLAY, `headless` false, `viewport` null,
  `ignoreArg` --disable-extensions and `debugArg` --enable-unsafe-extension-debugging.
  Its `positionArg` --window-position takes `position` 0,0 in pixels.
  The golden supplies the CSS size for `sizeArg` --window-size and the ratio
  for `scaleArg` --force-device-scale-factor.
- `submission-tools.json` uses `evidenceIssue` 76 and a screen with `width` 1440
  and `height` 1100.
- `submissions.json` uses `evidenceIssue` 63 and a screen with `width` 1400 and
  `height` 1600. Each overlay error must be below `maxErrorPx`, a positive
  number of CSS pixels up to and including the default of 1.
  Both submissions suites freeze the clock `ageMinutes` (25) whole minutes after
  submission, from 1 through 59 to exercise the minutes label. They and live-page-submit
  serve Vite assets under `screenBase` (/screen/), one lowercase ASCII segment
  beginning with a letter, permitting digits and hyphens, with both slashes required.
  These screens require `colorScheme` light and `animations` disabled for evidence.


### Observation and media evidence

Each file below requires an `evidence` path relative to its browser suite.
Use `../../../../docs/evidence/` followed by a PNG path with letters, digits,
underscores and hyphens in each segment and a lowercase `.png` suffix.
Edit the JSON directly. There are no environment overrides or fallback values.

| File under `config/` | Default under `docs/evidence/` |
| --- | --- |
| `intake-observation.json` | `issue-28/intake-rounds.png` |
| `lifecycle-observation.json` | `issue-29/lifecycle-state.png` |
| `mark-storage.json` | `issue-30/stored-marks.png` |
| `media-http.json` | `issue-33/served-media.png` |
| `query-observation.json` | `issue-32/stored-query-results.png` |

`media-http.json` also requires the inclusive PSNR minimum for the selected
frame (`selectedMinDb`, 40 dB) and maximum for both neighbors
(`neighborMaxDb`, 25 dB). Both must be finite and nonnegative. The minimum
must exceed the maximum. `seekDigits` sets decimal precision for the seek
time in seconds (integer from 0 to 100, default 3). The query suite inherits
the shared viewport and scale. The app-shell server uses the shared fixture
host and port. Its required `packages/test-fixtures/config/prototype.json` field `webBuild` defaults
to `../../../../apps/web/dist/` relative to the fixture module. Use a directory
under `../../../../apps/web/` with a trailing slash and the same segment
characters as the evidence paths.

The cart keyboard, smoke and HTML variant tests use `fixtures/cart-bundle.ts`.
It reads the four recorded layouts from `fixtures/prototype/snapshot.json`.
Keep the saved Chrome driver cart identical to the right-hand summary there.

The shell suite compares the running web build with the recorded measurements.
The SHA-256 values in `goldens/app-shell/sources.json` cover the approved web
controls byte for byte. For the shell and sidebar they cover the JSX, the UI
imports and the screen selection printed by TypeScript. Before updating a
value, review the corresponding source change and verify the rendered screen.

### Documentation walkthrough

Edit `config/product-docs.json` for the walkthrough. All fields are required.
Paths start at the test-kit working directory. Unknown fields fail decoding.

| Field | Default | Purpose and constraints |
| --- | --- | --- |
| `optIn` | `"1"` | Only accepted activation token for `REVIEW_DESK_DOCS_RUN` |
| `windowWidth`, `windowHeight` | 1600, 1500 | Chrome window size in pixels |
| `viewportWidth`, `viewportHeight` | 1400, 1300 | Screenshot viewport in CSS pixels |
| `deviceScaleFactor` | 1 | Finite positive Chrome scale and expected pixel ratio |
| `rendererAccessibility` | true | Boolean controlling the renderer accessibility switch |
| `language` | en-US | Valid Chrome language tag. The walkthrough uses English controls. |
| `fitWidthPx` | 390 | Exclusive lower bound for fitted iframe width in CSS pixels, nonnegative integer below viewport width |
| `evidencePrefix` | `../../docs/evidence/issue-87/docs-` | Prefix under the evidence root, followed by scene name and fixed PNG suffix |
| `extensionBuild` | `.output/chrome-mv3` | Unpacked build below the extension directory |

Dimensions are positive signed 32-bit integers. Paths use the
same segment characters as suite evidence. The extension build allows hidden
parent directories. Chrome still requires the executable environment override.

The walkthrough is listed in `planner.discovery.optIn` because the CI worker has no walkthrough opt-in. The local package command still collects it.
With `REVIEW_DESK_DOCS_RUN` unset, `bun run test:docs` reports a skip.
For a real run follow the [isolated Linux setup](../../docs/product/quickstart.md#automatikus-próba-dockerben),
set `REVIEW_DESK_CHROME_FOR_TESTING` to English Chrome for Testing, leave port
3000 free and run these commands from the repository root.

```sh
bun run build --filter='!./apps/deploy'
ACCESSIBILITY_ENABLED=1 GTK_MODULES=gail:atk-bridge REVIEW_DESK_DOCS_RUN=1 dbus-run-session -- bun run --cwd packages/test-kit test:docs
```


### Extension installation settings

Edit the required `installation` section in `packages/browser-harness/config/extension-install.json`.
The checker rejects extra keys. Counts, dimensions and times are signed 32-bit
integers with the bounds below. The built manifest supplies name and version.
Chrome installation requires Manifest V3.

- `paths.chrome` and `paths.cuaDriver` are relative to the home directory.
  Shared `extensionBuild` is relative to `apps/extension`, and `paths.fixtures` names a
  TypeScript entry relative to `packages/test-kit`. Use slash-separated names
  with letters, digits, dots, underscores, hyphens and internal spaces.
  Dot and parent segments are invalid. `REVIEW_DESK_CHROME_FOR_TESTING`,
  `REVIEW_DESK_CUA_DRIVER` and `REVIEW_DESK_EXTENSION_BUILD` replace the
  respective paths as supplied. Set `REVIEW_DESK_INSTALL_EVIDENCE` to a
  directory to save screenshots. Omit it for a run without evidence files.
- `waits` uses positive milliseconds. `stopTimeoutMs` bounds graceful shutdown
  and `reportTimeoutMs` bounds fixture replies. The checker watches the profile
  directory for preference changes and uses macOS Accessibility notifications
  for window transitions.
- `chrome.width` and `height` are positive window dimensions in pixels.
  Boolean switches `noFirstRun`, `noDefaultBrowserCheck`, `mockKeychain`,
  `basicPasswordStore` and `disableTranslate` respectively suppress first run,
  skip browser checks, mock Keychain, select basic password storage and
  disable translation. Chrome always uses a private user data directory.
- `profile.prefix` names the temporary directory prefix. `directory` selects
  the Chrome profile and `preferences` and `securePreferences` name distinct
  settings files within it. Each is one path segment. `unpackedLocation` is
  the positive Chrome location code for unpacked extensions. `maxRetries` and
  `retryDelayMs` set the removal retry count and delay in milliseconds.
- `driver.swift` selects the Swift interpreter for the macOS window observer.
  Use `swift` on PATH or an absolute path ending in `/swift`.
- `driver.maxBufferBytes` and `maxElements` are positive output and element
  limits. `maxImageDimension` is zero for original size or at least the larger
  window dimension in pixels. `layer` selects the signed on-screen window
  level. Boolean `includeScreenshot` requests an image with element queries.
- `linux.python` is python3 or python3 with a numeric minor version, on PATH
  or at an absolute path. `commandFlag` requires `-c` for the inline script.
  `desktop` and `nameLine` are nonnegative, zero-based indices for the AT-SPI
  desktop and accessible name line. The caller cancels event-driven helpers.

### Browser suite settings

Run `bun run browser <suite>` from the root. Before launch, edit the file in the
[owning package](#configuration-ownership). Every field is required.
There are no environment overrides for these files. Each evidence value names
one child of `docs/evidence` using letters, digits, underscores or hyphens.
The numbers below denote the default directory names with the `issue-` prefix.

| Suite | Evidence keys and defaults |
| --- | --- |
| app-routes | deskEvidence 44, scrollEvidence 458, archiveEvidence 460, kindsEvidence 457, syncEvidence 290 |
| app-shell | shellEvidence 36 |
| command-palette | paletteEvidence 39, sidebarEvidence 300 |
| decision-history | historyEvidence 40, filterEvidence 314 |
| decision-panel | panelEvidence 41, factsEvidence 314 |
| inbox | inboxEvidence 38, layoutEvidence 490, factsEvidence 314 |

- Except for app-shell, each suite uses shared `desktopWidth` and `desktopHeight` in
  positive integer CSS pixels (1400 by 900). The synchronized proof stacks
  the two viewports. Shell and reference contexts use the shared browser
  dimensions. The recorded prototype metadata stays independent.
- app-routes, command-palette, decision-panel and inbox emulate `colorScheme`
  (light by default, or dark). The shell checks both named system preferences.
  Its `lightScheme` must be light and `darkScheme` must be dark to match the
  corresponding reference tokens.
- app-routes uses `mobileWidth` and `mobileHeight` (390 by 844 CSS pixels),
  `stableSamples` (10 consecutive matching animation frames) and shared `scenarios.dragSteps`
  (6 pointer moves). All four are positive integers. Its `thumbTolerancePx`
  and app-shell's `thumbHeightTolerancePx` and `thumbPositionTolerancePx`
  allow finite nonnegative errors in CSS pixels, each initially 1.
  app-shell's `focusTabs` limits keyboard search to 40 Tab presses by default.
- command-palette uses `scope` worker for one service per worker or test
  for a fresh service per test.
- command-palette and decision-panel build into `outputDirectory` (dist),
  a child of the temporary project with the same naming rules as evidence
  directories, excluding node_modules. Both and inbox set `emptyOutDir`
  to true to request Vite cleanup. False passes `--emptyOutDir=false` so Vite preserves existing files even inside the project root.
- inbox creates a temporary directory with `bundlePrefix` (.bundle-).
  Use an optional leading dot followed by letters, digits, underscores or
  hyphens and a final hyphen.
- The panel launcher supplies REVIEW_DESK_INTAKE_URL and the inbox launcher
  supplies INBOX_BROWSER_BUNDLE. Both remain required by their services.
  The picture builder supplies PICTURES to its child. Launcher values take
  precedence over inherited environment values.


### Functional flows

Run `bun run browser review-flows`, `bun run browser extension-flows` and
`bun run browser auth-flows` from the root. All three select EggProject.
They exercise the product without loading a second, live prototype page.
The numeric references in `goldens/review-flows` and `goldens/extension-flows`
remain independent of the product. The `theme-screens` suite checks the approved
appearance of each screen.

- `review-flows` covers navigation, viewers and batch decisions.
  `packages/test-fixtures/config/review-flows.json` sets the rendering options, stacked and mobile
  viewports, gesture steps, pixel distances, hit counts and scrollbar tolerance.
- `extension-flows` covers the HTML viewer, captures, histories, submissions
  and the side panel. `packages/test-fixtures/config/extension-flows.json` sets the rendering options,
  Chrome launch flags, viewports, scroll parameters, geometry bounds and
  the panel digest. The old Geist digests remain with the independent mockup control.
  Use a positive integer for the ancestor
  search limit and at least two repetitions for the fresh-browser comparison.
  The prebuild includes the HTML capture app.
  `identity.spec.ts` compares the built folder and an isolated installation of the same files.
  Chrome removes installations made through DevTools at shutdown. Reload the same folder and
  profile to verify the ID, permissions, redirect and saved Desk address. For the persistent
  installation check, use Chrome's **Load unpacked** and restart without loading the folder again.
  Keep the installation path out of reports.
- `live-page-submit/drafts.spec.ts` checks two tabs at the same URL with different marks,
  notes and captured images. Switch between them and close one to verify the remaining draft.
- `auth-flows` exercises sign-in, extension key persistence and MCP consent
  against an isolated production Desk using the existing login and submission
  helpers. It has no additional settings.

### Shared rendering and batch fixtures

In `packages/browser-harness/config/shared.json`, `rendering` selects the locale, time zone and color
scheme. The screenshot contract requires headed Chromium, disabled animations,
device or CSS scale according to the capture, and zero pixel and threshold
tolerance for both `toHaveScreenshot` and `toMatchSnapshot`. `scenarios` holds positive signed 32-bit viewport dimensions,
and gesture steps. `extensionBuild` names the
unpacked extension relative to the product directory, without a trailing slash.

Batch and review suites each set an `evidence` folder below docs/evidence.
Use positive integer pixels for the editor's stacked dimensions, marking
heights, review frame narrow height and session announcement viewport height.
Batch results set
`ellipseDigits` from 0 through 100. Review send maps one .invalid hostname
to the configured loopback address using Chrome's host resolver.

Vitest runs merge scenarios in isolated files alongside the other tests.

### Language checks

Run `bun run browser i18n-screens --update-snapshots=none` for Hungarian,
English and a live switch from Hungarian to English. The suite uses the
prebuilt Desk and extension. Keep the two Chrome UI languages independent
of the user's saved language. Set the account preference before navigation
and install the observer before the first document script. Use the other
Desk tab's selector when a dialog covers the controls.

Keep fixed review content under its source path in `config/i18n-screens.json`.
Pass generated fixture identifiers from the setup to the screen check.
Never derive allowed text from the rendered interface. Check a translated
date or number at its DOM location as well as running the text classifier.
For each covered state, retain the text counts and English PNG. Compare
related screens in Review Desk and record the decisions in the issue.

### Theme screenshots

The `auth-flows` and `extension-flows` preference tests use the production
Desk fixture. Start their user contexts with empty storage so the tests can
observe the real initial mode. The shared helpers in `packages/browser-harness/src/browser/preferences.ts`
wait for the PATCH response and observe the two document attributes. The
screenshots go to the `preferencesEvidence` directory in `packages/browser-harness/config/shared.json`.
The isolated app-routes and prototype servers each keep their own preference
values. When a scenario reuses the same user for successive emulated system
schemes, restore system mode after testing an explicit mode.

GitHub Actions compares theme screenshots on arm64 with snapshot updates disabled. Chrome runs in the pinned linux-arm64 Playwright image.
The suite checks EggProject in both modes. Keep the 104 active images separate
from the two retired picker pictures and the 419 historical Klasszikus pictures. Each test selects the theme before navigation and emulates the mode.
Review fixtures copy a closed store for each test. The browser's own scale
matches the emulated scale on pages with out-of-process frames. The suite's
`rasterFlag` requests a full repaint of affected tiles to keep rounded borders
independent of previously drawn pixels.

- Run `bun run browser theme-screens --update-snapshots=all --workers=2`
  only to record a new approved baseline. Review the changed files under
  `goldens/theme-screens/<theme>-<mode>/`. A new baseline requires two
  consecutive passing comparisons with snapshot updates disabled. Count the
  GitHub Actions `theme-screens` results when all jobs together cover the
  same inputs. If another comparison is needed, repeat the relevant hosted
  jobs. Keep both results with the evidence.
- The inventory lists every expected filename and device size. The tagged
  completeness test compares the directory listing and PNG headers on read
  runs. The shared screenshot settings allow zero differing pixels.
- For consent, verify the generated test client ID and redirect URL, then
  capture the owner preview with both values visible. Keep those previews
  under `docs/evidence/issue-533/consent/`. Only the deterministic comparison
  masks the generated ID, using the selector and colour in the suite
  configuration. The other screens use no masks.
- The side panel uses CDP. `captureAttempts` limits captures while waiting
  for two consecutive identical PNGs. The options page opens in its own tab.
  The extension worker calls `chrome.runtime.openOptionsPage()` from the test, which
  checks the manifest, the new tab, the saved address and the masked key. The images
  under `docs/evidence/issue-533/options-embedded/` document the previous behavior.
- The mobile comparison test exercises the bottom sheet at the review fixture width
  and at `narrowWidth`. It keeps the width, zoom, layout and mark controls operable
  without horizontal overflow.

### Theme checks

The configuration in `config/theme-screens.json` is shared by the browser
and the prebuild through `browser/theme-screens/settings.ts`. Keep that
module free of browser imports. The `geistFaces` object records five
independent SHA-256 digests for the historical extension mockup. The live
panel checks 12 Roboto files against the approved design, including the
Latin Extended subset for Hungarian. The font probe checks both Roboto and
JetBrains Mono, the response bytes and loaded families on
the sign-in page, the extension options page and the side panel.

- `bootEvidence` is the directory relative to `docs/evidence` that receives
  captures before the main script executes and after the screen is ready.
  The web tests cover system, light and dark startup under both system modes.
  Chrome's side panel starts dark under either system mode.
- `splash` sets the checks of the closing splash in `splash.spec.ts`. The gold line rests `lineRestsMs` after
  the opening and moves `lineMovesMs` after it, positive integers in that order. `linePositions` are the shares of its loop, from 0
  and below 1, at which the crumple takes it over, and `lineCenter` is the share of the artwork's width at which
  it stands. Its height may differ by `lineTolerancePx` device pixels and its color by `colorTolerance` per
  channel (0 to 255). `bleedPx` is how far the sheet reaches past every edge of the screen, `viewport` the window of
  the tests that compare the drawing and `resized` a smaller one of the same shape, which also shows the paper of the
  real worker, all in positive integer pixels.
  `deskScale` is the positive integer device scale of the tests that crumple in front of the signed-in Desk.
  `viewport` must be high enough for the sign-in page, because a scrollbar would move the drawing. One lit picture takes
  a processor seconds, so only the fast startup plays every frame. The tests of what follows the simulation share one
  sheet, which the worker of the build makes once for every Playwright worker. These specs need WebGL2 in Chrome and fail without it.
- `probe.id` names a test-only theme. `probe.file` names its stylesheet under
  `packages/test-kit/fixtures/theme-screens/`. The prebuild uses isolated
  copies of both apps to produce the two initial web modes and the unpacked
  extension. The registered themes still use their production builds.
  Both probe modes run through the same screen fixtures and use computed
  styles without generating reference images.
- The colour probe resolves the active tokens in Chrome, including alpha,
  shadows, the mark palette and nested scopes. Tab moves focus to each
  keyboard control in EggProject. Measure the border and the focused shadow
  against the composited background. Use the Chrome DevTools Protocol for
  panel targets and closed shadow roots.
