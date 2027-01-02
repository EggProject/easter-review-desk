# @easter-review-desk/ui-toggle-group

The shared toggle group of the web application and the Chrome extension. It
wraps the headless `ToggleGroup` of `effect/ui/kit`, keeps its controlled
value, roving focus, keyboard handling and ARIA contract, and adds the
variants, sizes, spacing and shared styles of the original component.

## Public entry

`@easter-review-desk/ui-toggle-group/toggle-group` exports:

- `ToggleGroup`, an `h`-first view function. It takes the caller's `h` and
  options:
  - `key` distinguishes sibling groups in one component. Give each a stable value.
  - `props`: the kit's `ToggleGroupProps` (`value` and `items` are required;
    `disabled`, `multiple`, `orientation` and `loopFocus` are optional).
  - `onEmit`: the kit's `ToggleGroupEvents` handler, either a callback or one
    handler per tag. `Toggled` receives `{ value }` with the values the user
    asked for. Store it and pass it back as `props.value`.
  - `variant`: `"default"` (muted when pressed), `"segment"` (raised card,
    border ring and shadow when pressed) or `"outline"` (input border).
  - `size`: `"default"` (32 px), `"sm"` (28 px, small radius and text) or
    `"lg"` (36 px).
  - `spacing`: the gap in Tailwind spacing units, `2` by default and `0` for
    joined items with shared borders.
  - `view`: receives the decorated parts (`root` and `item`, plus the
    resolved `value`, `disabled`, `multiple` and `orientation`) and returns
    the group markup with the caller's items and content.
- `ToggleGroupVariant`, `ToggleGroupSize`, `ToggleGroupParts` and
  `ToggleGroupElement` types.
- `ToggleGroupProps`, `ToggleGroupEvents` and `ToggleGroupOrientation` from
  the kit.

Draw the root with `group.root(h.div)` and each item with
`group.item({ element: h.button, value }).children(...)`. The root gets class
`review-desk-toggle-group`, `data-slot="toggle-group"`, `data-variant`,
`data-size`, `data-spacing` and the `--gap` custom property. Each item gets
class `review-desk-toggle-group-item`, `data-slot="toggle-group-item"`,
`data-variant`, `data-size` and `data-spacing`. The kit keeps `role="group"`,
`aria-pressed`, the data state attributes, roving `tabindex`, disabled
behavior, Space and Enter activation, and the arrow, Home and End keys of the
chosen orientation. `spacing: 0` joins the items with the original rounded
ends and shared outline borders.

## Styles

`@easter-review-desk/ui-toggle-group/toggle-group.css` holds the shared
styles. The integrator loads it after the active theme; TypeScript sources
never import CSS. Selectors are limited to this package's
`.review-desk-toggle-group*` classes and their own data and ARIA attributes.
They use the active theme's variables and add no literal colours or global
selectors.

## Usage

```ts
ToggleGroup(h, {
  props: {
    value: model.view,
    items: [
      { value: "all" },
      { value: "active" }
    ]
  },
  onEmit: { Toggled: ({ value }) => Message.ToggledView({ value }) },
  variant: "outline",
  size: "sm",
  spacing: 0,
  view: (group) =>
    group
      .root(h.div.attr("aria-label", labels.view))
      .children(
        group
          .item({ element: h.button, value: "all" })
          .children(labels.all),
        group
          .item({ element: h.button, value: "active" })
          .children(labels.active)
      )
})
```

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlScene`,
`HtmlPlay`, `TestHost` and `HtmlLocator` on the real component and a parent
harness. They cover one and several pressed values, variants, all sizes,
spacing, orientation, disabled groups and items, arrow, Home and End focus
movement, typed events and caller attributes. Run the focused test from this
package with `mise exec -- bun run test`.
