# @easter-review-desk/ui-input

The shared single-line input of the web application and the Chrome extension.
`src/input.ts` exports `Input`, which wraps the headless `Input` of
`effect/ui/kit` and keeps its value, disabled state and `input` event
behavior. It adds the shared `review-desk-input` class and the original
`data-slot="input"` attribute.

## Public entry

`@easter-review-desk/ui-input/input` exports `Input`, `InputOptions`,
`InputProps` and `InputElement`. Call it with the caller's `h` and an options
object:

- `props`: the controlled `value` and the optional `disabled` flag.
- `onUpdate`: receives `{ value }` on every edit and returns the caller's
  message, which the caller applies to its model and passes back as `value`.
- `element`: an optional `h.input` builder, for stacking a part on the input.

The returned `InputElement` is chainable, so native attributes such as `type`,
`id`, `name`, `placeholder` and `readonly` stay with the caller:

```ts
Input(h, {
  props: { value: model.email, disabled: model.saving },
  onUpdate: ({ value }) => Message.ChangedEmail({ value })
})
  .attr("id", "email")
  .attr("type", "email")
  .attr("name", "email")
```

A disabled input sets no handler and sends no message. A caller `input`
handler on `element` or chained after the call throws at render when
`onUpdate` is given; send the message from `onUpdate` instead. Without
`onUpdate`, the caller's own `input` handler stays.

`@easter-review-desk/ui-input/input.css` holds the shared styles. The
integrator loads it after the active theme; TypeScript sources never import
CSS. The styles cover the resting, focus-visible, invalid, disabled, file
button, placeholder, dark mode and medium-width text size states of the
original control using only the input's own class and attributes and the
active theme variables.

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlScene`,
`HtmlLocator` and the real Effect components. Run the focused test from this
package with `mise exec -- bun run test`.
