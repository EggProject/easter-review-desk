# @easter-review-desk/ui-mark-shape-picker

The shared mark shape picker of the web application and the Chrome extension.
It wraps the shared `ToggleGroup` of `@easter-review-desk/ui-toggle-group` as
a small outline group of the rectangle and ellipse icons and reports the
chosen shape to the caller. Every accessible label comes from the caller
already translated.

## Public entry

`@easter-review-desk/ui-mark-shape-picker/mark-shape-picker` exports:

- `MarkShape`: the shared domain `Schema.Literals` of `rect` and `ellipse`, and its type.
- `isMarkShape`: the type guard for `MarkShape`. It accepts both shapes and
  rejects other strings, null, undefined, primitives, objects and arrays.
- `MarkShapeNames`: the schema and type of the two translated shape names
  (`rect`, `ellipse`).
- `MarkShapePickerProps`: the schema and type of `{ shape, label, names }`.
  `shape` is the controlled selected shape, `label` names the group and
  `names` holds the accessible name of each icon button.
- `MarkShapePickerEvents`: the tagged enum `ChangedShape({ shape })`.
- `MarkShapePicker`, an `h`-first view function. It takes the caller's `h`
  and options:
  - `props`: `MarkShapePickerProps`.
  - `onEmit`: the shared child event handler, either a callback or one
    handler per tag (`ChangedShape`). It returns the caller's message. Store
    the shape the parent received and pass it back as `props.shape`; the
    picker never changes the shape itself.

The root is the shared toggle group with `variant="outline"`, `size="sm"`
and the default spacing. It keeps `role="group"`, `data-slot="toggle-group"`,
`data-variant`, `data-size`, `data-spacing`, the `--gap` property, roving
focus, the arrow keys and the disabled fieldset behavior. The root also gets
class `review-desk-mark-shape-picker` and the caller's `label` as
`aria-label`.

The two items appear in the original order: `rect` then `ellipse`. Each item
has class `review-desk-mark-shape-picker-item` and the shape's translated
name as `aria-label`. Its child is the inline SVG of the original Lucide
`Square` or `Circle` icon, with class `lucide lucide-square` or
`lucide lucide-circle`, the 24 px viewBox, `fill="none"`,
`stroke="currentColor"`, round 2 px strokes and `aria-hidden="true"`; the
inner element keeps the original `rect` or `circle` attributes. Pressing the
already pressed shape emits nothing.

## Styles

`@easter-review-desk/ui-mark-shape-picker/mark-shape-picker.css` holds the
shared styles. The integrator loads it after the active theme and after the
toggle group sheet; TypeScript sources never import CSS. Selectors are
limited to this package's `.review-desk-mark-shape-picker*` classes. The
item keeps the original inline padding of 6 px and the icon keeps the 14 px
size of the small toggle item. The icon takes its color from the shared
toggle item theme variables; no literal colors or global selectors are added.

## Usage

```ts
MarkShapePicker(h, {
  props: {
    shape: model.shape,
    label: labels.shape,
    names: {
      rect: labels.rectangle,
      ellipse: labels.circle
    }
  },
  onEmit: {
    ChangedShape: ({ shape }) => Message.ChangedShape({ shape })
  }
})
```

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlScene`,
`HtmlPlay`, `TestHost` and `HtmlLocator` on the real component and a parent
harness. They cover both shapes and their icons and attributes, the group and
item labels, the outline and small variants, single selection, typed events
through callback and per-tag handlers, keyboard focus order, prop changes and
the `isMarkShape` guard with all accepted and rejected shapes. Run the focused
test from this package with `mise exec -- bun run test`.
