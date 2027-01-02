# @easter-review-desk/ui-tooltip

A shared tooltip for the web application and the Chrome extension. It wraps the
headless `Tooltip` and `TooltipProvider` of `effect/ui/kit` with the shared
styles and the defaults of the original component: immediate hover after `0`
ms, the top side, centered alignment, a `4` px offset and an accessible
description of the trigger. The consumer draws the trigger, the popup content
and every label; the tooltip owns its open state and reports typed events.

## Public entry

`@easter-review-desk/ui-tooltip/tooltip` exports:

- `Tooltip`, a headless `Html.component` around the kit tooltip. It takes the
  positioning and timing props in `TooltipProps` (`delay`, `closeDelay`, `side`,
  `align`, `sideOffset`, `alignOffset`, collision options, `disabled`,
  `describesTrigger`, `closeOnClick`, `openOnFocus`, `keepOpenWhenFocused`,
  `disableHoverablePopup` and `triggerId`). Its `view` closure receives the
  decorated parts `trigger`, `positioner`, `popup` and `arrow`, plus the kit's
  resolved values `open`, `triggerId`, `side` and `align`.
- `TooltipEvents`: typed `Opened` (`triggerId`) and `Closed`, emitted after the
  tooltip's state changes. Pass a handler to `onEmit` to follow the state in a
  parent component.
- `TooltipProvider`, an `h`-first view function that groups tooltips so a
  second tooltip opens without its delay for `timeout` milliseconds after the
  first. It takes `timeout` and `children` and renders a
  `display: contents` wrapper.
- `TooltipProps` and `TooltipEvents` schema and type exports.

`@easter-review-desk/ui-tooltip/tooltip.css` holds the styles. The integrator
loads it after the active theme; no TypeScript file imports CSS. The parts
write `data-slot` values `tooltip-trigger`, `tooltip-positioner`,
`tooltip-content` and `tooltip-arrow`; the kit keeps its `data-open`,
`data-closed`, `data-side`, `data-align` and positioning styles.

## Usage

```ts
TooltipProvider(h, {
  timeout: 400,
  children: [
    Tooltip(h, {
      props: { delay: 500, side: "top" },
      onEmit: {
        Opened: ({ triggerId }) => Message.OpenedTooltip({ triggerId }),
        Closed: () => Message.ClosedTooltip()
      },
      view: (tooltip) =>
        h.div(
          tooltip
            .trigger(h.button.attr("id", "bold").attr("aria-label", "Bold"))
            .children("B"),
          tooltip.positioner(h.div).children(
            tooltip.popup(h.div).children(
              tooltip.arrow(h.div),
              strings.boldTooltip
            )
          )
        )
    })
  ]
})
```

With `describesTrigger` enabled, the popup has `role="tooltip"`, an `id`, and
the trigger's `aria-describedby` points at it. Keep the positioner and popup
in the view while closed so the description remains available. The trigger
needs its own accessible name matching or supplementing the tooltip.

## Behavior and styles

Focusing the trigger with the keyboard opens the tooltip without waiting for
`delay`; moving focus away closes it. A mouse or pen pointer enters the trigger
and starts the `delay` timer; the kit's hover area and dismissal stay in place.
With `openOnFocus: false`, the trigger keeps its accessible description and
its hover behavior. Returning keyboard focus to a drawing control leaves
Escape available for the review screen.
Setting `disabled` while the tooltip is open hides it, clears the wrapper's
open state and emits `Closed` once to the parent; re-enabling the tooltip does
not show it again until the next open request. Time-dependent behavior is
deterministic with `TestClock`; never wait on real time in tests.

Style only this package's `.review-desk-tooltip-*` classes and use the active
theme's CSS variables. Do not use fixed colours, global selectors such as
`html`, `body` or `:root`, or selectors of another package. The popup uses the
inverted foreground and background tokens, and the arrow uses the foreground
token; side-specific rules keep them aligned.

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). The tests use `@effect/vitest` with
`HtmlPlay`, `HtmlScene`, `HtmlLocator`, `TestHost` and `TestClock` on the real
`Tooltip` and its parent harness. They cover keyboard focus opening,
`aria-describedby` wiring, multiple content nodes, hover timing without real
waiting, blur closing, the typed events and closing once when an open tooltip
is disabled before it stays closed after re-enabling. Run the focused test from
this package with `mise exec -- bun run test`.
