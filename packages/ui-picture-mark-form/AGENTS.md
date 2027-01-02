# @easter-review-desk/ui-picture-mark-form

The shared mark form of the web application and the Chrome extension. It
composes the shared field parts, text area, buttons, mark color picker and
mark shape picker into the form used for a new picture mark and for editing
an existing mark. The parent owns the note, color and shape: it passes them
as props and handles every change, save and cancel event.

## Public entry

`@easter-review-desk/ui-picture-mark-form/picture-mark-form` exports:

- `PictureMarkFormProps`, its schema and type:
  - `label`: the translated label of the note field.
  - `hint`: optional translated description, linked to the text area through
    `aria-describedby`; an empty string is treated as absent.
  - `note`: the controlled note text.
  - `colorPicker`: optional `MarkColorPickerProps`. Present renders the shared
    color picker with its current color; omitted hides it.
  - `shapePicker`: optional `MarkShapePickerProps`. Present renders the shared
    shape picker with its current shape; omitted hides it.
  - `saveLabel` and `cancelLabel`: the translated button labels.
  - `cancelKey`: the caller's configured cancel key, for example
    `config.keys.cancel`. The package holds no key setting of its own.
  - `canSave`: optional flag, true by default. False keeps Save disabled and
    suppresses the save request.
  - `disabled`: optional flag, false by default. True locks the note, the
    look controls and Save while sending, keeping Cancel usable.
  - `focusNote`: optional `"start"` or `"end"`. On mount it focuses the note
    with `preventScroll` and places the caret at that end; omitted leaves
    focus alone.
- `PictureMarkFormEvents`, its schema and type, also the component's message:
  - `ChangedNote({ note })`, `ChangedColor({ color })`,
    `ChangedShape({ shape })` on user edits.
  - `RequestedSave({ note, color?, shape? })` on submit. `color` and `shape`
    are present only when their picker is.
  - `RequestedCancel()` on Cancel and on the cancel key outside composition.
- `PictureMarkForm`, the schema-backed Effect UI component. Call it with `h`,
  `props` and `onEmit` like any child component, mapping the events to the
  parent's messages. The caller stores the changed values and passes them
  back through props, so the same form edits externally held state.

The form keeps the original structure: a form wrapping a field group with
one field, its label pointing at the text area, the text area and the
optional description; then the controls row with an optional fieldset that
holds the shape picker first and the color picker second, and the actions row
with the submit button and the outline Cancel button. The fieldset carries
`disabled` while disabled, disabling both shared pickers without changing
their public API. Save is disabled when the form is disabled, `canSave` is
false or the note is empty after trimming. Submitting requests a save only
when the form is neither disabled nor blocked by `canSave`. The cancel
keydown handler cancels only when the key equals `cancelKey` and the event is
not composing, preventing the default when it does; Effect UI delivers key
events only to the innermost handler.

On mount the form scrolls itself into view with `block: "nearest"`, like the
original callback ref. The note, color and shape come entirely from props, so
an externally edited mark is rendered with its existing note, chosen color
and shape and can focus at the end of the note for editing.

## Styles

`@easter-review-desk/ui-picture-mark-form/picture-mark-form.css` holds the
shared layout styles. The integrator loads it after the active theme;
TypeScript sources never import CSS. Selectors are limited to this package's
`.review-desk-picture-mark-form*` classes. They reproduce the original column
form gap, bottom scroll margin, wrapping controls row, reset fieldset layout
and button row gap without literal colors or global selectors.

## Usage

```ts
PictureMarkForm(h, {
  props: {
    label: labels.note,
    note: model.note,
    colorPicker: {
      color: model.color,
      label: labels.color,
      names: labels.colorNames
    },
    shapePicker: {
      shape: model.shape,
      label: labels.shape,
      names: labels.shapeNames
    },
    saveLabel: labels.save,
    cancelLabel: labels.cancel,
    cancelKey: config.keys.cancel,
    canSave: true,
    disabled: model.saving,
    focusNote: "end"
  },
  onEmit: {
    ChangedNote: ({ note }) => Message.ChangedNote({ note }),
    ChangedColor: ({ color }) => Message.ChangedColor({ color }),
    ChangedShape: ({ shape }) => Message.ChangedShape({ shape }),
    RequestedSave: ({ note, color, shape }) =>
      Message.RequestedSave({ note, color, shape }),
    RequestedCancel: () => Message.RequestedCancel()
  }
})
```

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlScene`,
`HtmlPlay`, `TestHost`, `TestHtmlHost` and `HtmlLocator` on the real component
and a parent harness. They cover the field, label, hint and description
wiring, controlled note and look edits, save payloads with every picker
combination, the trimmed-empty and `canSave` Save states, disabled fields
with usable Cancel, cancel key and composition handling, omitted hint and
pickers, prop changes and external editing with mount scroll and focus at
the start or end. Run the focused test from this package with
`mise exec -- bun run test`.
