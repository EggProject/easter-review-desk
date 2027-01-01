# @easter-review-desk/ui-separator

The shared divider of the web application and the Chrome extension.
`src/separator.ts` exports `Separator`, which wraps the headless `Separator`
of `effect/ui/kit` and adds the shared `review-desk-separator` class and the
original `data-slot="separator"` attribute. The kit keeps the `separator`
role, the `aria-orientation` and `data-orientation` attributes and the
requested orientation.

## Public entry

`@easter-review-desk/ui-separator/separator` exports `Separator`,
`SeparatorOptions`, `SeparatorProps` and `SeparatorElement`. Call it with the
caller's `h` and optional options:

- `props.orientation`: `"horizontal"` (the default) or `"vertical"`.
- `decorative`: when `true`, the divider is hidden from assistive technology
  with `role="none"` and the kit drops `aria-orientation`. A decorative
  divider keeps its `data-orientation`, so the layout styles stay.
- `element`: an optional `h.div` builder, for stacking the divider on another
  part.

```ts
Separator(h, { props: { orientation: "vertical" } })
Separator(h, { decorative: true })
```

The returned `SeparatorElement` is chainable, so classes and attributes stay
with the caller. A caller's `role="none"` or `role="presentation"` without
the `decorative` option is kept by the kit as well.

`@easter-review-desk/ui-separator/separator.css` holds the shared styles. The
integrator loads it after the active theme; TypeScript sources never import
CSS. The styles keep the original shrink behavior, border token background,
and the 1px thickness, full width or stretch of each orientation, using only
the separator's own class, its orientation attribute and the active theme
variables.

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlScene`,
`HtmlLocator` and the real Effect components. Run the focused test from this
package with `mise exec -- bun run test`.
