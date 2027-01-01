# @easter-review-desk/ui-checkbox

The shared checkbox of the web application and the Chrome extension. It wraps
the headless `Checkbox` of `effect/ui/kit`, keeps its controlled value,
mixed state, form props and accessibility contract, and adds the shared
styles, `data-slot` attributes and check icon.

## Public entry

`@easter-review-desk/ui-checkbox/checkbox` exports:

- `Checkbox`, a headless `Html.component` around the kit checkbox. It takes the
  kit's `CheckboxProps` (`checked`, `indeterminate`, `disabled`, `readOnly`,
  `required`, `name`, `value`, `uncheckedValue`, `parent`, `id`) and the kit's
  `CheckboxEvents` through `onEmit`. Its `view` closure receives the decorated
  parts `root` and `indicator`, plus the resolved `checked`, `indeterminate`,
  `disabled`, `readOnly` and `required` values.
- `CheckboxEvents`: typed `Toggled` with `checked`. Store the value in the
  parent and pass it back as `checked`; clear `indeterminate` on the same
  update so a mixed checkbox becomes checked or unchecked.
- `CheckboxProps` and `CheckboxEvents` schema and type exports from the kit.

The parts keep the kit's ARIA state and add:

- `root` — the native button with `role="checkbox"`, class
  `review-desk-checkbox` and `data-slot="checkbox"`.
- `indicator` — the span with class `review-desk-checkbox-indicator`,
  `data-slot="checkbox-indicator"` and the check icon child. The stylesheet
  hides it while `data-unchecked` is present; checked and indeterminate states
  show it.

The caller names the checkbox with an `aria-label`, a wrapping label or a
label pointing at its `id`. All labels and surrounding content come from the
caller. The kit keeps Space activation on the native button and cancels Enter.

## Styles

`@easter-review-desk/ui-checkbox/checkbox.css` holds the shared styles. The
integrator loads it after the active theme; TypeScript sources never import
CSS. Selectors are limited to this package's `.review-desk-checkbox*` classes
and their own data and ARIA attributes. They use the active theme's variables
and add no literal colours or global selectors.

## Usage

```ts
Checkbox(h, {
  props: {
    checked: model.checked,
    indeterminate: model.indeterminate
  },
  onEmit: {
    Toggled: ({ checked }) => Message.ToggledTerms({ checked })
  },
  view: (checkbox) =>
    checkbox
      .root(h.button.attr("aria-label", labels.terms))
      .children(checkbox.indicator(h.span))
})
```

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlPlay`,
`TestHost` and `HtmlLocator` on the real component and a parent harness. They
cover the unchecked, checked and mixed states, the indicator icon, disabled,
read-only, required and invalid states, the controlled update and the typed
events. Run the focused test from this package with
`mise exec -- bun run test`.
