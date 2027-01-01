# @easter-review-desk/ui-label

The shared form label of the web application and the Chrome extension.
`src/label.ts` exports `Label`, a view function over `h.label` that adds the
shared `review-desk-label` class and the original `data-slot="label"`
attribute. It carries no copy: the caller supplies the translated text as
children.

## Public entry

`@easter-review-desk/ui-label/label` exports `Label`, `LabelElement` and
`LabelOptions`. Call it with the caller's `h` and optional `element` and
`htmlFor` options:

- `htmlFor`: the `id` of the field the label names. It is written as the
  `for` attribute, so a click on the label focuses and activates the field.
- `element`: an optional `h.label` builder, for stacking the label on a
  headless part such as a kit `Field` label; without `htmlFor`, the part's own
  `for` attribute stays.

```ts
Label(h, { htmlFor: "example-email" }).children(strings.email)
```

The returned `LabelElement` is chainable, so further attributes and handlers
stay with the caller, such as a class or a `dir` attribute. When `htmlFor` is
omitted, the caller can chain `.attr("for", id)` directly.

`@easter-review-desk/ui-label/label.css` holds the shared styles. The
integrator loads it after the active theme; TypeScript sources never import
CSS. The styles keep the original flex row, gap, text size, medium weight,
unselectable text, and the group-disabled and peer-disabled states using only
the label's own class and the active theme variables.

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlScene`,
`HtmlLocator`, `HtmlPlay` and the real Effect components. Run the focused test
from this package with `mise exec -- bun run test`.
