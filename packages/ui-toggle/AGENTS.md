# @easter-review-desk/ui-toggle

The shared two-state toggle button of the web application and the Chrome
extension. It wraps the `Toggle` view function of `effect/ui/kit`, keeps its
controlled pressed value, click handling and ARIA contract, and adds the
variants, sizes and shared styles of the original component. It replaces the
original `toggleVariants` helper with the `variant` and `size` options and
their `data-variant` and `data-size` attributes.

## Public entry

`@easter-review-desk/ui-toggle/toggle` exports:

- `Toggle`, an `h`-first view function. It takes the caller's `h` and options:
  - `props`: the kit's `ToggleProps` (`pressed` is required; `disabled` is
    optional).
  - `onToggle`: receives `{ pressed }` with the value the user asked for. Store
    it and pass it back as `props.pressed`.
  - `variant`: `"default"` (transparent), `"segment"` (pressed card background,
    border ring and shadow) or `"outline"` (input border).
  - `size`: `"default"` (32 px), `"sm"` (28 px, small radius and text) or
    `"lg"` (36 px).
  - `element`: an optional button builder from the caller's `h.button` to
    stack the toggle on a shared element.
- `ToggleVariant`, `ToggleSize` and `ToggleProps` type exports.

It returns the chainable toggle button, so the caller adds the label, icons
and any other content or attributes:
`Toggle(h, { props: { pressed: model.bold }, onToggle }).children("Bold")`.
The button receives class `review-desk-toggle`, `data-slot="toggle"`,
`data-variant` and `data-size`. The kit keeps `aria-pressed`, the data state
attributes, disabled behavior and native button Space and Enter activation.
An element with `data-icon="inline-start"` or `data-icon="inline-end"` gets
the compact padding of the original component, and icons without a `size-`
class use the size's icon dimensions.

## Styles

`@easter-review-desk/ui-toggle/toggle.css` holds the shared styles. The
integrator loads it after the active theme; TypeScript sources never import
CSS. Selectors are limited to this package's `.review-desk-toggle` class and
its own data and ARIA attributes. They use the active theme's variables and
add no literal colours or global selectors.

## Usage

```ts
Toggle(h, {
  props: { pressed: model.bold },
  onToggle: ({ pressed }) => Message.ToggledBold({ pressed }),
  variant: "outline",
  size: "sm"
}).children(labels.bold)
```

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlScene`,
`HtmlPlay`, `TestHost` and `HtmlLocator` on the real component and a parent
harness. They cover the variants, all sizes, controlled updates, typed
events, keyboard focus, the caller's element attributes and disabled and
invalid states. Run the focused test from this package with
`mise exec -- bun run test`.
