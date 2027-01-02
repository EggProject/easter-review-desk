# @easter-review-desk/ui-button-group

The shared button group of the web application and the Chrome extension.
`src/button-group.ts` exports `ButtonGroup`, a view function over `h.div` that
renders the original group container. It carries no copy and owns no state.

## Public entry

`@easter-review-desk/ui-button-group/button-group` exports `ButtonGroup` and
`ButtonGroupOrientation` (`"horizontal"` or `"vertical"`). Call it with the
caller's `h` and optional orientation, then compose the buttons as children:

```ts
ButtonGroup(h, "vertical")
  .attr("aria-label", labels.frameControls)
  .children(
    Button(h, { variant: "outline", onPress: Message.StepBackward() })
      .children(labels.backward),
    Button(h, { variant: "outline", onPress: Message.StepForward() })
      .children(labels.forward)
  )
```

The returned builder is chainable, so the caller sets the accessible name of
the group, classes, attributes and children. The group renders
`role="group"`, `data-slot="button-group"`, the resolved `data-orientation`
and the shared `review-desk-button-group` class.

`@easter-review-desk/ui-button-group/button-group.css` holds the shared
styles. The integrator loads it after the active theme; TypeScript sources
never import CSS. The styles keep the original layout, the raised focus ring
of a focused child, the rounding of the first and last `data-slot` parts, the
removed inner borders of later parts, nested group spacing and the input
stretch using only the group's own class, its attributes and the active theme
variables.

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlScene`,
`HtmlLocator` and the real Effect components. Run the focused test from this
package with `mise exec -- bun run test`.
