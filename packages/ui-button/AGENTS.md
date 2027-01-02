# @easter-review-desk/ui-button

The shared button of the web application and the Chrome extension. It wraps the
headless `Button` of `effect/ui/kit`, keeping its attributes, disabled and
focus behavior, click handling and stacked part support.

## Public entry

`@easter-review-desk/ui-button/button` exports `Button`. It takes the kit's `h`
and `options` (`element`, `props`, `onPress`) and an optional `variant`:
`"default"` (the default) or `"outline"`. It returns the same chainable
`ButtonElement` as the kit.

`@easter-review-desk/ui-button/button.css` holds the shared styles. The
integrator loads it after the active theme; TypeScript sources never import
CSS. The styles select only the button's own class and data attributes and use
the active theme variables. A leading icon marked with `data-icon="inline-start"`
gets the same start padding as the original button.

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlScene`
and the real Effect components.
