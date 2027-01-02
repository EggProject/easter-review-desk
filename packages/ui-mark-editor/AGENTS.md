# @easter-review-desk/ui-mark-editor

The shared mark editor of the web application and the Chrome extension. It
edits the note of a mark through the shared
`@easter-review-desk/ui-picture-mark-form` form, optionally with its color
and shape, and provides the edit and delete icon buttons used by mark lists.
The component owns only the edited values and reports typed actions; storage,
network requests, notifications and translations stay with the caller.

## Public entry

`@easter-review-desk/ui-mark-editor/mark-editor` exports:

- `MarkEditorLabels`, its schema and type: the translated note field label,
  color group label and names, shape group label and names, and the save and
  cancel button labels. The package holds no translation.
- `MarkEditorLook`, its schema and type: `"none"`, `"color"` or
  `"color-and-shape"`.
- `MarkEditorProps`, its schema and type:
  - `reviewId`: the review whose mark is being edited.
  - `marker`: the domain `Marker` to edit; its note, color and shape
    initialize the editor through `markerColor` and `markerShape` from the
    shared review state public entries.
  - `look`: optional edit extent. `"none"` (the default) edits the note only,
    `"color"` adds the color picker, and `"color-and-shape"` adds both
    pickers.
  - `labels`: `MarkEditorLabels`.
  - `cancelKey`: the caller's configured cancel key, for example the shared
    `keys.cancel`. The package holds no configuration.
  - `hint`: optional translated note description.
  - `canSave`: optional flag, true by default. False keeps Save disabled and
    suppresses a save request.
  - `disabled`: optional flag, false by default. True locks the field and
    pickers and keeps Save disabled while Cancel stays usable.
- `MarkChange`, its schema and type: `{ note, color?, shape? }`, matching the
  public `MarkChange` shape of the review state mark actions. The parent
  passes it to `updateMark`.
- `MarkEditorEvents`, its schema and type:
  - `RequestedSave({ reviewId, markerId, change })` when the form requests a
    save. `change.color` is present only for a look with a color picker;
    `change.shape` only for `"color-and-shape"`.
  - `RequestedCancel()` on Cancel and on the cancel key in the note field
    outside composition.
- `MarkEditor`, the schema-backed Effect UI component. Its model stores
  `{ note, color, shape }`, initialised from the marker; when the caller
  changes the marker id the model resets to the new marker. It renders
  `PictureMarkForm` with `focusNote: "end"`, maps every form edit to its
  model, and emits the typed events. A changed `look` renders or hides the
  pickers without discarding the model values.
- `EditMarkButton` and `DeleteMarkButton`, schema-backed components, with
  `EditMarkButtonProps`, `EditMarkButtonEvents` (`RequestedEdit({ markerId
  })`), `DeleteMarkButtonProps` and `DeleteMarkButtonEvents`
  (`RequestedDelete({ reviewId, markerId })`). Both take a domain `marker`,
  translated accessible `label` and `tooltip`, and optional `disabled`; the
  delete button also takes `reviewId`. They render the original ghost small
  icon buttons with the shared `Button` and `Tooltip`, the Lucide 1.96.0
  pencil (`lucide lucide-pencil`, carrying `data-icon="inline-start"`) and
  trash (`lucide lucide-trash lucide-trash-2`) inline SVG geometry at 24 px
  viewBox with `aria-hidden="true"`, and the caller's name on the button.
  A disabled button reports nothing. The tooltip defaults to the shared
  immediate, top, centered, 4 px offset behavior.

The parent performs `updateMark` or `deleteMark` from the review state public
actions and reports failures with `reportMarkError` from the review state
public mark-error entry. The package never stores a value, starts a request
or shows a notification. An empty or whitespace note, a false `canSave`, a
disabled form and a disabled action are rejected in the component: Save is
disabled, submitting sends nothing, and disabled buttons emit no event.

## Styles

`@easter-review-desk/ui-mark-editor/mark-editor.css` holds the styles. The
integrator loads it after the active theme and after the shared button,
tooltip and form sheets; TypeScript sources never import CSS. Selectors are
limited to the package's `.review-desk-mark-editor-*` classes. The action
wrapper is `display: contents` so the two icon buttons stay direct layout
items of the caller's row. The button is the original 28 px ghost icon
control with the theme's corner token, transparent background, `--muted`
hover, foreground text and the shared focus ring; the icon is 16 px. No
literal color or global selector is added.

## Usage

```ts
MarkEditor(h, {
  props: {
    reviewId: review.id,
    marker,
    look: "color-and-shape",
    labels: {
      note: translate("editors.mark.text", { n: marker.n }),
      color: translate("editors.mark.color"),
      colorNames,
      shape: translate("editors.mark.shape"),
      shapeNames,
      save: translate("editors.save"),
      cancel: translate("editors.cancel")
    },
    cancelKey: config.keys.cancel,
    disabled: saving
  },
  onEmit: {
    RequestedSave: ({ reviewId, markerId, change }) => {
      actions.updateMark(reviewId, markerId, change)
      return Message.SavedMark()
    },
    RequestedCancel: () => Message.CancelledEdit()
  }
})

EditMarkButton(h, {
  props: {
    marker,
    label: translate("editors.mark.editLabel", { n: marker.n }),
    tooltip: translate("editors.mark.edit"),
    disabled: editing
  },
  onEmit: {
    RequestedEdit: ({ markerId }) => Message.EditMark({ id: markerId })
  }
})

DeleteMarkButton(h, {
  props: {
    reviewId: review.id,
    marker,
    label: translate("editors.mark.deleteLabel", { n: marker.n }),
    tooltip: translate("editors.mark.delete"),
    disabled: editing
  },
  onEmit: {
    RequestedDelete: ({ reviewId, markerId }) =>
      Message.DeleteMark({ reviewId, markerId })
  }
})
```

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlPlay`,
`HtmlLocator`, `Locator`, `TestHost` and `TestHtmlHost` on the real
components and a parent harness. They cover the three looks, initial marker
values and default color and shape fallbacks, mount scroll and focus at the
end, note and picker edits, save change payloads, whitespace and `canSave`
rejection, disabled fields with usable Cancel, Cancel and cancel-key handling
including composition, marker reset and look changes, both icon buttons with
their Lucide geometry, tooltips, disabled states and typed events. Run the
focused test from this package with `mise exec -- bun run test`.
