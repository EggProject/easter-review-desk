# @easter-review-desk/extension-target-select

The target select of the Chrome extension side panel. It keeps the field,
label, empty selection and saved-choice behavior of the previous panel select
while using the shared `@easter-review-desk/ui-field` and
`@easter-review-desk/ui-select` packages. The package holds no translation
copy, no Chrome API and no React: the parent supplies every label and the
current value, and receives each choice as a typed event.

## Public entry

`@easter-review-desk/extension-target-select/target-select` re-exports the
schemas and types from `src/schema.ts`. It exports:

- `TargetSelect`, an `Html.component` built on the shared `Field`, `FieldLabel`,
  `FieldError` and `Select`. It owns only whether the popup is open.
- `TargetSelectProps`: the schema and type of the props: the control `id`, the
  translated `label`, the `choices` in their caller order, the saved `value`
  (an empty string for the clear option), the translated `labels` and whether
  the control is `disabled`.
- `TargetSelectLabels`: the translated `none` label of the clear option and
  the `unavailable` error shown for a saved choice that is no longer offered.
- `TargetSelectEvents`: the typed events sent to the parent. `Selected` carries
  the picked target, or an empty string when the clear option is picked.

The component renders the original `data-slot` values (`field`, `field-label`,
`select-trigger`, `select-value`, `select-content`, `select-group`,
`select-item`, `field-error`) through the shared packages. The field gets the
`review-desk-target-select` class and the trigger the
`review-desk-target-select-trigger` class.

## Behaviour

- The options are the clear option followed by the caller's choices in order.
  Internally a choice is encoded with the `id:` prefix and the clear option is
  `none`, so a choice literally named `none` stays distinct from clearing the
  selection.
- A saved value that is absent from `choices` stays displayed and is prepended
  to the choices until the user picks another. That option is marked disabled,
  the field gets `data-invalid="true"`, the trigger gets `aria-invalid="true"`
  and `aria-describedby` pointing at the error id (`<id>-error`), and the shared
  `FieldError` shows `labels.unavailable`.
- Picking an option emits `TargetSelectEvents.Selected` with the decoded value;
  picking the clear option emits an empty string. Opening, closing, keyboard
  navigation, typeahead, Escape and focus stay in the shared select.
- A disabled select marks the field and trigger disabled and emits nothing.
  The label names the trigger through `htmlFor` and the trigger id.

## Usage

```ts
TargetSelect(h, {
  props: {
    id: "session-select",
    label: labels.session,
    choices: choices.sessions,
    value: sessionId,
    labels: { none: labels.none, unavailable: labels.unavailableTarget },
    disabled
  },
  onEmit: {
    Selected: ({ value }) => Message.ChangedSession({ value })
  }
})
```

The parent owns the selected value, translates the labels again when the
language changes and handles the `Selected` event by setting the value it
passes back.

## Styles

`@easter-review-desk/extension-target-select/target-select.css` stretches the
trigger to the full field width as the original panel control did. The
integrator loads the shared `ui-field` and `ui-select` styles after the active
theme and this stylesheet after them; no TypeScript file imports CSS. The
selector is limited to this package's own `review-desk-target-select` classes
and uses no literal colors or global selectors.

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `it.effect`,
`HtmlPlay`, `HtmlScene`, `HtmlLocator` and `TestHost` on the real component.
They cover the field, label, trigger and value attributes, the choice order,
the clear option and a choice named `none`, picking and clearing, a disabled
missing choice with its error and aria wiring, the disabled field, keyboard
opening, picking and Escape, and live label and error updates. Run the focused
test from this package with `mise exec -- bun run test`.
