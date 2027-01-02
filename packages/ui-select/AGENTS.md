# @easter-review-desk/ui-select

The shared select of the web application and the Chrome extension. It wraps
the accessible `Select` of `effect/ui/kit`, keeps the kit's state and event
contract, and adds the original data slots, classes, grouped options, selected
value display, disabled items, trigger sizes, chevron and check icons, and
shared styles. The caller owns `open`, `value` and `items`; every label and
option comes from the caller already translated.

## Public entry

`@easter-review-desk/ui-select/select` exports:

- `Select`, a headless `Html.component` around the kit `Select`. It takes the
  kit's `SelectProps` (`open`, `items`, optional `value`, `multiple`,
  `placeholder`, `disabled`, `readOnly`, `required`, form props, `modal`,
  `alignItemWithTrigger`, `finalFocus`, `holdExit` and positioning fields). The
  defaults are side `"bottom"`, side offset `4`, alignment `"center"`, align
  offset `0` and `alignItemWithTrigger: true`; every explicit prop wins.
- `SelectEvents`: the kit's typed `RequestedOpen`, `RequestedClose`, `Picked`
  and `Settled` events, re-emitted for the parent's `onEmit`.
- `SelectProps` and `SelectEvents` schema and type exports.
- `SelectTriggerSize`: `"sm"` or `"default"`.

The `view` closure receives the decorated parts and the kit's plain values:

- `trigger({ element, size })` renders the trigger button with
  `data-slot="select-trigger"`, class `review-desk-select-trigger`,
  `data-size` and the chevron icon after its children. `element` is the
  caller's button builder.
- `value(element)` renders the value span (`data-slot="select-value"`, class
  `review-desk-select-value`) that shows the selected label, or the placeholder
  with `data-placeholder`.
- `portal(element)` renders the top-layer positioner (class
  `review-desk-select-portal`) and `content(element)` the popup
  (`data-slot="select-content"`, class `review-desk-select-content`,
  `data-align-trigger`).
- `list(element)` is the kit listbox; draw it inside `content` when items need
  list semantics. `scrollUpButton({ element, keepMounted })` and
  `scrollDownButton({ element, keepMounted })` render the scroll arrows with
  their chevrons; they return `undefined` while hidden, like the kit parts.
- `group({ element, group })` and `groupLabel({ element, group })` render the
  grouped option container (`data-slot="select-group"`, class
  `review-desk-select-group`) and its label (`data-slot="select-label"`, class
  `review-desk-select-label`). The `group` name links the two.
- `item({ element, value })`, `itemText(element)` and
  `itemIndicator({ element, value, keepMounted })` render an option
  (`data-slot="select-item"`, class `review-desk-select-item`), its text
  wrapper (class `review-desk-select-item-text`) and the check indicator
  (class `review-desk-select-indicator`, with the check icon appended). The
  indicator returns `undefined` while unselected unless `keepMounted`.
- `separator(element)` renders `data-slot="select-separator"` with class
  `review-desk-select-separator`.
- `label(element)` is the kit trigger label part, for naming the trigger
  without opening it.

Disabled items come from `items` (`disabled: true`) and keep the kit's
prevention of picking them. Keyboard navigation, typeahead, focus, Escape,
outside presses and final focus stay in the kit.

## Styles

`@easter-review-desk/ui-select/select.css` holds the shared styles. The
integrator loads it after the active theme; TypeScript sources never import
CSS. Selectors are limited to this package's `.review-desk-select-*` classes
and their own data and ARIA attributes. They use the active theme's variables
and add no literal colours or global selectors.

## Usage

```ts
Select(h, {
  props: { open: model.open, value: model.value, items, placeholder: labels.placeholder },
  onEmit: {
    RequestedOpen: ({ reason }) => Message.RequestedOpenSelect({ reason }),
    RequestedClose: ({ reason }) => Message.RequestedCloseSelect({ reason }),
    Picked: ({ value, reason }) => Message.PickedSelect({ value, reason }),
    Settled: () => undefined
  },
  view: (select) =>
    h.div(
      select.trigger({ element: h.button.attr("aria-label", labels.target), size: "sm" })
        .children(select.value(h.span)),
      select.portal(h.div).children(
        select.content(h.div).children(
          select.scrollUpButton({ element: h.div }),
          select.list(h.div).children(
            select.group({ element: h.div, group: "colors" }).children(
              select.groupLabel({ element: h.div, group: "colors" }).children(labels.colors),
              items.map((item) =>
                select.item({ element: h.div, value: item.value }).children(
                  select.itemText(h.div).children(item.label),
                  select.itemIndicator({ element: h.span, value: item.value })
                )
              )
            )
          ),
          select.scrollDownButton({ element: h.div })
        )
      )
    )
})
```

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlPlay`,
`HtmlLocator`, `TestHost` and the real component. They cover the grouped
options and label wiring, placeholder and selected value, trigger sizes,
`data-slot` and class values, disabled options, mouse picking, keyboard
navigation and Escape, language changes and the emitted events. Run the
focused test from this package with `mise exec -- bun run test`.
