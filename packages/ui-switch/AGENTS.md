# @easter-review-desk/ui-switch

The shared switch of the web application and the Chrome extension. It wraps
the `Switch` view function of `effect/ui/kit`, keeps its controlled value,
click handling, ARIA and form contract, and adds the shared pill track, thumb
and sizes of the original component.

## Public entry

`@easter-review-desk/ui-switch/switch` exports:

- `Switch`, an `h`-first view function. It takes the caller's `h` and options:
  - `props`: the kit's `SwitchProps` (`checked` is required; `disabled`,
    `readOnly`, `required`, `name`, `value` and `uncheckedValue` are optional).
  - `onToggle`: receives `{ checked }` with the value the user asked for. Store
    it and pass it back as `props.checked`; the component never changes the
    parent's value itself.
  - `size`: `"default"` (32 by 18.4 px with a 16 px thumb) or `"sm"` (24 by
    14 px with a 12 px thumb).
  - `element`: an optional button builder from the caller's `h.button` to
    stack the switch on a shared element.
- `SwitchSize`, `SwitchProps` type exports.

It returns the chainable switch button, so the caller adds the accessible
name and any other attributes or content:
`Switch(h, { props, onToggle }).attr("aria-label", labels.active)`.

The root is the kit's native button with `role="switch"`, class
`review-desk-switch`, `data-slot="switch"` and `data-size`. The thumb is the
styled span child with class `review-desk-switch-thumb` and
`data-slot="switch-thumb"`. The kit keeps `aria-checked`, the data state
attributes, the hidden form field, disabled and read-only behavior, and native
button Space and Enter activation.

## Styles

`@easter-review-desk/ui-switch/switch.css` holds the shared styles. The
integrator loads it after the active theme; TypeScript sources never import
CSS. Selectors are limited to this package's `.review-desk-switch*` classes
and their own data and ARIA attributes. They use the active theme's variables
and add no literal colours or global selectors.

## Usage

```ts
Switch(h, {
  props: { checked: model.active },
  onToggle: ({ checked }) => Message.ToggledActive({ checked }),
  size: "sm"
})
  .attr("aria-label", labels.active)
```

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlScene`,
`HtmlPlay`, `TestHost` and `HtmlLocator` on the real component and a parent
harness. They cover both sizes, the thumb, controlled updates, typed events,
keyboard focus, disabled, required, read-only and invalid states. Run the
focused test from this package with `mise exec -- bun run test`.
