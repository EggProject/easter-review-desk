# @easter-review-desk/extension-mark-card

The mark card of the Chrome extension side panel. It keeps the captured
picture, its selected rectangle, the colour select, the note field and the
remove button of the previous panel card while using the shared
`@easter-review-desk/ui-card`, `@easter-review-desk/ui-field`,
`@easter-review-desk/ui-select`, `@easter-review-desk/ui-textarea` and
`@easter-review-desk/ui-button` packages. The package holds no translation
copy, no Chrome API, no draft store and no React: the parent supplies the mark
item and every translated label, and receives colour, note and remove intents
as typed events.

## Public entry

`@easter-review-desk/extension-mark-card/mark-card` re-exports the schemas
and types from `src/schema.ts` and renders with the icon of `src/icons.ts`.
It exports:

- `MarkCard`, an `Html.component` built on the shared `Card`, `Button`,
  `Field`, `Select` and `Textarea` views. It owns only whether its colour
  select is open.
- `MarkCardColor`: the schema and type of the five mark colours, in the order
  the select offers them: `red`, `blue`, `green`, `yellow` and `purple`.
- `isMarkCardColor(value): value is MarkCardColor`: accepts a string only
  when it is one of those five colours.
- `MarkCardItem`: the schema and type of the part of a submission mark the
  card draws: `mark` with its `id`, `kind` (`"element"` or `"area"`) and
  normalised rectangle `x`, `y`, `w` and `h`; the captured `dataUrl`; the
  picture's natural `width` and `height`; the chosen `color`; and the `note`.
- `MarkCardLabels`: the translated texts: `heading`, `color` (the colour
  select's accessible name), `remove` (the remove button's accessible name),
  `image` (the picture's alternative text), `note`, and the five colour names
  `red`, `blue`, `green`, `yellow` and `purple`. The caller formats `heading`,
  `color`, `remove` and `image` with the mark position and translates them
  again when the language changes.
- `MarkCardProps`: the schema and type of the props: the `item`, the
  translated `labels` and whether a submission is `sending`.
- `MarkCardEvents`: the typed intents the card emits:
  - `RequestedColorChange` with the mark `id` and the chosen `color`.
  - `RequestedNoteChange` with the mark `id` and the edited `note`.
  - `RequestedRemove` with the mark `id`.

The parent maps a `SubmissionMark` to `MarkCardItem` with
`mark: { id, kind, x, y, w, h }`, its `dataUrl`, `width`, `height`, `color`
and `note`, and answers every event by updating the draft and passing the new
item back.

## Behaviour

- The card renders the original `data-slot` values (`mark`, `card`,
  `card-header`, `card-action`, `card-content`, `select-trigger`,
  `select-value`, `select-content`, `select-group`, `select-item`, `button`,
  `mark-preview`, `field`, `field-label`, `textarea`), the `data-mark-id` and
  `data-mark-kind` attributes, and the `data-size="sm"` card. The card gets the
  mark colour as its inline-start border through `var(--mark-<color>)`.
- The heading is an `h2`; the picture keeps its `src`, alternative text and
  natural dimensions. While both `w` and `h` are greater than zero, the
  preview draws the selected rectangle at the mark's percentages with the
  mark colour border; a zero side hides it.
- The colour select shows a colour dot in the trigger and the selected colour
  name inside the value span, and lists the five colours in the fixed order
  with a colour swatch beside each translated name. Opening, keyboard
  navigation, picking and Escape stay in the shared select. Picking a colour
  emits `RequestedColorChange` with the mark id and the colour.
- The note text area is named by its label, has the original
  `note-<id>` id and name and `autocomplete="off"`. Every input emits
  `RequestedNoteChange` with the mark id and the new value.
- The remove button is a `type="button"` control named by `labels.remove`,
  with the original trash icon geometry and stroke. Pressing it emits
  `RequestedRemove` with the mark id.
- While `sending` is true, the select, the remove button and the note text
  area are disabled, the field carries `data-disabled="true"`, an open colour
  select closes, and none of the controls emits an event. The update handlers
  ignore the same intents if they arrive while sending.

## Usage

```ts
MarkCard(h, {
  props: {
    item: {
      mark: {
        id: mark.mark.id,
        kind: mark.mark.kind,
        x: mark.mark.x,
        y: mark.mark.y,
        w: mark.mark.w,
        h: mark.mark.h
      },
      dataUrl: mark.dataUrl,
      width: mark.width,
      height: mark.height,
      color: mark.color,
      note: mark.note
    },
    sending: draft.sending,
    labels: {
      heading: t("mark.heading", { position }),
      color: t("mark.color", { position }),
      remove: t("mark.remove", { position }),
      image: t("mark.image", { position }),
      note: t("mark.note"),
      red: t("mark.red"),
      blue: t("mark.blue"),
      green: t("mark.green"),
      yellow: t("mark.yellow"),
      purple: t("mark.purple")
    }
  },
  onEmit: {
    RequestedColorChange: ({ id, color }) =>
      Message.ChangedColor({ id, color }),
    RequestedNoteChange: ({ id, note }) => Message.ChangedNote({ id, note }),
    RequestedRemove: ({ id }) => Message.RemovedMark({ id })
  }
})
```

## Styles

`@easter-review-desk/extension-mark-card/mark-card.css` holds the card styles.
The integrator loads the shared card, button, field, select and textarea
stylesheets after the active theme and this stylesheet after them; no
TypeScript file imports CSS. Selectors are limited to this package's
`.review-desk-mark-card*` classes and their own attributes. They keep the
original inline-size container, the four-pixel inline-start card border, the
centred header and small fixed action row, the two-column grid from a 16rem
container width, the muted preview frame with its 9rem maximum picture height
and overlaid border, the flexible note field, the round 0.75rem colour dots
and swatches, and the 1.75rem ghost remove button with its 1rem icon. Every
colour, radius and font comes from the active theme's variables; there are no
literal colours and no global selectors.

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `it.effect`,
`HtmlPlay`, `HtmlScene`, `HtmlLocator` and `TestHost` on the real component.
They cover the original mark structure, slots, labels, source image, size,
rectangle outline and colour variables; hiding the outline for a zero side;
the fixed colour order and swatches; colour, note and remove events with the
mark id and their controlled updates; keyboard opening, picking and Escape;
disabling every control and closing the select while sending; ignoring a
disabled note edit; live label changes in Hungarian and English; and the full
positive and negative samples of `isMarkCardColor`. Run the focused test from
this package with `mise exec -- bun run test`.
