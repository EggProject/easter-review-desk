# Approved logo and startup screen (#543)

The graphics come from [Opus 2](../../design/logo/opus/2/) and the [approved animated screen](../../design/splash/final/fable/animated.html). The same component renders the web and extension marks.

## Chrome startup

The [startup tests](../../../packages/test-kit/browser/theme-screens/splash.spec.ts) record the overlay on the first frame and the order of animation and application events. The longest finite opening animation ends at 4,180 ms. The fast case pauses and resumes the browser animations to guarantee the application finishes first. With the main script held, only the repeating divider continues after the opening. The signed-in case holds the event stream until the first snapshot can be served.

Output from `bun run browser theme-screens --update-snapshots=none --workers=2` includes the following events.

```text
Splash reduced [ 'ready', 'removed' ]
Splash fast [ 'ready', 'opened', 'fading', 'faded', 'removed' ]
Splash held [ 'opened', 'ready', 'fading', 'faded', 'removed' ]
```

The removal probe checks that the overlay, style and script have all left the document. Reduced motion starts with zero animations. Each case checks that the screen behind the splash is visible at readiness.

[First frame](boot/web-system-on-dark-before.png) · [Held script](boot/splash-held.png) · [Dark sign-in](boot/web-system-on-dark.png) · [Light sign-in](boot/web-system-on-light.png) · [Extension settings](boot/options-dark.png)

## Focus and keyboard shortcuts

The first full comparison passed 311 tests in 6.0 minutes. Independent review identified a gap in its coverage. A signed-in screen could already receive keyboard commands while the opening animation covered it.

The new test pauses the opening, attempts to focus the sidebar trigger and presses Ctrl+B. Focus stays outside the application and the sidebar remains expanded. After the splash leaves the document, the same trigger receives focus and Ctrl+B collapses the sidebar.

```text
bun run browser theme-screens --update-snapshots=none --workers=2 --grep '(splash|boot)\.spec\.ts'
✓ splash blocks focus and shortcuts until the signed-in Desk is uncovered (5.7s)
13 passed (13.7s)
```

The [direct-link tests](../../../packages/test-kit/browser/theme-screens/splash-review.spec.ts) open a batch in both motion settings. The title receives focus after the splash leaves the document. Pressing A during the paused opening leaves the selected picture and the saved decisions unchanged. After startup, A saves the approval and advances to the next picture.

```text
bun run browser theme-screens --update-snapshots=none --workers=3 --grep 'splash(-review)?\.spec\.ts'
✓ a direct batch link focuses the title only after splash removal (reduce) (753ms)
✓ a direct batch link focuses the title only after splash removal (no-preference) (5.2s)
7 passed (11.2s)
```

## Browser and extension icons

The first focused run passed 13 checks and failed the tab-icon check. The trace showed HTTP 404 for `/icon.svg`. The app fixture now copies root files and serves them using the production static handler. Both servers returned HTTP 200 and identical bytes for the ICO (848 bytes), SVG (590 bytes) and Apple touch icon (5,068 bytes).

```text
✓ the fixture serves the same root icons as the production Desk (1.3s)
✓ Chrome uses the approved tab, toolbar and extension icons (777ms)
✓ extension headings show the shared mark in both modes of each theme (932ms)
```

The [branding tests](../../../packages/test-kit/browser/theme-screens/branding.spec.ts) also exercise the collapsed sidebar and both wordmark variants. Chrome reported the SVG tab icon. The installed extension exposes the approved 16, 32, 48 and 128 pixel icons.

## Screenshot comparison

The explicit recording run with `--update-snapshots=all --workers=2` finished with `295 passed (9.4m)`. Comparing decoded pixels against `8d6922c7` found 44 changed images in each of the four theme and mode pairs. The table gives the bounds of the changed pixels for each surface. Coordinates include both endpoints.

| Surface | x | y |
| --- | --- | --- |
| Sidebar | 19–268 | 17–62 |
| Sidebar behind an overlay | 1–283 | 0–83 |
| Extension panel | 128–157 | 18–41 |
| Extension settings | 704–732 | 65–84 |

The [reference images](../../../packages/test-kit/goldens/theme-screens/) retain exact screenshot matching. The 78 previous Klasszikus images under `klasszikus-before/branding` let the earlier checks continue to verify their original pixel changes and checksums. Ten other previous images are already covered by #534.
