# @easter-review-desk/test-kit

The test support package of Review Desk. It lives in `packages/test-kit`, and its manifest name is
`@easter-review-desk/test-kit`.

## Purpose

The package holds the fixtures, the golden inputs and the harnesses of the real service, HTTP MCP and
Chrome tests. Its process launchers do not import a product package at runtime.

## Owns

- The Effect test helpers.
- The browser test helpers and the Chrome installation check.
- The release verification helpers.
- The fixtures and the golden inputs.
- The Playwright suites under `browser/<feature>`, one folder per feature.
- The integration tests.
- The CI helper code and its tests.

## Does not own

- The behaviour the suites check. It belongs to the package that delivers it:
  `@easter-review-desk/server`, `@easter-review-desk/web`,
  `@easter-review-desk/extension`,
  `@easter-review-desk/contract` or `@easter-review-desk/mark-engine`.
- The product code that a launcher starts. It runs as a real process from its own package.

## Layout

- `src/effect` and `src/browser`
- `fixtures/` and `goldens/`
- `browser/<feature>/`, one folder per suite, configured by `playwright.config.ts`
- `ci/` (`affected`, `browser`, `commits`, `release`). The affected fixtures exercise file selection and execution verification.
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
  `@easter-review-desk/test-kit/<path under src>` resolves to `src/<path>.ts`.
- `playwright.config.ts` configures the browser suites, and each suite stands in `browser/<feature>/`.
- `bun run browser <feature>` starts a suite from the repository root.

## Commands

Run the package commands below from `packages/test-kit`.

- The whole test suite: `bun run test`.
- Single test scripts:
  - `bun run test:harness`
  - `bun run test:ci-affected` runs all planner tests locally. The directory comes from `planner.discovery.affected` in `_github/scripts/config.json`. The full local test-kit run includes that directory. In CI the controller passes `REVIEW_DESK_TEST_CONFIGS` to Turbo and the root check. Each run uses a controller-generated Vitest config outside the checkout with the package settings and its own file list. The package task excludes planner tests in CI.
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

