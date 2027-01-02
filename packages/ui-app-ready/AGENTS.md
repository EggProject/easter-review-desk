# @easter-review-desk/ui-app-ready

The readiness model of the initial splash screen, shared by the web
application and the Chrome extension. The original component waited two
animation frames while a `#splash` element existed, dispatched `app-ready` on
it, and stopped when the splash reported `splash-removed`. This package keeps
that event-driven model without rendering a visual element, reading the DOM,
using a timer or depending on a runtime service.

## Public entry

`@easter-review-desk/ui-app-ready/app-ready` exports:

- `AppReadyProps`: `{ hasSplash: boolean }`. The host checks once at mount
  whether the splash element exists and passes that value. The component never
  queries the document.
- `AppReadyEvents`, a tagged enum with:
  - `Ready`: after exactly two animation frames while the splash exists. The
    host dispatches `new Event("app-ready")` on the splash in response. It is
    reported once.
  - `Removed`: on the `splash-removed` document event. If it arrives before the
    second frame, the pending ready signal is cancelled and `Ready` is never
    reported; the frame subscription is dropped immediately.
  - `Missing`: at mount when `hasSplash` is false. The component subscribes to
    nothing and never reports `Ready`.
- `AppReady`, the component. It renders an empty text node and no element.
  Animation frames come through `HtmlSubscription.onAnimationFrame` and the
  removal comes through `HtmlSubscription.onCustomEvent("splash-removed")`;
  both are real host events. Unmounting removes both subscriptions.

## Host wiring

```ts
const splash = document.getElementById("splash")

AppReady(h, {
  props: { hasSplash: splash !== null },
  onEmit: {
    Ready: () => Message.SplashReady(),
    Removed: () => Message.SplashRemoved(),
    Missing: () => Message.SplashMissing()
  }
})
```

The parent dispatches `new Event("app-ready")` on the splash when it receives
`Ready`, and records whether the splash finished. The splash itself listens
for `app-ready`, animates out and dispatches `new Event("splash-removed")` on
the document after removal, as the theme boot does. The parent may pass the
boot's `initiallyReady` flag, which is true when no splash existed at mount,
into the view that decides whether to focus the first control after the
splash is gone.

## Styles

`@easter-review-desk/ui-app-ready/app-ready.css` contains only a comment. The
package renders no visual element, so the stylesheet has no rules and cannot
change the appearance of other elements. The integrator still loads it after
the active theme like every shared package stylesheet; TypeScript sources
never import CSS.

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlScene`,
`Locator` and `HtmlPlay` plus `TestHost`, `TestAnimationFrames` on the real
component. They cover the two-frame `Ready` signal, `Removed` after ready,
`Removed` before the second frame cancelling `Ready`, `Missing` without a
splash, the empty rendered output and the dropped subscriptions. Run the
focused test from this package with `mise exec -- bun run test`.
