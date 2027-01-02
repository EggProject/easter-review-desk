# @easter-review-desk/ui-frame-picture

The shared picture view of one frame of a batch review, used by the web
application and the Chrome extension. It shows the picture bounded by the
original frame width, the shared picture mark overlay over it, the caller's
buttons and form, and the shared picture mark list below. It composes
`@easter-review-desk/ui-picture-mark-overlay`, `@easter-review-desk/ui-picture-mark-list`
and the review state helpers that derive the picture marks of a frame. The
caller supplies every localized text and handles every typed event; the
package has no translation, storage, network access or Chrome dependency.

## Public entry

`@easter-review-desk/ui-frame-picture/frame-picture` exports:

- `FramePictureMarkLabels`, its schema and type: `{ id, name, row }`, where
  `id` names the domain mark, `name` is its translated accessible overlay
  name, and `row` is its `PictureMarkRowLabels` for the mark list.
- `FramePictureLabels`, its schema and type:
  - `picture`: the translated frame label, used as the image's `alt` text.
  - `list`: the shared `PictureMarkListLabels`.
  - `marks`: the label entries for the marks. Entries with no matching mark
    are ignored; a mark with no entry uses the overlay's number fallback and
    the list title, edit and delete texts as its row fallback.
- `FramePictureProps`, its schema and type:
  - `review`: the domain `Batch` review whose status, id and markers are
    read.
  - `frame`: the domain `Frame` shown.
  - `editing`: whether the overlay drawing surface is shown.
  - `pen`: the `MarkPen` used for the drawing preview and report.
  - `draft`: optional draft rectangle, shown by the overlay only while
    `editing` is true.
  - `editingId`: optional controlled mark id for the mark list editor. When
    omitted the list keeps its own editing state; `null` means no editing.
  - `labels`: `FramePictureLabels`.
  - `cancelKey`: the caller's configured cancel key, passed to the mark list
    and its editor.
- `FramePictureEvents`, its schema and type:
  - `FinishedDraw({ rect })` when the overlay finishes a drag with a
    normalized `MarkerRect` or `null`.
  - `PictureSettled()` on the image's `load` and `error` events.
  - `RequestedEdit({ id })`, `RequestedCancelEdit({ id })`,
    `RequestedDelete({ reviewId, markerId })` and
    `RequestedSave({ reviewId, markerId, change })` forwarded from the
    shared mark list, with `change` the shared `MarkChange`.
- `FramePicture`, the schema-backed Effect UI component with slots
  `buttons` and `form`.

The component derives the frame's marks with `markersOfFrame` and
`pictureMarks`, so only picture marks of this frame appear, ordered by
number. The picture wrapper gets an inline `max-width` of the frame shot's
width in pixels and the image is block-width and full-width. The overlay is
always selectable, receives the translated mark names, the pen, draft,
drawing flag and the shared selection, and updates the same selection used
by the list. The list shows the shared empty text when no picture marks
exist, and offers the edit and delete actions only while the review status
is `waiting-user`; the caller's buttons are placed in the wrapped flex row
only in that state, while the form slot is always placed. A frame or review
change resets the internal selection. Every mark list action and every draw
or image load/error result is reported as a typed event; selection stays
internal to the component, as in the original.

## Styles

`@easter-review-desk/ui-frame-picture/frame-picture.css` holds the styles.
The integrator loads it after the active theme and the overlay, list, form
and button sheets; TypeScript sources never import CSS. Selectors are
limited to this package's `.review-desk-frame-picture*` classes. The root is
`display: contents` so the overview keeps the original sibling geometry;
the picture wrapper is relatively positioned, the image is block and full
width, and the actions row wraps with the original gap. No literal colour or
global selector is added.

## Usage

```ts
const labels: FramePictureLabels = {
  picture: translate("editors.frame", {
    page: frame.page,
    width: frame.shot.width
  }),
  list: {
    title: translate("editors.mark.title"),
    empty: translate("editors.batch.noMarks"),
    agent: translate("author.agent"),
    user: translate("author.user"),
    edit: translate("editors.mark.edit"),
    delete: translate("editors.mark.delete"),
    color: translate("editors.mark.color"),
    colorNames,
    shape: translate("editors.mark.shape"),
    shapeNames,
    save: translate("editors.save"),
    cancel: translate("editors.cancel")
  },
  marks: marks.map((marker) => ({
    id: marker.id,
    name: translate("editors.mark.target", {
      n: marker.n,
      label: formatFrameLabel(frame)
    }),
    row: {
      note: translate("editors.mark.text", { n: marker.n }),
      edit: translate("editors.mark.editLabel", { n: marker.n }),
      delete: translate("editors.mark.deleteLabel", { n: marker.n })
    }
  }))
}

FramePicture(h, {
  props: {
    review,
    frame,
    editing: waiting && Boolean(mark),
    pen,
    draft: waiting && mark?.rect ? { ...mark.rect, ...pen } : null,
    labels,
    cancelKey: config.keys.cancel
  },
  onEmit: {
    FinishedDraw: ({ rect }) => Message.FinishedDraw({ rect }),
    PictureSettled: () => Message.PictureSettled(),
    RequestedEdit: ({ id }) => Message.EditMark({ id }),
    RequestedCancelEdit: ({ id }) => Message.CancelEdit({ id }),
    RequestedDelete: ({ reviewId, markerId }) =>
      Message.DeleteMark({ reviewId, markerId }),
    RequestedSave: ({ reviewId, markerId, change }) =>
      Message.SaveMark({ reviewId, markerId, change })
  },
  slots: {
    buttons: acceptAndEditButtons,
    form: markForm
  }
})
```

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlPlay`,
`HtmlLocator`, `TestHost` and `TestHtmlHost` on the real component and a
parent harness with both slots. They cover the bounded picture, overlay and
list marks with frame filtering, names, badges and positions, waiting and
non-waiting states, shared selection between overlay and list, draft and pen
drawing, finished drags and null finishes, image load and error settlement,
the shared mark editor save, cancel and delete events, controlled editing
state, selection reset and label changes on a frame change, and the empty
mark list. Run the focused test from this package with
`mise exec -- bun run test`.
