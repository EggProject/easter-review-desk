# @easter-review-desk/ui-popover

The shared popover of the web application and the Chrome extension. It wraps
the headless `Popover` of `effect/ui/kit`, keeps the kit's state, focus,
dismissal and event contract, and adds the original data slots, classes and
positioning defaults. The caller owns `open`, supplies every title,
description, body node and label, and stores the kit's events.

## Public entry

`@easter-review-desk/ui-popover/popover` exports:

- `Popover`, a headless `Html.component` around the kit `Popover`. It takes
  the kit's `PopoverProps` (`open`, `modal`, `triggerId`, `keepMounted`,
  `initialFocus`, `finalFocus`, `openMethod`, `holdExit`, positioning fields
  and `topLayer`). The defaults are side `"bottom"`, side offset `4`, alignment
  `"center"` and align offset `0`; every explicit prop wins.
- `PopoverEvents`: the kit's typed `RequestedOpen`, `RequestedClose` and
  `Settled` events, re-emitted for the parent's `onEmit`.
- `PopoverProps` and `PopoverEvents` schema and type exports.
- `PopoverHeader`, a static `h`-first view helper for the heading column
  (`data-slot="popover-header"`, class `review-desk-popover-header`).

The `view` closure receives the decorated parts plus the kit's plain values
such as `open`, `mounted`, `triggerId`, `side`, `align` and `instant`:

- `trigger({ element, openOnHover, delay, closeDelay, disabled })` renders the
  trigger button with `data-slot="popover-trigger"` and class
  `review-desk-popover-trigger`. Pass the caller's button as `element`.
- `portal(element)` and `positioner(element)` render the top-layer portal and
  the positioner with class `review-desk-popover-positioner`.
- `popup(element)` renders the dialog popup (`data-slot="popover-content"`,
  class `review-desk-popover-content`); `backdrop(element)`, `viewport(element)`
  and `arrow(element)` remain available from the kit.
- `title(element)` and `description(element)` render the accessible heading and
  description (`data-slot="popover-title"` and `data-slot="popover-description"`,
  classes `review-desk-popover-title` and `review-desk-popover-description`).
  The kit wires the popup's `aria-labelledby` and `aria-describedby` to them.
- `close(element)`, `initialFocus(element)` and `finalFocus(element)` keep the
  kit dialog's close button, initial focus and final focus parts.

## Styles

`@easter-review-desk/ui-popover/popover.css` holds the shared styles. The
integrator loads it after the active theme; TypeScript sources never import
CSS. Selectors are limited to this package's `.review-desk-popover-*` classes
and their own data attributes. They use the active theme's variables and add
no literal colours or global selectors.

## Usage

```ts
Popover(h, {
  props: { open: model.open },
  onEmit: {
    RequestedOpen: ({ triggerId, reason }) =>
      Message.RequestedOpenPopover({ triggerId, reason }),
    RequestedClose: ({ reason }) => Message.RequestedClosePopover({ reason }),
    Settled: ({ open }) => Message.SettledPopover({ open })
  },
  view: (popover) =>
    h.div(
      popover.trigger({ element: h.button }).children(labels.open),
      popover.portal(h.div)?.children(
        popover.positioner(h.div).children(
          popover.popup(h.div).children(
            PopoverHeader(h).children(
              popover.title(h.h2).children(labels.title),
              popover.description(h.p).children(labels.description)
            ),
            h.p(labels.body),
            popover.close(h.button).children(labels.close)
          )
        )
      )
    )
})
```

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlPlay`,
`HtmlLocator`, `TestHost` and the real component. They cover opening from the
trigger, the titled and described content, accessible id wiring, default
positioning options, focus, closing from the close part and the emitted
events. Run the focused test from this package with
`mise exec -- bun run test`.
