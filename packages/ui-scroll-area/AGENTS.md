# @easter-review-desk/ui-scroll-area

The shared scrollable region of the web application and the Chrome extension.
It wraps the headless `ScrollArea` of `effect/ui/kit`, keeps its measuring
mount and scrollbar interaction, and draws the content, viewport, custom
scrollbars and corner.

## Public entry

`@easter-review-desk/ui-scroll-area/scroll-area` exports `ScrollArea` and the
kit's `ScrollAreaOrientation` and `ScrollAreaProps` types. Call it with the
parent's `h` and an options object:

- `children`: the scrollable content, with any message handlers.
- `class`: optional extra CSS classes for the root.
- `orientation`: `"vertical"` (the default), `"horizontal"` or `"both"`.
- `props`: optional kit props, such as `overflowEdgeThreshold`.
- `key`: optional child key, needed when several scroll areas share a parent.

```ts
ScrollArea(h, {
  class: "panel",
  children: [h.p("First"), h.p("Second")]
})
```

The wrapper draws `root` (`data-slot="scroll-area"`), `viewport`
(`data-slot="scroll-area-viewport"`), `content`
(`data-slot="scroll-area-content"`), one `scrollbar`
(`data-slot="scroll-area-scrollbar"`) with its `thumb`
(`data-slot="scroll-area-thumb"`), and the kit's `corner`. The kit keeps the
mount, overflow attributes, thumb sizing, keyboard scrolling, wheel handling
and thumb dragging. Scrollbars stay mounted and the stylesheet hides them on an
axis without overflow.

## Styles

`@easter-review-desk/ui-scroll-area/scroll-area.css` holds the scoped
`.review-desk-scroll-area-*` rules with the active theme's CSS variables. The
integrator loads it after the active theme; no TypeScript file imports CSS.
The focus ring, border radius, muted thumb and vertical and horizontal
thicknesses match the original component.

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlScene`
and `HtmlLocator` on the real scroll area. They cover the content, the slots,
the vertical, horizontal and both orientations, the wrapper class and child
messages. Run the focused test from this package with
`mise exec -- bun run test`.
