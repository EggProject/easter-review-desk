# @easter-review-desk/ui-image-warnings

The shared image warnings view of the web application and the Chrome
extension. It shows a width-mismatch warning for every reviewed side whose
shot at the selected pixel width was measured at a different width than it
was taken at. It replaces the React image warnings component with an `h`-first
Effect UI view over the shared `@easter-review-desk/ui-alert` package and the
shared image-view and review-logic rules. The package holds no state, no
messages, no events, no translation and no browser dependency.

## Files

- `src/image-warnings.ts` is the public entry. It holds the labels schema,
  the options interface, the decorative triangle alert icon and the
  `ImageWarnings` view function.
- `src/image-warnings.css` holds the scoped layout styles.
- `test/image-warnings.test.ts` mounts the real view in a parent harness and
  checks the rendered warnings, icons, containers and the caller's text.

## Public entry

`@easter-review-desk/ui-image-warnings/image-warnings` exports:

- `ImageWarnings(h, options)`, an `h`-first view function. Call it inside a
  component or another view with the caller's `h`.
  - `sides`: the domain `Side` values of the review, in order. The view reads
    each side's `id`, `label` and `shots`.
  - `width`: the selected pixel width. The view selects each side's shot with
    the shared `shotAt(side, width)` rule; a side without a shot at that width
    renders nothing.
  - `labels` (`ImageWarningsLabels`): the translated warning title
    `widthMismatch`, a non-empty string.
  - `formatMeasured(side, shot)`: formats the translated measured-width line
    of one mismatched shot from the side and the shot. The caller builds it
    with its active language and the shared `editors.image.measured` message,
    flattening the message's `<part>` markers to plain text; the package adds
    no words, numbers or separators of its own.
- `ImageWarningsLabels`: the schema and type of the caller's translated
  warning title.
- `ImageWarningsOptions`: the options interface of the view function.

The root is a `div` with `data-testid="image-warnings"` and class
`review-desk-image-warnings`. For every side with a shot at the selected width
the view renders a keyed side container `div` with class
`review-desk-image-warnings-side`, including a side whose widths match. When
the shot's `width` differs from its `measuredWidth`, the container holds the
shared `Alert` with variant `"warning"`, `data-testid="image-width-warning"`,
the decorative Lucide triangle alert icon (`aria-hidden="true"`, with the
original Lucide classes and geometry), the shared `AlertTitle` with the
caller's `widthMismatch` title and the shared `AlertDescription` with the
caller's `formatMeasured(side, shot)` text. The view reads the domain `Side`
and `Shot` types, `shotAt` from
`@easter-review-desk/review-state/lib/image-view` and `widthMismatch` from
`@easter-review-desk/review-state/lib/review-logic`; it never reimplements
their rules.

## Styles

`@easter-review-desk/ui-image-warnings/image-warnings.css` holds the styles.
The integrator loads it after the active theme and after the stylesheet of
`@easter-review-desk/ui-alert`; TypeScript never imports CSS. Selectors are
limited to this package's `.review-desk-image-warnings*` classes; they use the
active theme's variables and add no literal colours or global selectors. The
root and each side container are column flex stacks with the original 8 px
gap; the alert itself keeps the shared alert styles.

## Usage

```ts
import { ImageWarnings } from "@easter-review-desk/ui-image-warnings/image-warnings"

const warnings = ImageWarnings(h, {
  sides: review.sides,
  width,
  labels: {
    widthMismatch: t("editors.image.widthMismatch")
  },
  formatMeasured: (side, shot) =>
    measuredText(t, {
      label: side.label,
      width: shot.width,
      measured: shot.measuredWidth
    })
})
```

`measuredText` builds `editors.image.measured` in the active language with the
three values and returns the text without markup, for example
`Megvalósítás: Jelölt szélesség: 390, mért szélesség: 400`.

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlScene`,
`HtmlLocator` and `Locator` on the real view and a parent harness. They cover
a mismatched shot with its warning alert, icon geometry, title and measured
line, the container kept for a matching side, one warning per mismatched side
at the selected width, no warning for matching widths, sides without a shot at
the chosen width, an empty side list, a one-pixel difference and a
caller-supplied title. Run the focused test from this package with
`mise exec -- bun run test`.
