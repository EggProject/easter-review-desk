# @easter-review-desk/ui-mark-color-picker

The shared mark color picker of the web application and the Chrome extension.
It wraps the shared `ToggleGroup` of `@easter-review-desk/ui-toggle-group` as
a small outline group of the five mark palette colors and reports the chosen
color to the caller. Every visible and accessible label comes from the
caller already translated.

## Public entry

`@easter-review-desk/ui-mark-color-picker/mark-color-picker` exports:

- `MarkColor`: the shared domain `Schema.Literals` of the palette colors `red`, `blue`,
  `green`, `yellow` and `purple`, and its type.
- `isMarkColor`: the type guard for `MarkColor`. It accepts every palette
  color and rejects other strings, null, undefined, primitives, objects and
  arrays.
- `MarkColorNames`: the schema and type of the five translated swatch names
  (`red`, `blue`, `green`, `yellow`, `purple`).
- `MarkColorPickerProps`: the schema and type of `{ color, label, names }`.
  `color` is the controlled selected color, `label` names the group and
  `names` holds the accessible name of each swatch.
- `MarkColorPickerEvents`: the tagged enum `ChangedColor({ color })`.
- `MarkColorPicker`, an `h`-first view function. It takes the caller's `h`
  and options:
  - `props`: `MarkColorPickerProps`.
  - `onEmit`: the shared child event handler, either a callback or one
    handler per tag (`ChangedColor`). It returns the caller's message. Store
    the color the parent received and pass it back as `props.color`; the
    picker never changes the color itself.

The root is the shared toggle group with `variant="outline"`, `size="sm"`
and the default spacing. It keeps `role="group"`, `data-slot="toggle-group"`,
`data-variant`, `data-size`, `data-spacing`, the `--gap` property, roving
focus, the arrow keys and the disabled fieldset behavior. The root also gets
class `review-desk-mark-color-picker` and the caller's `label` as
`aria-label`.

The five items appear in palette order: red, blue, green, yellow, purple.
Each item has class `review-desk-mark-color-picker-item` and the swatch name
as `aria-label`. Its child is a span with class
`review-desk-mark-color-picker-swatch`, `data-color` and
`aria-hidden="true"`. Pressing the already pressed swatch emits nothing, so
one color stays selected.

## Styles

`@easter-review-desk/ui-mark-color-picker/mark-color-picker.css` holds the
shared styles. The integrator loads it after the active theme and after the
toggle group sheet; TypeScript sources never import CSS. Selectors are
limited to this package's `.review-desk-mark-color-picker*` classes. The
swatch sets `--swatch-color` from the selected domain token. The swatch is a 16 px circle painted with
the theme's `--mark-*` variables; the item keeps the original inline padding
of 6 px. No literal colors or global selectors are added.

## Usage

```ts
MarkColorPicker(h, {
  props: {
    color: model.color,
    label: labels.color,
    names: {
      red: labels.red,
      blue: labels.blue,
      green: labels.green,
      yellow: labels.yellow,
      purple: labels.purple
    }
  },
  onEmit: {
    ChangedColor: ({ color }) => Message.ChangedColor({ color })
  }
})
```

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlScene`,
`HtmlPlay`, `TestHost` and `HtmlLocator` on the real component and a parent
harness. They cover the palette order and arrow movement, the group and item
labels, the outline and small variants, the swatch markup, single selection,
typed events through callback and per-tag handlers, prop changes and the
`isMarkColor` guard with all accepted and rejected shapes. Run the focused
test from this package with `mise exec -- bun run test`.
