# @easter-review-desk/ui-pixel-width

The shared pixel width text of the web application and the Chrome extension.
It takes the localized text from the caller and keeps the number and its
unit as separate text nodes without adding an HTML element of its own. The
caller already translated the text, for example from `editors.pixels`, and
places the result in the surrounding content.

## Public entry

`@easter-review-desk/ui-pixel-width/pixel-width` exports:

- `PixelWidth`, an `h`-first view function taking the caller's `h` and the
  localized text. It splits the text before a trailing ` px` unit, keeping
  the number and the unit apart, and returns the text nodes built with
  `h.text`. Text without that trailing unit stays one text node, and an empty
  string produces no text node. No wrapper element, class or event is added.

The caller owns the translation and any surrounding markup. The package
imports no CSS in TypeScript; `@easter-review-desk/ui-pixel-width/pixel-width.css`
exists as the package's declared style entry and contains no selectors with a
visual effect.

## Usage

```ts
h.span.children(PixelWidth(h, translate("editors.pixels", { width })))
```

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlScene`
and build the real view to assert the two returned text nodes, the unchanged
single text for text without the unit, the empty input and the surrounding
markup without any added element. Run the focused test from this package with
`mise exec -- bun run test`.
