# @easter-review-desk/ui-input-group

The shared input group of the web application and the Chrome extension. An
input group joins one text field with its additions, such as a search icon or
a key hint. `src/input-group.ts` exports the three composable parts and never
imports CSS.

## Public entry

`@easter-review-desk/ui-input-group/input-group` exports:

- `InputGroup`, a view function over `h.div` that renders the original
  `role="group"` container with class `review-desk-input-group` and
  `data-slot="input-group"`. Compose the addon and input inside it.
- `FocusGroupInput` observes clicks within each addon for its mounted
  lifetime. Clicking the icon or text focuses the group's input. A button
  inside the addon keeps its own action and focus.
- `InputGroupAddon`, a view function over `h.div` for an addition at the start
  or end of the group. The second argument, `align`, is `"inline-start"` (the
  default), `"inline-end"`, `"block-start"` or `"block-end"`; it is written as
  `data-align`. The part has `role="group"`, class
  `review-desk-input-group-addon` and `data-slot="input-group-addon"`. Supply
  translated icons, key hints or text as children.
- `InputGroupInput`, which wraps the shared `Input` from
  `@easter-review-desk/ui-input/input`. It takes the same options: `props`
  with the controlled `value` and optional `disabled`, `onUpdate` receiving
  `{ value }` on every input event, and an optional `element` to stack on a
  caller's input. It adds class `review-desk-input-group-input` and
  `data-slot="input-group-control"`. The caller sets native attributes such as
  `id`, `type`, `name` and `placeholder`, and names the field with a label
  pointing at its `id` or with `aria-label`.

```ts
InputGroup(h)
  .attr("aria-label", labels.searchGroup)
  .children(
    InputGroupAddon(h, "inline-start").children(SearchIcon()),
    InputGroupInput(h, {
      props: { value: model.query, disabled: model.searching },
      onUpdate: ({ value }) => Message.ChangedQuery({ value })
    })
      .attr("id", "review-query")
      .attr("type", "search")
      .attr("placeholder", labels.search),
    InputGroupAddon(h, "inline-end").children(Kbd(h).children("Enter"))
  )
```

The returned builders are chainable, so callers add attributes, classes,
handlers and children. Value, disabled state and input events stay those of
the shared `Input`.

`@easter-review-desk/ui-input-group/input-group.css` holds the shared styles.
The integrator loads it after the active theme. The styles keep the original
border, rounding, height, addon alignment, spacing, padding offsets for the
input, dark mode, disabled appearance, focus-visible and invalid rings using
only the group's own classes and attributes and the active theme variables.

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlScene`,
`HtmlLocator` and the real Effect components. Run the focused test from this
package with `mise exec -- bun run test`.
