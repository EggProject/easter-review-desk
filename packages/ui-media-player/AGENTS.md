# @easter-review-desk/ui-media-player

The shared media player controls of the web application and the Chrome
extension. The package renders the real video element and the recording
player's control bar while the caller owns the media state. The caller passes
the current playback state and receives typed control intents; the package
never drives the media element, browser fullscreen, storage or playback state
itself.

## Files

- `src/playback.ts` holds the playback state and control intent schemas, the
  default playback rates and steps, and the pure normalization, formatting,
  seeking, volume and keyboard helpers. `test/playback.test.ts` covers them.
- `src/status.ts` reports confirmed state changes to a screen reader. Pass
  the translated strings under `status`, including the current `seeking`
  flag. The live region ignores the initial render and normal clock updates.
  It combines rapid volume and seek changes into one announcement.
- `src/gestures.ts` distinguishes single taps from paired taps in the three
  regions of the video. The gesture listener is scoped to the mounted player.
- `src/seek-preview.ts` renders the time at the pointer position. Leaving the
  timeline restores the current playback time.
- `src/controls.ts` holds the control bar and its parts:
  `MediaPlayerControls`, `MediaPlayerControlsOverlay`, `MediaPlayerPlay`,
  `MediaPlayerTime`, `MediaPlayerSeek`, `MediaPlayerFullscreen` and
  `MediaPlayerPlaybackSpeed`.
- `src/media-player.ts` assembles the dark player surface with the `content`
  slot, the real `<video>` element (`MediaPlayerVideo`) and the shortcuts
  dialog (`MediaPlayerShortcuts`), and is the public entry.
- `src/media-player.css` holds the scoped styles.
- `test/media-player.test.ts` mounts the real composition in a parent harness
  and checks the rendered DOM and typed events.

## Public entry

`@easter-review-desk/ui-media-player/media-player` exports the ten components
used by the recording player: `MediaPlayer`, `MediaPlayerControls`,
`MediaPlayerControlsOverlay`, `MediaPlayerFullscreen`, `MediaPlayerPlay`,
`MediaPlayerPlaybackSpeed`, `MediaPlayerSeek`, `MediaPlayerShortcuts`,
`MediaPlayerTime` and `MediaPlayerVideo`. It also exports `PlaybackState`,
`PlaybackIntent`, `PlaybackSpeedEvents`, `MediaPlayerShortcutsEvents`,
`ShortcutLabels`, the playback constants and the pure playback helpers.

The caller supplies every translated label and the state:

- `MediaPlayer` takes `label`, `state`, optional `shortcuts`, `speeds`, `disabled` and
  `dir`. It draws the dark region with a keyboard handler that emits typed
  `PlaybackIntent` events: toggle playback, seek, playback rate, mute toggle,
  volume, frame steps and fullscreen toggle. Its `content` slot receives the
  controls.
- `MediaPlayerVideo` is an `h`-first function returning the chainable
  `<video>` builder (`data-slot="media-player-video"`, `playsinline` by
  default). The caller chains media event handlers. A mouse click requests
  playback or pause. A single touch shows or hides the controls. A double tap
  on either side seeks ten seconds. A double tap in the middle toggles fullscreen.
- `MediaPlayerControls` and `MediaPlayerControlsOverlay` draw the controls
  bar and its gradient. Extra classes and children are appended.
- `MediaPlayerPlay` and `MediaPlayerFullscreen` are buttons with both icons
  drawn and toggled by `data-paused` and `data-fullscreen`. They take the
  translated accessible `label`, the current flag, optional `disabled` and
  `onPress`.
- `MediaPlayerTime` draws the current time, an aria-hidden `/` and the
  duration as `<time>` elements.
- The play, fullscreen and speed controls share `ui-tooltip`. The caller
  can set `showTooltip` and `tooltipSideOffset`. The speed control can use a
  separate short `tooltip` alongside its accessible label with the current rate.
- `MediaPlayerSeek` uses a continuous range input with the preview time tooltip
  (`showTooltip`, default true), emits `onSeek` with the clamped desired time
  and disables itself while the duration is unknown. The arrow keys move one
  second from the nearest whole second. Shift with an arrow or the page keys
  moves ten. Pointer input keeps fractional seconds.
- `MediaPlayerPlaybackSpeed` is an `Html.component` around the kit `Menu`. It
  owns its open state. At double speed, the trigger reads `2x` and the
  corresponding radio item reads `2×`. The menu defaults to a non-modal
  popup with a 10 px offset. The component emits
  `PlaybackRateRequested` when a speed is picked. It draws nothing when no
  speeds are offered.
- `MediaPlayerShortcuts` is an `Html.component` around the in-place kit
  `Dialog`. Its `active` flag follows focus inside the player. It opens and
  closes with `?`, closes with Escape or its close
  button, cycles focus between the close button and the shortcut list on Tab
  and emits `Opened` and `Closed`. Its rows list only the shortcuts this
  package implements; every label comes from the caller.
- Keyboard shortcuts on the player: Space/K toggles playback, M toggles mute,
  F toggles fullscreen, ArrowLeft/Right seeks 5 seconds, J/L seeks 10 seconds,
  ArrowUp/Down changes volume by 0.05, 0–9 seeks to 0–90 percent, Home/End seeks
  to the edges, and `<`/`>` steps through the offered playback rates. While
  paused, comma and period request one frame in either direction. The caller
  knows the frame rate of the recording. Space on a button activates that button.
  A positive volume request also unmutes the recording, even at full volume.
  At zero volume, M requests 25% to restore audible playback.

The caller translates the returned intents into media element actions and
feeds the resulting state back as `state`. The package has no copy, no
storage, no network access, no Chrome dependency and no runtime of its own.

## Styles

`@easter-review-desk/ui-media-player/media-player.css` holds the shared
styles. The integrator loads it after the active theme; TypeScript sources
never import CSS. The player keeps its dark island with `data-mode="dark"`.
Selectors are limited to the package's `.review-desk-media-player-*` classes
and their own data and ARIA attributes; they use the active theme's variables
and add no literal colours or global selectors.

## Rules

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Do not duplicate kit behaviour, add built-in
copy, read source text in tests or add dependencies. Tests use
`@effect/vitest`, `HtmlPlay`, `HtmlLocator`, `Locator` and `TestHost` on the
real components and the parent harness; they never wait on timers. Run the
focused test from this package with `mise exec -- bun run test`.
