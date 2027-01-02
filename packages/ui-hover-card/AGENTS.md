# @easter-review-desk/ui-hover-card

The shared hover card of the web application and the Chrome extension. It
wraps the headless `PreviewCard` of `effect/ui/kit`, keeps the kit's hover and
focus timing, placement and event contract, and adds the original data slots,
classes and positioning defaults. The caller owns `open`, supplies the link
text and card content, and stores the kit's events.

## Public entry

`@easter-review-desk/ui-hover-card/hover-card` exports:

- `HoverCard`, a headless `Html.component` around the kit `PreviewCard`. It
  takes the kit's `PreviewCardProps` (`open`, `triggerId`, `keepMounted`,
  `holdExit`, `id`, positioning fields and `topLayer`). The defaults are side
  `"bottom"`, side offset `4`, alignment `"center"` and align offset `4`; every
  explicit prop wins.
- `HoverCardEvents`: the kit's typed `RequestedOpen`, `RequestedClose` and
  `Settled` events, re-emitted for the parent's `onEmit`.
- `HoverCardProps` and `HoverCardEvents` schema and type exports.

The `view` closure receives the decorated parts plus the kit's plain values
such as `open`, `mounted`, `triggerId`, `side`, `align` and `instant`:

- `trigger({ element, delay, closeDelay })` renders the anchor trigger with
  `data-slot="hover-card-trigger"` and class `review-desk-hover-card-trigger`.
  Pass the caller's `<a>` builder as `element`. The default delay is 600 ms and
  the default close delay is 300 ms.
- `portal(element)` renders the top-layer portal with
  `data-slot="hover-card-portal"`.
- `positioner(element)` renders the positioner with class
  `review-desk-hover-card-positioner`.
- `popup(element)` renders the card content (`data-slot="hover-card-content"`,
  class `review-desk-hover-card-content`).
- `backdrop(element)`, `viewport(element)` and `arrow(element)` remain
  available from the kit.

Hovering the link asks to open after the delay; leaving before it cancels the
request. Keyboard focus that shows a focus ring opens it after the same delay.
Escape, an outside press and focus leaving the link and card ask to close, and
the card never takes focus or ARIA from the link. Customer calls to action stay
inside the caller's content.

## Styles

`@easter-review-desk/ui-hover-card/hover-card.css` holds the shared styles.
The integrator loads it after the active theme; TypeScript sources never
import CSS. Selectors are limited to this package's
`.review-desk-hover-card-*` classes and their own data attributes. They use the
active theme's variables and add no literal colours or global selectors.

## Usage

```ts
HoverCard(h, {
  props: { open: model.open },
  onEmit: {
    RequestedOpen: ({ triggerId, reason }) =>
      Message.RequestedOpenPreview({ triggerId, reason }),
    RequestedClose: ({ reason }) => Message.RequestedClosePreview({ reason }),
    Settled: ({ open }) => Message.SettledPreview({ open })
  },
  view: (hoverCard) =>
    h.div(
      h.p(
        "Read ",
        hoverCard.trigger({ element: h.a.attr("href", "/typography") }).children(labels.link),
        "."
      ),
      hoverCard.portal(h.div)?.children(
        hoverCard.positioner(h.div).children(
          hoverCard.popup(h.div).children(labels.preview)
        )
      )
    )
})
```

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlPlay`,
`TestClock`, `HtmlLocator`, `TestHost` and the real component. They cover the
hover delay, cancelling a pending open on pointer leave, keyboard focus
opening after its delay, cancelling on blur, the card content and data slots,
default positioning options, closing after a content action and the emitted
events, using only simulated time for the delays. Run the focused test from
this package with `mise exec -- bun run test`.
