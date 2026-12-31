# @easter-review-desk/web

The Chrome application of Review Desk. It lives in `apps/web`, and its manifest name is
`@easter-review-desk/web`.

## Purpose

The package holds the views and the interactions that a person uses to review items. The web
application connects to the server.

## Client migration

The React and shadcn guidance, two-theme sidebar and extension key management
describe the released client. Keep these paths until each replacement lands.
For [migrated screens](../../openspec/changes/modernize-review-desk/specs/interface-parity/spec.md),
use Effect UI and CSS theme variables. Import each control from its own package
shared with the extension. Remove the old renderer, components and plugins,
including the translation adapter, when the last screen moves.

The browser and installed Desk must show only EggProject from first paint,
even with a cached `klasszikus` value. Remove the theme picker including its
keyboard and accessibility entries. Keep Light, Dark and System, and the
language selector in both states (D-0131 light, D-0132 dark). Replace copying
an extension key with Desk sign-in and consent. Leave other clients' credentials
and MCP access intact.

## Owns

- The screens of the application.
- The shared components, hooks and lib modules.
- The application shell and its build configuration.
- The web controls, preferences and notifications.

## Does not own

- The API shape, the schemas and the browser message contracts. They belong to
  `@easter-review-desk/http-contract`, `@easter-review-desk/domain-schemas`,
  `@easter-review-desk/frame-messages` and `@easter-review-desk/extension-messages`.
- The store, the API serving and the live updates themselves. They belong to
  `@easter-review-desk/server`.
- Desk snapshots, decisions, writes and the live stream client belong to
  `@easter-review-desk/review-state`. Direct links and archived rounds belong to
  `@easter-review-desk/desk-navigation`.
- The HTML anchoring and drawing code that the framed viewer shares with the extension. It belongs
  to `@easter-review-desk/mark-target`, `@easter-review-desk/mark-anchor`
  and `@easter-review-desk/mark-drawing`.
- The MCP transport and tool handlers belong to `@easter-review-desk/server`.
- `@easter-review-desk/page-capture` owns picture requests and replies.
  `@easter-review-desk/tab-drafts` owns live-page submissions.
- The shared test data in `@easter-review-desk/test-fixtures` and the launchers in
  `@easter-review-desk/browser-harness`. The test kit owns browser suites and golden inputs.

## Layout

- `index.html`, `src/main.tsx` and `src/App.tsx` start the application
- `src/index.css` imports the shared base and registered themes from `@easter-review-desk/theme`
- `src/screens` holds one file per screen: the queue (`inbox.tsx`), the picture pair
  (`review-image.tsx`), the variants, the text, the video, the series (`batch.tsx`), the HTML page,
  the decision log (`decisions.tsx`) and submissions (`submissions.tsx`). `src/App.tsx` opens the
  queue, all review viewers, the decision log and submissions using the server snapshot and desk state.
- `src/components` holds the shell, the queue parts (`components/inbox`), the decision log parts
  (`components/decisions`), the review parts grouped by item kind (`components/review/image`,
  `variants`, `text`, `video`, `batch`, `html`, and the shared mark parts in `marks`), and the
  registry components (`components/ui`, adapted to the shared theme and excluded from lint)
- `src/hooks` holds the browser hooks
- `src/lib` holds web preferences, capture errors and the notification adapter
- `src/splash.html` holds the drawing and the styles of the splash, `src/splash` its one script. `main.ts`
  starts it, `close-splash.ts` ends the splash, `crumple.ts` prepares and plays the paper, `paper` simulates
  the sheet, `flight` moves the ball and `renderer` draws both with WebGL2.
- `build:application` is the only production build command. CI and the app image both run it on Bun.
- `vite.config.ts` and `components.json` hold the build and the registry

