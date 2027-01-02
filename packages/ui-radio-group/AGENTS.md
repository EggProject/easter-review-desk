# @easter-review-desk/ui-radio-group

The shared radio group of the web application and the Chrome extension. It
wraps the headless `RadioGroup` of `effect/ui/kit`, keeps its controlled
value, roving focus, arrow-key navigation, form field and ARIA contract, and
adds the shared group, radio and indicator styles of the original component.

## Public entry

`@easter-review-desk/ui-radio-group/radio-group` exports:

- `RadioGroup`, an `h`-first view function. It takes the caller's `h` and
  options:
  - `props`: the kit's `RadioGroupProps` (`value` and `items` are required;
    `disabled`, `readOnly`, `required`, `invalid`, `name` and `form` are
    optional).
  - `onEmit`: the kit's `RadioGroupEvents` handler, either a callback or one
    handler per tag. `Picked` receives `{ value }` with the radio the user
    chose. Store it and pass it back as `props.value`.
  - `view`: receives the decorated parts (`root`, `radio` and `indicator`,
    plus the resolved `value`, `disabled`, `readOnly`, `required` and
    `invalid`) and returns the group markup with the caller's content.
- `RadioGroupParts` and `RadioGroupElement` types.
- `RadioGroupProps` and `RadioGroupEvents` from the kit.

Draw the root with `group.root(h.div)`, each radio with
`group.radio({ element: h.button, value })` and its indicator with
`group.indicator({ element: h.span, value, keepMounted })`, which returns
`undefined` while an unchecked radio is not mounted. The root gets class
`review-desk-radio-group` and `data-slot="radio-group"`. Each radio gets class
`review-desk-radio-group-item` and `data-slot="radio-group-item"`. Each
indicator gets class `review-desk-radio-group-indicator` and
`data-slot="radio-group-indicator"`; its stylesheet draws the checked dot
with an `::after` pseudo-element in the primary foreground colour. The kit keeps
`role="radiogroup"`, `role="radio"`, `aria-checked`, the data state
attributes, roving `tabindex`, disabled, read-only, required, invalid and
form behavior, arrow-key picking and Space activation. Name the group and
each radio with the caller's `aria-label`, `aria-labelledby` or wrapping
label.

## Styles

`@easter-review-desk/ui-radio-group/radio-group.css` holds the shared styles.
The integrator loads it after the active theme; TypeScript sources never
import CSS. Selectors are limited to this package's `.review-desk-radio-group*`
classes and their own data and ARIA attributes. They use the active theme's
variables and add no literal colours or global selectors.

## Usage

```ts
RadioGroup(h, {
  props: {
    value: model.storage,
    items: [
      { value: "inbox" },
      { value: "decisions" }
    ],
    name: "storage"
  },
  onEmit: { Picked: ({ value }) => Message.PickedStorage({ value }) },
  view: (group) =>
    group
      .root(h.div.attr("aria-label", labels.storage))
      .children(
        group
          .radio({
            element: h.button.attr("aria-label", labels.inbox),
            value: "inbox"
          })
          .children(group.indicator({ element: h.span, value: "inbox" })),
        group
          .radio({
            element: h.button.attr("aria-label", labels.decisions),
            value: "decisions"
          })
          .children(
            group.indicator({ element: h.span, value: "decisions" })
          )
      )
})
```

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlScene`,
`HtmlPlay`, `TestHost` and `HtmlLocator` on the real component and a parent
harness. They cover the checked and unchecked radio and indicator dot,
controlled picking with typed events, arrow-key focus and wrapping, disabled
and read-only states, required and invalid attributes, the hidden form field
and mounted unchecked indicators. Run the focused test from this package with
`mise exec -- bun run test`.
