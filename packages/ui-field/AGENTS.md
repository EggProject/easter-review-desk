# @easter-review-desk/ui-field

The shared form field parts of the web application and the Chrome extension.
They compose a field with its label, description and error while keeping the
original markup, slots and states. `src/field.ts` exports the view functions
and never imports CSS.

## Public entry

`@easter-review-desk/ui-field/field` exports:

- `Field`, a view function over `h.div`. Its optional second argument holds
  `orientation` (`"vertical"` by default, `"horizontal"` or `"responsive"`),
  and the `invalid` and `disabled` flags, written as `data-invalid="true"`
  and `data-disabled="true"` when set. The element keeps `role="group"`,
  class `review-desk-field` and `data-slot="field"`, with the resolved
  orientation as `data-orientation`.
- `FieldSet`, the `<fieldset>` with class `review-desk-field-set` and
  `data-slot="field-set"`.
- `FieldLegend`, the `<legend>` with class `review-desk-field-legend` and
  `data-slot="field-legend"`. Its second argument, `variant`, is `"legend"`
  (the default) or `"label"`, written as `data-variant`.
- `FieldGroup`, the field group container with class `review-desk-field-group`
  and `data-slot="field-group"`.
- `FieldContent`, the column of a horizontal field with class
  `review-desk-field-content` and `data-slot="field-content"`.
- `FieldLabel`, which wraps the shared `Label` from
  `@easter-review-desk/ui-label/label`. It takes the same `htmlFor` and
  `element` options, so `htmlFor` points `for` at the control's `id` and a
  click focuses it, and stacks on a kit field label through `element`. It
  adds class `review-desk-field-label` and `data-slot="field-label"`.
- `FieldDescription`, the `<p>` with class `review-desk-field-description`
  and `data-slot="field-description"`.
- `FieldError`, the `role="alert"` error element with class
  `review-desk-field-error` and `data-slot="field-error"`. It takes optional
  `children` or an optional `errors` array of `{ message }` entries. Given
  `children`, it renders them; otherwise it drops repeated messages, ignores
  undefined and empty messages, renders a single message as text and several
  distinct messages as a list with class `review-desk-field-error-list`. When
  no content remains it returns `undefined` and renders nothing. Chain
  attributes on the result, such as `FieldError(h, { errors })?.attr("id", id)`.

All parts return chainable builders, so callers add attributes, children and
their own translated text. A label names the control by matching `htmlFor`
with the control's `id`; the caller links a description or error through
`aria-describedby` and its `id`.

```ts
Field(h, { invalid: model.emailError !== null })
  .children(
    FieldLabel(h, { htmlFor: "account-email" }).children(labels.email),
    Input(h, {
      props: { value: model.email },
      onUpdate: ({ value }) => Message.ChangedEmail({ value })
    })
      .attr("id", "account-email")
      .attr("aria-describedby", "account-email-hint")
      .attr("aria-invalid", model.emailError !== null ? "true" : undefined),
    FieldDescription(h).attr("id", "account-email-hint").children(labels.hint),
    FieldError(h, {
      errors: [{ message: model.emailError ?? undefined }]
    })?.attr("id", "account-email-error")
  )
```

`@easter-review-desk/ui-field/field.css` holds the shared styles. The
integrator loads it after the active theme; TypeScript sources never import
CSS. The styles keep the original orientations, sizes, spacing, label card
and focus states, legend and description typography, invalid text and error
list using only the field's own classes and attributes and the active theme
variables.

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlScene`,
`HtmlPlay`, `HtmlLocator`, `TestHost` and the real Effect components. Run the
focused test from this package with `mise exec -- bun run test`.
