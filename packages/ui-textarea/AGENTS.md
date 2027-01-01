# @easter-review-desk/ui-textarea

The shared multi-line text field of the web application and the Chrome
extension. `src/textarea.ts` exports `Textarea`, a view function over the
HTML vocabulary's `h.textarea` builder that follows the kit `Input` contract
for a native text area. It adds the shared `review-desk-textarea` class and
the original `data-slot="textarea"` attribute.

## Public entry

`@easter-review-desk/ui-textarea/textarea` exports `Textarea`, `TextareaProps`,
`TextareaElement` and `TextareaOptions`. It takes the caller's `h` and an
options object:

- `props`: the controlled `value` and the optional `disabled` flag. The value
  may contain line breaks and is always written to the native element.
- `onUpdate`: receives `{ value }` on every edit and returns the caller's
  message; the caller stores the value and passes it back as `value`.
- `element`: an optional `h.textarea` builder, for stacking a part on the
  field, such as a kit `Field` control.

The returned `TextareaElement` is chainable, so native attributes such as
`id`, `rows`, `name` and `placeholder` stay with the caller:

```ts
Textarea(h, {
  props: { value: model.note, disabled: model.saving },
  onUpdate: ({ value }) => Message.ChangedNote({ value })
})
  .attr("id", "note")
  .attr("rows", "4")
```

A disabled text area sets no handler and sends no message. A caller `input`
handler on `element` or chained after the call throws at render when
`onUpdate` is given; send the message from `onUpdate` instead. Without
`onUpdate`, the caller's own `input` handler stays.

`@easter-review-desk/ui-textarea/textarea.css` holds the shared styles. The
integrator loads it after the active theme; TypeScript sources never import
CSS. The styles keep the original content sizing, minimum height, vertical
resize, focus-visible, invalid, disabled, placeholder, dark mode and
medium-width text size states using only the field's own class and attributes
and the active theme variables.

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlScene`,
`HtmlLocator` and the real Effect components. Run the focused test from this
package with `mise exec -- bun run test`.
