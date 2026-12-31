# Theme boot

The web and extension Vite builds set the theme and mode before the first
frame. `src/vite` embeds the same preference resolution that the running
clients use. The extension loads an external script. `src/theme-boot.ts`
builds the web splash from the artwork, settings, shaders and worker in
`src`. The client supplies its build warning policy.

Validate every setting in `src/config.ts`. Preserve the splash artwork and
test startup with empty, obsolete and saved preferences. Keep isolated
builds out of the shipped theme list.

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Run a focused test from this package
with `mise exec -- bunx vitest run test/theme-boot.test.ts`.

## Build hooks

Import `themePlugin` from `@easter-review-desk/theme-boot/vite/plugin`.
Use it with Tailwind in both clients. Only isolated test builds pass
`extraThemes` with unique identifiers and absolute CSS paths.

- The web build uses `boot: "inline"` and passes the web configuration's `theme` as `initialMode`.
- The extension build uses `boot: "external"` and `initialMode: "dark"`. The script is emitted
  once at `/theme-boot.js` for extension pages. Its first connection defaults to system
  mode after a successful read. A registered theme in a legacy extension cache with no
  mode also follows the system.
- The script sets `data-theme` and `data-mode` on the document element. Each key uses
  the validated cache entry or its configured default. A server choice takes precedence
  when available. A null value or failed read preserves a valid cache entry.

## Splash

- `src/splash.html` holds the drawing and the styles of the splash, `src/splash` its one script. `main.ts`
  starts it, `close-splash.ts` ends the splash, `crumple.ts` prepares and plays the paper, `paper` simulates
  the sheet, `flight` moves the ball and `renderer` draws both with WebGL2.
- The splash plugin in `src/theme-boot.ts` builds `src/splash/main.ts` with Vite into one classic script
  inside `#splash`, for a page with the splash marker, in production and on the development server. It writes the
  settings and the shaders in as constants. The minifier shortens the property names in `splashNames`.
  Keep browser and shader names intact. A module
  of the splash gets its settings through `src/splash/settings.ts`, which the build replaces.
- A worker runs the text of the same script and simulates the paper while the opening plays. The crumple starts
  after `app-ready`, the end of the opening and the preparation of the paper, also in the middle of the gold
  line's move. Without a worker or WebGL2, or after an error, the splash fades. With reduced motion it only disappears,
  also when that is switched on during the simulation or the crumple.
  `splash-removed` comes after the splash, its canvas and its worker are gone.

## Splash settings

The build writes the `splash` values from [config.json](config.json) into the splash script as constants. A track is a nonempty list of
[time, value] pairs with rising times, eased in between. Times are seconds from the start of the crumple
unless the key says otherwise. The sheet has area 1, x and y run from -1 to 1 across it, and z points at the viewer.

| Key | Meaning and constraints |
| --- | --- |
| `seed` | Integer. The same seed crumples the paper the same way. |
| `particleCount`, `plateCount`, `facetCount` | Particles of the sheet (100 to 20000), its large flat plates (1 to 100) and the facets once every plate is broken (1 to 5000). |
| `frameCount`, `stepsPerFrame` | Simulated frames at 60 per second (at least 2) and positive solver steps in each. |
| `contactSearchInterval` | Positive steps between two searches for touching layers. A slow ball doubles it. |
| `maximumStep`, `paperThickness`, `contactSearchReach`, `neighbourReach` | Positive lengths relative to the distance of two particles. |
| `paperStiffness`, `creaseStiffness`, `creaseFlow` | Shares from 0 to 1 for the resistance of flat and creased paper, and how fast a fold becomes permanent. |
| `paperYield`, `creaseYield`, `foldLimit` | Nonnegative bends that flat and creased paper springs back from, and the sharpest fold, at most 2. |
| `plateStiffness`, `plateBreakBend`, `plateRestSteps` | Tracks of the pull to the plane (0 to 1) and of the bend that breaks a plate (positive), and nonnegative steps before its halves may break. |
| `damping`, `backWall` | Nonnegative track of the braking of the paper, and the nonpositive z behind which it cannot go. |
| `holdStarts`, `fingerCount`, `fingerGrip` | Rising seconds from 0 at which the fist takes a new hold, 1 to 64 fingers in it, and their positive grip. |
| `squeeze`, `ballRadius`, `ballDepth`, `ballLift`, `ballPull` | Tracks of the closing hand describe how open it is (0 to 1), the size it closes to (positive), its height and its pull (nonnegative). |
| `rumplePush`, `curlPush`, `curlCount` | Nonnegative tracks of the uneven push from behind and of the curl of the border, and the number of curls. |
| `grabs`, `knuckles` | Fingertips that pull the paper near (`x`, `y`) to `target`, and knuckles that push with their `depth` track. Radii are positive. |
| `releaseMs`, `lightFadeMs`, `playedFrames` | Milliseconds until the ball leaves (0 to 2147483647) and until the print is fully lit (positive), and a track of [milliseconds, simulated frame] from 0 with rising frames below `frameCount`. |
| `hitSpot`, `hitSpeed`, `hitDent`, `launchSpin` | Place on the glass (-1 to 1 of the free room), positive speed in units per second, dent in ball radii (between 0 and 1) and spin in radians per second. |
| `reboundSpeed`, `reboundRise`, `reboundDrift`, `reboundSpin` | Speeds into the depth (positive), up (nonnegative) and sideways after the hit, and the spin. |
| `bounceCount`, `bounceRestitution`, `bounceDepthGrowth` | Bounces on the floor (0 to 20), the kept share of the height speed (above 0, at most 1) and the positive factor of the speed into the depth. |
| `flightPace`, `shakeStrength`, `vanishSeconds` | Positive track of the speed of time around the hit, nonnegative shake for each unit of speed and the positive length of the final fade. |
| `wallShadow`, `floorShadow` | How dark the ball makes the page and the floor, `strength` from 0 to 1, and the positive `softness` of the edge. |
