# @easter-review-desk/ui-picture-mark-list

The shared list of picture marks of the web application and the Chrome
extension. It shows the marks with their author, optional side label, note
and color badge, selects a mark, and edits or deletes the user's own marks
through `@easter-review-desk/ui-mark-editor`. The caller supplies every
localized string and handles every typed action; the package holds no
translation or configuration and performs no storage or network operation.

## Public entry

`@easter-review-desk/ui-picture-mark-list/picture-mark-list` exports:

- `PictureMarkRowLabels`, its schema and type: the per-row translated labels
  `{ note, edit, delete }` — the editor note label and the edit and delete
  button accessible names, each formed for that mark's number by the caller.
- `PictureMarkListRow`, its schema and type: `{ marker, label?, labels }`.
  `marker` is the domain `Marker`, `label` is an optional side or page label
  appended after the author, and `labels` is `PictureMarkRowLabels`.
- `PictureMarkListLabels`, its schema and type: the translated `title`,
  `empty`, `agent` and `user` author names, the `edit` and `delete` tooltip
  texts, the `color` and `shape` group labels with their names, and the
  `save` and `cancel` editor button labels.
- `PictureMarkListProps`, its schema and type:
  - `rows`: the `PictureMarkListRow` values in order.
  - `selectedId`: optional id of the selected mark.
  - `reviewId`: optional review whose marks may be edited. Omitted, the list
    shows no edit or delete controls and renders no editor.
  - `editingId`: optional controlled id of the edited mark, or `null` for no
    editing. Omitted, the list keeps the editing id in its own model. Given,
    the list reports edit and cancel requests but leaves changing the prop to
    the parent.
  - `labels`: `PictureMarkListLabels`.
  - `cancelKey`: the caller's configured cancel key, passed to the editor and
    used for cancelling editing outside fields and modals.
- `PictureMarkListEvents`, its schema and type:
  - `SelectedMark({ id })` when a row is activated.
  - `RequestedEdit({ id })` when a user mark's edit action is activated and
    editing opens.
  - `RequestedDelete({ reviewId, markerId })` when a user mark's delete action
    is activated.
  - `RequestedSave({ reviewId, markerId, change })` when the editor requests
    a save, with `change` a `MarkChange` matching the review state mark
    actions. The uncontrolled list closes the editor on save; a controlled
    parent passes the new `editingId` back after updating the mark.
  - `RequestedCancelEdit({ id })` when Cancel, Escape or the configured cancel
    key closes the editor.
- `PictureMarkList`, the schema-backed Effect UI component. Its model holds
  `editingId: string | null` and its props carry the complete visible state.

The list renders a `section` labelled by its `h2` title. Non-empty rows use
the shared `ItemGroup` (`role="list"`, `aria-labelledby` the heading) and each
row is a `role="listitem"` wrapper with a gap. Its row control is a native
`button type="button"` carrying the shared item classes and `data-slot="item"`,
`data-size="sm"`, `data-variant="muted"` with `aria-current="true"` when
selected and `"outline"` otherwise, plus the row text. The badge uses the
shared `Badge` with the original `default` variant, `data-color` and a
custom property from the active theme's `--mark-*` and
`--mark-*-foreground` variables. The author line shows the agent or user
name from the caller and appends ` · label` only for a non-empty label; the
note uses `overflow-wrap: anywhere`. With no rows, the shared `Empty` and
`EmptyDescription` show the caller's empty text, left aligned with no padding.

The edit and delete actions appear only when `reviewId` is supplied and the
mark's author is `"user"`. While a mark is being edited, the other rows'
actions are disabled and the edited row is replaced by a `role="listitem"`
wrapper holding `MarkEditor` with `look="color-and-shape"`. In the
uncontrolled list, editing opens in the list model; in the controlled list,
the parent changes `editingId`. If the edited row disappears, the list
requests cancellation once. Other rows become editable immediately, even
while the parent still passes the removed ID. A document-level keydown subscription is
active while editing: it cancels on the configured cancel key outside
composition, repeat, Ctrl, Meta, editable targets, a prevented default and an
open modal, and prevents the default when it does. The editor's own textarea
cancellation wins for a focused note. Only user marks with a review, an open
uncontrolled edit state and a live matching row accept edit requests; delete
and save requests are likewise guarded when the row, author, review or
editing id does not match.

The parent performs `updateMark` and `deleteMark` from the review state
public actions and reports failures with `reportMarkError` from the review
state public mark-error entry. The package never starts a request or shows a
notification. Rejected cases — no review, a non-user mark without controls,
a whitespace note in the editor, disabled actions, an unmatched or missing
editing id, and Escape during composition or a modal — report nothing.

## Styles

`@easter-review-desk/ui-picture-mark-list/picture-mark-list.css` holds the
styles. The integrator loads it after the active theme and after the shared
badge, empty, item, tooltip, button and picture-mark-form sheets; TypeScript
sources never import CSS. Selectors are limited to this package's
`.review-desk-picture-mark-list*` classes. They reproduce the original
column gap, row gap and top alignment, the row button's flex growth, left
text, transparent outline background and reset button typography, the badge
color through the mark theme variables, the wrapping note, the full-width
editor row and the left-aligned, unpadded empty state. No literal color or
global selector is added. The shared `Item` of `@easter-review-desk/ui-item`
renders only a `div`, so the row control reproduces its shared classes and
data attributes on a native `button` to keep row selection and keyboard
activation; no shared item stylesheet is copied.

## Usage

```ts
PictureMarkList(h, {
  props: {
    rows: marks.map((marker) => ({
      marker,
      label: sideLabel,
      labels: {
        note: translate("editors.mark.text", { n: marker.n }),
        edit: translate("editors.mark.editLabel", { n: marker.n }),
        delete: translate("editors.mark.deleteLabel", { n: marker.n })
      }
    })),
    selectedId: model.selectedId,
    reviewId: review.status === "waiting-user" ? review.id : undefined,
    editingId: model.editingId,
    labels: {
      title: translate("editors.mark.title"),
      empty: translate("editors.mark.empty"),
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
    cancelKey: config.keys.cancel
  },
  onEmit: {
    SelectedMark: ({ id }) => Message.SelectedMark({ id }),
    RequestedEdit: ({ id }) => Message.EditMark({ id }),
    RequestedDelete: ({ reviewId, markerId }) =>
      Message.DeleteMark({ reviewId, markerId }),
    RequestedSave: ({ reviewId, markerId, change }) =>
      Message.SaveMark({ reviewId, markerId, change }),
    RequestedCancelEdit: ({ id }) => Message.CancelEdit({ id })
  }
})
```

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlPlay`,
`HtmlLocator`, `Locator` and `TestHost` on the real component and a parent
harness. They cover the empty state and heading wiring, rows with agent and
user authors, optional labels and notes, color badges, selection highlight
and selection events, focus and native row button behavior, edit and delete
actions only for user marks with a review, disabled actions while editing,
the editor replacement with its initial values and save payload, Cancel,
textarea Escape, focused-button Escape, composing, modal and configured-key
rejection, controlled editing state, an editor forced for an agent mark, and
changed rows and Hungarian labels across rows and editor. Run the focused
test from this package with `mise exec -- bun run test`.