Follow the [shared UI rule](../../AGENTS.md#shared-ui-components) for all components
used by both the web app and the Chrome extension.

## Entry points

- `index.html` starts the application in the browser.
- `src/main.tsx` mounts the application.
- `src/App.tsx` composes [navigation](../../packages/desk-navigation/AGENTS.md) with
  [review state](../../packages/review-state/AGENTS.md) and supplies the feedback and leave dialog.
- The `@/*` alias points to `src/*`, as `tsconfig.json` sets it.

## Commands

GitHub Actions runs [CI](../../AGENTS.md#installation-and-ci). Only run a local check when needed to diagnose a specific problem.
Run the web commands from `apps/web`.

- The whole test suite: `bun run test`.
- Typecheck: `bun run typecheck`.
- Lint: `bun run lint`.
- Build: `bun run build`.

Run `bun run test:text` and `bun run test:frame-messages` from `packages/review-state`.
`bun run browser <feature>` runs
from the repository root and starts a suite of `packages/test-kit/browser/<feature>/` in a real
Chrome browser.
Follow [cleanup and recovery](../../.github/merge.md#cleanup-and-recovery) for browser
images, build caches, evidence copies and temporary worktrees.

## Live event stream

All open Desk tabs of one browser share one `EventSource`, so tabs do not use up the six connections that
Chrome opens to one host over HTTP/1.1. Measured in Chrome with seven tabs of one browser: every tab shows
the Desk and one stream request stays open (`packages/test-kit/browser/app-routes/shared-stream.spec.ts`).

- [`desk-events.ts`](../../packages/review-state/src/lib/remote/desk-events.ts) is what a screen subscribes to, `desk-stream.ts` owns the `EventSource`
  objects of one tab, and `desk-share.ts` holds the Web Lock and the `BroadcastChannel`, both named after the
  built module, so tabs of two builds never exchange messages.
- The tab that holds the lock leads. A joining tab listens, asks, and follows only from the snapshot that
  answers it. The leader opens a new stream for it with the current cookie, and keeps the old one until the
  new snapshot arrives. The browser hands the lock on when the leader closes, crashes or enters the back
  and forward cache.
- A snapshot counts as a reconnect only where a connection was really lost, or in a page restored from the
  back and forward cache. A join and a change of leader do not count. The leader tells the other tabs about a
  loss, so the next leader reports it if the first one goes before the new snapshot.
- A tab that signs out reloads. If it led, the next leader's request is refused, and the other open tabs
  get no events until a tab signs in and joins. All tabs then follow the stream of that sign-in.
- Without `navigator.locks`, as on plain HTTP at an address other than localhost, every tab keeps its own
  stream, and the six tab limit of HTTP/1.1 stays there.

## Public application settings

Edit [the web settings](config.json) for the build, controls and splash. Change the clock,
messages, video timing, marks, time, images, thumbnails, shortcuts, HTML width and drag test precision in
[review-state](../../packages/review-state/config.json). Rebuild with `bun run build`. Both files
become public JavaScript. Keep credentials and private data out. The [web decoder](src/config.ts)
runs at build and startup. The [review decoder](../../packages/review-state/src/config.ts)
checks the state settings at build and startup. Every key is required and extra keys fail.
Numbers are safe integers unless a fraction is specified.

| Key | Default | Meaning and constraints |
| --- | --- | --- |
| `build` | warn | Vite log level (warn or info). Vite resolves the source alias from tsconfig.json. |
| `clock` | 0.5, comma, period, 1, 2 | Target fraction strictly inside the frame, distinct previous and next keys, fractional digits (1 to 3) and minimum seconds width (1 or 2). |
| `player` | 0.5 to 2, false, false, true, 10 | Unique positive playback rates, auto-hide, disabled state, tooltip visibility and integer offset in pixels. |
| `source.maxAutoResolution` | 720p | One of the player resolution presets. |
| `seek`, `playbackSpeed` | false, false, true, false, 10 | Time, chapter and tooltip visibility on the seek bar, modal speed menu and integer offset in pixels. |
| `comparison` | 50, 1, drag, horizontal | Initial percentage (0 to 100), step (1 to 100), drag or hover, horizontal or vertical. |
| `popup`, `select` | 4, 0, true | Side and alignment offsets in pixels for tooltips and menus, and whether select aligns its item with the trigger. |
| `messages.maxIds` | 200 | Maximum found identifiers per status, 0 to 4294967294. Zero permits only empty lists. |
| `messages.minWidthPx`, `messages.maxWidthPx` | 1, 10000 | Inclusive positive pixel bounds for draft and status messages, minimum no greater than maximum. |
| `capture.availabilityMs`, `capture.requestMs` | 1500, 3000 | Independent extension handshake and capture reply deadlines in milliseconds, 0 to 2147483647. Zero schedules the next timer turn. |
| `video.framesPerSecond` | 30 | Positive integer for the step buttons. The player and viewer share the fixed 1/30 s fallback for unmeasured video frames. |
| `video.frameEpsilonSeconds` | 0.000001 | Positive finite tolerance in seconds for frame comparisons. |
| `video.nearestSeconds`, `video.overlaySeconds` | 0.25, 0.05 | Positive finite windows in seconds for nearest marker selection (inclusive) and overlay visibility (exclusive). |
| `marks.minDrag` | 0.02 | Minimum width and height as a fraction of the picture, greater than Number.EPSILON and at most 1. |
| `marks.textMarginPx`, `marks.imageGapPx` | 70, 16 | Nonnegative pixels. The first keeps the selection button inside its text host. The second leaves a gap when scrolling a marked frame below the form. |
| `marks.color` | blue | Initial pen and fallback for uncolored marks. Contract colors are red, blue, green, yellow and purple. Explicit colors win. |
| `inbox.firstPct`, `inbox.minPct` | 42, 28 | List share and shared minimum in percent. Preview starts at the remaining 58%. |
| `review.viewerPct`, `review.viewerMinPct`, `review.sideMinPx` | 68, 28, 210 | Viewer share and minimum in percent. The side panel gets the remaining 32% subject to a nonnegative pixel minimum applied by the panel group at layout time. |
| `nested.firstPct`, `nested.minPct` | 55, 20 | Upper side panel share and shared minimum in percent. Lower panel starts at 45%. |
| `time.msPerMinute`, `time.showMinutesFrom`, `time.minutesPerHour`, `time.minutesPerDay` | 60000, 1, 60, 1440 | Positive milliseconds per displayed minute. Show “most” below the nonnegative minute threshold. Hour and day conversions also select the display unit. Thresholds strictly increase and a day contains whole hours. |
| `image.opacityPct` | 50 | Initial and empty-slider fallback opacity for fade, 0 to 100 percent. |
| `image.zooms`, `image.zoom` | [“fit”, 100, 200], “fit” | Ordered distinct choices including the initial choice. Use fit to cap at natural width or positive numeric percentages of original width. |
| `image.layout` | side | Initial side, stack, slider, fade or difference view. A single picture uses side for pair-only modes. |
| `thumbnails.list`, `thumbnails.preview`, `thumbnails.perSide`, `thumbnails.minimum` | 2, 4, 1, 0 | Nonnegative counts. Take widest shots per side in side order before applying the total list or preview limit. The floor for requested limits cannot exceed either total. |
| `theme` | system | Initial light, dark or system preference. System follows the device. |
| `keys.accept`, `keys.edit`, `keys.palette` | a, x, k | Distinct lowercase ASCII letters. Batch actions use unmodified letters. The palette uses Ctrl or Command and excludes the sidebar shortcut b. |
| `keys.cancel` | Escape | Escape, Cancel, F2 or F4 cancels note editing outside composition. Other navigation and drawing actions keep their own keys. |
| `keys.notifications` | F6 | F6 or F8 focuses the notifications list. Tab reaches each toast and its actions. Escape dismisses the focused toast. |
| `batchWidth`, `htmlWidth` | all, fit | Start with all batch widths or fitted HTML, or select a positive offered pixel width. Numeric HTML widths must meet message bounds. Missing choices revert to all or fit for that review. |
| `reviewTab` | decision | Initial tab, one of decision, comments, rounds or facts. |
| `splash` | see the file | The paper that closes the splash, see [Splash settings](#splash-settings). |
| `test.dragDecimals` | 12 | Decimal places from 0 to 15 for drag boundary comparisons in tests only. |

Panel shares range from 1 to 99 percent. Percentage minima start at zero and
cannot exceed the starting share of any panel they constrain. Each complementary
share is calculated from the first so that the pair totals 100 percent.

### Splash settings

The build writes the `splash` values into the splash script as constants. A track is a nonempty list of
[time, value] pairs with rising times, eased in between. Times are seconds from the start of the crumple
unless the key says otherwise. The sheet has area 1, x and y run from -1 to 1 across it, and z points at the viewer.

| Key | Meaning and constraints |
| --- | --- |
| `seed` | Integer. The same seed crumples the paper the same way. |
| `particleCount`, `plateCount`, `facetCount` | Particles of the sheet (100 to 20000), its large flat plates (1 to 100) and the facets once every plate is broken (1 to 5000). |
| `frameCount`, `stepsPerFrame` | Simulated frames at 60 per second (at least 2) and positive solver steps in each. |
| `contactSearchInterval` | Positive steps between two searches for touching layers. A slow ball doubles it. |
| `maximumStep`, `paperThickness`, `contactSearchReach`, `neighbourReach` | Positive lengths relative to the distance of two particles. |
| `paperStiffness`, `creaseStiffness`, `creaseFlow` | Shares from 0 to 1: resistance of flat and creased paper, and how fast a fold becomes permanent. |
| `paperYield`, `creaseYield`, `foldLimit` | Nonnegative bends that flat and creased paper springs back from, and the sharpest fold, at most 2. |
| `plateStiffness`, `plateBreakBend`, `plateRestSteps` | Tracks of the pull to the plane (0 to 1) and of the bend that breaks a plate (positive), and nonnegative steps before its halves may break. |
| `damping`, `backWall` | Nonnegative track of the braking of the paper, and the nonpositive z behind which it cannot go. |
| `holdStarts`, `fingerCount`, `fingerGrip` | Rising seconds from 0 at which the fist takes a new hold, 1 to 64 fingers in it, and their positive grip. |
| `squeeze`, `ballRadius`, `ballDepth`, `ballLift`, `ballPull` | Tracks of the closing hand: how open it is (0 to 1), the size it closes to (positive), its height and its pull (nonnegative). |
| `rumplePush`, `curlPush`, `curlCount` | Nonnegative tracks of the uneven push from behind and of the curl of the border, and the number of curls. |
| `grabs`, `knuckles` | Fingertips that pull the paper near (`x`, `y`) to `target`, and knuckles that push with their `depth` track. Radii are positive. |
| `releaseMs`, `lightFadeMs`, `playedFrames` | Milliseconds until the ball leaves (0 to 2147483647) and until the print is fully lit (positive), and a track of [milliseconds, simulated frame] from 0 with rising frames below `frameCount`. |
| `hitSpot`, `hitSpeed`, `hitDent`, `launchSpin` | Place on the glass (-1 to 1 of the free room), positive speed in units per second, dent in ball radii (between 0 and 1) and spin in radians per second. |
| `reboundSpeed`, `reboundRise`, `reboundDrift`, `reboundSpin` | Speeds into the depth (positive), up (nonnegative) and sideways after the hit, and the spin. |
| `bounceCount`, `bounceRestitution`, `bounceDepthGrowth` | Bounces on the floor (0 to 20), the kept share of the height speed (above 0, at most 1) and the positive factor of the speed into the depth. |
| `flightPace`, `shakeStrength`, `vanishSeconds` | Positive track of the speed of time around the hit, nonnegative shake for each unit of speed and the positive length of the final fade. |
| `wallShadow`, `floorShadow` | How dark the ball makes the page and the floor, `strength` from 0 to 1, and the positive `softness` of the edge. |

## Rules

Follow the root type assertion ban and unit test every exported type guard as specified there.

- [The root AGENTS.md](../../AGENTS.md) and [the root REVIEW.md](../../REVIEW.md) hold the common
  rules. Follow them first.
- Keep theme values in `packages/theme`. When `shadcn add` writes `cssVars` into `src/index.css`,
  move the mappings to the shared base and the values to each registered theme.
- `build-options.ts` installs the theme plugin for development and production. Its inline script
  sets `data-theme` and `data-mode` before the application starts. The video player keeps its own dark mode.
- The splash plugin in `build-options.ts` builds `src/splash/main.ts` with Vite into one classic script
  inside `#splash`, for a page with the splash marker, in production and on the development server. It writes the
  settings and the shaders in as constants. The minifier shortens the property names in `splashNames`: a name of the
  splash alone may stand there, never one that the splash reads from the browser or gives to a shader. A module
  of the splash never imports the web config module except through `src/splash/settings.ts`, which the build replaces, and
  `src/index.css` keeps the folder out of Tailwind.
- A worker runs the text of the same script and simulates the paper while the opening plays. The crumple starts
  after `app-ready`, the end of the opening and the preparation of the paper, also in the middle of the gold
  line's move. Without a worker or WebGL2, or after an error, the splash fades. With reduced motion it only disappears,
  also when that is switched on during the simulation or the crumple.
  `splash-removed` comes after the splash, its canvas and its worker are gone.
- The Desk is one unit: `src/main.tsx` imports `src/App.tsx`, with every screen, once, alongside session
  preparation, and renders it only when its code is there, so no screen inside the Desk waits for code.
  `/login` and `/consent` never ask for it. A file of the Desk that does not load ends on the session error
  screen, whose retry reloads the page. A signed-out visit of `/` downloads the Desk and shows the sign-in form.
- The chunk groups in `src/build-options.ts` take `react`, `effect`, `@base-ui`, `@videojs` and the other
  packages, in this order, and each is `entriesAware`: a page loads only its own part of a package, and no
  chunks import each other. Dependencies stay with the group that takes them, which is the Rolldown default.
  Do not set `includeDependenciesRecursively: false` or a merge threshold. Check a change of the groups
  for chunk cycles and for Desk code on `/login`. The server test limits what the sign-in page downloads.
- The build puts the stylesheet behind the splash, so the splash appears before the stylesheet arrives and
  the application waits for it.
- `src/main.tsx` requests preferences alongside session preparation, except on
  `/login` and `/consent`. It applies them when the Desk is there, before the first render and splash
  dismissal, so a change made in another tab during the download is kept.
  `src/lib/preferences.ts` validates the complete session response through the contract.
- The legacy sidebar offers every theme in the build, the three mode options and the languages
  in the contract. Initialize the bundled translations before rendering. Each edit
  changes only one field. The provider updates the page and cache immediately, disables
  all three controls during the write and rolls back a failed edit before translating the error.
  Other tabs follow storage events.
- Use the web namespace of `@easter-review-desk/i18n/react` for component text.
  Translate in render so that a language change also updates open dialogs, the active
  video player, the command palette and visible notifications. Preserve original
  content, including text that looks like a translation placeholder.
- Handle HTTP errors through `@easter-review-desk/review-state/lib/response-error` and render them with
  `@easter-review-desk/review-state/lib/feedback`. Compose Desk notifications in
  `src/lib/desk-feedback.ts`. Only the contract reason, error tag or HTTP status selects
  a message. Never render a server response body, message, detail or exception text.
- The active language supplies the decision search labels. Translate a rejection
  only when the contract guard identifies it as having no selected option. Keep
  batch counts and annotations structured until display. Discard stale searches
  when their language changes.
- Before applying a response, check the account and field counters in the shared
  `preferenceRevisionKey`. Each confirmed edit advances its field even if the optimistic
  value was already cached. Account changes invalidate all fields, including when the cache
  was empty. If storage is unavailable or full, send the invalidation over BroadcastChannel.
- Register each new preference handler alongside the theme in `src/lib/preferences/handlers.ts`.
  It receives the whole response or `undefined` when unavailable. Its `clear` operation removes
  its own cache on sign-out and successful sign-in, including OAuth.
- The developed application defines the look and behaviour of its screens.
- Import server shapes through the public entries of the HTTP and domain packages. Keep
  a single definition of every field.
- Pass `config.capture` to `@easter-review-desk/page-capture/page-capture` for the
  handshake and picture deadlines. Render capture failures in `src/lib/capture-errors/feedback.tsx`.