When selected, the single post-review merge gate runs `bun run browser ci-browser-smoke`.
Retain its complete passing output with the headed MV3 result and input revisions in the PR.
The launcher removes its isolated Buildx builder and cache after each build.
The standalone owner removes the image after Playwright exits. In CI, the controller
waits for all groups and headed smoke before releasing its image. Supplied images
belong to the caller. Standalone runs print a `Browser evidence` path only for new
or changed evidence. The separate `Browser artifacts` path holds Playwright traces
and screenshot differences. By default standalone runs retain traces on failure.
An explicit `--trace` mode, including `--trace=off`, takes precedence. The launcher
replaces `--output <dir>` and `--output=<dir>` with one fresh directory in the
private checkout. Use the printed `Browser artifacts` path on the host.
Keep the required files and remove those private copies following
[cleanup and recovery](../../_github/merge.md#cleanup-and-recovery).

### Configuration ownership

Keep each setting in one file under `config/`. Shared harness values belong in
`shared.json`. A suite owns `config/<suite>.json`. Its entry point imports
`browser/<suite>/config.ts`, which imports `../../config/<suite>.json` and decodes
unknown input with Effect Schema. Require every field, reject excess keys at every
level and check types and bounds. Empty objects reserve paths until migration.
Pass typed values into reusable helpers so importing another suite's helpers
does not load its settings. Register any unavoidable cross-suite decoder and
JSON reads in Turbo and the browser registration tests before sharing them.

T2 owns `config/extension-install.json` and the checker under
`src/browser/extension-install/`. It also coordinates installation fixture
settings with T6. Installation runs separately from Playwright. T3 through T12
own their allocated suites. Keep product settings in the owning application.

### Shared command settings

Edit `packages/test-kit/config/shared.json`. The package decodes all sections through
`src/config.ts` at startup. All fields except `playwright.workers` are required. Unknown fields fail validation.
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
  Playwright’s default. Local CI passes `--workers` from `controller.browserWorkers`
  in `_github/scripts/config.json`. CI permits one attempt.
  `reporter` defaults to `list` and also accepts `line` or `dot`. CLI overrides still apply.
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

Edit the matching JSON file in `config/`. All fields are required. Paths start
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
  in bytes (8388608, positive signed 32-bit integer). The prototype-parity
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
  (`<package>/test/<feature>/serve.ts`) with `startService` from
  `src/browser/service.ts`, and such an entry prints one JSON line and runs until the suite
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
- `config/shared.json` sets `caret` (hide or initial, initially hide)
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

Run `bun run browser <suite>` from the root. Edit the corresponding
`packages/test-kit/config/<suite>.json` before launch. The five HTML suites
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
for this suite. Its checked-in values reproduce the original run. All fields are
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
  minima (integers 0 to 254). `whiteMin` is inclusive (integer 0 to 255).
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
  `prefixBytes` is the
  positive first delivery size, larger than the MP4 free box `paddingBytes`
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
  positive signed 32-bit integer. Prototype parity shares the live helpers.
- `live-page-submit.json` uses `evidenceIssue` 65.
  The connected desk uses `width` 1400 and `height` 1300 with the shared browser
  scale. The docked window follows its reference viewport. The refusal page and
  image use `refusalWidth` 1400 and `refusalHeight` 900. `profileRetries` (3) is the removal retry count.
  `servicePort` and `decoyPort` (both 0) select the production server and redirect
  decoy ports. Zero requests a free port. Fixed ports from 1 through 65535 must
  differ from the shared fixture port because each runs alongside the page fixture.
  The docked window also serves prototype parity. Its `profile` directory defaults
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
the shared viewport and scale. The prototype server uses the shared fixture
host and port. Its required `config/prototype.json` field `webBuild` defaults
to `../../../../apps/web/dist/` relative to the fixture module. Use a directory
under `../../../../apps/web/` with a trailing slash and the same segment
characters as the evidence paths.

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
bun run build
ACCESSIBILITY_ENABLED=1 GTK_MODULES=gail:atk-bridge REVIEW_DESK_DOCS_RUN=1 dbus-run-session -- bun run --cwd packages/test-kit test:docs
```


### Extension installation settings

Edit the required `installation` section in `config/extension-install.json`.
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

Run `bun run browser <suite>` from the root. Edit the matching
`packages/test-kit/config/<suite>.json` before launch. Every field is required.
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
  hyphens and a final hyphen. Vite's `configLoader` defaults to native and
  also accepts bundle or runner.
- The panel launcher supplies REVIEW_DESK_INTAKE_URL and the inbox launcher
  supplies INBOX_BROWSER_BUNDLE. Both remain required by their services.
  The picture builder supplies PICTURES to its child. Launcher values take
  precedence over inherited environment values.


### Prototype parity

Run `bun run browser prototype-parity` from the root. Edit
`config/prototype-parity.json` for suite settings. The checked-in JSON supplies
all defaults. The suite decoder rejects extra or missing keys. Counts and whole
pixel sizes are positive signed 32-bit integers unless noted.

- Shared `browser.viewport` and `browser.deviceScaleFactor` set desktop CSS pixels,
  native Chrome scale, emulation and physical PNG expectations. The raw capture
  control keeps its single-scale override. `capture`, `mobile`, `marks`,
  `submissions` and `stacked` supply CSS width and height for raw capture,
  mobile pairs, tall marking, submissions and both histories plus HTML mark
  comparisons. `sampleHeight` sizes the font probe in CSS pixels. Changing
  dimensions can invalidate the independently pinned visual references.
- `colorScheme` selects light or dark. `locale` must be supported by Intl and
  `timezoneId` names an Intl time zone or UTC. The bridge requires headed
  Chrome (`headless` false). `chrome.ignore` removes the extension ban,
  `debugging` enables unpacked loading, `scale` takes the shared factor,
  `raster` disables partial raster for the HTML comparison and `hinting`
  lists the four font and LCD controls in order. Only the reviewed switches
  are accepted. Shared `extensionBuild` names a relative build directory under
  apps/extension without traversal. `screenshot.animations` and
  `screenshot.scale` require disabled animations and device pixels.
- `wheel.deltaY` sets the vertical wheel increment in CSS pixels.
  `wheel.steps` limits the number of increments per scroll.
- `steps` sets independent mouse move
  counts for batch regions, review drag, HTML scroll, mark drawing, image
  controls and variant drawing (`batch`, `review`, `scroll`, `mark`, `image`,
  `variant`).
- `bufferExtraBytes` adds nonnegative bytes to the checked RGBA raster size.
  `mergeRows` is the nonnegative physical row gap for grouping ink.
  `differenceSamples` caps diagnostic pixel samples and may be zero.
  `ancestorLimit` counts boxes starting at the pill. `repetitions` applies
  to both prototype and product and requires at least two runs. `changedRgbDistance` is the
  inclusive sum of absolute RGB changes (1 to 765). `dividerDistance` excludes
  closer physical pixels and accepts zero. `sliderHits` and `differenceHits`
  require minimum counts per side and per classification respectively.
- `frameTolerance` and `thumbTolerance` are exclusive positive finite CSS
  pixel errors for frame geometry and scrollbar height. `previewHeight` and
  `pictureHeight` cap the bordered box and inner picture in CSS pixels.
  The picture cannot exceed its box. `headerGap` is the nonnegative minimum
  CSS pixel spacing.
- `evidenceDirectory` selects one directory name under docs/evidence for
  all branches, captures and the manifest. `panelDigest` pins the mockup PNG
  and `geistFaces` pins each named WOFF2 file by 64 lowercase SHA-256 hex
  characters. Keep approved hashes independent of the files under test.

### Shared rendering and batch fixtures

In `config/shared.json`, `rendering` selects the locale, time zone and color
scheme. The screenshot contract requires headed Chromium, disabled animations,
device or CSS scale according to the capture, and zero pixel and threshold
tolerance. `scenarios` holds positive signed 32-bit viewport dimensions,
and gesture steps. `extensionBuild` names the
unpacked extension relative to the product directory, without a trailing slash.

Batch and review suites each set an `evidence` folder below docs/evidence.
Use positive integer pixels for the editor's stacked dimensions, marking
heights, review frame narrow height and session announcement viewport height.
Batch results set
`ellipseDigits` from 0 through 100. Review send maps one .invalid hostname
to the configured loopback address using Chrome's host resolver.

Vitest runs merge scenarios in isolated files alongside the other tests.
